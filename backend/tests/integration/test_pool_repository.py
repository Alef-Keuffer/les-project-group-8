"""PostgresPoolRepository against the local Supabase Postgres (ADR 0012). Writes are checked
from a separate connection, so a test only passes once the repository's change is committed."""

import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from time import monotonic, sleep

import psycopg
import pytest

from pools.answers import AnswerType
from pools.listing import PoolSearch
from pools.models import (
    BetChanges,
    BetPresentation,
    Membership,
    MembershipStatus,
    NewBet,
    NewPool,
    PickVisibility,
    PoolChanges,
    UserSummary,
)
from pools import repository
from pools.repository import PostgresPoolRepository
from tests.integration.conftest import make_bet, make_pool

LATER = datetime.now(timezone.utc) + timedelta(days=30)


@pytest.fixture
def repo(conn):
    return PostgresPoolRepository(lambda: conn)


def new_pool(
    creator_id: str,
    *,
    decider_id: str | None = None,
    listed: bool = False,
    deadline=LATER,
    lock_at=None,
    pick_visibility: PickVisibility = PickVisibility.AT_BET_DEADLINE,
    reveal_at: datetime | None = None,
) -> NewPool:
    return NewPool(
        name="World Cup",
        description="Group stage",
        deadline=deadline,
        lock_at=lock_at,
        pick_visibility=pick_visibility,
        reveal_at=reveal_at,
        creator=UserSummary(creator_id, ""),
        decider=UserSummary(decider_id or creator_id, ""),
        listed=listed,
    )


def make_named_pool(observer, creator_id: str, name: str, *, listed: bool = True) -> str:
    pool_id = make_pool(observer, creator_id, listed=listed)
    observer.execute("UPDATE pools SET name = %s WHERE id = %s", (name, pool_id))
    return pool_id


def test_create_pool_saves_it_with_its_creator_as_member_and_its_decider(repo, conn, observer, make_account, ana):
    bruno = make_account("Bruno")

    lock_at = LATER - timedelta(hours=1)
    pool = repo.create_pool(new_pool(ana, decider_id=bruno, listed=True, lock_at=lock_at))
    conn.commit()

    assert (pool.name, pool.description, pool.deadline, pool.listed) == ("World Cup", "Group stage", LATER, True)
    assert (pool.creator, pool.decider) == (UserSummary(ana, "Ana"), UserSummary(bruno, "Bruno"))
    assert [(item.user, item.status) for item in pool.memberships] == [(UserSummary(ana, "Ana"), MembershipStatus.MEMBER)]
    assert pool.bets == ()
    assert pool.lock_at == lock_at
    assert repo.get_pool(pool.id) == pool
    assert observer.execute("SELECT name FROM pools WHERE id = %s", (pool.id,)).fetchone() == ("World Cup",)


def add_member(observer, pool_id: str, user_id: str, status: str = "member", created_at: str = "now()") -> None:
    observer.execute(
        f"INSERT INTO memberships (pool_id, user_id, status, created_at) VALUES (%s, %s, %s, {created_at})",
        (pool_id, user_id, status),
    )


def add_pick(observer, bet_id: str, user_id: str, outcome_id: str) -> None:
    observer.execute("INSERT INTO picks (bet_id, user_id, outcome_id) VALUES (%s, %s, %s)", (bet_id, user_id, outcome_id))


def saved_memberships(observer, pool_id: str) -> set[tuple[str, str]]:
    """(user_id, status) of each committed membership of the Pool."""
    return set(observer.execute(
        "SELECT user_id::text, status FROM memberships WHERE pool_id = %s", (pool_id,)
    ).fetchall())


def count(observer, table: str, column: str, value: str) -> int:
    return observer.execute(f"SELECT count(*) FROM {table} WHERE {column} = %s", (value,)).fetchone()[0]


def test_get_pool_of_an_unknown_id_is_none(repo):
    assert repo.get_pool("00000000-0000-0000-0000-000000000000") is None


def test_get_pool_reads_its_bets_and_members_oldest_first(repo, observer, make_account, ana):
    bruno, carla = make_account("Bruno"), make_account("Carla")
    pool_id = make_pool(observer, ana)
    later_bet, _ = make_bet(observer, pool_id, created_at="now() + interval '1 minute'")
    earlier_bet, (first, second) = make_bet(observer, pool_id)
    add_member(observer, pool_id, carla, "requested", "now() + interval '2 minutes'")
    add_member(observer, pool_id, bruno, created_at="now() + interval '1 minute'")

    pool = repo.get_pool(pool_id)

    assert [bet.id for bet in pool.bets] == [earlier_bet, later_bet]
    assert [(option.id, option.label) for option in pool.bets[0].options] == [(first, "Option 0"), (second, "Option 1")]
    assert pool.bets[0].resolution is None
    assert [(item.user, item.status) for item in pool.memberships] == [
        (UserSummary(ana, "Ana"), MembershipStatus.MEMBER),
        (UserSummary(bruno, "Bruno"), MembershipStatus.MEMBER),
        (UserSummary(carla, "Carla"), MembershipStatus.REQUESTED),
    ]


def test_get_pools_reads_only_the_known_ids(repo, observer, ana):
    first, second, _ = (make_pool(observer, ana) for _ in range(3))

    pools = repo.get_pools({first, second, "00000000-0000-0000-0000-000000000000"})

    assert {pool.id for pool in pools} == {first, second}
    assert repo.get_pools(set()) == []


def test_get_pool_for_bet_loads_only_that_bet(repo, observer, make_account, ana):
    bruno = make_account("Bruno")
    pool_id = make_pool(observer, ana)
    add_member(observer, pool_id, bruno)
    bet_id, _ = make_bet(observer, pool_id)
    make_bet(observer, pool_id)

    pool = repo.get_pool_for_bet(bet_id)

    assert pool.id == pool_id
    assert [bet.id for bet in pool.bets] == [bet_id]
    assert {item.user.id for item in pool.memberships} == {ana, bruno}
    assert repo.get_pool_for_bet("00000000-0000-0000-0000-000000000000") is None


def test_get_pick_counts_counts_each_bet_for_its_creator_only(repo, observer, make_account, ana):
    bruno = make_account("Bruno")
    pool_id = make_pool(observer, ana)
    played, (first, second) = make_bet(observer, pool_id)
    unplayed, _ = make_bet(observer, pool_id)
    add_pick(observer, played, ana, first)
    add_pick(observer, played, bruno, second)

    assert repo.get_pick_counts(pool_id, ana) == {played: 2, unplayed: 0}
    assert repo.get_pick_counts(pool_id, bruno) == {}


def test_create_bet_saves_its_outcomes_in_order(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana)

    bet = repo.create_bet(pool_id, NewBet("Who wins?", ("Brazil", "Spain", "Japan"), BetPresentation.DROPDOWN))
    conn.commit()

    assert (bet.pool_id, bet.statement, bet.presentation, bet.resolution) == (
        pool_id, "Who wins?", BetPresentation.DROPDOWN, None
    )
    assert [option.label for option in bet.options] == ["Brazil", "Spain", "Japan"]
    assert observer.execute(
        "SELECT id::text, label FROM outcomes WHERE bet_id = %s ORDER BY position", (bet.id,)
    ).fetchall() == [(option.id, option.label) for option in bet.options]


def test_create_bet_with_a_text_answer_saves_no_outcomes(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana)

    bet = repo.create_bet(pool_id, NewBet("Top scorer?", (), answer_type=AnswerType.TEXT))
    conn.commit()

    assert bet.options == ()
    assert observer.execute("SELECT answer_type FROM bets WHERE id = %s", (bet.id,)).fetchone() == ("text",)
    assert count(observer, "outcomes", "bet_id", bet.id) == 0


def test_resolve_bet_saves_the_winning_outcome_once(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana)
    bet_id, (first, second) = make_bet(observer, pool_id)

    resolved = repo.resolve_bet(pool_id, bet_id, second, LATER)
    conn.commit()

    assert resolved.resolution.winning_outcome_id == second
    assert [option.id for option in resolved.options] == [first, second]
    assert repo.resolve_bet(pool_id, bet_id, first, LATER) is None
    assert repo.get_pool(pool_id).bets[0].resolution.winning_outcome_id == second


def test_resolve_bet_saves_only_past_the_bets_effective_deadline(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana)
    closed_id, (closed_winner, _) = make_bet(observer, pool_id)
    open_id, (open_winner, _) = make_bet(observer, pool_id)
    observer.execute("UPDATE bets SET deadline = now() - interval '1 hour' WHERE id = %s", (closed_id,))
    now = datetime.now(timezone.utc)

    resolved = repo.resolve_bet(pool_id, closed_id, closed_winner, now)
    early = repo.resolve_bet(pool_id, open_id, open_winner, now)
    conn.commit()

    assert resolved is not None and early is None
    assert observer.execute(
        "SELECT id::text, resolved FROM bets WHERE pool_id = %s ORDER BY resolved", (pool_id,)
    ).fetchall() == [(open_id, False), (closed_id, True)]


def test_resolve_text_bet_saves_the_judgements_once(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana)
    bet_id, _ = make_bet(observer, pool_id, options=0, answer_type="text")
    judgements = {"00000000-0000-0000-0000-000000000001": True}

    resolved = repo.resolve_text_bet(pool_id, bet_id, judgements, LATER)
    conn.commit()

    assert resolved.resolution.judgements == judgements
    assert repo.resolve_text_bet(pool_id, bet_id, {}, LATER) is None
    assert observer.execute("SELECT text_judgements FROM bets WHERE id = %s", (bet_id,)).fetchone() == (judgements,)


def test_delete_unresolved_bet_cascades_to_its_outcomes_and_picks(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana)
    bet_id, (first, _) = make_bet(observer, pool_id)
    kept_id, (kept, _) = make_bet(observer, pool_id)
    add_pick(observer, bet_id, ana, first)
    add_pick(observer, kept_id, ana, kept)

    assert repo.delete_unresolved_bet(pool_id, bet_id)
    conn.commit()

    assert count(observer, "bets", "id", bet_id) == 0
    assert count(observer, "outcomes", "bet_id", bet_id) == 0
    assert count(observer, "picks", "bet_id", bet_id) == 0
    assert count(observer, "picks", "bet_id", kept_id) == 1


def test_delete_unresolved_bet_keeps_a_resolved_bet_and_one_in_another_pool(repo, observer, ana):
    pool_id, other_pool_id = make_pool(observer, ana), make_pool(observer, ana)
    resolved_id, (winner, _) = make_bet(observer, pool_id)
    observer.execute("UPDATE bets SET winning_outcome_id = %s WHERE id = %s", (winner, resolved_id))
    elsewhere_id, _ = make_bet(observer, other_pool_id)

    assert not repo.delete_unresolved_bet(pool_id, resolved_id)
    assert not repo.delete_unresolved_bet(pool_id, elsewhere_id)
    assert count(observer, "bets", "id", resolved_id) == 1


def test_delete_pool_cascades_to_its_bets_outcomes_picks_and_memberships(repo, conn, observer, make_account, ana):
    bruno = make_account("Bruno")
    pool_id, other_pool_id = make_pool(observer, ana), make_pool(observer, ana)
    add_member(observer, pool_id, bruno)
    bet_ids = []
    for _ in range(2):
        bet_id, (first, _) = make_bet(observer, pool_id)
        add_pick(observer, bet_id, bruno, first)
        bet_ids.append(bet_id)
    kept_id, (kept, _) = make_bet(observer, other_pool_id)
    add_pick(observer, kept_id, ana, kept)

    assert repo.delete_pool(pool_id, ana)
    conn.commit()

    assert count(observer, "pools", "id", pool_id) == 0
    assert count(observer, "bets", "pool_id", pool_id) == 0
    assert count(observer, "memberships", "pool_id", pool_id) == 0
    for bet_id in bet_ids:
        assert count(observer, "outcomes", "bet_id", bet_id) == 0
        assert count(observer, "picks", "bet_id", bet_id) == 0
    assert count(observer, "picks", "bet_id", kept_id) == 1
    assert repo.get_pool(other_pool_id).bets[0].id == kept_id


@pytest.mark.parametrize("answer_type", ["choice", "text"])
def test_delete_pool_keeps_a_pool_with_a_resolved_bet(repo, conn, observer, ana, answer_type):
    pool_id = make_pool(observer, ana)
    make_bet(observer, pool_id)
    resolved_id, outcomes = make_bet(observer, pool_id, options=2 if answer_type == "choice" else 0,
                                     answer_type=answer_type)
    column, value = ("winning_outcome_id", outcomes[0]) if outcomes else ("text_judgements", "{}")
    observer.execute(f"UPDATE bets SET {column} = %s WHERE id = %s", (value, resolved_id))

    assert not repo.delete_pool(pool_id, ana)
    conn.commit()

    assert count(observer, "bets", "pool_id", pool_id) == 2


def test_delete_pool_deletes_only_its_creators_pool(repo, conn, observer, make_account, ana):
    pool_id = make_pool(observer, ana)
    make_bet(observer, pool_id)

    assert not repo.delete_pool(pool_id, make_account("Bruno"))
    assert not repo.delete_pool("00000000-0000-0000-0000-000000000000", ana)
    conn.commit()

    assert count(observer, "pools", "id", pool_id) == 1


def wait_until_blocked(observer, other) -> None:
    """Waits until `other`'s backend is waiting on a lock another transaction holds."""
    for _ in range(500):
        waiting = observer.execute(
            "SELECT wait_event_type = 'Lock' FROM pg_stat_activity WHERE pid = %s", (other.info.backend_pid,)
        ).fetchone()[0]
        if waiting:
            return
        time.sleep(0.01)
    pytest.fail("the other transaction never waited for the lock")


def test_delete_pool_waits_for_a_resolution_being_written_and_keeps_the_pool(
    repo, conn, observer, database_url, ana
):
    pool_id = make_pool(observer, ana)
    bet_id, (winner, _) = make_bet(observer, pool_id)
    with psycopg.connect(database_url, prepare_threshold=None) as resolver:
        assert PostgresPoolRepository(lambda: resolver).resolve_bet(pool_id, bet_id, winner, LATER) is not None
        with ThreadPoolExecutor(1) as worker:
            deleted = worker.submit(repo.delete_pool, pool_id, ana)
            wait_until_blocked(observer, conn)
            resolver.commit()
            assert not deleted.result(timeout=5)
    conn.commit()

    assert observer.execute("SELECT winning_outcome_id::text FROM bets WHERE id = %s", (bet_id,)).fetchone() == (winner,)


def test_a_resolution_after_the_pool_is_deleted_finds_no_bet(repo, conn, observer, database_url, ana):
    pool_id = make_pool(observer, ana)
    bet_id, (winner, _) = make_bet(observer, pool_id)
    assert repo.delete_pool(pool_id, ana)
    with psycopg.connect(database_url, prepare_threshold=None) as resolver:
        with ThreadPoolExecutor(1) as worker:
            resolved = worker.submit(PostgresPoolRepository(lambda: resolver).resolve_bet, pool_id, bet_id, winner, LATER)
            wait_until_blocked(observer, resolver)
            conn.commit()
            assert resolved.result(timeout=5) is None
        resolver.commit()

    assert count(observer, "pools", "id", pool_id) == 0


def saved_outcomes(observer, bet_id: str) -> list[tuple[str, str]]:
    """(id, label) of each committed Outcome of the Bet, in position order."""
    return observer.execute(
        "SELECT id::text, label FROM outcomes WHERE bet_id = %s ORDER BY position", (bet_id,)
    ).fetchall()


def test_update_bet_saves_only_the_fields_it_sets_and_replaces_the_outcomes(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana)
    bet_id, _ = make_bet(observer, pool_id)
    now = datetime.now(timezone.utc)

    saved = repo.update_bet(pool_id, bet_id, BetChanges(options=("Home", "Away")), now)
    conn.commit()

    assert (saved.statement, saved.presentation, saved.answer_type) == (
        "Who wins?", BetPresentation.RADIO, AnswerType.CHOICE
    )
    assert saved_outcomes(observer, bet_id) == [(option.id, option.label) for option in saved.options]
    assert [option.label for option in saved.options] == ["Home", "Away"]

    restyled = repo.update_bet(
        pool_id, bet_id, BetChanges(statement="Who wins the derby?", presentation=BetPresentation.DROPDOWN), now
    )
    conn.commit()

    assert (restyled.statement, restyled.presentation, restyled.options) == (
        "Who wins the derby?", BetPresentation.DROPDOWN, saved.options
    )
    assert observer.execute("SELECT statement, presentation FROM bets WHERE id = %s", (bet_id,)).fetchone() == (
        "Who wins the derby?", "dropdown"
    )
    assert saved_outcomes(observer, bet_id) == [(option.id, option.label) for option in saved.options]


def test_update_bet_to_a_text_answer_deletes_its_outcomes(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana)
    bet_id, _ = make_bet(observer, pool_id)
    now = datetime.now(timezone.utc)

    text = repo.update_bet(pool_id, bet_id, BetChanges(answer_type=AnswerType.TEXT, options=()), now)
    conn.commit()

    assert (text.answer_type, text.options) == (AnswerType.TEXT, ())
    assert observer.execute("SELECT answer_type FROM bets WHERE id = %s", (bet_id,)).fetchone() == ("text",)
    assert saved_outcomes(observer, bet_id) == []


def test_update_bet_saves_nothing_once_the_deadline_passed_or_the_bet_is_resolved(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana)
    bet_id, (winner, _) = make_bet(observer, pool_id)
    resolved_id, (resolved_winner, _) = make_bet(observer, pool_id)
    observer.execute("UPDATE bets SET winning_outcome_id = %s WHERE id = %s", (resolved_winner, resolved_id))
    now = datetime.now(timezone.utc)

    assert repo.update_bet(pool_id, bet_id, BetChanges(statement="Late"), now + timedelta(days=2)) is None
    assert repo.update_bet(pool_id, resolved_id, BetChanges(statement="Late"), now) is None
    assert repo.update_bet(make_pool(observer, ana), bet_id, BetChanges(statement="Elsewhere"), now) is None
    conn.commit()

    assert observer.execute("SELECT statement FROM bets WHERE pool_id = %s", (pool_id,)).fetchall() == [
        ("Who wins?",), ("Who wins?",)
    ]


def test_update_bet_keeps_structure_once_the_pool_locks(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana)
    bet_id, (first, second) = make_bet(observer, pool_id)
    now = datetime.now(timezone.utc)
    observer.execute("UPDATE pools SET lock_at = %s WHERE id = %s", (now, pool_id))

    refused = repo.update_bet(pool_id, bet_id, BetChanges(options=("C", "D")), now)
    saved = repo.update_bet(pool_id, bet_id, BetChanges(statement="Edited", presentation=BetPresentation.DROPDOWN), now)
    conn.commit()

    assert refused is None
    assert (saved.statement, saved.presentation) == ("Edited", BetPresentation.DROPDOWN)
    assert [outcome_id for outcome_id, _ in saved_outcomes(observer, bet_id)] == [first, second]


def test_update_bet_locks_now_only_before_the_bets_effective_lock(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana)
    open_id, _ = make_bet(observer, pool_id)
    locked_id, _ = make_bet(observer, pool_id)
    now = datetime.now(timezone.utc)
    observer.execute("UPDATE bets SET lock_at = %s WHERE id = %s", (now, locked_id))

    saved = repo.update_bet(pool_id, open_id, BetChanges(lock_at=now, require_unlocked=True), now)
    refused = repo.update_bet(pool_id, locked_id, BetChanges(lock_at=now, require_unlocked=True), now)
    conn.commit()

    assert saved.lock_at == now
    assert refused is None


def saved_times(observer, bet_id: str) -> tuple:
    return observer.execute("SELECT lock_at, deadline FROM bets WHERE id = %s", (bet_id,)).fetchone()


def test_create_bet_saves_its_own_times_and_reads_them_back(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana)
    lock_at, deadline = LATER - timedelta(days=40), LATER - timedelta(days=35)

    bet = repo.create_bet(pool_id, NewBet("Who wins?", ("A", "B"), lock_at=lock_at, deadline=deadline))
    untimed = repo.create_bet(pool_id, NewBet("Who scores?", ("A", "B")))
    conn.commit()

    assert (bet.lock_at, bet.deadline) == (lock_at, deadline)
    assert (untimed.lock_at, untimed.deadline) == (None, None)
    assert saved_times(observer, bet.id) == (lock_at, deadline)
    # Both were created in one transaction, so their order is left to their ids.
    assert {item.id: (item.lock_at, item.deadline) for item in repo.get_pool(pool_id).bets} == {
        bet.id: (lock_at, deadline), untimed.id: (None, None)
    }


def test_update_bet_moves_and_clears_its_own_times(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana)
    bet_id, _ = make_bet(observer, pool_id)
    now = datetime.now(timezone.utc)
    lock_at, deadline = now + timedelta(hours=1), now + timedelta(hours=2)

    timed = repo.update_bet(pool_id, bet_id, BetChanges(lock_at=lock_at, deadline=deadline), now)
    conn.commit()
    assert (timed.lock_at, timed.deadline) == saved_times(observer, bet_id) == (lock_at, deadline)

    moved = repo.update_bet(pool_id, bet_id, BetChanges(statement="Moved", lock_at=None), now)
    conn.commit()
    assert (moved.statement, moved.lock_at, moved.deadline) == ("Moved", None, deadline)
    assert saved_times(observer, bet_id) == (None, deadline)


@pytest.mark.parametrize(
    "changes",
    [
        # The Pool's stored deadline is a day away.
        BetChanges(deadline=datetime.now(timezone.utc) + timedelta(days=2)),
        BetChanges(lock_at=datetime.now(timezone.utc) + timedelta(days=2)),
        # The stored lock is in 2 hours: a deadline before it would break lock <= deadline.
        BetChanges(deadline=datetime.now(timezone.utc) + timedelta(hours=1)),
    ],
    ids=["deadline-after-pool", "lock-after-pool", "deadline-before-stored-lock"],
)
def test_update_bet_saves_no_times_the_stored_rows_no_longer_allow(repo, conn, observer, ana, changes):
    pool_id = make_pool(observer, ana)
    bet_id, _ = make_bet(observer, pool_id)
    observer.execute("UPDATE bets SET lock_at = now() + interval '2 hours' WHERE id = %s", (bet_id,))
    before = saved_times(observer, bet_id)

    assert repo.update_bet(pool_id, bet_id, changes, datetime.now(timezone.utc)) is None
    conn.commit()

    assert saved_times(observer, bet_id) == before


def test_update_bet_follows_the_bets_own_lock_and_deadline(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana)
    locked_id, (first, second) = make_bet(observer, pool_id)
    closed_id, _ = make_bet(observer, pool_id)
    open_id, _ = make_bet(observer, pool_id)
    observer.execute("UPDATE bets SET lock_at = now() - interval '1 hour' WHERE id = %s", (locked_id,))
    observer.execute("UPDATE bets SET deadline = now() - interval '1 hour' WHERE id = %s", (closed_id,))
    now = datetime.now(timezone.utc)

    restructured = repo.update_bet(pool_id, locked_id, BetChanges(options=("C", "D")), now)
    renamed = repo.update_bet(pool_id, locked_id, BetChanges(statement="Renamed"), now)
    closed = repo.update_bet(pool_id, closed_id, BetChanges(statement="Late"), now)
    sibling = repo.update_bet(pool_id, open_id, BetChanges(options=("E", "F")), now)
    conn.commit()

    assert (restructured, closed) == (None, None)
    assert renamed.statement == "Renamed"
    assert [outcome_id for outcome_id, _ in saved_outcomes(observer, locked_id)] == [first, second]
    assert [label for _, label in saved_outcomes(observer, open_id)] == ["E", "F"]
    assert sibling is not None


def test_update_bet_with_picks_saves_the_statement_but_never_the_outcomes(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana)
    bet_id, (first, second) = make_bet(observer, pool_id)
    add_pick(observer, bet_id, ana, first)
    now = datetime.now(timezone.utc)

    assert repo.update_bet(pool_id, bet_id, BetChanges(options=("C", "D")), now) is None
    assert repo.update_bet(pool_id, bet_id, BetChanges(answer_type=AnswerType.CHOICE), now) is None
    saved = repo.update_bet(pool_id, bet_id, BetChanges(statement="Edited"), now)
    conn.commit()

    assert saved.statement == "Edited"
    assert observer.execute("SELECT statement FROM bets WHERE id = %s", (bet_id,)).fetchone() == ("Edited",)
    assert [outcome_id for outcome_id, _ in saved_outcomes(observer, bet_id)] == [first, second]
    assert count(observer, "picks", "bet_id", bet_id) == 1


def test_update_bet_waits_for_a_pick_being_saved_and_then_keeps_its_outcomes(repo, conn, observer, database_url, ana):
    pool_id = make_pool(observer, ana)
    bet_id, (first, second) = make_bet(observer, pool_id)
    now = datetime.now(timezone.utc)

    with ThreadPoolExecutor(max_workers=1) as executor, psycopg.connect(database_url) as picking:
        # Another request saves a Pick and has not committed yet.
        picking.execute("INSERT INTO picks (bet_id, user_id, outcome_id) VALUES (%s, %s, %s)", (bet_id, ana, first))
        pending = executor.submit(repo.update_bet, pool_id, bet_id, BetChanges(options=("C", "D")), now)
        give_up = monotonic() + 5
        while not observer.execute(
            "SELECT 1 FROM pg_locks WHERE NOT granted AND %s = ANY(pg_blocking_pids(pid))",
            (picking.info.backend_pid,),
        ).fetchone():
            assert not pending.done(), "the edit did not wait for the Pick"
            assert monotonic() < give_up, "the edit never reached the Bet's lock"
            sleep(0.02)
        picking.commit()

        assert pending.result(timeout=5) is None
    conn.commit()

    assert [outcome_id for outcome_id, _ in saved_outcomes(observer, bet_id)] == [first, second]
    assert count(observer, "picks", "bet_id", bet_id) == 1


def test_list_pools_logged_out_reads_listed_pools_newest_first_without_members(repo, observer, ana):
    older = make_pool(observer, ana, listed=True, created_at="now() - interval '1 day'")
    newer = make_pool(observer, ana, listed=True)
    unlisted = make_pool(observer, ana)
    bet_id, (winner, _) = make_bet(observer, newer)
    unresolved_id, _ = make_bet(observer, newer)
    observer.execute("UPDATE bets SET winning_outcome_id = %s WHERE id = %s", (winner, bet_id))
    (own_deadline,) = observer.execute(
        "UPDATE bets SET deadline = now() + interval '1 hour' WHERE id = %s RETURNING deadline", (unresolved_id,)
    ).fetchone()

    items = [item for item in repo.list_pools() if item.pool.id in {older, newer, unlisted}]

    assert [item.pool.id for item in items] == [newer, older]
    # Only the unresolved Bets' own deadlines, so the model counts those awaiting Resolution (US47).
    assert [(item.bet_count, item.unresolved_bet_deadlines) for item in items] == [(2, (own_deadline,)), (0, ())]
    assert items[0].pool.creator == items[0].pool.decider == UserSummary(ana, "Ana")
    assert items[0].pool.memberships == ()


def test_list_pools_logged_in_reads_only_the_viewers_membership(repo, observer, make_account, ana):
    bruno, carla = make_account("Bruno"), make_account("Carla")
    pool_id = make_pool(observer, ana, listed=True)
    add_member(observer, pool_id, bruno, "requested")
    add_member(observer, pool_id, carla)

    (item,) = [item for item in repo.list_pools(viewer_id=bruno) if item.pool.id == pool_id]

    assert [(m.user.id, m.status) for m in item.pool.memberships] == [(bruno, MembershipStatus.REQUESTED)]
    assert item.pool.membership_of(carla) == MembershipStatus.NONE


def test_list_pools_mine_reads_the_pools_where_the_viewer_is_a_member(repo, observer, make_account, ana):
    bruno = make_account("Bruno")
    unlisted = make_pool(observer, ana)
    requested = make_pool(observer, ana, listed=True)
    make_pool(observer, ana, listed=True)
    add_member(observer, unlisted, bruno)
    add_member(observer, requested, bruno, "requested")

    items = repo.list_pools(mine_of=bruno, viewer_id=bruno)

    assert [item.pool.id for item in items] == [unlisted]
    assert items[0].pool.membership_of(bruno) == MembershipStatus.MEMBER
    assert repo.list_pools(mine_of=make_account("Carla"), viewer_id=None) == []


def test_list_pools_literal_name_search_escapes_regex_metacharacters(repo, observer, ana):
    literal = make_named_pool(observer, ana, "Literal a.b")
    other = make_named_pool(observer, ana, "Literal axb")
    percent = make_named_pool(observer, ana, "50%_off")
    ids = {literal, other, percent}

    found = {item.pool.id for item in repo.list_pools(search=PoolSearch("a.b")) if item.pool.id in ids}
    percent_found = {
        item.pool.id for item in repo.list_pools(search=PoolSearch("50%_off")) if item.pool.id in ids
    }

    assert found == {literal}
    assert percent_found == {percent}


def test_list_pools_regex_name_search_matches_case_insensitively(repo, observer, ana):
    world_cup = make_named_pool(observer, ana, "World Cup")
    euro = make_named_pool(observer, ana, "Euro")
    ids = {world_cup, euro}

    found = {item.pool.id for item in repo.list_pools(search=PoolSearch("^world", regex=True)) if item.pool.id in ids}

    assert found == {world_cup}


def test_list_pools_search_excludes_unlisted_pools_for_a_logged_out_viewer(repo, observer, ana):
    listed = make_named_pool(observer, ana, "Searchable Cup", listed=True)
    unlisted = make_named_pool(observer, ana, "Searchable Secret", listed=False)
    ids = {listed, unlisted}

    found = {item.pool.id for item in repo.list_pools(search=PoolSearch("searchable")) if item.pool.id in ids}

    assert found == {listed}


def test_list_pools_regex_search_uses_the_postgres_dialect(repo, observer, ana):
    world_cup = make_named_pool(observer, ana, "World Cup")
    cupcake = make_named_pool(observer, ana, "Cupcake")
    ids = {world_cup, cupcake}

    found = {item.pool.id for item in repo.list_pools(search=PoolSearch(r"\mcup\M", regex=True)) if item.pool.id in ids}

    assert found == {world_cup}


def test_list_pools_creator_filter_reads_only_that_users_pools(repo, observer, make_account, ana):
    bruno = make_account("Bruno")
    anas = make_named_pool(observer, ana, "Ana Cup")
    brunos = make_named_pool(observer, bruno, "Bruno Cup")

    found = [item.pool.id for item in repo.list_pools(creator_id=ana)]

    assert found == [anas]
    assert brunos not in found


def test_list_pools_creator_filter_combines_with_membership_and_search(repo, observer, make_account, ana):
    bruno = make_account("Bruno")
    joined = make_named_pool(observer, bruno, "Bruno joined", listed=False)
    make_named_pool(observer, bruno, "Bruno secret", listed=False)
    anas = make_named_pool(observer, ana, "Ana joined", listed=False)
    add_member(observer, joined, ana)

    mine_by_bruno = repo.list_pools(mine_of=ana, viewer_id=ana, creator_id=bruno)
    searched = repo.list_pools(mine_of=ana, viewer_id=ana, search=PoolSearch("joined"), creator_id=ana)

    assert [item.pool.id for item in mine_by_bruno] == [joined]
    assert [item.pool.id for item in searched] == [anas]


def test_list_pools_member_filter_keeps_explore_listed_only(repo, observer, make_account, ana):
    bruno = make_account("Bruno")
    joined = make_pool(observer, ana, listed=True)
    secret = make_pool(observer, ana)
    requested = make_pool(observer, ana, listed=True)
    make_pool(observer, ana, listed=True)
    add_member(observer, joined, bruno)
    add_member(observer, secret, bruno)
    add_member(observer, requested, bruno, "requested")

    assert [item.pool.id for item in repo.list_pools(member_id=bruno)] == [joined]
    assert repo.list_pools(member_id=make_account("Carla")) == []


def test_list_pools_mine_and_member_filter_intersect_without_listed_only(repo, observer, make_account, ana):
    bruno = make_account("Bruno")
    make_pool(observer, ana)
    both = make_pool(observer, ana)
    make_pool(observer, bruno)
    add_member(observer, both, bruno)  # each Creator is already a Member of their own Pools

    items = repo.list_pools(mine_of=ana, viewer_id=ana, member_id=bruno)

    assert [item.pool.id for item in items] == [both]
    assert items[0].pool.membership_of(ana) == MembershipStatus.MEMBER


def test_list_pools_mine_with_the_viewer_as_member_filter_reads_the_viewers_pools(repo, observer, ana):
    secret = make_pool(observer, ana)  # its Creator is already a Member

    assert [item.pool.id for item in repo.list_pools(mine_of=ana, viewer_id=ana, member_id=ana)] == [secret]


def test_list_pools_a_pattern_postgres_rejects_returns_none(repo):
    assert repo.list_pools(search=PoolSearch("(", regex=True)) is None


def test_list_pools_bounds_a_search_with_a_statement_timeout_until_the_transaction_ends(repo, conn):
    unbounded = conn.execute("SHOW statement_timeout").fetchone()[0]

    repo.list_pools()
    assert conn.execute("SHOW statement_timeout").fetchone()[0] == unbounded

    repo.list_pools(search=PoolSearch("cup"))
    assert conn.execute("SHOW statement_timeout").fetchone()[0] == "8s"

    conn.rollback()
    assert conn.execute("SHOW statement_timeout").fetchone()[0] == unbounded


def test_list_pools_a_search_past_its_statement_timeout_returns_none(repo, database_url, monkeypatch):
    # The timeout also counts time spent waiting on a lock, so a held lock makes the search outlive it.
    monkeypatch.setattr(repository, "_SEARCH_STATEMENT_TIMEOUT", "200ms")
    with psycopg.connect(database_url) as holder:
        holder.execute("LOCK TABLE pools IN ACCESS EXCLUSIVE MODE")

        assert repo.list_pools(search=PoolSearch("cup")) is None


def test_pick_visibility_defaults_for_old_pools_and_saves_on_create_and_update(
    repo, conn, observer, make_account, ana
):
    legacy_id = make_pool(observer, ana)
    legacy = repo.get_pool(legacy_id)
    assert (legacy.pick_visibility, legacy.reveal_at) == (PickVisibility.AT_BET_DEADLINE, None)

    timed = repo.create_pool(new_pool(
        ana, pick_visibility=PickVisibility.AT_REVEAL_TIME, reveal_at=LATER
    ))
    conn.commit()
    assert (timed.pick_visibility, timed.reveal_at) == (PickVisibility.AT_REVEAL_TIME, LATER)
    assert observer.execute(
        "SELECT pick_visibility, reveal_at FROM pools WHERE id = %s", (timed.id,)
    ).fetchone() == ("at_reveal_time", LATER)

    now = datetime.now(timezone.utc)
    always = repo.update_pool(
        timed.id, PoolChanges(pick_visibility=PickVisibility.ALWAYS, reveal_at=None), now
    )
    conn.commit()
    assert (always.pick_visibility, always.reveal_at) == (PickVisibility.ALWAYS, None)


def test_update_pool_refuses_a_visibility_change_that_would_hide_a_revealed_bet(
    repo, observer, ana
):
    pool_id = make_pool(observer, ana, deadline="now() - interval '1 day'")
    make_bet(observer, pool_id)
    now = datetime.now(timezone.utc)

    hidden = repo.update_pool(
        pool_id,
        PoolChanges(pick_visibility=PickVisibility.AT_REVEAL_TIME, reveal_at=now + timedelta(days=30)),
        now,
    )

    assert hidden is None
    assert repo.get_pool(pool_id).pick_visibility == PickVisibility.AT_BET_DEADLINE


def test_update_pool_refuses_hiding_a_bet_revealed_at_its_own_deadline_but_not_a_still_open_one(
    repo, observer, ana
):
    # Two open Pools, one with a Bet past its own deadline, so revealed at the Bet's deadline (US47)
    revealed_id = make_pool(observer, ana)
    bet_id, _ = make_bet(observer, revealed_id)
    observer.execute("UPDATE bets SET deadline = now() - interval '1 hour' WHERE id = %s", (bet_id,))
    open_id = make_pool(observer, ana)
    make_bet(observer, open_id)
    now = datetime.now(timezone.utc)
    to_pool_deadline = PoolChanges(pick_visibility=PickVisibility.AT_POOL_DEADLINE)

    assert repo.update_pool(revealed_id, to_pool_deadline, now) is None
    assert repo.get_pool(revealed_id).pick_visibility == PickVisibility.AT_BET_DEADLINE
    assert repo.update_pool(open_id, to_pool_deadline, now).pick_visibility == PickVisibility.AT_POOL_DEADLINE


def test_update_pool_cannot_hide_a_bet_that_revealed_after_the_edit_started(repo, observer, ana):
    pool_id = make_pool(observer, ana, deadline="now() - interval '1 minute'")
    make_bet(observer, pool_id)
    original = repo.get_pool(pool_id)
    edit_started = original.deadline - timedelta(minutes=1)
    changes = PoolChanges(
        deadline=original.deadline + timedelta(days=1),
        pick_visibility=PickVisibility.AT_POOL_DEADLINE,
    )

    assert repo.update_pool(pool_id, changes, edit_started) is None
    saved = repo.get_pool(pool_id)
    assert saved.deadline == original.deadline
    assert saved.pick_visibility == original.pick_visibility


def test_update_pool_without_a_deadline_saves_even_after_the_deadline(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana, deadline="now() - interval '1 day'")
    now = datetime.now(timezone.utc)

    saved = repo.update_pool(pool_id, PoolChanges(name="New Name", description="", listed=True), now)
    conn.commit()

    assert (saved.name, saved.description, saved.listed) == ("New Name", "", True)
    assert observer.execute("SELECT name, listed FROM pools WHERE id = %s", (pool_id,)).fetchone() == ("New Name", True)


def test_update_pool_saves_a_new_deadline_only_while_the_stored_one_is_after_now(repo, conn, observer, ana):
    open_id = make_pool(observer, ana)
    closed_id = make_pool(observer, ana, deadline="now() - interval '1 day'")
    now = datetime.now(timezone.utc)

    opened = repo.update_pool(open_id, PoolChanges(deadline=LATER), now)
    refused = repo.update_pool(closed_id, PoolChanges(name="New Name", deadline=LATER), now)
    conn.commit()

    assert opened.deadline == LATER
    assert refused is None
    assert observer.execute("SELECT name FROM pools WHERE id = %s", (closed_id,)).fetchone() == ("Cup",)


def test_update_pool_with_no_changes_returns_the_pool_as_it_is(repo, observer, ana):
    pool_id = make_pool(observer, ana)
    now = datetime.now(timezone.utc)

    unchanged = repo.update_pool(pool_id, PoolChanges(), now)

    assert unchanged == repo.get_pool(pool_id)
    assert repo.update_pool("00000000-0000-0000-0000-000000000000", PoolChanges(), now) is None


def saved_lock(observer, pool_id: str):
    return observer.execute("SELECT lock_at FROM pools WHERE id = %s", (pool_id,)).fetchone()[0]


def test_update_pool_saves_a_lock_time_no_later_than_the_stored_deadline(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana, deadline="now() + interval '2 days'")
    now = datetime.now(timezone.utc)
    lock_at = now + timedelta(days=1)

    saved = repo.update_pool(pool_id, PoolChanges(lock_at=lock_at), now)
    too_late = repo.update_pool(pool_id, PoolChanges(lock_at=now + timedelta(days=3)), now)
    conn.commit()

    assert saved.lock_at == lock_at
    assert too_late is None
    assert saved_lock(observer, pool_id) == lock_at
    assert {item.pool.id: item.pool.lock_at for item in repo.list_pools(mine_of=ana)} == {pool_id: lock_at}


def test_update_pool_clears_the_lock_time_only_before_the_deadline(repo, conn, observer, ana):
    open_id = make_pool(observer, ana)
    closed_id = make_pool(observer, ana, deadline="now() - interval '1 day'")
    observer.execute("UPDATE pools SET lock_at = deadline - interval '1 hour' WHERE id IN (%s, %s)", (open_id, closed_id))
    now = datetime.now(timezone.utc)

    cleared = repo.update_pool(open_id, PoolChanges(lock_at=None), now)
    refused = repo.update_pool(closed_id, PoolChanges(lock_at=None), now)
    conn.commit()

    assert cleared.lock_at is None
    assert saved_lock(observer, open_id) is None
    assert refused is None
    assert saved_lock(observer, closed_id) is not None


def test_update_pool_locks_now_only_while_the_lock_has_not_passed(repo, conn, observer, ana):
    unlocked_id = make_pool(observer, ana)
    locked_id = make_pool(observer, ana)
    observer.execute("UPDATE pools SET lock_at = now() - interval '1 hour' WHERE id = %s", (locked_id,))
    earlier_lock = saved_lock(observer, locked_id)
    now = datetime.now(timezone.utc)

    locked = repo.update_pool(unlocked_id, PoolChanges(lock_at=now, require_unlocked=True), now)
    refused = repo.update_pool(locked_id, PoolChanges(lock_at=now, require_unlocked=True), now)
    conn.commit()

    assert locked.lock_at == now
    assert saved_lock(observer, unlocked_id) == now
    assert refused is None
    assert saved_lock(observer, locked_id) == earlier_lock


def test_update_pool_refuses_a_deadline_earlier_than_the_stored_lock(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana, deadline="now() + interval '3 days'")
    observer.execute("UPDATE pools SET lock_at = now() + interval '2 days' WHERE id = %s", (pool_id,))
    now = datetime.now(timezone.utc)

    refused = repo.update_pool(pool_id, PoolChanges(deadline=now + timedelta(days=1)), now)
    moved = repo.update_pool(pool_id, PoolChanges(deadline=now + timedelta(days=1), lock_at=None), now)
    conn.commit()

    assert refused is None
    assert (moved.deadline, moved.lock_at) == (now + timedelta(days=1), None)
    saved = observer.execute("SELECT deadline, lock_at FROM pools WHERE id = %s", (pool_id,)).fetchone()
    assert saved == (now + timedelta(days=1), None)


def test_add_join_request_saves_one_pending_request(repo, conn, observer, make_account, ana):
    bruno = make_account("Bruno")
    pool_id = make_pool(observer, ana)
    request = Membership(UserSummary(bruno, ""), MembershipStatus.REQUESTED, datetime.now(timezone.utc))

    saved = repo.add_join_request(pool_id, request)
    conn.commit()

    assert (saved.user, saved.status) == (UserSummary(bruno, "Bruno"), MembershipStatus.REQUESTED)
    assert repo.add_join_request(pool_id, request) is None
    assert saved_memberships(observer, pool_id) == {(ana, "member"), (bruno, "requested")}


def test_approve_join_request_approves_only_a_pending_request(repo, conn, observer, make_account, ana):
    bruno, carla = make_account("Bruno"), make_account("Carla")
    pool_id = make_pool(observer, ana)
    add_member(observer, pool_id, bruno, "requested")

    approved = repo.approve_join_request(pool_id, bruno)
    conn.commit()

    assert (approved.user, approved.status) == (UserSummary(bruno, "Bruno"), MembershipStatus.MEMBER)
    assert repo.approve_join_request(pool_id, bruno) is None
    assert repo.approve_join_request(pool_id, carla) is None
    assert saved_memberships(observer, pool_id) == {(ana, "member"), (bruno, "member")}


def test_approve_all_join_requests_approves_only_this_pools_requests_oldest_first(
    repo, conn, observer, make_account, ana
):
    bruno, carla, dani = make_account("Bruno"), make_account("Carla"), make_account("Dani")
    pool_id, other_pool_id = make_pool(observer, ana), make_pool(observer, ana)
    add_member(observer, pool_id, carla, "requested", "now() + interval '2 minutes'")
    add_member(observer, pool_id, bruno, "requested", "now() + interval '1 minute'")
    add_member(observer, other_pool_id, dani, "requested")

    approved = repo.approve_all_join_requests(pool_id)
    conn.commit()

    assert [(item.user, item.status) for item in approved] == [
        (UserSummary(bruno, "Bruno"), MembershipStatus.MEMBER),
        (UserSummary(carla, "Carla"), MembershipStatus.MEMBER),
    ]
    assert saved_memberships(observer, pool_id) == {(ana, "member"), (bruno, "member"), (carla, "member")}
    assert saved_memberships(observer, other_pool_id) == {(ana, "member"), (dani, "requested")}


def test_delete_membership_deletes_only_a_row_with_that_status(repo, conn, observer, make_account, ana):
    bruno, carla = make_account("Bruno"), make_account("Carla")
    pool_id = make_pool(observer, ana)
    add_member(observer, pool_id, bruno)
    add_member(observer, pool_id, carla, "requested")

    assert not repo.delete_membership(pool_id, carla, MembershipStatus.MEMBER)
    assert repo.delete_membership(pool_id, bruno, MembershipStatus.MEMBER)
    conn.commit()

    assert saved_memberships(observer, pool_id) == {(ana, "member"), (carla, "requested")}

"""PostgresPoolRepository against the local Supabase Postgres (ADR 0012). Writes are checked
from a separate connection, so a test only passes once the repository's change is committed."""

import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import psycopg
import pytest

from pools.answers import AnswerType
from pools.models import (
    BetPresentation,
    Membership,
    MembershipStatus,
    NewBet,
    NewPool,
    PoolChanges,
    UserSummary,
)
from pools.repository import PostgresPoolRepository
from tests.integration.conftest import make_bet, make_pool

LATER = datetime.now(timezone.utc) + timedelta(days=30)


@pytest.fixture
def repo(conn):
    return PostgresPoolRepository(lambda: conn)


def new_pool(creator_id: str, *, decider_id: str | None = None, listed: bool = False, deadline=LATER) -> NewPool:
    return NewPool(
        name="World Cup",
        description="Group stage",
        deadline=deadline,
        creator=UserSummary(creator_id, ""),
        decider=UserSummary(decider_id or creator_id, ""),
        listed=listed,
    )


def test_create_pool_saves_it_with_its_creator_as_member_and_its_decider(repo, conn, observer, make_account, ana):
    bruno = make_account("Bruno")

    pool = repo.create_pool(new_pool(ana, decider_id=bruno, listed=True))
    conn.commit()

    assert (pool.name, pool.description, pool.deadline, pool.listed) == ("World Cup", "Group stage", LATER, True)
    assert (pool.creator, pool.decider) == (UserSummary(ana, "Ana"), UserSummary(bruno, "Bruno"))
    assert [(item.user, item.status) for item in pool.memberships] == [(UserSummary(ana, "Ana"), MembershipStatus.MEMBER)]
    assert pool.bets == ()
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

    resolved = repo.resolve_bet(pool_id, bet_id, second)
    conn.commit()

    assert resolved.resolution.winning_outcome_id == second
    assert [option.id for option in resolved.options] == [first, second]
    assert repo.resolve_bet(pool_id, bet_id, first) is None
    assert repo.get_pool(pool_id).bets[0].resolution.winning_outcome_id == second


def test_resolve_text_bet_saves_the_judgements_once(repo, conn, observer, ana):
    pool_id = make_pool(observer, ana)
    bet_id, _ = make_bet(observer, pool_id, options=0, answer_type="text")
    judgements = {"00000000-0000-0000-0000-000000000001": True}

    resolved = repo.resolve_text_bet(pool_id, bet_id, judgements)
    conn.commit()

    assert resolved.resolution.judgements == judgements
    assert repo.resolve_text_bet(pool_id, bet_id, {}) is None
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
        assert PostgresPoolRepository(lambda: resolver).resolve_bet(pool_id, bet_id, winner) is not None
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
            resolved = worker.submit(PostgresPoolRepository(lambda: resolver).resolve_bet, pool_id, bet_id, winner)
            wait_until_blocked(observer, resolver)
            conn.commit()
            assert resolved.result(timeout=5) is None
        resolver.commit()

    assert count(observer, "pools", "id", pool_id) == 0


def test_list_pools_logged_out_reads_listed_pools_newest_first_without_members(repo, observer, ana):
    older = make_pool(observer, ana, listed=True, created_at="now() - interval '1 day'")
    newer = make_pool(observer, ana, listed=True)
    unlisted = make_pool(observer, ana)
    bet_id, (winner, _) = make_bet(observer, newer)
    make_bet(observer, newer)
    observer.execute("UPDATE bets SET winning_outcome_id = %s WHERE id = %s", (winner, bet_id))

    items = [item for item in repo.list_pools() if item.pool.id in {older, newer, unlisted}]

    assert [item.pool.id for item in items] == [newer, older]
    assert [(item.bet_count, item.unresolved_bet_count) for item in items] == [(2, 1), (0, 0)]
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

    items = repo.list_pools(member_id=bruno, viewer_id=bruno)

    assert [item.pool.id for item in items] == [unlisted]
    assert items[0].pool.membership_of(bruno) == MembershipStatus.MEMBER
    assert repo.list_pools(member_id=make_account("Carla"), viewer_id=None) == []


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

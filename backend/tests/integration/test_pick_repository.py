"""PostgresPickRepository against the local Supabase Postgres (ADR 0012). Writes are checked
from a separate connection, so a test only passes once the repository's change is committed."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from time import monotonic, sleep

import psycopg
import pytest

from picks.repository import PostgresPickRepository
from pools.answers import AnswerType, ChoiceAnswer, TextAnswer
from pools.models import BetChanges
from pools.repository import PostgresPoolRepository
from tests.integration.conftest import make_bet, make_pool
from users.models import User


@pytest.fixture
def repo(conn):
    return PostgresPickRepository(lambda: conn)


def saved_answers(observer, bet_id: str) -> set[tuple]:
    """(user_id, outcome_id, answer_text) of each committed Pick on the Bet."""
    rows = observer.execute(
        "SELECT user_id::text, outcome_id::text, answer_text FROM picks WHERE bet_id = %s", (bet_id,)
    ).fetchall()
    return set(rows)


@pytest.fixture
def pool_id(observer, ana):
    return make_pool(observer, ana)


def test_create_saves_a_choice_pick_with_its_user(repo, conn, observer, ana, pool_id):
    bet_id, (first, _) = make_bet(observer, pool_id)

    pick = repo.create_or_replace(bet_id, ana, ChoiceAnswer(first))
    conn.commit()

    assert (pick.bet_id, pick.user_id, pick.answer, pick.user) == (bet_id, ana, ChoiceAnswer(first), User(ana, "Ana"))
    assert pick.created_at.tzinfo is not None
    assert saved_answers(observer, bet_id) == {(ana, first, None)}


def test_replacing_keeps_one_pick_with_the_new_answer(repo, conn, observer, ana, pool_id):
    bet_id, (first, second) = make_bet(observer, pool_id)
    created = repo.create_or_replace(bet_id, ana, ChoiceAnswer(first))

    replaced = repo.create_or_replace(bet_id, ana, ChoiceAnswer(second))
    conn.commit()

    assert (replaced.id, replaced.answer) == (created.id, ChoiceAnswer(second))
    assert saved_answers(observer, bet_id) == {(ana, second, None)}


def test_create_saves_nothing_when_the_answer_no_longer_fits_the_bet(repo, conn, observer, ana, pool_id):
    bet_id, (first, _) = make_bet(observer, pool_id)
    text_bet_id, _ = make_bet(observer, pool_id, options=0, answer_type="text")
    resolved_id, (winner, _) = make_bet(observer, pool_id)
    observer.execute("UPDATE bets SET winning_outcome_id = %s WHERE id = %s", (winner, resolved_id))
    _, (elsewhere, _) = make_bet(observer, pool_id)

    assert repo.create_or_replace(bet_id, ana, TextAnswer("Mbappé")) is None
    assert repo.create_or_replace(text_bet_id, ana, ChoiceAnswer(first)) is None
    assert repo.create_or_replace(resolved_id, ana, ChoiceAnswer(winner)) is None
    assert repo.create_or_replace(bet_id, ana, ChoiceAnswer(elsewhere)) is None
    conn.commit()

    assert observer.execute(
        "SELECT count(*) FROM picks WHERE bet_id = ANY(%s::uuid[])", ([bet_id, text_bet_id, resolved_id],)
    ).fetchone() == (0,)


@pytest.mark.parametrize(
    "answer_type, changes, answer",
    [
        ("text", BetChanges(answer_type=AnswerType.CHOICE, options=("A", "B")), lambda outcomes: TextAnswer("Messi")),
        ("choice", BetChanges(options=("C", "D")), lambda outcomes: ChoiceAnswer(outcomes[0])),
    ],
    ids=["answer type changed", "outcomes replaced"],
)
def test_create_waits_for_a_bet_edit_and_then_saves_nothing(
    conn, observer, database_url, ana, pool_id, answer_type, changes, answer
):
    bet_id, outcomes = make_bet(observer, pool_id, options=0 if answer_type == "text" else 2, answer_type=answer_type)
    # The Pick request checked its answer against the Bet before the edit changed it.
    stale = answer(outcomes)
    PostgresPoolRepository(lambda: conn).update_bet(pool_id, bet_id, changes, datetime.now(timezone.utc))

    with ThreadPoolExecutor(max_workers=1) as executor, psycopg.connect(database_url) as picking:
        pending = executor.submit(PostgresPickRepository(lambda: picking).create_or_replace, bet_id, ana, stale)
        give_up = monotonic() + 5
        while not observer.execute(
            "SELECT 1 FROM pg_locks WHERE NOT granted AND %s = ANY(pg_blocking_pids(pid))",
            (conn.info.backend_pid,),
        ).fetchone():
            assert not pending.done(), "the Pick did not wait for the edit"
            assert monotonic() < give_up, "the Pick never reached the Bet's lock"
            sleep(0.02)
        conn.commit()

        assert pending.result(timeout=5) is None
        picking.commit()

    assert saved_answers(observer, bet_id) == set()


def test_list_all_picks_returns_every_users_picks_on_the_bets_oldest_first(
    repo, observer, make_account, ana, pool_id
):
    bruno = make_account("Bruno")
    bet_id, (first, second) = make_bet(observer, pool_id)
    other_bet_id, (other, _) = make_bet(observer, pool_id)
    elsewhere_id, (elsewhere, _) = make_bet(observer, pool_id)
    repo.create_or_replace(bet_id, bruno, ChoiceAnswer(second))
    repo.create_or_replace(other_bet_id, ana, ChoiceAnswer(other))
    repo.create_or_replace(bet_id, ana, ChoiceAnswer(first))
    repo.create_or_replace(elsewhere_id, ana, ChoiceAnswer(elsewhere))

    picks = repo.list_all_picks((bet_id, other_bet_id))

    # One transaction shares one now(), so equal timestamps fall back to id order.
    assert sorted(picks, key=lambda pick: (pick.created_at, pick.id)) == picks
    assert {(pick.bet_id, pick.user, pick.answer) for pick in picks} == {
        (bet_id, User(bruno, "Bruno"), ChoiceAnswer(second)),
        (other_bet_id, User(ana, "Ana"), ChoiceAnswer(other)),
        (bet_id, User(ana, "Ana"), ChoiceAnswer(first)),
    }


def test_list_user_picks_returns_only_that_users_picks(repo, observer, make_account, ana, pool_id):
    bruno = make_account("Bruno")
    bet_id, (first, second) = make_bet(observer, pool_id)
    repo.create_or_replace(bet_id, bruno, ChoiceAnswer(second))
    mine = repo.create_or_replace(bet_id, ana, ChoiceAnswer(first))

    assert repo.list_user_picks((bet_id,), ana) == [mine]


def test_pool_ids_with_picks_names_each_pool_once(repo, observer, make_account, ana, pool_id):
    bruno = make_account("Bruno")
    other_pool_id = make_pool(observer, ana)
    unplayed_pool_id = make_pool(observer, ana)
    for _ in range(2):
        bet_id, (first, _) = make_bet(observer, pool_id)
        repo.create_or_replace(bet_id, ana, ChoiceAnswer(first))
    other_bet_id, (other, _) = make_bet(observer, other_pool_id)
    repo.create_or_replace(other_bet_id, ana, ChoiceAnswer(other))
    unplayed_bet_id, (unplayed, _) = make_bet(observer, unplayed_pool_id)
    repo.create_or_replace(unplayed_bet_id, bruno, ChoiceAnswer(unplayed))

    assert repo.pool_ids_with_picks(ana) == {pool_id, other_pool_id}
    assert repo.pool_ids_with_picks(make_account("Carla")) == set()


def test_text_pick_ids_for_resolution_counts_every_pick_on_the_bet(repo, observer, make_account, ana, pool_id):
    bet_id, _ = make_bet(observer, pool_id, options=0, answer_type="text")
    other_bet_id, _ = make_bet(observer, pool_id, options=0, answer_type="text")
    messi = repo.create_or_replace(bet_id, ana, TextAnswer("Messi"))
    ronaldo = repo.create_or_replace(bet_id, make_account("Bruno"), TextAnswer("Ronaldo"))
    repo.create_or_replace(other_bet_id, ana, TextAnswer("Pelé"))

    assert repo.text_pick_ids_for_resolution(bet_id) == ({messi.id, ronaldo.id}, 2)


def test_text_pick_ids_for_resolution_of_a_bet_without_picks_is_empty(repo, observer, pool_id):
    bet_id, _ = make_bet(observer, pool_id, options=0, answer_type="text")

    assert repo.text_pick_ids_for_resolution(bet_id) == (set(), 0)


def test_delete_user_picks_deletes_only_that_users_picks_on_the_bets(
    repo, conn, observer, make_account, ana, pool_id
):
    bruno = make_account("Bruno")
    bet_id, (first, second) = make_bet(observer, pool_id)
    other_bet_id, (other, _) = make_bet(observer, pool_id)
    kept_bet_id, (kept, _) = make_bet(observer, pool_id)
    repo.create_or_replace(bet_id, ana, ChoiceAnswer(first))
    repo.create_or_replace(bet_id, bruno, ChoiceAnswer(second))
    repo.create_or_replace(other_bet_id, ana, ChoiceAnswer(other))
    repo.create_or_replace(kept_bet_id, ana, ChoiceAnswer(kept))

    deleted = repo.delete_user_picks((bet_id, other_bet_id), ana)
    conn.commit()

    assert deleted == 2
    assert saved_answers(observer, bet_id) == {(bruno, second, None)}
    assert saved_answers(observer, other_bet_id) == set()
    assert saved_answers(observer, kept_bet_id) == {(ana, kept, None)}


def test_delete_user_picks_without_picks_deletes_none(repo, observer, ana, pool_id):
    bet_id, _ = make_bet(observer, pool_id)

    assert repo.delete_user_picks((bet_id,), ana) == 0

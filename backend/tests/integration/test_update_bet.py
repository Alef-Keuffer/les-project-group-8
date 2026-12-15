"""US50 persistence tests against a migrated, disposable local Postgres database."""

import os
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from time import monotonic, sleep
from urllib.parse import urlsplit
from uuid import uuid4

import psycopg
import pytest

from pools.answers import AnswerType
from pools.models import BetChanges, BetPresentation
from pools.repository import SupabasePoolRepository
from shared.db import connect_to_postgres


@pytest.fixture
def edit_bet():
    if urlsplit(os.getenv("DATABASE_URL", "")).hostname not in ("127.0.0.1", "localhost"):
        pytest.skip("needs a migrated local DATABASE_URL")
    creator, pool, bet = (str(uuid4()) for _ in range(3))
    with connect_to_postgres() as db:
        db.execute("INSERT INTO auth.users (id, email) VALUES (%s, %s)", (creator, f"{creator}@example.test"))
        db.execute(
            """INSERT INTO public.pools (id, name, deadline, creator_id, decider_id)
               VALUES (%s, 'Edit test', now() + interval '1 day', %s, %s)""",
            (pool, creator, creator),
        )
        db.execute("INSERT INTO public.bets (id, pool_id, statement) VALUES (%s, %s, 'Original')", (bet, pool))

    def edit(changes, now=None):
        return SupabasePoolRepository(None).update_bet(pool, bet, changes, now or datetime.now(timezone.utc))

    try:
        yield edit, creator, pool, bet
    finally:
        with connect_to_postgres() as db:
            db.execute("DELETE FROM public.pools WHERE id = %s", (pool,))
            db.execute("DELETE FROM auth.users WHERE id = %s", (creator,))


def test_edit_preserves_omitted_fields_and_clears_options_for_text(edit_bet):
    edit, *_ = edit_bet
    saved = edit(BetChanges(statement="Updated?", options=("Home", "Away"), presentation=BetPresentation.DROPDOWN))
    assert [option.label for option in saved.options] == ["Home", "Away"]
    assert saved.presentation == BetPresentation.DROPDOWN
    text = edit(BetChanges(answer_type=AnswerType.TEXT, options=()))
    assert text.statement == "Updated?"
    assert text.answer_type == AnswerType.TEXT
    assert text.options == ()


def test_failed_replacement_preserves_original_outcome_ids(edit_bet):
    edit, *_ = edit_bet
    original = edit(BetChanges(options=("A", "B")))
    with pytest.raises(psycopg.errors.NotNullViolation):
        edit(BetChanges(options=("C", None)))
    assert edit(BetChanges(statement="Edited")).options == original.options


def test_edit_checks_both_clocks(edit_bet):
    edit, _, pool, _ = edit_bet
    now = datetime.now(timezone.utc)
    assert edit(BetChanges(statement="Late"), now + timedelta(days=2)) is None
    with connect_to_postgres() as db:
        db.execute("UPDATE public.pools SET deadline = now() WHERE id = %s", (pool,))
    assert edit(BetChanges(statement="Late"), now - timedelta(hours=1)) is None


def test_in_flight_pick_blocks_replacement_but_allows_statement_edit(edit_bet):
    edit, creator, _, bet = edit_bet
    original = edit(BetChanges(options=("A", "B")))
    with ThreadPoolExecutor(max_workers=1) as executor:
        with connect_to_postgres() as db:
            db.execute(
                "INSERT INTO public.picks (bet_id, outcome_id, user_id) VALUES (%s, %s, %s)",
                (bet, original.options[0].id, creator),
            )
            pending = executor.submit(edit, BetChanges(options=("C", "D")))
            deadline = monotonic() + 5
            while not db.execute(
                """SELECT 1 FROM pg_locks
                   WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))"""
            ).fetchone():
                assert not pending.done(), "edit did not wait for the Pick"
                assert monotonic() < deadline, "edit never reached the Bet lock"
                sleep(0.02)
        assert pending.result(timeout=5) is None
    saved = edit(BetChanges(statement="Edited"))
    assert saved.statement == "Edited"
    assert saved.options == original.options

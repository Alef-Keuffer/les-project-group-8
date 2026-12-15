"""US52: exercise both database lock orders against a disposable local Supabase."""

import os
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from time import monotonic, sleep
from urllib.parse import urlsplit
from uuid import uuid4

import psycopg
import pytest
from supabase import create_client

from pools.repository import SupabasePoolRepository
from pools.states import PoolHasResolvedBet
from shared.db import connect_to_postgres


@dataclass(frozen=True)
class PoolWithPick:
    creator_id: str
    pool_id: str
    bet_id: str
    sibling_id: str
    outcome_id: str


@pytest.fixture
def live_pool():
    url = os.environ.get("SUPABASE_URL", "")
    database_url = os.environ.get("DATABASE_URL", "")
    secret = os.environ.get("SUPABASE_KEY")
    if not secret or any(urlsplit(value).hostname != "127.0.0.1" for value in (url, database_url)):
        pytest.skip("needs a disposable local Supabase with Postgres and the secret key")
    supabase = create_client(url, secret)
    creator = supabase.auth.admin.create_user({
        "email": f"us52-{uuid4()}@example.test",
        "email_confirm": True,
        "user_metadata": {"name": "Creator"},
    }).user
    assert creator is not None
    pool_id, outcome_id = str(uuid4()), str(uuid4())
    bet_id, sibling_id = sorted(str(uuid4()) for _ in range(2))
    try:
        with connect_to_postgres() as db:
            db.execute(
                """INSERT INTO public.pools (id, name, deadline, creator_id, decider_id)
                   VALUES (%s, 'US52 concurrency', now() - interval '1 day', %s, %s)""",
                (pool_id, creator.id, creator.id),
            )
            db.execute(
                """INSERT INTO public.bets (id, pool_id, statement)
                   VALUES (%s, %s, 'Winner?'), (%s, %s, 'Another Bet?')""",
                (bet_id, pool_id, sibling_id, pool_id),
            )
            db.execute(
                "INSERT INTO public.outcomes (id, bet_id, label, position) VALUES (%s, %s, 'Home', 0)",
                (outcome_id, bet_id),
            )
            db.execute(
                "INSERT INTO public.picks (bet_id, user_id, outcome_id) VALUES (%s, %s, %s)",
                (bet_id, creator.id, outcome_id),
            )
        yield SupabasePoolRepository(supabase), PoolWithPick(creator.id, pool_id, bet_id, sibling_id, outcome_id)
    finally:
        with connect_to_postgres() as db:
            db.execute("DELETE FROM public.pools WHERE id = %s", (pool_id,))
        supabase.auth.admin.delete_user(creator.id)


def wait_for_blocked_query(blocker_pid: int, query_fragment: str) -> int:
    """Wait for PostgreSQL to report the lock wait before releasing the blocker."""
    deadline = monotonic() + 10
    with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as db:
        while monotonic() < deadline:
            row = db.execute(
                """SELECT pid FROM pg_stat_activity
                   WHERE %s = ANY(pg_blocking_pids(pid)) AND query ILIKE %s""",
                (blocker_pid, f"%{query_fragment}%"),
            ).fetchone()
            if row:
                return row[0]
            sleep(0.02)
    pytest.fail(f"{query_fragment!r} did not wait for transaction {blocker_pid}")


def test_delete_waits_for_a_resolution_and_preserves_the_committed_win(live_pool):
    repo, pool = live_pool
    with ThreadPoolExecutor(max_workers=1) as executor:
        # Hold the same Bet update that the Resolve request would commit.
        with connect_to_postgres() as resolution:
            resolution.execute(
                "UPDATE public.bets SET winning_outcome_id = %s WHERE id = %s AND NOT resolved",
                (pool.outcome_id, pool.bet_id),
            )
            deletion = executor.submit(repo.delete_pool, pool.pool_id, pool.creator_id)
            wait_for_blocked_query(resolution.info.backend_pid, "select resolved from public.bets")
        with pytest.raises(PoolHasResolvedBet):
            deletion.result(timeout=10)

    with connect_to_postgres() as db:
        assert db.execute(
            """SELECT b.resolved, p.outcome_id = b.winning_outcome_id
               FROM public.bets b JOIN public.picks p ON p.bet_id = b.id WHERE b.id = %s""",
            (pool.bet_id,),
        ).fetchone() == (True, True)


def test_resolve_waits_for_delete_and_cannot_publish_after_delete_commits(live_pool):
    repo, pool = live_pool
    with ThreadPoolExecutor(max_workers=2) as executor:
        # Delete locks Bets by ID. Pause it on the later Bet once it holds the
        # Bet the real PostgREST Resolve write is about to update.
        with connect_to_postgres() as blocker:
            blocker.execute("SELECT id FROM public.bets WHERE id = %s FOR UPDATE", (pool.sibling_id,))
            deletion = executor.submit(repo.delete_pool, pool.pool_id, pool.creator_id)
            delete_pid = wait_for_blocked_query(blocker.info.backend_pid, "select resolved from public.bets")
            resolution = executor.submit(repo.resolve_bet, pool.pool_id, pool.bet_id, pool.outcome_id)
            wait_for_blocked_query(delete_pid, 'update "public"."bets"')
        assert deletion.result(timeout=10) is True
        assert resolution.result(timeout=10) is None

    with connect_to_postgres() as db:
        assert db.execute("SELECT id FROM public.pools WHERE id = %s", (pool.pool_id,)).fetchone() is None
        assert db.execute("SELECT id FROM public.picks WHERE bet_id = %s", (pool.bet_id,)).fetchone() is None

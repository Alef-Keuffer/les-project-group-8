"""Fixtures for tests against the local Supabase Postgres (ADR 0005, ADR 0012).

DATABASE_URL must point at the throwaway local stack; these tests write to it. Without it, or
with a non-local host, they skip locally and fail in CI, so CI can never silently skip them.
Each test creates its own Accounts with fresh ids and deletes them afterwards, which deletes their
Pools and everything in them."""

import json
import os
import uuid

import psycopg
import pytest
from psycopg.conninfo import conninfo_to_dict

LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


def unavailable(reason: str):
    if os.environ.get("CI"):
        pytest.fail(reason)
    pytest.skip(reason)


@pytest.fixture(scope="session")
def database_url() -> str:
    url = os.environ.get("DATABASE_URL")
    if not url:
        unavailable("needs DATABASE_URL pointing at the local Supabase database (see backend/.env.example)")
    host = conninfo_to_dict(url).get("host")
    if host not in LOCAL_HOSTS:
        unavailable(f"refusing to write test data to non-local database host {host!r}")
    return url


@pytest.fixture
def observer(database_url):
    """A separate autocommit connection: sees only what another connection committed."""
    with psycopg.connect(database_url, autocommit=True) as conn:
        yield conn


@pytest.fixture
def conn(database_url, make_account):
    """The connection a repository under test writes on; a test commits it to make its writes count.

    Closed (rolled back) before make_account's cleanup, which would wait on its uncommitted rows."""
    with psycopg.connect(database_url, prepare_threshold=None) as conn:
        yield conn


@pytest.fixture
def make_account(observer):
    """Creates Accounts as Supabase Auth would; the sign-up trigger creates each one's User row."""
    created = []

    def make(name: str = "Ana") -> str:
        account_id = str(uuid.uuid4())
        observer.execute(
            "INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES (%s, %s, %s)",
            (account_id, f"{account_id}@test.local", json.dumps({"name": name})),
        )
        created.append(account_id)
        return account_id

    yield make
    for account_id in created:
        observer.execute("DELETE FROM public.pools WHERE creator_id = %s OR decider_id = %s", (account_id, account_id))
        observer.execute("DELETE FROM auth.users WHERE id = %s", (account_id,))


def saved_user(observer, user_id: str):
    """The users row as committed, read from the observer connection."""
    return observer.execute(
        "SELECT name, confirm_before_resolution FROM public.users WHERE id = %s", (user_id,)
    ).fetchone()


@pytest.fixture
def ana(make_account):
    return make_account("Ana")


def make_pool(observer, creator_id: str, *, listed: bool = False, deadline: str = "now() + interval '1 day'",
              created_at: str = "now()") -> str:
    """A Pool created by `creator_id`, committed; deleting the creator's Account deletes it."""
    return str(observer.execute(
        "INSERT INTO pools (name, deadline, creator_id, decider_id, listed, created_at)"
        f" VALUES ('Cup', {deadline}, %s, %s, %s, {created_at}) RETURNING id",
        (creator_id, creator_id, listed),
    ).fetchone()[0])


def make_bet(observer, pool_id: str, *, options: int = 2, answer_type: str = "choice",
             created_at: str = "now()") -> tuple[str, list[str]]:
    """A committed Bet in the Pool and its Outcome ids."""
    bet_id = str(observer.execute(
        f"INSERT INTO bets (pool_id, statement, answer_type, created_at) VALUES (%s, 'Who wins?', %s, {created_at})"
        " RETURNING id",
        (pool_id, answer_type),
    ).fetchone()[0])
    outcome_ids = [
        str(observer.execute(
            "INSERT INTO outcomes (bet_id, label, position) VALUES (%s, %s, %s) RETURNING id",
            (bet_id, f"Option {position}", position),
        ).fetchone()[0])
        for position in range(options)
    ]
    return bet_id, outcome_ids

"""Fixtures for tests against the local Supabase Postgres (ADR 0005, ADR 0012).

DATABASE_URL must point at the throwaway local stack; these tests write to it. Without it, or
with a non-local host, they skip locally and fail in CI, so CI can never silently skip them.
Each test creates its own Accounts with fresh ids and deletes them afterwards."""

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

"""ADR 0003: Flask is the only door to the app tables. These tests knock on the back door,
Supabase's REST API with the publishable key, against the local Supabase stack (ADR 0005), and
check that row-level security keeps it shut. Rows are seeded through DATABASE_URL first, so an
empty read proves RLS hid them. Need SUPABASE_URL (local), SUPABASE_PUBLISHABLE_KEY and
DATABASE_URL; skipped locally without them, failed in CI."""

import os
from urllib.parse import urlparse

import pytest
from postgrest.exceptions import APIError
from supabase import create_client

from tests.integration.conftest import LOCAL_HOSTS, unavailable

# Postgres "insufficient privilege": what PostgREST returns when RLS refuses a write.
RLS_REFUSED = "42501"
NO_SUCH_ID = "00000000-0000-0000-0000-000000000000"


@pytest.fixture
def back_door(database_url):
    url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_PUBLISHABLE_KEY")
    if not url or not key:
        unavailable("needs SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY of the local Supabase stack")
    if urlparse(url).hostname not in LOCAL_HOSTS:
        unavailable("SUPABASE_URL must be the local stack that DATABASE_URL seeds")
    return create_client(url, key)


@pytest.fixture
def seeded_pool(observer, make_account):
    """A Pool and its Creator's membership (added by a trigger), committed in the local database."""
    creator = make_account("Ana")
    pool_id = observer.execute(
        "INSERT INTO pools (name, deadline, creator_id, decider_id) VALUES ('Seeded', now(), %s, %s) RETURNING id",
        (creator, creator),
    ).fetchone()[0]
    assert observer.execute("SELECT 1 FROM memberships WHERE pool_id = %s", (pool_id,)).fetchone()
    return pool_id


def test_pools_cannot_be_read_with_the_publishable_key(back_door, seeded_pool):
    # When I read pools straight from Supabase with the publishable key
    rows = back_door.table("pools").select("id").eq("id", str(seeded_pool)).execute().data

    # Then RLS hides the seeded row (with no policies it filters reads instead of erroring)
    assert rows == []


def test_pools_cannot_be_inserted_with_the_publishable_key(back_door):
    # Given a pool naming a User that does not exist, so nothing could be saved even if RLS were off
    row = {
        "name": "Back door",
        "deadline": "2030-01-01T00:00:00+00:00",
        "creator_id": NO_SUCH_ID,
        "decider_id": NO_SUCH_ID,
    }

    # When I insert it straight into Supabase with the publishable key
    with pytest.raises(APIError) as refused:
        back_door.table("pools").insert(row).execute()

    # Then RLS refuses it (a foreign-key error, 23503, would mean RLS let it through)
    assert refused.value.code == RLS_REFUSED


def test_memberships_cannot_be_read_with_the_publishable_key(back_door, seeded_pool):
    # When I read the seeded Pool's memberships straight from Supabase with the publishable key
    rows = back_door.table("memberships").select("pool_id").eq("pool_id", str(seeded_pool)).execute().data

    # Then RLS hides every row (with no policies it filters reads instead of erroring)
    assert rows == []


def test_memberships_cannot_be_inserted_with_the_publishable_key(back_door):
    # Given a membership naming a Pool and a User that do not exist (ADR 0011)
    row = {"pool_id": NO_SUCH_ID, "user_id": NO_SUCH_ID, "status": "member"}

    # When I insert it straight into Supabase with the publishable key
    with pytest.raises(APIError) as refused:
        back_door.table("memberships").insert(row).execute()

    # Then RLS refuses it, so nobody can make themselves a Member without the Creator
    assert refused.value.code == RLS_REFUSED

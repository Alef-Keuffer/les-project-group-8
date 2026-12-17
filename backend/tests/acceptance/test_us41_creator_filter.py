"""US41: Filter Pools by Creator."""

import uuid
from dataclasses import replace
from datetime import datetime, timedelta, timezone

import pytest

from tests.acceptance.steps import create_pool, join, sign_in


def names(client, params, headers=None):
    response = client.get("/api/pools", query_string=params, headers=headers or {})
    assert response.status_code == 200, response.get_json()
    return [pool["name"] for pool in response.get_json()]


@pytest.fixture
def pools(client, user_repo, pool_repo):
    """Ana created "Ana open" and "Ana closed"; Bruno created "Bruno open", "Bruno joined" and
    the unlisted "Bruno secret"; Ana is a Member of "Bruno joined" only."""
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    create_pool(client, ana_headers, name="Ana open", listed=True)
    ana_closed = create_pool(client, ana_headers, name="Ana closed", listed=True)
    bruno_open = create_pool(client, bruno_headers, name="Bruno open", listed=True)
    bruno_joined = create_pool(client, bruno_headers, name="Bruno joined", listed=False)
    create_pool(client, bruno_headers, name="Bruno secret", listed=False)
    join(client, bruno_joined, bruno_headers, ana, ana_headers)
    passed = datetime.now(timezone.utc) - timedelta(seconds=1)
    pool_repo.pools = [
        replace(pool, deadline=passed) if pool.id == ana_closed["id"] else pool
        for pool in pool_repo.pools
    ]
    return ana, ana_headers, bruno, bruno_headers, bruno_open


@pytest.mark.ac("41.1")
def test_user_search_finds_names_containing_the_text_case_insensitively(client, user_repo):
    ana, _ = sign_in(user_repo, name="Ana")
    alef_one, _ = sign_in(user_repo, name="alef", user_id="3f9a0000-0000-4000-8000-000000000001")
    alef_two, _ = sign_in(user_repo, name="alef", user_id="3f9a0000-0000-4000-8000-000000000002")
    sign_in(user_repo, name="Bruno")

    # 41.1 Given I type 2 or more characters, I am offered Users whose names contain them, ignoring case.
    response = client.get("/api/users", query_string={"name": "AN"})
    assert response.status_code == 200
    assert response.get_json() == [{"id": ana.id, "name": "Ana"}]

    response = client.get("/api/users", query_string={"name": "ALE"})
    assert response.status_code == 200
    assert response.get_json() == [
        {"id": alef_one.id, "name": "alef"},
        {"id": alef_two.id, "name": "alef"},
    ]
    # Each match carries only id and name, never another field.
    assert set(response.get_json()[0]) == {"id", "name"}


@pytest.mark.ac("41.1", "41.5")
def test_user_search_returns_at_most_10_matches(client, user_repo):
    for index in range(12):
        sign_in(user_repo, name=f"Match {index:02d}")

    response = client.get("/api/users", query_string={"name": "match"})

    assert response.status_code == 200
    matches = response.get_json()
    assert len(matches) == 10
    assert len({user["id"] for user in matches}) == 10
    assert all(user["name"].casefold().startswith("match") for user in matches)


@pytest.mark.ac("41.2", "41.5")
def test_a_single_character_or_missing_name_runs_no_search(client, user_repo):
    sign_in(user_repo, name="Ana")

    # 41.2 Given I typed 1 character (or sent no name), When I wait, Then no search runs.
    for params in ({}, {"name": ""}, {"name": "a"}, {"name": " a "}):
        response = client.get("/api/users", query_string=params)
        assert (response.status_code, response.get_json()) == (
            400,
            {"error": "Search must be at least 2 characters."},
        )


@pytest.mark.ac("41.1")
def test_user_search_treats_wildcard_characters_literally(client, user_repo):
    sign_in(user_repo, name="Star ** User")
    sign_in(user_repo, name="Someone else")

    response = client.get("/api/users", query_string={"name": "**"})

    assert response.status_code == 200
    assert [user["name"] for user in response.get_json()] == ["Star ** User"]


@pytest.mark.ac("41.1")
def test_user_search_needs_no_login(client, user_repo):
    sign_in(user_repo, name="Ana")

    # 41.1, Q42: a guest searches Users too.
    response = client.get("/api/users", query_string={"name": "an"})

    assert response.status_code == 200
    assert [user["name"] for user in response.get_json()] == ["Ana"]


@pytest.mark.ac("41.4")
def test_creator_filter_narrows_the_list_and_combines_with_the_other_parameters(client, pools):
    ana, ana_headers, bruno, bruno_headers, _ = pools

    # 41.4 Given I picked a User, Then only Pools that User created remain, combined with my controls.
    assert names(client, {"creator": ana.id}) == ["Ana closed", "Ana open"]
    assert names(client, {"creator": bruno.id}) == ["Bruno open"]
    assert names(client, {"creator": ana.id, "status": "closed"}) == ["Ana closed"]
    assert names(client, {"creator": ana.id, "name": "open"}) == ["Ana open"]
    assert names(client, {"creator": bruno.id, "scope": "explore"}, ana_headers) == ["Bruno open"]

    # My Pools narrows too: Ana's own Pools, or the unlisted one she joined created by Bruno.
    assert names(client, {"creator": ana.id, "scope": "mine"}, ana_headers) == ["Ana closed", "Ana open"]
    assert names(client, {"creator": bruno.id, "scope": "mine"}, ana_headers) == ["Bruno joined"]


@pytest.mark.ac("41.4")
def test_creator_filter_never_shows_a_pool_the_viewer_cannot_read(client, pools):
    _, ana_headers, bruno, bruno_headers, _ = pools

    # Explore only holds listed Pools, so Bruno's unlisted Pools stay hidden from Ana and guests.
    assert "Bruno secret" not in names(client, {"creator": bruno.id})
    assert "Bruno secret" not in names(client, {"creator": bruno.id, "scope": "explore"}, ana_headers)
    assert "Bruno secret" not in names(client, {"creator": bruno.id, "scope": "mine"}, ana_headers)

    # Bruno still sees his own Pools in My Pools.
    assert names(client, {"creator": bruno.id, "scope": "mine"}, bruno_headers) == [
        "Bruno secret",
        "Bruno joined",
        "Bruno open",
    ]


@pytest.mark.ac("41.4")
def test_creator_filter_requires_a_user_id(client, pools):
    ana, ana_headers, _, _, _ = pools

    # Other spellings of the same id (upper case, urn:uuid:) pick the same Creator.
    for spelling in (ana.id.upper(), f"urn:uuid:{ana.id}"):
        assert names(client, {"creator": spelling}) == ["Ana closed", "Ana open"]

    bad = client.get("/api/pools", query_string={"creator": "someone"}, headers=ana_headers)
    assert (bad.status_code, bad.get_json()) == (
        400,
        {"error": "Query parameter 'creator' must be a user id."},
    )

    # An unknown, well-formed id is simply no match.
    unknown = client.get(
        "/api/pools",
        query_string={"creator": str(uuid.uuid4())},
        headers=ana_headers,
    )
    assert unknown.status_code == 200
    assert unknown.get_json() == []

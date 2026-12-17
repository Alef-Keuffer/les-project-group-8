"""US42: Filter Pools by Member."""

import uuid
from dataclasses import replace
from datetime import datetime, timedelta, timezone

import pytest

from tests.acceptance.steps import create_pool, join, sign_in

POOL_SUMMARY_KEYS = {
    "id", "name", "description", "deadline", "status", "creator", "listed", "membership", "bet_count",
}
# Only the Creator sees how many Bets await resolution (US54).
CREATOR_POOL_SUMMARY_KEYS = POOL_SUMMARY_KEYS | {"awaiting_resolution_count"}


def names(client, params, headers=None):
    response = client.get("/api/pools", query_string=params, headers=headers or {})
    assert response.status_code == 200, response.get_json()
    return [pool["name"] for pool in response.get_json()]


@pytest.fixture
def pools(client, user_repo, pool_repo):
    """Bruno is a Member of Ana open, Ana closed, Ana secret and (briefly) Ana former; he has a pending
    request on Ana pending; he created Bruno open and the unlisted Bruno secret. Ana joined Bruno open.
    Carla's Carla open has neither Ana nor Bruno as a Member."""
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    _, carla_headers = sign_in(user_repo, name="Carla")
    ana_open = create_pool(client, ana_headers, name="Ana open", listed=True)
    ana_closed = create_pool(client, ana_headers, name="Ana closed", listed=True)
    ana_secret = create_pool(client, ana_headers, name="Ana secret", listed=False)
    ana_pending = create_pool(client, ana_headers, name="Ana pending", listed=True)
    ana_former = create_pool(client, ana_headers, name="Ana former", listed=True)
    bruno_open = create_pool(client, bruno_headers, name="Bruno open", listed=True)
    create_pool(client, bruno_headers, name="Bruno secret", listed=False)
    create_pool(client, carla_headers, name="Carla open", listed=True)

    join(client, ana_open, ana_headers, bruno, bruno_headers)
    join(client, ana_closed, ana_headers, bruno, bruno_headers)
    join(client, ana_secret, ana_headers, bruno, bruno_headers)
    join(client, ana_former, ana_headers, bruno, bruno_headers)
    left = client.delete(f"/api/pools/{ana_former['id']}/members/me", headers=bruno_headers)
    assert left.status_code == 204
    asked = client.post(f"/api/pools/{ana_pending['id']}/requests", headers=bruno_headers)
    assert asked.status_code == 201
    join(client, bruno_open, bruno_headers, ana, ana_headers)

    passed = datetime.now(timezone.utc) - timedelta(seconds=1)
    pool_repo.pools = [
        replace(pool, deadline=passed) if pool.id == ana_closed["id"] else pool
        for pool in pool_repo.pools
    ]
    return ana, ana_headers, bruno, bruno_headers


@pytest.mark.ac("42.2")
def test_member_filter_returns_only_pools_the_user_is_a_member_of_and_combines_with_other_parameters(
    client, pools
):
    ana, ana_headers, bruno, bruno_headers = pools

    # 42.2 Given I picked a User, Then only Pools that User is a Member of remain, newest first.
    # Explore holds listed Pools only; Bruno's pending request and former membership are not Memberships.
    assert names(client, {"member": bruno.id}, ana_headers) == ["Bruno open", "Ana closed", "Ana open"]
    assert names(client, {"member": bruno.id}) == ["Bruno open", "Ana closed", "Ana open"]
    assert names(client, {"member": bruno.id, "scope": "explore"}, ana_headers) == [
        "Bruno open", "Ana closed", "Ana open"
    ]

    # Combined with status, name search and Creator.
    assert names(client, {"member": bruno.id, "status": "closed"}, ana_headers) == ["Ana closed"]
    assert names(client, {"member": bruno.id, "name": "open"}, ana_headers) == ["Bruno open", "Ana open"]
    assert names(client, {"member": bruno.id, "creator": bruno.id}, ana_headers) == ["Bruno open"]
    assert names(client, {"member": bruno.id, "creator": ana.id}, ana_headers) == ["Ana closed", "Ana open"]

    # Combined with My Pools and its role filter. Ana is a Member of Bruno open, so it stays too.
    assert names(client, {"member": bruno.id, "scope": "mine"}, ana_headers) == [
        "Bruno open", "Ana secret", "Ana closed", "Ana open"
    ]
    assert names(client, {"member": bruno.id, "scope": "mine", "role": "joined"}, ana_headers) == ["Bruno open"]
    assert names(client, {"member": bruno.id, "scope": "mine", "role": "created"}, ana_headers) == [
        "Ana secret", "Ana closed", "Ana open"
    ]

    # Filtering by a User who is only a Member (not Creator) of a Pool finds it too.
    assert names(client, {"member": ana.id, "scope": "mine", "role": "joined"}, bruno_headers) == [
        "Ana secret", "Ana closed", "Ana open"
    ]
    assert names(client, {"member": ana.id, "scope": "mine", "role": "created"}, bruno_headers) == [
        "Bruno open"
    ]


@pytest.mark.ac("42.3")
def test_unlisted_pool_the_user_is_a_member_of_but_the_viewer_is_not_never_appears(client, pools):
    _, ana_headers, bruno, bruno_headers = pools

    # 42.3 Given an unlisted Pool that User is a Member of, and I am not, When I filter by that User,
    # Then it is not in the results. Bruno secret is Bruno's unlisted Pool; Ana is not a Member.
    assert "Bruno secret" not in names(client, {"member": bruno.id}, ana_headers)
    assert "Bruno secret" not in names(client, {"member": bruno.id})
    assert "Bruno secret" not in names(client, {"member": bruno.id, "scope": "explore"}, ana_headers)
    assert "Bruno secret" not in names(client, {"member": bruno.id, "scope": "mine"}, ana_headers)

    # A listed Pool he is a Member of still appears, so the filter itself worked.
    assert "Bruno open" in names(client, {"member": bruno.id}, ana_headers)

    # An unlisted Pool both Ana and Bruno are Members of stays out of Explore but shows in Ana's My Pools.
    assert "Ana secret" not in names(client, {"member": bruno.id}, ana_headers)
    assert "Ana secret" in names(client, {"member": bruno.id, "scope": "mine"}, ana_headers)

    # Bruno himself can read his unlisted Pool in My Pools, along with the Pools he joined.
    assert names(client, {"member": bruno.id, "scope": "mine"}, bruno_headers) == [
        "Bruno secret", "Bruno open", "Ana secret", "Ana closed", "Ana open"
    ]


@pytest.mark.ac("42.2")
def test_member_filter_items_have_the_documented_pool_summary_shape(client, pools):
    # Given Ana is signed in and Bruno is a Member of Ana open
    ana, ana_headers, bruno, _ = pools

    # When she filters by Bruno and searches for Ana open
    response = client.get(
        "/api/pools", query_string={"member": bruno.id, "name": "Ana open"}, headers=ana_headers
    )

    # Then the one item has the documented Pool summary shape, with her Creator-only count
    assert response.status_code == 200
    [item] = response.get_json()
    assert set(item) == CREATOR_POOL_SUMMARY_KEYS
    assert item["name"] == "Ana open"
    assert item["description"] == "Predictions for the final."
    assert item["status"] == "OPEN"
    assert item["creator"] == {"id": ana.id, "name": "Ana"}
    assert item["listed"] is True
    assert item["membership"] == "member"
    assert item["bet_count"] == 0
    assert item["awaiting_resolution_count"] == 0


@pytest.mark.ac("42.2")
def test_member_filter_requires_a_user_id_and_ignores_a_blank_one(client, pools):
    # Given Ana is signed in and Bruno is a Member of some Pools
    _, ana_headers, bruno, _ = pools

    # When she filters by another spelling of Bruno's id, Then the same Pools come back.
    # Other spellings of the same id (upper case, urn:uuid:) pick the same Member, as for the Creator.
    for spelling in (bruno.id.upper(), f"urn:uuid:{bruno.id}"):
        assert names(client, {"member": spelling}, ana_headers) == ["Bruno open", "Ana closed", "Ana open"]

    # When the member is not a user id, Then the request is rejected.
    bad = client.get("/api/pools", query_string={"member": "someone"}, headers=ana_headers)
    assert (bad.status_code, bad.get_json()) == (
        400,
        {"error": "Query parameter 'member' must be a user id."},
    )

    # An unknown, well-formed id is simply no match.
    unknown = client.get("/api/pools", query_string={"member": str(uuid.uuid4())}, headers=ana_headers)
    assert unknown.status_code == 200
    assert unknown.get_json() == []

    # A blank member is treated as no Member filter.
    assert names(client, {"member": "  "}, ana_headers) == names(client, {}, ana_headers)

"""US39: See My Pools and Explore on home."""

import uuid
from dataclasses import replace
from datetime import datetime, timedelta, timezone

import pytest

from tests.acceptance.steps import bearer, create_bet, create_pool, join, sign_in, token_for


@pytest.fixture
def pools(client, user_repo, pool_repo):
    """Ana created "Ana open" (listed) and "Ana closed" (unlisted, past its deadline); she joined Bruno's
    unlisted "Bruno open" and asked to join his listed "Bruno closed"; Carla's listed "Carla open" she never touched."""
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    _, carla_headers = sign_in(user_repo, name="Carla")
    create_pool(client, carla_headers, name="Carla open", listed=True)
    bruno_closed = create_pool(client, bruno_headers, name="Bruno closed", listed=True)
    client.post(f"/api/pools/{bruno_closed['id']}/requests", headers=ana_headers)
    bruno_open = create_pool(client, bruno_headers, name="Bruno open", listed=False)
    join(client, bruno_open, bruno_headers, ana, ana_headers)
    ana_closed = create_pool(client, ana_headers, name="Ana closed", listed=False)
    ana_open = create_pool(client, ana_headers, name="Ana open", listed=True)
    create_bet(client, ana_open["id"], ana_headers)
    passed = datetime.now(timezone.utc) - timedelta(seconds=1)
    closed = {ana_closed["id"], bruno_closed["id"]}
    pool_repo.pools = [replace(p, deadline=passed) if p.id in closed else p for p in pool_repo.pools]
    return ana, ana_headers, ana_open


def names(client, query, headers=None):
    response = client.get(f"/api/pools?{query}", headers=headers or {})
    assert response.status_code == 200, response.get_json()
    return [pool["name"] for pool in response.get_json()]


@pytest.mark.ac("39.1")
def test_my_pools_are_the_ones_i_created_or_joined(client, pools):
    # 39.1 Given I am logged in
    _, headers, _ = pools

    # When I open My Pools
    mine = names(client, "scope=mine", headers)

    # Then I see the Pools I created or am a Member of, newest first, listed or not
    assert mine == ["Ana open", "Ana closed", "Bruno open"]


@pytest.mark.ac("37.7", "39.2", "39.3")
def test_explore_holds_listed_pools_only(client, pools):
    # 39.2, 39.3 Given I am on home, logged in or not
    _, headers, _ = pools

    # When I pick Explore
    # Then I see listed Pools only, mine or not
    assert names(client, "scope=explore", headers) == ["Ana open", "Bruno closed", "Carla open"]
    assert names(client, "", None) == ["Ana open", "Bruno closed", "Carla open"]


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("scope=mine&status=open", ["Ana open", "Bruno open"]),
        ("scope=mine&status=closed", ["Ana closed"]),
        ("scope=mine&status=all", ["Ana open", "Ana closed", "Bruno open"]),
        ("scope=explore&status=open", ["Ana open", "Carla open"]),
        ("scope=explore&status=closed", ["Bruno closed"]),
    ],
)
@pytest.mark.ac("39.4")
def test_status_filter(client, pools, query, expected):
    # 39.4 Given either tab, When I pick Open, Closed or All, Then I see the matching Pools
    _, headers, _ = pools
    assert names(client, query, headers) == expected


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("role=all", ["Ana open", "Ana closed", "Bruno open"]),
        ("role=created", ["Ana open", "Ana closed"]),
        ("role=joined", ["Bruno open"]),
        ("role=created&status=open", ["Ana open"]),
    ],
)
@pytest.mark.ac("39.5")
def test_role_filter(client, pools, query, expected):
    # 39.5 Given the My Pools tab, When I pick All, Created by me or Joined, Then I see the matching Pools
    _, headers, _ = pools
    assert names(client, f"scope=mine&{query}", headers) == expected


@pytest.mark.no_ac("API contract: the list item shape")
def test_list_items_carry_what_the_card_shows_and_no_bets(client, pools):
    ana, headers, ana_open = pools

    item = client.get("/api/pools?scope=mine&status=open&role=created", headers=headers).get_json()[0]

    assert item == {
        "id": ana_open["id"],
        "name": "Ana open",
        "description": ana_open["description"],
        "deadline": ana_open["deadline"],
        "status": "OPEN",
        "creator": {"id": ana.id, "name": "Ana"},
        "listed": True,
        "membership": "member",
        "bet_count": 1,
        "awaiting_resolution_count": 0,
    }


@pytest.mark.no_ac("auth convention: My Pools needs a login")
def test_my_pools_need_a_login(client, pools):
    response = client.get("/api/pools?scope=mine")

    assert (response.status_code, response.get_json()) == (401, {"error": "Authentication required."})


@pytest.mark.no_ac("auth convention: a token with no User is 403")
def test_my_pools_with_no_user_for_account_is_forbidden(client, pools):
    headers = bearer(token_for(str(uuid.uuid4())))

    response = client.get("/api/pools?scope=mine", headers=headers)

    assert (response.status_code, response.get_json()) == (403, {"error": "No user exists for this account."})


@pytest.mark.no_ac("auth edge case: Explore works for a token with no User")
def test_explore_with_no_user_for_account_returns_listed_pools(client, pools):
    headers = bearer(token_for(str(uuid.uuid4())))

    assert names(client, "scope=explore", headers) == ["Ana open", "Bruno closed", "Carla open"]


@pytest.mark.parametrize(
    ("query", "error"),
    [
        ("scope=everyone", "Query parameter 'scope' must be 'mine' or 'explore'."),
        ("status=done", "Query parameter 'status' must be 'open', 'closed' or 'all'."),
        ("scope=mine&role=owner", "Query parameter 'role' must be 'all', 'created' or 'joined'."),
        ("role=created", "Query parameter 'role' needs scope 'mine'."),
    ],
)
@pytest.mark.no_ac("input validation: bad query parameters")
def test_bad_parameters_are_refused(client, pools, query, error):
    _, headers, _ = pools

    response = client.get(f"/api/pools?{query}", headers=headers)

    assert (response.status_code, response.get_json()) == (400, {"error": error})

"""US49: Edit a Pool's details (name, description, listed) and approve all Join requests."""

from datetime import datetime, timedelta, timezone
import uuid

import pytest

from tests.acceptance.steps import (
    CREATOR_POOL_KEYS,
    create_bet,
    create_pool,
    iso,
    join,
    pick_payload,
    sign_in,
    stored_pool,
)

MEMBERSHIP_KEYS = {"pool_id", "user", "status", "created_at"}


@pytest.fixture
def now(clock):
    clock.now = datetime.now(timezone.utc).replace(microsecond=0)
    return clock.now


@pytest.fixture
def pool_of_ana(client, user_repo, now):
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    pool = create_pool(
        client,
        ana_headers,
        name="Original Pool",
        description="Original description.",
        deadline=iso(now + timedelta(days=7)),
        listed=True,
    )
    return pool, (ana, ana_headers), (bruno, bruno_headers)


@pytest.mark.parametrize("closed", [False, True], ids=["open", "closed"])
@pytest.mark.ac("49.1")
def test_creator_edits_name_description_and_listed_open_or_closed(client, pool_of_ana, clock, now, closed):
    # Given my Pool, either open or past its deadline (Closed)
    pool, (_, ana_headers), (_, bruno_headers) = pool_of_ana
    if closed:
        clock.now = now + timedelta(days=8)

    # When I change its name, description (trimmed) and listed flag
    response = client.patch(
        f"/api/pools/{pool['id']}",
        json={"name": "  Updated Derby  ", "description": "  New rules.  ", "listed": False},
        headers=ana_headers,
    )

    # Then the Pool has the updated values, keeps its deadline, and obeys OpenAPI Pool schema
    assert response.status_code == 200
    body = response.get_json()
    assert set(body) == CREATOR_POOL_KEYS
    assert body["name"] == "Updated Derby"
    assert body["description"] == "New rules."
    assert body["listed"] is False
    assert body["deadline"] == pool["deadline"]
    assert body["status"] == ("CLOSED" if closed else "OPEN")
    # Unlisted now means Bruno (non-member) only gets preview and explore omits it
    assert client.get(f"/api/pools/{pool['id']}", headers=bruno_headers).get_json()["view"] == "preview"
    assert [item["id"] for item in client.get("/api/pools").get_json()] == []


@pytest.mark.ac("49.1")
def test_omitted_fields_keep_their_values_when_editing_partial_details(client, pool_of_ana):
    # Given my Pool with its original name, description and listed flag
    pool, (_, ana_headers), _ = pool_of_ana

    # When I PATCH only the name
    renamed = client.patch(f"/api/pools/{pool['id']}", json={"name": "Renamed"}, headers=ana_headers)

    # Then only the name changes and description and listed stay as they were
    assert renamed.status_code == 200
    assert renamed.get_json()["name"] == "Renamed"
    assert renamed.get_json()["description"] == pool["description"]
    assert renamed.get_json()["listed"] is True

    # When I PATCH description to empty string and toggle listed
    cleared = client.patch(
        f"/api/pools/{pool['id']}", json={"description": "", "listed": False}, headers=ana_headers
    )

    # Then description is cleared, listed becomes False, and the new name stays
    assert cleared.status_code == 200
    assert cleared.get_json()["name"] == "Renamed"
    assert cleared.get_json()["description"] == ""
    assert cleared.get_json()["listed"] is False


@pytest.mark.ac("45.5")
def test_closed_pool_rejects_deadline_even_when_details_also_sent(client, pool_of_ana, clock, now):
    # Given my Pool, past its deadline (Closed)
    pool, (_, ana_headers), _ = pool_of_ana
    clock.now = now + timedelta(days=8)

    # When I try to edit both details and deadline together
    response = client.patch(
        f"/api/pools/{pool['id']}",
        json={"name": "Should Not Save", "deadline": iso(clock.now + timedelta(days=2))},
        headers=ana_headers,
    )

    # Then the request is refused with 409 and nothing on the Pool changes
    assert response.status_code == 409
    assert response.get_json() == {"error": "This pool is closed, and a closed pool never reopens."}
    assert stored_pool(client, pool, ana_headers)["name"] == pool["name"]


@pytest.mark.parametrize(
    "payload, error",
    [
        ({"name": ""}, "Field 'name' cannot be empty."),
        ({"name": "   "}, "Field 'name' cannot be empty."),
        ({"name": None}, "Field 'name' cannot be empty."),
        ({"name": "x" * 121}, "Field 'name' must be at most 120 characters."),
        ({"name": "bad\x00name"}, "Field 'name' contains characters that cannot be saved."),
        ({"description": None}, "Field 'description' must be a string."),
        ({"description": 123}, "Field 'description' must be a string."),
        ({"description": "x" * 501}, "Field 'description' must be at most 500 characters."),
        ({"listed": "yes"}, "Field 'listed' must be true or false."),
        ({"listed": 1}, "Field 'listed' must be true or false."),
        ({"listed": None}, "Field 'listed' must be true or false."),
    ],
    ids=[
        "empty-name",
        "blank-name",
        "null-name",
        "long-name",
        "nul-name",
        "null-description",
        "int-description",
        "long-description",
        "str-listed",
        "int-listed",
        "null-listed",
    ],
)
@pytest.mark.ac("49.2")
def test_invalid_details_get_the_create_endpoints_errors_and_change_nothing(client, pool_of_ana, payload, error):
    # Given my open Pool
    pool, (_, ana_headers), _ = pool_of_ana

    # When I PATCH it with an invalid name, description or listed value
    response = client.patch(f"/api/pools/{pool['id']}", json=payload, headers=ana_headers)

    # Then it returns 400 with the create endpoint's error and leaves the Pool unchanged
    assert response.status_code == 400
    assert response.get_json() == {"error": error}
    saved = stored_pool(client, pool, ana_headers)
    assert (saved["name"], saved["description"], saved["listed"]) == (
        pool["name"], pool["description"], pool["listed"],
    )


@pytest.mark.ac("49.3")
def test_only_the_creator_can_edit_pool_details(client, pool_of_ana):
    # Given a Pool created by Ana, where Bruno is a Member
    pool, (_, ana_headers), (bruno, bruno_headers) = pool_of_ana
    join(client, pool, ana_headers, bruno, bruno_headers)

    # When Bruno tries to edit its details
    response = client.patch(
        f"/api/pools/{pool['id']}",
        json={"name": "Hijacked", "description": "Nope", "listed": False},
        headers=bruno_headers,
    )

    # Then it is refused with 403 and the Pool keeps its details
    assert response.status_code == 403
    assert response.get_json() == {"error": "Only the pool's creator can edit the pool."}
    saved = stored_pool(client, pool, ana_headers)
    assert (saved["name"], saved["description"], saved["listed"]) == (
        pool["name"], pool["description"], pool["listed"],
    )


@pytest.mark.no_ac("API convention: 401 without a token, 404 for an unknown Pool")
def test_editing_pool_requires_login_and_existing_pool(client, pool_of_ana):
    # Given an existing Pool and a signed-in User
    pool, (_, ana_headers), _ = pool_of_ana

    # When editing without a token, or targeting an unknown Pool id
    logged_out = client.patch(f"/api/pools/{pool['id']}", json={"name": "Nope"})
    missing = client.patch(f"/api/pools/{uuid.uuid4()}", json={"name": "Nope"}, headers=ana_headers)

    # Then the missing token gets 401 and the unknown Pool gets 404
    assert logged_out.status_code == 401
    assert (missing.status_code, missing.get_json()) == (404, {"error": "Pool not found."})


@pytest.mark.ac("49.4")
def test_creator_approves_all_pending_join_requests_oldest_first(client, pool_of_ana, user_repo):
    # Given an open Pool where Diogo is already a Member, and Bruno then Carla asked to join
    pool, (ana, ana_headers), (bruno, bruno_headers) = pool_of_ana
    carla, carla_headers = sign_in(user_repo, name="Carla")
    diogo, diogo_headers = sign_in(user_repo, name="Diogo")
    join(client, pool, ana_headers, diogo, diogo_headers)
    assert client.post(f"/api/pools/{pool['id']}/requests", headers=bruno_headers).status_code == 201
    assert client.post(f"/api/pools/{pool['id']}/requests", headers=carla_headers).status_code == 201
    bet = create_bet(client, pool["id"], ana_headers)

    # When the Creator approves all pending Join requests
    response = client.post(f"/api/pools/{pool['id']}/requests/approve", headers=ana_headers)

    # Then only the pending requests are returned oldest-first as Member Memberships
    assert response.status_code == 200
    body = response.get_json()
    assert len(body) == 2
    for item in body:
        assert set(item) == MEMBERSHIP_KEYS
        assert item["pool_id"] == pool["id"]
        assert item["status"] == "member"
    assert [(item["user"]["id"], item["user"]["name"]) for item in body] == [
        (bruno.id, "Bruno"),
        (carla.id, "Carla"),
    ]
    assert client.get(f"/api/pools/{pool['id']}/requests", headers=ana_headers).get_json() == []
    assert [m["id"] for m in stored_pool(client, pool, ana_headers)["members"]] == [
        ana.id, bruno.id, carla.id, diogo.id,
    ]
    for headers in (bruno_headers, carla_headers):
        picked = client.post(
            f"/api/pools/{pool['id']}/bets/{bet['id']}/picks",
            json=pick_payload(bet["options"][0]["id"]),
            headers=headers,
        )
        assert picked.status_code == 201


@pytest.mark.ac("49.4")
def test_approve_all_with_no_pending_requests_returns_empty_list(client, pool_of_ana):
    # Given an open Pool with no pending Join requests
    pool, (_, ana_headers), _ = pool_of_ana

    # When the Creator approves all pending Join requests
    response = client.post(f"/api/pools/{pool['id']}/requests/approve", headers=ana_headers)

    # Then it succeeds with an empty list
    assert response.status_code == 200
    assert response.get_json() == []


@pytest.mark.parametrize("has_pending", [True, False], ids=["with-pending", "no-pending"])
@pytest.mark.ac("49.5")
def test_approve_all_is_refused_after_the_lock_and_keeps_requests(
    client, pool_of_ana, clock, now, has_pending
):
    # Given a Pool past its Pick lock (the deadline until US46)
    pool, (_, ana_headers), (bruno, bruno_headers) = pool_of_ana
    if has_pending:
        assert client.post(f"/api/pools/{pool['id']}/requests", headers=bruno_headers).status_code == 201
    clock.now = now + timedelta(days=7)  # exactly at the deadline

    # When the Creator tries to approve all pending Join requests
    response = client.post(f"/api/pools/{pool['id']}/requests/approve", headers=ana_headers)

    # Then it is refused with 409 and any pending request stays pending
    assert response.status_code == 409
    assert response.get_json() == {"error": "Join requests are closed for this pool."}
    if has_pending:
        pending = client.get(f"/api/pools/{pool['id']}/requests", headers=ana_headers).get_json()
        assert [item["user"]["id"] for item in pending] == [bruno.id]


@pytest.mark.no_ac("Creator-only guard on approve-all; no US49 AC names it")
def test_only_the_creator_can_approve_all_requests(client, pool_of_ana, user_repo):
    # Given an open Pool with a pending Join request from Carla
    pool, (_, ana_headers), (bruno, bruno_headers) = pool_of_ana
    _, carla_headers = sign_in(user_repo, name="Carla")
    assert client.post(f"/api/pools/{pool['id']}/requests", headers=carla_headers).status_code == 201

    # When Bruno (not the Creator) tries to approve all pending Join requests
    response = client.post(f"/api/pools/{pool['id']}/requests/approve", headers=bruno_headers)

    # Then it is refused with 403 and the pending request remains
    assert response.status_code == 403
    assert response.get_json() == {"error": "Only the pool's creator can manage join requests."}
    pending = client.get(f"/api/pools/{pool['id']}/requests", headers=ana_headers).get_json()
    assert len(pending) == 1


@pytest.mark.parametrize(
    "body, error",
    [
        ({"user_id": "123"}, "Field 'user_id' is not accepted."),
        (["123"], "Request body must be a JSON object."),
    ],
    ids=["body-field", "non-object"],
)
@pytest.mark.no_ac("API convention: approve-all takes no body fields")
def test_approve_all_rejects_body_fields(client, pool_of_ana, body, error):
    # Given my open Pool
    pool, (_, ana_headers), _ = pool_of_ana

    # When I send a non-empty or non-object body to approve-all
    response = client.post(f"/api/pools/{pool['id']}/requests/approve", json=body, headers=ana_headers)

    # Then it is refused with 400
    assert response.status_code == 400
    assert response.get_json() == {"error": error}


@pytest.mark.no_ac("API convention: 401 without a token, 404 for an unknown Pool")
def test_approve_all_requires_login_and_existing_pool(client, pool_of_ana):
    # Given an existing Pool and a signed-in User
    pool, (_, ana_headers), _ = pool_of_ana

    # When calling approve-all without a token, or targeting an unknown Pool id
    logged_out = client.post(f"/api/pools/{pool['id']}/requests/approve")
    missing = client.post(f"/api/pools/{uuid.uuid4()}/requests/approve", headers=ana_headers)

    # Then the missing token gets 401 and the unknown Pool gets 404
    assert logged_out.status_code == 401
    assert (missing.status_code, missing.get_json()) == (404, {"error": "Pool not found."})

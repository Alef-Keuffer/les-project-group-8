"""US53: Confirm before Resolution — read and change the User setting on /me (#447)."""

import uuid

import pytest

from tests.acceptance.steps import bearer, create_pool, sign_in, token_for

CURRENT_USER_KEYS = {"id", "name", "confirm_before_resolution"}


@pytest.mark.ac("53.6")
def test_me_returns_confirm_before_resolution_on_by_default(client, user_repo):
    # Given a signed-in User who has never changed the setting
    ana, headers = sign_in(user_repo, name="Ana")

    # When she reads /api/me
    response = client.get("/api/me", headers=headers)

    # Then /api/me returns the CurrentUser OpenAPI shape with confirm_before_resolution on
    assert response.status_code == 200
    body = response.get_json()
    assert set(body) == CURRENT_USER_KEYS
    assert body == {"id": ana.id, "name": "Ana", "confirm_before_resolution": True}


@pytest.mark.no_ac("privacy: public UserSummary hides the setting")
def test_public_user_summary_does_not_expose_confirm_before_resolution(client, user_repo):
    # Given Ana creates a listed Pool
    ana, headers = sign_in(user_repo, name="Ana")
    pool = create_pool(client, headers)

    # When someone reads the Pool list and Pool detail
    listed = client.get("/api/pools").get_json()[0]
    detail = client.get(f"/api/pools/{pool['id']}").get_json()

    # Then public UserSummary objects expose only id and name
    assert listed["creator"] == {"id": ana.id, "name": "Ana"}
    assert detail["creator"] == {"id": ana.id, "name": "Ana"}
    assert detail["decider"] == {"id": ana.id, "name": "Ana"}


@pytest.mark.ac("53.6")
def test_user_can_toggle_confirm_before_resolution_off_and_on_without_affecting_others(
    client, user_repo
):
    # Given Ana and Bruno are both signed-in Users with the default setting (True)
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")

    # When Ana turns confirm_before_resolution off
    turned_off = client.patch(
        "/api/me", json={"confirm_before_resolution": False}, headers=ana_headers
    )

    # Then Ana's setting is False, her name is unchanged, and Bruno's setting is still True
    assert turned_off.status_code == 200
    assert set(turned_off.get_json()) == CURRENT_USER_KEYS
    assert turned_off.get_json() == {
        "id": ana.id,
        "name": "Ana",
        "confirm_before_resolution": False,
    }
    assert client.get("/api/me", headers=ana_headers).get_json() == {
        "id": ana.id,
        "name": "Ana",
        "confirm_before_resolution": False,
    }
    assert client.get("/api/me", headers=bruno_headers).get_json() == {
        "id": bruno.id,
        "name": "Bruno",
        "confirm_before_resolution": True,
    }

    # When Ana turns confirm_before_resolution back on
    turned_on = client.patch(
        "/api/me", json={"confirm_before_resolution": True}, headers=ana_headers
    )

    # Then Ana's setting is True again
    assert turned_on.status_code == 200
    assert turned_on.get_json() == {
        "id": ana.id,
        "name": "Ana",
        "confirm_before_resolution": True,
    }
    assert client.get("/api/me", headers=ana_headers).get_json()["confirm_before_resolution"] is True


@pytest.mark.ac("53.6")
def test_updating_name_and_setting_together_and_separately_preserves_omitted_fields(
    client, user_repo
):
    # Given a signed-in User
    ana, headers = sign_in(user_repo, name="Ana")

    # When she updates both name and confirm_before_resolution in one PATCH
    both = client.patch(
        "/api/me",
        json={"name": "  Ana Maria  ", "confirm_before_resolution": False},
        headers=headers,
    )

    # Then both fields are updated
    assert both.status_code == 200
    assert both.get_json() == {
        "id": ana.id,
        "name": "Ana Maria",
        "confirm_before_resolution": False,
    }

    # When she later renames herself without sending confirm_before_resolution
    renamed = client.patch("/api/me", json={"name": "Ana M."}, headers=headers)

    # Then confirm_before_resolution stays False
    assert renamed.status_code == 200
    assert renamed.get_json() == {
        "id": ana.id,
        "name": "Ana M.",
        "confirm_before_resolution": False,
    }


@pytest.mark.parametrize(
    ("payload", "error"),
    [
        ({}, "Send at least one field to change."),
        ([], "Request body must be a JSON object."),
        ("false", "Request body must be a JSON object."),
        ({"confirm_before_resolution": 1}, "Field 'confirm_before_resolution' must be true or false."),
        ({"confirm_before_resolution": 0}, "Field 'confirm_before_resolution' must be true or false."),
        ({"confirm_before_resolution": "true"}, "Field 'confirm_before_resolution' must be true or false."),
        ({"confirm_before_resolution": "false"}, "Field 'confirm_before_resolution' must be true or false."),
        ({"confirm_before_resolution": None}, "Field 'confirm_before_resolution' must be true or false."),
        ({"confirm_before_resolution": []}, "Field 'confirm_before_resolution' must be true or false."),
        ({"unknown": True}, "Field 'unknown' is not accepted."),
        ({"confirm_before_resolution": False, "extra": "x"}, "Field 'extra' is not accepted."),
    ],
    ids=[
        "empty-object",
        "list-body",
        "string-body",
        "int-1",
        "int-0",
        "str-true",
        "str-false",
        "null",
        "list-value",
        "unknown-field",
        "extra-field",
    ],
)
@pytest.mark.no_ac("input validation on PATCH /api/me")
def test_invalid_patch_me_payloads_are_rejected_without_changing_user(
    client, user_repo, payload, error
):
    # Given a signed-in User with default settings
    ana, headers = sign_in(user_repo, name="Ana")

    # When she sends an invalid PATCH /api/me payload
    response = client.patch("/api/me", json=payload, headers=headers)

    # Then she gets 400 and her saved state is unchanged
    assert response.status_code == 400
    assert response.get_json() == {"error": error}
    assert client.get("/api/me", headers=headers).get_json() == {
        "id": ana.id,
        "name": "Ana",
        "confirm_before_resolution": True,
    }


@pytest.mark.parametrize("identity_field", ["id", "user_id"])
@pytest.mark.no_ac("security: PATCH /api/me refuses identity fields")
def test_identity_fields_in_patch_me_body_are_rejected(client, user_repo, identity_field):
    # Given Ana and Bruno are both signed-in Users
    ana, _ = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")

    # When Bruno tries to change Ana's setting by passing an identity field
    response = client.patch(
        "/api/me",
        json={identity_field: ana.id, "confirm_before_resolution": False},
        headers=bruno_headers,
    )

    # Then it is refused with 400 and neither User's setting changes
    assert response.status_code == 400
    assert response.get_json() == {"error": f"Field '{identity_field}' is not accepted."}
    assert user_repo.get(ana.id).confirm_before_resolution is True
    assert user_repo.get(bruno.id).confirm_before_resolution is True


@pytest.mark.no_ac("API convention: 401 without a token, 403 for an Account with no User")
def test_patch_me_requires_authentication_and_existing_user(client):
    # Given no token
    unauthenticated = client.patch("/api/me", json={"confirm_before_resolution": False})
    assert unauthenticated.status_code == 401
    assert unauthenticated.get_json() == {"error": "Authentication required."}

    # Given a valid token for an Account with no User row
    orphan_headers = bearer(token_for(str(uuid.uuid4())))
    forbidden = client.patch(
        "/api/me", json={"confirm_before_resolution": False}, headers=orphan_headers
    )
    assert forbidden.status_code == 403
    assert forbidden.get_json() == {"error": "No user exists for this account."}

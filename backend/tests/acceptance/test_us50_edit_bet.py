"""US50: Edit a Bet before it closes, by its state, with Creator-only Pick count."""

from datetime import datetime, timedelta, timezone
import uuid

import pytest

from tests.acceptance.steps import (
    create_bet,
    create_pool,
    iso,
    join,
    pick_payload,
    sign_in,
    token_for,
)

PUBLIC_BET_KEYS = {
    "id",
    "pool_id",
    "statement",
    "answer_type",
    "presentation",
    "resolution",
    "winning_outcome_id",
    "revealed",
    "options",
    "created_at",
}
CREATOR_BET_KEYS = PUBLIC_BET_KEYS | {"pick_count"}


@pytest.fixture
def now(clock):
    clock.now = datetime.now(timezone.utc).replace(microsecond=0)
    return clock.now


@pytest.fixture
def open_pool_with_bet(client, user_repo, now):
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    pool = create_pool(
        client,
        ana_headers,
        name="Derby",
        deadline=iso(now + timedelta(days=7)),
        listed=True,
    )
    bet = create_bet(
        client,
        pool["id"],
        ana_headers,
        statement="Who wins?",
        options=["Home", "Away"],
        presentation="radio",
    )
    join(client, pool, ana_headers, bruno, bruno_headers)
    return pool, bet, (ana, ana_headers), (bruno, bruno_headers)


def _save_pick(client, pool_id, bet, headers, *, outcome_index=0, answer_text=None):
    payload = (
        {"answer_text": answer_text}
        if answer_text is not None
        else pick_payload(bet["options"][outcome_index]["id"])
    )
    response = client.post(f"/api/pools/{pool_id}/bets/{bet['id']}/picks", json=payload, headers=headers)
    assert response.status_code in (200, 201)
    return response.get_json()


@pytest.mark.ac("50.1")
def test_creator_edits_every_field_of_open_bet_with_no_picks(client, open_pool_with_bet):
    # Given my open Bet with no Picks
    pool, bet, (_, ana_headers), _ = open_pool_with_bet

    # When I edit statement, options and presentation
    response = client.patch(
        f"/api/bets/{bet['id']}",
        json={
            "statement": "  Who wins in 90 minutes?  ",
            "options": ["  Home  ", "Draw", "Away"],
            "presentation": "dropdown",
        },
        headers=ana_headers,
    )

    # Then every field updates and the response obeys the OpenAPI Bet schema with pick_count
    assert response.status_code == 200
    body = response.get_json()
    assert set(body) == CREATOR_BET_KEYS
    assert body["statement"] == "Who wins in 90 minutes?"
    assert body["answer_type"] == "choice"
    assert body["presentation"] == "dropdown"
    assert [option["label"] for option in body["options"]] == ["Home", "Draw", "Away"]
    assert body["pick_count"] == 0

    # And switching choice -> text and back -> choice works while there are no Picks
    as_text = client.patch(
        f"/api/bets/{bet['id']}",
        json={"answer_type": "text", "statement": "Exact score?"},
        headers=ana_headers,
    )
    assert as_text.status_code == 200
    text_body = as_text.get_json()
    assert set(text_body) == CREATOR_BET_KEYS
    assert text_body["answer_type"] == "text"
    assert text_body["statement"] == "Exact score?"
    assert text_body["options"] == []
    assert text_body["presentation"] == "radio"
    assert text_body["pick_count"] == 0

    back_to_choice = client.patch(
        f"/api/bets/{bet['id']}",
        json={"answer_type": "choice", "options": ["Yes", "No"], "presentation": "dropdown"},
        headers=ana_headers,
    )
    assert back_to_choice.status_code == 200
    choice_body = back_to_choice.get_json()
    assert choice_body["answer_type"] == "choice"
    assert choice_body["statement"] == "Exact score?"
    assert [option["label"] for option in choice_body["options"]] == ["Yes", "No"]
    assert choice_body["presentation"] == "dropdown"
    assert choice_body["pick_count"] == 0


@pytest.mark.ac("50.2")
def test_creator_edits_statement_and_presentation_when_bet_has_picks(client, open_pool_with_bet):
    # Given my Bet with Picks
    pool, bet, (_, ana_headers), (_, bruno_headers) = open_pool_with_bet
    saved_pick = _save_pick(client, pool["id"], bet, bruno_headers, outcome_index=1)

    # When I edit its statement and presentation
    response = client.patch(
        f"/api/bets/{bet['id']}",
        json={"statement": "Who wins the derby?", "presentation": "dropdown"},
        headers=ana_headers,
    )

    # Then statement and presentation change, pick_count is reported, and existing Outcomes & Picks stay intact
    assert response.status_code == 200
    body = response.get_json()
    assert set(body) == CREATOR_BET_KEYS
    assert body["statement"] == "Who wins the derby?"
    assert body["presentation"] == "dropdown"
    assert body["options"] == bet["options"]
    assert body["pick_count"] == 1

    # Bruno's Pick still points to the same Outcome
    picks = client.get(f"/api/pools/{pool['id']}/picks", headers=bruno_headers).get_json()["picks"]
    assert len(picks) == 1
    assert picks[0]["outcome_id"] == saved_pick["outcome_id"]


@pytest.mark.ac("50.2")
def test_pick_count_reaches_creator_only_never_who_picked_what(client, open_pool_with_bet):
    # Given a Bet with 2 Picks from Members
    pool, bet, (_, ana_headers), (_, bruno_headers) = open_pool_with_bet
    _save_pick(client, pool["id"], bet, ana_headers, outcome_index=0)
    _save_pick(client, pool["id"], bet, bruno_headers, outcome_index=1)

    # When the Creator reads the Pool, each Bet carries pick_count only
    creator_view = client.get(f"/api/pools/{pool['id']}", headers=ana_headers)
    assert creator_view.status_code == 200
    creator_bet = creator_view.get_json()["bets"][0]
    assert set(creator_bet) == CREATOR_BET_KEYS
    assert creator_bet["pick_count"] == 2
    assert "picks" not in creator_bet

    # When another Member reads the Pool, pick_count is omitted
    member_view = client.get(f"/api/pools/{pool['id']}", headers=bruno_headers)
    assert member_view.status_code == 200
    member_bet = member_view.get_json()["bets"][0]
    assert set(member_bet) == PUBLIC_BET_KEYS
    assert "pick_count" not in member_bet

    # When a logged-out viewer reads the Pool, pick_count is omitted
    public_view = client.get(f"/api/pools/{pool['id']}")
    assert public_view.status_code == 200
    public_bet = public_view.get_json()["bets"][0]
    assert set(public_bet) == PUBLIC_BET_KEYS
    assert "pick_count" not in public_bet


@pytest.mark.parametrize(
    "payload",
    [
        {"options": ["Home", "Draw", "Away"]},
        {"options": ["Home", "Away"]},
        {"answer_type": "text"},
        {"answer_type": "choice"},
        {"statement": "Updated?", "options": ["X", "Y"]},
    ],
    ids=["add-option", "same-options", "switch-to-text", "resend-choice", "statement-and-options"],
)
@pytest.mark.ac("50.3")
def test_refuses_changing_outcomes_or_answer_type_when_bet_has_picks(
    client, open_pool_with_bet, payload
):
    # Given a Bet with Picks
    pool, bet, (_, ana_headers), (_, bruno_headers) = open_pool_with_bet
    _save_pick(client, pool["id"], bet, bruno_headers, outcome_index=0)

    # When an API call tries to change Outcomes or answer type
    response = client.patch(f"/api/bets/{bet['id']}", json=payload, headers=ana_headers)

    # Then the API refuses with 409 and leaves the Bet unchanged
    assert response.status_code == 409
    assert "error" in response.get_json()
    current = client.get(f"/api/pools/{pool['id']}", headers=ana_headers).get_json()["bets"][0]
    assert current["statement"] == bet["statement"]
    assert current["options"] == bet["options"]
    assert current["answer_type"] == "choice"


@pytest.mark.ac("50.4")
def test_refuses_editing_a_closed_bet(client, open_pool_with_bet, clock, now):
    # Given a closed Bet (past the Pool's deadline)
    pool, bet, (_, ana_headers), _ = open_pool_with_bet
    clock.now = now + timedelta(days=8)

    # When the Creator calls PATCH /api/bets/{id}
    response = client.patch(
        f"/api/bets/{bet['id']}",
        json={"statement": "Too late"},
        headers=ana_headers,
    )

    # Then the API refuses with 409
    assert response.status_code == 409
    assert "error" in response.get_json()


@pytest.mark.ac("50.5")
def test_refuses_non_creator_and_unauthenticated_and_no_user(client, open_pool_with_bet):
    # Given an open Bet owned by Ana and another Member Bruno
    pool, bet, _, (_, bruno_headers) = open_pool_with_bet
    ghost_headers = {"Authorization": f"Bearer {token_for(str(uuid.uuid4()))}"}

    # When an unauthenticated visitor, an account with no User, or a non-Creator tries to edit it
    unauth = client.patch(f"/api/bets/{bet['id']}", json={"statement": "Nope"})
    ghost = client.patch(f"/api/bets/{bet['id']}", json={"statement": "Nope"}, headers=ghost_headers)
    non_creator = client.patch(
        f"/api/bets/{bet['id']}", json={"statement": "Hijacked"}, headers=bruno_headers
    )

    # Then each is refused (401, 403, 403)
    assert unauth.status_code == 401
    assert ghost.status_code == 403
    assert non_creator.status_code == 403
    assert "error" in non_creator.get_json()


@pytest.mark.parametrize("bet_id", [str(uuid.uuid4()), "not-a-uuid"])
@pytest.mark.no_ac("API convention: 404 for an unknown or malformed Bet id")
def test_unknown_or_malformed_bet_id_returns_404(client, open_pool_with_bet, bet_id):
    # Given an authenticated Creator and an unknown or malformed Bet id
    _, _, (_, ana_headers), _ = open_pool_with_bet

    # When they call PATCH /api/bets/{bet_id}
    response = client.patch(f"/api/bets/{bet_id}", json={"statement": "Missing"}, headers=ana_headers)

    # Then the API returns 404
    assert response.status_code == 404
    assert response.get_json() == {"error": "Bet not found."}


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"unknown": 1},
        {"statement": "   "},
        {"statement": "x" * 501},
        {"answer_type": "numeric"},
        {"answer_type": None},
        {"presentation": "slider"},
        {"presentation": None},
        {"options": ["Only one"]},
        {"options": ["Same", " same "]},
        {"options": ["A", ""]},
        {"options": [f"Option {i}" for i in range(11)]},
        {"options": ["x" * 101, "Valid"]},
        {"answer_type": "text", "options": ["A", "B"]},
        {"answer_type": "text", "presentation": "dropdown"},
    ],
)
@pytest.mark.no_ac("input validation shared with create Bet; no US50 AC names it")
def test_validation_matches_create_bet_rules(client, open_pool_with_bet, payload):
    # Given an open Bet owned by Ana
    _, bet, (_, ana_headers), _ = open_pool_with_bet

    # When Ana sends an invalid edit payload
    response = client.patch(f"/api/bets/{bet['id']}", json=payload, headers=ana_headers)

    # Then the API refuses with 400
    assert response.status_code == 400
    assert "error" in response.get_json()


@pytest.mark.ac("50.2")
def test_text_bet_edit_validation_and_switching_to_choice(client, open_pool_with_bet):
    # Given an open free-text Bet owned by Ana
    pool, _, (_, ana_headers), (_, bruno_headers) = open_pool_with_bet
    created = client.post(
        f"/api/pools/{pool['id']}/bets",
        json={"answer_type": "text", "statement": "Exact score?"},
        headers=ana_headers,
    )
    assert created.status_code == 201
    text_bet = created.get_json()

    # When Ana sends choice-only fields on a text Bet or switches to choice without options
    with_presentation = client.patch(
        f"/api/bets/{text_bet['id']}", json={"presentation": "dropdown"}, headers=ana_headers
    )
    with_options = client.patch(
        f"/api/bets/{text_bet['id']}", json={"options": ["1-0", "2-0"]}, headers=ana_headers
    )
    without_options = client.patch(
        f"/api/bets/{text_bet['id']}", json={"answer_type": "choice"}, headers=ana_headers
    )

    # Then each invalid update is refused with 400
    assert with_presentation.status_code == 400
    assert with_options.status_code == 400
    assert without_options.status_code == 400

    # When Bruno submits a text Pick and Ana edits the statement
    _save_pick(client, pool["id"], text_bet, bruno_headers, answer_text="2-1")
    updated = client.patch(
        f"/api/bets/{text_bet['id']}", json={"statement": "Final score?"}, headers=ana_headers
    )

    # Then the statement updates and pick_count is reported
    assert updated.status_code == 200
    assert updated.get_json()["statement"] == "Final score?"
    assert updated.get_json()["pick_count"] == 1

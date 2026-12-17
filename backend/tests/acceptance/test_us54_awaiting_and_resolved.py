"""US54: Bets awaiting Resolution and Resolved Pools."""

from datetime import datetime, timedelta, timezone

import pytest

from tests.acceptance.steps import (
    CREATOR_POOL_KEYS,
    POOL_KEYS,
    create_bet,
    create_pool,
    iso,
    join,
    sign_in,
)

POOL_SUMMARY_KEYS = {
    "id",
    "name",
    "description",
    "deadline",
    "status",
    "creator",
    "listed",
    "membership",
    "bet_count",
}
CREATOR_POOL_SUMMARY_KEYS = POOL_SUMMARY_KEYS | {"awaiting_resolution_count"}


@pytest.fixture
def now(clock):
    clock.now = datetime(2030, 5, 1, 12, 0, tzinfo=timezone.utc)
    return clock.now


def resolve(client, pool_id: str, bet: dict, headers: dict):
    response = client.post(
        f"/api/pools/{pool_id}/bets/{bet['id']}/resolve",
        json={"winning_outcome_id": bet["options"][0]["id"]},
        headers=headers,
    )
    assert response.status_code == 200, response.get_json()


@pytest.mark.ac("54.1", "54.2", "54.3")
def test_awaiting_count_reaches_the_creator_only_on_pool_and_list_item(client, user_repo, clock, now):
    # Given Ana's listed Pool with two Bets, where Bruno is a Member
    _, ana = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    pool = create_pool(client, ana, name="Derby", deadline=iso(now + timedelta(days=2)), listed=True)
    join(client, pool, ana, bruno, bruno_headers)
    bet1 = create_bet(client, pool["id"], ana, statement="Winner?")
    bet2 = create_bet(client, pool["id"], ana, statement="First scorer?")

    # While open, the Creator sees 0 awaiting and everyone else omits the field
    open_for_creator = client.get(f"/api/pools/{pool['id']}", headers=ana).get_json()
    assert set(open_for_creator) == CREATOR_POOL_KEYS
    assert (open_for_creator["status"], open_for_creator["awaiting_resolution_count"]) == ("OPEN", 0)
    assert set(client.get(f"/api/pools/{pool['id']}", headers=bruno_headers).get_json()) == POOL_KEYS
    assert set(client.get(f"/api/pools/{pool['id']}").get_json()) == POOL_KEYS

    open_list_creator = client.get("/api/pools?scope=mine", headers=ana).get_json()[0]
    assert set(open_list_creator) == CREATOR_POOL_SUMMARY_KEYS
    assert (open_list_creator["status"], open_list_creator["awaiting_resolution_count"]) == ("OPEN", 0)
    assert set(client.get("/api/pools?scope=mine", headers=bruno_headers).get_json()[0]) == POOL_SUMMARY_KEYS
    assert set(client.get("/api/pools").get_json()[0]) == POOL_SUMMARY_KEYS

    # After the deadline passes, both Bets await Resolution
    clock.now = now + timedelta(days=3)
    closed_for_creator = client.get(f"/api/pools/{pool['id']}", headers=ana).get_json()
    assert (closed_for_creator["status"], closed_for_creator["awaiting_resolution_count"]) == ("CLOSED", 2)
    assert "awaiting_resolution_count" not in client.get(f"/api/pools/{pool['id']}", headers=bruno_headers).get_json()
    assert "awaiting_resolution_count" not in client.get(f"/api/pools/{pool['id']}").get_json()

    closed_list_creator = client.get("/api/pools?scope=mine", headers=ana).get_json()[0]
    assert (closed_list_creator["status"], closed_list_creator["awaiting_resolution_count"]) == ("CLOSED", 2)
    assert "awaiting_resolution_count" not in client.get("/api/pools?scope=mine", headers=bruno_headers).get_json()[0]
    assert "awaiting_resolution_count" not in client.get("/api/pools").get_json()[0]

    # Resolving one Bet drops the count to 1 and keeps the Pool CLOSED
    resolve(client, pool["id"], bet1, ana)
    partial_pool = client.get(f"/api/pools/{pool['id']}", headers=ana).get_json()
    assert (partial_pool["status"], partial_pool["awaiting_resolution_count"]) == ("CLOSED", 1)
    partial_list = client.get("/api/pools?scope=mine", headers=ana).get_json()[0]
    assert (partial_list["status"], partial_list["awaiting_resolution_count"]) == ("CLOSED", 1)

    # Resolving the last Bet makes the Pool RESOLVED with 0 awaiting
    resolve(client, pool["id"], bet2, ana)
    resolved_pool = client.get(f"/api/pools/{pool['id']}", headers=ana).get_json()
    assert (resolved_pool["status"], resolved_pool["awaiting_resolution_count"]) == ("RESOLVED", 0)
    assert client.get(f"/api/pools/{pool['id']}", headers=bruno_headers).get_json()["status"] == "RESOLVED"
    assert client.get(f"/api/pools/{pool['id']}").get_json()["status"] == "RESOLVED"

    resolved_list = client.get("/api/pools?scope=mine", headers=ana).get_json()[0]
    assert (resolved_list["status"], resolved_list["awaiting_resolution_count"]) == ("RESOLVED", 0)
    assert client.get("/api/pools?scope=mine", headers=bruno_headers).get_json()[0]["status"] == "RESOLVED"
    assert client.get("/api/pools").get_json()[0]["status"] == "RESOLVED"


@pytest.mark.ac("54.4")
def test_closed_pool_with_no_bets_stays_closed(client, user_repo, clock, now):
    # AC 54.4: Given a Closed Pool with no Bets, anyone sees it as CLOSED
    _, ana = sign_in(user_repo, name="Ana")
    _, bruno = sign_in(user_repo, name="Bruno")
    pool = create_pool(client, ana, name="Empty Pool", deadline=iso(now + timedelta(days=1)), listed=True)
    clock.now = now + timedelta(days=2)

    for_creator = client.get(f"/api/pools/{pool['id']}", headers=ana).get_json()
    assert (for_creator["status"], for_creator["awaiting_resolution_count"]) == ("CLOSED", 0)
    assert client.get(f"/api/pools/{pool['id']}", headers=bruno).get_json()["status"] == "CLOSED"
    assert client.get(f"/api/pools/{pool['id']}").get_json()["status"] == "CLOSED"

    list_creator = client.get("/api/pools?scope=mine", headers=ana).get_json()[0]
    assert (list_creator["status"], list_creator["awaiting_resolution_count"]) == ("CLOSED", 0)
    assert client.get("/api/pools").get_json()[0]["status"] == "CLOSED"


@pytest.mark.ac("54.3")
def test_unlisted_resolved_pool_preview_reports_resolved_without_count(client, user_repo, clock, now):
    # AC 54.3: Even a PoolPreview for a non-Member reports RESOLVED (and omits awaiting_resolution_count)
    _, ana = sign_in(user_repo, name="Ana")
    _, bruno = sign_in(user_repo, name="Bruno")
    pool = create_pool(client, ana, name="Secret", deadline=iso(now + timedelta(days=1)), listed=False)
    bet = create_bet(client, pool["id"], ana)
    clock.now = now + timedelta(days=2)
    resolve(client, pool["id"], bet, ana)

    preview = client.get(f"/api/pools/{pool['id']}", headers=bruno).get_json()
    assert preview["view"] == "preview"
    assert preview["status"] == "RESOLVED"
    assert "awaiting_resolution_count" not in preview


@pytest.mark.ac("54.5")
def test_closed_filter_includes_resolved_pools_and_rejects_resolved_filter_value(client, user_repo, clock, now):
    # AC 54.5: Home's Closed filter includes Resolved Pools; there is no Resolved filter option
    _, ana = sign_in(user_repo, name="Ana")
    open_pool = create_pool(client, ana, name="Open Pool", deadline=iso(now + timedelta(days=5)), listed=True)
    closed_pool = create_pool(client, ana, name="Closed Pool", deadline=iso(now + timedelta(days=1)), listed=True)
    resolved_pool = create_pool(client, ana, name="Resolved Pool", deadline=iso(now + timedelta(days=1)), listed=True)
    create_bet(client, closed_pool["id"], ana)
    resolved_bet = create_bet(client, resolved_pool["id"], ana)

    clock.now = now + timedelta(days=2)
    resolve(client, resolved_pool["id"], resolved_bet, ana)

    for scope in ("explore", "mine"):
        closed_items = client.get(f"/api/pools?scope={scope}&status=closed", headers=ana).get_json()
        assert [(item["name"], item["status"]) for item in closed_items] == [
            ("Resolved Pool", "RESOLVED"),
            ("Closed Pool", "CLOSED"),
        ]
        open_items = client.get(f"/api/pools?scope={scope}&status=open", headers=ana).get_json()
        assert [(item["name"], item["status"]) for item in open_items] == [(open_pool["name"], "OPEN")]

    bad = client.get("/api/pools?status=resolved", headers=ana)
    assert bad.status_code == 400
    assert bad.get_json() == {"error": "Query parameter 'status' must be 'open', 'closed' or 'all'."}


@pytest.mark.no_ac("invariant: a Resolved Pool keeps the Closed Pool guards")
def test_resolved_pool_keeps_closed_pool_guards(client, user_repo, clock, now):
    # A Resolved Pool behaves like a Closed Pool: no new Bets, no deadline change, Picks revealed
    _, ana = sign_in(user_repo, name="Ana")
    _, bruno = sign_in(user_repo, name="Bruno")
    pool = create_pool(client, ana, name="Final", deadline=iso(now + timedelta(days=1)), listed=True)
    bet = create_bet(client, pool["id"], ana)
    clock.now = now + timedelta(days=2)
    resolve(client, pool["id"], bet, ana)

    assert client.post(
        f"/api/pools/{pool['id']}/bets",
        json={"statement": "Late?", "options": ["Yes", "No"]},
        headers=ana,
    ).status_code == 400
    assert client.post(f"/api/pools/{pool['id']}/requests", headers=bruno).status_code == 409
    assert client.post(f"/api/pools/{pool['id']}/close", headers=ana).status_code == 409
    assert client.get(f"/api/pools/{pool['id']}/picks", headers=ana).status_code == 200

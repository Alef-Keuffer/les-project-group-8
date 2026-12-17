"""US47: each Bet locks and closes at its own time, clamped by its Pool's (ADR 0016)."""

from datetime import datetime, timedelta, timezone

import pytest

from tests.acceptance.steps import (
    BET_KEYS,
    CREATOR_POOL_KEYS,
    CREATOR_POOL_SUMMARY_KEYS,
    create_bet,
    create_pool,
    iso,
    join,
    pick_payload,
    sign_in,
)


@pytest.fixture
def now(clock):
    clock.now = datetime.now(timezone.utc).replace(microsecond=0)
    return clock.now


@pytest.fixture
def derby(client, user_repo, now):
    """Ana's open Pool closing in 7 days, with Bruno as a Member."""
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    pool = create_pool(client, ana_headers, deadline=iso(now + timedelta(days=7)))
    join(client, pool, ana_headers, bruno, bruno_headers)
    return pool, ana_headers, bruno_headers


def _bet(client, pool, headers, **times) -> dict:
    return create_bet(client, pool["id"], headers, **{key: iso(value) for key, value in times.items()})


def _pick(client, pool, bet, headers):
    return client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/picks", json=pick_payload(bet["options"][0]["id"]), headers=headers
    )


def _withdraw(client, pool, bet, headers):
    return client.delete(f"/api/pools/{pool['id']}/bets/{bet['id']}/picks/me", headers=headers)


def _resolve(client, pool, bet, headers):
    return client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/resolve",
        json={"winning_outcome_id": bet["options"][0]["id"]},
        headers=headers,
    )


def _stored_bet(client, pool, bet, headers) -> dict:
    stored = client.get(f"/api/pools/{pool['id']}", headers=headers).get_json()
    return next(item for item in stored["bets"] if item["id"] == bet["id"])


@pytest.mark.ac("47.1")
def test_creator_adds_a_bet_with_its_own_lock_and_deadline(client, derby, now):
    # Given my open Pool
    pool, ana, _ = derby

    # When I add a Bet with its own lock and deadline, no later than the Pool's deadline
    bet = _bet(client, pool, ana, lock_at=now + timedelta(days=1), deadline=now + timedelta(days=2))

    # Then the Bet shows them, as stored and as effective, in the OpenAPI Bet shape
    assert set(bet) == BET_KEYS
    expected = {
        "lock_at": iso(now + timedelta(days=1)),
        "deadline": iso(now + timedelta(days=2)),
        "effective_lock_at": iso(now + timedelta(days=1)),
        "effective_deadline": iso(now + timedelta(days=2)),
        "status": "OPEN",
    }
    assert {key: bet[key] for key in expected} == expected
    stored = _stored_bet(client, pool, bet, ana)
    assert {key: stored[key] for key in expected} == expected


@pytest.mark.ac("47.1")
def test_a_bet_lock_without_its_own_deadline_closes_with_the_pool(client, derby, now):
    pool, ana, _ = derby

    bet = _bet(client, pool, ana, lock_at=now + timedelta(days=1))

    assert (bet["lock_at"], bet["deadline"]) == (iso(now + timedelta(days=1)), None)
    assert (bet["effective_lock_at"], bet["effective_deadline"]) == (iso(now + timedelta(days=1)), pool["deadline"])


@pytest.mark.ac("47.2")
@pytest.mark.parametrize(
    "lock_days, deadline_days, message",
    [
        (None, 8, "Field 'deadline' must be no later than the pool's deadline."),
        (3, 2, "Field 'lock_at' must be no later than the bet's deadline."),
        (8, None, "Field 'lock_at' must be no later than the bet's deadline."),
    ],
)
def test_bet_times_later_than_the_pool_deadline_or_the_bet_deadline_are_refused(
    client, derby, now, lock_days, deadline_days, message
):
    # Given a Bet time later than the Pool's deadline, or a Bet lock later than the Bet's deadline
    pool, ana, _ = derby
    times = {
        key: iso(now + timedelta(days=days))
        for key, days in (("lock_at", lock_days), ("deadline", deadline_days))
        if days is not None
    }

    # When I save it
    response = client.post(
        f"/api/pools/{pool['id']}/bets", json={"statement": "Who wins?", "options": ["A", "B"], **times}, headers=ana
    )

    # Then it is refused with a field error, and no Bet is added
    assert response.status_code == 400
    assert response.get_json() == {"error": message}
    assert client.get(f"/api/pools/{pool['id']}", headers=ana).get_json()["bets"] == []


@pytest.mark.ac("47.2")
@pytest.mark.parametrize(
    "patch, message",
    [
        ({"deadline": 8}, "Field 'deadline' must be no later than the pool's deadline."),
        # Only one time is sent: it is checked against the other's stored value.
        ({"lock_at": 3}, "Field 'lock_at' must be no later than the bet's deadline."),
        ({"deadline": 0.5}, "Field 'lock_at' must be no later than the bet's deadline."),
    ],
)
def test_editing_bet_times_checks_them_as_when_added(client, derby, now, patch, message):
    pool, ana, _ = derby
    bet = _bet(client, pool, ana, lock_at=now + timedelta(days=1), deadline=now + timedelta(days=2))

    response = client.patch(
        f"/api/bets/{bet['id']}",
        json={key: iso(now + timedelta(days=days)) for key, days in patch.items()},
        headers=ana,
    )

    assert response.status_code == 400
    assert response.get_json() == {"error": message}
    stored = _stored_bet(client, pool, bet, ana)
    assert (stored["lock_at"], stored["deadline"]) == (bet["lock_at"], bet["deadline"])


@pytest.mark.ac("47.2")
@pytest.mark.parametrize("raw", ["tomorrow", 12])
def test_an_invalid_bet_time_is_refused(client, derby, raw):
    pool, ana, _ = derby

    response = client.post(
        f"/api/pools/{pool['id']}/bets", json={"statement": "Who wins?", "options": ["A", "B"], "deadline": raw},
        headers=ana,
    )

    assert response.status_code == 400
    assert "deadline" in response.get_json()["error"]


@pytest.mark.ac("47.3")
def test_a_bet_past_its_own_lock_freezes_its_picks_while_the_other_bets_stay_open(client, derby, clock, now):
    # Given a Bet with its own lock time, a Bet with none, and Bruno's Picks on both
    pool, ana, bruno = derby
    early = _bet(client, pool, ana, lock_at=now + timedelta(hours=1))
    other = _bet(client, pool, ana)
    assert _pick(client, pool, early, bruno).status_code == 201
    assert _pick(client, pool, other, bruno).status_code == 201

    # When that time passes
    clock.now = now + timedelta(hours=1)

    # Then its Picks freeze: no save, no withdrawal, no change of Outcomes
    refused = _pick(client, pool, early, bruno)
    assert refused.status_code == 400
    assert refused.get_json() == {"error": "Picks are locked for this bet."}
    withdrawn = _withdraw(client, pool, early, bruno)
    assert withdrawn.status_code == 409
    assert withdrawn.get_json() == {"error": "Picks are locked for this bet."}
    restructured = client.patch(f"/api/bets/{early['id']}", json={"options": ["C", "D"]}, headers=ana)
    assert restructured.status_code == 409
    assert client.patch(f"/api/bets/{early['id']}", json={"statement": "Renamed"}, headers=ana).status_code == 200
    # And the Pool's other Bet stays open
    assert _pick(client, pool, other, bruno).status_code == 201
    assert _withdraw(client, pool, other, bruno).status_code == 204
    statuses = {bet["id"]: bet["status"] for bet in client.get(f"/api/pools/{pool['id']}", headers=ana).get_json()["bets"]}
    assert statuses == {early["id"]: "LOCKED", other["id"]: "OPEN"}
    assert client.get(f"/api/pools/{pool['id']}", headers=ana).get_json()["status"] == "OPEN"


@pytest.mark.ac("47.4")
def test_a_bet_past_its_own_deadline_can_be_resolved_while_the_other_bets_stay_open(client, derby, clock, now):
    # Given a Bet with its own deadline and a Bet with none
    pool, ana, bruno = derby
    early = _bet(client, pool, ana, deadline=now + timedelta(hours=1))
    other = _bet(client, pool, ana)

    # When that time passes
    clock.now = now + timedelta(hours=1)

    # Then the Bet is closed and the Creator can resolve it
    assert _stored_bet(client, pool, early, ana)["status"] == "CLOSED"
    assert _pick(client, pool, early, bruno).get_json() == {"error": "Picks are closed for this bet."}
    resolved = _resolve(client, pool, early, ana)
    assert resolved.status_code == 200, resolved.get_json()
    assert set(resolved.get_json()) == BET_KEYS
    assert resolved.get_json()["status"] == "CLOSED"
    assert _resolve(client, pool, early, ana).get_json() == {"error": "This bet is already resolved."}
    assert _withdraw(client, pool, early, bruno).get_json() == {"error": "This bet is already resolved."}
    # While the Pool's other Bets stay open
    too_early = _resolve(client, pool, other, ana)
    assert too_early.status_code == 400
    assert too_early.get_json() == {"error": "This bet cannot be resolved before its deadline."}
    assert _pick(client, pool, other, bruno).status_code == 201
    assert _stored_bet(client, pool, other, ana)["status"] == "OPEN"


@pytest.mark.ac("47.5")
def test_the_pools_now_buttons_win_over_later_bet_times(client, derby, clock, now):
    # Given a Bet whose own times are later than when the Pool's buttons are pressed
    pool, ana, bruno = derby
    bet = _bet(client, pool, ana, lock_at=now + timedelta(days=2), deadline=now + timedelta(days=3))

    # When the Pool's Picks lock now
    assert client.post(f"/api/pools/{pool['id']}/lock", headers=ana).status_code == 200

    # Then the Bet follows the earlier lock, and keeps its own times as set
    locked = _stored_bet(client, pool, bet, ana)
    assert (locked["status"], locked["effective_lock_at"]) == ("LOCKED", iso(now))
    assert (locked["lock_at"], locked["deadline"]) == (bet["lock_at"], bet["deadline"])
    assert _pick(client, pool, bet, bruno).get_json() == {"error": "Picks are locked for this bet."}

    # When picking closes now
    clock.now = now + timedelta(minutes=1)
    assert client.post(f"/api/pools/{pool['id']}/close", headers=ana).status_code == 200

    # Then the Bet follows the earlier deadline and can be resolved
    closed = _stored_bet(client, pool, bet, ana)
    assert (closed["status"], closed["effective_deadline"]) == ("CLOSED", iso(clock.now))
    assert (closed["lock_at"], closed["deadline"]) == (bet["lock_at"], bet["deadline"])
    assert _resolve(client, pool, bet, ana).status_code == 200


@pytest.mark.ac("47.5")
def test_moving_the_pool_deadline_earlier_clamps_a_bet_without_rewriting_it(client, derby, clock, now):
    # Given a Bet whose own deadline is later than the Pool's new deadline
    pool, ana, _ = derby
    bet = _bet(client, pool, ana, deadline=now + timedelta(days=5))

    # When the Pool's deadline moves earlier, by time
    moved = client.patch(f"/api/pools/{pool['id']}", json={"deadline": iso(now + timedelta(days=1))}, headers=ana)
    assert moved.status_code == 200, moved.get_json()

    # Then the Bet follows the earlier time, but its stored deadline is never rewritten
    stored = _stored_bet(client, pool, bet, ana)
    assert (stored["deadline"], stored["effective_deadline"]) == (bet["deadline"], iso(now + timedelta(days=1)))
    assert stored["effective_lock_at"] == iso(now + timedelta(days=1))
    clock.now = now + timedelta(days=1)
    assert _stored_bet(client, pool, bet, ana)["status"] == "CLOSED"


def _now_button(client, bet, headers, action: str):
    return client.post(f"/api/bets/{bet['id']}/{action}", headers=headers)


@pytest.mark.ac("47.6")
def test_lock_picks_now_locks_only_that_bet(client, derby, now):
    # Given an open Bet with a later lock of its own, and another Bet
    pool, ana, bruno = derby
    bet = _bet(client, pool, ana, lock_at=now + timedelta(days=1))
    other = _bet(client, pool, ana)

    # When I click "Lock picks now" on its card
    response = _now_button(client, bet, ana, "lock")

    # Then only that Bet locks, in the OpenAPI Bet shape
    assert response.status_code == 200
    body = response.get_json()
    assert set(body) == BET_KEYS | {"pick_count"}
    assert (body["lock_at"], body["effective_lock_at"], body["status"]) == (iso(now), iso(now), "LOCKED")
    assert _pick(client, pool, bet, bruno).get_json() == {"error": "Picks are locked for this bet."}
    assert _pick(client, pool, other, bruno).status_code == 201
    assert _stored_bet(client, pool, other, ana)["status"] == "OPEN"


@pytest.mark.ac("47.6")
def test_close_picking_now_closes_only_that_bet(client, derby, now):
    # Given an open Bet with a later lock and deadline of its own, and another Bet
    pool, ana, bruno = derby
    bet = _bet(client, pool, ana, lock_at=now + timedelta(days=1), deadline=now + timedelta(days=2))
    other = _bet(client, pool, ana)

    # When I click "Close picking now" on its card
    response = _now_button(client, bet, ana, "close")

    # Then only that Bet closes, its planned lock cleared, and the Creator can resolve it
    assert response.status_code == 200
    body = response.get_json()
    assert set(body) == BET_KEYS | {"pick_count"}
    expected = {"lock_at": None, "deadline": iso(now), "effective_deadline": iso(now), "status": "CLOSED"}
    assert {key: body[key] for key in expected} == expected
    assert _resolve(client, pool, bet, ana).status_code == 200
    assert _pick(client, pool, other, bruno).status_code == 201
    assert _stored_bet(client, pool, other, ana)["status"] == "OPEN"


@pytest.mark.ac("47.6")
def test_close_picking_now_closes_a_locked_bet_and_keeps_its_passed_lock(client, derby, clock, now):
    # Given a Bet already past its own lock
    pool, ana, _ = derby
    bet = _bet(client, pool, ana, lock_at=now + timedelta(hours=1))
    clock.now = now + timedelta(hours=2)

    # When I click "Close picking now" on its card
    body = _now_button(client, bet, ana, "close").get_json()

    # Then it closes and keeps the lock that already passed
    assert (body["lock_at"], body["deadline"], body["status"]) == (
        iso(now + timedelta(hours=1)), iso(now + timedelta(hours=2)), "CLOSED"
    )


@pytest.mark.ac("47.6")
@pytest.mark.parametrize("action", ["lock", "close"])
def test_only_the_creator_presses_a_bets_now_buttons(client, derby, action):
    # Given an open Bet in Ana's Pool
    pool, ana, bruno = derby
    bet = _bet(client, pool, ana)

    # When Bruno, a Member, presses one of its "now" buttons
    response = _now_button(client, bet, bruno, action)

    # Then he is refused and the Bet stays open
    assert response.status_code == 403
    assert response.get_json() == {"error": "Only the pool's creator can edit the pool."}
    assert _stored_bet(client, pool, bet, ana)["status"] == "OPEN"


@pytest.mark.ac("47.6")
@pytest.mark.parametrize(
    "action, times, later, message",
    [
        ("lock", {"lock_at": 1}, 2, "Picks are already locked for this bet."),
        ("lock", {"deadline": 1}, 2, "This bet is closed, and a closed bet never reopens."),
        ("close", {"deadline": 1}, 2, "This bet is closed, and a closed bet never reopens."),
    ],
)
def test_a_bet_already_locked_or_closed_refuses_its_now_buttons(client, derby, clock, now, action, times, later, message):
    # Given a Bet past its own lock or deadline
    pool, ana, _ = derby
    bet = _bet(client, pool, ana, **{key: now + timedelta(hours=hours) for key, hours in times.items()})
    clock.now = now + timedelta(hours=later)

    # When I press a "now" button it no longer applies to, it is refused as the Pool's are, and nothing changes
    response = _now_button(client, bet, ana, action)

    assert response.status_code == 409
    assert response.get_json() == {"error": message}
    stored = _stored_bet(client, pool, bet, ana)
    assert (stored["lock_at"], stored["deadline"]) == (bet["lock_at"], bet["deadline"])


@pytest.mark.ac("47.6")
def test_a_bets_now_buttons_take_an_empty_body_and_a_known_bet(client, derby):
    # Given an open Bet
    pool, ana, _ = derby
    bet = _bet(client, pool, ana)

    # When a "now" button is sent with a body, or for an unknown Bet
    with_body = client.post(f"/api/bets/{bet['id']}/lock", json={"lock_at": None}, headers=ana)
    unknown = client.post("/api/bets/00000000-0000-0000-0000-000000000000/close", headers=ana)

    # Then the first is a bad request and the second is not found
    assert with_body.status_code == 400
    assert unknown.status_code == 404
    assert unknown.get_json() == {"error": "Bet not found."}


@pytest.mark.ac("47.7")
def test_creator_moves_and_clears_bet_times_before_its_deadline_even_once_locked(client, derby, clock, now):
    # Given my Bet before its deadline, already locked
    pool, ana, _ = derby
    bet = _bet(client, pool, ana, lock_at=now + timedelta(hours=1), deadline=now + timedelta(days=2))
    clock.now = now + timedelta(hours=1)

    # When I move its deadline and clear its lock
    moved = client.patch(
        f"/api/bets/{bet['id']}", json={"deadline": iso(now + timedelta(days=3)), "lock_at": None}, headers=ana
    )

    # Then they change, and the Bet reopens
    assert moved.status_code == 200, moved.get_json()
    assert set(moved.get_json()) == BET_KEYS | {"pick_count"}
    body = moved.get_json()
    assert (body["lock_at"], body["deadline"], body["status"]) == (None, iso(now + timedelta(days=3)), "OPEN")

    # When I clear its deadline too, it follows the Pool's
    cleared = client.patch(f"/api/bets/{bet['id']}", json={"deadline": None}, headers=ana).get_json()
    assert (cleared["deadline"], cleared["effective_deadline"]) == (None, pool["deadline"])


@pytest.mark.ac("47.7")
def test_bet_times_cannot_change_after_its_deadline(client, derby, clock, now):
    pool, ana, _ = derby
    bet = _bet(client, pool, ana, deadline=now + timedelta(hours=1))
    clock.now = now + timedelta(hours=1)

    response = client.patch(f"/api/bets/{bet['id']}", json={"deadline": iso(now + timedelta(days=2))}, headers=ana)

    assert response.status_code == 409
    assert response.get_json() == {"error": "Closed bets cannot be edited."}
    assert _stored_bet(client, pool, bet, ana)["deadline"] == bet["deadline"]


@pytest.mark.ac("47.9")
def test_a_bet_with_no_times_follows_its_pool(client, user_repo, clock, now):
    # Given a Bet made with no times of its own, in a Pool with a Pick lock
    ana, ana_headers = sign_in(user_repo, name="Ana")
    pool = create_pool(
        client, ana_headers, deadline=iso(now + timedelta(days=7)), lock_at=iso(now + timedelta(days=1))
    )
    bet = create_bet(client, pool["id"], ana_headers)

    # Then it has no times of its own and follows the Pool's
    assert (bet["lock_at"], bet["deadline"]) == (None, None)
    assert (bet["effective_lock_at"], bet["effective_deadline"]) == (pool["lock_at"], pool["deadline"])
    assert bet["status"] == "OPEN"
    clock.now = now + timedelta(days=1)
    assert _stored_bet(client, pool, bet, ana_headers)["status"] == "LOCKED"
    clock.now = now + timedelta(days=7)
    assert _stored_bet(client, pool, bet, ana_headers)["status"] == "CLOSED"


@pytest.mark.no_ac("#630 criterion: a Bet with its own earlier deadline reveals its Picks then, another's stay hidden")
def test_a_bet_reveals_its_picks_at_its_own_deadline_while_the_other_bets_stay_hidden(
    client, user_repo, derby, clock, now
):
    # Given Bruno's Picks on a Bet with its own deadline and on a Bet with none, at the Bet's deadline visibility
    pool, ana, bruno = derby
    carla, carla_headers = sign_in(user_repo, name="Carla")
    join(client, pool, ana, carla, carla_headers)
    early = _bet(client, pool, ana, deadline=now + timedelta(hours=1))
    other = _bet(client, pool, ana)
    assert _pick(client, pool, early, bruno).status_code == 201
    assert _pick(client, pool, other, bruno).status_code == 201

    # When the early Bet's deadline passes
    clock.now = now + timedelta(hours=1)

    # Then another Member sees Bruno's Pick on that Bet only
    picks = client.get(f"/api/pools/{pool['id']}/picks", headers=carla_headers).get_json()["picks"]
    assert [pick["bet_id"] for pick in picks] == [early["id"]]
    bets = client.get(f"/api/pools/{pool['id']}", headers=carla_headers).get_json()["bets"]
    revealed = {bet["id"]: bet["revealed"] for bet in bets}
    assert revealed == {early["id"]: True, other["id"]: False}


@pytest.mark.no_ac("#630 criterion: an open Pool with one closed, unresolved Bet awaits 1 on the Pool and on Home")
def test_an_open_pool_counts_a_closed_unresolved_bet_as_awaiting_resolution(client, derby, clock, now):
    # Given an open Pool with a Bet past its own deadline and a Bet with none
    pool, ana, _ = derby
    early = _bet(client, pool, ana, deadline=now + timedelta(hours=1))
    _bet(client, pool, ana)
    clock.now = now + timedelta(hours=1)

    # Then the Pool, still open, awaits one Resolution, on its page and on Home
    stored = client.get(f"/api/pools/{pool['id']}", headers=ana).get_json()
    assert set(stored) == CREATOR_POOL_KEYS
    assert (stored["status"], stored["awaiting_resolution_count"]) == ("OPEN", 1)
    (listed,) = client.get("/api/pools?scope=mine", headers=ana).get_json()
    assert set(listed) == CREATOR_POOL_SUMMARY_KEYS
    assert (listed["status"], listed["awaiting_resolution_count"]) == ("OPEN", 1)

    # And once that Bet is resolved, none
    assert _resolve(client, pool, early, ana).status_code == 200
    assert client.get(f"/api/pools/{pool['id']}", headers=ana).get_json()["awaiting_resolution_count"] == 0
    assert client.get("/api/pools?scope=mine", headers=ana).get_json()[0]["awaiting_resolution_count"] == 0


@pytest.mark.ac("47.8")
def test_the_leaderboard_appears_once_any_bet_is_closed(client, derby, clock, now):
    # Given an open Pool with a Bet that has its own deadline, Bruno's Pick on it, and Ana's only on an open Bet
    pool, ana, bruno = derby
    early = _bet(client, pool, ana, deadline=now + timedelta(hours=1))
    other = _bet(client, pool, ana)
    assert _pick(client, pool, early, bruno).status_code == 201
    assert _pick(client, pool, other, ana).status_code == 201

    # Then there is no Leaderboard before any Bet closes
    assert client.get(f"/api/pools/{pool['id']}/leaderboard").get_json() == []

    # When that Bet closes and is resolved
    clock.now = now + timedelta(hours=1)
    assert _resolve(client, pool, early, ana).status_code == 200

    # Then anyone sees the Leaderboard, in the OpenAPI LeaderboardEntry shape, while the Pool is still open,
    # with no one whose Picks are all on open Bets
    (entry,) = client.get(f"/api/pools/{pool['id']}/leaderboard").get_json()
    assert set(entry) == {"user", "wins", "losses", "rank", "former_member"}
    assert (entry["user"]["name"], entry["wins"], entry["losses"], entry["rank"]) == ("Bruno", 1, 0, 1)
    assert client.get(f"/api/pools/{pool['id']}").get_json()["status"] == "OPEN"

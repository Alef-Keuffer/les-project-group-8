"""US48: Pick visibility and reveal (ADR 0009)."""

from datetime import datetime, timedelta, timezone

import pytest

from tests.acceptance.steps import (
    create_bet,
    create_pool,
    iso,
    join,
    pick_payload,
    sign_in,
    stored_pool,
)

BET_KEYS = {
    "id", "pool_id", "statement", "answer_type", "presentation", "resolution",
    "winning_outcome_id", "revealed", "options", "created_at",
}
PICK_KEYS = {
    "id", "bet_id", "user_id", "user", "outcome_id", "answer_text", "created_at",
    "former_member", "results_at_reveal",
}


@pytest.fixture
def now(clock):
    clock.now = datetime(2030, 5, 1, 12, 0, tzinfo=timezone.utc)
    return clock.now


@pytest.fixture
def people(client, user_repo):
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    cleo, cleo_headers = sign_in(user_repo, name="Cleo")
    return ana, ana_headers, bruno, bruno_headers, cleo, cleo_headers


def make_pool(client, headers, now, **overrides):
    payload = {"deadline": iso(now + timedelta(days=2)), "listed": True}
    payload.update(overrides)
    return create_pool(client, headers, **payload)


def add_pick(client, pool, bet, headers, option=0, payload=None):
    response = client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/picks",
        json=payload or pick_payload(bet["options"][option]["id"]),
        headers=headers,
    )
    assert response.status_code == 201, response.get_json()
    return response.get_json()


def resolve(client, pool, bet, headers, option=0):
    response = client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/resolve",
        json={"winning_outcome_id": bet["options"][option]["id"]},
        headers=headers,
    )
    assert response.status_code == 200, response.get_json()
    return response.get_json()


def read_pool(client, pool, headers=None):
    response = client.get(f"/api/pools/{pool['id']}", headers=headers or {})
    assert response.status_code == 200, response.get_json()
    return response.get_json()


def read_picks(client, pool, headers=None):
    response = client.get(f"/api/pools/{pool['id']}/picks", headers=headers)
    assert response.status_code == 200, response.get_json()
    return response.get_json()["picks"]


def text_bet(client, pool, headers, statement="Who scores?"):
    response = client.post(
        f"/api/pools/{pool['id']}/bets",
        json={"statement": statement, "answer_type": "text"},
        headers=headers,
    )
    assert response.status_code == 201, response.get_json()
    return response.get_json()


# AC 48.1 and 48.10


@pytest.mark.ac("48.1", "48.10")
def test_create_and_edit_take_each_visibility_with_the_default_for_older_pools(client, people, now):
    # 48.1 Given the create form, I choose each Pick visibility and a set reveal time when needed
    _, ana, *_ = people
    reveal_at = iso(now + timedelta(days=1))
    for visibility in ("always", "at_bet_deadline", "at_pool_deadline"):
        pool = make_pool(client, ana, now, pick_visibility=visibility)
        assert (pool["pick_visibility"], pool["reveal_at"]) == (visibility, None)
    timed = make_pool(client, ana, now, pick_visibility="at_reveal_time", reveal_at=reveal_at)
    assert (timed["pick_visibility"], timed["reveal_at"]) == ("at_reveal_time", reveal_at)
    # Whoever can read the Pool sees the setting, and each Bet reports whether it is revealed.
    timed_bet = create_bet(client, timed["id"], ana)
    assert set(timed_bet) == BET_KEYS
    assert read_pool(client, timed)["pick_visibility"] == "at_reveal_time"
    assert set(read_pool(client, timed)["bets"][0]) == BET_KEYS

    # When I edit Pick visibility and the reveal time
    edited = client.patch(
        f"/api/pools/{timed['id']}",
        json={"pick_visibility": "at_pool_deadline"},
        headers=ana,
    )
    assert edited.status_code == 200, edited.get_json()
    assert (edited.get_json()["pick_visibility"], edited.get_json()["reveal_at"]) == ("at_pool_deadline", None)
    retimed = client.patch(
        f"/api/pools/{timed['id']}",
        json={"pick_visibility": "at_reveal_time", "reveal_at": reveal_at},
        headers=ana,
    )
    assert (retimed.get_json()["pick_visibility"], retimed.get_json()["reveal_at"]) == (
        "at_reveal_time", reveal_at,
    )
    simpler = client.patch(f"/api/pools/{timed['id']}", json={"pick_visibility": "always"}, headers=ana)
    assert (simpler.get_json()["pick_visibility"], simpler.get_json()["reveal_at"]) == ("always", None)

    # 48.10 A Pool created without the field uses at_bet_deadline, as existing Pools do
    legacy = make_pool(client, ana, now)
    assert (legacy["pick_visibility"], legacy["reveal_at"]) == ("at_bet_deadline", None)


@pytest.mark.no_ac("input validation: pick_visibility and reveal_at on create")
@pytest.mark.parametrize(
    "payload, error",
    [
        ({"pick_visibility": "sometimes"}, "Field 'pick_visibility' must be 'always' or 'at_bet_deadline' "
         "or 'at_pool_deadline' or 'at_reveal_time'."),
        ({"pick_visibility": None}, "Field 'pick_visibility' must be 'always' or 'at_bet_deadline' "
         "or 'at_pool_deadline' or 'at_reveal_time'."),
        ({"pick_visibility": "at_reveal_time"},
         "Field 'reveal_at' is required when pick_visibility is 'at_reveal_time'."),
        ({"pick_visibility": "at_reveal_time", "reveal_at": "2030-05-01T12:00:00Z"},
         "Field 'reveal_at' must be in the future."),
        ({"pick_visibility": "at_reveal_time", "reveal_at": "tomorrow"},
         "Field 'reveal_at' is not a valid ISO-8601 timestamp."),
        ({"pick_visibility": "always", "reveal_at": "2030-05-02T12:00:00Z"},
         "Field 'reveal_at' is only accepted when pick_visibility is 'at_reveal_time'."),
    ],
    ids=["bad-value", "null", "missing", "past", "malformed", "without-reveal-visibility"],
)
def test_invalid_visibility_or_reveal_time_is_refused_on_create(client, people, now, payload, error):
    _, ana, *_ = people
    response = client.post(
        "/api/pools",
        json={"name": "Pool", "deadline": iso(now + timedelta(days=2)), **payload},
        headers=ana,
    )
    assert response.status_code == 400
    assert response.get_json() == {"error": error}


@pytest.mark.no_ac("input validation: pick_visibility and reveal_at on edit")
def test_reveal_time_needs_a_future_time_and_at_reveal_time_visibility_on_edit(client, people, now):
    _, ana, *_ = people
    pool = make_pool(client, ana, now)
    revealed = client.patch(
        f"/api/pools/{pool['id']}",
        json={"pick_visibility": "at_reveal_time", "reveal_at": iso(now)},
        headers=ana,
    )
    assert revealed.status_code == 400
    assert revealed.get_json() == {"error": "Field 'reveal_at' must be in the future."}
    lonely = client.patch(
        f"/api/pools/{pool['id']}",
        json={"reveal_at": iso(now + timedelta(days=1))},
        headers=ana,
    )
    assert lonely.status_code == 400
    assert lonely.get_json() == {
        "error": "Field 'reveal_at' is only accepted when pick_visibility is 'at_reveal_time'."
    }
    empty = client.patch(
        f"/api/pools/{pool['id']}",
        json={"pick_visibility": "at_reveal_time", "reveal_at": None},
        headers=ana,
    )
    assert empty.status_code == 400
    assert empty.get_json() == {
        "error": "Field 'reveal_at' is required when pick_visibility is 'at_reveal_time'."
    }
    assert stored_pool(client, pool, ana)["pick_visibility"] == "at_bet_deadline"


# AC 48.2


@pytest.mark.ac("48.2")
def test_always_makes_picks_public_at_once(client, people, now):
    _, ana, bruno, bruno_headers, _, cleo_headers = people
    pool = make_pool(client, ana, now, pick_visibility="always")
    join(client, pool, ana, bruno, bruno_headers)
    bet = create_bet(client, pool["id"], ana)
    add_pick(client, pool, bet, bruno_headers, option=1)

    # The Bet says it is revealed while still open, and another reader sees the Pick at once.
    assert read_pool(client, pool, cleo_headers)["bets"][0]["revealed"] is True
    picks = read_picks(client, pool, cleo_headers)
    assert set(picks[0]) == PICK_KEYS
    assert [(pick["user_id"], pick["outcome_id"]) for pick in picks] == [
        (bruno.id, bet["options"][1]["id"])
    ]
    assert picks[0]["results_at_reveal"] is False
    assert read_picks(client, pool) == picks


@pytest.mark.no_ac("extends the 404-not-403 rule of 37.3 to reading Picks")
def test_visitors_cannot_read_picks_from_an_unlisted_pool(client, people, now):
    _, ana, *_ = people
    pool = make_pool(client, ana, now, listed=False, pick_visibility="always")
    bet = create_bet(client, pool["id"], ana)
    add_pick(client, pool, bet, ana)

    response = client.get(f"/api/pools/{pool['id']}/picks")
    assert response.status_code == 404
    assert response.get_json() == {"error": "Pool not found."}


# AC 48.3


@pytest.mark.ac("48.3")
@pytest.mark.parametrize("visibility", ["at_bet_deadline", "at_pool_deadline"])
def test_picks_are_hidden_before_and_public_at_the_bet_deadline(client, user_repo, clock, now, visibility):
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    pool = make_pool(client, ana_headers, now, pick_visibility=visibility)
    join(client, pool, ana_headers, bruno, bruno_headers)
    bet = create_bet(client, pool["id"], ana_headers)
    add_pick(client, pool, bet, bruno_headers, option=1)

    deadline = datetime.fromisoformat(pool["deadline"].replace("Z", "+00:00"))
    clock.now = deadline - timedelta(microseconds=1)
    assert read_pool(client, pool, ana_headers)["bets"][0]["revealed"] is False
    # Before the deadline, the Creator sees only their own Pick too (none here) and the Member own.
    assert [pick["user_id"] for pick in read_picks(client, pool, ana_headers)] == []
    assert [pick["user_id"] for pick in read_picks(client, pool, bruno_headers)] == [bruno.id]
    assert read_picks(client, pool) == []

    clock.now = deadline
    assert read_pool(client, pool, ana_headers)["bets"][0]["revealed"] is True
    resolved = resolve(client, pool, bet, ana_headers, option=1)
    assert resolved["revealed"] is True
    assert {pick["user_id"] for pick in read_picks(client, pool, bruno_headers)} == {bruno.id}
    assert {pick["user_id"] for pick in read_picks(client, pool)} == {bruno.id}


# AC 48.4, 48.7, 48.8, 48.9


@pytest.mark.ac("48.4", "48.7", "48.8", "48.9")
def test_closed_bets_stay_hidden_until_the_reveal_time_and_only_the_creator_sees_them(
    client, user_repo, clock, now
):
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    late = now + timedelta(days=10)
    pool = make_pool(
        client, ana_headers, now,
        pick_visibility="at_reveal_time", deadline=iso(now + timedelta(days=2)), reveal_at=iso(late),
    )
    join(client, pool, ana_headers, bruno, bruno_headers)
    bet = create_bet(client, pool["id"], ana_headers)
    add_pick(client, pool, bet, bruno_headers, option=0)
    add_pick(client, pool, bet, ana_headers, option=1)

    clock.now = now + timedelta(days=3)
    # A closed, unrevealed Bet: the Creator sees its Picks and can resolve it.
    assert {pick["user_id"] for pick in read_picks(client, pool, ana_headers)} == {ana.id, bruno.id}
    assert read_pool(client, pool, ana_headers)["bets"][0]["revealed"] is False
    resolve(client, pool, bet, ana_headers, option=0)

    # The Member sees only their own Pick, flagged as resolved at the reveal, and no result.
    member_pool = read_pool(client, pool, bruno_headers)
    member_bet = member_pool["bets"][0]
    assert member_bet["revealed"] is False
    assert member_bet["resolution"] is None
    assert member_bet["winning_outcome_id"] is None
    member_picks = read_picks(client, pool, bruno_headers)
    assert [(pick["user_id"], pick["results_at_reveal"]) for pick in member_picks] == [(bruno.id, True)]
    assert "is_correct" not in member_picks[0]
    # The Creator sees the result on the same read.
    creator_bet = read_pool(client, pool, ana_headers)["bets"][0]
    assert creator_bet["resolution"] == {"type": "choice", "winning_outcome_id": bet["options"][0]["id"]}

    # Unrevealed it counts in no Leaderboard or Record.
    assert {
        (entry["user"]["id"], entry["wins"], entry["losses"])
        for entry in client.get(f"/api/pools/{pool['id']}/leaderboard").get_json()
    } == {(ana.id, 0, 0), (bruno.id, 0, 0)}
    record = client.get(f"/api/users/{bruno.id}/record?pool={pool['id']}").get_json()
    assert (record["wins"], record["losses"], record["pools_resolved"], record["pools_won"]) == (0, 0, 0, 0)

    # Once the reveal time arrives, picks and result are public and count.
    clock.now = late
    public_bet = read_pool(client, pool, bruno_headers)["bets"][0]
    assert public_bet["revealed"] is True
    assert public_bet["resolution"] == {"type": "choice", "winning_outcome_id": bet["options"][0]["id"]}
    assert {pick["user_id"] for pick in read_picks(client, pool, bruno_headers)} == {ana.id, bruno.id}
    entries = client.get(f"/api/pools/{pool['id']}/leaderboard").get_json()
    assert {(entry["user"]["id"], entry["wins"], entry["losses"]) for entry in entries} == {
        (ana.id, 0, 1), (bruno.id, 1, 0)
    }
    record = client.get(f"/api/users/{bruno.id}/record?pool={pool['id']}").get_json()
    assert (record["wins"], record["losses"], record["pools_resolved"]) == (1, 0, 1)


@pytest.mark.ac("48.7", "48.8")
def test_text_judgements_are_hidden_from_others_but_shown_to_creator(client, user_repo, clock, now):
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    pool = make_pool(
        client, ana_headers, now,
        pick_visibility="at_reveal_time", reveal_at=iso(now + timedelta(days=10)),
    )
    join(client, pool, ana_headers, bruno, bruno_headers)
    bet = text_bet(client, pool, ana_headers)
    pick = add_pick(client, pool, bet, bruno_headers, payload={"answer_text": "Silva"})
    clock.now = now + timedelta(days=3)
    resolved = client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/resolve",
        json={"judgements": {pick["id"]: True}}, headers=ana_headers,
    )
    assert resolved.status_code == 200, resolved.get_json()
    member_picks = read_picks(client, pool, bruno_headers)
    assert [(p["user_id"], p["results_at_reveal"], "is_correct" in p) for p in member_picks] == [
        (bruno.id, True, False)
    ]
    creator_picks = read_picks(client, pool, ana_headers)
    assert [(p["user_id"], p["is_correct"]) for p in creator_picks] == [(bruno.id, True)]


@pytest.mark.ac("48.9")
def test_own_pick_is_always_shown(client, user_repo, now):
    # 48.9 Even while the Pool is open and Picks are blind, I see my own Pick.
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    pool = make_pool(client, ana_headers, now)
    join(client, pool, ana_headers, bruno, bruno_headers)
    bet = create_bet(client, pool["id"], ana_headers)
    add_pick(client, pool, bet, bruno_headers, option=1)
    picks = read_picks(client, pool, bruno_headers)
    assert [(pick["user_id"], pick["outcome_id"]) for pick in picks] == [
        (bruno.id, bet["options"][1]["id"])
    ]


# AC 48.5


@pytest.mark.ac("48.5")
def test_reveal_now_reveals_closed_bets_and_open_bets_at_their_deadline(client, user_repo, clock, now):
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    pool = make_pool(
        client, ana_headers, now,
        pick_visibility="at_reveal_time", reveal_at=iso(now + timedelta(days=20)),
    )
    join(client, pool, ana_headers, bruno, bruno_headers)
    bet = create_bet(client, pool["id"], ana_headers)
    add_pick(client, pool, bet, bruno_headers, option=0)
    clock.now = now + timedelta(days=3)
    resolve(client, pool, bet, ana_headers, option=0)

    # Only the Creator reveals; the body is empty.
    refused = client.post(f"/api/pools/{pool['id']}/reveal", headers=bruno_headers)
    assert refused.status_code == 403
    assert refused.get_json() == {"error": "Only the pool's creator can edit the pool."}
    invalid = client.post(f"/api/pools/{pool['id']}/reveal", json={"x": 1}, headers=ana_headers)
    assert invalid.status_code == 400
    revealed = client.post(f"/api/pools/{pool['id']}/reveal", headers=ana_headers)
    assert revealed.status_code == 200
    body = revealed.get_json()
    assert (body["pick_visibility"], body["reveal_at"]) == ("at_reveal_time", iso(clock.now))
    assert body["bets"][0]["revealed"] is True
    assert body["bets"][0]["resolution"]["winning_outcome_id"] == bet["options"][0]["id"]
    assert [entry["wins"] for entry in client.get(f"/api/pools/{pool['id']}/leaderboard").get_json()] == [1]

    # An open Pool with a future reveal: Reveal now leaves the open Bet hidden until its deadline.
    clock.now = now
    open_pool = make_pool(
        client, ana_headers, now,
        pick_visibility="at_reveal_time", reveal_at=iso(now + timedelta(days=20)),
    )
    join(client, open_pool, ana_headers, bruno, bruno_headers)
    open_bet = create_bet(client, open_pool["id"], ana_headers)
    add_pick(client, open_pool, open_bet, bruno_headers, option=0)
    assert client.post(f"/api/pools/{open_pool['id']}/reveal", headers=ana_headers).status_code == 200
    assert read_pool(client, open_pool, ana_headers)["bets"][0]["revealed"] is False
    clock.now = now + timedelta(days=2)
    assert read_pool(client, open_pool, ana_headers)["bets"][0]["revealed"] is True


# AC 48.6


@pytest.mark.ac("48.6")
def test_a_revealed_bet_never_hides_again(client, user_repo, clock, now):
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    pool = make_pool(client, ana_headers, now)
    join(client, pool, ana_headers, bruno, bruno_headers)
    bet = create_bet(client, pool["id"], ana_headers)
    add_pick(client, pool, bet, bruno_headers, option=0)
    clock.now = now + timedelta(days=3)
    assert read_pool(client, pool, ana_headers)["bets"][0]["revealed"] is True

    # A change that would move the reveal into the future is refused.
    refused = client.patch(
        f"/api/pools/{pool['id']}",
        json={"pick_visibility": "at_reveal_time", "reveal_at": iso(clock.now + timedelta(days=1))},
        headers=ana_headers,
    )
    assert refused.status_code == 409
    assert refused.get_json() == {"error": "A revealed bet can never be hidden again."}
    assert stored_pool(client, pool, ana_headers)["pick_visibility"] == "at_bet_deadline"

    # Changes that keep it revealed are saved.
    always = client.patch(
        f"/api/pools/{pool['id']}", json={"pick_visibility": "always"}, headers=ana_headers
    )
    assert always.status_code == 200
    assert always.get_json()["bets"][0]["revealed"] is True
    assert stored_pool(client, pool, ana_headers)["pick_visibility"] == "always"


@pytest.mark.ac("48.6")
def test_a_reveal_time_that_already_passed_cannot_be_moved_later(client, user_repo, clock, now):
    ana, ana_headers = sign_in(user_repo, name="Ana")
    reveal_at = now + timedelta(days=3)
    pool = make_pool(
        client, ana_headers, now,
        pick_visibility="at_reveal_time", reveal_at=iso(reveal_at),
    )
    bet = create_bet(client, pool["id"], ana_headers)
    add_pick(client, pool, bet, ana_headers, option=0)
    clock.now = reveal_at + timedelta(seconds=1)
    assert read_pool(client, pool, ana_headers)["bets"][0]["revealed"] is True
    refused = client.patch(
        f"/api/pools/{pool['id']}",
        json={"reveal_at": iso(clock.now + timedelta(days=1))},
        headers=ana_headers,
    )
    assert refused.status_code == 409
    assert refused.get_json() == {"error": "A revealed bet can never be hidden again."}
    # Editing the name without touching the reveal time still works after the time passed.
    renamed = client.patch(f"/api/pools/{pool['id']}", json={"name": "Renamed"}, headers=ana_headers)
    assert renamed.status_code == 200
    assert renamed.get_json()["reveal_at"] == iso(reveal_at)
    # Sending the same visibility and reveal time back from the edit form also works.
    resaved = client.patch(
        f"/api/pools/{pool['id']}",
        json={"pick_visibility": "at_reveal_time", "reveal_at": iso(reveal_at)},
        headers=ana_headers,
    )
    assert resaved.status_code == 200


@pytest.mark.ac("48.6")
def test_editing_a_pool_after_reveal_now_keeps_a_reveal_time_with_microseconds(
    client, user_repo, clock, now
):
    ana, ana_headers = sign_in(user_repo, name="Ana")
    pool = make_pool(
        client, ana_headers, now,
        pick_visibility="at_reveal_time", reveal_at=iso(now + timedelta(days=5)),
    )
    create_bet(client, pool["id"], ana_headers)
    clock.now = now + timedelta(days=3, microseconds=456789)
    revealed = client.post(f"/api/pools/{pool['id']}/reveal", headers=ana_headers)
    assert revealed.status_code == 200
    stored_reveal_at = revealed.get_json()["reveal_at"]
    assert "." in stored_reveal_at
    renamed = client.patch(
        f"/api/pools/{pool['id']}",
        json={
            "name": "Renamed after reveal",
            "pick_visibility": "at_reveal_time",
            "reveal_at": stored_reveal_at,
        },
        headers=ana_headers,
    )
    assert renamed.status_code == 200, renamed.get_json()
    assert renamed.get_json()["reveal_at"] == stored_reveal_at
    assert renamed.get_json()["name"] == "Renamed after reveal"


@pytest.mark.no_ac("race guard: a reveal during a visibility edit keeps Bets revealed")
def test_a_visibility_edit_racing_with_another_change_cannot_hide_bets(
    client, user_repo, pool_repo, clock, now, monkeypatch
):
    ana, ana_headers = sign_in(user_repo, name="Ana")
    pool = make_pool(
        client, ana_headers, now,
        pick_visibility="at_reveal_time", reveal_at=iso(now + timedelta(days=10)),
    )
    create_bet(client, pool["id"], ana_headers)
    clock.now = now + timedelta(days=3)
    real_update = pool_repo.update_pool

    def reveal_first(pool_id, changes, at):
        stored = pool_repo.get_pool(pool_id)
        reveal_changes = stored.reveal_now(by=ana, now=at)
        real_update(pool_id, reveal_changes, at)
        return real_update(pool_id, changes, at)

    monkeypatch.setattr(pool_repo, "update_pool", reveal_first)
    response = client.patch(
        f"/api/pools/{pool['id']}",
        json={
            "pick_visibility": "at_reveal_time",
            "reveal_at": iso(clock.now + timedelta(days=30)),
        },
        headers=ana_headers,
    )
    assert response.status_code == 409
    assert response.get_json() == {"error": "A revealed bet can never be hidden again."}


@pytest.mark.ac("48.5")
def test_reveal_now_on_an_always_pool_is_a_no_op(client, people, now):
    _, ana, *_ = people
    pool = make_pool(client, ana, now, pick_visibility="always")
    created = create_bet(client, pool["id"], ana)
    response = client.post(f"/api/pools/{pool['id']}/reveal", headers=ana)
    assert response.status_code == 200
    body = response.get_json()
    assert body["pick_visibility"] == "always"
    assert body["bets"][0]["revealed"] is True
    assert body["bets"][0]["id"] == created["id"]


@pytest.mark.ac("48.7")
def test_creator_sees_closed_unrevealed_bets_picks_only(client, user_repo, clock, now):
    # 48.7 The Creator sees the Picks on a closed, unrevealed Bet; nobody else does.
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    cleo, cleo_headers = sign_in(user_repo, name="Cleo")
    pool = make_pool(
        client, ana_headers, now,
        pick_visibility="at_reveal_time", reveal_at=iso(now + timedelta(days=10)),
    )
    join(client, pool, ana_headers, bruno, bruno_headers)
    bet = create_bet(client, pool["id"], ana_headers)
    add_pick(client, pool, bet, bruno_headers, option=1)
    clock.now = now + timedelta(days=3)
    assert [pick["user_id"] for pick in read_picks(client, pool, ana_headers)] == [bruno.id]
    assert [pick["user_id"] for pick in read_picks(client, pool, bruno_headers)] == [bruno.id]
    assert read_picks(client, pool, cleo_headers) == []


@pytest.mark.ac("48.8")
def test_member_without_a_pick_sees_no_result(client, user_repo, clock, now):
    # 48.8 A Member without a Pick still sees no result on a resolved, unrevealed Bet.
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    pool = make_pool(
        client, ana_headers, now,
        pick_visibility="at_reveal_time", reveal_at=iso(now + timedelta(days=10)),
    )
    join(client, pool, ana_headers, bruno, bruno_headers)
    bet = create_bet(client, pool["id"], ana_headers)
    add_pick(client, pool, bet, ana_headers, option=0)
    clock.now = now + timedelta(days=3)
    resolve(client, pool, bet, ana_headers, option=0)
    assert read_pool(client, pool, bruno_headers)["bets"][0]["resolution"] is None
    assert read_pool(client, pool, ana_headers)["bets"][0]["resolution"] is not None
    assert read_picks(client, pool, bruno_headers) == []  # no own Pick to show


@pytest.mark.ac("48.8")
def test_record_counts_unrevealed_bets_once_they_reveal_and_pool_wins(client, user_repo, clock, now):
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    pool = make_pool(
        client, ana_headers, now,
        pick_visibility="at_reveal_time", reveal_at=iso(now + timedelta(days=5)),
    )
    join(client, pool, ana_headers, bruno, bruno_headers)
    bet = create_bet(client, pool["id"], ana_headers)
    add_pick(client, pool, bet, bruno_headers, option=0)
    clock.now = now + timedelta(days=3)
    resolve(client, pool, bet, ana_headers, option=0)

    # Resolved, but unrevealed: Pool status is RESOLVED, yet no Pool win and no Record figures.
    pool_for_bruno = read_pool(client, pool, bruno_headers)
    assert pool_for_bruno["status"] == "RESOLVED"
    assert pool_for_bruno["bets"][0]["revealed"] is False
    before = client.get(f"/api/users/{bruno.id}/record?pool={pool['id']}").get_json()
    assert (before["wins"], before["losses"], before["pools_resolved"], before["pools_won"]) == (0, 0, 0, 0)
    played = client.get(f"/api/users/{bruno.id}/record/pools").get_json()["pools"]
    assert [p["id"] for p in played] == [pool["id"]]

    clock.now = now + timedelta(days=5)
    after = client.get(f"/api/users/{bruno.id}/record?pool={pool['id']}").get_json()
    assert (after["wins"], after["losses"], after["pools_resolved"], after["pools_won"]) == (1, 0, 1, 1)


@pytest.mark.no_ac("Creator-only guard on visibility and Reveal now; no US48 AC names it")
def test_only_the_creator_changes_visibility_or_reveals(client, people, now):
    _, ana, bruno, bruno_headers, *_ = people
    pool = make_pool(client, ana, now)
    join(client, pool, ana, bruno, bruno_headers)
    edited = client.patch(
        f"/api/pools/{pool['id']}", json={"pick_visibility": "always"}, headers=bruno_headers
    )
    assert edited.status_code == 403
    assert edited.get_json() == {"error": "Only the pool's creator can edit the pool."}
    revealed = client.post(f"/api/pools/{pool['id']}/reveal", headers=bruno_headers)
    assert revealed.status_code == 403
    assert revealed.get_json() == {"error": "Only the pool's creator can edit the pool."}
    assert stored_pool(client, pool, ana)["pick_visibility"] == "at_bet_deadline"

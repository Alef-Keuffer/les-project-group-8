"""US33: A Decider classifies and publishes free-text answers."""

import pytest

from tests.acceptance.steps import create_pool, join, sign_in
from tests.acceptance.test_us28_open_ended import answer, freeze_clock, text_bet


@pytest.fixture
def scenario(client, user_repo):
    _, decider = sign_in(user_repo, "Decider")
    pool = create_pool(client, decider)
    bet = text_bet(client, pool["id"], decider)
    participants = []
    for name, text in [("Ana", "Porto"), ("Bruno", "FC Porto"), ("Carla", "Benfica"), ("Diogo", None)]:
        user, headers = sign_in(user_repo, name)
        join(client, pool, decider, user, headers)
        saved = None
        if text is not None:
            response = answer(client, pool, bet, headers, text)
            assert response.status_code == 201
            saved = response.get_json()["id"]
        participants.append((user, saved))
    return pool["id"], bet["id"], decider, participants


def resolve(client, pool, bet, headers, judgements):
    return client.post(
        f"/api/pools/{pool}/bets/{bet}/resolve", headers=headers, json={"judgements": judgements},
    )


def reloaded_bet(client, pool, bet):
    response = client.get(f"/api/pools/{pool}")
    assert response.status_code == 200
    return next(item for item in response.get_json()["bets"] if item["id"] == bet)


def record(client, pool, user):
    response = client.get(f"/api/users/{user.id}/record", query_string={"pool": pool})
    assert response.status_code == 200
    return response.get_json()["wins"], response.get_json()["losses"]


@pytest.mark.ac("33.1")
def test_decider_publishes_judgements_at_the_deadline(client, user_repo, pool_repo, clock, scenario):
    # 33.1 Given a Pool reaches its deadline with text answers on two Bets
    pool, bet, decider, participants = scenario
    _, viewer = sign_in(user_repo, "Visitor")
    other_bet = text_bet(client, pool, decider, "Who scores last?")
    assert answer(client, {"id": pool}, other_bet, decider, "Private").status_code == 201
    freeze_clock(clock, pool_repo, 0)
    before_picks = client.get(f"/api/pools/{pool}/picks", headers=viewer)
    assert before_picks.status_code == 200
    assert all("is_correct" not in p for p in before_picks.get_json()["picks"])

    # When the Decider confirms judgements on one Bet
    judgements = {pick: user.name == "Ana" for user, pick in participants if pick}
    response = resolve(client, pool, bet, decider, judgements)

    # Then the Bet is resolved and readers see its answers and judgements via /picks
    assert response.status_code == 200
    assert response.get_json()["resolution"] == {"type": "text"}
    assert reloaded_bet(client, pool, bet)["resolution"] == {"type": "text"}
    after_picks = client.get(f"/api/pools/{pool}/picks", headers=viewer)
    assert after_picks.status_code == 200
    anonymous_picks = client.get(f"/api/pools/{pool}/picks")
    assert anonymous_picks.status_code == 200
    assert anonymous_picks.get_json() == after_picks.get_json()
    resolved_picks = [p for p in after_picks.get_json()["picks"] if p["bet_id"] == bet]
    unresolved_picks = [p for p in after_picks.get_json()["picks"] if p["bet_id"] == other_bet["id"]]
    assert {(p["user"]["name"], p["answer_text"], p["is_correct"]) for p in resolved_picks} == {
        ("Ana", "Porto", True), ("Bruno", "FC Porto", False), ("Carla", "Benfica", False),
    }
    assert all("is_correct" not in p for p in unresolved_picks)


@pytest.mark.parametrize(
    "correct_names, expected", [
        ({"Ana", "Bruno"}, [(1, 0), (1, 0), (0, 1), (0, 0)]),
        (set(), [(0, 1), (0, 1), (0, 1), (0, 0)]),
    ], ids=["33.2-equivalent-correct-answers", "33.3-no-correct-answers"],
)
@pytest.mark.ac("33.2", "33.3")
def test_classified_answers_count_once_in_records(
    client, pool_repo, clock, scenario, correct_names, expected,
):
    # Given three Users answered and a fourth did not
    pool, bet, decider, participants = scenario
    freeze_clock(clock, pool_repo, 1)

    # When the Decider classifies all submitted answers
    judgements = {pick: user.name in correct_names for user, pick in participants if pick}
    assert resolve(client, pool, bet, decider, judgements).status_code == 200

    # Then the Records and leaderboard both count each classified answer
    assert [record(client, pool, user) for user, _ in participants] == expected
    entries = client.get(f"/api/pools/{pool}/leaderboard").get_json()
    assert {entry["user"]["id"]: (entry["wins"], entry["losses"]) for entry in entries} == {
        user.id: score for (user, pick), score in zip(participants, expected) if pick
    }


def resolution_snapshot(client, pool, bet, decider, participants):
    """Read the Bet, Picks and Records through their normal endpoints after the deadline."""
    picks = client.get(f"/api/pools/{pool}/picks", headers=decider)
    assert picks.status_code == 200
    return (
        reloaded_bet(client, pool, bet),
        picks.get_json(),
        [record(client, pool, user) for user, _ in participants],
    )


@pytest.mark.parametrize("invalid", ["missing", "foreign", "non-boolean", "empty"])
@pytest.mark.ac("33.4")
def test_invalid_judgements_leave_bet_and_records_unchanged(
    client, pool_repo, clock, scenario, invalid,
):
    # 33.4 Given submitted judgements that do not classify each Pick on the target Bet
    pool, bet, decider, participants = scenario
    ana, bruno, carla = [pick for _, pick in participants if pick]
    judgements = {ana: True, bruno: False}
    if invalid == "foreign":
        other_bet = text_bet(client, pool, decider, "Who scores last?")
        foreign = answer(client, {"id": pool}, other_bet, decider, "Messi")
        assert foreign.status_code == 201
        judgements[foreign.get_json()["id"]] = False
    elif invalid == "non-boolean":
        judgements[carla] = 0
    elif invalid == "empty":
        judgements = {}
    freeze_clock(clock, pool_repo, 0)
    before = resolution_snapshot(client, pool, bet, decider, participants)

    # When the Decider tries to confirm
    response = resolve(client, pool, bet, decider, judgements)

    # Then nothing is saved or published and all Records stay unchanged
    assert response.status_code == 400
    assert before[0]["resolution"] is None
    assert resolution_snapshot(client, pool, bet, decider, participants) == before


@pytest.mark.ac("33.4")
def test_capped_pick_response_does_not_allow_partial_resolution(
    client, pool_repo, pick_repo, monkeypatch, clock, scenario,
):
    pool, bet, decider, participants = scenario
    freeze_clock(clock, pool_repo, 0)
    visible = {pick for _, pick in participants if pick}
    monkeypatch.setattr(pick_repo, "text_pick_ids_for_resolution", lambda _: (visible, len(visible) + 1))
    before = resolution_snapshot(client, pool, bet, decider, participants)

    response = resolve(client, pool, bet, decider, dict.fromkeys(visible, True))

    assert response.status_code == 400
    assert resolution_snapshot(client, pool, bet, decider, participants) == before


@pytest.mark.ac("33.5")
def test_decider_cannot_resolve_before_the_deadline(client, pool_repo, clock, scenario):
    # 33.5 Given the Pool is one microsecond before the deadline
    pool, bet, decider, participants = scenario
    freeze_clock(clock, pool_repo, -1)
    before = reloaded_bet(client, pool, bet)
    judgements = {pick: True for _, pick in participants if pick}

    # When the Decider submits a complete set of judgements
    response = resolve(client, pool, bet, decider, judgements)

    # Then the Bet is unchanged, and the attempted resolution has no effect once the deadline arrives
    assert response.status_code == 400
    assert response.get_json()["error"] == "This bet cannot be resolved before its deadline."
    freeze_clock(clock, pool_repo, 0)
    stored_bet, picks, records = resolution_snapshot(client, pool, bet, decider, participants)
    # Once the deadline arrives the Bet is revealed and closed, with no Resolution added.
    assert stored_bet == {**before, "revealed": True, "status": "CLOSED"}
    assert all("is_correct" not in pick for pick in picks["picks"])
    assert records == [(0, 0)] * len(participants)


@pytest.mark.parametrize(
    "signed_in, status", [(False, 401), (True, 403)], ids=["signed-out", "non-decider"],
)
@pytest.mark.ac("33.6")
def test_only_the_decider_can_resolve(
    client, user_repo, pool_repo, clock, scenario, signed_in, status,
):
    # 33.6 Given the deadline has passed and the caller is not the Decider
    pool, bet, decider, participants = scenario
    freeze_clock(clock, pool_repo, 0)
    headers = sign_in(user_repo, "Visitor")[1] if signed_in else {}
    before = resolution_snapshot(client, pool, bet, decider, participants)
    judgements = {pick: True for _, pick in participants if pick}

    # When the caller tries to confirm
    response = resolve(client, pool, bet, headers, judgements)

    # Then access is refused and neither the Bet nor the Records change
    assert response.status_code == status
    assert resolution_snapshot(client, pool, bet, decider, participants) == before


@pytest.mark.ac("33.7")
def test_published_judgements_cannot_be_changed(client, pool_repo, clock, scenario):
    # 33.7 Given a Bet has already been resolved with mixed judgements
    pool, bet, decider, participants = scenario
    freeze_clock(clock, pool_repo, 0)
    judgements = {pick: user.name == "Ana" for user, pick in participants if pick}
    assert resolve(client, pool, bet, decider, judgements).status_code == 200
    before = resolution_snapshot(client, pool, bet, decider, participants)

    # When the Decider submits different judgements for the same Bet
    changed = {pick: not correct for pick, correct in judgements.items()}
    response = resolve(client, pool, bet, decider, changed)

    # Then the original published answers and Records are preserved
    assert response.status_code == 409
    assert response.get_json()["error"] == "This bet is already resolved."
    assert resolution_snapshot(client, pool, bet, decider, participants) == before


@pytest.mark.ac("33.8")
def test_decider_can_resolve_a_bet_with_no_answers(client, pool_repo, clock, scenario):
    # 33.8 Given a closed Bet has no answers and a separate Bet already contributes to Records
    pool, answered_bet, decider, participants = scenario
    empty_bet = text_bet(client, pool, decider, "Who scores last?")["id"]
    freeze_clock(clock, pool_repo, 0)
    judgements = {pick: user.name == "Ana" for user, pick in participants if pick}
    assert resolve(client, pool, answered_bet, decider, judgements).status_code == 200
    before_bet, before_picks, before_records = resolution_snapshot(
        client, pool, empty_bet, decider, participants,
    )
    assert before_bet["resolution"] is None
    assert before_records == [(1, 0), (0, 1), (0, 1), (0, 0)]

    # When the Decider confirms without any judgements
    response = resolve(client, pool, empty_bet, decider, {})

    # Then only the empty Bet's status changes
    assert response.status_code == 200
    resolved_bet = {**before_bet, "resolution": {"type": "text"}}
    assert response.get_json() == resolved_bet
    assert resolution_snapshot(client, pool, empty_bet, decider, participants) == (
        resolved_bet, before_picks, before_records,
    )


@pytest.mark.ac("33.7")
def test_concurrent_confirmation_cannot_overwrite_the_first(client, pool_repo, monkeypatch, clock, scenario):
    pool, bet, decider, participants = scenario
    freeze_clock(clock, pool_repo, 0)
    first = {pick: user.name == "Ana" for user, pick in participants if pick}
    second = {pick: not correct for pick, correct in first.items()}
    publish = pool_repo.resolve_text_bet

    def publish_after_other_request(pool_id, bet_id, judgements, now):
        assert publish(pool_id, bet_id, first, now) is not None
        return publish(pool_id, bet_id, judgements, now)

    # The request has passed its service checks when the other request wins the database update.
    monkeypatch.setattr(pool_repo, "resolve_text_bet", publish_after_other_request)
    response = resolve(client, pool, bet, decider, second)

    assert response.status_code == 409
    _, picks, records = resolution_snapshot(client, pool, bet, decider, participants)
    assert {pick["id"]: pick["is_correct"] for pick in picks["picks"]} == first
    assert records == [(1, 0), (0, 1), (0, 1), (0, 0)]

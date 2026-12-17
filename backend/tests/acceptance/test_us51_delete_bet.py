"""US51: Delete a Bet until it is resolved (ADR 0009)."""

from datetime import datetime
from unittest.mock import Mock
from uuid import uuid4

import pytest

from pools.models import UserSummary
from tests.acceptance.steps import create_bet, create_pool, seed_pick, sign_in, stored_pool


@pytest.fixture
def creator_pool(client, user_repo):
    _, creator = sign_in(user_repo)
    return create_pool(client, creator), creator


@pytest.mark.parametrize("closed", [False, True], ids=["open", "closed"])
@pytest.mark.ac("51.2")
def test_creator_deletes_unresolved_bet_with_its_picks(
    client, clock, creator_pool, user_repo, pool_repo, pick_repo, closed
):
    # Given the Creator's open or closed Pool with Picks on two unresolved Bets
    pool, creator = creator_pool
    member, _ = sign_in(user_repo, name="Ben")
    bet = seed_pick(client, pool_repo, pick_repo, member, pool, creator)
    other = seed_pick(client, pool_repo, pick_repo, member, pool, creator)
    if closed:
        clock.now = datetime.fromisoformat(pool["deadline"])

    # When the Creator deletes one Bet
    url = f"/api/bets/{bet['id']}"
    response = client.delete(url, headers=creator)

    # Then only that Bet and its Picks disappear
    assert response.status_code == 204
    assert response.data == b""
    assert [item["id"] for item in stored_pool(client, pool, creator)["bets"]] == [other["id"]]
    assert pick_repo.get(bet["id"], member.id) is None
    assert pick_repo.get(other["id"], member.id) is not None
    # When the Creator retries, the deleted Bet is still absent
    repeated = client.delete(url, headers=creator)
    assert repeated.status_code == 404
    assert repeated.get_json() == {"error": "Bet not found."}


@pytest.mark.ac("51.1")
def test_creator_sees_only_the_count_of_hidden_picks(
    client, creator_pool, user_repo, pool_repo, pick_repo, monkeypatch
):
    # Given an open Pool with one picked Bet and one empty Bet
    pool, creator = creator_pool
    member, member_headers = sign_in(user_repo, name="Ben")
    bet = seed_pick(client, pool_repo, pick_repo, member, pool, creator)
    empty = create_bet(client, pool["id"], creator)
    count_picks = Mock(wraps=pool_repo.get_pick_counts)
    monkeypatch.setattr(pool_repo, "get_pick_counts", count_picks)

    # When the Creator, another Member and a logged-out viewer open the Pool
    creator_bets = stored_pool(client, pool, creator)["bets"]
    member_bets = stored_pool(client, pool, member_headers)["bets"]
    public_bets = stored_pool(client, pool, {})["bets"]

    # Then only the Creator receives the aggregate, and the Picks stay hidden
    assert creator_bets == [
        {**bet, "pick_count": 1},
        {**empty, "pick_count": 0},
    ]
    assert member_bets == public_bets == [bet, empty]
    assert client.get(f"/api/pools/{pool['id']}/picks", headers=creator).get_json() == {"picks": []}
    count_picks.assert_called_once_with(pool["id"], pool["creator"]["id"])


@pytest.mark.parametrize("answer_type", ["choice", "text"])
@pytest.mark.ac("51.4")
def test_resolved_bet_returns_conflict(client, clock, creator_pool, answer_type):
    # Given the Creator's Bet with a published Resolution
    pool, creator = creator_pool
    if answer_type == "text":
        response = client.post(
            f"/api/pools/{pool['id']}/bets",
            json={"answer_type": "text", "statement": "Who scores first?"},
            headers=creator,
        )
        assert response.status_code == 201
        bet = response.get_json()
    else:
        bet = create_bet(client, pool["id"], creator)
    clock.now = datetime.fromisoformat(pool["deadline"])
    resolution = {"judgements": {}} if answer_type == "text" else {"winning_outcome_id": bet["options"][0]["id"]}
    resolved = client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/resolve", json=resolution, headers=creator
    )
    assert resolved.status_code == 200

    # When the Creator tries to delete the Bet
    response = client.delete(f"/api/bets/{bet['id']}", headers=creator)

    # Then the API refuses and the Resolution remains in the Pool
    assert response.status_code == 409
    assert response.get_json() == {"error": "This bet is already resolved."}
    assert stored_pool(client, pool, creator)["bets"][0]["resolution"] == resolved.get_json()["resolution"]


@pytest.mark.ac("51.5")
def test_only_the_creator_may_delete(client, creator_pool, user_repo, pool_repo):
    # Given a Bet whose Decider is a different User from the Creator
    pool, creator = creator_pool
    decider, decider_headers = sign_in(user_repo, name="Ben")
    bet = create_bet(client, pool["id"], creator)
    pool_repo.pools[0].decider = UserSummary.of(decider)
    url = f"/api/bets/{bet['id']}"

    # When the Decider and a logged-out visitor try to delete it
    decider_response = client.delete(url, headers=decider_headers)
    visitor_response = client.delete(url)

    # Then both requests are refused and the Bet remains in the Pool
    assert decider_response.status_code == 403
    assert decider_response.get_json() == {"error": "Only the pool's creator can delete its bets."}
    assert visitor_response.status_code == 401
    assert visitor_response.get_json() == {"error": "Authentication required."}
    assert stored_pool(client, pool, creator)["bets"][0]["id"] == bet["id"]


@pytest.mark.parametrize("bet_id", ["invalid", str(uuid4())])
@pytest.mark.no_ac("API convention: 404 for an unknown or malformed Bet id")
def test_missing_bet_returns_not_found(client, creator_pool, bet_id):
    # Given an invalid or unknown Bet id
    _, creator = creator_pool

    # When the Creator requests deletion
    response = client.delete(f"/api/bets/{bet_id}", headers=creator)

    # Then the API reports that the Bet could not be found
    assert response.status_code == 404
    assert response.get_json() == {"error": "Bet not found."}


@pytest.mark.parametrize(
    ("concurrent_change", "status", "message"),
    [
        ("resolve", 409, "This bet is already resolved."),
        ("delete", 404, "Bet not found."),
    ],
)
@pytest.mark.ac("51.4")
def test_delete_checks_the_current_bet(
    client, creator_pool, pool_repo, monkeypatch, concurrent_change, status, message
):
    # Given a Bet that will change between the read and the delete
    pool, creator = creator_pool
    bet = create_bet(client, pool["id"], creator)
    delete = pool_repo.delete_unresolved_bet

    def change_first(pool_id, bet_id):
        if concurrent_change == "resolve":
            pool_repo.resolve_bet(pool_id, bet_id, bet["options"][0]["id"])
        else:
            delete(pool_id, bet_id)
        return delete(pool_id, bet_id)

    monkeypatch.setattr(pool_repo, "delete_unresolved_bet", change_first)

    # When the Creator requests deletion
    response = client.delete(f"/api/bets/{bet['id']}", headers=creator)

    # Then the response reports the current state of the Bet
    assert response.status_code == status
    assert response.get_json() == {"error": message}

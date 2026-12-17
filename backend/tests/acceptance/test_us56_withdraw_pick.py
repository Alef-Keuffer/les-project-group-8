"""US56: a Member can withdraw their own Pick while its Bet is open."""

from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest

from pools.models import PoolChanges

from tests.acceptance.steps import (
    bearer,
    create_bet,
    create_pool,
    iso,
    join,
    pick_payload,
    record,
    sign_in,
    token_for,
)


@pytest.mark.ac("56.1")
@pytest.mark.parametrize("answer_type", ["choice", "text"])
def test_member_can_withdraw_and_pick_again(client, user_repo, answer_type):
    # Given a Member's Pick on an open Bet of either answer type
    user, headers = sign_in(user_repo)
    pool = create_pool(client, headers)
    if answer_type == "text":
        created = client.post(
            f"/api/pools/{pool['id']}/bets", headers=headers,
            json={"statement": "Who wins?", "answer_type": "text"},
        )
        assert created.status_code == 201
        bet = created.get_json()
    else:
        bet = create_bet(client, pool["id"], headers)
    path = f"/api/pools/{pool['id']}/bets/{bet['id']}/picks"
    answer = {"answer_text": "My answer"} if answer_type == "text" else pick_payload(bet["options"][0]["id"])
    saved = client.post(path, headers=headers, json=answer)
    assert saved.status_code == 201

    # When the Member withdraws it
    withdrawn = client.delete(f"{path}/me", headers=headers)

    # Then the Pick is gone, and the Member can pick again
    assert withdrawn.status_code == 204
    assert withdrawn.data == b""

    picks = client.get(f"/api/pools/{pool['id']}/picks", headers=headers)
    assert picks.get_json() == {"picks": []}
    saved_again = client.post(path, headers=headers, json=answer)
    assert saved_again.status_code == 201
    assert saved_again.get_json()["user_id"] == user.id
    assert saved_again.get_json()["id"] != saved.get_json()["id"]


@pytest.mark.ac("56.2")
@pytest.mark.parametrize(
    ("cutoff", "message"),
    [("lock_at", "Picks are locked for this pool."), ("deadline", "Picks are closed for this pool.")],
)
def test_pick_is_kept_at_the_lock_boundary(client, user_repo, clock, cutoff, message):
    # Given a Member's Pick on a Pool whose lock time or deadline is reached
    _, headers = sign_in(user_repo)
    now = datetime.now(timezone.utc)
    clock.now = now
    boundary = now + timedelta(hours=1)
    pool = create_pool(client, headers, deadline=iso(boundary if cutoff == "deadline" else now + timedelta(days=1)))
    if cutoff == "lock_at":
        planned = client.patch(f"/api/pools/{pool['id']}", headers=headers, json={"lock_at": iso(boundary)})
        assert planned.status_code == 200
    bet = create_bet(client, pool["id"], headers)
    path = f"/api/pools/{pool['id']}/bets/{bet['id']}/picks"
    saved = client.post(path, headers=headers, json=pick_payload(bet["options"][0]["id"]))
    assert saved.status_code == 201

    clock.now = boundary

    # When the Member tries to withdraw it
    refused = client.delete(f"{path}/me", headers=headers)

    # Then the API refuses, and the Pick is kept
    assert refused.status_code == 409
    assert refused.get_json() == {"error": message}
    assert client.get(f"/api/pools/{pool['id']}/picks", headers=headers).get_json()["picks"] == [saved.get_json()]


@pytest.mark.no_ac("auth convention: only a logged-in Member withdraws")
def test_withdraw_requires_an_authenticated_member(client, user_repo):
    # Given a Pool with a Bet, and callers who are not its Members
    _, creator = sign_in(user_repo)
    _, outsider = sign_in(user_repo, name="Bruno")
    pool = create_pool(client, creator, listed=False)
    bet = create_bet(client, pool["id"], creator)
    path = f"/api/pools/{pool['id']}/bets/{bet['id']}/picks/me"

    # When each one tries to withdraw, Then the API refuses with the documented error
    for headers, status, message in [
        ({}, 401, "Authentication required."),
        (bearer(token_for(str(uuid4()))), 403, "No user exists for this account."),
        (outsider, 403, "Only members of this pool can withdraw picks."),
    ]:
        response = client.delete(path, headers=headers)
        assert response.status_code == status
        assert response.get_json() == {"error": message}


@pytest.mark.no_ac("API convention: 404 for an unknown Pool, Bet or Pick")
def test_missing_pool_bet_or_own_pick_returns_404(client, user_repo):
    # Given the Creator's Pick, and a Member with no Pick, on a Bet
    _, creator = sign_in(user_repo)
    member, member_headers = sign_in(user_repo, name="Bruno")
    pool = create_pool(client, creator)
    other_pool = create_pool(client, creator)
    bet = create_bet(client, pool["id"], creator)
    join(client, pool, creator, member, member_headers)
    path = f"/api/pools/{pool['id']}/bets/{bet['id']}/picks"
    saved = client.post(path, headers=creator, json=pick_payload(bet["options"][0]["id"]))
    assert saved.status_code == 201

    # When a withdrawal names an unknown Pool or Bet, or a Bet without the caller's Pick,
    # Then it is not found, and the saved Pick stays
    for pool_id, bet_id, headers, message in [
        (str(uuid4()), bet["id"], creator, "Pool not found."),
        (pool["id"], str(uuid4()), creator, "Bet not found."),
        (other_pool["id"], bet["id"], creator, "Bet not found."),
        (pool["id"], bet["id"], member_headers, "Pick not found."),
    ]:
        response = client.delete(f"/api/pools/{pool_id}/bets/{bet_id}/picks/me", headers=headers)
        assert response.status_code == 404
        assert response.get_json() == {"error": message}
    assert client.get(f"/api/pools/{pool['id']}/picks", headers=creator).get_json()["picks"] == [saved.get_json()]


@pytest.mark.ac("56.3")
def test_withdrawn_pick_counts_in_neither_the_record_nor_the_leaderboard(client, user_repo, clock):
    # Given two winning Picks, one of them withdrawn
    creator, creator_headers = sign_in(user_repo)
    member, member_headers = sign_in(user_repo, name="Bruno")
    now = datetime.now(timezone.utc)
    clock.now = now
    pool = create_pool(client, creator_headers, deadline=iso(now + timedelta(hours=1)))
    bet = create_bet(client, pool["id"], creator_headers)
    join(client, pool, creator_headers, member, member_headers)
    path = f"/api/pools/{pool['id']}/bets/{bet['id']}"
    winner = bet["options"][0]["id"]
    for headers in (creator_headers, member_headers):
        assert client.post(f"{path}/picks", headers=headers, json=pick_payload(winner)).status_code == 201

    assert client.delete(f"{path}/picks/me", headers=member_headers).status_code == 204

    # When the Bet is resolved
    clock.now = now + timedelta(hours=2)
    resolved = client.post(f"{path}/resolve", headers=creator_headers, json={"winning_outcome_id": winner})
    assert resolved.status_code == 200, resolved.get_json()

    # Then the withdrawn Pick counts in neither the Leaderboard nor the Record
    leaderboard = client.get(f"/api/pools/{pool['id']}/leaderboard")
    assert leaderboard.status_code == 200
    assert leaderboard.get_json() == [record(creator, wins=1, losses=0)]
    user_record = client.get(f"/api/users/{member.id}/record", query_string={"pool": pool["id"]})
    assert user_record.status_code == 200
    assert (user_record.get_json()["wins"], user_record.get_json()["losses"]) == (0, 0)


@pytest.mark.no_ac("race guard: a lock during the withdrawal keeps the Pick")
def test_withdraw_is_refused_when_the_creator_locks_before_the_delete(
    client, user_repo, pick_repo, pool_repo, clock, monkeypatch,
):
    # Given a saved Pick, and a Creator who locks Picks while the withdrawal is under way
    clock.now = datetime.now(timezone.utc)
    _, headers = sign_in(user_repo)
    pool = create_pool(client, headers)
    bet = create_bet(client, pool["id"], headers)
    path = f"/api/pools/{pool['id']}/bets/{bet['id']}/picks"
    saved = client.post(path, headers=headers, json=pick_payload(bet["options"][0]["id"]))
    assert saved.status_code == 201
    withdraw = pick_repo.withdraw_pick

    def lock_first(pool_id, bet_id, user_id, at):
        clock.now += timedelta(seconds=1)
        assert pool_repo.update_pool(pool_id, PoolChanges(lock_at=clock.now), clock.now) is not None
        return withdraw(pool_id, bet_id, user_id, at)

    monkeypatch.setattr(pick_repo, "withdraw_pick", lock_first)

    # When the Member withdraws
    refused = client.delete(f"{path}/me", headers=headers)

    # Then the lock wins, and the Pick is kept
    assert refused.status_code == 409
    assert refused.get_json() == {"error": "Picks are locked for this pool."}
    assert client.get(f"/api/pools/{pool['id']}/picks", headers=headers).get_json()["picks"] == [saved.get_json()]

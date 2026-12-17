"""US18: Only the Pool's decider can resolve its Bets."""

import uuid
from dataclasses import replace
from datetime import datetime, timedelta, timezone

import pytest

from pools.models import ChoiceResolution, UserSummary
from tests.acceptance.steps import bearer, create_bet, create_pool, expired_token, iso, sign_in


@pytest.fixture
def pool_with_decider(client, user_repo, pool_repo):
    _, creator_headers = sign_in(user_repo, "Creator")
    decider, decider_headers = sign_in(user_repo, "Decider")
    _, participant_headers = sign_in(user_repo, "Participant")
    pool = create_pool(client, creator_headers)
    bet = create_bet(client, pool["id"], creator_headers)
    # Creation currently assigns the creator as decider; seed distinct roles to
    # prove that resolution checks the decider, independently of the creator.
    pool_repo.pools[0] = replace(
        pool_repo.pools[0],
        decider=UserSummary.of(decider),
        deadline=datetime.now(timezone.utc) - timedelta(seconds=1),
    )
    return pool, bet, {
        "creator": creator_headers,
        "decider": decider_headers,
        "participant": participant_headers,
    }


@pytest.mark.parametrize("role", ["creator", "participant"])
@pytest.mark.ac("18.1")
def test_non_decider_is_forbidden_and_bet_unchanged(client, pool_repo, pool_with_decider, role):
    # Given a Bet in a pool where someone else is the decider
    pool, bet, headers = pool_with_decider
    before = tuple(pool_repo.pools)

    # When I try to resolve it
    response = client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/resolve",
        json={"winning_outcome_id": bet["options"][0]["id"]},
        headers=headers[role],
    )

    # Then I get a 403 error and the Bet is unchanged
    assert response.status_code == 403
    assert response.get_json() == {"error": "Only the pool's decider can resolve its bets."}
    assert tuple(pool_repo.pools) == before


@pytest.mark.ac("18.2")
def test_decider_who_is_not_creator_can_resolve(client, pool_repo, pool_with_decider):
    # Given a Bet in a pool where I am the decider but not the creator
    pool, bet, headers = pool_with_decider
    winner = bet["options"][1]["id"]

    # When I resolve it
    response = client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/resolve",
        json={"winning_outcome_id": winner}, headers=headers["decider"],
    )

    # Then the resolution is accepted
    assert response.status_code == 200
    assert response.get_json() == {
        **bet,
        "revealed": True,
        "resolution": {"type": "choice", "winning_outcome_id": winner},
        "winning_outcome_id": winner,
        # The Pool's deadline was moved into the past after the Bet was read, so the Bet now closes then.
        "status": "CLOSED",
        "effective_lock_at": iso(pool_repo.pools[0].deadline),
        "effective_deadline": iso(pool_repo.pools[0].deadline),
    }
    assert pool_repo.get_pool(pool["id"]).find_bet(bet["id"]).resolution == ChoiceResolution(winner)


@pytest.mark.parametrize("role", ["decider", "participant"])
@pytest.mark.parametrize("target", [
    "unknown-pool", "unknown-bet", "malformed-pool", "malformed-bet", "other-pool-bet",
])
@pytest.mark.ac("18.3")
def test_missing_or_mismatched_bet_returns_404(
    client, pool_repo, pool_with_decider, role, target,
):
    # Given an unknown pool or Bet id, or a Bet from another pool
    pool, bet, headers = pool_with_decider
    pool_id, bet_id = pool["id"], bet["id"]
    if target == "unknown-pool":
        pool_id = str(uuid.uuid4())
    elif target == "unknown-bet":
        bet_id = str(uuid.uuid4())
    elif target == "malformed-pool":
        pool_id = "invalid"
    elif target == "malformed-bet":
        bet_id = "invalid"
    else:
        other_pool = create_pool(client, headers["creator"])
        other_bet = create_bet(client, other_pool["id"], headers["creator"])
        bet_id = other_bet["id"]
    before = tuple(pool_repo.pools)

    # When I try to resolve it
    response = client.post(
        f"/api/pools/{pool_id}/bets/{bet_id}/resolve",
        json={"winning_outcome_id": bet["options"][0]["id"]}, headers=headers[role],
    )

    # Then I get a 404 response that names what was not found
    assert response.status_code == 404
    assert response.get_json() == {
        "error": "Pool not found." if target in ("unknown-pool", "malformed-pool") else "Bet not found.",
    }
    assert tuple(pool_repo.pools) == before


@pytest.mark.parametrize("auth", ["missing", "invalid", "expired"])
@pytest.mark.ac("18.4")
def test_resolve_requires_login(client, pool_repo, pool_with_decider, auth):
    # Given no token, an invalid one, or the decider's expired one
    pool, bet, _ = pool_with_decider
    decider_id = pool_repo.get_pool(pool["id"]).decider.id
    headers = {} if auth == "missing" else bearer(
        expired_token(decider_id) if auth == "expired" else "invalid",
    )
    before = tuple(pool_repo.pools)

    # When I try to resolve a Bet
    response = client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/resolve",
        json={"winning_outcome_id": bet["options"][0]["id"]}, headers=headers,
    )

    # Then I get a 401 error and the Bet is unchanged
    assert response.status_code == 401
    assert tuple(pool_repo.pools) == before

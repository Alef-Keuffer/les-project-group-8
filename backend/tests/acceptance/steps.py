"""Reusable "Given" steps, so each test reads like its acceptance criterion."""

import uuid
from dataclasses import replace
from datetime import datetime, timedelta, timezone

import jwt
from cryptography.hazmat.primitives.asymmetric import ec

from pools.answers import ChoiceAnswer
from pools.models import Membership, MembershipStatus, UserSummary
from users.models import User

# Throwaway ES256 key pair: the app under test trusts SIGNING_KEY's public half,
# so tokens signed with it go through the real verification. FORGERY_KEY is not trusted.
SIGNING_KEY = ec.generate_private_key(ec.SECP256R1())
FORGERY_KEY = ec.generate_private_key(ec.SECP256R1())

# When seed_pick saves its Picks: before any Pool a test creates locks or closes.
SEEDED_AT = datetime(2000, 1, 1, tzinfo=timezone.utc)

# The required fields of the OpenAPI `Pool` schema, plus the workflow fields for the Creator.
POOL_KEYS = {
    "view", "id", "name", "description", "deadline", "lock_at", "pick_visibility", "reveal_at",
    "status", "creator", "decider", "bets", "created_at", "listed", "membership", "members",
}
CREATOR_POOL_KEYS = POOL_KEYS | {"awaiting_resolution_count", "can_delete"}
# The required fields of the OpenAPI `PoolSummary` schema; only the Creator sees the awaiting count (US54).
POOL_SUMMARY_KEYS = {
    "id", "name", "description", "deadline", "status", "creator", "listed", "membership", "bet_count",
}
CREATOR_POOL_SUMMARY_KEYS = POOL_SUMMARY_KEYS | {"awaiting_resolution_count"}
# The required fields of the OpenAPI `Bet` schema.
BET_KEYS = {
    "id", "pool_id", "statement", "answer_type", "presentation", "resolution", "winning_outcome_id",
    "revealed", "options", "lock_at", "deadline", "effective_lock_at", "effective_deadline", "status",
    "created_at",
}


def stored_pool(client, pool: dict, headers: dict) -> dict:
    """Read the Pool back through GET /api/pools/<id> to check persisted state."""
    response = client.get(f"/api/pools/{pool['id']}", headers=headers)
    assert response.status_code == 200, response.get_json()
    return response.get_json()


def sign_in(
    user_repo,
    name="Ana",
    user_id: str | None = None,
) -> tuple[User, dict]:
    """Seed a User and return it with auth headers carrying a valid token for it."""
    user = User(id=user_id or str(uuid.uuid4()), name=name)
    user_repo.add(user)
    return user, bearer(token_for(user.id))


def token_for(
    user_id: str,
    *,
    expires_in: timedelta = timedelta(hours=1),
    audience: str = "authenticated",
    key=SIGNING_KEY,
) -> str:
    """A Supabase-style access token; override one part for an expired, wrong-audience or forged one."""
    claims = {"sub": user_id, "aud": audience, "exp": datetime.now(timezone.utc) + expires_in}
    return jwt.encode(claims, key, algorithm="ES256")


def expired_token(user_id: str) -> str:
    return token_for(user_id, expires_in=timedelta(minutes=-5))


def wrong_audience_token(user_id: str) -> str:
    return token_for(user_id, audience="anon")


def forged_token(user_id: str) -> str:
    return token_for(user_id, key=FORGERY_KEY)


def bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def create_pool(
    client,
    headers: dict,
    **overrides,
) -> dict:
    """Create a pool as the User the headers belong to."""
    response = client.post(
        "/api/pools",
        json=pool_payload(**overrides),
        headers=headers,
    )
    assert response.status_code == 201, response.get_json()
    return response.get_json()


def pool_payload(**overrides) -> dict:
    """Listed, as every Pool was before US37; its tests ask for unlisted ones."""
    payload = {
        "name": "Champions League Final",
        "description": "Predictions for the final.",
        "deadline": iso(datetime.now(timezone.utc) + timedelta(days=7)),
        "listed": True,
    }
    payload.update(overrides)
    return payload


def create_bet(
    client,
    pool_id: str,
    headers: dict,
    **overrides,
) -> dict:
    """Add a Bet to an existing Pool as its creator."""
    response = client.post(
        f"/api/pools/{pool_id}/bets",
        json=bet_payload(**overrides),
        headers=headers,
    )
    assert response.status_code == 201, response.get_json()
    return response.get_json()


def bet_payload(**overrides) -> dict:
    payload = {
        "statement": "Real Madrid wins in 90 minutes.",
        "options": ["Yes, they win", "No, draw or loss"],
    }
    payload.update(overrides)
    return payload


def pick_payload(outcome_id: str) -> dict:
    return {"outcome_id": outcome_id}


def iso(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def seed_pick(client, pool_repo, pick_repo, user, pool, headers, *, winner=None, choice=0) -> dict:
    """Add a Bet as the Pool's creator, store the User's Pick on it, and resolve it if `winner` is set.

    The User becomes a Member first, as anyone who picks is (US35).
    """
    make_member(pool_repo, pool, user)
    bet = create_bet(client, pool["id"], headers)
    # Seeded as if picked long before the Pool locked, so a test may then move its clock past the deadline.
    pick_repo.create_or_replace(bet["id"], user.id, ChoiceAnswer(bet["options"][choice]["id"]), SEEDED_AT)
    if winner is not None:
        pool_repo.resolve_bet(pool["id"], bet["id"], bet["options"][winner]["id"])
    return bet


def seed_record(client, pool_repo, pick_repo, user, pool, headers, wins, losses) -> None:
    """Give the User `wins` winning and `losses` losing Picks on new resolved Bets in the Pool."""
    for winner in [0] * wins + [1] * losses:
        seed_pick(client, pool_repo, pick_repo, user, pool, headers, winner=winner)


def leaderboard(client, pool_repo, pool) -> list:
    """Move the Pool's deadline into the past, then read its Leaderboard; a Pool has none while OPEN."""
    passed = datetime.now(timezone.utc) - timedelta(seconds=1)
    pool_repo.pools = [
        replace(stored, deadline=passed) if stored.id == pool["id"] else stored
        for stored in pool_repo.pools
    ]
    # Public: deliberately no Authorization header.
    response = client.get(f"/api/pools/{pool['id']}/leaderboard")
    assert response.status_code == 200
    return response.get_json()


def make_member(pool_repo, pool: dict, user) -> None:
    """Make `user` a Member straight in the fake, skipping the Join request; nothing if they are one."""
    asked = Membership(UserSummary(user.id, user.name), MembershipStatus.REQUESTED, datetime.now(timezone.utc))
    if pool_repo.add_join_request(pool["id"], asked) is not None:
        pool_repo.approve_join_request(pool["id"], user.id)


def record(user, wins, losses, rank=1, former_member=False) -> dict:
    return {
        "user": {"id": user.id, "name": user.name},
        "wins": wins,
        "losses": losses,
        "rank": rank,
        "former_member": former_member,
    }


def join(client, pool: dict, creator_headers: dict, member, member_headers: dict) -> None:
    """Make `member` a Member of the Pool: they ask to join and its Creator approves (US35)."""
    asked = client.post(f"/api/pools/{pool['id']}/requests", headers=member_headers)
    assert asked.status_code == 201, asked.get_json()
    approved = client.post(f"/api/pools/{pool['id']}/requests/{member.id}/approve", headers=creator_headers)
    assert approved.status_code == 200, approved.get_json()

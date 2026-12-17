"""Public JSON representation of Pools and Bets."""

from datetime import datetime, timezone

from .listing import PoolListItem
from .models import Bet, ChoiceResolution, Membership, Pool, Resolution, TextResolution, UserSummary


def pool_to_json(
    pool: Pool,
    now: datetime,
    viewer_id: str | None = None,
    *,
    pick_counts: dict[str, int] | None = None,
) -> dict:
    """The full Pool, with `viewer_id`'s membership; None means logged out."""
    counts = pick_counts if pick_counts is not None and viewer_id == pool.creator.id else {}
    data = {
        "view": "full",
        "id": pool.id,
        "name": pool.name,
        "description": pool.description,
        "deadline": _utc_iso(pool.deadline),
        "lock_at": _utc_iso(pool.lock_at) if pool.lock_at is not None else None,
        "pick_visibility": pool.pick_visibility.value,
        "reveal_at": _utc_iso(pool.reveal_at) if pool.reveal_at is not None else None,
        "status": pool.status(now).value,
        "creator": _user_to_json(pool.creator),
        "decider": _user_to_json(pool.decider),
        "bets": [bet_to_json(pool, bet, now, viewer_id, pick_count=counts.get(bet.id)) for bet in pool.bets],
        "created_at": _utc_iso(pool.created_at),
        "listed": pool.listed,
        "membership": pool.membership_of(viewer_id).value,
        "members": [_user_to_json(user) for user in pool.members()],
    }
    if viewer_id is not None and viewer_id == pool.creator.id:
        data["can_delete"] = pool.can_delete
        data["awaiting_resolution_count"] = pool.awaiting_resolution_count(now)
    return data


def pool_list_item_to_json(item: PoolListItem, now: datetime, viewer_id: str | None = None) -> dict:
    """A Pool on home's list: what its card shows, with no Bets (US39)."""
    pool = item.pool
    data = {
        "id": pool.id,
        "name": pool.name,
        "description": pool.description,
        "deadline": _utc_iso(pool.deadline),
        "status": item.status(now).value,
        "creator": _user_to_json(pool.creator),
        "listed": pool.listed,
        "membership": pool.membership_of(viewer_id).value,
        "bet_count": item.bet_count,
    }
    if viewer_id is not None and viewer_id == pool.creator.id:
        data["awaiting_resolution_count"] = item.awaiting_resolution_count(now)
    return data


def pool_view_to_json(
    pool: Pool,
    now: datetime,
    viewer_id: str | None = None,
    *,
    pick_counts: dict[str, int] | None = None,
) -> dict:
    """The full Pool for a viewer who can read it, and its preview for anyone else (US37)."""
    if pool.readable_by(viewer_id):
        return pool_to_json(pool, now, viewer_id, pick_counts=pick_counts)
    return {
        "view": "preview",
        "id": pool.id,
        "name": pool.name,
        "description": pool.description,
        "deadline": _utc_iso(pool.deadline),
        "status": pool.status(now).value,
        "creator": _user_to_json(pool.creator),
        "listed": pool.listed,
        "membership": pool.membership_of(viewer_id).value,
    }


def membership_to_json(pool_id: str, membership: Membership) -> dict:
    return {
        "pool_id": pool_id,
        "user": _user_to_json(membership.user),
        "status": membership.status.value,
        "created_at": _utc_iso(membership.created_at),
    }


def join_request_to_json(membership: Membership) -> dict:
    return {"user": _user_to_json(membership.user), "created_at": _utc_iso(membership.created_at)}


def bet_to_json(pool: Pool, bet: Bet, now: datetime, viewer_id: str | None, *, pick_count: int | None = None) -> dict:
    """`bet` of `pool` as `viewer_id` sees it now: its own times, its effective ones and its phase (US47)."""
    resolution = bet.resolution if pool.reveals_bet_to(bet, viewer_id, now) else None
    schedule = pool.bet_schedule(bet)
    return {
        "id": bet.id,
        "pool_id": bet.pool_id,
        "statement": bet.statement,
        "answer_type": bet.answer_type.value,
        "presentation": bet.presentation.value,
        "resolution": _resolution_to_json(resolution),
        "winning_outcome_id": (
            resolution.winning_outcome_id if isinstance(resolution, ChoiceResolution) else None
        ),
        "revealed": pool.bet_revealed(bet, now),
        "options": [{"id": option.id, "label": option.label} for option in bet.options],
        "lock_at": _utc_iso(bet.lock_at) if bet.lock_at is not None else None,
        "deadline": _utc_iso(bet.deadline) if bet.deadline is not None else None,
        "effective_lock_at": _utc_iso(schedule.effective_lock_at),
        "effective_deadline": _utc_iso(schedule.deadline),
        "status": pool.bet_state(bet, now).status.value,
        "created_at": _utc_iso(bet.created_at),
        **({"pick_count": pick_count} if pick_count is not None else {}),
    }


def _resolution_to_json(resolution: Resolution | None) -> dict | None:
    if isinstance(resolution, ChoiceResolution):
        return {"type": "choice", "winning_outcome_id": resolution.winning_outcome_id}
    if isinstance(resolution, TextResolution):
        return {"type": "text"}
    return None


def _user_to_json(user: UserSummary) -> dict:
    return {"id": user.id, "name": user.name}


def _utc_iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")

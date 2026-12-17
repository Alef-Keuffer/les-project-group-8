"""HTTP layer for picks: parse the request, call the service, return JSON."""

from datetime import datetime, timezone

from flask import Blueprint, jsonify, request

from pools.answers import ChoiceAnswer, TextAnswer
from shared.auth import LoginGuard, ViewerGuard
from users.models import User

from .models import FormerMember, Pick
from .service import PickService


def create_picks_blueprint(
    service: PickService, login_required: LoginGuard, viewer_optional: ViewerGuard
) -> Blueprint:
    blueprint = Blueprint("picks", __name__)

    @blueprint.get("/pools/<pool_id>/picks")
    @viewer_optional
    def list_picks(pool_id, viewer: User | None):
        picks = service.list_picks(pool_id, viewer.id if viewer else None)
        return jsonify(picks=[pick_to_json(pick) for pick in picks])

    @blueprint.post("/pools/<pool_id>/bets/<bet_id>/picks")
    @login_required
    def save_pick(pool_id, bet_id, current_user: User):
        pick = service.save_pick(pool_id, bet_id, request.get_json(silent=True), current_user)
        return jsonify(pick_to_json(pick)), 201

    @blueprint.delete("/pools/<pool_id>/bets/<bet_id>/picks/me")
    @login_required
    def withdraw_pick(pool_id, bet_id, current_user: User):
        service.withdraw_pick(pool_id, bet_id, current_user)
        return "", 204

    # Removing a Member can delete their Picks, so these live beside the Picks (US38).
    @blueprint.delete("/pools/<pool_id>/members/<user_id>")
    @login_required
    def remove_member(pool_id, user_id, current_user: User):
        service.remove_member(pool_id, user_id, request.args.get("picks", "keep"), current_user)
        return "", 204

    @blueprint.get("/pools/<pool_id>/former-members")
    @login_required
    def list_former_members(pool_id, current_user: User):
        return jsonify([_former_member_to_json(item) for item in service.former_members(pool_id, current_user)])

    @blueprint.delete("/pools/<pool_id>/former-members/<user_id>/picks")
    @login_required
    def delete_former_member_picks(pool_id, user_id, current_user: User):
        service.delete_former_member_picks(pool_id, user_id, current_user)
        return "", 204

    return blueprint


def _former_member_to_json(item: FormerMember) -> dict:
    return {"user": {"id": item.user.id, "name": item.user.name}, "picks": item.picks}


def pick_to_json(pick: Pick) -> dict:
    result = {
        "id": pick.id,
        "bet_id": pick.bet_id,
        "user_id": pick.user_id,
        "user": {"id": pick.user.id, "name": pick.user.name},
        # Exactly one of the two is set, matching the Bet's answer type.
        "outcome_id": pick.answer.outcome_id if isinstance(pick.answer, ChoiceAnswer) else None,
        "answer_text": pick.answer.text if isinstance(pick.answer, TextAnswer) else None,
        "created_at": _utc_iso(pick.created_at),
        "former_member": pick.former_member,
        "results_at_reveal": pick.results_at_reveal,
    }
    if pick.is_correct is not None:
        result["is_correct"] = pick.is_correct
    return result


def _utc_iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")

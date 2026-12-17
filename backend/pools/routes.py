"""HTTP layer for pools: parse the request, call the service, return JSON."""

from flask import Blueprint, jsonify, request

from shared.auth import LoginGuard, ViewerGuard
from shared.clock import Clock
from shared.validation import accept_only, require_json_object
from users.models import User

from .listing import Scope, parse_pool_query
from .models import Pool
from .serializers import (
    bet_to_json,
    join_request_to_json,
    membership_to_json,
    pool_list_item_to_json,
    pool_view_to_json,
)
from .service import PoolService


def create_pools_blueprint(
    service: PoolService, login_required: LoginGuard, viewer_optional: ViewerGuard, clock: Clock
) -> Blueprint:
    blueprint = Blueprint("pools", __name__)

    def _list_pools_for(viewer_id: str | None):
        items = service.list_pools(parse_pool_query(request.args), viewer_id)
        now = clock()
        return jsonify([pool_list_item_to_json(item, now, viewer_id) for item in items])

    @login_required
    def _list_my_pools(current_user: User):
        return _list_pools_for(current_user.id)

    @viewer_optional
    def _list_public_pools(viewer: User | None):
        return _list_pools_for(viewer.id if viewer else None)

    @blueprint.get("/pools")
    def list_pools():
        if request.args.get("scope") == Scope.MINE.value:
            return _list_my_pools()
        return _list_public_pools()

    @blueprint.get("/pools/<pool_id>")
    @viewer_optional
    def get_pool(pool_id, viewer: User | None):
        return _pool_response(service.get_pool(pool_id), viewer.id if viewer else None)

    def _pool_response(pool: Pool, viewer_id: str | None):
        counts = service.pick_counts_for_creator(pool, viewer_id)
        return jsonify(pool_view_to_json(pool, clock(), viewer_id, pick_counts=counts))

    @blueprint.post("/pools")
    @login_required
    def create_pool(current_user: User):
        pool = service.create_pool(request.get_json(silent=True), creator=current_user)
        return _pool_response(pool, current_user.id), 201

    @blueprint.patch("/pools/<pool_id>")
    @login_required
    def update_pool(pool_id, current_user: User):
        pool = service.update_pool(pool_id, request.get_json(silent=True), editor=current_user)
        return _pool_response(pool, current_user.id)

    @blueprint.delete("/pools/<pool_id>")
    @login_required
    def delete_pool(pool_id, current_user: User):
        service.delete_pool(pool_id, creator=current_user)
        return "", 204

    @blueprint.post("/pools/<pool_id>/close")
    @login_required
    def close_picking(pool_id, current_user: User):
        _require_empty_body()
        pool = service.close_picking(pool_id, creator=current_user)
        return _pool_response(pool, current_user.id)

    @blueprint.post("/pools/<pool_id>/lock")
    @login_required
    def lock_picks(pool_id, current_user: User):
        _require_empty_body()
        pool = service.lock_picks(pool_id, creator=current_user)
        return _pool_response(pool, current_user.id)

    @blueprint.post("/pools/<pool_id>/reveal")
    @login_required
    def reveal_now(pool_id, current_user: User):
        _require_empty_body()
        pool = service.reveal_now(pool_id, creator=current_user)
        return _pool_response(pool, current_user.id)

    @blueprint.post("/pools/<pool_id>/bets")
    @login_required
    def create_bet(pool_id, current_user: User):
        pool, bet = service.create_bet(pool_id, request.get_json(silent=True), creator=current_user)
        return jsonify(bet_to_json(pool, bet, clock(), current_user.id)), 201

    @blueprint.patch("/bets/<bet_id>")
    @login_required
    def update_bet(bet_id, current_user: User):
        return _bet_response(service.update_bet(bet_id, request.get_json(silent=True), editor=current_user), current_user)

    @blueprint.post("/bets/<bet_id>/lock")
    @login_required
    def lock_bet(bet_id, current_user: User):
        _require_empty_body()
        return _bet_response(service.lock_bet(bet_id, creator=current_user), current_user)

    @blueprint.post("/bets/<bet_id>/close")
    @login_required
    def close_bet(bet_id, current_user: User):
        _require_empty_body()
        return _bet_response(service.close_bet(bet_id, creator=current_user), current_user)

    def _bet_response(bet, current_user: User):
        pool = service.get_pool(bet.pool_id)
        counts = service.pick_counts_for_creator(pool, current_user.id)
        return jsonify(bet_to_json(pool, bet, clock(), current_user.id, pick_count=counts.get(bet.id, 0)))

    @blueprint.delete("/bets/<bet_id>")
    @login_required
    def delete_bet(bet_id, current_user: User):
        service.delete_bet(bet_id, creator=current_user)
        return "", 204

    @blueprint.post("/pools/<pool_id>/requests")
    @login_required
    def request_join(pool_id, current_user: User):
        _require_empty_body()
        membership, created = service.request_join(pool_id, current_user)
        return jsonify(membership_to_json(str(pool_id), membership)), 201 if created else 200

    @blueprint.get("/pools/<pool_id>/requests")
    @login_required
    def list_requests(pool_id, current_user: User):
        return jsonify([join_request_to_json(item) for item in service.list_requests(pool_id, current_user)])

    @blueprint.delete("/pools/<pool_id>/requests/me")
    @login_required
    def cancel_request(pool_id, current_user: User):
        service.cancel_request(pool_id, current_user)
        return "", 204

    @blueprint.delete("/pools/<pool_id>/requests/<user_id>")
    @login_required
    def reject_request(pool_id, user_id, current_user: User):
        service.reject_request(pool_id, user_id, creator=current_user)
        return "", 204

    @blueprint.post("/pools/<pool_id>/requests/approve")
    @login_required
    def approve_all_requests(pool_id, current_user: User):
        _require_empty_body()
        memberships = service.approve_all_requests(pool_id, creator=current_user)
        return jsonify([membership_to_json(str(pool_id), item) for item in memberships])

    @blueprint.post("/pools/<pool_id>/requests/<user_id>/approve")
    @login_required
    def approve_request(pool_id, user_id, current_user: User):
        _require_empty_body()
        membership = service.approve_request(pool_id, user_id, creator=current_user)
        return jsonify(membership_to_json(str(pool_id), membership))

    @blueprint.delete("/pools/<pool_id>/members/me")
    @login_required
    def leave(pool_id, current_user: User):
        service.leave(pool_id, current_user)
        return "", 204

    return blueprint


def _require_empty_body() -> None:
    """The User acted on is in the path or the token, never in the body."""
    payload = request.get_json(silent=True)
    if payload is not None:
        accept_only(require_json_object(payload))

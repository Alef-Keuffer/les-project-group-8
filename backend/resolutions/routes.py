"""HTTP entry point for confirming a Bet's Resolution."""

from flask import Blueprint, jsonify, request

from pools.serializers import bet_to_json
from shared.auth import LoginGuard
from shared.clock import Clock
from users.models import User

from .service import ResolutionService


def create_resolutions_blueprint(service: ResolutionService, login_required: LoginGuard, clock: Clock) -> Blueprint:
    blueprint = Blueprint("resolutions", __name__)

    @blueprint.post("/pools/<pool_id>/bets/<bet_id>/resolve")
    @login_required
    def resolve_bet(pool_id: str, bet_id: str, current_user: User):
        pool, bet = service.resolve_bet(pool_id, bet_id, request.get_json(silent=True), current_user)
        now = clock()
        return jsonify(bet_to_json(
            bet,
            revealed=pool.bet_revealed(bet, now),
            show_resolution=pool.reveals_bet_to(bet, current_user.id, now),
        ))

    return blueprint

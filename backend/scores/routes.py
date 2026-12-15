"""HTTP endpoints for pool leaderboards and combined Records; the token is optional (US37)."""

from flask import Blueprint, jsonify, request

from shared.auth import ViewerGuard
from users.models import User

from .models import UserRecord
from .service import ScoreService


def create_scores_blueprint(service: ScoreService, viewer_optional: ViewerGuard) -> Blueprint:
    blueprint = Blueprint("scores", __name__)

    @blueprint.get("/pools/<pool_id>/leaderboard")
    @viewer_optional
    def get_leaderboard(pool_id, viewer: User | None):
        return jsonify([
            {
                "user": {"id": entry.score.user_id, "name": entry.score.user_name},
                "wins": entry.score.wins,
                "losses": entry.score.losses,
                "rank": entry.rank,
                "former_member": entry.former_member,
            }
            for entry in service.get_leaderboard(pool_id, viewer.id if viewer else None)
        ])

    @blueprint.get("/users/<user_id>/record")
    @viewer_optional
    def get_record(user_id, viewer: User | None):
        viewer_id = viewer.id if viewer else None
        return jsonify(_record_to_json(service.get_record(user_id, request.args.getlist("pool"), viewer_id)))

    @blueprint.get("/users/<user_id>/record/pools")
    @viewer_optional
    def list_played_pools(user_id, viewer: User | None):
        played = service.played_pools(user_id, viewer.id if viewer else None)
        return jsonify({
            "user": {"id": played.user_id, "name": played.user_name},
            "pools": [
                {"id": pool.id, "name": pool.name, "listed": pool.listed, "viewer_played": pool.viewer_played}
                for pool in played.pools
            ],
        })

    return blueprint


def _record_to_json(record: UserRecord) -> dict:
    return {
        "user": {"id": record.user_id, "name": record.user_name},
        "pools": [{"id": pool.id, "name": pool.name} for pool in record.pools],
        "wins": record.wins,
        "losses": record.losses,
        "pools_resolved": record.pools_resolved,
        "pools_won": record.pools_won,
    }

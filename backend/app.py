"""Friendly Pools API: wires the modules together.

Each module (users, pools, picks) has routes -> service -> repository; scores has no
table, so its service reads through the pools and picks services. This file only
builds those objects and registers them on the Flask app.

Run locally with `flask run`; Gunicorn uses `app:create_app()`.
"""

from flask import Flask, jsonify

from picks.repository import PostgresPickRepository
from picks.routes import create_picks_blueprint
from picks.service import PickService
from pools.repository import PostgresPoolRepository
from pools.routes import create_pools_blueprint
from pools.service import PoolService
from resolutions.routes import create_resolutions_blueprint
from resolutions.service import ResolutionService
from scores.routes import create_scores_blueprint
from scores.service import ScoreService
from shared.auth import TokenVerifier, create_login_guard, create_viewer_guard
from shared.clock import Clock, system_clock
from shared.db import create_connection_pool, use_request_transaction
from shared.errors import register_error_handlers
from users.repository import PostgresUserRepository
from users.routes import create_users_blueprint
from users.service import UserService


def create_app(
    user_repo=None,
    pool_repo=None,
    pick_repo=None,
    token_verifier=None,
    clock: Clock | None = None,
    db_pool=None,
) -> Flask:
    """Tests pass in fake repositories, a verifier trusting their own key and a clock they set;
    otherwise the real repositories and the system clock are used. Tests of the real Psycopg
    repositories may pass the connection pool too; otherwise one is built from DATABASE_URL."""
    app = Flask(__name__)

    if user_repo is None or pool_repo is None or pick_repo is None:
        get_connection = use_request_transaction(app, db_pool or create_connection_pool())
        user_repo = user_repo or PostgresUserRepository(get_connection)
        pool_repo = pool_repo or PostgresPoolRepository(get_connection)
        pick_repo = pick_repo or PostgresPickRepository(get_connection)
    token_verifier = token_verifier or TokenVerifier.from_env()
    if clock is None:
        clock = system_clock

    user_service = UserService(user_repo)
    pool_service = PoolService(pool_repo, clock)
    pick_service = PickService(pick_repo, pools=pool_service, clock=clock)
    resolution_service = ResolutionService(pools=pool_service, picks=pick_service, clock=clock)
    score_service = ScoreService(pools=pool_service, picks=pick_service, users=user_service, clock=clock)
    login_required = create_login_guard(token_verifier, user_service.get_user)
    viewer_optional = create_viewer_guard(token_verifier, user_service.get_user)

    @app.get("/api/health")
    def health():
        return jsonify(status="ok")

    app.register_blueprint(create_users_blueprint(user_service, login_required), url_prefix="/api")
    app.register_blueprint(create_pools_blueprint(pool_service, login_required, viewer_optional, clock), url_prefix="/api")
    app.register_blueprint(create_picks_blueprint(pick_service, login_required, viewer_optional), url_prefix="/api")
    app.register_blueprint(create_resolutions_blueprint(resolution_service, login_required, clock), url_prefix="/api")
    app.register_blueprint(create_scores_blueprint(score_service, viewer_optional), url_prefix="/api")
    register_error_handlers(app)
    return app

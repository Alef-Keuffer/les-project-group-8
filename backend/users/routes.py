"""HTTP layer for users: who the logged-in User is, what they are called, and public name search.

Users are never created here: a database trigger creates each one when its Account signs up.
"""

from flask import Blueprint, jsonify, request

from shared.auth import LoginGuard

from .models import User
from .service import UserService


def create_users_blueprint(service: UserService, login_required: LoginGuard) -> Blueprint:
    blueprint = Blueprint("users", __name__)

    @blueprint.get("/me")
    @login_required
    def me(current_user: User):
        return jsonify(user_to_json(current_user))

    @blueprint.patch("/me")
    @login_required
    def update_me(current_user: User):
        user = service.update_user(current_user.id, request.get_json(silent=True))
        return jsonify(user_to_json(user))

    @blueprint.get("/users")
    def search_users():
        users = service.search_users(request.args.get("name"))
        return jsonify([user_summary_to_json(user) for user in users])

    return blueprint


def user_to_json(user: User) -> dict:
    return {
        "id": user.id,
        "name": user.name,
        "confirm_before_resolution": user.confirm_before_resolution,
    }


def user_summary_to_json(user: User) -> dict:
    """Public view of a User: only id and name, never the User's own settings (US41)."""
    return {"id": user.id, "name": user.name}

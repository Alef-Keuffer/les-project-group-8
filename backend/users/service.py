"""Business rules for users."""

from shared.errors import NotFoundError, ValidationError
from shared.validation import accept_only, is_uuid, require_json_object, required_text

from .models import User

MAX_NAME_LENGTH = 80
MIN_SEARCH_LENGTH = 2
SEARCH_LIMIT = 10


class UserService:
    def __init__(self, repository):
        self._repository = repository

    def get_user(self, user_id) -> User:
        user = self._repository.get(user_id) if is_uuid(user_id) else None
        if user is None:
            raise NotFoundError("User not found.")
        return user

    def search_users(self, name) -> list[User]:
        """Public type-ahead search: at least 2 characters, at most 10 matches (US41)."""
        text = name.strip() if isinstance(name, str) else ""
        if len(text) < MIN_SEARCH_LENGTH:
            raise ValidationError(f"Search must be at least {MIN_SEARCH_LENGTH} characters.")
        return self._repository.search_by_name(text, limit=SEARCH_LIMIT)

    def rename_user(self, user_id, payload) -> User:
        """Renames only the logged-in User; an id in the body would be another User's."""
        payload = require_json_object(payload)
        accept_only(payload, "name")
        name = required_text(payload, "name", MAX_NAME_LENGTH)
        user = self._repository.update_name(str(user_id), name)
        if user is None:
            raise NotFoundError("User not found.")
        return user

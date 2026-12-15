"""Database access for users, using supabase-py. Rows are mapped to dataclasses by hand."""

from .models import User

_USER_COLUMNS = "id, name, confirm_before_resolution"


def _to_user(row: dict) -> User:
    return User(
        id=str(row["id"]),
        name=row["name"],
        confirm_before_resolution=bool(row["confirm_before_resolution"]),
    )


class SupabaseUserRepository:
    def __init__(self, client):
        self._db = client

    def get(self, user_id: str) -> User | None:
        rows = (
            self._db.table("users")
            .select(_USER_COLUMNS)
            .eq("id", user_id)
            .limit(1)
            .execute()
            .data
        )
        return _to_user(rows[0]) if rows else None

    def update(
        self,
        user_id: str,
        *,
        name: str | None = None,
        confirm_before_resolution: bool | None = None,
    ) -> User | None:
        changes: dict[str, object] = {}
        if name is not None:
            changes["name"] = name
        if confirm_before_resolution is not None:
            changes["confirm_before_resolution"] = confirm_before_resolution
        rows = (
            self._db.table("users")
            .update(changes)
            .eq("id", user_id)
            .select(_USER_COLUMNS)
            .execute()
            .data
        )
        return _to_user(rows[0]) if rows else None

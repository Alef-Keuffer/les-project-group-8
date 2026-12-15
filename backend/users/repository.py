"""Database access for users, using supabase-py. Rows are mapped to dataclasses by hand."""

from .models import User


class SupabaseUserRepository:
    def __init__(self, client):
        self._db = client

    def get(self, user_id: str) -> User | None:
        rows = self._db.table("users").select("id, name").eq("id", user_id).limit(1).execute().data
        return User(id=str(rows[0]["id"]), name=rows[0]["name"]) if rows else None

    def update_name(self, user_id: str, name: str) -> User | None:
        rows = (
            self._db.table("users")
            .update({"name": name})
            .eq("id", user_id)
            .select("id, name")
            .execute()
            .data
        )
        return User(id=str(rows[0]["id"]), name=rows[0]["name"]) if rows else None

    def search_by_name(self, text: str, limit: int = 10) -> list[User]:
        """Users whose names contain `text`, ignoring case, ordered by name then id (US41)."""
        rows = (
            self._db.table("users")
            .select("id, name")
            .filter("name", "ilike", _contains_pattern(text))
            .order("name")
            .order("id")
            .limit(limit)
            .execute()
            .data
        )
        return [User(id=str(row["id"]), name=row["name"]) for row in rows]


def _contains_pattern(text: str) -> str:
    """A LIKE/ILIKE pattern for a literal, case-insensitive "contains" (US41)."""
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"

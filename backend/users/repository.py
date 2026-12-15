"""Database access for users, using supabase-py. Rows are mapped to dataclasses by hand."""

from shared.pattern import literal_pattern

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
        """Users whose names contain `text` literally, ignoring case, ordered by name then id (US41).

        Uses `imatch` with the text regex-escaped, not `ilike`: PostgREST treats `*` as a wildcard in LIKE.
        """
        rows = (
            self._db.table("users")
            .select("id, name")
            .filter("name", "imatch", literal_pattern(text))
            .order("name")
            .order("id")
            .limit(limit)
            .execute()
            .data
        )
        return [User(id=str(row["id"]), name=row["name"]) for row in rows]

"""Database access for users, with plain parameterized SQL over Psycopg (ADR 0012).

`get_connection` returns the request's connection; Flask commits or rolls back its transaction."""

from collections.abc import Callable

from psycopg import Connection

from shared.db import execute

from .models import User

_USER_COLUMNS = "id, name, confirm_before_resolution"


def _to_user(row: dict) -> User:
    return User(id=str(row["id"]), name=row["name"], confirm_before_resolution=row["confirm_before_resolution"])


class PostgresUserRepository:
    def __init__(self, get_connection: Callable[[], Connection]):
        self._get_connection = get_connection

    def get(self, user_id: str) -> User | None:
        row = execute(
            self._get_connection(),
            f"SELECT {_USER_COLUMNS} FROM users WHERE id = %s", (user_id,)
        ).fetchone()
        return _to_user(row) if row else None

    def update(
        self,
        user_id: str,
        *,
        name: str | None = None,
        confirm_before_resolution: bool | None = None,
    ) -> User | None:
        """Changes the fields given; None keeps a field as it is."""
        row = execute(
            self._get_connection(),
            "UPDATE users SET name = COALESCE(%s, name),"
            " confirm_before_resolution = COALESCE(%s, confirm_before_resolution)"
            f" WHERE id = %s RETURNING {_USER_COLUMNS}",
            (name, confirm_before_resolution, user_id),
        ).fetchone()
        return _to_user(row) if row else None

    def search_by_name(self, text: str, limit: int = 10) -> list[User]:
        """Users whose names contain `text` literally, ignoring case, ordered by name ignoring case, then id (US41).

        `strpos` compares plain text, so no character in `text` acts as a wildcard or regex.
        """
        rows = execute(
            self._get_connection(),
            f"SELECT {_USER_COLUMNS} FROM users WHERE strpos(lower(name), lower(%s)) > 0"
            ' ORDER BY lower(name) COLLATE "C", name COLLATE "C", id LIMIT %s',
            (text, limit),
        ).fetchall()
        return [_to_user(row) for row in rows]

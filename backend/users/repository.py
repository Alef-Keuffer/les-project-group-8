"""Database access for users, with plain parameterized SQL over Psycopg (ADR 0012).

`connection` returns the request's connection; Flask commits or rolls back its transaction."""

from collections.abc import Callable

from psycopg import Connection

from .models import User

_USER_COLUMNS = "id, name, confirm_before_resolution"


def _to_user(row: tuple) -> User:
    user_id, name, confirm_before_resolution = row
    return User(id=str(user_id), name=name, confirm_before_resolution=confirm_before_resolution)


class PostgresUserRepository:
    def __init__(self, connection: Callable[[], Connection]):
        self._connection = connection

    def get(self, user_id: str) -> User | None:
        row = self._connection().execute(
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
        row = self._connection().execute(
            "UPDATE users SET name = COALESCE(%s, name),"
            " confirm_before_resolution = COALESCE(%s, confirm_before_resolution)"
            f" WHERE id = %s RETURNING {_USER_COLUMNS}",
            (name, confirm_before_resolution, user_id),
        ).fetchone()
        return _to_user(row) if row else None

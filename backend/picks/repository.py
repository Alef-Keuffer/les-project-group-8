"""Database access for picks, with plain parameterized SQL over Psycopg (ADR 0012).

`get_connection` returns the request's connection; Flask commits or rolls back its transaction."""

from collections.abc import Callable
from datetime import datetime

from psycopg import Connection

from pools.answers import Answer, ChoiceAnswer, TextAnswer
from shared.db import execute
from users.models import User

from .models import Pick

# Read from `p` (picks, or rows returned by a write) joined to `u` (users).
_PICK_COLUMNS = "p.id, p.bet_id, p.user_id, p.outcome_id, p.answer_text, p.created_at, u.name"


class PostgresPickRepository:
    def __init__(self, get_connection: Callable[[], Connection]):
        self._get_connection = get_connection

    def list_user_picks(self, bet_ids: tuple[str, ...], user_id: str) -> list[Pick]:
        return self._picks_for(bet_ids, " AND p.user_id = %s", (user_id,))

    def list_all_picks(self, bet_ids: tuple[str, ...]) -> list[Pick]:
        return self._picks_for(bet_ids)

    def _picks_for(self, bet_ids: tuple[str, ...], condition: str = "", params: tuple = ()) -> list[Pick]:
        rows = execute(
            self._get_connection(),
            f"SELECT {_PICK_COLUMNS} FROM picks p JOIN users u ON u.id = p.user_id"
            f" WHERE p.bet_id = ANY(%s::uuid[]){condition} ORDER BY p.created_at, p.id",
            (list(bet_ids), *params),
        ).fetchall()
        return [_to_pick(row) for row in rows]

    def pool_ids_with_picks(self, user_id: str) -> set[str]:
        """The ids of the Pools where the User has a Pick."""
        rows = execute(
            self._get_connection(),
            "SELECT DISTINCT b.pool_id FROM picks p JOIN bets b ON b.id = p.bet_id WHERE p.user_id = %s",
            (user_id,),
        ).fetchall()
        return {str(row["pool_id"]) for row in rows}

    def text_pick_ids_for_resolution(self, bet_id: str) -> tuple[set[str], int]:
        """The ids of the Bet's text Picks, and how many Picks it has in all."""
        rows = execute(
            self._get_connection(),
            "SELECT id, answer_text FROM picks WHERE bet_id = %s", (bet_id,)
        ).fetchall()
        return {str(row["id"]) for row in rows if row["answer_text"] is not None}, len(rows)

    def delete_user_picks(self, bet_ids: tuple[str, ...], user_id: str) -> int:
        """Deletes the User's Picks on these Bets; returns how many there were."""
        return execute(
            self._get_connection(),
            "DELETE FROM picks WHERE bet_id = ANY(%s::uuid[]) AND user_id = %s", (list(bet_ids), user_id)
        ).rowcount

    def create_or_replace(self, bet_id: str, user_id: str, answer: Answer, now: datetime) -> Pick | None:
        """Saves the User's Pick on the Bet, or returns None if its Pool's Picks locked by `now` (US46).

        The lock is checked in the INSERT itself, on the Pool row locked FOR SHARE, so a Pool locked
        or closed after the service read it never takes the Pick. An empty lock means the deadline.
        """
        outcome_id, answer_text = _answer_columns(answer)
        row = execute(
            self._get_connection(),
            "WITH p AS ("
            " INSERT INTO picks (bet_id, user_id, outcome_id, answer_text)"
            " SELECT b.id, %s, %s, %s FROM bets b JOIN pools pl ON pl.id = b.pool_id"
            " WHERE b.id = %s AND %s < COALESCE(pl.lock_at, pl.deadline) FOR SHARE OF pl"
            " ON CONFLICT (bet_id, user_id) DO UPDATE"
            " SET outcome_id = EXCLUDED.outcome_id, answer_text = EXCLUDED.answer_text"
            " RETURNING *)"
            f" SELECT {_PICK_COLUMNS} FROM p JOIN users u ON u.id = p.user_id",
            (user_id, outcome_id, answer_text, bet_id, now),
        ).fetchone()
        return _to_pick(row) if row else None


def _to_pick(row: dict) -> Pick:
    answer_text = row["answer_text"]
    return Pick(
        id=str(row["id"]),
        bet_id=str(row["bet_id"]),
        user_id=str(row["user_id"]),
        answer=TextAnswer(answer_text) if answer_text is not None else ChoiceAnswer(str(row["outcome_id"])),
        created_at=row["created_at"],
        user=User(id=str(row["user_id"]), name=row["name"]),
    )


def _answer_columns(answer: Answer) -> tuple[str | None, str | None]:
    """(outcome_id, answer_text): both are always written, so replacing a Pick clears the other one."""
    match answer:
        case ChoiceAnswer(outcome_id):
            return outcome_id, None
        case TextAnswer(text):
            return None, text
    raise TypeError(f"Unknown answer: {answer!r}")

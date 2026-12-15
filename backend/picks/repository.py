"""Database access for picks, with plain parameterized SQL over Psycopg (ADR 0012).

`connection` returns the request's connection; Flask commits or rolls back its transaction."""

from collections.abc import Callable

from psycopg import Connection

from pools.answers import Answer, ChoiceAnswer, TextAnswer
from users.models import User

from .models import Pick

# Read from `p` (picks, or rows returned by a write) joined to `u` (users).
_PICK_COLUMNS = "p.id, p.bet_id, p.user_id, p.outcome_id, p.answer_text, p.created_at, u.name"


class PostgresPickRepository:
    def __init__(self, connection: Callable[[], Connection]):
        self._connection = connection

    def list_user_picks(self, bet_ids: tuple[str, ...], user_id: str) -> list[Pick]:
        return self._picks_for(bet_ids, " AND p.user_id = %s", (user_id,))

    def list_all_picks(self, bet_ids: tuple[str, ...]) -> list[Pick]:
        return self._picks_for(bet_ids)

    def _picks_for(self, bet_ids: tuple[str, ...], condition: str = "", params: tuple = ()) -> list[Pick]:
        rows = self._connection().execute(
            f"SELECT {_PICK_COLUMNS} FROM picks p JOIN users u ON u.id = p.user_id"
            f" WHERE p.bet_id = ANY(%s::uuid[]){condition} ORDER BY p.created_at, p.id",
            (list(bet_ids), *params),
        ).fetchall()
        return [_to_pick(row) for row in rows]

    def pool_ids_with_picks(self, user_id: str) -> set[str]:
        """The ids of the Pools where the User has a Pick."""
        rows = self._connection().execute(
            "SELECT DISTINCT b.pool_id FROM picks p JOIN bets b ON b.id = p.bet_id WHERE p.user_id = %s",
            (user_id,),
        ).fetchall()
        return {str(pool_id) for (pool_id,) in rows}

    def text_pick_ids_for_resolution(self, bet_id: str) -> tuple[set[str], int]:
        """The ids of the Bet's text Picks, and how many Picks it has in all."""
        rows = self._connection().execute(
            "SELECT id, answer_text FROM picks WHERE bet_id = %s", (bet_id,)
        ).fetchall()
        return {str(pick_id) for pick_id, answer_text in rows if answer_text is not None}, len(rows)

    def delete_user_picks(self, bet_ids: tuple[str, ...], user_id: str) -> int:
        """Deletes the User's Picks on these Bets; returns how many there were."""
        return self._connection().execute(
            "DELETE FROM picks WHERE bet_id = ANY(%s::uuid[]) AND user_id = %s", (list(bet_ids), user_id)
        ).rowcount

    def create_or_replace(self, bet_id: str, user_id: str, answer: Answer) -> Pick:
        outcome_id, answer_text = _answer_columns(answer)
        row = self._connection().execute(
            "WITH p AS ("
            " INSERT INTO picks (bet_id, user_id, outcome_id, answer_text) VALUES (%s, %s, %s, %s)"
            " ON CONFLICT (bet_id, user_id) DO UPDATE"
            " SET outcome_id = EXCLUDED.outcome_id, answer_text = EXCLUDED.answer_text"
            " RETURNING *)"
            f" SELECT {_PICK_COLUMNS} FROM p JOIN users u ON u.id = p.user_id",
            (bet_id, user_id, outcome_id, answer_text),
        ).fetchone()
        return _to_pick(row)


def _to_pick(row: tuple) -> Pick:
    pick_id, bet_id, user_id, outcome_id, answer_text, created_at, name = row
    return Pick(
        id=str(pick_id),
        bet_id=str(bet_id),
        user_id=str(user_id),
        answer=TextAnswer(answer_text) if answer_text is not None else ChoiceAnswer(str(outcome_id)),
        created_at=created_at,
        user=User(id=str(user_id), name=name),
    )


def _answer_columns(answer: Answer) -> tuple[str | None, str | None]:
    """(outcome_id, answer_text): both are always written, so replacing a Pick clears the other one."""
    match answer:
        case ChoiceAnswer(outcome_id):
            return outcome_id, None
        case TextAnswer(text):
            return None, text
    raise TypeError(f"Unknown answer: {answer!r}")

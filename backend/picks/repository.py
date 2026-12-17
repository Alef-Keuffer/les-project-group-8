"""Database access for picks, with plain parameterized SQL over Psycopg (ADR 0012).

`get_connection` returns the request's connection; Flask commits or rolls back its transaction."""

from collections.abc import Callable
from datetime import datetime

from psycopg import Connection

from pools.answers import Answer, AnswerType, ChoiceAnswer, TextAnswer
from shared.clock import Clock
from shared.db import execute
from users.models import User

from .models import Pick

# Read from `p` (picks, or rows returned by a write) joined to `u` (users).
_PICK_COLUMNS = "p.id, p.bet_id, p.user_id, p.outcome_id, p.answer_text, p.created_at, u.name"

# A Bet whose Picks are still open at the one parameter: before its effective Pick lock, each of
# its own times clamped by its Pool's (ADR 0016). From `b` (bets) joined to `pl` (pools).
_BET_OPEN_AT = "%s < LEAST(b.lock_at, b.deadline, pl.lock_at, pl.deadline)"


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

    def withdraw_pick(self, pool_id: str, bet_id: str, user_id: str, clock: Clock) -> bool | None:
        """Delete the User's Pick. False if absent, None if a guard prevents withdrawal."""
        connection = self._get_connection()
        # Match Pool deletion and Bet editing's lock order. These locks keep the Pool's timing
        # and the Bet stable, and the membership lock makes leaving and removal wait.
        if execute(
            connection,
            "SELECT 1 FROM pools WHERE id = %s FOR SHARE",
            (pool_id,),
        ).fetchone() is None:
            return None
        if execute(
            connection,
            "SELECT 1 FROM bets WHERE pool_id = %s AND id = %s AND NOT resolved FOR SHARE",
            (pool_id, bet_id),
        ).fetchone() is None:
            return None
        if execute(
            connection,
            "SELECT 1 FROM memberships WHERE pool_id = %s AND user_id = %s AND status = 'member' FOR SHARE",
            (pool_id, user_id),
        ).fetchone() is None:
            return None
        # A concurrent replacement can hold this Pick's row while sharing the Pool and Bet locks.
        pick = execute(
            connection,
            "SELECT 1 FROM picks WHERE bet_id = %s AND user_id = %s FOR UPDATE",
            (bet_id, user_id),
        ).fetchone()
        # Read the clock after waiting for all locks. The Pick lock can take effect while
        # this request waits, even if the Bet was open when it arrived.
        if execute(
            connection,
            f"SELECT 1 FROM bets b JOIN pools pl ON pl.id = b.pool_id WHERE b.id = %s AND {_BET_OPEN_AT}",
            (bet_id, clock()),
        ).fetchone() is None:
            return None
        return pick is not None and bool(self.delete_user_picks((bet_id,), user_id))

    def create_or_replace(self, bet_id: str, user_id: str, answer: Answer, now: datetime) -> Pick | None:
        """Save the Pick only while its Bet accepts Picks and the answer still fits it."""
        connection = self._get_connection()
        answer_type, outcome_id, answer_text = _answer_columns(answer)
        # Match Pool deletion's lock order. The shared locks also wait for a change to the Pool's
        # or the Bet's times, the answer type, or a Resolution, and keep both rows stable until commit.
        if execute(
            connection,
            "SELECT 1 FROM pools WHERE id = (SELECT pool_id FROM bets WHERE id = %s) FOR SHARE",
            (bet_id,),
        ).fetchone() is None:
            return None
        if execute(
            connection,
            "SELECT 1 FROM bets b JOIN pools pl ON pl.id = b.pool_id"
            f" WHERE b.id = %s AND b.answer_type = %s AND NOT b.resolved AND {_BET_OPEN_AT} FOR SHARE OF b",
            (bet_id, answer_type, now),
        ).fetchone() is None:
            return None
        # A statement of its own sees Outcomes an edit replaced while the Bet lock was awaited.
        row = execute(
            connection,
            "WITH p AS ("
            " INSERT INTO picks (bet_id, user_id, outcome_id, answer_text)"
            " SELECT %s, %s, %s, %s"
            " WHERE %s::uuid IS NULL OR EXISTS (SELECT 1 FROM outcomes WHERE id = %s AND bet_id = %s)"
            " ON CONFLICT (bet_id, user_id) DO UPDATE"
            " SET outcome_id = EXCLUDED.outcome_id, answer_text = EXCLUDED.answer_text"
            " RETURNING *)"
            f" SELECT {_PICK_COLUMNS} FROM p JOIN users u ON u.id = p.user_id",
            (bet_id, user_id, outcome_id, answer_text, outcome_id, outcome_id, bet_id),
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


def _answer_columns(answer: Answer) -> tuple[str, str | None, str | None]:
    """(answer_type, outcome_id, answer_text): both columns are always written, so replacing a Pick
    clears the other one."""
    match answer:
        case ChoiceAnswer(outcome_id):
            return AnswerType.CHOICE.value, outcome_id, None
        case TextAnswer(text):
            return AnswerType.TEXT.value, None, text
    raise TypeError(f"Unknown answer: {answer!r}")

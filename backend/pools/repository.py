"""Database access for pools, with plain parameterized SQL over Psycopg (ADR 0012).

`connection` returns the request's connection; Flask commits or rolls back its transaction, so a
write spanning several rows (a Bet and its Outcomes) is saved whole or not at all."""

from collections.abc import Callable
from datetime import datetime

from psycopg import Connection
from psycopg.types.json import Jsonb

from .answers import AnswerType, answer_strategy_for
from .listing import PoolListItem
from .models import (
    Bet,
    BetPresentation,
    ChoiceResolution,
    Membership,
    MembershipStatus,
    NewBet,
    NewPool,
    Outcome,
    Pool,
    PoolChanges,
    Resolution,
    TextResolution,
    UserSummary,
    oldest_first,
)

# Read from `b` (bets, or rows returned by a write); the Outcomes come as two arrays in position order.
_BET_COLUMNS = (
    "b.id, b.pool_id, b.statement, b.winning_outcome_id, b.created_at, b.presentation, b.answer_type,"
    " b.resolved, b.text_judgements,"
    " ARRAY(SELECT o.id FROM outcomes o WHERE o.bet_id = b.id ORDER BY o.position, o.id),"
    " ARRAY(SELECT o.label FROM outcomes o WHERE o.bet_id = b.id ORDER BY o.position, o.id)"
)

# Read from `p` (pools) joined to `c` (its Creator's users row).
_POOL_COLUMNS = "p.id, p.name, p.description, p.deadline, p.created_at, p.listed, c.id, c.name"

# Read from `m` (memberships, or rows returned by a write) joined to `u` (users).
_MEMBERSHIP_COLUMNS = "m.status, m.created_at, u.id, u.name"


class PostgresPoolRepository:
    def __init__(self, connection: Callable[[], Connection]):
        self._connection = connection

    def _execute(self, query: str, params: tuple = ()):
        return self._connection().execute(query, params)

    def list_pools(self, member_id: str | None = None, viewer_id: str | None = None) -> list[PoolListItem]:
        """Newest first: the Pools `member_id` is a Member of, or with no `member_id` the listed Pools.

        Each Pool's Decider is left as its Creator, and its memberships hold only the viewer's row."""
        if member_id is None:
            chosen, params = "p.listed", ()
        else:
            chosen = "p.id IN (SELECT pool_id FROM memberships WHERE user_id = %s AND status = 'member')"
            params = (member_id,)
        rows = self._execute(
            f"SELECT {_POOL_COLUMNS}, count(b.id), count(b.id) FILTER (WHERE NOT b.resolved), v.status, v.created_at"
            " FROM pools p JOIN users c ON c.id = p.creator_id"
            " LEFT JOIN bets b ON b.pool_id = p.id"
            " LEFT JOIN memberships v ON v.pool_id = p.id AND v.user_id = %s"
            f" WHERE {chosen} GROUP BY p.id, c.id, v.pool_id, v.user_id ORDER BY p.created_at DESC, p.id",
            (viewer_id, *params),
        ).fetchall()
        return [_to_list_item(row, viewer_id) for row in rows]

    def get_pool(self, pool_id: str) -> Pool | None:
        pools = self._pools("p.id = %s", (pool_id,))
        return pools[0] if pools else None

    def get_pick_counts(self, pool_id: str, creator_id: str) -> dict[str, int]:
        """Return aggregate Pick counts for the Creator's Pool."""
        rows = self._execute(
            "SELECT b.id, count(k.id) FROM pools p JOIN bets b ON b.pool_id = p.id"
            " LEFT JOIN picks k ON k.bet_id = b.id WHERE p.id = %s AND p.creator_id = %s GROUP BY b.id",
            (pool_id, creator_id),
        ).fetchall()
        return {str(bet_id): count for bet_id, count in rows}

    def get_pool_for_bet(self, bet_id: str) -> Pool | None:
        """Return the owning Pool with only the requested Bet loaded."""
        pools = self._pools("p.id = (SELECT pool_id FROM bets WHERE id = %s)", (bet_id,), "b.id = %s", (bet_id,))
        return pools[0] if pools else None

    def get_pools(self, pool_ids: set[str]) -> list[Pool]:
        """The Pools with these ids, in one read and in no set order; unknown ids are left out."""
        if not pool_ids:
            return []
        return self._pools("p.id = ANY(%s::uuid[])", (list(pool_ids),))

    def _pools(self, condition: str, params: tuple, bet_condition: str = "TRUE", bet_params: tuple = ()) -> list[Pool]:
        """The Pools matching `condition`, each with its Members and the Bets matching `bet_condition`."""
        rows = self._execute(
            f"SELECT {_POOL_COLUMNS}, d.id, d.name FROM pools p"
            " JOIN users c ON c.id = p.creator_id JOIN users d ON d.id = p.decider_id"
            f" WHERE {condition}",
            params,
        ).fetchall()
        if not rows:
            return []
        pool_ids = [row[0] for row in rows]
        bets = self._execute(
            f"SELECT {_BET_COLUMNS} FROM bets b WHERE b.pool_id = ANY(%s::uuid[]) AND {bet_condition}"
            " ORDER BY b.created_at, b.id",
            (pool_ids, *bet_params),
        ).fetchall()
        memberships = self._execute(
            f"SELECT m.pool_id, {_MEMBERSHIP_COLUMNS} FROM memberships m JOIN users u ON u.id = m.user_id"
            " WHERE m.pool_id = ANY(%s::uuid[]) ORDER BY m.created_at, m.user_id",
            (pool_ids,),
        ).fetchall()
        return [
            _to_pool(
                row,
                tuple(_to_bet(bet) for bet in bets if bet[1] == row[0]),
                tuple(_to_membership(member[1:]) for member in memberships if member[0] == row[0]),
            )
            for row in rows
        ]

    def create_pool(self, new_pool: NewPool) -> Pool:
        (pool_id,) = self._execute(
            "INSERT INTO pools (name, description, deadline, creator_id, decider_id, listed)"
            " VALUES (%s, %s, %s, %s, %s, %s) RETURNING id",
            (
                new_pool.name,
                new_pool.description,
                new_pool.deadline,
                new_pool.creator.id,
                new_pool.decider.id,
                new_pool.listed,
            ),
        ).fetchone()
        return self.get_pool(pool_id)

    def update_pool(self, pool_id: str, changes: PoolChanges, now: datetime) -> Pool | None:
        """Save the fields `changes` sets and return the Pool, or None if it no longer accepts them.

        A new deadline is saved only while the stored one is still after `now`,
        so a Pool closed after it was read is never reopened (US45).
        """
        values = {
            column: value
            for column, value in (
                ("name", changes.name),
                ("description", changes.description),
                ("listed", changes.listed),
                ("deadline", changes.deadline),
            )
            if value is not None
        }
        guard, guard_params = (" AND deadline > %s", (now,)) if "deadline" in values else ("", ())
        updated = self._execute(
            f"UPDATE pools SET {', '.join(f'{column} = %s' for column in values)} WHERE id = %s{guard}",
            (*values.values(), pool_id, *guard_params),
        ).rowcount
        return self.get_pool(pool_id) if updated else None

    def add_join_request(self, pool_id: str, request: Membership) -> Membership | None:
        """Saves a pending request; None if the User already has a row for this Pool."""
        return self._membership_write(
            "INSERT INTO memberships (pool_id, user_id, status) VALUES (%s, %s, 'requested')"
            " ON CONFLICT (pool_id, user_id) DO NOTHING",
            (pool_id, request.user.id),
        )

    def approve_join_request(self, pool_id: str, user_id: str) -> Membership | None:
        """Turns a pending request into a membership; None if it was no longer pending."""
        return self._membership_write(
            "UPDATE memberships SET status = 'member' WHERE pool_id = %s AND user_id = %s AND status = 'requested'",
            (pool_id, user_id),
        )

    def approve_all_join_requests(self, pool_id: str) -> list[Membership]:
        """Turns every pending request into a membership, oldest first."""
        rows = self._execute(
            "WITH m AS (UPDATE memberships SET status = 'member' WHERE pool_id = %s AND status = 'requested'"
            f" RETURNING *) SELECT {_MEMBERSHIP_COLUMNS} FROM m JOIN users u ON u.id = m.user_id",
            (pool_id,),
        ).fetchall()
        return oldest_first(_to_membership(row) for row in rows)

    def _membership_write(self, write: str, params: tuple) -> Membership | None:
        row = self._execute(
            f"WITH m AS ({write} RETURNING *) SELECT {_MEMBERSHIP_COLUMNS} FROM m JOIN users u ON u.id = m.user_id",
            params,
        ).fetchone()
        return _to_membership(row) if row else None

    def delete_membership(self, pool_id: str, user_id: str, status: MembershipStatus) -> bool:
        """Deletes the row only while it still has `status`; False if there was none."""
        return bool(self._execute(
            "DELETE FROM memberships WHERE pool_id = %s AND user_id = %s AND status = %s",
            (pool_id, user_id, status.value),
        ).rowcount)

    def delete_unresolved_bet(self, pool_id: str, bet_id: str) -> bool:
        """Delete only an unresolved row. The database cascades to its Outcomes and Picks."""
        return bool(self._execute(
            "DELETE FROM bets WHERE pool_id = %s AND id = %s AND NOT resolved", (pool_id, bet_id)
        ).rowcount)

    def resolve_bet(self, pool_id: str, bet_id: str, winning_outcome_id: str) -> Bet | None:
        return self._write_resolution(pool_id, bet_id, "winning_outcome_id", winning_outcome_id)

    def resolve_text_bet(self, pool_id: str, bet_id: str, judgements: dict[str, bool]) -> Bet | None:
        return self._write_resolution(pool_id, bet_id, "text_judgements", Jsonb(judgements))

    def _write_resolution(self, pool_id: str, bet_id: str, column: str, value: object) -> Bet | None:
        row = self._execute(
            f"WITH b AS (UPDATE bets SET {column} = %s WHERE pool_id = %s AND id = %s AND NOT resolved RETURNING *)"
            f" SELECT {_BET_COLUMNS} FROM b",
            (value, pool_id, bet_id),
        ).fetchone()
        return _to_bet(row) if row else None

    def create_bet(self, pool_id: str, new_bet: NewBet) -> Bet:
        """Saves the Bet and its Outcomes in the request's transaction: both or, if one fails, neither."""
        (bet_id,) = self._execute(
            "INSERT INTO bets (pool_id, statement, presentation, answer_type) VALUES (%s, %s, %s, %s) RETURNING id",
            (pool_id, new_bet.statement, new_bet.presentation.value, new_bet.answer_type.value),
        ).fetchone()
        # Text Bets have no options, so this inserts nothing for them.
        self._execute(
            "INSERT INTO outcomes (bet_id, label, position)"
            " SELECT %s, label, ord - 1 FROM unnest(%s::text[]) WITH ORDINALITY AS o(label, ord)",
            (bet_id, list(new_bet.options)),
        )
        return _to_bet(self._execute(f"SELECT {_BET_COLUMNS} FROM bets b WHERE b.id = %s", (bet_id,)).fetchone())


def _to_pool(row: tuple, bets: tuple[Bet, ...], memberships: tuple[Membership, ...]) -> Pool:
    pool_id, name, description, deadline, created_at, listed, creator_id, creator_name, decider_id, decider_name = row
    return Pool(
        id=str(pool_id),
        name=name,
        description=description,
        deadline=deadline,
        creator=UserSummary(str(creator_id), creator_name),
        decider=UserSummary(str(decider_id), decider_name),
        created_at=created_at,
        bets=bets,
        listed=listed,
        memberships=memberships,
    )


def _to_list_item(row: tuple, viewer_id: str | None) -> PoolListItem:
    (
        pool_id, name, description, deadline, created_at, listed, creator_id, creator_name,
        bet_count, unresolved_bet_count, viewer_status, viewer_since,
    ) = row
    creator = UserSummary(str(creator_id), creator_name)
    # The list never shows names of Members, so the viewer's own row carries none.
    memberships = (
        (Membership(UserSummary(viewer_id, ""), MembershipStatus(viewer_status), viewer_since),)
        if viewer_status is not None
        else ()
    )
    pool = Pool(
        id=str(pool_id),
        name=name,
        description=description,
        deadline=deadline,
        creator=creator,
        # PoolSummary omits decider, so the list query skips joining it.
        decider=creator,
        created_at=created_at,
        listed=listed,
        memberships=memberships,
    )
    return PoolListItem(pool=pool, bet_count=bet_count, unresolved_bet_count=unresolved_bet_count)


def _to_membership(row: tuple) -> Membership:
    status, created_at, user_id, name = row
    return Membership(user=UserSummary(str(user_id), name), status=MembershipStatus(status), created_at=created_at)


def _to_bet(row: tuple) -> Bet:
    (
        bet_id, pool_id, statement, winning_outcome_id, created_at, presentation, answer_type,
        resolved, text_judgements, outcome_ids, outcome_labels,
    ) = row
    answer_type = AnswerType(answer_type)
    return Bet(
        id=str(bet_id),
        pool_id=str(pool_id),
        statement=statement,
        options=tuple(Outcome(id=str(outcome_id), label=label) for outcome_id, label in zip(outcome_ids, outcome_labels)),
        created_at=created_at,
        presentation=BetPresentation(presentation),
        answer_strategy=answer_strategy_for(answer_type),
        resolution=_to_resolution(resolved, answer_type, winning_outcome_id, text_judgements),
    )


def _to_resolution(resolved: bool, answer_type: AnswerType, winning_outcome_id, text_judgements) -> Resolution | None:
    if not resolved:
        return None
    if answer_type == AnswerType.TEXT:
        return TextResolution(judgements=text_judgements)
    return ChoiceResolution(winning_outcome_id=str(winning_outcome_id))

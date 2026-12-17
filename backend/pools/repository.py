"""Database access for pools, with plain parameterized SQL over Psycopg (ADR 0012).

`get_connection` returns the request's connection; Flask commits or rolls back its transaction, so a
write spanning several rows (a Bet and its Outcomes) is saved whole or not at all."""

from collections import defaultdict
from collections.abc import Callable
from datetime import datetime

from psycopg import Connection
from psycopg.errors import InvalidRegularExpression, QueryCanceled
from psycopg.types.json import Jsonb

from shared.db import execute

from .answers import AnswerType, answer_strategy_for
from .listing import PoolListItem, PoolSearch
from .models import (
    UNSET,
    Bet,
    BetChanges,
    BetPresentation,
    ChoiceResolution,
    Membership,
    MembershipStatus,
    NewBet,
    NewPool,
    Outcome,
    PickVisibility,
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
    " b.resolved, b.text_judgements, b.lock_at, b.deadline,"
    " ARRAY(SELECT o.id FROM outcomes o WHERE o.bet_id = b.id ORDER BY o.position, o.id) AS outcome_ids,"
    " ARRAY(SELECT o.label FROM outcomes o WHERE o.bet_id = b.id ORDER BY o.position, o.id) AS outcome_labels"
)

def _bet_deadline(pool_deadline: str = "p.deadline") -> str:
    """A Bet's effective deadline from `b` (bets), clamped by its Pool's (`pool_deadline`)."""
    return f"LEAST(b.deadline, {pool_deadline})"


# A Bet's effective deadline and Pick lock, from `b` (bets) joined to `p` (its Pool): each of its own
# times clamped by the Pool's, as `Pool.bet_schedule` (ADR 0016). LEAST skips the NULLs.


_BET_DEADLINE = _bet_deadline()
_BET_LOCK = "LEAST(b.lock_at, p.lock_at, b.deadline, p.deadline)"

# Read from `p` (pools) joined to `c` (its Creator's users row).
_POOL_COLUMNS = (
    "p.id, p.name, p.description, p.deadline, p.lock_at, p.pick_visibility, p.reveal_at,"
    " p.created_at, p.listed, c.id AS creator_id, c.name AS creator_name"
)

# Read from `m` (memberships, or rows returned by a write) joined to `u` (users).
_MEMBERSHIP_COLUMNS = "m.status, m.created_at, u.id AS user_id, u.name"

# The ids of the Pools one User (the single parameter) is a Member of.
_MEMBER_POOL_IDS = "SELECT pool_id FROM memberships WHERE user_id = %s AND status = 'member'"

# Bounds a user-supplied name search: Flask connects as an owner role with no timeout of its own (US40).
_SEARCH_STATEMENT_TIMEOUT = "8s"


class PostgresPoolRepository:
    def __init__(self, get_connection: Callable[[], Connection]):
        self._get_connection = get_connection

    def list_pools(
        self,
        mine_of: str | None = None,
        viewer_id: str | None = None,
        search: PoolSearch | None = None,
        creator_id: str | None = None,
        member_id: str | None = None,
    ) -> list[PoolListItem] | None:
        """Newest first: Explore's listed Pools, or with `mine_of` the Pools that User is a Member of.

        Each Pool's Decider is left as its Creator, and its memberships hold only the viewer's row.
        A `search` narrows by name in the database, under a statement timeout that guards slow patterns (US40).
        A `creator_id` narrows to the Pools that User created (US41).
        A `member_id` narrows to the Pools that User is a Member of; it never widens the scope, so an
        unlisted Pool still needs `mine_of` to be a Member of it (US42).
        Returns None when Postgres refuses the search pattern or the search outlives its timeout.
        """
        if mine_of is None:
            chosen, params = "p.listed", ()
        else:
            chosen, params = f"p.id IN ({_MEMBER_POOL_IDS})", (mine_of,)
        if member_id is not None:
            chosen += f" AND p.id IN ({_MEMBER_POOL_IDS})"
            params = (*params, member_id)
        search_condition, search_params = ("", ())
        if search is not None:
            # Both modes are POSIX regexes; literal mode escapes every metacharacter first (US40).
            pattern = search.text if search.regex else _literal_pattern(search.text)
            search_condition = " AND p.name ~* %s"
            search_params = (pattern,)
            # SET LOCAL lasts only until the request's transaction ends, so the pooled connection is left as it was.
            execute(self._get_connection(), f"SET LOCAL statement_timeout = '{_SEARCH_STATEMENT_TIMEOUT}'")
        creator_condition, creator_params = ("", ())
        if creator_id is not None:
            creator_condition = " AND p.creator_id = %s"
            creator_params = (creator_id,)
        try:
            rows = execute(
                self._get_connection(),
                f"SELECT {_POOL_COLUMNS}, count(b.id) AS bet_count,"
                " array_agg(b.deadline) FILTER (WHERE NOT b.resolved) AS unresolved_bet_deadlines,"
                " v.status AS viewer_status, v.created_at AS viewer_since"
                " FROM pools p JOIN users c ON c.id = p.creator_id"
                " LEFT JOIN bets b ON b.pool_id = p.id"
                " LEFT JOIN memberships v ON v.pool_id = p.id AND v.user_id = %s"
                f" WHERE {chosen}{search_condition}{creator_condition}"
                " GROUP BY p.id, c.id, v.pool_id, v.user_id ORDER BY p.created_at DESC, p.id",
                (viewer_id, *params, *search_params, *creator_params),
            ).fetchall()
        except InvalidRegularExpression:
            # Postgres alone judges a regex (POSIX ARE); the service answers its refusal with 400.
            if search is not None and search.regex:
                return None
            raise
        except QueryCanceled:
            # Only a search sets the timeout; the service answers it with 400, like a refused pattern (US40).
            if search is not None:
                return None
            raise
        return [_to_list_item(row, viewer_id) for row in rows]

    def get_pool(self, pool_id: str) -> Pool | None:
        pools = self._pools("p.id = %s", (pool_id,))
        return pools[0] if pools else None

    def get_pick_counts(self, pool_id: str, creator_id: str) -> dict[str, int]:
        """Return aggregate Pick counts for the Creator's Pool."""
        rows = execute(
            self._get_connection(),
            "SELECT b.id, count(pk.id) AS picks FROM pools p JOIN bets b ON b.pool_id = p.id"
            " LEFT JOIN picks pk ON pk.bet_id = b.id WHERE p.id = %s AND p.creator_id = %s GROUP BY b.id",
            (pool_id, creator_id),
        ).fetchall()
        return {str(row["id"]): row["picks"] for row in rows}

    def get_pool_for_bet(self, bet_id: str) -> Pool | None:
        """Return the owning Pool with only the requested Bet loaded."""
        pools = self._pools("p.id = (SELECT pool_id FROM bets WHERE id = %s)", (bet_id,), only_bet_id=bet_id)
        return pools[0] if pools else None

    def get_pools(self, pool_ids: set[str]) -> list[Pool]:
        """The Pools with these ids, in one read and in no set order; unknown ids are left out."""
        if not pool_ids:
            return []
        return self._pools("p.id = ANY(%s::uuid[])", (list(pool_ids),))

    def _pools(self, condition: str, params: tuple, only_bet_id: str | None = None) -> list[Pool]:
        """The Pools matching `condition`, each with its Members and its Bets (only `only_bet_id`, if given)."""
        rows = execute(
            self._get_connection(),
            f"SELECT {_POOL_COLUMNS}, d.id AS decider_id, d.name AS decider_name FROM pools p"
            " JOIN users c ON c.id = p.creator_id JOIN users d ON d.id = p.decider_id"
            f" WHERE {condition}",
            params,
        ).fetchall()
        if not rows:
            return []
        pool_ids = [row["id"] for row in rows]
        bets = defaultdict(list)
        for bet in execute(
            self._get_connection(),
            f"SELECT {_BET_COLUMNS} FROM bets b WHERE b.pool_id = ANY(%s::uuid[])"
            " AND (%s::uuid IS NULL OR b.id = %s::uuid) ORDER BY b.created_at, b.id",
            (pool_ids, only_bet_id, only_bet_id),
        ):
            bets[bet["pool_id"]].append(_to_bet(bet))
        memberships = defaultdict(list)
        for member in execute(
            self._get_connection(),
            f"SELECT m.pool_id, {_MEMBERSHIP_COLUMNS} FROM memberships m JOIN users u ON u.id = m.user_id"
            " WHERE m.pool_id = ANY(%s::uuid[]) ORDER BY m.created_at, m.user_id",
            (pool_ids,),
        ):
            memberships[member["pool_id"]].append(_to_membership(member))
        return [
            _to_pool(
                row,
                decider=UserSummary(str(row["decider_id"]), row["decider_name"]),
                bets=tuple(bets[row["id"]]),
                memberships=tuple(memberships[row["id"]]),
            )
            for row in rows
        ]

    def create_pool(self, new_pool: NewPool) -> Pool:
        pool_id = execute(
            self._get_connection(),
            "INSERT INTO pools"
            " (name, description, deadline, creator_id, decider_id, listed, lock_at, pick_visibility, reveal_at)"
            " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING id",
            (
                new_pool.name,
                new_pool.description,
                new_pool.deadline,
                new_pool.creator.id,
                new_pool.decider.id,
                new_pool.listed,
                new_pool.lock_at,
                new_pool.pick_visibility.value,
                new_pool.reveal_at,
            ),
        ).fetchone()["id"]
        return self.get_pool(pool_id)

    def update_pool(self, pool_id: str, changes: PoolChanges, now: datetime) -> Pool | None:
        """Save the fields `changes` sets and return the Pool, or None if it no longer accepts them.

        A new deadline or Pick lock is saved only while the stored row still allows it (`_timing_guards`),
        so a Pool closed or locked after it was read is never changed by a stale check (US45, US46).
        A visibility change is also refused if a concurrent reveal or the passing deadline would
        let it hide a Bet that is already revealed (US48).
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
        if changes.lock_at is not UNSET:
            values["lock_at"] = changes.lock_at
        if changes.pick_visibility is not None:
            values["pick_visibility"] = changes.pick_visibility.value
        if changes.reveal_at is not UNSET:
            values["reveal_at"] = changes.reveal_at
        if not values:
            # Nothing to save, as in the fake: the Pool as it is, or None if there is none.
            return self.get_pool(pool_id)
        assignments = ", ".join(f"{column} = %s" for column in values)
        schedule_changed = {"deadline", "lock_at", "pick_visibility", "reveal_at"} & values.keys()
        connection = self._get_connection()
        if not schedule_changed:
            updated = execute(
                connection,
                f"UPDATE pools SET {assignments} WHERE id = %s",
                (*values.values(), pool_id),
            ).rowcount
            return self.get_pool(pool_id) if updated else None
        # Sample the time only after any competing Pool write has finished.
        execute(connection, "SELECT 1 FROM pools WHERE id = %s FOR NO KEY UPDATE", (pool_id,))
        guards, guard_params = _timing_guards(changes)
        cte, cte_params, visibility_guard = _visibility_guard(changes, now)
        updated = execute(
            connection,
            f"{cte}UPDATE pools AS p SET {assignments} FROM t WHERE p.id = %s{guards}{visibility_guard}",
            (*cte_params, *values.values(), pool_id, *guard_params),
        ).rowcount
        return self.get_pool(pool_id) if updated else None

    def delete_pool(self, pool_id: str, creator_id: str) -> bool:
        """Delete the Creator's Pool only while none of its Bets is resolved (US52).

        The database cascades to its Bets, Outcomes, Picks and Memberships. Locking the Pool keeps new
        Bets out, and locking its Bets waits for a Resolution still being written, so the guard reads
        every Bet as it is when the Pool is deleted. A Resolution that comes after finds no Bet.
        """
        connection = self._get_connection()
        execute(connection, "SELECT 1 FROM pools WHERE id = %s FOR UPDATE", (pool_id,))
        execute(connection, "SELECT 1 FROM bets WHERE pool_id = %s FOR UPDATE", (pool_id,))
        return bool(execute(
            connection,
            "DELETE FROM pools p WHERE p.id = %s AND p.creator_id = %s"
            " AND NOT EXISTS (SELECT 1 FROM bets b WHERE b.pool_id = p.id AND b.resolved)",
            (pool_id, creator_id),
        ).rowcount)

    def add_join_request(self, pool_id: str, request: Membership) -> Membership | None:
        """Saves a pending request; None if the User already has a row for this Pool."""
        return _only(self._membership_write(
            "INSERT INTO memberships (pool_id, user_id, status) VALUES (%s, %s, 'requested')"
            " ON CONFLICT (pool_id, user_id) DO NOTHING",
            (pool_id, request.user.id),
        ))

    def approve_join_request(self, pool_id: str, user_id: str) -> Membership | None:
        """Turns a pending request into a membership; None if it was no longer pending."""
        return _only(self._membership_write(
            "UPDATE memberships SET status = 'member' WHERE pool_id = %s AND user_id = %s AND status = 'requested'",
            (pool_id, user_id),
        ))

    def approve_all_join_requests(self, pool_id: str) -> list[Membership]:
        """Turns every pending request into a membership, oldest first."""
        return oldest_first(self._membership_write(
            "UPDATE memberships SET status = 'member' WHERE pool_id = %s AND status = 'requested'", (pool_id,)
        ))

    def _membership_write(self, write: str, params: tuple) -> list[Membership]:
        """Runs `write` on memberships and returns every row it wrote, with its User's name."""
        rows = execute(
            self._get_connection(),
            f"WITH m AS ({write} RETURNING *) SELECT {_MEMBERSHIP_COLUMNS} FROM m JOIN users u ON u.id = m.user_id",
            params,
        ).fetchall()
        return [_to_membership(row) for row in rows]

    def delete_membership(self, pool_id: str, user_id: str, status: MembershipStatus) -> bool:
        """Deletes the row only while it still has `status`; False if there was none."""
        return bool(execute(
            self._get_connection(),
            "DELETE FROM memberships WHERE pool_id = %s AND user_id = %s AND status = %s",
            (pool_id, user_id, status.value),
        ).rowcount)

    def delete_unresolved_bet(self, pool_id: str, bet_id: str) -> bool:
        """Delete only an unresolved row. The database cascades to its Outcomes and Picks."""
        return bool(execute(
            self._get_connection(),
            "DELETE FROM bets WHERE pool_id = %s AND id = %s AND NOT resolved", (pool_id, bet_id)
        ).rowcount)

    def resolve_bet(self, pool_id: str, bet_id: str, winning_outcome_id: str, now: datetime) -> Bet | None:
        return self._write_resolution(pool_id, bet_id, "winning_outcome_id", winning_outcome_id, now)

    def resolve_text_bet(self, pool_id: str, bet_id: str, judgements: dict[str, bool], now: datetime) -> Bet | None:
        return self._write_resolution(pool_id, bet_id, "text_judgements", Jsonb(judgements), now)

    def _write_resolution(self, pool_id: str, bet_id: str, column: str, value: object, now: datetime) -> Bet | None:
        """Saved only while the Bet is unresolved and past its effective deadline, so a Bet edit that
        moved its deadline later while this waited is never resolved early (US47)."""
        row = execute(
            self._get_connection(),
            f"WITH b AS (UPDATE bets b SET {column} = %s FROM pools p"
            f" WHERE p.id = b.pool_id AND b.pool_id = %s AND b.id = %s AND NOT b.resolved"
            f" AND %s >= {_BET_DEADLINE} RETURNING b.*)"
            f" SELECT {_BET_COLUMNS} FROM b",
            (value, pool_id, bet_id, now),
        ).fetchone()
        return _to_bet(row) if row else None

    def create_bet(self, pool_id: str, new_bet: NewBet) -> Bet:
        """Saves the Bet and its Outcomes in the request's transaction: both or, if one fails, neither."""
        bet_id = execute(
            self._get_connection(),
            "INSERT INTO bets (pool_id, statement, presentation, answer_type, lock_at, deadline)"
            " VALUES (%s, %s, %s, %s, %s, %s) RETURNING id",
            (
                pool_id,
                new_bet.statement,
                new_bet.presentation.value,
                new_bet.answer_type.value,
                new_bet.lock_at,
                new_bet.deadline,
            ),
        ).fetchone()["id"]
        # Text Bets have no options, so this inserts nothing for them.
        execute(
            self._get_connection(),
            "INSERT INTO outcomes (bet_id, label, position)"
            " SELECT %s, label, ord - 1 FROM unnest(%s::text[]) WITH ORDINALITY AS o(label, ord)",
            (bet_id, list(new_bet.options)),
        )
        row = execute(
            self._get_connection(), f"SELECT {_BET_COLUMNS} FROM bets b WHERE b.id = %s", (bet_id,)
        ).fetchone()
        return _to_bet(row)

    def update_bet(self, pool_id: str, bet_id: str, changes: BetChanges, now: datetime) -> Bet | None:
        """Save the fields `changes` sets and return the Bet, or None if it no longer accepts them (US50).

        Saved only before the Bet's effective deadline and while it is unresolved. Outcomes and
        answer type can change only before its effective Pick lock and while it has no Picks; a
        change with `require_unlocked` only before that lock.
        Its own times are saved only while they stay no later than the Pool's stored deadline,
        and its lock no later than its deadline (US47).
        """
        connection = self._get_connection()
        # Pool deletion takes locks in the same order. Keep the Pool's times stable,
        # then wait for any active Pick or Resolution on the Bet.
        if execute(connection, "SELECT 1 FROM pools WHERE id = %s FOR SHARE", (pool_id,)).fetchone() is None:
            return None
        set_lock, set_deadline = changes.lock_at is not UNSET, changes.deadline is not UNSET
        new_lock = "CASE WHEN %(set_lock)s THEN %(lock_at)s::timestamptz ELSE b.lock_at END"
        new_deadline = "CASE WHEN %(set_deadline)s THEN %(deadline)s::timestamptz ELSE b.deadline END"
        if execute(
            connection,
            f"SELECT 1 FROM bets b JOIN pools p ON p.id = b.pool_id"
            f" WHERE b.id = %(bet_id)s AND b.pool_id = %(pool_id)s AND NOT b.resolved"
            f" AND %(now)s < {_BET_DEADLINE}"
            f" AND (NOT (%(structure)s OR %(unlocked)s) OR %(now)s < {_BET_LOCK})"
            f" AND (NOT %(set_deadline)s OR %(deadline)s::timestamptz IS NULL OR %(deadline)s <= p.deadline)"
            f" AND (NOT %(set_lock)s OR %(lock_at)s::timestamptz IS NULL OR %(lock_at)s <= p.deadline)"
            f" AND ({new_lock} IS NULL OR {new_deadline} IS NULL OR {new_lock} <= {new_deadline})"
            " FOR UPDATE OF b",
            {
                "bet_id": bet_id,
                "pool_id": pool_id,
                "now": now,
                "structure": changes.changes_structure,
                "unlocked": changes.require_unlocked,
                "set_lock": set_lock,
                "lock_at": changes.lock_at if set_lock else None,
                "set_deadline": set_deadline,
                "deadline": changes.deadline if set_deadline else None,
            },
        ).fetchone() is None:
            return None
        # A statement of its own, so it sees a Pick committed while the lock was awaited.
        if changes.changes_structure and execute(
            connection, "SELECT EXISTS (SELECT 1 FROM picks WHERE bet_id = %s) AS picked", (bet_id,)
        ).fetchone()["picked"]:
            return None
        if changes.options is not None:
            # No Pick points at them, so deleting them cascades to none. A text Bet gets no Outcomes.
            execute(connection, "DELETE FROM outcomes WHERE bet_id = %s", (bet_id,))
            execute(
                connection,
                "INSERT INTO outcomes (bet_id, label, position)"
                " SELECT %s, label, ord - 1 FROM unnest(%s::text[]) WITH ORDINALITY AS o(label, ord)",
                (bet_id, list(changes.options)),
            )
        row = execute(
            connection,
            "WITH b AS (UPDATE bets SET statement = coalesce(%s, statement),"
            " answer_type = coalesce(%s, answer_type), presentation = coalesce(%s, presentation),"
            " lock_at = CASE WHEN %s THEN %s ELSE lock_at END, deadline = CASE WHEN %s THEN %s ELSE deadline END"
            f" WHERE id = %s RETURNING *) SELECT {_BET_COLUMNS} FROM b",
            (
                changes.statement,
                changes.answer_type.value if changes.answer_type is not None else None,
                changes.presentation.value if changes.presentation is not None else None,
                set_lock,
                changes.lock_at if set_lock else None,
                set_deadline,
                changes.deadline if set_deadline else None,
                bet_id,
            ),
        ).fetchone()
        return _to_bet(row)


def _literal_pattern(text: str) -> str:
    """A POSIX regex matching `text` exactly, for case-insensitive "contains" without regex mode (US40)."""
    metacharacters = set("\\.^$|?*+()[]{}")
    return "".join(f"\\{char}" if char in metacharacters else char for char in text)


def _timing_guards(changes: PoolChanges) -> tuple[str, tuple]:
    """The conditions the stored row must still meet for `changes` to apply, checked in the UPDATE itself.

    A Pool closed after it was read is never reopened (US45), Lock picks now never moves a lock that
    already passed, and the saved row always keeps `lock_at <= deadline` (US46).
    """
    guards: list[tuple[str, tuple]] = []
    if changes.deadline is not None or changes.lock_at is not UNSET:
        guards.append(("p.deadline > t.at", ()))
    if changes.require_unlocked:
        guards.append(("(p.lock_at IS NULL OR p.lock_at > t.at)", ()))
    if changes.deadline is not None and changes.lock_at is UNSET:
        guards.append(("(lock_at IS NULL OR lock_at <= %s)", (changes.deadline,)))
    if isinstance(changes.lock_at, datetime) and changes.deadline is None:
        guards.append(("deadline >= %s", (changes.lock_at,)))
    conditions = "".join(f" AND {condition}" for condition, _ in guards)
    return conditions, tuple(param for _, params in guards for param in params)


def _visibility_guard(changes: PoolChanges, now: datetime) -> tuple[str, tuple, str]:
    """SQL that refuses a visibility change hiding a Bet already revealed at the UPDATE's time (US48).

    The model decides from the Pool it read; this rechecks the stored settings in the same
    statement, so a concurrent Reveal now or a deadline passing cannot be overwritten.
    """
    cte = (
        "WITH t AS MATERIALIZED (SELECT GREATEST(%s::timestamptz, clock_timestamp()) AS at,"
        " %s::timestamptz AS new_deadline,"
        " %s::text AS new_visibility, %s::boolean AS set_reveal, %s::timestamptz AS new_reveal) "
    )
    params = (
        now,
        changes.deadline,
        changes.pick_visibility.value if changes.pick_visibility is not None else None,
        changes.reveal_at is not UNSET,
        changes.reveal_at if isinstance(changes.reveal_at, datetime) else None,
    )
    new_visibility = "COALESCE(t.new_visibility, p.pick_visibility)"
    new_reveal = "CASE WHEN t.set_reveal THEN t.new_reveal ELSE p.reveal_at END"
    new_deadline = "COALESCE(t.new_deadline, p.deadline)"
    old_revealed = _revealed_at("t.at", "p.pick_visibility", "p.deadline", "p.reveal_at")
    new_revealed = _revealed_at("t.at", new_visibility, new_deadline, new_reveal)
    guard = (
        f" AND NOT EXISTS (SELECT 1 FROM bets b WHERE b.pool_id = p.id"
        f" AND {old_revealed} AND NOT {new_revealed})"
    )
    return cte, params, guard


def _revealed_at(at: str, visibility: str, pool_deadline: str, reveal_at: str) -> str:
    """`Pool.bet_revealed` for `b` at `at`: past the Bet's effective deadline, and the Pool's deadline
    or reveal time when the visibility names one (US47, US48)."""
    return (
        f"({visibility} = 'always' OR ({at} >= {_bet_deadline(pool_deadline)}"
        f" AND ({visibility} <> 'at_pool_deadline' OR {at} >= {pool_deadline})"
        f" AND ({visibility} <> 'at_reveal_time' OR {at} >= {reveal_at})))"
    )


def _only(memberships: list[Membership]) -> Membership | None:
    return memberships[0] if memberships else None


def _to_pool(
    row: dict,
    decider: UserSummary | None = None,
    bets: tuple[Bet, ...] = (),
    memberships: tuple[Membership, ...] = (),
) -> Pool:
    """Without `decider`, the Pool's Decider is left as its Creator."""
    creator = UserSummary(str(row["creator_id"]), row["creator_name"])
    return Pool(
        id=str(row["id"]),
        name=row["name"],
        description=row["description"],
        deadline=row["deadline"],
        creator=creator,
        decider=decider or creator,
        created_at=row["created_at"],
        bets=bets,
        listed=row["listed"],
        memberships=memberships,
        lock_at=row["lock_at"],
        pick_visibility=PickVisibility(row["pick_visibility"]),
        reveal_at=row["reveal_at"],
    )


def _to_list_item(row: dict, viewer_id: str | None) -> PoolListItem:
    # The list never shows names of Members, so the viewer's own row carries none.
    memberships = (
        (Membership(UserSummary(viewer_id, ""), MembershipStatus(row["viewer_status"]), row["viewer_since"]),)
        if row["viewer_status"] is not None
        else ()
    )
    # PoolSummary omits decider, so the list query skips joining it.
    pool = _to_pool(row, memberships=memberships)
    return PoolListItem(
        pool=pool, bet_count=row["bet_count"], unresolved_bet_deadlines=tuple(row["unresolved_bet_deadlines"] or ())
    )


def _to_membership(row: dict) -> Membership:
    return Membership(
        user=UserSummary(str(row["user_id"]), row["name"]),
        status=MembershipStatus(row["status"]),
        created_at=row["created_at"],
    )


def _to_bet(row: dict) -> Bet:
    answer_type = AnswerType(row["answer_type"])
    return Bet(
        id=str(row["id"]),
        pool_id=str(row["pool_id"]),
        statement=row["statement"],
        options=tuple(
            Outcome(id=str(outcome_id), label=label)
            for outcome_id, label in zip(row["outcome_ids"], row["outcome_labels"])
        ),
        created_at=row["created_at"],
        presentation=BetPresentation(row["presentation"]),
        answer_strategy=answer_strategy_for(answer_type),
        resolution=_to_resolution(row["resolved"], answer_type, row["winning_outcome_id"], row["text_judgements"]),
        lock_at=row["lock_at"],
        deadline=row["deadline"],
    )


def _to_resolution(resolved: bool, answer_type: AnswerType, winning_outcome_id, text_judgements) -> Resolution | None:
    if not resolved:
        return None
    if answer_type == AnswerType.TEXT:
        return TextResolution(judgements=text_judgements)
    return ChoiceResolution(winning_outcome_id=str(winning_outcome_id))

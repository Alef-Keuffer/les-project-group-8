"""Database access for pools, using Supabase REST and Postgres. Rows are mapped to dataclasses by hand."""

from datetime import datetime

from shared.db import connect_to_postgres

from .answers import AnswerType, answer_strategy_for
from .listing import PoolListItem
from .models import (
    Bet,
    BetChanges,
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

_BET_COLUMNS = (
    "id, pool_id, statement, winning_outcome_id, created_at, presentation, answer_type, resolved, text_judgements,"
    " outcomes!outcomes_bet_id_fkey(id, label, position)"
)

_MEMBERSHIP_COLUMNS = "status, created_at, user:users!memberships_user_id_fkey(id, name)"

_POOL_LIST_BASE_COLUMNS = (
    "id, name, description, deadline, created_at, listed,"
    " creator:users!creator_id(id, name),"
    " bets(resolved)"
)

_POOL_LIST_VIEWER_COLUMNS = f"{_POOL_LIST_BASE_COLUMNS}, memberships(status, created_at, user_id)"

_POOL_FIELDS = (
    "id, name, description, deadline, created_at, listed,"
    " creator:users!creator_id(id, name),"
    " decider:users!decider_id(id, name)"
)

_POOL_COLUMNS = f"{_POOL_FIELDS}, bets({_BET_COLUMNS}), memberships({_MEMBERSHIP_COLUMNS})"


class SupabasePoolRepository:
    def __init__(self, client):
        self._db = client

    def list_pools(self, member_id: str | None = None, viewer_id: str | None = None) -> list[PoolListItem]:
        """Newest first: the Pools `member_id` is a Member of, or with no `member_id` the listed Pools."""
        pool_ids: list[str] | None = None
        if member_id is not None:
            pool_ids = [
                row["pool_id"]
                for row in self._db.table("memberships")
                .select("pool_id")
                .eq("user_id", member_id)
                .eq("status", MembershipStatus.MEMBER.value)
                .execute()
                .data
            ]
            if not pool_ids:
                return []

        columns = _POOL_LIST_BASE_COLUMNS if viewer_id is None else _POOL_LIST_VIEWER_COLUMNS
        query = self._db.table("pools").select(columns)
        if pool_ids is None:
            query = query.eq("listed", True)
        else:
            query = query.in_("id", pool_ids)
        if viewer_id is not None:
            query = query.eq("memberships.user_id", viewer_id)
        rows = query.order("created_at", desc=True).execute().data
        return [_to_list_item(row) for row in rows]

    def get_pool(self, pool_id: str) -> Pool | None:
        rows = self._db.table("pools").select(_POOL_COLUMNS).eq("id", pool_id).execute().data
        return _to_pool(rows[0]) if rows else None

    def get_pick_counts(self, pool_id: str, creator_id: str) -> dict[str, int]:
        """Return aggregate Pick counts for the Creator's Pool."""
        rows = (
            self._db.table("pools")
            .select("bets(id, picks!picks_bet_id_fkey(count))")
            .eq("id", pool_id)
            .eq("creator_id", creator_id)
            .execute()
            .data
        )
        return {str(bet["id"]): bet["picks"][0]["count"] for bet in rows[0]["bets"]} if rows else {}

    def get_pool_for_bet(self, bet_id: str) -> Pool | None:
        """Return the owning Pool with only the requested Bet loaded."""
        rows = (
            self._db.table("pools")
            .select(f"{_POOL_FIELDS}, bets!inner({_BET_COLUMNS}), memberships({_MEMBERSHIP_COLUMNS})")
            .eq("bets.id", bet_id)
            .execute()
            .data
        )
        return _to_pool(rows[0]) if rows else None

    def get_pools(self, pool_ids: set[str]) -> list[Pool]:
        """The Pools with these ids, in one read and in no set order; unknown ids are left out."""
        if not pool_ids:
            return []
        rows = self._db.table("pools").select(_POOL_COLUMNS).in_("id", sorted(pool_ids)).execute().data
        return [_to_pool(row) for row in rows]

    def create_pool(self, new_pool: NewPool) -> Pool:
        pool_id = self._db.table("pools").insert({
            "name": new_pool.name,
            "description": new_pool.description,
            "deadline": new_pool.deadline.isoformat(),
            "creator_id": new_pool.creator.id,
            "decider_id": new_pool.decider.id,
            "listed": new_pool.listed,
        }).execute().data[0]["id"]

        row = (
            self._db.table("pools")
            .select(_POOL_COLUMNS)
            .eq("id", pool_id)
            .single()
            .execute()
            .data
        )
        return _to_pool(row)

    def update_pool(self, pool_id: str, changes: PoolChanges, now: datetime) -> Pool | None:
        """Save the fields `changes` sets and return the Pool, or None if it no longer accepts them.

        A new deadline is saved only while the stored one is still after `now`,
        so a Pool closed after it was read is never reopened (US45).
        """
        values: dict[str, object] = {}
        if changes.name is not None:
            values["name"] = changes.name
        if changes.description is not None:
            values["description"] = changes.description
        if changes.listed is not None:
            values["listed"] = changes.listed
        if changes.deadline is not None:
            values["deadline"] = changes.deadline.isoformat()
        query = self._db.table("pools").update(values).eq("id", pool_id)
        if "deadline" in values:
            query = query.gt("deadline", now.isoformat())
        rows = query.select(_POOL_COLUMNS).execute().data
        return _to_pool(rows[0]) if rows else None

    def add_join_request(self, pool_id: str, request: Membership) -> Membership | None:
        """Saves a pending request; None if the User already has a row for this Pool."""
        rows = (
            self._db.table("memberships")
            .upsert(
                {"pool_id": pool_id, "user_id": request.user.id, "status": MembershipStatus.REQUESTED.value},
                on_conflict="pool_id,user_id",
                ignore_duplicates=True,
            )
            .select(_MEMBERSHIP_COLUMNS)
            .execute()
            .data
        )
        return _to_membership(rows[0]) if rows else None

    def approve_join_request(self, pool_id: str, user_id: str) -> Membership | None:
        """Turns a pending request into a membership; None if it was no longer pending."""
        rows = (
            self._db.table("memberships")
            .update({"status": MembershipStatus.MEMBER.value})
            .eq("pool_id", pool_id)
            .eq("user_id", user_id)
            .eq("status", MembershipStatus.REQUESTED.value)
            .select(_MEMBERSHIP_COLUMNS)
            .execute()
            .data
        )
        return _to_membership(rows[0]) if rows else None

    def approve_all_join_requests(self, pool_id: str) -> list[Membership]:
        """Turns every pending request into a membership, oldest first."""
        rows = (
            self._db.table("memberships")
            .update({"status": MembershipStatus.MEMBER.value})
            .eq("pool_id", pool_id)
            .eq("status", MembershipStatus.REQUESTED.value)
            .select(_MEMBERSHIP_COLUMNS)
            .execute()
            .data
        )
        return oldest_first(_to_membership(row) for row in rows)

    def delete_membership(self, pool_id: str, user_id: str, status: MembershipStatus) -> bool:
        """Deletes the row only while it still has `status`; False if there was none."""
        rows = (
            self._db.table("memberships")
            .delete()
            .eq("pool_id", pool_id)
            .eq("user_id", user_id)
            .eq("status", status.value)
            .execute()
            .data
        )
        return bool(rows)

    def delete_unresolved_bet(self, pool_id: str, bet_id: str) -> bool:
        """Delete only an unresolved row. The database cascades to its Outcomes and Picks."""
        rows = (
            self._db.table("bets")
            .delete()
            .eq("pool_id", pool_id)
            .eq("id", bet_id)
            .eq("resolved", False)
            .execute()
            .data
        )
        return bool(rows)

    def resolve_bet(self, pool_id: str, bet_id: str, winning_outcome_id: str) -> Bet | None:
        return self._write_resolution(pool_id, bet_id, {"winning_outcome_id": winning_outcome_id})

    def resolve_text_bet(self, pool_id: str, bet_id: str, judgements: dict[str, bool]) -> Bet | None:
        return self._write_resolution(pool_id, bet_id, {"text_judgements": judgements})

    def _write_resolution(self, pool_id: str, bet_id: str, values: dict[str, object]) -> Bet | None:
        rows = (
            self._db.table("bets")
            .update(values)
            .eq("pool_id", pool_id)
            .eq("id", bet_id)
            .eq("resolved", False)
            .select(_BET_COLUMNS)
            .execute()
            .data
        )
        return _to_bet(rows[0]) if rows else None

    def create_bet(self, pool_id: str, new_bet: NewBet) -> Bet:
        bet_id = self._db.table("bets").insert({
            "pool_id": pool_id,
            "statement": new_bet.statement,
            "presentation": new_bet.presentation.value,
            "answer_type": new_bet.answer_type.value,
        }).execute().data[0]["id"]

        # Keep the existing cleanup approach until #31 introduces transactions.
        # Text Bets have no options, so there is nothing to insert.
        if new_bet.options:
            try:
                self._db.table("outcomes").insert(
                    [
                        {"bet_id": bet_id, "label": label, "position": position}
                        for position, label in enumerate(new_bet.options)
                    ]
                ).execute()
            except Exception:
                self._db.table("bets").delete().eq("id", bet_id).execute()
                raise

        row = (
            self._db.table("bets")
            .select(_BET_COLUMNS)
            .eq("id", bet_id)
            .single()
            .execute()
            .data
        )
        return _to_bet(row)

    def update_bet(self, pool_id: str, bet_id: str, changes: BetChanges, now: datetime) -> Bet | None:
        """Save the Bet and its Outcomes together, or report a stale edit."""
        with connect_to_postgres() as db:
            # Keep the deadline stable while waiting for any in-flight Picks.
            pool = db.execute(
                "SELECT deadline FROM public.pools WHERE id = %s FOR SHARE", (pool_id,)
            ).fetchone()
            if pool is None:
                return None

            # FOR UPDATE conflicts with the foreign key lock taken by a new Pick.
            # Read Picks in a separate statement so we see any that just committed.
            bet = db.execute(
                "SELECT id FROM public.bets WHERE id = %s AND pool_id = %s AND NOT resolved FOR UPDATE",
                (bet_id, pool_id),
            ).fetchone()
            if bet is None:
                return None
            can_edit, = db.execute(
                """SELECT %s > greatest(%s, clock_timestamp())
                      AND (NOT %s OR NOT EXISTS (SELECT 1 FROM public.picks WHERE bet_id = %s))""",
                (pool[0], now, changes.changes_structure, bet_id),
            ).fetchone()
            if not can_edit:
                return None

            if changes.options is not None:
                db.execute("DELETE FROM public.outcomes WHERE bet_id = %s", (bet_id,))
                db.execute(
                    """INSERT INTO public.outcomes (bet_id, label, position)
                       SELECT %s, label, ordinal - 1
                       FROM unnest(%s::text[]) WITH ORDINALITY AS options(label, ordinal)""",
                    (bet_id, list(changes.options)),
                )

            row = db.execute(
                """UPDATE public.bets AS b SET
                       statement = coalesce(%s, statement),
                       answer_type = coalesce(%s, answer_type),
                       presentation = coalesce(%s, presentation)
                   WHERE id = %s
                   RETURNING to_jsonb(b), (SELECT jsonb_agg(o) FROM public.outcomes o WHERE o.bet_id = b.id)""",
                (
                    changes.statement,
                    changes.answer_type.value if changes.answer_type is not None else None,
                    changes.presentation.value if changes.presentation is not None else None,
                    bet_id,
                ),
            ).fetchone()
            return _to_bet({**row[0], "outcomes": row[1]})


def _to_pool(row: dict) -> Pool:
    bets = sorted(
        (_to_bet(bet) for bet in row.get("bets") or []),
        key=lambda bet: (bet.created_at, bet.id),
    )
    return Pool(
        id=str(row["id"]),
        name=row["name"],
        description=row["description"],
        deadline=datetime.fromisoformat(row["deadline"]),
        creator=_to_user(row["creator"]),
        decider=_to_user(row["decider"]),
        created_at=datetime.fromisoformat(row["created_at"]),
        bets=tuple(bets),
        listed=row["listed"],
        memberships=tuple(_to_membership(item) for item in row.get("memberships") or []),
    )


def _to_list_item(row: dict) -> PoolListItem:
    bets = row.get("bets") or []
    bet_count = len(bets)
    unresolved_bet_count = sum(1 for bet in bets if not bet["resolved"])
    creator = _to_user(row["creator"])
    pool = Pool(
        id=str(row["id"]),
        name=row["name"],
        description=row["description"],
        deadline=datetime.fromisoformat(row["deadline"]),
        creator=creator,
        # PoolSummary omits decider, so the list query skips joining it.
        decider=creator,
        created_at=datetime.fromisoformat(row["created_at"]),
        listed=row["listed"],
        memberships=tuple(_to_membership(item) for item in row.get("memberships") or []),
    )
    return PoolListItem(pool=pool, bet_count=bet_count, unresolved_bet_count=unresolved_bet_count)


def _to_membership(row: dict) -> Membership:
    raw_user = row.get("user")
    user = _to_user(raw_user) if raw_user is not None else UserSummary(id=str(row["user_id"]), name="")
    return Membership(
        user=user,
        status=MembershipStatus(row["status"]),
        created_at=datetime.fromisoformat(row["created_at"]),
    )


def _to_user(row: dict) -> UserSummary:
    return UserSummary(id=str(row["id"]), name=row["name"])


def _to_bet(row: dict) -> Bet:
    options = sorted(row.get("outcomes") or [], key=lambda outcome: outcome["position"])
    answer_type = AnswerType(row["answer_type"])
    return Bet(
        id=str(row["id"]),
        pool_id=str(row["pool_id"]),
        statement=row["statement"],
        options=tuple(Outcome(id=str(option["id"]), label=option["label"]) for option in options),
        created_at=datetime.fromisoformat(row["created_at"]),
        presentation=BetPresentation(row["presentation"]),
        answer_strategy=answer_strategy_for(answer_type),
        resolution=_to_resolution(row, answer_type),
    )


def _to_resolution(row: dict, answer_type: AnswerType) -> Resolution | None:
    if not row["resolved"]:
        return None
    if answer_type == AnswerType.TEXT:
        return TextResolution(judgements=row["text_judgements"])
    return ChoiceResolution(winning_outcome_id=str(row["winning_outcome_id"]))

"""Database access for pools, using supabase-py. Rows are mapped to dataclasses by hand."""

from datetime import datetime

from postgrest.exceptions import APIError

from shared.errors import ValidationError

from .answers import AnswerType, answer_strategy_for
from .listing import PoolListItem, PoolSearch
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

_BET_COLUMNS = (
    "id, pool_id, statement, winning_outcome_id, created_at, presentation, answer_type, resolved, text_judgements,"
    " outcomes!outcomes_bet_id_fkey(id, label, position)"
)

_MEMBERSHIP_COLUMNS = "status, created_at, user:users!memberships_user_id_fkey(id, name)"

_POOL_LIST_BASE_COLUMNS = (
    "id, name, description, deadline, created_at, listed,"
    " creator:users!creator_id(id, name),"
    " bets(count)"
)

_POOL_LIST_VIEWER_COLUMNS = f"{_POOL_LIST_BASE_COLUMNS}, memberships(status, created_at, user_id)"

_POOL_COLUMNS = (
    "id, name, description, deadline, created_at, listed,"
    " creator:users!creator_id(id, name),"
    " decider:users!decider_id(id, name),"
    f" bets({_BET_COLUMNS}),"
    f" memberships({_MEMBERSHIP_COLUMNS})"
)


class SupabasePoolRepository:
    def __init__(self, client):
        self._db = client

    def list_pools(
        self,
        mine_of: str | None = None,
        viewer_id: str | None = None,
        search: PoolSearch | None = None,
        creator_id: str | None = None,
        member_id: str | None = None,
    ) -> list[PoolListItem]:
        """Newest first: Explore's listed Pools, or with `mine_of` the Pools that User is a Member of.

        A `search` narrows by name in the database, so its statement timeout guards slow patterns (US40).
        A `creator_id` narrows to the Pools that User created (US41).
        A `member_id` narrows to the Pools that User is a Member of, keeping only Pools the viewer may read (US42).
        """
        pool_ids: set[str] | None = None
        if mine_of is not None:
            pool_ids = set(self._member_pool_ids(mine_of))
            if not pool_ids:
                return []
        if member_id is not None:
            member_pool_ids = pool_ids if member_id == mine_of else set(self._member_pool_ids(member_id))
            pool_ids = member_pool_ids if pool_ids is None else pool_ids & member_pool_ids
            if not pool_ids:
                return []

        columns = _POOL_LIST_BASE_COLUMNS if viewer_id is None else _POOL_LIST_VIEWER_COLUMNS
        query = self._db.table("pools").select(columns)
        if mine_of is None:
            query = query.eq("listed", True)
        if pool_ids is not None:
            query = query.in_("id", sorted(pool_ids))
        if viewer_id is not None:
            query = query.eq("memberships.user_id", viewer_id)
        if search is not None:
            # Both modes are POSIX regexes; literal mode escapes every metacharacter first (US40).
            pattern = search.text if search.regex else _literal_pattern(search.text)
            query = query.filter("name", "imatch", pattern)
        if creator_id is not None:
            query = query.eq("creator_id", creator_id)
        try:
            rows = query.order("created_at", desc=True).execute().data
        except APIError as err:
            # Postgres rejects a regex Python's re accepts, e.g. one with an inline flag.
            if search is not None and search.regex and err.code == "2201B":
                raise ValidationError("Invalid search pattern") from err
            raise
        return [_to_list_item(row) for row in rows]

    def _member_pool_ids(self, user_id: str) -> list[str]:
        """The ids of the Pools `user_id` is a Member of."""
        return [
            row["pool_id"]
            for row in self._db.table("memberships")
            .select("pool_id")
            .eq("user_id", user_id)
            .eq("status", MembershipStatus.MEMBER.value)
            .execute()
            .data
        ]

    def get_pool(self, pool_id: str) -> Pool | None:
        rows = self._db.table("pools").select(_POOL_COLUMNS).eq("id", pool_id).execute().data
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


def _literal_pattern(text: str) -> str:
    """A POSIX regex matching `text` exactly, for case-insensitive "contains" without regex mode (US40)."""
    metacharacters = set("\\.^$|?*+()[]{}")
    return "".join(f"\\{char}" if char in metacharacters else char for char in text)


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
    # `bets(count)` comes back as [{"count": n}].
    counts = row.get("bets") or [{"count": 0}]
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
    return PoolListItem(pool=pool, bet_count=counts[0]["count"])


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

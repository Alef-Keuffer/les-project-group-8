"""In-memory test doubles for the repositories. Used only by tests, never by the app.

Pools and Bets can be changed in place, so the pool repository never hands out the
objects it stores: like the real one, which builds new objects from the rows, it
returns copies, and only its own methods change what it stores.
"""

import re
import uuid
from copy import copy
from dataclasses import replace
from datetime import datetime, timezone

from picks.models import Pick
from pools.answers import Answer, AnswerType, ChoiceAnswer, TextAnswer, answer_strategy_for
from pools.listing import PoolListItem, PoolSearch
from pools.models import (
    UNSET,
    Bet,
    BetChanges,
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
from pools.schedule import Phase
from shared.clock import Clock
from users.models import User


class FakeClock:
    """The app's clock in tests: the real time until a test sets `now`."""

    def __init__(self):
        self.now: datetime | None = None

    def __call__(self) -> datetime:
        return self.now if self.now is not None else datetime.now(timezone.utc)


class FakeUserRepository:
    def __init__(self):
        self.users: dict[str, User] = {}

    def add(self, user: User) -> None:
        """Seeds a User, standing in for the sign-up trigger (the real repository has no `add`)."""
        self.users[user.id] = user

    def get(self, user_id: str) -> User | None:
        return self.users.get(user_id)

    def update(
        self,
        user_id: str,
        *,
        name: str | None = None,
        confirm_before_resolution: bool | None = None,
    ) -> User | None:
        user = self.users.get(user_id)
        if user is None:
            return None
        changes: dict[str, object] = {}
        if name is not None:
            changes["name"] = name
        if confirm_before_resolution is not None:
            changes["confirm_before_resolution"] = confirm_before_resolution
        updated = replace(user, **changes)
        self.users[user_id] = updated
        return updated

    def search_by_name(self, text: str, limit: int = 10) -> list[User]:
        matches = [user for user in self.users.values() if text.lower() in user.name.lower()]
        matches.sort(key=lambda user: (user.name.lower(), user.name, user.id))
        return matches[:limit]


def _name_matcher(search: PoolSearch | None):
    """The real read matches names in Postgres; Python's re stands in for its POSIX dialect,
    compiled up front so a pattern it refuses is refused whatever the Pools."""
    if search is None:
        return lambda name: True
    if search.regex:
        pattern = re.compile(search.text, re.IGNORECASE)
        return lambda name: pattern.search(name) is not None
    return lambda name: search.text.casefold() in name.casefold()


class FakePoolRepository:
    def __init__(self, users: FakeUserRepository):
        self._users = users
        self.pools: list[Pool] = []
        self.picks: dict[tuple[str, str], Pick] = {}

    def list_pools(
        self,
        mine_of: str | None = None,
        viewer_id: str | None = None,
        search: PoolSearch | None = None,
        creator_id: str | None = None,
        member_id: str | None = None,
    ) -> list[PoolListItem] | None:
        try:
            matches = _name_matcher(search)
        except re.error:
            return None  # like Postgres, which refuses the pattern even when no Pool is a candidate
        chosen = [
            pool for pool in reversed(self.pools)
            if (pool.listed if mine_of is None else pool.membership_of(mine_of) == MembershipStatus.MEMBER)
            and (member_id is None or pool.membership_of(member_id) == MembershipStatus.MEMBER)
            and matches(pool.name)
            and (creator_id is None or pool.creator.id == creator_id)
        ]
        return [
            PoolListItem(
                self._list_pool(pool, viewer_id),
                len(pool.bets),
                tuple(bet.deadline for bet in pool.bets if bet.resolution is None),
            )
            for pool in chosen
        ]

    def _list_pool(self, pool: Pool, viewer_id: str | None) -> Pool:
        listed = self._with_current_names(pool)
        listed.decider = listed.creator
        listed.memberships = (
            tuple(item for item in listed.memberships if item.user.id == viewer_id)
            if viewer_id is not None
            else ()
        )
        return listed

    def get_pool(self, pool_id: str) -> Pool | None:
        pool = next((pool for pool in self.pools if pool.id == pool_id), None)
        return self._with_current_names(pool) if pool is not None else None

    def get_pick_counts(self, pool_id: str, creator_id: str) -> dict[str, int]:
        pool = self.get_pool(pool_id)
        if pool is None or pool.creator.id != creator_id:
            return {}
        return {bet.id: sum(pick.bet_id == bet.id for pick in self.picks.values()) for bet in pool.bets}

    def get_pool_for_bet(self, bet_id: str) -> Pool | None:
        for pool in self.pools:
            bet = pool.find_bet(bet_id)
            if bet is not None:
                return self._with_current_names(replace(pool, bets=(bet,)))
        return None

    def get_pools(self, pool_ids: set[str]) -> list[Pool]:
        return [self._with_current_names(pool) for pool in self.pools if pool.id in pool_ids]

    def _with_current_names(self, pool: Pool) -> Pool:
        """A copy of `pool` and its Bets, as the real read builds new objects.

        Mirrors the real read too in joining `users`, so it sees a renamed User.
        """
        read = copy(pool)
        read.creator = self._current_user(pool.creator)
        read.decider = self._current_user(pool.decider)
        read.memberships = tuple(
            replace(item, user=self._current_user(item.user)) for item in pool.memberships
        )
        read.bets = tuple(copy(bet) for bet in pool.bets)
        return read

    def _current_user(self, summary: UserSummary) -> UserSummary:
        user = self._users.get(summary.id)
        return UserSummary.of(user) if user is not None else summary

    def create_pool(
        self,
        new_pool: NewPool,
    ) -> Pool:
        pool = Pool(
            id=str(uuid.uuid4()),
            name=new_pool.name,
            description=new_pool.description,
            deadline=new_pool.deadline,
            lock_at=new_pool.lock_at,
            pick_visibility=new_pool.pick_visibility,
            reveal_at=new_pool.reveal_at,
            creator=new_pool.creator,
            decider=new_pool.decider,
            created_at=datetime.now(timezone.utc),
            listed=new_pool.listed,
            # The database trigger makes the Creator a Member (ADR 0011).
            memberships=(Membership(new_pool.creator, MembershipStatus.MEMBER, datetime.now(timezone.utc)),),
        )
        self.pools.append(pool)
        return copy(pool)

    def update_pool(self, pool_id: str, changes: PoolChanges, now: datetime) -> Pool | None:
        pool = next((pool for pool in self.pools if pool.id == pool_id), None)
        # Like the real update, deadline and lock changes are saved only while the stored deadline is after `now`.
        changes_timing = changes.deadline is not None or changes.lock_at is not UNSET
        if pool is None or (changes_timing and pool.deadline <= now):
            return None
        if changes.require_unlocked and pool.lock_at is not None and pool.lock_at <= now:
            return None
        if changes.deadline is not None and changes.lock_at is UNSET and pool.lock_at is not None and pool.lock_at > changes.deadline:
            return None
        if isinstance(changes.lock_at, datetime) and changes.deadline is None and pool.deadline < changes.lock_at:
            return None
        if changes_timing or changes.pick_visibility is not None or changes.reveal_at is not UNSET:
            proposed = replace(
                pool,
                deadline=changes.deadline if changes.deadline is not None else pool.deadline,
                pick_visibility=changes.pick_visibility or pool.pick_visibility,
                reveal_at=pool.reveal_at if changes.reveal_at is UNSET else changes.reveal_at,
            )
            if any(pool.bet_revealed(bet, now) and not proposed.bet_revealed(bet, now) for bet in pool.bets):
                return None
        if changes.name is not None:
            pool.name = changes.name
        if changes.description is not None:
            pool.description = changes.description
        if changes.listed is not None:
            pool.listed = changes.listed
        if changes.deadline is not None:
            pool.deadline = changes.deadline
        if changes.lock_at is not UNSET:
            pool.lock_at = changes.lock_at
        if changes.pick_visibility is not None:
            pool.pick_visibility = changes.pick_visibility
        if changes.reveal_at is not UNSET:
            pool.reveal_at = changes.reveal_at
        return self.get_pool(pool_id)

    def delete_pool(self, pool_id: str, creator_id: str) -> bool:
        pool = next((pool for pool in self.pools if pool.id == pool_id and pool.creator.id == creator_id), None)
        if pool is None or not pool.can_delete:
            return False
        bet_ids = {bet.id for bet in pool.bets}
        for key in [key for key in self.picks if key[0] in bet_ids]:
            del self.picks[key]
        self.pools.remove(pool)
        return True

    def add_join_request(self, pool_id: str, request: Membership) -> Membership | None:
        # Like ON CONFLICT DO NOTHING on the (pool_id, user_id) key.
        if any(self._find(pool_id, request.user.id, status) for status in MembershipStatus):
            return None
        saved = replace(request, created_at=datetime.now(timezone.utc))
        self._update(pool_id, lambda items: items + (saved,))
        return saved

    def approve_join_request(self, pool_id: str, user_id: str) -> Membership | None:
        found = self._find(pool_id, user_id, MembershipStatus.REQUESTED)
        if found is None:
            return None
        approved = replace(found, status=MembershipStatus.MEMBER)
        self._update(pool_id, lambda items: tuple(approved if item is found else item for item in items))
        return approved

    def approve_all_join_requests(self, pool_id: str) -> list[Membership]:
        pool = next((pool for pool in self.pools if pool.id == pool_id), None)
        if pool is None:
            return []
        approved: list[Membership] = []
        updated: list[Membership] = []
        for item in pool.memberships:
            if item.status == MembershipStatus.REQUESTED:
                member = replace(item, status=MembershipStatus.MEMBER)
                updated.append(member)
                approved.append(replace(member, user=self._current_user(item.user)))
            else:
                updated.append(item)
        pool.memberships = tuple(updated)
        return oldest_first(approved)

    def delete_membership(self, pool_id: str, user_id: str, status: MembershipStatus) -> bool:
        found = self._find(pool_id, user_id, status)
        if found is not None:
            self._update(pool_id, lambda items: tuple(item for item in items if item is not found))
        return found is not None

    def _find(self, pool_id: str, user_id: str, status: MembershipStatus) -> Membership | None:
        pool = next((pool for pool in self.pools if pool.id == pool_id), None)
        memberships = pool.memberships if pool is not None else ()
        return next((m for m in memberships if m.user.id == user_id and m.status == status), None)

    def _update(self, pool_id: str, change) -> None:
        for pool in self.pools:
            if pool.id == pool_id:
                pool.memberships = change(pool.memberships)

    def create_bet(
        self,
        pool_id: str,
        new_bet: NewBet,
    ) -> Bet:
        bet = Bet(
            id=str(uuid.uuid4()),
            pool_id=pool_id,
            statement=new_bet.statement,
            options=tuple(
                Outcome(id=str(uuid.uuid4()), label=label)
                for label in new_bet.options
            ),
            created_at=datetime.now(timezone.utc),
            presentation=new_bet.presentation,
            answer_strategy=answer_strategy_for(new_bet.answer_type),
            lock_at=new_bet.lock_at,
            deadline=new_bet.deadline,
        )
        for pool in self.pools:
            if pool.id == pool_id:
                pool.bets = pool.bets + (bet,)
                return copy(bet)
        raise AssertionError("Cannot seed a bet without its pool.")

    def update_bet(self, pool_id: str, bet_id: str, changes: BetChanges, now: datetime) -> Bet | None:
        pool = next((pool for pool in self.pools if pool.id == pool_id), None)
        bet = pool.find_bet(bet_id) if pool is not None else None
        # Like the real update, which compares now with the Bet's effective times (US47).
        if bet is None or bet.resolution is not None:
            return None
        phase = pool.bet_schedule(bet).phase(now)
        if phase is Phase.CLOSED:
            return None
        if (changes.changes_structure or changes.require_unlocked) and phase is Phase.LOCKED:
            return None
        if changes.changes_structure and any(pick.bet_id == bet_id for pick in self.picks.values()):
            return None
        lock_at = bet.lock_at if changes.lock_at is UNSET else changes.lock_at
        deadline = bet.deadline if changes.deadline is UNSET else changes.deadline
        sent = [time for time in (changes.lock_at, changes.deadline) if isinstance(time, datetime)]
        if any(time > pool.deadline for time in sent) or (lock_at and deadline and lock_at > deadline):
            return None
        bet.lock_at, bet.deadline = lock_at, deadline
        if changes.statement is not None:
            bet.statement = changes.statement
        if changes.answer_type is not None:
            bet.answer_strategy = answer_strategy_for(changes.answer_type)
        if changes.presentation is not None:
            bet.presentation = changes.presentation
        if changes.options is not None:
            bet.options = tuple(Outcome(id=str(uuid.uuid4()), label=label) for label in changes.options)
        return copy(bet)

    def resolve_bet(
        self, pool_id: str, bet_id: str, winning_outcome_id: str, now: datetime | None = None
    ) -> Bet | None:
        """`now` left out seeds a Resolution whatever the time, as a migrated Bet may have one."""
        return self._write_resolution(pool_id, bet_id, ChoiceResolution(winning_outcome_id), now)

    def delete_unresolved_bet(self, pool_id: str, bet_id: str) -> bool:
        for pool in self.pools:
            bet = pool.find_bet(bet_id) if pool.id == pool_id else None
            if bet is not None and bet.resolution is None:
                pool.bets = tuple(item for item in pool.bets if item.id != bet_id)
                for key in [key for key in self.picks if key[0] == bet_id]:
                    del self.picks[key]
                return True
        return False

    def resolve_text_bet(
        self, pool_id: str, bet_id: str, judgements: dict[str, bool], now: datetime | None = None
    ) -> Bet | None:
        return self._write_resolution(pool_id, bet_id, TextResolution(judgements.copy()), now)

    def _write_resolution(self, pool_id: str, bet_id: str, resolution: Resolution, now: datetime | None) -> Bet | None:
        for pool in self.pools:
            bet = pool.find_bet(bet_id) if pool.id == pool_id else None
            # Like the real update, which only matches an unresolved row past the Bet's effective deadline.
            closed = now is None or (bet is not None and pool.bet_schedule(bet).phase(now) is Phase.CLOSED)
            if bet is not None and bet.resolution is None and closed:
                bet.resolution = resolution
                return copy(bet)
        return None


class FakePickRepository:
    def __init__(self, users: FakeUserRepository, pools: FakePoolRepository):
        self._users = users
        self._pools = pools
        self.picks = pools.picks

    def pool_ids_with_picks(self, user_id: str) -> set[str]:
        """Like the real read, which joins each Pick to its Bet for the Pool id."""
        pool_of_bet = {bet.id: pool.id for pool in self._pools.pools for bet in pool.bets}
        return {pool_of_bet[pick.bet_id] for pick in self.picks.values() if pick.user_id == user_id}

    def get(
        self,
        bet_id: str,
        user_id: str,
    ) -> Pick | None:
        return self.picks.get((bet_id, user_id))

    def list_user_picks(
        self,
        bet_ids: tuple[str, ...],
        user_id: str,
    ) -> list[Pick]:
        return [pick for pick in self.list_all_picks(bet_ids) if pick.user_id == user_id]

    def list_all_picks(
        self,
        bet_ids: tuple[str, ...],
    ) -> list[Pick]:
        return [
            replace(pick, user=self._users.get(pick.user_id))
            for pick in self.picks.values()
            if pick.bet_id in bet_ids
        ]

    def delete_user_picks(self, bet_ids: tuple[str, ...], user_id: str) -> int:
        doomed = [key for key, pick in self.picks.items() if pick.bet_id in bet_ids and pick.user_id == user_id]
        for key in doomed:
            del self.picks[key]
        return len(doomed)

    def text_pick_ids_for_resolution(self, bet_id: str) -> tuple[set[str], int]:
        picks = self.list_all_picks((bet_id,))
        return {pick.id for pick in picks if isinstance(pick.answer, TextAnswer)}, len(picks)

    def withdraw_pick(self, pool_id: str, bet_id: str, user_id: str, clock: Clock) -> bool | None:
        pool = next((pool for pool in self._pools.pools if pool.id == pool_id), None)
        bet = pool.find_bet(bet_id) if pool is not None else None
        if bet is None or bet.resolution is not None or pool.membership_of(user_id) != MembershipStatus.MEMBER:
            return None
        if pool.bet_schedule(bet).phase(clock()) is not Phase.OPEN:
            return None
        return bool(self.delete_user_picks((bet_id,), user_id))

    def create_or_replace(
        self,
        bet_id: str,
        user_id: str,
        answer: Answer,
        now: datetime,
    ) -> Pick | None:
        for pool in self._pools.pools:
            bet = pool.find_bet(bet_id)
            if bet is not None:
                break
        else:
            return None
        if pool.bet_schedule(bet).phase(now) is not Phase.OPEN or bet.resolution is not None or not _fits(bet, answer):
            return None
        key = (bet_id, user_id)
        existing = self.picks.get(key)
        pick = (
            replace(existing, answer=answer)
            if existing
            else Pick(
                id=str(uuid.uuid4()),
                bet_id=bet_id,
                user_id=user_id,
                answer=answer,
                created_at=datetime.now(timezone.utc),
                user=self._users.get(user_id),
            )
        )
        self.picks[key] = pick
        return pick


def _fits(bet: Bet, answer: Answer) -> bool:
    match answer:
        case ChoiceAnswer(outcome_id):
            return bet.answer_type == AnswerType.CHOICE and any(option.id == outcome_id for option in bet.options)
        case TextAnswer():
            return bet.answer_type == AnswerType.TEXT
    return False

"""Pools, Bets and their Outcomes, with the rules that need only their data.

The Pool takes typed values; `requests` reads them from the JSON body (§6.8 of docs/design/6-code-smells.md).
"""

from collections.abc import Callable, Iterable
from dataclasses import dataclass, replace
from datetime import datetime
from enum import Enum

from shared.errors import ConflictError, ForbiddenError, NotFoundError, ValidationError
from shared.validation import valid_text
from users.models import User

# ChoiceResolution and TextResolution are also imported from here by other modules.
from .answers import (
    CHOICE_ANSWER,
    Answer,
    AnswerInput,
    AnswerStrategy,
    AnswerType,
    ChoiceResolution,
    Resolution,
    ResolutionInput,
    TextResolution,
)
from .schedule import Phase, Schedule
from .states import (
    CLOSED_BET,
    CLOSED_POOL,
    LOCKED_BET,
    LOCKED_POOL,
    OPEN_BET,
    OPEN_POOL,
    RESOLVED_BET,
    RESOLVED_POOL,
    BetState,
    PoolState,
    PoolStatus,
)

MAX_NAME_LENGTH = 120
MAX_DESCRIPTION_LENGTH = 500
MAX_STATEMENT_LENGTH = 500
MIN_OPTIONS = 2
MAX_OPTIONS = 10
MAX_OPTION_LENGTH = 100
OPTIONS_RULE = f"A bet must have between {MIN_OPTIONS} and {MAX_OPTIONS} unique, non-empty options."


class BetPresentation(str, Enum):
    """How a Bet renders its options."""

    RADIO = "radio"
    DROPDOWN = "dropdown"


class PickVisibility(str, Enum):
    """When a Pool's readers see everyone's Picks and a Bet's Resolution (US48, ADR 0009)."""

    ALWAYS = "always"
    AT_BET_DEADLINE = "at_bet_deadline"
    AT_POOL_DEADLINE = "at_pool_deadline"
    AT_REVEAL_TIME = "at_reveal_time"


@dataclass(frozen=True)
class UserSummary:
    """How a pool refers to a user: just enough to display them."""

    id: str
    name: str

    @classmethod
    def of(cls, user: User) -> "UserSummary":
        return cls(id=user.id, name=user.name)


class MembershipStatus(str, Enum):
    """A viewer's place in a Pool (ADR 0011)."""

    NONE = "none"
    REQUESTED = "requested"
    MEMBER = "member"


@dataclass(frozen=True)
class Membership:
    """A User's pending Join request in a Pool, or their membership of it."""

    user: UserSummary
    status: MembershipStatus
    created_at: datetime


def oldest_first(memberships: Iterable[Membership]) -> list[Membership]:
    """Order Join requests or memberships oldest-first, breaking ties by user id."""
    return sorted(memberships, key=lambda item: (item.created_at, item.user.id))


@dataclass(frozen=True)
class Outcome:
    id: str
    label: str


class _UnsetType:
    """Sentinel for an omitted nullable patch field, distinct from an explicit None."""


UNSET = _UnsetType()


@dataclass(frozen=True)
class PoolInput:
    """A Pool's fields as a request sends them, checked only for type; None when left out.

    `lock_at` and `reveal_at` can be cleared, so they are `UNSET` when left out and
    None when sent as null (US46, US48).
    """

    name: str | None = None
    description: str | None = None
    deadline: datetime | None = None
    listed: bool | None = None
    lock_at: datetime | None | _UnsetType = UNSET
    pick_visibility: PickVisibility | None = None
    reveal_at: datetime | None | _UnsetType = UNSET


@dataclass(frozen=True)
class NewPool:
    """A validated pool that has not been saved yet."""

    name: str
    description: str
    deadline: datetime
    creator: UserSummary
    decider: UserSummary
    listed: bool = False
    lock_at: datetime | None = None
    pick_visibility: PickVisibility = PickVisibility.AT_BET_DEADLINE
    reveal_at: datetime | None = None


@dataclass(frozen=True)
class PoolChanges:
    """What the Creator changes in a Pool, for the repository to save.

    None keeps the current value for non-nullable fields; `lock_at` and
    `reveal_at` use `UNSET` to keep their value and `None` to clear them
    (US46, US48).
    """

    name: str | None = None
    description: str | None = None
    listed: bool | None = None
    deadline: datetime | None = None
    lock_at: datetime | None | _UnsetType = UNSET
    require_unlocked: bool = False
    pick_visibility: PickVisibility | None = None
    reveal_at: datetime | None | _UnsetType = UNSET


@dataclass(frozen=True)
class BetInput:
    """A new Bet as a request sends it, checked only for type; None when left out."""

    statement: str
    answer_type: AnswerType = AnswerType.CHOICE
    options: tuple[str, ...] | None = None
    presentation: BetPresentation | None = None
    lock_at: datetime | None = None
    deadline: datetime | None = None


@dataclass(frozen=True)
class NewBet:
    statement: str
    options: tuple[str, ...]
    presentation: BetPresentation = BetPresentation.RADIO
    answer_type: AnswerType = AnswerType.CHOICE
    lock_at: datetime | None = None
    deadline: datetime | None = None


class BetHasPicks(ConflictError):
    """A Bet's Outcomes and answer type cannot change once it has Picks (US50).

    A flag for now: when US46 adds the Pick lock, this becomes a Bet state's rule (ADR 0009).
    """

    def __init__(self) -> None:
        super().__init__("Outcomes and answer type cannot be changed once a bet has picks.")


@dataclass(frozen=True)
class BetChangesInput:
    """A Bet's changes as a request sends them, checked only for type; None when left out (US50).

    Its own times can be cleared, so they are `UNSET` when left out and None when sent as null (US47).
    """

    statement: str | None = None
    answer_type: AnswerType | None = None
    options: tuple[str, ...] | None = None
    presentation: BetPresentation | None = None
    lock_at: datetime | None | _UnsetType = UNSET
    deadline: datetime | None | _UnsetType = UNSET

    @property
    def changes_structure(self) -> bool:
        """Whether it sends Outcomes or an answer type, which a Bet with Picks refuses, even unchanged."""
        return _changes_structure(self.answer_type, self.options)


@dataclass(frozen=True)
class BetChanges:
    """What the Creator changes in a Bet, for the repository to save; None keeps the current value (US50).

    `lock_at` and `deadline` use `UNSET` to keep their value and None to clear it (US47).
    """

    statement: str | None = None
    answer_type: AnswerType | None = None
    options: tuple[str, ...] | None = None
    presentation: BetPresentation | None = None
    lock_at: datetime | None | _UnsetType = UNSET
    deadline: datetime | None | _UnsetType = UNSET
    # Saved only before the Bet's effective Pick lock, as "Lock picks now" needs (US47).
    require_unlocked: bool = False

    @property
    def changes_structure(self) -> bool:
        """Whether it changes the Bet's Outcomes or answer type, saved only while the Bet has no Picks."""
        return _changes_structure(self.answer_type, self.options)


def _changes_structure(answer_type: AnswerType | None, options: tuple[str, ...] | None) -> bool:
    return answer_type is not None or options is not None


@dataclass
class Bet:
    id: str
    pool_id: str
    statement: str
    options: tuple[Outcome, ...]
    created_at: datetime
    presentation: BetPresentation = BetPresentation.RADIO
    answer_strategy: AnswerStrategy = CHOICE_ANSWER
    resolution: Resolution | None = None
    # Its own Pick lock and deadline as the Creator set them; None follows the Pool's (US47).
    lock_at: datetime | None = None
    deadline: datetime | None = None

    @property
    def answer_type(self) -> AnswerType:
        return self.answer_strategy.answer_type

    def parse_answer(self, fields: AnswerInput) -> Answer:
        """Read this Bet's answer from `fields`, or raise ValidationError."""
        return self.answer_strategy.parse_answer(fields, self)

    def resolve(self, fields: ResolutionInput, pick_ids: Callable[[], set[str]]) -> "Bet":
        """Return a copy of this Bet resolved by `fields`, or raise ValidationError; this Bet is unchanged.

        `pick_ids` returns the ids of the text Picks to judge. Only the text
        strategy calls it, after the fields are checked.
        """
        return replace(self, resolution=self.answer_strategy.parse_resolution(fields, self, pick_ids))


@dataclass
class Pool:
    id: str
    name: str
    description: str
    deadline: datetime
    creator: UserSummary
    decider: UserSummary
    created_at: datetime
    bets: tuple[Bet, ...] = ()
    listed: bool = False
    memberships: tuple[Membership, ...] = ()
    lock_at: datetime | None = None
    pick_visibility: PickVisibility = PickVisibility.AT_BET_DEADLINE
    reveal_at: datetime | None = None

    @property
    def can_delete(self) -> bool:
        """True while none of the Pool's Bets is resolved (US52)."""
        return all(bet.resolution is None for bet in self.bets)

    @property
    def schedule(self) -> Schedule:
        return Schedule(self.lock_at, self.deadline)

    def is_past_deadline(self, now: datetime) -> bool:
        return self.schedule.phase(now) is Phase.CLOSED

    def bet_schedule(self, bet: Bet) -> Schedule:
        """`bet`'s effective Schedule: its own times, each clamped by the Pool's (ADR 0016).

        Stored as the Creator set them, so moving the Pool's times never rewrites them (US47).
        """
        return self.schedule_for(bet.lock_at, bet.deadline)

    def schedule_for(self, lock_at: datetime | None, deadline: datetime | None) -> Schedule:
        """A Bet's effective Schedule from its own times alone, for a reader with no `Bet` (US47)."""
        return Schedule(lock_at, deadline or self.deadline).within(self.schedule)

    def bet_state(self, bet: Bet, now: datetime) -> BetState:
        """What `bet` allows now, derived on every call and never stored (ADR 0016)."""
        if bet.resolution is not None:
            return RESOLVED_BET
        phase = self.bet_schedule(bet).phase(now)
        if phase is Phase.CLOSED:
            return CLOSED_BET
        return LOCKED_BET if phase is Phase.LOCKED else OPEN_BET

    def bet_closed(self, bet: Bet, now: datetime) -> bool:
        """Past `bet`'s effective deadline, whether or not it is resolved (US47)."""
        return self.bet_schedule(bet).phase(now) is Phase.CLOSED

    def bet_revealed(self, bet: Bet, now: datetime) -> bool:
        """Whether `bet`'s Picks and Resolution are public to every reader (ADR 0009, US48)."""
        if self.pick_visibility is PickVisibility.ALWAYS:
            return True
        deadline = self.bet_schedule(bet).deadline
        moment = self._reveal_moment(deadline)
        return now >= max(deadline, moment)

    def _reveal_moment(self, bet_deadline: datetime) -> datetime:
        if self.pick_visibility is PickVisibility.AT_POOL_DEADLINE:
            return self.deadline
        if self.pick_visibility is PickVisibility.AT_REVEAL_TIME and self.reveal_at is not None:
            return self.reveal_at
        return bet_deadline

    def reveals_bet_to(self, bet: Bet, viewer_id: str | None, now: datetime) -> bool:
        """Whether the viewer sees this Bet's Picks and result: it is revealed, or they are
        the Pool's Creator/Decider and the Bet is closed (US48, grilling Q35)."""
        privileged = viewer_id is not None and viewer_id in {self.creator.id, self.decider.id}
        return self.bet_revealed(bet, now) or (privileged and self.bet_closed(bet, now))

    def is_resolved(self, now: datetime) -> bool:
        """Closed, with at least one Bet, and every Bet with a Resolution (US54)."""
        return self.is_past_deadline(now) and bool(self.bets) and all(bet.resolution is not None for bet in self.bets)

    def all_bets_revealed(self, now: datetime) -> bool:
        return bool(self.bets) and all(self.bet_revealed(bet, now) for bet in self.bets)

    def is_pool_win_eligible(self, now: datetime) -> bool:
        """A Resolved Pool where every Bet is revealed; only these count as Pool wins (US34, US48)."""
        return self.is_resolved(now) and self.all_bets_revealed(now)

    def state(self, now: datetime) -> PoolState:
        phase = self.schedule.phase(now)
        if phase is Phase.CLOSED:
            return RESOLVED_POOL if self.is_resolved(now) else CLOSED_POOL
        return LOCKED_POOL if phase is Phase.LOCKED else OPEN_POOL

    def status(self, now: datetime) -> PoolStatus:
        return self.state(now).status

    def awaiting_resolution_count(self, now: datetime) -> int:
        """How many Bets are closed and unresolved, by each Bet's effective deadline (US54, US47)."""
        return sum(1 for bet in self.bets if bet.resolution is None and self.bet_closed(bet, now))

    def any_bet_closed(self, now: datetime) -> bool:
        """Whether the Leaderboard shows: once any Bet is closed (US47)."""
        return any(self.bet_closed(bet, now) for bet in self.bets)

    def find_bet(self, bet_id: str) -> Bet | None:
        return next((bet for bet in self.bets if bet.id == bet_id), None)

    def add_bet(self, fields: BetInput, by: User, now: datetime) -> NewBet:
        """Return the Bet that `by` adds from `fields`, for the repository to save."""
        if by.id != self.creator.id:
            raise ForbiddenError("Only the pool's creator can add bets.")
        self.state(now).require_bet_creation()
        return new_bet(fields, pool_deadline=self.deadline)

    def bet_changes_from(
        self, bet_id: str, fields: BetChangesInput, by: User, now: datetime, has_picks: bool
    ) -> BetChanges:
        """Return what `by` changes in one of this Pool's Bets from `fields`, for the repository to save (US50).

        The checks run in this order because it decides the status code of a
        request that breaks several rules: 404, 403, 409, then 400 for a value.
        The body's shape was checked before, when it was read. A resolved Bet
        is closed, so its state refuses it.
        """
        bet = self._editable_bet(bet_id, by)
        self.bet_state(bet, now).require_edit(fields.changes_structure)
        if has_picks and fields.changes_structure:
            raise BetHasPicks()
        _validate_bet_times(fields.lock_at, fields.deadline, bet, pool_deadline=self.deadline)
        return _bet_changes(fields, current_type=bet.answer_type)

    def lock_bet(self, bet_id: str, by: User, now: datetime) -> BetChanges:
        """Return one Bet's own lock moved to `now`, for the repository to save (US47).

        Only that Bet locks; any planned lock time of its own is lost, as with the Pool's (ADR 0009).
        """
        bet = self._editable_bet(bet_id, by)
        self.bet_state(bet, now).require_lock_now()
        return BetChanges(lock_at=now, require_unlocked=True)

    def close_bet(self, bet_id: str, by: User, now: datetime) -> BetChanges:
        """Return one Bet's own deadline moved to `now`, for the repository to save (US47).

        A future lock of its own is cleared so its lock stays no later than its deadline.
        """
        bet = self._editable_bet(bet_id, by)
        self.bet_state(bet, now).require_close_now()
        if bet.lock_at is not None and bet.lock_at > now:
            return BetChanges(deadline=now, lock_at=None)
        return BetChanges(deadline=now)

    def _editable_bet(self, bet_id: str, by: User) -> Bet:
        """The Bet the Creator acts on; 404 before 403, as when editing it."""
        bet = self.find_bet(bet_id)
        if bet is None:
            raise NotFoundError("Bet not found.")
        self._require_editor(by)
        return bet

    def require_bet_deletion(self, bet_id: str, by: User, now: datetime) -> None:
        if by.id != self.creator.id:
            raise ForbiddenError("Only the pool's creator can delete its bets.")
        bet = self.find_bet(bet_id)
        if bet is None:
            raise NotFoundError("Bet not found.")
        self.bet_state(bet, now).require_deletion()

    def require_deletion(self, by: User) -> None:
        if by.id != self.creator.id:
            raise ForbiddenError("Only the pool's creator can delete the pool.")
        if not self.can_delete:
            raise ConflictError("This pool has a resolved bet.")

    def changes_from(self, fields: PoolInput, by: User, now: datetime) -> PoolChanges:
        """Return what `by` changes in this Pool from `fields`, for the repository to save (US45, US46, US48, US49).

        The checks run in this order because it decides the status code of a
        request that breaks several rules: 403, 409 for a Closed Pool's
        deadline or lock, 400 for a value, then 409 for a visibility change
        that would hide an already revealed Bet (US48). The body's shape was
        checked before, when it was read. Only a change to `deadline` or
        `lock_at` meets a Closed Pool, which never reopens (ADR 0009).
        """
        self._require_editor(by)
        deadline = None
        if fields.deadline is not None:
            self.state(now).require_deadline_change()
            deadline = _future_deadline(fields.deadline, now)
        lock_at = fields.lock_at
        if lock_at is not UNSET:
            self.state(now).require_lock_change()
        effective_deadline = deadline if deadline is not None else self.deadline
        effective_lock = self.lock_at if lock_at is UNSET else lock_at
        _validate_lock_time(effective_lock, effective_deadline)
        name = valid_text(fields.name, "name", MAX_NAME_LENGTH) if fields.name is not None else None
        description = _description(fields.description) if fields.description is not None else None
        visibility, reveal_at, save_visibility, save_reveal_at = self._visibility_changes(fields, now)
        proposed = replace(self, deadline=effective_deadline, pick_visibility=visibility, reveal_at=reveal_at)
        if any(self.bet_revealed(bet, now) and not proposed.bet_revealed(bet, now) for bet in self.bets):
            raise ConflictError("A revealed bet can never be hidden again.")
        return PoolChanges(
            name=name,
            description=description,
            listed=fields.listed,
            deadline=deadline,
            lock_at=lock_at,
            pick_visibility=save_visibility,
            reveal_at=save_reveal_at,
        )

    def _visibility_changes(
        self, fields: PoolInput, now: datetime
    ) -> tuple[PickVisibility, datetime | None, PickVisibility | None, datetime | None | _UnsetType]:
        """The visibility and reveal time after `fields`, and what the repository must save."""
        change_visibility = fields.pick_visibility is not None
        visibility = fields.pick_visibility if fields.pick_visibility is not None else self.pick_visibility
        reveal_given = fields.reveal_at is not UNSET
        if visibility is not PickVisibility.AT_REVEAL_TIME:
            if reveal_given and fields.reveal_at is not None:
                raise ValidationError("Field 'reveal_at' is only accepted when pick_visibility is 'at_reveal_time'.")
            save_reveal_at = None if change_visibility or reveal_given else UNSET
            reveal_at = None if save_reveal_at is None else self.reveal_at
            return visibility, reveal_at, visibility if change_visibility else None, save_reveal_at
        if reveal_given:
            reveal_at = fields.reveal_at
        elif self.pick_visibility is PickVisibility.AT_REVEAL_TIME:
            reveal_at = self.reveal_at
        else:
            reveal_at = None
        if reveal_at is None:
            raise ValidationError("Field 'reveal_at' is required when pick_visibility is 'at_reveal_time'.")
        if reveal_at != self.reveal_at and reveal_at <= now:
            raise ValidationError("Field 'reveal_at' must be in the future.")
        save_reveal_at = reveal_at if reveal_given or self.reveal_at != reveal_at else UNSET
        return visibility, reveal_at, visibility if change_visibility else None, save_reveal_at

    def close_picking(self, by: User, now: datetime) -> PoolChanges:
        """Return the deadline moved to `now`, for the repository to save (US45).

        No flag records that the Pool closed early, so its planned deadline is lost (ADR 0009).
        If a future Pick lock was planned, clear it so `lock_at <= deadline` still holds.
        """
        self._require_editor(by)
        self.state(now).require_deadline_change()
        if self.lock_at is not None and self.lock_at > now:
            return PoolChanges(deadline=now, lock_at=None)
        return PoolChanges(deadline=now)

    def lock_picks(self, by: User, now: datetime) -> PoolChanges:
        """Return `lock_at` moved to `now`, for the repository to save (US46).

        No flag records that Picks locked early, so any planned lock time is lost (ADR 0009).
        """
        self._require_editor(by)
        self.state(now).require_lock_now()
        return PoolChanges(lock_at=now, require_unlocked=True)

    def reveal_now(self, by: User, now: datetime) -> PoolChanges:
        """Return the visibility set to reveal at `now`, for the repository to save (US48).

        Closed Bets reveal at once and open ones at their deadline (ADR 0009). With
        visibility always every Bet is already revealed, so nothing changes.
        """
        self._require_editor(by)
        if self.pick_visibility is PickVisibility.ALWAYS:
            return PoolChanges()
        return PoolChanges(pick_visibility=PickVisibility.AT_REVEAL_TIME, reveal_at=now)

    def _require_editor(self, by: User) -> None:
        if by.id != self.creator.id:
            raise ForbiddenError("Only the pool's creator can edit the pool.")

    def membership_of(self, user_id: str | None) -> MembershipStatus:
        """The Creator is a Member from the start, whatever was loaded (ADR 0011)."""
        if user_id is not None and user_id == self.creator.id:
            return MembershipStatus.MEMBER
        membership = self._membership(user_id)
        return membership.status if membership is not None else MembershipStatus.NONE

    def readable_by(self, viewer_id: str | None) -> bool:
        """Anyone reads a listed Pool; only its Members read an unlisted one (US37).

        A non-Member includes a logged-out viewer and a former Member, whose Picks still count (ADR 0008).
        """
        return self.listed or self.membership_of(viewer_id) == MembershipStatus.MEMBER

    def members(self) -> tuple[UserSummary, ...]:
        """The Members, the Creator first, then by name (US38)."""
        others = (
            item.user for item in self.memberships
            if item.status == MembershipStatus.MEMBER and item.user.id != self.creator.id
        )
        return (self.creator, *sorted(others, key=lambda user: (user.name.casefold(), user.id)))

    def is_former_member(self, user_id: str) -> bool:
        """For a User with Picks here: whether they are no longer a Member, having left or been removed."""
        return self.membership_of(user_id) != MembershipStatus.MEMBER

    def require_member_manager(self, by: User) -> None:
        """Only the Creator removes Members and deletes former Members' Picks (US38)."""
        if by.id != self.creator.id:
            raise ForbiddenError("Only the pool's creator can manage members.")

    def remove(self, user_id: str, by: User) -> None:
        """Check the Creator may end this User's membership; allowed at any time (US38)."""
        self.require_member_manager(by)
        if user_id == self.creator.id:
            raise ConflictError("The creator can't be removed from their pool.")
        if self.membership_of(user_id) != MembershipStatus.MEMBER:
            raise NotFoundError("Member not found.")

    def _membership(self, user_id: str | None) -> Membership | None:
        return next((item for item in self.memberships if item.user.id == user_id), None)

    def _require_creator(self, by: User) -> None:
        if by.id != self.creator.id:
            raise ForbiddenError("Only the pool's creator can manage join requests.")

    def _pending_request(self, user_id: str) -> Membership:
        membership = self._membership(user_id)
        if membership is None or membership.status != MembershipStatus.REQUESTED:
            raise NotFoundError("Join request not found.")
        return membership

    def request_join(self, by: User, now: datetime) -> Membership | None:
        """Return the Join request `by` makes, for the repository to save.

        None when one is already pending, so asking twice changes nothing.
        """
        status = self.membership_of(by.id)
        if status == MembershipStatus.MEMBER:
            raise ConflictError("You are already a member of this pool.")
        self.state(now).require_join()
        if status == MembershipStatus.REQUESTED:
            return None
        return Membership(UserSummary.of(by), MembershipStatus.REQUESTED, now)

    def cancel_request(self, by: User) -> None:
        """Check `by` has a pending Join request to delete; allowed at any time."""
        self._pending_request(by.id)

    def pending_requests(self, by: User) -> tuple[Membership, ...]:
        """The pending Join requests, oldest first; only the Creator sees them."""
        self._require_creator(by)
        return tuple(oldest_first(item for item in self.memberships if item.status == MembershipStatus.REQUESTED))

    def approve(self, user_id: str, by: User, now: datetime) -> Membership:
        """Return the membership the Creator grants, for the repository to save."""
        self._require_creator(by)
        request = self._pending_request(user_id)
        self.state(now).require_join()
        return replace(request, status=MembershipStatus.MEMBER)

    def approve_all(self, by: User, now: datetime) -> None:
        """Check the Creator may approve all pending Join requests right now (US49)."""
        self._require_creator(by)
        self.state(now).require_join()

    def reject(self, user_id: str, by: User) -> None:
        """Check the Creator may delete this pending Join request; allowed at any time."""
        self._require_creator(by)
        self._pending_request(user_id)

    def leave(self, by: User) -> None:
        """Check `by` may stop being a Member; their Picks stay (ADR 0008)."""
        if by.id == self.creator.id:
            raise ConflictError("The creator can't leave their pool.")
        if self.membership_of(by.id) != MembershipStatus.MEMBER:
            raise NotFoundError("You are not a member of this pool.")

    def answer(self, bet_id: str, fields: AnswerInput, by: User, now: datetime) -> Answer:
        """Return `by`'s answer in `fields` to one of this Pool's Bets, for the repository to save."""
        return self.pickable_bet(bet_id, by, now).parse_answer(fields)

    def pickable_bet(self, bet_id: str, by: User, now: datetime) -> Bet:
        """Find the Bet and check that this User can make a Pick now."""
        if self.membership_of(by.id) != MembershipStatus.MEMBER:
            raise ForbiddenError("Only members of this pool can make picks.")
        bet = self.find_bet(bet_id)
        if bet is None:
            raise ValidationError("Field 'bet_id' must be the id of a bet in this pool.")
        self.bet_state(bet, now).require_pick()
        return bet

    def require_pick_withdrawal(self, bet_id: str, by: User, now: datetime) -> None:
        """A Member can withdraw a Pick only while its Bet is open (US56)."""
        if self.membership_of(by.id) != MembershipStatus.MEMBER:
            raise ForbiddenError("Only members of this pool can withdraw picks.")
        bet = self.find_bet(bet_id)
        if bet is None:
            raise NotFoundError("Bet not found.")
        self.bet_state(bet, now).require_pick_withdrawal()

    def resolve(
        self, bet_id: str, fields: ResolutionInput, by: User, pick_ids: Callable[[], set[str]], now: datetime
    ) -> Bet:
        """Return the Bet that `by` resolves from `fields`, for the repository to save; this Pool is unchanged.

        The checks run in this order because it decides the status code of a
        request that breaks several rules: 404, 403, 409, then 400.
        """
        bet = self.find_bet(bet_id)
        if bet is None:
            raise NotFoundError("Bet not found.")
        if by.id != self.decider.id:
            raise ForbiddenError("Only the pool's decider can resolve its bets.")
        self.bet_state(bet, now).require_resolution()
        return bet.resolve(fields, pick_ids)


def new_pool(fields: PoolInput, creator: UserSummary, now: datetime) -> NewPool:
    """The Pool that `creator` creates from `fields`; they also become its decider."""
    name = valid_text(fields.name, "name", MAX_NAME_LENGTH)
    description = _description(fields.description or "")
    deadline = _future_deadline(fields.deadline, now)
    lock_at = fields.lock_at if isinstance(fields.lock_at, datetime) else None
    _validate_lock_time(lock_at, deadline)
    reveal_at = fields.reveal_at if isinstance(fields.reveal_at, datetime) else None
    visibility, reveal_at = _visibility_setting(
        fields.pick_visibility or PickVisibility.AT_BET_DEADLINE, reveal_at, now
    )
    return NewPool(
        name=name,
        description=description,
        deadline=deadline,
        lock_at=lock_at,
        pick_visibility=visibility,
        reveal_at=reveal_at,
        creator=creator,
        decider=creator,
        listed=bool(fields.listed),
    )


def _visibility_setting(
    visibility: PickVisibility, reveal_at: datetime | None, now: datetime
) -> tuple[PickVisibility, datetime | None]:
    if visibility is PickVisibility.AT_REVEAL_TIME:
        if reveal_at is None:
            raise ValidationError("Field 'reveal_at' is required when pick_visibility is 'at_reveal_time'.")
        if reveal_at <= now:
            raise ValidationError("Field 'reveal_at' must be in the future.")
        return visibility, reveal_at
    if reveal_at is not None:
        raise ValidationError("Field 'reveal_at' is only accepted when pick_visibility is 'at_reveal_time'.")
    return visibility, None


def _validate_lock_time(lock_at: datetime | None, deadline: datetime) -> None:
    if lock_at is not None and lock_at > deadline:
        raise ValidationError("Field 'lock_at' must be no later than the deadline.")


def _description(raw: str) -> str:
    description = raw.strip()
    if len(description) > MAX_DESCRIPTION_LENGTH:
        raise ValidationError(f"Field 'description' must be at most {MAX_DESCRIPTION_LENGTH} characters.")
    return description


def _future_deadline(deadline: datetime | None, now: datetime) -> datetime:
    if deadline is None:
        raise ValidationError("Field 'deadline' must be an ISO-8601 string.")
    if deadline <= now:
        raise ValidationError("Field 'deadline' must be in the future.")
    return deadline


def new_bet(fields: BetInput, pool_deadline: datetime) -> NewBet:
    statement = valid_text(fields.statement, "statement", MAX_STATEMENT_LENGTH)
    options, presentation = _answer_fields(fields.answer_type, fields.options, fields.presentation)
    _validate_bet_times(fields.lock_at, fields.deadline, None, pool_deadline=pool_deadline)
    return NewBet(
        statement=statement,
        options=options,
        presentation=presentation,
        answer_type=fields.answer_type,
        lock_at=fields.lock_at,
        deadline=fields.deadline,
    )


def _validate_bet_times(
    lock_at: datetime | None | _UnsetType,
    deadline: datetime | None | _UnsetType,
    bet: Bet | None,
    pool_deadline: datetime,
) -> None:
    """A Bet's own times as they will be saved: no later than the Pool's deadline, its lock no later
    than its deadline (US47). A time left `UNSET` keeps `bet`'s stored value, which is checked only
    against the other: the Pool's times may have moved since it was saved (grilling Q9)."""
    if isinstance(deadline, datetime) and deadline > pool_deadline:
        raise ValidationError("Field 'deadline' must be no later than the pool's deadline.")
    new_lock = bet.lock_at if lock_at is UNSET and bet is not None else lock_at
    new_deadline = bet.deadline if deadline is UNSET and bet is not None else deadline
    if not isinstance(new_lock, datetime):
        return
    if isinstance(new_deadline, datetime) and new_lock > new_deadline:
        raise ValidationError("Field 'lock_at' must be no later than the bet's deadline.")
    if lock_at is not UNSET and new_lock > pool_deadline:
        raise ValidationError("Field 'lock_at' must be no later than the bet's deadline.")


def _bet_changes(fields: BetChangesInput, current_type: AnswerType) -> BetChanges:
    """The changes in `fields` to a Bet of `current_type`, checked with the rules of a new Bet (US50)."""
    statement = None
    if fields.statement is not None:
        statement = valid_text(fields.statement, "statement", MAX_STATEMENT_LENGTH)
    answer_type = fields.answer_type or current_type
    if answer_type != current_type:
        # A new answer type takes its Outcomes and presentation as a new Bet of that type would.
        options, presentation = _answer_fields(answer_type, fields.options, fields.presentation)
    elif answer_type == AnswerType.TEXT:
        _answer_fields(answer_type, fields.options, fields.presentation)
        options, presentation = None, None
    else:
        options = _options(fields.options) if fields.options is not None else None
        presentation = fields.presentation
    return BetChanges(
        statement=statement,
        answer_type=fields.answer_type,
        options=options,
        presentation=presentation,
        lock_at=fields.lock_at,
        deadline=fields.deadline,
    )


def _answer_fields(
    answer_type: AnswerType, options: tuple[str, ...] | None, presentation: BetPresentation | None
) -> tuple[tuple[str, ...], BetPresentation]:
    """The Outcomes and presentation of a Bet of `answer_type`; a text Bet takes neither."""
    if answer_type == AnswerType.TEXT:
        for field, value in (("options", options), ("presentation", presentation)):
            if value is not None:
                raise ValidationError(f"Field '{field}' is not accepted for a text bet.")
        return (), BetPresentation.RADIO
    return _options(options), presentation or BetPresentation.RADIO


def _options(raw: tuple[str, ...] | None) -> tuple[str, ...]:
    if raw is None or not MIN_OPTIONS <= len(raw) <= MAX_OPTIONS or not all(option.strip() for option in raw):
        raise ValidationError(OPTIONS_RULE)
    options = tuple(option.strip() for option in raw)
    if any(len(option) > MAX_OPTION_LENGTH for option in options):
        raise ValidationError(f"Each option must be at most {MAX_OPTION_LENGTH} characters.")
    if len({option.casefold() for option in options}) != len(options):
        raise ValidationError(OPTIONS_RULE)
    return options

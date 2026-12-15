"""Pools, Bets and their Outcomes, with the rules and input parsing that need only their data."""

from collections.abc import Callable, Iterable
from dataclasses import dataclass, replace
from datetime import datetime
from enum import Enum

from shared.errors import ConflictError, ForbiddenError, NotFoundError, ValidationError
from users.models import User

# ChoiceResolution and TextResolution are also imported from here by other modules.
from .answers import (
    CHOICE_ANSWER,
    Answer,
    AnswerStrategy,
    AnswerType,
    ChoiceResolution,
    Resolution,
    ResolutionInput,
    TextResolution,
)
from .states import (
    CLOSED_POOL,
    OPEN_POOL,
    RESOLVED_BET,
    RESOLVED_POOL,
    UNRESOLVED_BET,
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


class BetPresentation(str, Enum):
    """How a Bet renders its options."""

    RADIO = "radio"
    DROPDOWN = "dropdown"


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


@dataclass(frozen=True)
class NewPool:
    """A validated pool that has not been saved yet."""

    name: str
    description: str
    deadline: datetime
    creator: UserSummary
    decider: UserSummary
    listed: bool = False


@dataclass(frozen=True)
class PoolChanges:
    """What the Creator changes in a Pool, for the repository to save; None keeps the current value.

    Later stories add their fields: US46 the lock time, US48 the Pick
    visibility.
    """

    name: str | None = None
    description: str | None = None
    listed: bool | None = None
    deadline: datetime | None = None


@dataclass(frozen=True)
class NewBet:
    statement: str
    options: tuple[str, ...]
    presentation: BetPresentation = BetPresentation.RADIO
    answer_type: AnswerType = AnswerType.CHOICE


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

    @property
    def answer_type(self) -> AnswerType:
        return self.answer_strategy.answer_type

    def parse_answer(self, payload: dict) -> Answer:
        """Read this Bet's answer from `payload`, or raise ValidationError."""
        return self.answer_strategy.parse_answer(payload, self)

    @property
    def state(self) -> BetState:
        return UNRESOLVED_BET if self.resolution is None else RESOLVED_BET

    def resolve(self, resolution_input: ResolutionInput, pick_ids: Callable[[], set[str]]) -> "Bet":
        """Return a copy of this Bet resolved by `resolution_input`, or raise ValidationError; this Bet is unchanged.

        `pick_ids` returns the ids of the text Picks to judge. Only the text
        strategy calls it, after the input is checked.
        """
        return replace(self, resolution=self.answer_strategy.parse_resolution(resolution_input, self, pick_ids))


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

    def is_past_deadline(self, now: datetime) -> bool:
        return now >= self.deadline

    def is_resolved(self, now: datetime) -> bool:
        """Closed, with at least one Bet, and every Bet with a Resolution; only these can be Pool wins (US34)."""
        return self.is_past_deadline(now) and bool(self.bets) and all(bet.resolution is not None for bet in self.bets)

    def state(self, now: datetime) -> PoolState:
        if not self.is_past_deadline(now):
            return OPEN_POOL
        return RESOLVED_POOL if self.is_resolved(now) else CLOSED_POOL

    def status(self, now: datetime) -> PoolStatus:
        return self.state(now).status

    def awaiting_resolution_count(self, now: datetime) -> int:
        """How many Bets are closed and unresolved (US54); 0 while open."""
        if not self.is_past_deadline(now):
            return 0
        return sum(1 for bet in self.bets if bet.resolution is None)

    def find_bet(self, bet_id: str) -> Bet | None:
        return next((bet for bet in self.bets if bet.id == bet_id), None)

    def reveal[T](self, picks: Callable[[], T], now: datetime) -> T:
        """Return `picks()`, every User's Picks, only once the deadline has passed.

        Raises PicksNotRevealed before it, without calling `picks` (US16).
        """
        return self.state(now).reveal(picks)

    def require_bet_creation(self, by: User, now: datetime) -> None:
        if by.id != self.creator.id:
            raise ForbiddenError("Only the pool's creator can add bets.")
        self.state(now).require_bet_creation()

    def add_bet(self, new_bet: NewBet, by: User, now: datetime) -> NewBet:
        """Validate that `by` may add `new_bet` to this Pool, for the repository to save."""
        self.require_bet_creation(by=by, now=now)
        return new_bet

    def require_bet_deletion(self, bet_id: str, by: User) -> None:
        if by.id != self.creator.id:
            raise ForbiddenError("Only the pool's creator can delete its bets.")
        bet = self.find_bet(bet_id)
        if bet is None:
            raise NotFoundError("Bet not found.")
        bet.state.require_deletion()

    def apply_changes(self, changes: PoolChanges, by: User, now: datetime) -> PoolChanges:
        """Validate `changes` from `by` against this Pool's state, for the repository to save (US45, US49)."""
        self.require_editor(by)
        if changes.deadline is not None:
            self.state(now).require_deadline_change()
        return changes

    def close_picking(self, by: User, now: datetime) -> PoolChanges:
        """Return the deadline moved to `now`, for the repository to save (US45).

        No flag records that the Pool closed early, so its planned deadline is lost (ADR 0009).
        """
        self.require_editor(by)
        self.state(now).require_deadline_change()
        return PoolChanges(deadline=now)

    def require_editor(self, by: User) -> None:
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

    def answer(self, bet_id: str, payload: dict, by: User, now: datetime) -> Answer:
        """Return `by`'s answer in `payload` to one of this Pool's Bets, for the repository to save."""
        if self.membership_of(by.id) != MembershipStatus.MEMBER:
            raise ForbiddenError("Only members of this pool can make picks.")
        bet = self.find_bet(bet_id)
        if bet is None:
            raise ValidationError("Field 'bet_id' must be the id of a bet in this pool.")
        self.state(now).require_pick()
        bet.state.require_pick()
        return bet.parse_answer(payload)

    def require_resolvable_bet(self, bet_id: str, by: User, now: datetime) -> Bet:
        """Check `bet_id` exists, `by` is the decider, and both Bet and Pool can be resolved (404, 403, 409)."""
        bet = self.find_bet(bet_id)
        if bet is None:
            raise NotFoundError("Bet not found.")
        if by.id != self.decider.id:
            raise ForbiddenError("Only the pool's decider can resolve its bets.")
        bet.state.require_resolution()
        self.state(now).require_resolution()
        return bet

    def resolve(
        self,
        bet_id: str,
        resolution_input: ResolutionInput,
        by: User,
        pick_ids: Callable[[], set[str]],
        now: datetime,
    ) -> Bet:
        """Return the Bet that `by` resolves from `resolution_input`, for the repository to save; this Pool is unchanged."""
        bet = self.require_resolvable_bet(bet_id, by=by, now=now)
        return bet.resolve(resolution_input, pick_ids)

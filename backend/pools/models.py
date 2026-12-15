"""Pools, Bets and their Outcomes, with the rules and input parsing that need only their data."""

from collections.abc import Callable, Iterable
from dataclasses import dataclass, replace
from datetime import datetime, timezone
from enum import Enum

from shared.errors import ConflictError, ForbiddenError, NotFoundError, ValidationError
from shared.validation import accept_only, require_json_object, required_text
from users.models import User

# ChoiceResolution and TextResolution are also imported from here by other modules.
from .answers import (
    CHOICE_ANSWER,
    Answer,
    AnswerStrategy,
    AnswerType,
    ChoiceResolution,
    Resolution,
    TextResolution,
)
from .states import (
    CLOSED_POOL,
    LOCKED_POOL,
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


class _UnsetType:
    """Sentinel for an omitted nullable patch field, distinct from an explicit None."""


UNSET = _UnsetType()


@dataclass(frozen=True)
class PoolChanges:
    """What the Creator changes in a Pool, for the repository to save.

    None keeps the current value for non-nullable fields; `lock_at` uses `UNSET`
    to keep its value and `None` to clear the Pick lock (US46).
    """

    name: str | None = None
    description: str | None = None
    listed: bool | None = None
    deadline: datetime | None = None
    lock_at: datetime | None | _UnsetType = UNSET
    require_unlocked: bool = False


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

    def resolve(self, payload, pick_ids: Callable[[], set[str]]) -> None:
        """Set this Bet's Resolution from `payload`, or raise ValidationError and leave it unresolved.

        `pick_ids` returns the ids of the text Picks to judge. Only the text
        strategy calls it, after the payload is checked.
        """
        payload = require_json_object(payload)
        accept_only(payload, "winning_outcome_id", "judgements")
        self.resolution = self.answer_strategy.parse_resolution(payload, self, pick_ids)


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

    def is_past_deadline(self, now: datetime) -> bool:
        return now >= self.deadline

    def is_resolved(self, now: datetime) -> bool:
        """Closed, with at least one Bet, and every Bet with a Resolution; only these can be Pool wins (US34)."""
        return self.is_past_deadline(now) and bool(self.bets) and all(bet.resolution is not None for bet in self.bets)

    def state(self, now: datetime) -> PoolState:
        if self.is_past_deadline(now):
            return RESOLVED_POOL if self.is_resolved(now) else CLOSED_POOL
        if self.lock_at is not None and now >= self.lock_at:
            return LOCKED_POOL
        return OPEN_POOL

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

    def add_bet(self, payload, by: User, now: datetime) -> NewBet:
        """Return the Bet that `by` adds from `payload`, for the repository to save."""
        if by.id != self.creator.id:
            raise ForbiddenError("Only the pool's creator can add bets.")
        self.state(now).require_bet_creation()
        return parse_new_bet(payload)

    def require_bet_deletion(self, bet_id: str, by: User) -> None:
        if by.id != self.creator.id:
            raise ForbiddenError("Only the pool's creator can delete its bets.")
        bet = self.find_bet(bet_id)
        if bet is None:
            raise NotFoundError("Bet not found.")
        bet.state.require_deletion()

    def changes_from(self, payload, by: User, now: datetime) -> PoolChanges:
        """Return what `by` changes in this Pool from `payload`, for the repository to save (US45, US46, US49).

        The checks run in this order because it decides the status code of a
        request that breaks several rules: 403, 400 for the body, 409, then 400
        for a value. Only a change to `deadline` or `lock_at` meets a Closed
        Pool, which never reopens (ADR 0009).
        """
        self._require_editor(by)
        payload = require_json_object(payload)
        accept_only(payload, "name", "description", "listed", "deadline", "lock_at")
        if not payload:
            raise ValidationError("Send at least one field to change.")
        deadline = None
        if "deadline" in payload:
            self.state(now).require_deadline_change()
            deadline = _future_deadline(payload["deadline"], now)
        lock_at: datetime | None | _UnsetType = UNSET
        if "lock_at" in payload:
            self.state(now).require_lock_change()
            raw_lock = payload["lock_at"]
            lock_at = None if raw_lock is None else _parse_timestamp(raw_lock, "lock_at")
        effective_deadline = deadline if deadline is not None else self.deadline
        effective_lock = self.lock_at if isinstance(lock_at, _UnsetType) else lock_at
        if effective_lock is not None and effective_lock > effective_deadline:
            raise ValidationError("Field 'lock_at' must be no later than the deadline.")
        return PoolChanges(
            name=required_text(payload, "name", MAX_NAME_LENGTH) if "name" in payload else None,
            description=_description(payload["description"]) if "description" in payload else None,
            listed=_listed(payload["listed"]) if "listed" in payload else None,
            deadline=deadline,
            lock_at=lock_at,
        )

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

    def resolve(self, bet_id: str, payload, by: User, pick_ids: Callable[[], set[str]], now: datetime) -> Bet:
        """Resolve the Bet that `by` names from `payload` and return it, for the repository to save.

        The checks run in this order because it decides the status code of a
        request that breaks several rules: 404, 403, 409, then 400.
        """
        bet = self.find_bet(bet_id)
        if bet is None:
            raise NotFoundError("Bet not found.")
        if by.id != self.decider.id:
            raise ForbiddenError("Only the pool's decider can resolve its bets.")
        bet.state.require_resolution()
        self.state(now).require_resolution()
        bet.resolve(payload, pick_ids)
        return bet


def parse_new_pool(payload, creator: UserSummary, now: datetime) -> NewPool:
    payload = require_json_object(payload)
    # The creator and decider come from the token, and Bets are added separately.
    accept_only(payload, "name", "description", "deadline", "listed")
    return NewPool(
        name=required_text(payload, "name", MAX_NAME_LENGTH),
        description=_description(payload.get("description", "")),
        deadline=_future_deadline(payload.get("deadline"), now),
        creator=creator,
        decider=creator,
        listed=_listed(payload.get("listed", False)),
    )


def _listed(raw) -> bool:
    """New Pools are unlisted unless the Creator says otherwise (ADR 0011)."""
    if not isinstance(raw, bool):
        raise ValidationError("Field 'listed' must be true or false.")
    return raw


def _description(raw) -> str:
    if not isinstance(raw, str):
        raise ValidationError("Field 'description' must be a string.")
    description = raw.strip()
    if len(description) > MAX_DESCRIPTION_LENGTH:
        raise ValidationError(f"Field 'description' must be at most {MAX_DESCRIPTION_LENGTH} characters.")
    return description


def _parse_timestamp(raw, field: str) -> datetime:
    if not isinstance(raw, str):
        raise ValidationError(f"Field '{field}' must be an ISO-8601 string.")
    try:
        moment = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        raise ValidationError(f"Field '{field}' is not a valid ISO-8601 timestamp.")
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(timezone.utc)


def _future_deadline(raw, now: datetime) -> datetime:
    deadline = _parse_timestamp(raw, "deadline")
    if deadline <= now:
        raise ValidationError("Field 'deadline' must be in the future.")
    return deadline


def parse_new_bet(payload) -> NewBet:
    payload = require_json_object(payload)
    accept_only(payload, "statement", "options", "presentation", "answer_type")
    statement = required_text(payload, "statement", MAX_STATEMENT_LENGTH)
    answer_type = _answer_type(payload.get("answer_type"))
    if answer_type == AnswerType.TEXT:
        for field in ("options", "presentation"):
            if field in payload:
                raise ValidationError(f"Field '{field}' is not accepted for a text bet.")
        return NewBet(statement=statement, options=(), answer_type=answer_type)
    return NewBet(
        statement=statement,
        options=_options(payload.get("options")),
        presentation=_presentation(payload.get("presentation")),
        answer_type=answer_type,
    )



def _options(raw) -> tuple[str, ...]:
    error = ValidationError(
        f"A bet must have between {MIN_OPTIONS} and {MAX_OPTIONS} unique, non-empty options."
    )
    if not isinstance(raw, list) or not MIN_OPTIONS <= len(raw) <= MAX_OPTIONS:
        raise error
    if not all(isinstance(option, str) and option.strip() for option in raw):
        raise error
    options = tuple(option.strip() for option in raw)
    if any(len(option) > MAX_OPTION_LENGTH for option in options):
        raise ValidationError(f"Each option must be at most {MAX_OPTION_LENGTH} characters.")
    if len({option.casefold() for option in options}) != len(options):
        raise error
    return options


def _answer_type(raw) -> AnswerType:
    if raw is None:
        return AnswerType.CHOICE
    if not isinstance(raw, str) or raw.lower() not in {item.value for item in AnswerType}:
        raise ValidationError("Field 'answer_type' must be 'choice' or 'text'.")
    return AnswerType(raw.lower())


def _presentation(raw) -> BetPresentation:
    if raw is None:
        return BetPresentation.RADIO
    if not isinstance(raw, str) or raw.lower() not in {item.value for item in BetPresentation}:
        raise ValidationError("Field 'presentation' must be 'radio' or 'dropdown'.")
    return BetPresentation(raw.lower())

"""Behavior that depends on a Pool's deadline or a Bet's Resolution."""

from abc import ABC, abstractmethod
from collections.abc import Callable
from enum import Enum

from shared.errors import ConflictError, ValidationError


class PoolStatus(str, Enum):
    OPEN = "OPEN"
    LOCKED = "LOCKED"
    CLOSED = "CLOSED"
    RESOLVED = "RESOLVED"


class PicksNotRevealed(ConflictError):
    """Every User's Picks were asked for before the Pool's deadline (US16)."""

    def __init__(self) -> None:
        super().__init__("Picks are hidden until the pool's deadline.")


class PoolClosed(ConflictError):
    """The deadline was to move, or close now, after it passed: a Closed Pool never reopens (US45)."""

    def __init__(self) -> None:
        super().__init__("This pool is closed, and a closed pool never reopens.")


class BetClosed(ConflictError):
    """A Bet cannot be edited once it is closed (US50)."""

    def __init__(self) -> None:
        super().__init__("Closed bets cannot be edited.")


class PoolState(ABC):
    @property
    @abstractmethod
    def status(self) -> PoolStatus: ...

    @abstractmethod
    def reveal[T](self, picks: Callable[[], T]) -> T: ...

    @abstractmethod
    def require_bet_creation(self) -> None: ...

    @abstractmethod
    def require_bet_edit(self, changes_structure: bool) -> None:
        """Check whether this phase permits the requested Bet edit (US50, US46)."""

    @abstractmethod
    def require_pick(self) -> None: ...

    @abstractmethod
    def require_pick_withdrawal(self) -> None:
        """A Member withdraws a Pick only while the Pool is open (US56, ADR 0009)."""

    @abstractmethod
    def require_resolution(self) -> None: ...

    @abstractmethod
    def require_join(self) -> None:
        """Join requests and their approval happen only before the deadline (US35)."""

    @abstractmethod
    def require_deadline_change(self) -> None:
        """The deadline moves, or closes now, only before it passes (US45, ADR 0009)."""

    @abstractmethod
    def require_lock_change(self) -> None:
        """The Pick lock is set, moved or cleared only before the deadline (US46, ADR 0009)."""

    @abstractmethod
    def require_lock_now(self) -> None:
        """Lock picks now applies only while the Pool is open (US46, ADR 0009)."""


class OpenPoolState(PoolState):
    status = PoolStatus.OPEN

    def reveal[T](self, picks: Callable[[], T]) -> T:
        raise PicksNotRevealed()

    def require_bet_creation(self) -> None:
        pass

    def require_bet_edit(self, changes_structure: bool) -> None:
        pass

    def require_pick(self) -> None:
        pass

    def require_pick_withdrawal(self) -> None:
        pass

    def require_resolution(self) -> None:
        raise ValidationError("This bet cannot be resolved before the pool deadline.")

    def require_join(self) -> None:
        pass

    def require_deadline_change(self) -> None:
        pass

    def require_lock_change(self) -> None:
        pass

    def require_lock_now(self) -> None:
        pass


class LockedPoolState(PoolState):
    status = PoolStatus.LOCKED

    def reveal[T](self, picks: Callable[[], T]) -> T:
        raise PicksNotRevealed()

    def require_bet_creation(self) -> None:
        raise ValidationError("Bets cannot be added while picks are locked.")

    def require_bet_edit(self, changes_structure: bool) -> None:
        if changes_structure:
            raise ConflictError("Outcomes and answer type cannot be changed while picks are locked.")

    def require_pick(self) -> None:
        raise ValidationError("Picks are locked for this pool.")

    def require_pick_withdrawal(self) -> None:
        raise ConflictError("Picks are locked for this pool.")

    def require_resolution(self) -> None:
        raise ValidationError("This bet cannot be resolved before the pool deadline.")

    def require_join(self) -> None:
        raise ConflictError("Join requests are closed while picks are locked.")

    def require_deadline_change(self) -> None:
        pass

    def require_lock_change(self) -> None:
        pass

    def require_lock_now(self) -> None:
        raise ConflictError("Picks are already locked for this pool.")


class ClosedPoolState(PoolState):
    status = PoolStatus.CLOSED

    def reveal[T](self, picks: Callable[[], T]) -> T:
        return picks()

    def require_bet_creation(self) -> None:
        raise ValidationError("Bets cannot be added after the pool's deadline.")

    def require_bet_edit(self, changes_structure: bool) -> None:
        raise BetClosed()

    def require_pick(self) -> None:
        raise ValidationError("Picks are closed for this pool.")

    def require_pick_withdrawal(self) -> None:
        raise ConflictError("Picks are closed for this pool.")

    def require_resolution(self) -> None:
        pass

    def require_join(self) -> None:
        raise ConflictError("Join requests are closed for this pool.")

    def require_deadline_change(self) -> None:
        raise PoolClosed()

    def require_lock_change(self) -> None:
        raise PoolClosed()

    def require_lock_now(self) -> None:
        raise PoolClosed()


class ResolvedPoolState(ClosedPoolState):
    """A Closed Pool with at least one Bet, where every Bet has a Resolution (US54)."""

    status = PoolStatus.RESOLVED


class BetState(ABC):
    can_delete: bool

    @abstractmethod
    def require_pick(self) -> None: ...

    @abstractmethod
    def require_pick_withdrawal(self) -> None: ...

    @abstractmethod
    def require_resolution(self) -> None: ...

    def require_deletion(self) -> None:
        if not self.can_delete:
            raise ConflictError("This bet is already resolved.")


class UnresolvedBetState(BetState):
    can_delete = True

    def require_pick(self) -> None:
        pass

    def require_pick_withdrawal(self) -> None:
        pass

    def require_resolution(self) -> None:
        pass


class ResolvedBetState(BetState):
    can_delete = False

    def require_pick(self) -> None:
        raise ValidationError("Picks are closed for this bet.")

    def require_pick_withdrawal(self) -> None:
        raise ConflictError("Picks are closed for this bet.")

    def require_resolution(self) -> None:
        raise ConflictError("This bet is already resolved.")


OPEN_POOL = OpenPoolState()
LOCKED_POOL = LockedPoolState()
CLOSED_POOL = ClosedPoolState()
RESOLVED_POOL = ResolvedPoolState()
UNRESOLVED_BET = UnresolvedBetState()
RESOLVED_BET = ResolvedBetState()

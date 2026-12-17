"""What a Pool and each of its Bets allow in each phase (ADR 0016).

`PoolState` keeps the Pool-wide actions; `BetState` the per-Bet ones. Both are derived from a
`Schedule` on every call, never stored.
"""

from abc import ABC, abstractmethod
from enum import Enum

from shared.errors import ConflictError, ValidationError


class PoolStatus(str, Enum):
    OPEN = "OPEN"
    LOCKED = "LOCKED"
    CLOSED = "CLOSED"
    RESOLVED = "RESOLVED"


class PoolClosed(ConflictError):
    """The deadline was to move, or close now, after it passed: a Closed Pool never reopens (US45)."""

    def __init__(self) -> None:
        super().__init__("This pool is closed, and a closed pool never reopens.")


class BetClosed(ConflictError):
    """A Bet cannot be edited once it is closed (US50)."""

    def __init__(self) -> None:
        super().__init__("Closed bets cannot be edited.")


class BetClosedForever(ConflictError):
    """A Bet was to lock or close now after its deadline: a closed Bet never reopens (US47)."""

    def __init__(self) -> None:
        super().__init__("This bet is closed, and a closed bet never reopens.")


class PoolState(ABC):
    @property
    @abstractmethod
    def status(self) -> PoolStatus: ...

    @abstractmethod
    def require_bet_creation(self) -> None: ...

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

    def require_bet_creation(self) -> None:
        pass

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

    def require_bet_creation(self) -> None:
        raise ValidationError("Bets cannot be added while picks are locked.")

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

    def require_bet_creation(self) -> None:
        raise ValidationError("Bets cannot be added after the pool's deadline.")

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


class BetStatus(str, Enum):
    """A Bet's own phase; a resolved Bet is CLOSED (US47)."""

    OPEN = "OPEN"
    LOCKED = "LOCKED"
    CLOSED = "CLOSED"


class BetState(ABC):
    """What a Bet allows in its phase, from its effective Schedule (ADR 0016)."""

    @property
    @abstractmethod
    def status(self) -> BetStatus: ...

    @abstractmethod
    def require_pick(self) -> None:
        """A Member saves a Pick only while the Bet is open (US46, US47)."""

    @abstractmethod
    def require_pick_withdrawal(self) -> None:
        """A Member withdraws a Pick only while the Bet is open (US56, ADR 0009)."""

    @abstractmethod
    def require_resolution(self) -> None:
        """The Decider resolves a Bet once it is closed, and only once."""

    @abstractmethod
    def require_edit(self, changes_structure: bool) -> None:
        """The Creator edits a Bet, and moves its times, until it closes (US50, US47)."""

    @abstractmethod
    def require_lock_now(self) -> None:
        """Lock picks now applies only while the Bet is open (US47)."""

    @abstractmethod
    def require_close_now(self) -> None:
        """Close picking now applies only before the Bet's deadline (US47)."""

    def require_deletion(self) -> None:
        pass


class OpenBetState(BetState):
    status = BetStatus.OPEN

    def require_pick(self) -> None:
        pass

    def require_pick_withdrawal(self) -> None:
        pass

    def require_resolution(self) -> None:
        raise ValidationError("This bet cannot be resolved before its deadline.")

    def require_edit(self, changes_structure: bool) -> None:
        pass

    def require_lock_now(self) -> None:
        pass

    def require_close_now(self) -> None:
        pass


class LockedBetState(BetState):
    status = BetStatus.LOCKED

    def require_pick(self) -> None:
        raise ValidationError("Picks are locked for this bet.")

    def require_pick_withdrawal(self) -> None:
        raise ConflictError("Picks are locked for this bet.")

    def require_resolution(self) -> None:
        raise ValidationError("This bet cannot be resolved before its deadline.")

    def require_edit(self, changes_structure: bool) -> None:
        if changes_structure:
            raise ConflictError("Outcomes and answer type cannot be changed while picks are locked.")

    def require_lock_now(self) -> None:
        raise ConflictError("Picks are already locked for this bet.")

    def require_close_now(self) -> None:
        pass


class ClosedBetState(BetState):
    status = BetStatus.CLOSED

    def require_pick(self) -> None:
        raise ValidationError("Picks are closed for this bet.")

    def require_pick_withdrawal(self) -> None:
        raise ConflictError("Picks are closed for this bet.")

    def require_resolution(self) -> None:
        pass

    def require_edit(self, changes_structure: bool) -> None:
        raise BetClosed()

    def require_lock_now(self) -> None:
        raise BetClosedForever()

    def require_close_now(self) -> None:
        raise BetClosedForever()


class ResolvedBetState(ClosedBetState):
    """A closed Bet with a Resolution: resolved once, and never deleted (US20, US51)."""

    def require_pick_withdrawal(self) -> None:
        raise ConflictError("This bet is already resolved.")

    def require_resolution(self) -> None:
        raise ConflictError("This bet is already resolved.")

    def require_deletion(self) -> None:
        raise ConflictError("This bet is already resolved.")


OPEN_POOL = OpenPoolState()
LOCKED_POOL = LockedPoolState()
CLOSED_POOL = ClosedPoolState()
RESOLVED_POOL = ResolvedPoolState()
OPEN_BET = OpenBetState()
LOCKED_BET = LockedBetState()
CLOSED_BET = ClosedBetState()
RESOLVED_BET = ResolvedBetState()

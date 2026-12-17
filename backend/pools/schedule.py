"""When picking locks and closes: the one time rule behind a Pool's phase (ADR 0016)."""

from dataclasses import dataclass
from datetime import datetime
from enum import Enum


class Phase(Enum):
    OPEN = "open"
    LOCKED = "locked"
    CLOSED = "closed"


@dataclass(frozen=True)
class Schedule:
    """A Pick lock and a deadline, as a Value Object: two Schedules with the same times are equal."""

    lock_at: datetime | None
    deadline: datetime

    def phase(self, now: datetime) -> Phase:
        """The only comparison of these times with `now`."""
        if now >= self.deadline:
            return Phase.CLOSED
        if self.lock_at is not None and now >= self.lock_at:
            return Phase.LOCKED
        return Phase.OPEN

    @property
    def effective_lock_at(self) -> datetime:
        """When Picks stop: the lock, or the deadline when it has none or comes first (US47)."""
        return min(self.lock_at or self.deadline, self.deadline)

    def within(self, other: "Schedule") -> "Schedule":
        """This Schedule clamped by `other`: each time is the earlier of the two; a missing lock takes `other`'s."""
        locks = [lock for lock in (self.lock_at, other.lock_at) if lock is not None]
        return Schedule(min(locks, default=None), min(self.deadline, other.deadline))

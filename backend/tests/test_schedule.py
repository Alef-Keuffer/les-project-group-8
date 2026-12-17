"""`Schedule` holds the only time rule behind a Pool's phase (ADR 0016, #629)."""

from datetime import UTC, datetime, timedelta

import pytest

from pools.schedule import Phase, Schedule

LOCK = datetime(2026, 1, 1, 12, tzinfo=UTC)
DEADLINE = LOCK + timedelta(hours=1)
EARLIER = LOCK - timedelta(hours=1)
SECOND = timedelta(seconds=1)


@pytest.mark.parametrize(
    ("now", "phase"),
    [
        (LOCK - SECOND, Phase.OPEN),
        (LOCK, Phase.LOCKED),
        (LOCK + SECOND, Phase.LOCKED),
        (DEADLINE - SECOND, Phase.LOCKED),
        (DEADLINE, Phase.CLOSED),
        (DEADLINE + SECOND, Phase.CLOSED),
    ],
)
def test_phase_with_a_lock(now, phase):
    assert Schedule(LOCK, DEADLINE).phase(now) is phase


@pytest.mark.parametrize(
    ("now", "phase"),
    [(DEADLINE - SECOND, Phase.OPEN), (DEADLINE, Phase.CLOSED), (DEADLINE + SECOND, Phase.CLOSED)],
)
def test_phase_without_a_lock(now, phase):
    assert Schedule(None, DEADLINE).phase(now) is phase


@pytest.mark.parametrize(
    ("own", "other", "clamped"),
    [
        (Schedule(None, DEADLINE), Schedule(None, DEADLINE), Schedule(None, DEADLINE)),
        (Schedule(None, DEADLINE), Schedule(LOCK, DEADLINE), Schedule(LOCK, DEADLINE)),
        (Schedule(LOCK, DEADLINE), Schedule(None, DEADLINE), Schedule(LOCK, DEADLINE)),
        (Schedule(EARLIER, DEADLINE), Schedule(LOCK, DEADLINE), Schedule(EARLIER, DEADLINE)),
        (Schedule(LOCK, DEADLINE), Schedule(EARLIER, DEADLINE), Schedule(EARLIER, DEADLINE)),
        (Schedule(None, LOCK), Schedule(None, DEADLINE), Schedule(None, LOCK)),
        (Schedule(None, DEADLINE), Schedule(None, LOCK), Schedule(None, LOCK)),
        (Schedule(LOCK, DEADLINE), Schedule(None, LOCK), Schedule(LOCK, LOCK)),
    ],
)
def test_within_takes_the_earlier_of_each_time(own, other, clamped):
    assert own.within(other) == clamped


def test_within_composes():
    pool, bet, override = Schedule(None, DEADLINE), Schedule(LOCK, DEADLINE), Schedule(EARLIER, DEADLINE)

    assert bet.within(pool).within(override) == bet.within(pool.within(override))


def test_a_schedule_is_immutable():
    with pytest.raises(AttributeError):
        Schedule(LOCK, DEADLINE).deadline = EARLIER


@pytest.mark.parametrize(
    ("schedule", "effective_lock_at"),
    [
        (Schedule(LOCK, DEADLINE), LOCK),
        (Schedule(None, DEADLINE), DEADLINE),
        # A Bet's own lock stays as set when its Pool's deadline moves earlier (US47).
        (Schedule(DEADLINE, LOCK), LOCK),
    ],
)
def test_effective_lock_at_is_the_earlier_of_the_lock_and_the_deadline(schedule, effective_lock_at):
    assert schedule.effective_lock_at == effective_lock_at

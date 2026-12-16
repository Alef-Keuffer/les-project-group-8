"""The list of Pools on home: which Pools, by scope, status, role and name (US39, US40)."""

import re
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from enum import Enum

from shared.errors import ValidationError

from .models import Pool
from .states import PoolStatus

MAX_POOL_NAME_SEARCH = 100


class Scope(str, Enum):
    MINE = "mine"
    EXPLORE = "explore"


class StatusFilter(str, Enum):
    OPEN = "open"
    CLOSED = "closed"
    ALL = "all"


class RoleFilter(str, Enum):
    ALL = "all"
    CREATED = "created"
    JOINED = "joined"


@dataclass(frozen=True)
class PoolListItem:
    """A Pool as the list shows it: no Bets, only counts (grilling Q14, US54)."""

    pool: Pool
    bet_count: int
    unresolved_bet_count: int = 0

    def status(self, now: datetime) -> PoolStatus:
        if not self.pool.is_past_deadline(now):
            return PoolStatus.OPEN
        if self.bet_count > 0 and self.unresolved_bet_count == 0:
            return PoolStatus.RESOLVED
        return PoolStatus.CLOSED

    def awaiting_resolution_count(self, now: datetime) -> int:
        """How many Bets are closed and unresolved (US54); 0 while open."""
        if not self.pool.is_past_deadline(now):
            return 0
        return self.unresolved_bet_count


@dataclass(frozen=True)
class PoolSearch:
    """A Pool name search: case-insensitive "contains", or a POSIX regex when `regex` is on (US40)."""

    text: str
    regex: bool = False

    def matches(self, name: str) -> bool:
        """Whether `name` matches, for the in-memory fake; the real read matches in Postgres.

        Python's re stands in for the POSIX dialect, so it raises re.error where Postgres would refuse."""
        if self.regex:
            return re.search(self.text, name, re.IGNORECASE) is not None
        return self.text.casefold() in name.casefold()


@dataclass(frozen=True)
class PoolQuery:
    """Mine: the Pools the viewer created or is a Member of. Explore: the listed Pools."""

    scope: Scope = Scope.EXPLORE
    status: StatusFilter = StatusFilter.ALL
    role: RoleFilter = RoleFilter.ALL
    search: PoolSearch | None = None

    def matches(self, pool: Pool, viewer_id: str | None, now: datetime) -> bool:
        return self._status_matches(pool, now) and self._role_matches(pool, viewer_id)

    def _status_matches(self, pool: Pool, now: datetime) -> bool:
        # Closed means past the deadline, including Resolved Pools (US39, US54).
        if self.status is StatusFilter.ALL:
            return True
        closed = pool.is_past_deadline(now)
        return closed == (self.status is StatusFilter.CLOSED)

    def _role_matches(self, pool: Pool, viewer_id: str | None) -> bool:
        if self.role is RoleFilter.ALL:
            return True
        created = pool.creator.id == viewer_id
        return created == (self.role is RoleFilter.CREATED)


def parse_pool_query(args: Mapping[str, str]) -> PoolQuery:
    query = PoolQuery(
        scope=_choice(args, "scope", Scope, Scope.EXPLORE),
        status=_choice(args, "status", StatusFilter, StatusFilter.ALL),
        role=_choice(args, "role", RoleFilter, RoleFilter.ALL),
        search=_search(args),
    )
    if query.scope is not Scope.MINE and "role" in args:
        raise ValidationError("Query parameter 'role' needs scope 'mine'.")
    return query


def _search(args: Mapping[str, str]) -> PoolSearch | None:
    raw = args.get("name", "")
    if len(raw) > MAX_POOL_NAME_SEARCH:
        raise ValidationError(f"Search must be at most {MAX_POOL_NAME_SEARCH} characters.")
    regex = _flag(args, "regex")
    text = raw.strip()
    if not text:
        return None
    # A regex's validity is Postgres's to judge (POSIX ARE, not Python's re); the service maps a refusal to 400.
    return PoolSearch(text, regex)


def _flag(args: Mapping[str, str], name: str) -> bool:
    raw = args.get(name)
    if raw is None:
        return False
    if raw == "true":
        return True
    if raw == "false":
        return False
    raise ValidationError(f"Query parameter '{name}' must be 'true' or 'false'.")


def _choice[E: Enum](args: Mapping[str, str], name: str, kind: type[E], default: E) -> E:
    raw = args.get(name)
    if raw is None:
        return default
    try:
        return kind(raw)
    except ValueError:
        values = [f"'{item.value}'" for item in kind]
        raise ValidationError(f"Query parameter '{name}' must be {', '.join(values[:-1])} or {values[-1]}.")

"""Unit tests for SupabasePoolRepository query shape and row mapping."""

from datetime import datetime, timezone
from types import SimpleNamespace

from pools.models import MembershipStatus, PoolChanges, UserSummary
from pools.repository import SupabasePoolRepository, _to_list_item, _to_membership


class _FakeQuery:
    def __init__(self, table: str, calls: list[tuple], data: list[dict]):
        self._table = table
        self._calls = calls
        self._data = data

    def select(self, columns: str):
        self._calls.append(("select", self._table, columns))
        return self

    def eq(self, column: str, value):
        self._calls.append(("eq", self._table, column, value))
        return self

    def gt(self, column: str, value):
        self._calls.append(("gt", self._table, column, value))
        return self

    def gte(self, column: str, value):
        self._calls.append(("gte", self._table, column, value))
        return self

    def or_(self, filters: str):
        self._calls.append(("or_", self._table, filters))
        return self

    def update(self, values: dict):
        self._calls.append(("update", self._table, dict(values)))
        return self

    def in_(self, column: str, values: list[str]):
        self._calls.append(("in_", self._table, column, list(values)))
        return self

    def order(self, column: str, *, desc: bool = False):
        self._calls.append(("order", self._table, column, desc))
        return self

    def execute(self):
        self._calls.append(("execute", self._table))
        return SimpleNamespace(data=self._data)


class _FakeSupabaseClient:
    def __init__(self, responses: dict[str, list[dict]] | None = None):
        self._responses = responses or {}
        self.calls: list[tuple] = []

    def table(self, name: str) -> _FakeQuery:
        self.calls.append(("table", name))
        return _FakeQuery(name, self.calls, self._responses.get(name, []))


def _pool_row(
    *,
    memberships: list[dict] | None = None,
    bet_count: int = 2,
    resolved_count: int = 0,
) -> dict:
    row = {
        "id": "pool-1",
        "name": "World Cup",
        "description": "Group stage picks",
        "deadline": "2030-06-01T12:00:00+00:00",
        "created_at": "2026-12-05T10:00:00+00:00",
        "listed": True,
        "creator": {"id": "user-1", "name": "Ana"},
        "bets": [{"resolved": True}] * resolved_count + [{"resolved": False}] * (bet_count - resolved_count),
    }
    if memberships is not None:
        row["memberships"] = memberships
    return row


def test_list_pools_logged_out_explore_skips_decider_and_memberships():
    db = _FakeSupabaseClient({"pools": [_pool_row()]})
    repo = SupabasePoolRepository(db)

    items = repo.list_pools()

    assert len(items) == 1
    assert items[0].bet_count == 2
    assert items[0].pool.decider == UserSummary(id="user-1", name="Ana")
    assert items[0].pool.memberships == ()
    select_call = next(call for call in db.calls if call[0] == "select")
    columns = select_call[2]
    assert "decider" not in columns
    assert "memberships" not in columns
    assert db.calls == [
        ("table", "pools"),
        ("select", "pools", columns),
        ("eq", "pools", "listed", True),
        ("order", "pools", "created_at", True),
        ("execute", "pools"),
    ]


def test_list_pools_logged_in_explore_filters_embedded_membership_to_viewer():
    row = _pool_row(
        memberships=[{"status": "requested", "created_at": "2026-12-05T11:00:00+00:00", "user_id": "viewer-1"}]
    )
    db = _FakeSupabaseClient({"pools": [row]})
    repo = SupabasePoolRepository(db)

    items = repo.list_pools(viewer_id="viewer-1")

    assert len(items) == 1
    assert items[0].pool.membership_of("viewer-1") == MembershipStatus.REQUESTED
    select_call = next(call for call in db.calls if call[0] == "select")
    columns = select_call[2]
    assert "decider" not in columns
    assert "memberships(status, created_at, user_id)" in columns
    assert "memberships_user_id_fkey" not in columns
    assert db.calls == [
        ("table", "pools"),
        ("select", "pools", columns),
        ("eq", "pools", "listed", True),
        ("eq", "pools", "memberships.user_id", "viewer-1"),
        ("order", "pools", "created_at", True),
        ("execute", "pools"),
    ]


def test_list_pools_mine_filters_by_member_pool_ids_and_viewer_membership():
    row = _pool_row(
        memberships=[{"status": "member", "created_at": "2026-12-05T11:00:00+00:00", "user_id": "viewer-1"}]
    )
    db = _FakeSupabaseClient(
        {
            "memberships": [{"pool_id": "pool-1"}, {"pool_id": "pool-2"}],
            "pools": [row],
        }
    )
    repo = SupabasePoolRepository(db)

    items = repo.list_pools(member_id="viewer-1", viewer_id="viewer-1")

    assert len(items) == 1
    assert items[0].pool.membership_of("viewer-1") == MembershipStatus.MEMBER
    pools_select = next(call for call in db.calls if call[:2] == ("select", "pools"))
    assert db.calls == [
        ("table", "memberships"),
        ("select", "memberships", "pool_id"),
        ("eq", "memberships", "user_id", "viewer-1"),
        ("eq", "memberships", "status", "member"),
        ("execute", "memberships"),
        ("table", "pools"),
        ("select", "pools", pools_select[2]),
        ("in_", "pools", "id", ["pool-1", "pool-2"]),
        ("eq", "pools", "memberships.user_id", "viewer-1"),
        ("order", "pools", "created_at", True),
        ("execute", "pools"),
    ]


def test_list_pools_mine_returns_empty_without_querying_pools_when_no_memberships():
    db = _FakeSupabaseClient({"memberships": []})
    repo = SupabasePoolRepository(db)

    items = repo.list_pools(member_id="viewer-1", viewer_id="viewer-1")

    assert items == []
    assert db.calls == [
        ("table", "memberships"),
        ("select", "memberships", "pool_id"),
        ("eq", "memberships", "user_id", "viewer-1"),
        ("eq", "memberships", "status", "member"),
        ("execute", "memberships"),
    ]


def test_to_list_item_maps_creator_as_decider_and_handles_both_membership_shapes():
    row = _pool_row(
        memberships=[{"status": "requested", "created_at": "2026-12-05T11:00:00+00:00", "user_id": "viewer-1"}],
        bet_count=3,
        resolved_count=1,
    )

    item = _to_list_item(row)

    assert item.bet_count == 3
    assert item.unresolved_bet_count == 2
    assert item.pool.creator == UserSummary(id="user-1", name="Ana")
    assert item.pool.decider == item.pool.creator
    assert item.pool.memberships[0].user == UserSummary(id="viewer-1", name="")
    assert item.pool.membership_of("viewer-1") == MembershipStatus.REQUESTED

    joined = _to_membership(
        {
            "status": "member",
            "created_at": "2026-12-05T11:00:00+00:00",
            "user": {"id": "user-2", "name": "Bruno"},
        }
    )
    assert joined.user == UserSummary(id="user-2", name="Bruno")
    assert joined.status == MembershipStatus.MEMBER


def test_update_pool_details_without_deadline_skips_deadline_guard():
    row = _pool_row(memberships=[])
    row["decider"] = {"id": "user-1", "name": "Ana"}
    row["bets"] = []
    db = _FakeSupabaseClient({"pools": [row]})
    repo = SupabasePoolRepository(db)
    now = datetime(2030, 7, 1, tzinfo=timezone.utc)

    saved = repo.update_pool("pool-1", PoolChanges(name="New Name", description="", listed=False), now)

    assert saved is not None
    assert not any(call[0] == "gt" for call in db.calls)
    update_call = next(call for call in db.calls if call[0] == "update")
    assert update_call == ("update", "pools", {"name": "New Name", "description": "", "listed": False})


def test_update_pool_with_deadline_guards_against_closed_pool():
    db = _FakeSupabaseClient({"pools": []})
    repo = SupabasePoolRepository(db)
    now = datetime(2030, 5, 1, tzinfo=timezone.utc)
    new_deadline = datetime(2030, 6, 15, tzinfo=timezone.utc)

    saved = repo.update_pool("pool-1", PoolChanges(name="New Name", deadline=new_deadline), now)

    assert saved is None
    assert ("gt", "pools", "deadline", now.isoformat()) in db.calls
    assert ("or_", "pools", f"lock_at.is.null,lock_at.lte.{new_deadline.isoformat()}") in db.calls
    update_call = next(call for call in db.calls if call[0] == "update")
    assert update_call == ("update", "pools", {"name": "New Name", "deadline": new_deadline.isoformat()})


def test_update_pool_with_lock_at_guards_against_closed_pool():
    row = _pool_row(memberships=[])
    row["decider"] = {"id": "user-1", "name": "Ana"}
    row["bets"] = []
    row["lock_at"] = "2030-05-15T12:00:00+00:00"
    db = _FakeSupabaseClient({"pools": [row]})
    repo = SupabasePoolRepository(db)
    now = datetime(2030, 5, 1, tzinfo=timezone.utc)
    lock_at = datetime(2030, 5, 15, 12, 0, tzinfo=timezone.utc)

    saved = repo.update_pool("pool-1", PoolChanges(lock_at=lock_at), now)

    assert saved is not None
    assert saved.lock_at == lock_at
    assert ("gt", "pools", "deadline", now.isoformat()) in db.calls
    assert ("gte", "pools", "deadline", lock_at.isoformat()) in db.calls
    update_call = next(call for call in db.calls if call[0] == "update")
    assert update_call == ("update", "pools", {"lock_at": lock_at.isoformat()})


def test_update_pool_lock_now_guards_against_already_locked_pool():
    db = _FakeSupabaseClient({"pools": []})
    repo = SupabasePoolRepository(db)
    now = datetime(2030, 5, 1, tzinfo=timezone.utc)

    saved = repo.update_pool("pool-1", PoolChanges(lock_at=now, require_unlocked=True), now)

    assert saved is None
    assert ("gt", "pools", "deadline", now.isoformat()) in db.calls
    assert ("or_", "pools", f"lock_at.is.null,lock_at.gt.{now.isoformat()}") in db.calls
    assert ("gte", "pools", "deadline", now.isoformat()) in db.calls


def test_update_pool_clearing_lock_at_writes_null_and_guards_against_closed_pool():
    row = _pool_row(memberships=[])
    row["decider"] = {"id": "user-1", "name": "Ana"}
    row["bets"] = []
    row["lock_at"] = None
    db = _FakeSupabaseClient({"pools": [row]})
    repo = SupabasePoolRepository(db)
    now = datetime(2030, 5, 1, tzinfo=timezone.utc)

    saved = repo.update_pool("pool-1", PoolChanges(lock_at=None), now)

    assert saved is not None
    assert saved.lock_at is None
    assert ("gt", "pools", "deadline", now.isoformat()) in db.calls
    update_call = next(call for call in db.calls if call[0] == "update")
    assert update_call == ("update", "pools", {"lock_at": None})


def test_approve_all_join_requests_updates_only_requested_and_sorts_oldest_first():
    later = {
        "status": "member",
        "created_at": "2026-12-05T12:00:00+00:00",
        "user": {"id": "user-3", "name": "Carla"},
    }
    earlier = {
        "status": "member",
        "created_at": "2026-12-05T11:00:00+00:00",
        "user": {"id": "user-2", "name": "Bruno"},
    }
    db = _FakeSupabaseClient({"memberships": [later, earlier]})
    repo = SupabasePoolRepository(db)

    approved = repo.approve_all_join_requests("pool-1")

    assert [item.user.id for item in approved] == ["user-2", "user-3"]
    assert all(item.status == MembershipStatus.MEMBER for item in approved)
    select_call = next(call for call in db.calls if call[0] == "select")
    assert db.calls == [
        ("table", "memberships"),
        ("update", "memberships", {"status": "member"}),
        ("eq", "memberships", "pool_id", "pool-1"),
        ("eq", "memberships", "status", "requested"),
        ("select", "memberships", select_call[2]),
        ("execute", "memberships"),
    ]

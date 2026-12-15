"""Unit tests for SupabaseUserRepository name search query shape and row mapping."""

from types import SimpleNamespace

from users.repository import SupabaseUserRepository, _contains_pattern
from users.service import UserService


class _FakeQuery:
    def __init__(self, table: str, calls: list[tuple], data: list[dict]):
        self._table = table
        self._calls = calls
        self._data = data

    def select(self, columns: str):
        self._calls.append(("select", self._table, columns))
        return self

    def filter(self, column: str, operator: str, criteria: str):
        self._calls.append(("filter", self._table, column, operator, criteria))
        return self

    def order(self, column: str, *, desc: bool = False):
        self._calls.append(("order", self._table, column, desc))
        return self

    def limit(self, size: int):
        self._calls.append(("limit", self._table, size))
        return self

    def execute(self):
        self._calls.append(("execute", self._table))
        return SimpleNamespace(data=self._data)


class _FakeSupabaseClient:
    def __init__(self, rows: list[dict]):
        self._rows = rows
        self.calls: list[tuple] = []

    def table(self, name: str):
        self.calls.append(("table", name))
        return _FakeQuery(name, self.calls, self._rows)


def test_search_by_name_queries_an_escaped_case_insensitive_contains_with_a_limit():
    db = _FakeSupabaseClient([{"id": "user-1", "name": "Alef"}])
    repo = SupabaseUserRepository(db)

    users = repo.search_by_name("al", limit=10)

    assert [(user.id, user.name) for user in users] == [("user-1", "Alef")]
    assert db.calls == [
        ("table", "users"),
        ("select", "users", "id, name"),
        ("filter", "users", "name", "ilike", "%al%"),
        ("order", "users", "name", False),
        ("order", "users", "id", False),
        ("limit", "users", 10),
        ("execute", "users"),
    ]


def test_contains_pattern_keeps_like_wildcards_literal():
    assert _contains_pattern(r"50%_a\b") == r"%50\%\_a\\b%"


def test_user_service_refuses_a_short_search_before_calling_the_repository():
    class NeverCalled:
        def search_by_name(self, text, limit):
            raise AssertionError("the repository must not be called")

    service = UserService(NeverCalled())

    for name in (None, "", "a", " a "):
        try:
            service.search_users(name)
        except Exception as error:
            assert str(error) == "Search must be at least 2 characters."
        else:
            raise AssertionError("the short search was not refused")

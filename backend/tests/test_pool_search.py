"""Unit tests for the name-search rules used by the fake repository and the SQL pattern (US40)."""

from pools.listing import PoolSearch, parse_pool_query
from pools.repository import _literal_pattern


def test_literal_pattern_escapes_every_posix_metacharacter():
    assert _literal_pattern(r"a.b*c+d?e|f(g)h[i]j{k}l^m$n\o") == (
        r"a\.b\*c\+d\?e\|f\(g\)h\[i\]j\{k\}l\^m\$n\\o"
    )


def test_search_matches_literally_or_as_a_case_insensitive_regex():
    assert PoolSearch("cup").matches("World Cup")
    assert not PoolSearch("a.b").matches("Literal axb")
    assert PoolSearch("a.b").matches("Literal a.b")
    assert PoolSearch("^world", regex=True).matches("World Cup")
    assert not PoolSearch("^world").matches("World Cup")


def test_a_regex_only_postgres_understands_is_passed_on_not_refused():
    # \m (start of a word) is POSIX ARE syntax that Python's re rejects; Postgres decides validity.
    query = parse_pool_query({"name": r"\mcup", "regex": "true"})

    assert query.search == PoolSearch(r"\mcup", regex=True)

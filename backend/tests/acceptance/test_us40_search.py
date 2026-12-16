"""US40: Search Pools by name, with an optional regex mode."""

from datetime import datetime, timedelta, timezone

import pytest

from tests.acceptance.steps import create_pool, sign_in


@pytest.fixture
def pools(client, user_repo, pool_repo):
    """Ana created "World Cup", "Euro", literal-search Pools and a "Golf" Pool whose description says cup;
    Bruno created an unlisted "Secret World Cup" that Ana cannot read."""
    ana, ana_headers = sign_in(user_repo, name="Ana")
    _, bruno_headers = sign_in(user_repo, name="Bruno")
    create_pool(client, ana_headers, name="World Cup", listed=True)
    create_pool(client, ana_headers, name="Euro", listed=True)
    create_pool(client, ana_headers, name="Literal a.b", listed=True)
    create_pool(client, ana_headers, name="Literal axb", listed=True)
    create_pool(client, ana_headers, name="50%_off", listed=True)
    create_pool(client, ana_headers, name="Golf", description="A cup event.", listed=True)
    create_pool(client, bruno_headers, name="Secret World Cup", listed=False)
    return ana, ana_headers, bruno_headers, pool_repo


def names(client, params, headers=None):
    response = client.get("/api/pools", query_string=params, headers=headers or {})
    assert response.status_code == 200, response.get_json()
    return [pool["name"] for pool in response.get_json()]


def close(pool_repo, name):
    """Moves the Pool `name` past its deadline (the list's Closed filter)."""
    pool = next(pool for pool in pool_repo.pools if pool.name == name)
    pool.deadline = datetime.now(timezone.utc) - timedelta(seconds=1)


def test_search_by_name_contains_case_insensitively_and_combines_with_tab_and_filters(client, pools):
    # 40.1 Given Pools "World Cup" and "Euro", When I search "cup"
    _, headers, _, _ = pools

    # Then I see "World Cup" only, with the tab and status and role filters I have on
    assert names(client, {"name": "cup"}, headers) == ["World Cup"]
    assert names(client, {"scope": "mine", "name": "cUp", "status": "open", "role": "created"}, headers) == [
        "World Cup"
    ]
    assert names(client, {"scope": "mine", "name": "cup", "role": "joined"}, headers) == []
    assert names(client, {"scope": "explore", "name": "cup"}, None) == ["World Cup"]


def test_search_is_combined_with_the_status_filter(client, pools):
    # 40.1 Given a closed Pool whose name matches
    _, headers, _, pool_repo = pools
    close(pool_repo, "Euro")

    # Then the status filter narrows the search results
    assert names(client, {"name": "euro", "status": "closed"}, headers) == ["Euro"]
    assert names(client, {"name": "euro", "status": "open"}, headers) == []


def test_search_matches_the_name_only_not_the_description_or_creator(client, pools):
    # 40.1 Given a Pool named "Golf" with "cup" in its description
    _, headers, _, _ = pools

    # Then a name search finds it by name only, never by description
    assert names(client, {"name": "golf"}, headers) == ["Golf"]
    assert names(client, {"name": "A cup event", "scope": "mine"}, headers) == []


def test_literal_mode_takes_special_characters_literally(client, pools):
    # 40.2 Given regex mode is off, When I search "a.b"
    _, headers, _, _ = pools

    # Then the dot matches only the literal dot
    assert names(client, {"name": "a.b", "regex": "false"}, headers) == ["Literal a.b"]
    assert names(client, {"name": "."}, headers) == ["Literal a.b"]
    assert names(client, {"name": "50%_off"}, headers) == ["50%_off"]


def test_regex_mode_matches_a_case_insensitive_posix_regex(client, pools):
    # 40.3 Given regex mode is on, When I search "^world"
    _, headers, _, _ = pools

    # Then the name is matched as a case-insensitive POSIX regex
    assert names(client, {"name": "^world", "regex": "true"}, headers) == ["World Cup"]
    assert names(client, {"name": "^WORLD", "regex": "true"}, headers) == ["World Cup"]
    assert names(client, {"name": "^(World|Euro)", "regex": "true"}, headers) == ["Euro", "World Cup"]


def test_an_invalid_pattern_is_refused_only_in_regex_mode(client, pools):
    # 40.4 Given regex mode is on, When I search "("
    _, headers, _, _ = pools

    # Then I see "Invalid search pattern"
    response = client.get("/api/pools", query_string={"name": "(", "regex": "true"}, headers=headers)

    assert (response.status_code, response.get_json()) == (400, {"error": "Invalid search pattern"})

    # And the same search is a harmless literal when regex mode is off
    assert names(client, {"name": "(", "regex": "false"}, headers) == []


def test_search_longer_than_100_characters_is_refused(client, pools):
    # 40.5 Given any mode, When I search 101 characters
    _, headers, _, _ = pools

    # Then the search is refused with a message
    response = client.get("/api/pools", query_string={"name": "x" * 101}, headers=headers)

    assert (response.status_code, response.get_json()) == (400, {"error": "Search must be at most 100 characters."})

    # And 100 characters are still accepted
    assert names(client, {"name": "x" * 100}, headers) == []


def test_a_bad_regex_flag_is_refused(client, pools):
    # Given a search with regex set to something other than true or false
    _, headers, _, _ = pools

    # When the list is requested
    response = client.get("/api/pools", query_string={"name": "cup", "regex": "yes"}, headers=headers)

    # Then it is refused with 400
    assert (response.status_code, response.get_json()) == (
        400,
        {"error": "Query parameter 'regex' must be 'true' or 'false'."},
    )


def test_a_pattern_the_database_rejects_is_refused_with_400(client, pools, pool_repo, monkeypatch):
    # Given Postgres rejects the pattern
    _, headers, _, _ = pools
    monkeypatch.setattr(pool_repo, "list_pools", lambda **_: None)

    # When the list is requested with that regex
    response = client.get("/api/pools", query_string={"name": "(?P<x>cup)", "regex": "true"}, headers=headers)

    # Then the service refuses it with 400
    assert (response.status_code, response.get_json()) == (400, {"error": "Invalid search pattern"})


def test_unreadable_pools_never_appear_in_the_results(client, pools):
    # 40.6 Given an unlisted Pool Ana is not a Member of
    _, ana_headers, bruno_headers, _ = pools

    # Then searching its name never shows it to her, in Explore or My Pools
    assert names(client, {"name": "secret"}, None) == []
    assert names(client, {"name": "secret", "scope": "explore"}, ana_headers) == []
    assert names(client, {"name": "secret", "scope": "mine"}, ana_headers) == []

    # And its own Creator, who is a Member, still finds it
    assert names(client, {"name": "secret", "scope": "mine"}, bruno_headers) == ["Secret World Cup"]

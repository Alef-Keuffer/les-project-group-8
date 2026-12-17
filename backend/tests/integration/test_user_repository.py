"""PostgresUserRepository against the local Supabase Postgres (ADR 0012). Writes are checked
from a separate connection, so a test only passes once the repository's change is committed."""

import uuid

import pytest

from tests.integration.conftest import saved_user
from users.models import User
from users.repository import PostgresUserRepository


@pytest.fixture
def repo(conn):
    return PostgresUserRepository(lambda: conn)


def test_get_returns_the_user_the_sign_up_trigger_created(repo, make_account):
    user_id = make_account("Ana")

    assert repo.get(user_id) == User(id=user_id, name="Ana", confirm_before_resolution=True)


def test_get_returns_none_for_an_unknown_id(repo):
    assert repo.get(str(uuid.uuid4())) is None


def test_update_changes_only_the_name_when_only_the_name_is_given(repo, conn, observer, make_account):
    user_id = make_account("Ana")

    updated = repo.update(user_id, name="Ana Maria")
    conn.commit()

    assert updated == User(id=user_id, name="Ana Maria", confirm_before_resolution=True)
    assert saved_user(observer, user_id) == ("Ana Maria", True)


def test_update_changes_only_the_preference_when_only_it_is_given(repo, conn, observer, make_account):
    user_id = make_account("Ana")

    updated = repo.update(user_id, confirm_before_resolution=False)
    conn.commit()

    assert updated == User(id=user_id, name="Ana", confirm_before_resolution=False)
    assert saved_user(observer, user_id) == ("Ana", False)


def test_update_changes_both_fields_together(repo, conn, observer, make_account):
    user_id = make_account("Ana")

    repo.update(user_id, name="Bia", confirm_before_resolution=False)
    conn.commit()

    assert saved_user(observer, user_id) == ("Bia", False)


def test_update_is_not_visible_to_others_until_committed(repo, conn, observer, make_account):
    user_id = make_account("Ana")

    repo.update(user_id, name="Bia")
    assert saved_user(observer, user_id) == ("Ana", True)
    conn.rollback()

    assert saved_user(observer, user_id) == ("Ana", True)


def test_update_returns_none_for_an_unknown_id(repo):
    assert repo.update(str(uuid.uuid4()), name="Nobody") is None


def test_search_by_name_finds_names_containing_the_text_ignoring_case(repo, make_account):
    token = uuid.uuid4().hex[:12]
    alef = make_account(f"Alef {token}")
    make_account(f"Bruno {token[::-1]}")

    found = repo.search_by_name(token.upper())

    assert found == [User(id=alef, name=f"Alef {token}", confirm_before_resolution=True)]


def test_search_by_name_treats_wildcard_and_regex_characters_literally(repo, make_account):
    token = uuid.uuid4().hex[:12]
    literal = make_account(f"{token} 50%_a*b?[c]")
    make_account(f"{token} 50xya-b-c")

    found = repo.search_by_name(f"{token} 50%_a*b?[c]")

    assert [user.id for user in found] == [literal]


def test_search_by_name_orders_by_name_ignoring_case_then_id_and_caps_at_the_limit(repo, make_account):
    token = uuid.uuid4().hex[:12]
    twins = sorted(make_account(f"{token} Alef") for _ in range(2))
    ana = make_account(f"{token} ana")
    make_account(f"{token} Beta")

    found = repo.search_by_name(token, limit=3)

    assert [user.id for user in found] == [*twins, ana]

"""Every test gets a fresh app wired to in-memory fake repositories (no Supabase needed),
a token verifier that trusts the test signing key and a clock the test can set."""

import pytest

from app import create_app
from shared.auth import TokenVerifier
from tests.ac_markers import pytest_collection_modifyitems  # noqa: F401  (pytest hook)
from tests.acceptance.steps import SIGNING_KEY
from tests.fakes import FakeClock, FakePickRepository, FakePoolRepository, FakeUserRepository


@pytest.fixture
def user_repo():
    return FakeUserRepository()


@pytest.fixture
def pool_repo(user_repo):
    return FakePoolRepository(user_repo)


@pytest.fixture
def pick_repo(user_repo, pool_repo):
    return FakePickRepository(user_repo, pool_repo)


@pytest.fixture
def clock():
    return FakeClock()


@pytest.fixture
def client(user_repo, pool_repo, pick_repo, clock):
    app = create_app(
        user_repo=user_repo,
        pool_repo=pool_repo,
        pick_repo=pick_repo,
        token_verifier=TokenVerifier.for_public_key(SIGNING_KEY.public_key()),
        clock=clock,
    )
    app.testing = True
    return app.test_client()

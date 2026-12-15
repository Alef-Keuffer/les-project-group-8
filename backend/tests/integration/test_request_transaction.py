"""Each HTTP request runs in one transaction (ADR 0012): committed before a response under 400 is
sent, rolled back otherwise. Results are read from a separate connection, so only committed rows
count. The pool holds one connection, so a connection that is not released makes the next request
time out."""

import uuid

import pytest
from flask import Flask, jsonify
from psycopg_pool import ConnectionPool

from app import create_app
from shared.auth import TokenVerifier
from shared.db import create_connection_pool, use_request_transaction
from shared.errors import ValidationError, register_error_handlers
from tests.acceptance.steps import (
    SIGNING_KEY,
    bearer,
    create_bet,
    create_pool,
    forged_token,
    pick_payload,
    token_for,
)
from tests.fakes import FakePickRepository, FakePoolRepository, FakeUserRepository
from tests.integration.conftest import saved_user


@pytest.fixture
def pool(database_url):
    pool = ConnectionPool(database_url, kwargs={"prepare_threshold": None}, min_size=1, max_size=1, timeout=2, open=True)
    yield pool
    pool.close()


@pytest.fixture
def probe(observer):
    """A table whose key is checked only at commit, so a duplicate key makes the commit itself fail."""
    observer.execute(
        "CREATE TABLE IF NOT EXISTS transaction_probe (id uuid PRIMARY KEY DEFERRABLE INITIALLY DEFERRED)"
    )
    yield
    observer.execute("DROP TABLE transaction_probe")


def committed(observer, row_id: str) -> bool:
    return observer.execute("SELECT 1 FROM transaction_probe WHERE id = %s", (row_id,)).fetchone() is not None


def checkouts(pool: ConnectionPool) -> int:
    return pool.get_stats().get("requests_num", 0)


@pytest.fixture
def app(pool, probe):
    """A bare app whose routes write a probe row, then answer or fail as the path says."""
    app = Flask(__name__)
    connection = use_request_transaction(app, pool)
    register_error_handlers(app)

    def write(row_id):
        connection().execute("INSERT INTO transaction_probe (id) VALUES (%s)", (row_id,))

    @app.post("/ok/<row_id>")
    def ok(row_id):
        write(row_id)
        return jsonify(saved=row_id), 201

    @app.post("/duplicate/<row_id>")
    def duplicate(row_id):
        write(row_id)
        write(row_id)  # accepted now, refused by the deferred key at commit
        return jsonify(saved=row_id)

    @app.post("/invalid/<row_id>")
    def invalid(row_id):
        write(row_id)
        raise ValidationError("Refused after writing.")

    @app.post("/crash/<row_id>")
    def crash(row_id):
        write(row_id)
        raise RuntimeError("Unexpected failure after writing.")

    @app.get("/no-database")
    def no_database():
        return jsonify(status="ok")

    return app


def new_id() -> str:
    return str(uuid.uuid4())


def test_a_successful_response_is_committed_before_it_is_sent(app, observer):
    row = new_id()

    response = app.test_client().post(f"/ok/{row}")

    assert response.status_code == 201
    assert committed(observer, row)


def test_a_handled_error_after_a_write_rolls_it_back_and_the_next_request_succeeds(app, observer):
    client = app.test_client()
    refused, accepted = new_id(), new_id()

    assert client.post(f"/invalid/{refused}").status_code == 400
    assert client.post(f"/ok/{accepted}").status_code == 201

    assert not committed(observer, refused)
    assert committed(observer, accepted)


def test_an_unhandled_exception_answers_500_and_rolls_back(app, observer):
    client = app.test_client()
    crashed, accepted = new_id(), new_id()

    assert client.post(f"/crash/{crashed}").status_code == 500
    assert client.post(f"/ok/{accepted}").status_code == 201

    assert not committed(observer, crashed)
    assert committed(observer, accepted)


def test_an_exception_that_escapes_flask_is_rolled_back_at_teardown(app, observer):
    # Propagated exceptions skip response processing, so only the teardown fallback can roll back.
    app.config["PROPAGATE_EXCEPTIONS"] = True
    app.error_handler_spec[None][None].pop(Exception)
    client = app.test_client()
    crashed, accepted = new_id(), new_id()

    with pytest.raises(RuntimeError):
        client.post(f"/crash/{crashed}")
    assert client.post(f"/ok/{accepted}").status_code == 201

    assert not committed(observer, crashed)
    assert committed(observer, accepted)


def test_a_failed_commit_answers_500_instead_of_success(app, observer):
    client = app.test_client()
    duplicated, accepted = new_id(), new_id()

    assert client.post(f"/duplicate/{duplicated}").status_code == 500
    assert client.post(f"/ok/{accepted}").status_code == 201

    assert not committed(observer, duplicated)
    assert committed(observer, accepted)


def test_a_request_that_never_touches_the_database_checks_out_no_connection(app, pool):
    before = checkouts(pool)

    assert app.test_client().get("/no-database").status_code == 200

    assert checkouts(pool) == before


# The real app, wired to the users repository on the pool; the other repositories are fakes.


@pytest.fixture
def real_client(pool):
    users = FakeUserRepository()
    pools = FakePoolRepository(users)
    app = create_app(
        pool_repo=pools,
        pick_repo=FakePickRepository(users, pools),
        token_verifier=TokenVerifier.for_public_key(SIGNING_KEY.public_key()),
        db_pool=pool,
    )
    return app.test_client()


def test_renaming_myself_is_committed(real_client, observer, make_account):
    user_id = make_account("Ana")

    response = real_client.patch("/api/me", json={"name": "Bia"}, headers=bearer(token_for(user_id)))

    assert response.status_code == 200
    assert saved_user(observer, user_id) == ("Bia", True)


def test_picking_is_committed(pool, observer, make_account):
    """The real users and picks repositories share the request's transaction; the Pool is a fake
    whose ids are copied into the database for the Pick's foreign keys."""
    user_id = make_account("Ana")
    pools = FakePoolRepository(FakeUserRepository())
    client = create_app(
        pool_repo=pools,
        token_verifier=TokenVerifier.for_public_key(SIGNING_KEY.public_key()),
        db_pool=pool,
    ).test_client()
    headers = bearer(token_for(user_id))
    created = create_pool(client, headers)
    bet = create_bet(client, created["id"], headers)
    observer.execute(
        "INSERT INTO pools (id, name, deadline, creator_id, decider_id) VALUES (%s, 'Cup', now() + interval '1 day', %s, %s)",
        (created["id"], user_id, user_id),
    )
    observer.execute("INSERT INTO bets (id, pool_id, statement) VALUES (%s, %s, 'Who wins?')", (bet["id"], created["id"]))
    outcome_id = bet["options"][0]["id"]
    observer.execute("INSERT INTO outcomes (id, bet_id, label) VALUES (%s, %s, 'Yes')", (outcome_id, bet["id"]))

    response = client.post(
        f"/api/pools/{created['id']}/bets/{bet['id']}/picks", json=pick_payload(outcome_id), headers=headers
    )

    assert response.status_code == 201
    assert observer.execute(
        "SELECT user_id::text, outcome_id::text FROM picks WHERE bet_id = %s", (bet["id"],)
    ).fetchall() == [(user_id, outcome_id)]


def test_health_and_rejected_tokens_check_out_no_connection(real_client, pool, make_account):
    user_id = make_account("Ana")
    before = checkouts(pool)

    assert real_client.get("/api/health").status_code == 200
    assert real_client.get("/api/me", headers=bearer(forged_token(user_id))).status_code == 401
    assert real_client.patch("/api/me", json={"name": "Bia"}).status_code == 401

    assert checkouts(pool) == before


def test_the_production_pool_comes_from_database_url(database_url):
    pool = create_connection_pool()
    try:
        with pool.connection() as conn:
            assert conn.execute("SELECT 1").fetchone() == (1,)
            assert conn.prepare_threshold is None
    finally:
        pool.close()

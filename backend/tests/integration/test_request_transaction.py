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
from shared.db import DirectConnections, create_connection_pool, use_request_transaction
from shared.errors import ValidationError, register_error_handlers
from tests.acceptance.steps import (
    SIGNING_KEY,
    bearer,
    bet_payload,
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

    failed = client.post(f"/duplicate/{duplicated}")
    assert (failed.status_code, failed.get_json()) == (500, {"error": "Internal server error."})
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


# The real app with every real repository, so writes to several tables share one transaction.


@pytest.fixture
def live_client(pool):
    app = create_app(token_verifier=TokenVerifier.for_public_key(SIGNING_KEY.public_key()), db_pool=pool)
    return app.test_client()


@pytest.fixture
def refuse(observer):
    """Makes the database refuse a write to `table` on rows whose `column` is `value`, as a failure
    partway through a request that has already written other rows."""
    observer.execute(
        "CREATE OR REPLACE FUNCTION public.test_refuse_row() RETURNS trigger LANGUAGE plpgsql AS $$"
        " BEGIN"
        "  IF to_jsonb(CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END) ->> TG_ARGV[0] = TG_ARGV[1] THEN"
        "   RAISE EXCEPTION 'Refused by the test';"
        "  END IF;"
        "  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;"
        " END $$"
    )
    triggers = []

    def make(table: str, event: str, column: str, value: str) -> None:
        name = f"test_refuse_{uuid.uuid4().hex}"
        # Values are test constants or uuids, so quoting them in the DDL is safe.
        observer.execute(
            f"CREATE TRIGGER {name} BEFORE {event} ON public.{table} FOR EACH ROW"
            f" EXECUTE FUNCTION public.test_refuse_row('{column}', '{value}')"
        )
        triggers.append((name, table))

    yield make
    for name, table in triggers:
        observer.execute(f"DROP TRIGGER {name} ON public.{table}")


def test_picking_is_committed(live_client, observer, make_account):
    user_id = make_account("Ana")
    headers = bearer(token_for(user_id))
    created = create_pool(live_client, headers)
    bet = create_bet(live_client, created["id"], headers)
    outcome_id = bet["options"][0]["id"]

    response = live_client.post(
        f"/api/pools/{created['id']}/bets/{bet['id']}/picks", json=pick_payload(outcome_id), headers=headers
    )

    assert response.status_code == 201
    assert observer.execute(
        "SELECT user_id::text, outcome_id::text FROM picks WHERE bet_id = %s", (bet["id"],)
    ).fetchall() == [(user_id, outcome_id)]


def saved_bets(observer, pool_id: str) -> list[tuple[str, list[str]]]:
    """(statement, Outcome labels) of each committed Bet in the Pool."""
    return observer.execute(
        "SELECT b.statement, ARRAY(SELECT label FROM outcomes WHERE bet_id = b.id ORDER BY position)"
        " FROM bets b WHERE b.pool_id = %s",
        (pool_id,),
    ).fetchall()


def test_a_bet_whose_outcomes_fail_to_save_leaves_nothing_and_the_next_bet_saves(
    live_client, observer, make_account, refuse
):
    headers = bearer(token_for(make_account("Ana")))
    pool_id = create_pool(live_client, headers)["id"]
    refuse("outcomes", "INSERT", "label", "Refused")

    failed = live_client.post(
        f"/api/pools/{pool_id}/bets", json=bet_payload(statement="Who wins?", options=["Yes", "Refused"]), headers=headers
    )

    assert failed.status_code == 500
    assert saved_bets(observer, pool_id) == []
    create_bet(live_client, pool_id, headers, statement="Who scores?", options=["Yes", "No"])
    assert saved_bets(observer, pool_id) == [("Who scores?", ["Yes", "No"])]


def test_a_bet_edit_whose_new_outcomes_fail_to_save_keeps_the_old_ones_and_the_next_edit_saves(
    live_client, observer, make_account, refuse
):
    headers = bearer(token_for(make_account("Ana")))
    pool_id = create_pool(live_client, headers)["id"]
    bet = create_bet(live_client, pool_id, headers, statement="Who wins?", options=["Yes", "No"])
    refuse("outcomes", "INSERT", "label", "Refused")

    failed = live_client.patch(
        f"/api/bets/{bet['id']}", json={"statement": "Who scores?", "options": ["Maybe", "Refused"]}, headers=headers
    )

    assert failed.status_code == 500
    assert observer.execute(
        "SELECT id::text FROM outcomes WHERE bet_id = %s ORDER BY position", (bet["id"],)
    ).fetchall() == [(option["id"],) for option in bet["options"]]
    edited = live_client.patch(f"/api/bets/{bet['id']}", json={"options": ["Home", "Away"]}, headers=headers)
    assert edited.status_code == 200
    assert saved_bets(observer, pool_id) == [("Who wins?", ["Home", "Away"])]


def test_removing_a_member_whose_picks_fail_to_delete_keeps_both_and_the_next_removal_succeeds(
    live_client, observer, make_account, refuse
):
    ana, bruno, carla = make_account("Ana"), make_account("Bruno"), make_account("Carla")
    headers = bearer(token_for(ana))
    pool_id = create_pool(live_client, headers)["id"]
    bet = create_bet(live_client, pool_id, headers)
    for member in (bruno, carla):
        observer.execute("INSERT INTO memberships (pool_id, user_id, status) VALUES (%s, %s, 'member')", (pool_id, member))
        observer.execute(
            "INSERT INTO picks (bet_id, user_id, outcome_id) VALUES (%s, %s, %s)", (bet["id"], member, bet["options"][0]["id"])
        )
    refuse("picks", "DELETE", "user_id", bruno)

    failed = live_client.delete(f"/api/pools/{pool_id}/members/{bruno}?picks=delete", headers=headers)
    removed = live_client.delete(f"/api/pools/{pool_id}/members/{carla}?picks=delete", headers=headers)

    assert (failed.status_code, removed.status_code) == (500, 204)
    assert set(observer.execute(
        "SELECT user_id::text FROM memberships WHERE pool_id = %s", (pool_id,)
    ).fetchall()) == {(ana,), (bruno,)}
    assert observer.execute("SELECT user_id::text FROM picks WHERE bet_id = %s", (bet["id"],)).fetchall() == [(bruno,)]


def test_a_search_pattern_postgres_refuses_answers_400_and_the_next_request_succeeds(live_client):
    # Given the database refuses a regex partway through the request's transaction
    refused = live_client.get("/api/pools", query_string={"name": "(", "regex": "true"})

    # Then it answers 400, and the aborted transaction does not keep the pool's only connection
    assert (refused.status_code, refused.get_json()) == (400, {"error": "Invalid search pattern"})
    assert live_client.get("/api/pools", query_string={"name": "cup"}).status_code == 200


def test_a_regex_only_postgres_understands_is_searched_not_refused(live_client):
    # Given a regex in POSIX ARE syntax that Python's re rejects (\m is the start of a word)
    response = live_client.get("/api/pools", query_string={"name": r"\mcup", "regex": "true"})

    # Then Postgres runs the search instead of the request being refused
    assert response.status_code == 200, response.get_json()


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


def test_the_worker_opens_and_closes_one_connection_per_request(database_url):
    connections = DirectConnections(database_url)
    first = connections.getconn()
    try:
        assert first.execute("SELECT 1").fetchone() == (1,)
        assert first.prepare_threshold is None
    finally:
        connections.putconn(first)
    second = connections.getconn()
    try:
        assert second.execute("SELECT 1").fetchone() == (1,)
    finally:
        connections.putconn(second)

    assert first is not second
    assert first.closed and second.closed

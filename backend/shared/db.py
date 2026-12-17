"""Database access: connections and the per-request transaction (ADR 0012)."""

import os
from collections.abc import Callable
from typing import TYPE_CHECKING, Any, Protocol

import psycopg
from dotenv import load_dotenv
from flask import Flask, g
from psycopg import Connection, Cursor
from psycopg.pq import TransactionStatus
from psycopg.rows import dict_row

if TYPE_CHECKING:
    from psycopg_pool import ConnectionPool


class ConnectionSource(Protocol):
    """Where a request checks out its connection: a pool or per-request connections."""

    def getconn(self) -> Connection: ...

    def putconn(self, connection: Connection) -> None: ...


def create_connection_pool() -> "ConnectionPool":
    """One pool per worker process, built in create_app (Gunicorn does not preload the app)."""
    from psycopg_pool import ConnectionPool

    load_dotenv()
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL must be set (see backend/.env.example).")
    return ConnectionPool(
        url,
        # Supavisor's transaction mode forbids server-side prepared statements.
        kwargs={"prepare_threshold": None},
        min_size=1,
        max_size=4,
        # Supavisor drops idle connections, e.g. while Render's free service sleeps.
        check=ConnectionPool.check_connection,
        open=True,
    )


class DirectConnections:
    """One connection per request, for Cloudflare Python Workers where threads are unavailable.

    Supavisor's transaction pooler already pools connections, so a Worker only needs a
    connection for the duration of one request. Each request still runs in one transaction
    through `use_request_transaction`, with prepared statements disabled as the pooler requires.
    """

    def __init__(self, url: str):
        self._url = url

    def getconn(self) -> Connection:
        return psycopg.connect(self._url, prepare_threshold=None)

    def putconn(self, connection: Connection) -> None:
        connection.close()


def execute(connection: Connection, query: str, params: tuple = ()) -> Cursor[dict[str, Any]]:
    """Runs `query` on a cursor whose rows are dicts, so repositories read columns by name, not position."""
    return connection.cursor(row_factory=dict_row).execute(query, params)


def use_request_transaction(app: Flask, pool: ConnectionSource) -> Callable[[], Connection]:
    """Runs each request in one transaction; returns the getter repositories call for its connection.

    A connection is checked out on first use only, so requests that never touch the database
    (health checks, rejected tokens) take none. A response under 400 is committed before it is
    sent; anything else is rolled back. A failed commit raises, so Flask answers 500 instead."""

    def connection() -> Connection:
        if "db" not in g:
            g.db = pool.getconn()
        return g.db

    @app.after_request
    def end_transaction(response):
        conn = g.get("db")
        if conn is not None:
            if response.status_code < 400:
                conn.commit()
            else:
                conn.rollback()
        return response

    @app.teardown_request
    def release_connection(_error):
        conn = g.pop("db", None)
        if conn is None:
            return
        try:
            # Fallback when after_request never ran or failed, e.g. an exception propagated.
            if conn.info.transaction_status != TransactionStatus.IDLE:
                conn.rollback()
        finally:
            pool.putconn(conn)

    return connection

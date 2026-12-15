"""Database access: the Psycopg pool and per-request transaction (ADR 0012), and the Supabase
client that the repositories not yet moved to Psycopg still use (#31)."""

import os
from collections.abc import Callable

from dotenv import load_dotenv
from flask import Flask, g
from psycopg import Connection
from psycopg.pq import TransactionStatus
from psycopg_pool import ConnectionPool
from supabase import Client, create_client


def get_supabase_client() -> Client:
    load_dotenv()
    url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_KEY")
    if not url or not key:
        raise RuntimeError("SUPABASE_URL and SUPABASE_KEY must be set (see backend/.env.example).")
    return create_client(url, key)


def create_connection_pool() -> ConnectionPool:
    """One pool per worker process, built in create_app (Gunicorn does not preload the app)."""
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


def use_request_transaction(app: Flask, pool: ConnectionPool) -> Callable[[], Connection]:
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

"""Backend connections to Supabase's REST API and Postgres."""

import os

import psycopg
from dotenv import load_dotenv
from supabase import Client, create_client


def get_supabase_client() -> Client:
    load_dotenv()
    url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_KEY")
    if not url or not key:
        raise RuntimeError("SUPABASE_URL and SUPABASE_KEY must be set (see backend/.env.example).")
    return create_client(url, key)


def connect_to_postgres() -> psycopg.Connection:
    """Open a transaction connection. The caller owns its context and lifetime."""
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL must be set (see backend/.env.example).")
    connection = psycopg.connect(url, prepare_threshold=None)
    connection.isolation_level = psycopg.IsolationLevel.READ_COMMITTED
    return connection

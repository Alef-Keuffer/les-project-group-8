---
status: accepted
---

# Flask reaches Postgres directly, with plain SQL

The backend talks to the Supabase-hosted Postgres over a direct connection
with Psycopg, through Supavisor in transaction mode (`DATABASE_URL`, port
6543), instead of through Supabase's REST API with the Python `supabase`
library. Queries are plain parameterized SQL; there is no ORM. Each HTTP
request runs in one transaction that Flask commits when the response is under
400 and rolls back otherwise. We chose this to get transactions, so writes that
span several rows or repositories (a Bet and its Outcomes, removing a Member
and their Picks) are all-or-nothing instead of cleaned up by deletion, and to
drop the `supabase` library, which pulls in `httpx`, `gotrue`, `postgrest`,
`realtime` and `storage3` and keeps the backend off lighter hosts.

The rule of [ADR 0003](0003-flask-is-the-only-door-to-app-tables.md) stands:
row-level security stays on with no policies, and Flask is the only way into
the app tables. Only Flask's way in changes: it connects as the database owner
role, which bypasses RLS, instead of using the secret API key.

## Considered options

- **Keep the REST API and add SQL functions (`rpc`) for multi-row writes:**
  transactions only where someone remembered to write a function, and the
  `supabase` library stays.
- **An ORM or query builder:** not allowed in this course project.
- **One transaction per repository method:** writes that cross repositories
  would need extra methods or a unit-of-work object.

## Consequences

- Keep application operations in Flask. Do not add database functions exposed
  as RPCs for application logic. Migrations can still define schemas, constraints
  and triggers that enforce data integrity.
- Repositories use the database dependency injected by the application.
  Opening a connection inside a method would put its writes outside the
  request's transaction.
- One transaction does not stop a concurrent request from committing between a
  check and the write that relies on it. Close such a race in the repository,
  in the request's transaction, instead of repeating the check or undoing a
  write after a failure. A conditional `UPDATE` or `DELETE ... WHERE` the
  checked state still holds is enough only when both requests write that same
  row. When they write different tables, for example a Pick insert and a
  Resolution or an Outcome replacement on its Bet, both must lock the same row
  first (`SELECT ... FOR UPDATE` or `FOR SHARE` on the Bet) so one waits for
  the other.
- `DATABASE_URL` holds the database password. Like the secret key before it,
  it lives only in server environments (Render, Cloudflare Workers, local
  `backend/.env`), never in the frontend or in git.
- Supavisor's transaction mode forbids server-side prepared statements, so
  connections set `prepare_threshold=None`.
- A request holds a pooled connection for its whole duration; keep requests
  short and never call outside services inside one.
- A later move to Cloudflare has a Workers entry point (`backend/worker.py`).
  Python Workers serve Flask through their built-in WSGI server, and
  `psycopg[binary]` loads under Pyodide. Workers have no threads, so the Worker
  opens one Psycopg connection per request to Supavisor's transaction pooler
  instead of using `psycopg_pool.ConnectionPool`; Supavisor still pools. PyJWT's
  `PyJWKClient` uses urllib, which cannot make HTTPS requests in Python
  Workers, so the Worker fetches the key set with Workers' `fetch` API. Render
  keeps the pool path. Cloudflare Containers remain an alternative, but they
  need the Workers Paid plan.
- The frontend still uses `@supabase/supabase-js` for sign-up and sessions;
  this decision does not touch Supabase Auth.

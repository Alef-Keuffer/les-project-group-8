# Pooling With Friends

A SvelteKit 3 frontend with TypeScript, Tailwind CSS 4 and Vite, plus a Flask
backend.

The **frontend** is built for and deployed to **Cloudflare Workers**. The
**backend** is a Flask modular monolith backed by Supabase, deployed to
**Render** (`render.yaml`) with a **Cloudflare Workers** entry point
(`backend/worker.py`) ready to deploy. See
[docs/architecture.md](docs/architecture.md) for how it is organized and why.

The [design report](docs/design.md) records domain discovery, models, architecture
and design decisions by iteration.

## Requirements

- Node 22+
- [pnpm](https://pnpm.io/)
- Python 3.13 recommended (the version used by CI and Render)
- [uv](https://docs.astral.sh/uv/) for the Cloudflare Worker deploy
- Docker and the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started), for the end-to-end tests only (`frontend/README.md`)

## Getting started

### Frontend

```bash
cd frontend
pnpm install
cp .env.example .env  # API_URL must match the local flask port
pnpm dev        # http://localhost:5173
```

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env   # then fill in the values below
flask run --port 5001  # http://127.0.0.1:5001/api/health
pytest -v              # acceptance tests; database tests skip without DATABASE_URL
```

| Variable | Value |
| -------- | ----- |
| `JWKS_URL` | The public keys that sign Supabase access tokens: the project URL (Supabase → Project Settings → API) followed by `/auth/v1/.well-known/jwks.json` ([ADR 0001](docs/adr/0001-verify-supabase-tokens-locally.md)). Locally: `http://127.0.0.1:54321/auth/v1/.well-known/jwks.json` |
| `DATABASE_URL` | Postgres connection string through Supavisor in **transaction** mode, port 6543 (Supabase → Connect → Transaction pooler). It holds the database password: server-only, never exposed to the frontend or committed ([ADR 0012](docs/adr/0012-flask-reaches-postgres-directly.md)) |

The app refuses to start if either variable is missing. Flask reads and writes
every table through `DATABASE_URL` with Psycopg and does not use the `supabase`
library, so it needs no Supabase API key. On Render, set both in each service's
Environment tab (`les-backend`, `les-backend-staging`). On Cloudflare Workers,
set `DATABASE_URL` as a Worker secret (dashboard or `wrangler secret put`) and
keep `JWKS_URL` in `backend/wrangler.jsonc`; Worker bindings are not read from
`.env`.

The database tests in `backend/tests/integration` write to the database, so they
run only against the throwaway local Supabase ([ADR 0005](docs/adr/0005-e2e-tests-use-a-throwaway-local-supabase.md))
and refuse any other host. `scripts/local-supabase.sh` starts and migrates it,
as for the e2e specs and in Backend CI. From the repository root:

```bash
scripts/local-supabase.sh start                          # a fresh stack, every migration applied
set -a; eval "$(scripts/local-supabase.sh env)"; set +a  # DATABASE_URL, JWKS_URL, SUPABASE_* of the stack
(cd backend && pytest -v tests/integration)
supabase stop --no-backup                                # when you are done
```

The exported values win over `backend/.env`, so a `flask run` from the same
shell also uses the local stack.

`SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` are for `test_rls_back_door.py`
only, which knocks on Supabase's REST API with the `supabase` library
(installed by `requirements-dev.txt`). Flask never reads them.

Backend CI does the same on every run and fails if they are skipped. Endpoints are described
in [docs/iterations/1/i01.d007.openapi.yaml](docs/iterations/1/i01.d007.openapi.yaml), and tests
in [docs/iterations/1/i01.d004-testing.md](docs/iterations/1/i01.d004-testing.md).

The example frontend configuration uses `API_URL=http://127.0.0.1:5001`.
Keep it aligned with Flask's port.

Creating a pool requires login: Flask makes the logged-in User its creator and
decider. The Pool starts empty with a shared deadline; its creator adds Bets
with 2–10 ordered options while it is open. Each User can save or change one
Pick per Bet before that deadline. Users are created only by
the sign-up trigger (`backend/migrations/003a_create_user_on_signup.sql`).

The #29 migration must be coordinated with the adapted backend and frontend:
local, staging and production share one database. See
[ADR 0004](docs/adr/0004-pools-contain-bets.md); applying the migration alone
breaks clients of the old schema and API. Rounds remain future scope.

The US28 migration (`backend/migrations/20261125120000_open_ended_bets.sql`)
adds free-text Bets. Apply it together with the backend that reads
`bets.answer_type` and `picks.answer_text`; existing Bets become `choice` Bets.

The US33 migration (`backend/migrations/20261201141000_resolve_open_ended_bets.sql`)
adds free-text Resolution. Apply it after the US28 migration and before deploying
the US33 backend and frontend. Existing choice winners and free-text Picks are kept.
Resolve requests are validated in Flask. A single conditional Bet update saves the
text judgements and publishes the Resolution together.

The E8 migration (`backend/migrations/20261205140000_memberships.sql`) adds
`memberships` and `pools.listed` ([ADR 0011](docs/adr/0011-every-join-needs-the-creators-approval.md)).
It can be applied before the backend that uses them: existing Pools stay listed,
and every Creator and every User with a Pick becomes a Member.

## Deploying the frontend

The frontend uses `@sveltejs/adapter-cloudflare`. Log in to Cloudflare once, then
deploy:

```bash
npx wrangler login
cd frontend
pnpm deploy     # vite build && wrangler deploy
```

The Worker config lives in `frontend/wrangler.jsonc`.

### Automatic deploys (GitHub Actions)

Pushing to `main` deploys automatically via `.github/workflows/deploy.yml`. It
needs two repository secrets (Settings → Secrets and variables → Actions):

| Secret | Value |
| ------ | ----- |
| `CLOUDFLARE_API_TOKEN` | API token with **Workers Scripts: Edit** (the "Edit Cloudflare Workers" template works) |
| `CLOUDFLARE_ACCOUNT_ID` | Your account ID (Workers & Pages overview → Account Details) |

You can also run it manually from the **Actions** tab (`workflow_dispatch`).

### Environments

| Environment | Branch    | Worker                 | URL |
| ----------- | --------- | ---------------------- | --- |
| Production  | `main`    | `les-frontend`         | https://les-frontend.les-h.workers.dev |
| Staging     | `staging` | `les-frontend-staging` | https://les-frontend-staging.les-h.workers.dev |

Both deploy automatically via GitHub Actions (`.github/workflows/deploy.yml` and
`deploy-staging.yml`) and share the `CLOUDFLARE_API_TOKEN` /
`CLOUDFLARE_ACCOUNT_ID` repository secrets. Promote a change by merging
`staging` into `main`.

Staging-only config (for example the server-only `API_URL`) goes under `env.staging` in
`frontend/wrangler.jsonc`. Wrangler environments inherit `main`, `assets` and
`compatibility_*`, but **not** `vars` or bindings.

> Pushing that only *creates* a branch at an existing commit produces no file
> diff, so path-filtered workflows are skipped. Use **Actions → Run workflow**
> for the first deploy of a new environment.

## Deploying the backend (Cloudflare Workers)

The backend also has a Python Worker entry point in `backend/worker.py`, with
its config in `backend/wrangler.jsonc` and its bundled dependencies in
`backend/pyproject.toml`. Render remains the backend the frontend points at
until staging is verified on Workers.

Workers have no threads, so the Worker uses one Psycopg connection per request
to Supabase's transaction pooler (`DirectConnections`) instead of Gunicorn and
`psycopg_pool`; it also fetches Supabase's JWKS with Workers' `fetch` API
because `PyJWT`'s urllib client cannot make HTTPS requests in Python Workers.

One-time setup for each Worker (`les-backend`, `les-backend-staging`): set the
`DATABASE_URL` secret in the Cloudflare dashboard (same transaction-pooler URL
as Render) or from `backend/` with `npx wrangler secret put DATABASE_URL`
(add `--env staging` for staging). `JWKS_URL` is in `backend/wrangler.jsonc`.

Deploy locally with [uv](https://docs.astral.sh/uv/):

```bash
cd backend
./deploy-worker.sh --env staging  # or without --env for production
```

The script stages only the Worker's Python files in a temporary directory before
deploying, so Wrangler does not attach local virtualenvs, tests or migrations.

Pushing to `staging` deploys `les-backend-staging` via
`.github/workflows/deploy-backend-staging.yml`; pushing to `main` deploys
`les-backend` via `.github/workflows/deploy-backend.yml`. Both reuse the
frontend's `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository
secrets.

## Scripts (frontend)

| Command           | Description                        |
| ----------------- | ---------------------------------- |
| `pnpm dev`        | Start the dev server               |
| `pnpm build`      | Build for production               |
| `pnpm preview`    | Preview the production build       |
| `pnpm check`      | Type-check with svelte-check       |
| `pnpm deploy`     | Build and deploy to Cloudflare     |
| `pnpm cf-typegen` | Generate Cloudflare binding types  |

## Structure

```
frontend/
├── src/
│   ├── app.css             # Tailwind entrypoint
│   ├── app.d.ts            # App namespace typings
│   ├── app.html            # HTML shell
│   ├── lib/                # Imported via the `#lib` alias
│   │   ├── assets/favicon.svg
│   │   └── index.ts
│   └── routes/
│       ├── +layout.svelte
│       └── +page.svelte
├── static/                 # Served as-is at the root
├── wrangler.jsonc          # Cloudflare Worker config (assets + SSR)
├── tsconfig.json
└── vite.config.ts          # Uses @sveltejs/adapter-cloudflare
backend/
├── app.py                  # create_app(): wires modules together
├── worker.py               # Cloudflare Workers entry point (bindings, per-request Psycopg, Workers fetch for JWKS)
├── deploy-worker.sh        # Stages the Worker files and deploys with pywrangler
├── pyproject.toml          # Worker dependencies for pywrangler
├── wrangler.jsonc          # Worker config and environments
├── deploy-worker.sh        # Stages and deploys the Worker with pywrangler
├── shared/                 # token verifier, Postgres connections, errors, input checks
├── users/                  # models, service, repository, routes
├── pools/                  # models, service, repository, routes
├── picks/                  # models, service, repository, routes
├── migrations/             # SQL run in the Supabase SQL editor; new tables need RLS on (ADR 0003)
├── tests/acceptance/       # one test per user-story acceptance criterion
└── requirements.txt        # Render and local dependencies
```

## SvelteKit 3 notes

- The lib alias is `#lib/...` and imports include the file extension,
  e.g. `#lib/assets/favicon.svg`.
- Config lives in `vite.config.ts`; there is no `svelte.config.js`.

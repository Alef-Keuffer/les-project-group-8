# Pooling With Friends

A SvelteKit 3 frontend with TypeScript, Tailwind CSS 4 and Vite, plus a Flask
backend.

The **frontend** is built for and deployed to **Cloudflare Workers**. The
**backend** is a Flask modular monolith backed by Supabase, deployed to
**Render** (`render.yaml`). See [docs/architecture.md](docs/architecture.md)
for how it is organized and why.

The [design report](docs/design.md) records domain discovery, models, architecture
and design decisions by iteration.

## Requirements

- Node 22+
- [pnpm](https://pnpm.io/)
- Python 3.13 recommended (the version used by CI and Render)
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
| `SUPABASE_URL` | Project URL (Supabase → Project Settings → API) |
| `SUPABASE_KEY` | The **secret** key (Supabase → Project Settings → API Keys → Secret keys, `sb_secret_...`). The publishable key is refused by row-level security ([ADR 0003](docs/adr/0003-flask-is-the-only-door-to-app-tables.md)). Never expose it to the frontend or commit it |
| `DATABASE_URL` | Postgres connection string through Supavisor in **transaction** mode, port 6543 (Supabase → Connect → Transaction pooler). It holds the database password: server-only, like the secret key ([ADR 0012](docs/adr/0012-flask-reaches-postgres-directly.md)) |

The app refuses to start if any variable is missing. During the move to Psycopg
(#31) Flask uses both: `users` through `DATABASE_URL`, the other tables through
`SUPABASE_URL` and `SUPABASE_KEY`. On Render, set `DATABASE_URL` in each
service's Environment tab (`les-backend`, `les-backend-staging`) before the
first deploy of a backend that uses it, or that service fails to start.

The database tests in `backend/tests/integration` write to the database, so they
run only against the throwaway local Supabase ([ADR 0005](docs/adr/0005-e2e-tests-use-a-throwaway-local-supabase.md))
and refuse any other host. Start it from the repository root, apply the
migrations as `frontend/e2e/run.sh` does, then point the tests at it:

```bash
supabase start  # needs supabase/signing_keys.json: see frontend/e2e/run.sh
for m in $(LC_ALL=C ls backend/migrations/*.sql); do
  docker exec -i supabase_db_les-project-group-8 psql -q -U postgres -v ON_ERROR_STOP=1 < "$m"
done
cd backend
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
SUPABASE_URL=http://127.0.0.1:54321 \
SUPABASE_PUBLISHABLE_KEY=<from `supabase status`> pytest -v tests/integration
```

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
├── shared/                 # Supabase client, errors, input checks
├── users/                  # models, service, repository, routes
├── pools/                  # models, service, repository, routes
├── picks/                  # models, service, repository, routes
├── migrations/             # SQL run in the Supabase SQL editor; new tables need RLS on (ADR 0003)
├── tests/acceptance/       # one test per user-story acceptance criterion
└── requirements.txt
```

## SvelteKit 3 notes

- The lib alias is `#lib/...` and imports include the file extension,
  e.g. `#lib/assets/favicon.svg`.
- Config lives in `vite.config.ts`; there is no `svelte.config.js`.

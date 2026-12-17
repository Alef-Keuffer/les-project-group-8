# How to run tests

## Summary

Five automated layers check the product: backend acceptance and integration tests (pytest), frontend unit and component tests (Vitest), and end-to-end tests (Playwright) through the real app and a throwaway local Supabase. CI runs each layer on the pull requests that touch it, and a red run blocks the merge. Coverage is reported per file, not enforced. The [testing policy](#testing-policy) says what each layer covers, what is left out and why, and the known gaps with their issues.

## Running them

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
pytest -v
```

Acceptance tests need no database. The integration tests write to the throwaway local Supabase ([ADR 0005](adr/0005-e2e-tests-use-a-throwaway-local-supabase.md)), which `scripts/local-supabase.sh` starts and migrates (see the [README](../README.md)): they refuse any non-local host and skip locally without `DATABASE_URL` (the RLS back door also needs the stack's `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`). CI runs the same tests against a fresh local stack, where a missing variable fails them instead of skipping, with line and branch coverage (`pytest -v --cov --cov-report=html`, configured in `backend/.coveragerc`), on pushes to
`main`/`staging` and pull requests that touch backend code or the "backend/"
(`.github/workflows/backend-ci.yml`). `render.yaml` configures deployment to wait for passing checks. Each run's job summary shows the coverage table, domain services first, and the HTML report is attached as the `backend-coverage-html` artifact; coverage is reported, not enforced. What it leaves out, and why, is in the [Testing policy](#not-tested-and-why).

## Testing policy

The decisions behind this policy are in the [grilling record](assets/iterations/3/grilling-testing-policy-and-coverage.md).

### Tested, by layer

| Layer | Runs | What it is responsible for |
| :- | :- | :- |
| Acceptance (pytest) | `backend/tests/acceptance/`, every backend PR | Every route, service, validation rule and JSON shape, over HTTP, with in-memory repositories and real token verification ([below](#acceptance-tests)) |
| Integration (pytest) | `backend/tests/integration/`, every backend PR | Each Postgres repository method and the per-request transaction (commit under 400, rollback otherwise, all-or-nothing writes across repositories) against the local Supabase Postgres ([ADR 0012](adr/0012-flask-reaches-postgres-directly.md), [below](#repositories-and-the-request-transaction-integration)); RLS refuses the publishable key ([ADR 0003](adr/0003-flask-is-the-only-door-to-app-tables.md)); the JWKS key set is fetched once, refetched once for a new `kid`, and fails clearly ([ADR 0001](adr/0001-verify-supabase-tokens-locally.md)) |
| Unit (Vitest) | `frontend/src/**/*.test.ts` and `frontend/e2e/**/*.test.ts`, every frontend PR | The pure modules in `src/lib/*.ts` and `src/env.ts`, and the screenshot workflow's `e2e/screenshot-diff.mjs` ([below](#frontend-unit-tests)) |
| Component (Vitest browser mode) | `frontend/src/**/*.svelte.test.ts`, every frontend PR | Each Svelte component with a branch, rendered in Chromium: what it shows in each case, its validation messages and its user actions ([below](#component-tests)) |
| Site unit (Vitest) | `site/src/**/*.test.ts` and `site/e2e/**/*.test.ts`, every PR changing `site/` or a Markdown file under `docs/` | The [Pages site](pipeline.md#the-site)'s pure modules in `site/src/lib/*.ts`: the claim (sections, permalinks, which claim a ref shows, the version switcher's entries and root), the ledger of lines and each line's glance, the document and OpenAPI renderers, and what each line page computes from the views and the repository (burn-up, stories and gallery, unit tests, vision, retrospectives, pipeline, snapshot, traceability, AI log, hero); that each deliverable opens with its [summary](writing.md#deliverables-the-executive-summary); that the site's colours come from the product's tokens; and the screenshot workflow's route list `site/e2e/routes.ts` |
| End to end (Playwright) | `frontend/e2e/`, PRs touching frontend, backend or `supabase/` | The browser, SvelteKit routes and server code, Flask and a local Supabase built from every migration, together ([below](#end-to-end-tests)) |

### Not tested, and why

Each entry is an exclusion in a coverage config and names the automated layer that covers it.

| Excluded | Config | Covered by |
| :- | :- | :- |
| `tests/*`, `.venv/*` | `backend/.coveragerc` | Not product code |
| SvelteKit routes (`src/routes/**`) | `frontend/vite.config.ts` (not in `include`) | End to end |
| `src/hooks.server.ts` | `frontend/vite.config.ts` (not in `include`) | End to end: `session.spec.ts` (expired and forged sessions, login redirect) |
| `src/lib/server/**` | `frontend/vite.config.ts` (not in `include`) | End to end |
| `src/app.d.ts`, `src/lib/types.ts`, `src/lib/index.ts` | `frontend/vite.config.ts` (`include` / `exclude`) | Nothing to run: types and re-exports only; `pnpm check` type-checks them |
| `**/*.test.ts` | `frontend/vite.config.ts` (`exclude`) | Not product code |

Known gaps, each with an open issue: migration data preservation (#198) and the correct-pickers view on a resolved Bet, AC 23.1–23.3 (#208).

### Rules

- A PR that changes behaviour carries its tests, or says here why not ([PR template](../.github/pull_request_template.md)).
- A PR that ships a UI user story adds its recording to `frontend/e2e/stories.story.ts`, and a PR that adds a user-facing route adds it to `frontend/e2e/screens.showcase.ts` ([PR template](../.github/pull_request_template.md)).
- A new coverage exclusion is added to the table above in the same PR, naming the automated layer that covers it.
- A hand check is a gap with an open issue, never a reason something counts as covered.
- Coverage is reported, not enforced: no threshold fails a build.

### Coverage

Line and branch coverage per file, copied from the CI runs below. It is refreshed in the PR that prepares the `iter-N` tag; each CI run's job summary has the current numbers.

**Backend** (pytest, acceptance and integration), commit [`07d0e1f`](https://github.com/MESW-LES-2627/les-project-group-8/commit/07d0e1f5578366b6c5ccf489311368e7f6e4899d), [CI run 46765305453](https://github.com/MESW-LES-2627/les-project-group-8/actions/runs/46765305453). Domain services first; `__init__.py` files, which are empty, are left out.

| File | Statements | Line % | Branches | Branch % |
| :- | -: | -: | -: | -: |
| `pools/service.py` | 121 | 99% | 54 | 98% |
| `picks/service.py` | 51 | 98% | 14 | 93% |
| `resolutions/service.py` | 27 | 96% | 10 | 90% |
| `scores/service.py` | 66 | 100% | 30 | 100% |
| `users/service.py` | 29 | 97% | 8 | 88% |
| `app.py` | 43 | 91% | 2 | 50% |
| `picks/answers.py` | 28 | 100% | 6 | 100% |
| `picks/models.py` | 19 | 100% | 0 | – |
| `picks/routes.py` | 26 | 100% | 2 | 100% |
| `pools/models.py` | 72 | 100% | 0 | – |
| `pools/presentation.py` | 16 | 100% | 4 | 100% |
| `pools/routes.py` | 24 | 100% | 0 | – |
| `pools/states.py` | 40 | 100% | 0 | – |
| `resolutions/routes.py` | 13 | 100% | 0 | – |
| `scores/models.py` | 19 | 100% | 0 | – |
| `scores/routes.py` | 14 | 100% | 0 | – |
| `shared/auth.py` | 55 | 100% | 4 | 100% |
| `shared/errors.py` | 30 | 100% | 0 | – |
| `shared/validation.py` | 23 | 100% | 10 | 100% |
| `users/models.py` | 5 | 100% | 0 | – |
| `users/routes.py` | 18 | 100% | 0 | – |
| **Total** | **739** | **99%** | **144** | **97%** |

**Frontend** (Vitest), commit [`07d0e1f`](https://github.com/MESW-LES-2627/les-project-group-8/commit/07d0e1f5578366b6c5ccf489311368e7f6e4899d), [CI run 46765305147](https://github.com/MESW-LES-2627/les-project-group-8/actions/runs/46765305147).

| File | Line % | Branch % |
| :- | -: | -: |
| `e2e/screenshot-diff.mjs` | 93% | 88% |
| `src/env.ts` | 100% | 100% |
| `src/lib/account.ts` | 0% | 100% |
| `src/lib/form.ts` | 100% | 100% |
| `src/lib/format.ts` | 100% | 100% |
| `src/lib/pool.ts` | 100% | 100% |
| `src/lib/redirect.ts` | 83% | 100% |
| `src/lib/components/BetCard.svelte` | 100% | 88% |
| `src/lib/components/BetForm.svelte` | 98% | 97% |
| `src/lib/components/BetPicks.svelte` | 100% | 96% |
| `src/lib/components/CorrectPickers.svelte` | 100% | 87% |
| `src/lib/components/Form.svelte` | 100% | 100% |
| `src/lib/components/Leaderboard.svelte` | 100% | 100% |
| `src/lib/components/PoolCard.svelte` | 100% | 75% |
| `src/lib/components/PoolForm.svelte` | 96% | 90% |
| `src/lib/components/ResolveControl.svelte` | 100% | 93% |
| `src/lib/components/StatusBadge.svelte` | 100% | 75% |
| **All files** | **98%** | **92%** |

`account.ts` (the sign-up limits) has no unit test, so it shows as a gap. `redirect.ts` misses its `catch`. A file with no branches reports 100% branch coverage.

## Acceptance tests

The backend pytest suite (`backend/tests/acceptance/`) is the acceptance suite: it checks the acceptance criteria in the [story files](stories/README.md) through the public HTTP API. The same pytest run, with the integration tests, is also the source of the backend [coverage](#coverage) report. Each test names the ACs it checks (the pytest marker `ac`, the Playwright tag `@ac:<id>`), and CI generates the AC-to-test matrix from those ids and the test results: see the summary of any [Traceability run](https://github.com/MESW-LES-2627/les-project-group-8/actions/workflows/traceability.yml) and [the check](pipeline.md#extra-checks). Nobody edits the matrix by hand ([ADR 0014](adr/0014-generated-views-are-published-never-committed.md)).

We test through HTTP because the API is the contract the frontend relies on. Payloads are built by test fixtures; the suite does not run SvelteKit or prove that its actual requests match the API. Tests are written as **Given / When / Then** comments and named after the behavior (`test_pool_naming_its_creator_is_rejected`).

Behaviour of a library we configure, such as PyJWT's key refetch and cooldown, is not tested; we test only that our code configures it. These tests protect the listed behaviors during refactoring; passing them doesn't establish complete OpenAPI conformance or deployed end-to-end functionality.

## Fake repositories

`create_app(user_repo=..., pool_repo=..., pick_repo=...)` accepts the repositories it should use. In production it builds the Postgres ones on the request's connection. In tests, `conftest.py` passes in-memory fakes from `tests/fakes.py`, with Pool/Bet creation and reads, and `create_or_replace`/`list_user_picks` for Picks. The fake user repository also has `add`, which `sign_in` uses to seed Users the way the sign-up trigger creates them; the app itself never creates Users.

`create_app(..., clock=...)` also takes the clock the services read the time from. `conftest.py` passes a `FakeClock` that returns the real time until a test sets `clock.now`, so the deadline boundaries are tested by setting the time instead of patching a module.

As a result, everything above the database is real in every test: routes, services, validation, and JSON. The only thing replaced is the storage. Tests are fast, independent, and don't touch the shared Supabase database. The fakes live only in `tests/` and are never used by the running app.

The fakes do not cover SQL queries, SQL constraints or migration data preservation. The integration tests below run the repositories' queries against a local Supabase built from every migration, and the end-to-end suite runs the whole app against one; migration data preservation is a gap (#198).

## Repositories and the request transaction (integration)

`tests/integration/test_user_repository.py`, `test_pick_repository.py` and `test_pool_repository.py` call each method of the Postgres repositories on a connection of their own, then read the result from a second, autocommit connection (the `observer` fixture), so a write only counts once it is committed. Shared setup lives in `tests/integration/conftest.py`: `make_account` creates Accounts the way Supabase Auth does, so the sign-up trigger creates their Users, and deletes them afterwards; `make_pool` and `make_bet` commit the rows a test starts from. `test_request_transaction.py` drives Flask: a response under 400 is committed, a handled error, an unhandled exception or a failed commit rolls back, a request that never reads the database takes no connection, and creating a Bet or removing a Member with `picks=delete` leaves nothing behind when a database trigger refuses a write partway.

## The back door (integration)

`tests/integration/test_rls_back_door.py` is the only part of the suite that uses the `supabase` library (from `requirements-dev.txt`; Flask does not). It uses the local stack's publishable key to read and insert `pools` and `memberships` straight through Supabase's REST API, and checks that row-level security refuses both (ADR 0003). The two refusals look different: with no policies, RLS **filters reads** (200 with no rows) but **rejects writes** (Postgres error `42501`). The insert names a User that does not exist, so even if RLS were turned off the foreign key would stop the row being saved and the test would fail with `23503` instead. The read tests first commit a Pool and its Creator's membership through `DATABASE_URL`, so an empty answer proves RLS hid them. They need `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` of the local stack, as the other integration tests need `DATABASE_URL`. They no longer check the hosted project.

## Access tokens

`create_app(..., token_verifier=...)` also accepts the verifier for Supabase access tokens. `conftest.py` passes one that trusts a throwaway ES256 key pair generated in `tests/acceptance/steps.py`, and the steps sign real tokens with its private half, so the real verification runs. `sign_in(user_repo, name)` seeds a User in the fake repository and returns it with valid auth headers. `expired_token`, `wrong_audience_token` and `forged_token` (signed by a key the app doesn't trust) build the invalid variants.

Fetching Supabase's published key set (`TokenVerifier.from_env()`) is covered by `tests/integration/test_jwks_verifier.py`, against a local key-set server that counts requests: repeated tokens cause one fetch, an unreachable key set is not reported as a bad token, and a missing `JWKS_URL` fails clearly.

## Frontend unit tests

```bash
cd frontend
pnpm install
pnpm test
```

[Vitest](https://vitest.dev/) runs the frontend's pure functions in Node and its components in Chromium, with no backend. Its config is the `test` block in `frontend/vite.config.ts`, which has two projects: `server` runs `src/**/*.test.ts` and `e2e/**/*.test.ts` in Node, and `client` runs the [component tests](#component-tests); `pnpm test` runs both. CI runs `pnpm test --coverage` after the type-check (`.github/workflows/frontend-ci.yml`). Each run's job summary shows the per-file line and branch coverage table, and the HTML report is attached as the `frontend-coverage-html` artifact; coverage is reported, not enforced. It measures `src/lib/*.ts`, `src/env.ts`, `e2e/screenshot-diff.mjs` and the components in `src/lib/components/`: routes, `hooks.server.ts` and `lib/server/` are left out because e2e covers them, and `types.ts` and `index.ts` because they hold only types and re-exports. A module with no unit test, such as `account.ts`, stays in and shows as a gap. Each test file sits next to the module it tests:

| Test file | Module | What it checks |
| :- | :- | :- |
| `src/lib/format.test.ts` | `format.ts` | `formatDeadline` in UTC and on invalid input; `toLocalInput` and `localInputToIso` round trip in any timezone, and reject empty or invalid input |
| `src/lib/redirect.test.ts` | `redirect.ts` | `loginPath` keeps path and query; `sameSitePath` sends `https://evil.com`, `//evil.com`, `/\evil.com`, relative paths and `null` to `/` (open redirect) |
| `src/lib/form.test.ts` | `form.ts` | `readField` for a text field, a missing key and a file |
| `src/lib/pool.test.ts` | `pool.ts` | the new-Pool form's `validatePool`: each error, the 120/500 limits, and a past or present deadline with the clock fixed by `vi.setSystemTime` |
| `src/env.test.ts` | `env.ts` | `API_URL` and `SUPABASE_URL` keep only the origin, are `undefined` when empty, and report a bad URL |
| `e2e/screenshot-diff.test.ts` | `e2e/screenshot-diff.mjs` | the row-aligned diff image of `screenshots.yml`: inserted rows green, removed rows red where they were removed, a same-height change red only on its differing pixels, and the fallback when under half the rows match |

### Component tests

The `client` project renders Svelte components in Chromium, through [Vitest browser mode](https://vitest.dev/guide/browser/) with the Playwright provider and [`vitest-browser-svelte`](https://github.com/vitest-community/vitest-browser-svelte). Run them with the unit tests (`pnpm test`); they need Chromium once (`pnpm exec playwright install chromium`), which CI installs. Each test file is `<Component>.svelte.test.ts`, next to its component.

A component gets tests when it has a branch: something shown only in some cases, input validation, or a user action. `Form` has no file of its own: `BetForm` and `PoolForm` test it. Tests set the route's data by mocking `page` from `$app/state`. `src/lib/components/form-actions.mock.ts` stands in for `enhance` and `invalidateAll`, so a submit stays pending until the test finishes it as a success or a failure; the real round trip to the server is e2e's.

| Test file | What it checks |
| :- | :- |
| `BetCard.svelte.test.ts` | Open Bet: radio buttons or a dropdown, the saved pick checked and tagged, automatic saves on selection, serial requests when a pick changes while saving, retry on failure, and the saved message; a visitor or an Account with no User profile gets a link instead of a form. Closed or resolved Bet: the User's pick or that they made none, the winner marked. Free-text Bet: a text box with the saved answer, a failed save keeping the typed answer, the saved message, the answer or its absence once closed, and the visitor's log-in prompts |
| `BetForm.svelte.test.ts` | Two empty options to start, adding up to ten, removing down to two, a failed submission restored with its field errors, a fresh form after a Bet is added, the button disabled while adding; Free text hides the options and presentation, and a failed free-text submission is restored as free text with two option rows behind it |
| `BetPicks.svelte.test.ts` | A single winning Outcome, correct Picks, other Outcomes, free-text judgements, and empty states. Pickers stay hidden while the Pool is open or locked, for visitors, or when Picks failed to load. |
| `Leaderboard.svelte.test.ts` | The empty message, the entries with the current User marked |
| `PoolCard.svelte.test.ts` | The description only when there is one, "bet" or "bets" by count, and the status badge for an open or a locked Pool |
| `PoolCreated.svelte.test.ts` | The unlisted Pool link is copied once per attempt, with a manual copy fallback when clipboard access fails |
| `PoolForm.svelte.test.ts` | The deadline defaults to one day ahead, the three presets, the deadline posted as UTC ISO, a failed submission restored with its field errors, the button disabled while creating |
| `ResolveControl.svelte.test.ts` | The resolution form for the Decider of a closed Pool with an unresolved Bet, including free-text judgements; a failed resolve keeping its Outcome and error, ignoring another Bet's result; the button disabled while resolving and the page reloaded after a failure; the error alone when the reload shows the User is no longer the Decider |

## End-to-end tests

```bash
cd frontend
pnpm install
pnpm exec playwright install chromium
pnpm test:e2e
```

[Playwright](https://playwright.dev/) drives Chromium through the real app: SvelteKit (`vite preview`), Flask and Supabase. Supabase is a throwaway local stack ([ADR 0005](adr/0005-e2e-tests-use-a-throwaway-local-supabase.md)), so running them needs Docker and the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started). `frontend/e2e/run.sh` starts the stack through `scripts/local-supabase.sh`, with ES256 signing keys and email confirmation off (`supabase/config.toml`), applies every file in `backend/migrations/` in sorted order, runs the specs, and removes the stack. `frontend/playwright.config.ts` starts Flask (from `backend/.venv` when it exists) and the frontend. Each test signs up its own Accounts, so tests never share data. Until Resolution has a UI (#73), `e2e/leaderboard.spec.ts` writes its Users, passed deadline, Picks and winning Outcomes straight to the local database with its secret key; the browser only reads. CI runs the suite on pull requests that touch the frontend, the backend, `supabase/` or the workflow (`.github/workflows/e2e.yml`); `e2e` is a required check on `staging` ([`docs/pipeline.md`](pipeline.md#ruleset)).

| Spec | What it checks |
| :- | :- |
| `e2e/confirm-email.spec.ts` | sign-up sends a confirmation email and logs no one in, the emailed link confirms the Account and logs it in, an unconfirmed Account is asked to confirm first, Resend email, a used link, and an Account made before confirmation (AC 58.1–58.7); the header shows the confirmed name (AC 5.1) |
| `e2e/session.spec.ts` | log in, the session survives a reload, log out; an expired session that can't be renewed and a forged access token both send the create-pool page to login; a logged-out visitor is sent to login and back (AC 2.11) |
| `e2e/pools.spec.ts` | a new Pool is created empty and shows its name, description and deadline; the pick/detail flow; another User sees neither the creator's Picks nor the authoring controls, and each keeps their own Pick (AC 16.1–16.2); a dropdown Bet's labelled, ordered Outcomes with none selected (AC 27.2); a free-text Bet is added, answered, and its answer changed after a reload (AC 28.1, 28.3, 28.6) |
| `e2e/leaderboard.spec.ts` | after the deadline, a User sees every Record, ranked by wins then fewer losses, with ties sharing a rank (AC 24.1, 31.1–31.3); a Pool with no Picks shows an empty Leaderboard (AC 31.4); before the deadline, a Pool with Picks shows no Leaderboard (AC 31.6) |
| `e2e/record.spec.ts` | a User's Record (US34); choosing Pools narrows it and Back to all covers every Pool again (AC 32.1, 32.5), a Record with no resolved Pick shows 0 wins and 0 losses (AC 32.3), a Record cannot be asked for over no Pools (AC 34.12), and an open Pool is rejected with an explanation (AC 32.7) |
| `e2e/rename.spec.ts` | a User renames themselves from the header and the header and a Pool's creator line show the new name after reload (AC 30.1, 30.4); a blank name is rejected and the saved name stays (AC 30.3) |

# Backend architecture

The backend is a **modular monolith**: one Flask app, one deployment, split into modules by business area. The users, pools and picks modules separate routes, services, repositories and models. The resolutions and scores modules coordinate other modules' services and own no table, so they need no repository.

The [UML component diagram](diagrams/components.svg) shows the web
application, Flask API and separate Supabase Auth and data integrations. The
SvelteKit server calls Auth directly; application-table access goes through Flask.

## Modules

```
backend/
├── app.py             # create_app(): builds everything and registers the routes
├── shared/            # code every module uses
│   ├── auth.py        # token verifier and @login_required guard (see "Who is calling")
│   ├── db.py          # Psycopg connection pool and one transaction per request (refuses to start without DATABASE_URL)
│   ├── errors.py      # ValidationError -> 400, AuthenticationError -> 401, ForbiddenError -> 403,
│   │                  # NotFoundError -> 404, ConflictError -> 409, anything else -> 500
│   └── validation.py  # small input checks: JSON object, required text
├── users/             # people who create pools
│   ├── models.py
│   ├── service.py
│   ├── repository.py
│   └── routes.py
├── pools/             # Pool containers, their Bets and Outcomes
│   ├── models.py
│   ├── service.py
│   ├── repository.py
│   ├── serializers.py # Pool and Bet JSON, shared with resolutions/
│   └── routes.py
├── picks/             # one participant's answer to one Bet
│   ├── models.py
│   ├── service.py
│   ├── repository.py
│   └── routes.py
├── resolutions/       # the Decider's Resolution of a Bet, no persistence of its own
│   ├── service.py
│   └── routes.py
└── scores/            # derived Records and Leaderboards, no persistence
    ├── models.py
    ├── service.py
    └── routes.py
```

| File | Responsibility | Knows about |
| :--- | :--- | :--- |
| `routes.py` | HTTP only: read the request, call the service, turn the result into JSON | Flask, its own service and models; `users.models.User` as the guard's `current_user` |
| `service.py` | Use cases: load from the repository, call the models, save the result; checks that need another module's data | its own repository, other modules' services; `users.models.User` when a User is passed in (the pool's creator, or its decider for a resolution) |
| `repository.py` | Database access with SQL through Psycopg, on the request's connection. Rows are turned into dataclasses by hand | Postgres, its own models |
| `models.py` | Dataclasses (`User`, `Pool`, `Bet`, `Outcome`, `Pick`...) and the rules that need only their data: in `pools`, parsing a new Pool or Bet, and `Pool.add_bet`, `Pool.answer` and `Pool.resolve` | Python standard library, `shared` errors and validation, `users.models.User` |

```mermaid
flowchart LR
  App["app.py create_app"]
  subgraph usersModule [users]
    UR[routes] --> US[service] --> URepo[repository]
  end
  subgraph poolsModule [pools]
    PR[routes] --> PS[service] --> PRepo[repository]
  end
  subgraph picksModule [picks]
    PKR[routes] --> PKS[service] --> PKRepo[repository]
  end
  subgraph resolutionsModule [resolutions]
    RR[routes] --> RS[service]
  end
  subgraph scoresModule [scores]
    SR[routes] --> SS[service]
  end
  subgraph sharedModule [shared]
    AUTH[auth]
    DB[db]
    ERR[errors]
    VAL[validation]
  end
  App -.builds.-> UR
  App -.builds.-> PR
  App -.builds.-> PKR
  App -.builds.-> RR
  App -.builds.-> SR
  RS -->|"get_pool(), publish_resolution()"| PS
  RS -->|"pick_ids_to_judge()"| PKS
  SS -->|"get_pool()"| PS
  SS -->|"all_picks(pool)"| PKS
  SS -->|"get_user()"| US
  PKS -->|"get_pool()"| PS
  URepo --> Supabase[(Supabase Postgres)]
  PRepo --> Supabase
  PKRepo --> Supabase
```

## Dependency rules

1. **Inside a module, calls go one way:** `routes -> service -> repository`. A repository never calls a service, and a service never touches Flask's `request`.
2. **Cross-module business behavior goes through services.** The login guard loads the current User through `UserService.get_user()` and hands it to the pool route, which passes it to `PoolService` as the creator; pools never import `users.repository`. The pool repository's read projection joins `users` to obtain creator/decider summaries. That is response mapping, not cross-module service logic.
3. **`shared/` depends on no module.** Modules depend on `shared/`, never the other way around.
4. **`app.py` wires application-wide services and repositories.** Services receive their repository (and other services) through the constructor. Routes and services can still construct request-scoped model objects. Constructor injection lets tests swap the database for a fake.
5. **Repositories hold no business rules.** They map rows and persist changes.
   They never raise domain errors or import from services or `states.py`.
   The model decides whether a change is allowed. When a concurrent write could
   invalidate that decision, the repository adds a condition to the update and
   returns `None` if no row matches. The service then raises the domain error.
   For example, `_write_resolution()` requires `resolved = false`, and
   [`update_pool()` (US45)](https://github.com/MESW-LES-2627/les-project-group-8/blob/feb47a5dc7b7cc5015daf32448cbe4d8f2519ae0/backend/pools/repository.py)
   requires `deadline > now` when changing the deadline.

Run `lint-imports` from `backend/` after installing `requirements-dev.txt`.
Backend CI runs the same [Import Linter contracts](../backend/.importlinter)
for layer direction, repository access, direct imports of states and isolation
of `shared/`. Models can still use states. Reviewers check for business rules
that introduce no new imports.

## Request flow: creating a pool

```mermaid
sequenceDiagram
  participant Client
  participant Routes as pools/routes.py
  participant Service as pools/service.py
  participant Repo as pools/repository.py
  participant DB as Postgres

  Client->>Routes: POST /api/pools {name, ...} (Authorization: Bearer token)
  Note over Routes: @login_required yields current_user (or 401/403, see "Who is calling")
  Routes->>Service: create_pool(payload, creator=current_user)
  Service->>Service: requests.parse_new_pool() checks the body's shape (400) -> PoolInput
  Service->>Service: models.new_pool() checks the rules (400) -> NewPool, creator = decider = current_user
  Service->>Repo: create_pool(new_pool)
  Repo->>DB: INSERT pool RETURNING id, then SELECT it
  DB-->>Repo: row
  Repo-->>Service: Pool
  Service-->>Routes: Pool
  Routes-->>Client: 201 JSON (status computed by Pool.status())
```

The body never says who the creator is: a `creator_id` (Iteration 0's way of choosing one) is refused with 400, so nobody can create a pool in someone else's name. If any step raises `ValidationError` or `NotFoundError`, the error handlers in `shared/errors.py` turn it into a JSON response. Any other exception becomes a generic `500 {"error": "Internal server error."}`, and the details are only logged.

The Pool is the aggregate root for authoring ([ADR 0004](adr/0004-pools-contain-bets.md)).
`POST /api/pools/{pool_id}/bets` lets only its creator add a Bet before the shared
deadline. Bets and Outcomes stay in `pools/`; each Bet owns its statement,
2–10 ordered options and radio/dropdown presentation. Pool reads include its Bets.

**The Creator moves the deadline, closes picking now, or reveals now** (US45, US48).
`PATCH /api/pools/{pool_id}` and `POST /api/pools/{pool_id}/close` take the same path
through `PoolService`: it reads the Pool and the clock once, asks the Pool what changes
(`Pool.changes_from()`, `Pool.close_picking()` or `Pool.reveal_now()`, which return a
`PoolChanges`), and saves it with `update_pool()`. Closing early only sets the deadline
to now, so the Pool's state turns Closed with no other write
([ADR 0009](adr/0009-picks-lock-and-reveal-apart-from-the-deadline.md)).
Both ask the Pool's state first, and a Closed Pool refuses with 409. The repository saves a new
deadline only while the stored one is still ahead (`deadline > now`), so a Pool that closed
after it was read is never reopened. Later stories add their fields to `PoolChanges` and the
same `PATCH`.

**The Creator locks Picks** (US46). The same `PATCH` takes `lock_at`, and
`POST /api/pools/{pool_id}/lock` sets it to now through the same path. A Pool past its lock and
before its deadline is Locked: it takes no Pick, Bet or Join request. `update_pool()` guards
each lock change in its `UPDATE` (the deadline still ahead, a lock not yet passed for Lock picks
now, and `lock_at <= deadline`).

**A Bet has its own lock and deadline** (US47, [ADR 0016](adr/0016-a-bet-has-its-own-phase-from-one-shared-schedule.md)).
A Bet stores the times the Creator set, each no later than the Pool's deadline when saved, and
`Pool.bet_schedule()` clamps them by the Pool's on every read, so moving the Pool's times rewrites
no Bet. `Pool.bet_state()` derives the Bet's state (open, locked, closed or resolved) from that
`Schedule`, and the per-Bet actions ask it: making or withdrawing a Pick, resolving, editing and
deleting a Bet. The Pool's state keeps the Pool-wide actions: adding Bets, Join requests and
changing the Pool's times. The Pick write locks the Pool row `FOR SHARE`, then the Bet, and checks
`now` against the Bet's effective lock (the earliest of both locks and both deadlines) and the
answer as described below.

**Pick visibility and the reveal** (US48) are one Pool-level setting: `always`,
`at_bet_deadline` (the default, also for existing Pools), `at_pool_deadline`, or
`at_reveal_time` with a nullable `reveal_at` timestamp. `Pool.bet_revealed()` works out
from times whether a Bet is revealed: always, or `now` at least the later of the Bet's
deadline (today the Pool's) and the moment the visibility names. Revealing early sets
the visibility to `at_reveal_time` and `reveal_at` to now, so closed Bets reveal at once
and open Bets at their deadline. A PATCH that would hide an already revealed Bet is
refused with 409, and `update_pool()` repeats the check in its `UPDATE` so a concurrent
Reveal now or passing deadline cannot be overwritten; revealedness is never stored.
`Pool.reveals_bet_to()` lets readers see only revealed Bets, except the Creator/Decider
on closed Bets (to resolve them), and every viewer always keeps their own Picks.
`bet_to_json()` gates `resolution` and `winning_outcome_id` behind that check and carries
`revealed`; Picks carry `results_at_reveal` for a resolved Pick whose result is still hidden.

**The Creator edits a Bet before its deadline** (US50, US46, US47). `PATCH /api/bets/{bet_id}` reads the
body into a `BetChangesInput`, and `Pool.bet_changes_from()` checks it against the Bet's state
and Pick count: once the Bet's Picks are locked or it has Picks, only the statement,
presentation and its own times change (409 for changes to Outcomes or answer type).
`update_bet()` then saves the `BetChanges` in the request's transaction. It locks the Bet row
(`FOR UPDATE`), which waits for a Pick still being saved, and checks for Picks again before
replacing the Outcomes, so `ON DELETE CASCADE` never takes a Pick with an old Outcome. A failed
Outcome insert rolls back the whole edit. The lock only delays a Pick that arrives during the
edit, so the Pick write guards itself too: `PostgresPickRepository.create_or_replace()` shares the
Bet's lock (`FOR SHARE`), checks that the Bet is unresolved and still takes that kind of answer,
and, in a statement of its own, that a chosen Outcome still belongs to the Bet. Otherwise it saves
nothing and the Member gets a 409, never a text Pick on a choice Bet or a 500.

## Who is calling: token verifier and login guard

A logged-in Account's Supabase access token reaches Flask as `Authorization: Bearer <token>`. `shared/auth.py` has three parts:

- **`TokenVerifier`** checks the token locally (ADR 0001): ES256 signature against a trusted key, `exp` not passed, `aud == "authenticated"`. It returns the token's `sub`, which is the User's id. In production `TokenVerifier.from_env()` trusts the key set at `JWKS_URL` (the project URL followed by `/auth/v1/.well-known/jwks.json`); PyJWT's `PyJWKClient` fetches it on first use and caches it (refreshed at most every 5 minutes), so requests don't call Supabase. A token with an unknown `kid` (Supabase rotated its key) refetches the set, at most once every 30 seconds. If Supabase can't be reached when the set must be fetched, the request fails with a 500, not a 401: it is our failure, not the caller's.
- **`create_login_guard(verifier, load_user)`** builds the `@login_required` decorator. It reads the bearer token, verifies it, loads the User through `UserService.get_user()` and calls the route with `current_user=<User>`. `app.py` builds it once and hands it to any blueprint that needs it, so any route can be guarded: it covers `GET` and `PATCH /api/me`, Pool/Bet creation, Bet resolution and both Pick endpoints.
- **`create_viewer_guard(verifier, load_user)`** builds `@viewer_optional` for reads anyone may make, `GET /api/pools`, `GET /api/pools/{id}`, a Pool's Leaderboard and a User's Record: the route runs with `viewer=<User>`, or `viewer=None` when no token is sent or its Account has no User, so the Pool can say whether the viewer is a Member ([ADR 0011](adr/0011-every-join-needs-the-creators-approval.md)). `Pool.readable_by(viewer_id)` decides who reads an unlisted Pool (US37): its Members only. Anyone else gets its preview from `GET /api/pools/{id}`, and `PoolService.read_pool()` makes it unknown (404) to every other read. A token that is sent but fails verification is still a 401.

| Request | Response |
| :--- | :--- |
| No `Authorization` header, not `Bearer <token>`, or a token that is malformed, expired, for another audience or signed by another key | `401 {"error": "Authentication required."}` |
| Valid token, but no User with that id | `403 {"error": "No user exists for this account."}` |
| Valid token for an existing User | the route runs with that User |

`create_app()` takes the verifier as an injectable next to the repositories (`token_verifier=`). Acceptance tests generate a throwaway ES256 key pair, inject `TokenVerifier.for_public_key(<public half>)`, and sign real tokens with the private half (helpers in `tests/acceptance/steps.py`), so the real verification runs without Supabase.

```mermaid
sequenceDiagram
  participant Client
  participant Guard as shared/auth.py login_required
  participant Users as users/service.py
  participant Route as users/routes.py me()

  Client->>Guard: GET /api/me (Authorization: Bearer token)
  Guard->>Guard: TokenVerifier.user_id(token) (or 401)
  Guard->>Users: get_user(sub)
  Users-->>Guard: User (or NotFoundError -> 403)
  Guard->>Route: me(current_user=User)
  Route-->>Client: 200 {id, name}
```

## Frontend session flow

The SvelteKit server, not the browser, holds the session (`frontend/src/hooks.server.ts`):

1. **Every request** builds a per-request Supabase client with `@supabase/ssr` (Supabase URL and publishable key, server-only config). It reads and writes the session in **httpOnly cookies**, so page scripts never see a token. The hook calls `getSession()`, which renews an expired access token from the refresh token and rewrites the cookies; if renewal fails the cookies are cleared and the request is logged out. `getSession()` trusts whatever the cookie holds, so the hook then calls `getClaims(access_token)`, which checks the token's signature against Supabase's published keys (cached per server instance), the same check Flask makes ([ADR 0001](adr/0001-verify-supabase-tokens-locally.md)). A tampered or forged token clears the `sb-` cookies and logs the request out; Supabase being unreachable does not. The session lands on `locals.session`.
2. **Talking to Flask:** `lib/server/api.ts` forwards `locals.session.access_token` as `Authorization: Bearer <token>`, and Flask verifies it (see "Who is calling"). The browser still never calls Flask or Supabase.
3. **Who am I:** the root `+layout.server.ts` calls `GET /api/me` when there is a session and passes the User to the header. If Flask refuses the token (401), the cookies are cleared and the page renders logged out. If the Account has no User (403) or Flask can't be reached, the page renders without a name instead of failing; the header still offers Log out while there is a session (`loggedIn`), since `/login` and `/signup` send session holders home.

**Sign-up** (`routes/signup`): the form action trims the name, checks it (1–80 characters) and the password (at least 6) before calling Supabase, then calls `signUp({ email, password, options: { data: { name }, emailRedirectTo } })`, with `emailRedirectTo` this frontend's `/auth/confirm`. "Confirm email" is on ([ADR 0010](adr/0010-confirm-email-through-a-team-gmail-account.md)), so Supabase returns no session and emails a link; the page shows "Check your inbox" with "Resend email", and answers the same for an address that already has an Account, so it never reveals who uses the app. The link's `/auth/confirm` calls `verifyOtp` and lands on `/`, logged in. While the dashboard switch is still off, Supabase returns a session and the person is logged in straight away. "Resend email" is the `resend` action of both `/signup` and `/login` (`lib/server/session.ts` `resendConfirmation()`), which always answers "We sent a new email."

**Log in** (`routes/login`): the form action calls `signInWithPassword({ email, password })`; Supabase's `invalid_credentials` becomes one generic "Incorrect email or password.", so the page never reveals whether an email has an Account. Its `email_not_confirmed` becomes "Confirm your email first." with "Resend email". On success it redirects to `?redirectTo=` if that is a path on this site (`lib/redirect.ts` `sameSitePath()`; anything resolving to another origin, like `//evil.com`, falls back to `/`), so other pages can send people to log in and back. **Log out** (`routes/logout`) is a POST form action in the header: `signOut({ scope: 'local' })` revokes this browser's session and clears the cookies (if it errors, the action deletes the `sb-` cookies itself), then redirects home; a GET to `/logout` just redirects home. Logged-in visitors to `/login` or `/signup` are redirected home, so nobody starts a second session by accident.

**Create a pool** (`routes/pools/new`): logged-out visitors are redirected to `/login?redirectTo=/pools/new` (`lib/redirect.ts` `loginPath()`) and come back after logging in. The action sends the form with the access token and no creator. If Flask still answers 401 (the token was refused despite the hook's renewal), the action ends the session (`lib/server/session.ts` `endSession()`, shared with logout) and redirects to login the same way; the half-filled form is lost, which was accepted in #34. If Flask answers 403 (a valid token, but its Account has no User), logging in again won't help, so the action redirects to `/no-user`, which explains this and offers Log out.

**Accounts get their User from the database**, not from the app: an `AFTER INSERT` trigger on `auth.users` (`backend/migrations/003a_create_user_on_signup.sql`) inserts the User with the same id, named from the Account's `name` metadata, falling back to the part of the email before `@`. A `CHECK` on `users.name` (trimmed, 1–80 characters) backs up the form's check; if it fails, the whole sign-up fails and no Account is created. This doesn't contradict [ADR 0003](adr/0003-flask-is-the-only-door-to-app-tables.md): the trigger runs inside Postgres as the table owner, not through Supabase's REST API, so RLS still refuses every direct request with the publishable key. Since `003b_remove_guest_user.sql`, `users.id` is a foreign key to `auth.users` with `ON DELETE CASCADE`: deleting an Account deletes its User (an Account that still owns pools needs those pools deleted first), and no User can exist without an Account.

**Rename** (`routes/account`): the account page sends `PATCH /api/me` with only `{name}`. The login guard supplies the User, so an `id` or `user_id` in the body is refused and the token decides whose name changes. `UserService.rename_user()` trims and checks the name (1–80 characters, backed by the same `users.name` CHECK) and updates only that row. The User id, its Account, ownership, Picks and Records are untouched, and every read that joins `users` (Pools, Picks, Leaderboards) shows the new name on the next load.

```mermaid
sequenceDiagram
  participant Browser
  participant Kit as SvelteKit server
  participant Auth as Supabase Auth
  participant DB as Postgres trigger
  participant Flask

  Browser->>Kit: POST /signup (email, password, name)
  Kit->>Auth: signUp(email, password, {name})
  Auth->>DB: insert auth.users
  DB->>DB: insert users (same id, name)
  Auth-->>Kit: session
  Kit-->>Browser: 303 / + httpOnly session cookies
  Browser->>Kit: GET / (cookies)
  Kit->>Flask: GET /api/me (Bearer access token)
  Flask-->>Kit: {id, name}
  Kit-->>Browser: page with the name in the header
```

## Request flow: saving a pick

`POST /api/pools/{pool_id}/bets/{bet_id}/picks` carries only `{outcome_id}` and must be
authenticated. `@login_required` verifies the Supabase token (ADR 0001) and
loads the User, so `PickService` receives the logged-in participant instead of
trusting an id from the body. It asks `PoolService` for the pool and rejects the
request when the Pool is not `OPEN`, the Bet has a winner, the Bet belongs to a
different Pool, or the option does not belong to that Bet.
The repository upserts on `(bet_id, user_id)`, so changing a Pick replaces the
previous answer instead of adding a second one.
`GET /api/pools/{pool_id}/picks` requires authentication and returns `{picks: [...]}`
for the Bets of that Pool. It always returns the logged-in User's own Picks (US12,
US48); everyone's Picks on a Bet show once that Bet is revealed, or to the
Creator/Decider once it is closed (US15, US16, US48). Before the reveal, a resolved
Pick carries `results_at_reveal` and hides `is_correct`. The array is empty when there
are no Picks visible to the caller. This behavior is implemented by
`PickService.list_picks()`.

A `user_id` in the body is refused, just like `creator_id` when creating a pool,
so a client cannot impersonate another User by changing an id.

## Patterns, and where to find them

| Pattern | Where | Why |
| :--- | :--- | :--- |
| Layered modules (modular monolith) | `users/`, `pools/` | Each business area can grow on its own without a distributed system |
| Repository | `*/repository.py` | Services don't know how or where data is stored |
| Manual row mapping (Data Mapper idea, no ORM) | `_to_pool()` in `pools/repository.py` | The class forbids ORMs; mapping by hand keeps the SQL/table shape out of the models |
| Dependency injection (by constructor) | `create_app()` in `app.py` | Tests pass fake repositories and a clock they set, and production passes Postgres ones and the system clock. No framework needed |
| Application factory | `create_app()` | Each test gets a fresh app; Gunicorn calls `app:create_app()` |
| Test double (fake) | `tests/fakes.py` | Acceptance tests run without a database (see [testing](testing.md)) |

## Decisions and tradeoffs

### 1. A modular monolith, not MVC or microservices

- **Chosen:** one app, split into modules by business area (`users`, `pools`, `picks`, `resolutions`, `scores`).
- **Why:** a flat "all routes in one file" layout mixed HTTP, rules and SQL in the same functions. Microservices would add network calls and deployments between closely related business areas.
- **Cost:** module boundaries are a convention (rule 2 above), not enforced by the language. We keep them in code review.

### 2. Raw SQL with `psycopg` instead of `supabase-py`

- **Chosen:** SQL through Psycopg on a direct Postgres connection ([ADR 0012](adr/0012-flask-reaches-postgres-directly.md)). Like `supabase-py` before it, this is no ORM: there are no mapped classes, no lazy loading, and no automatic saving.
- **Why:** `supabase-py` sent each table request on its own, so a Bet whose Outcomes failed to save could be left behind. Now each request runs in one transaction, committed before a response under 400 and rolled back otherwise, and the backend no longer depends on the `supabase` library (only the RLS back-door test does, from `requirements-dev.txt`; an import-linter contract keeps it out of the backend packages).
- **Cost:** a new secret, `DATABASE_URL`, holds the database password, and Supavisor's transaction mode forbids server-side prepared statements (`prepare_threshold=None`).

## Adding a module

1. Create a package for the business responsibility with models, a service and
   routes. Add a repository only if it owns persisted data. Register the package
   and its layers in [the import checks](../backend/.importlinter).
2. Pass repositories and collaborating services through the constructor;
   cross-module behavior goes through services rather than direct table access.
3. Build the service in `create_app()` and register its blueprint.
4. Cover its user-story acceptance criteria with tests and use a fake repository
   where persistence is involved.

`picks/` and `scores/` are worked examples of these four steps. `scores/` has no
table of its own, so it has no repository or fake: `ScoreService` reads the Pool
through `PoolService`, the User through `UserService.get_user()` and every Pick
through `PickService.all_picks()`. The authenticated Pick route uses `list_picks()`,
which keeps only the caller's own Picks before a Bet is revealed (US16, US48).
Removing a Member can delete
their Picks, so `PickService` runs it (US38): `Pool.remove()` checks the rules, `PoolService`
deletes the membership, then the Picks go if the Creator asked. The public leaderboard
is empty while the Pool is OPEN (AC 31.6). `ScoreService` only loads; the
counting and ranking live in `scores/models.py`. After the deadline, the
leaderboard includes Users
with Picks and counts wins and losses only on revealed Bets with a Resolution
(US48). It orders by wins descending and losses ascending, sharing competition ranks for
equal Records (1, 2, 2, 4). `GET /api/users/{user_id}/record?pool=…` applies the
same counting to one User over the Pools the caller selects: unknown Pools and
Pools still OPEN are rejected (404/409), a repeated Pool counts once, and the
response names each selected Pool (US32). It also counts the User's Pool wins:
among the selected Pools that `Pool.is_pool_win_eligible()` accepts (resolved and
every Bet revealed, US48), those whose Leaderboard has the User first, alone or tied. `GET /api/users/{user_id}/record/pools`
lists the Pools the page offers to select (US34): `PickService` finds the Pools
the User has Picks in, `PoolService.read_pools()` loads them in one read and drops
those the viewer cannot read, and `ScoreService` keeps the closed ones, marking
those the viewer has Picks in too.

`resolutions/` follows the same shape (US17, US33). It owns
`POST /api/pools/{pool_id}/bets/{bet_id}/resolve` because resolving a free-text
Bet needs both Bets and Picks, and `PoolService` cannot ask `PickService` about
Picks without a cycle, since `PickService` already depends on it. It holds no
rules: `ResolutionService` loads the Pool and calls `Pool.resolve()`, which
checks the Decider and asks the Bet's state, which allows a closed, unresolved Bet, then
lets the Bet read the body by answer type. For a free-text Bet, the Bet asks for
the ids of the Picks to judge through a function from `ResolutionService`, which
calls `PickService.pick_ids_to_judge()`; the map must classify exactly those
Picks. `PoolService.publish_resolution()` then writes either
`winning_outcome_id` or the whole `text_judgements` map in one conditional
update on `bets` (`where resolved = false`, a generated column, and `now` past the Bet's
effective deadline), so a second confirmation finds no unresolved row and gets 409, and a Bet
whose deadline an edit moved later is never resolved early.
Resolution is allowed before a Bet is revealed; until the reveal its result and
judgements are hidden from everyone but the Creator, and it counts in no Record
or Leaderboard (US48). Its route returns the resolved Bet with
`pools.serializers.bet_to_json`, the same JSON as the pool routes.

## Not done yet (on purpose)

- **Rounds.** A future design decision; #29 introduces no Round table.
- **Guards for two Pick races.** Each request is one transaction, but a concurrent Pick can still commit between a check and the write that relies on it. Closing either race takes a SQL guard in the repository ([ADR 0012](adr/0012-flask-reaches-postgres-directly.md)), not a second check or an undo after a failure.
  - A Pick that passed the deadline check can arrive after the Decider's free-text Resolution was validated. That Pick counts as neither a win nor a loss.


## Database access: Flask is the only door

Row-level security is **on** for `users`, `pools`, `bets`, `outcomes`, `picks` and `memberships`, with **zero policies** (migrations 003, #29 and #353, [ADR 0003](adr/0003-flask-is-the-only-door-to-app-tables.md)). With no policy allowing anything, Supabase's REST API refuses every direct read and write made with the publishable key or an Account's token: a `select` returns an empty list (RLS filters out every row), and an `insert`, `update` or `delete` fails with a row-level security error. The publishable key is public by design, so without this anyone could write rows, for example a pool with someone else's `creator_id`, and skip Flask's checks.

**The database keeps the Members** ([ADR 0011](adr/0011-every-join-needs-the-creators-approval.md)): `memberships` holds one row per Pool and User, a pending Join request (`requested`) or a Member (`member`). An `AFTER INSERT` trigger on `pools` makes the Creator a Member, so Flask's Pool insert needs no second write, and a `BEFORE UPDATE OR DELETE` trigger on `memberships` refuses to remove or demote the Creator while the Pool exists (deleting the Pool still cascades). `pools.listed` defaults to false: a new Pool is unlisted.

**Home's list reads the Members too** (US39): `GET /api/pools?scope=mine` reads the Pools whose `memberships` hold a `member` row for the viewer (a subquery in the same statement); `scope=explore` (the default) reads `listed` Pools. One query counts each Pool's Bets instead of loading them. `pools/listing.py` parses `scope`, `status` and `role` and filters status and role on the domain `Pool`, so "closed" stays the Pool's own rule (past the deadline). Search (US40) narrows that same query by name in SQL: `p.name ~* %s` with the pattern as a parameter, every metacharacter escaped unless regex mode is on. Postgres judges a regex, so the repository returns `None` when it refuses one (`InvalidRegularExpression`) and the service answers 400. Flask connects as an owner role with no statement timeout, so the repository bounds a search with `SET LOCAL statement_timeout = '8s'`, which ends with the request's transaction; a search that runs past it fails the request with 500. The Creator filter (US41) adds `p.creator_id = %s`, and the Member filter (US42) adds the same membership subquery for the chosen User on top of the scope, so it narrows and never widens: an unlisted Pool still needs the viewer to be a Member (grilling Q53, Q55).

Flask connects to Postgres directly as the owner role, which bypasses RLS, and enforces who may do what in its services ([ADR 0012](adr/0012-flask-reaches-postgres-directly.md)): every table goes through `DATABASE_URL` (Supavisor transaction mode, `prepare_threshold=None`), one Psycopg pool per worker, and one transaction per request that Flask commits before a response under 400 and rolls back otherwise (`backend/shared/db.py`), so a write spanning several rows (a Bet and its Outcomes, a removed Member and their Picks) is saved whole or not at all. So:

- RLS with no policies is deliberate, not an unfinished setup. Don't add permissive policies and don't point Flask at the publishable key: either reopens the back door.
- `DATABASE_URL` only lives in server environments (both Render services, local `backend/.env`), never in the frontend or in git.
- A new table needs `ALTER TABLE <name> ENABLE ROW LEVEL SECURITY;` in its migration, or it is open to anyone with the publishable key.

**Known limitation:** one Supabase project serves local development, staging and production. They share the same tables and the same database password, so a local `backend/.env` can read and write production data, and a leaked `DATABASE_URL` exposes every environment. Separate projects per environment would fix this; it is not worth the setup for the demo.

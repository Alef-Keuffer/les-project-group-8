# 3. High-level architecture

![PoolWithFriends component diagram](../diagrams/components.svg)

[PlantUML source](../diagrams/components.puml)

PoolWithFriends has two parts of its own: a SvelteKit frontend, which runs on
Cloudflare Workers, and a Flask backend, which runs on Render. It uses two
external systems from Supabase: Supabase Auth for Accounts and sessions, and
PostgreSQL for the application's tables. The browser talks only to the
SvelteKit server. The SvelteKit server calls Flask for application data and
Supabase Auth for the session; only Flask reads and writes the application's
tables. Checked against the code at
[`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3)
(`staging`, 11 December 2026).

**Frontend (SvelteKit).**

- **Web UI**: the Svelte pages and components a person uses. It gets its data
  from the page server and posts its forms there; no browser script calls Flask
  or Supabase.
- **Page server**: each route's load functions and form actions. They read the
  session the hook set up, call Supabase Auth to sign up, confirm an email
  address, log in, log out and reset a password, and call Flask through the API
  client for everything else.
- **Session hook**
  ([`hooks.server.ts`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/hooks.server.ts#L8-L55)):
  runs before every request. It keeps the session in httpOnly cookies, renews
  it with Supabase Auth, and checks the access token's signature against
  Supabase's public signing keys.
- **API client**
  ([`lib/server/api.ts`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/server/api.ts#L49)):
  the one caller of Flask's REST API. It sends the access token as a bearer
  token.

**Backend (Flask).** Each module's routes are part of the REST API under
`/api`.

- **users**: Users and their names.
- **pools**: Pools, their Bets and Outcomes, and Memberships, including Join
  requests ([ADR 0011](../adr/0011-every-join-needs-the-creators-approval.md)).
- **picks**: Picks, including Former Members' Picks, which the Creator may
  delete ([ADR 0008](../adr/0008-picks-outlive-membership.md)). It reads the Pool through pools before saving or showing a Pick.
- **resolutions**: the Decider's Resolution of a Bet. It owns no table and works
  through pools and picks.
- **scores**: Records and Leaderboards, calculated through pools, picks and
  users. It owns no table.
- **shared**: what every module uses: the token verifier, the login and viewer
  guards, the Postgres connection pool and per-request transaction, the input
  checks, the clock and the error
  handlers.

[`create_app()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/app.py#L47-L63)
builds each module's service, hands it the services it depends on, and
registers each module's routes
([§5.3](5-design-patterns.md#53-dependency-injection--choosing-each-services-collaborators-in-one-place)).

**External systems.** Supabase Auth holds Accounts and issues access tokens.
When it creates an Account, a database trigger creates the Account's User.
PostgreSQL holds the application's tables, and Flask reaches them directly
with Psycopg through Supabase's connection pooler, Supavisor
([ADR 0012](../adr/0012-flask-reaches-postgres-directly.md)). Supabase Auth emails
the links to confirm an email address and to reset a password. It is to send
them through a team Gmail account
([ADR 0010](../adr/0010-confirm-email-through-a-team-gmail-account.md)), which is
not implemented yet, so the diagram leaves it out. These are the only emails:
Members get no notifications. The
[Iteration 0 diagram](https://github.com/MESW-LES-2627/les-project-group-8/blob/1b737ad504552c60869e3fe3a4e1461101d5aa08/docs/diagrams/components.puml#L38)
had a planned Notification component for reminders, but no vision or MVP asks
for notifications, so it is gone.

**Why these boundaries.**

- **Session cookies are inaccessible to page scripts.** The browser stores and
  sends the session in `HttpOnly` cookies. The SvelteKit server reads those
  cookies and its server-side API client attaches the access token as a bearer
  token when calling Flask.
- **Flask is the only door to the application tables**
  ([ADR 0003](../adr/0003-flask-is-the-only-door-to-app-tables.md)). Row-level
  security with no policies refuses every direct request made with Supabase's
  public key, so nobody can skip Flask's checks; Flask connects to Postgres
  directly as the table owner, which bypasses RLS
  ([ADR 0012](../adr/0012-flask-reaches-postgres-directly.md)).
- **Tokens are checked locally**
  ([ADR 0001](../adr/0001-verify-supabase-tokens-locally.md)). Both servers check
  a token's signature with Supabase's cached public signing keys instead of
  calling Supabase Auth on every request.
- **One Flask app, split by business area.** A modular monolith, rather than MVC
  layers or microservices: see
  [the decision in the architecture document](../architecture.md#1-a-modular-monolith-not-mvc-or-microservices).
  Modules call each other only through services, and shared depends on no
  module ([dependency rules](../architecture.md#dependency-rules)). The
  dependencies point towards pools: picks needs pools, resolutions needs pools
  and picks, scores needs pools, picks and users, and nothing depends on
  resolutions or scores.

# Design Report — PoolWithFriends

[1. Project overview](#1-project-overview) · [2. Domain discovery and modeling](#2-domain-discovery-and-modeling) · [3. High-level architecture](#3-high-level-architecture) · [4. Future change scenarios](#4-future-change-scenarios-coupling-cohesion-and-design-decisions) · [5. Design patterns](#5-design-patterns) · [6. Code smells and refactorings](#6-code-smells-and-refactorings)

## 1. Project overview

PoolWithFriends is a web application where groups of friends compete, without
money, on who predicts best the events they follow together, such as football
matches, film awards or reality TV. It replaces the forms, spreadsheets and
hand-made scores an organiser uses today. The
[vision](iterations/3/i03.d001-vision.md) describes the product, and the
[MVP](iterations/3/i03.d002-mvp.md) the scope we deliver.

**Users.** A Pool's **Creator** sets it up, approves who joins and, as its
**Decider**, resolves its Bets. **Members** make Picks and compare their
Records on the Leaderboard. The terms follow the [glossary](../GLOSSARY.md).

**What the system does.** It stores Pools and their Bets, manages Memberships
and Join requests, accepts Picks until the Pool's deadline, records
Resolutions, and calculates Records and Leaderboards.

**What shapes the design.**

- **No money.** There are no stakes, odds or prizes, so there are no payments to
  integrate.
- **Fair results.** Members can't see each other's Picks until the deadline, and
  can't change their own after it.
- **External services.** Supabase provides Accounts (Supabase Auth) and the
  database (PostgreSQL). The frontend runs on Cloudflare Workers and the backend
  on Render ([§3](#3-high-level-architecture)).

## 2. Domain discovery and modeling

### 2.1. EventStorming results

![PoolWithFriends EventStorming board](diagrams/eventstorming.drawio.svg)

The board is a single file,
[`eventstorming.drawio.svg`](diagrams/eventstorming.drawio.svg): an SVG image
that also holds its draw.io source.

It redraws the
[Iteration 0 board](https://github.com/MESW-LES-2627/les-project-group-8/blob/1b737ad504552c60869e3fe3a4e1461101d5aa08/docs/diagrams/Prediction-Pools-EventStorming-aligned.drawio.png)
from our EventStorming at the start of the project, in the
[glossary](../GLOSSARY.md)'s current terms: Question → Bet,
Prediction → Pick, Result → Resolution, score → Record, Participant → Member,
Participation → Membership, Organizer → Creator or Decider, and invitation →
Join request ([ADR 0011](adr/0011-every-join-needs-the-creators-approval.md)).

**Processes and responsibilities.** Each red contour is a subdomain:

- **Accounts:** a User creates an Account in Supabase Auth.
- **Pool setup:** a User creates a Pool, or creates one from a Template whose
  Rounds, Bets and Outcomes it copies. The Creator adds Rounds and can delete
  the Pool.
- **Participation:** a User requests to join a Pool. The Creator approves the
  Join request, and can later remove the Member.
- **Bets:** the Creator adds Bets to a Round, sets each Bet's type and maximum
  points, and defines its Outcomes.
- **Picks:** once a Bet has Outcomes, a Member makes a Pick and can change it.
- **Resolution and scoring:** the Decider resolves each Bet and can correct the
  Resolution. Records, the Leaderboard and the statistics follow from it.

**Business rules.** The lilac policies are rules the system applies by itself:

- Whenever a Join request is approved, add its User as a Member.
- Whenever a Round's deadline is reached, lock its Picks.
- Whenever a Bet is resolved or its Resolution corrected, calculate the Records.
- Whenever Records are calculated, update the Leaderboard and the statistics.

Nobody issues a command before *Round deadline reached*: time triggers it, as
the clock at its top right shows.

**Boundaries.** Supabase Auth is the one external system on the board: it keeps
Accounts and logs people in. No external system supplies
results: the Decider resolves each Bet by hand. Members get no notifications,
so no notification system crosses the boundary either.

**Outside the MVP.** The [vision](iterations/3/i03.d001-vision.md) leaves
Templates, multiple Rounds and richer statistics for future work. In the MVP a
Pick counts as a win or a loss rather than points, and a Bet is resolved at most
once, so maximum points and correcting a Resolution are outside it too. The
board keeps them because they came out of the workshop.

**From the board to the domain model.** The aggregates became the main classes
of the [domain model](#22-domain-model), and the flows between them its
associations:

- *Round added* comes before *Bet added to Round*, so a Pool owns its Rounds and
  each Round owns its Bets.
- A Template owns predefined Rounds. A new Pool copies them, Bets and Outcomes
  included, and can then change without changing the Template.
- *Configure Bet type and maximum points* became Bet's subclasses per answer
  type and its `maximumPoints`.
- The deadline policy became the Round's `pickDeadline` and `acceptsPicks(at)`.
- Membership became a class of its own, one per User and Pool.
- Correcting a Resolution triggers recalculating the scores, and Records,
  Leaderboards and Statistics are calculated from Picks and Resolutions, as the
  last two policies say.

### 2.2. Domain model

![PoolWithFriends domain model](diagrams/domain-model.svg)

[PlantUML source](diagrams/domain-model.puml)

The model describes the product of the [vision](iterations/3/i03.d001-vision.md)
in the [glossary](../GLOSSARY.md)'s terms. Like the board, it keeps what is
outside the MVP: Templates, multiple Rounds, numerical and list-selection Bets,
points and Statistics.

**Main concepts.**

- A **User** signs in with an **Account** and can create **Pools**. A Pool
  holds **Rounds**, and each Round holds **Bets** and its own deadline. A new
  Pool can copy a **Template**'s Rounds.
- A **Membership** joins a User to a Pool, one per pair. While `REQUESTED` it is
  a pending Join request; once the Creator approves it, the User is a Member
  ([ADR 0011](adr/0011-every-join-needs-the-creators-approval.md)).
- A multiple-choice **Bet** has 2–10 ordered **Outcomes**. Each **Pick** on it
  selects exactly one Outcome from that Bet. An open-ended Bet has no Outcomes
  and each Pick contains a written answer. A User can make at most one Pick
  per Bet.
- A **Resolution** is the Decider's final decision for one Bet. For a
  multiple-choice Bet, it names exactly one winning Outcome from that Bet.
  For an open-ended Bet, it classifies each submitted Pick as correct or
  incorrect.
- A **Record** counts a User's wins and losses across one or more Pools. A
  **Leaderboard** ranks Users with Picks in a single Pool after its deadline.
  Unresolved Bets contribute neither wins nor losses.

**Modeling choices.**

- **The decider is a role of its own, separate from the creator.** Only a
  Pool's decider
  [resolves its Bets](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L361-L362).
  Today the decider is always the creator, as in the code, which
  [sets the decider to the creator](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L378).
  A third-party decider is outside the MVP
  ([Iteration 0 MVP](iterations/0/i00.d002-mvp.md)), but the role stays in the
  model as its own association.
- **A Pick belongs to a User and a Bet, not to the Membership.** A Pick stays,
  and still counts, after its User leaves or is removed
  ([ADR 0008](adr/0008-picks-outlive-membership.md)).
- **The deadline belongs to the Round.** `acceptsPicks(at)` compares a time with
  it, so the deadline policy needs no stored lock;
  [§5.2](#52-state--what-a-pool-and-a-bet-allow-in-each-phase) derives the
  Pool's phase the same way.
- **A Resolution is separate from its Bet**, at most one per Bet, so an
  unresolved Bet simply has none.
- **Bet has four subclasses, one per answer type.** The
  [Iteration 1 vision](iterations/1/i01.d001-vision.md#accounts-participation-and-bets)
  names four answer types: multiple choice, open-ended, numerical and list
  selection. Each type checks its answers in its own way and has its own data,
  such as Outcomes for multiple-choice and list-selection Bets and a unit for
  numerical ones.
- **Leaderboard and Statistics are separate classes.** They answer different
  questions in the
  [Iteration 1 vision](iterations/1/i01.d001-vision.md#results-scores-and-statistics).
  A Leaderboard ranks the Users of one Pool by their Records, for the whole
  Pool or for one Round, with their positions and position changes. Statistics
  show how the Pool went: each User's accuracy and performance across Rounds,
  and how often each answer was chosen. The Leaderboard is in the MVP and
  Statistics are not, so the code can have one without the other.

**Model and code.** Checked against the code at
[`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3)
(`staging`, 11 December 2026). In
[Iteration 0's code](https://github.com/MESW-LES-2627/les-project-group-8/blob/1b737ad504552c60869e3fe3a4e1461101d5aa08/backend/pools/models.py#L41-L50),
a Pool was a single question with its own deadline, two Outcomes, a decider and
a winning Outcome. Since [ADR 0004](adr/0004-pools-contain-bets.md), a Pool
contains Bets, as in the model. The MVP's code has only what the MVP needs: no
Rounds, so
[the deadline is the Pool's](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L160);
only multiple-choice and open-ended Bets; and no Templates, points or
Statistics. The Pick lock and the Reveal of
[ADR 0009](adr/0009-picks-lock-and-reveal-apart-from-the-deadline.md), which
separate when Picks freeze and when they go public from the deadline, are not
built yet, so the model leaves them out too. Bets have no subclasses: each Bet holds the strategy for its
[answer type](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/answers.py#L30-L34)
([§5.1](#51-strategy--validating-a-picks-answer-by-the-bets-answer-type)).
The Accuracy, which the model puts in Statistics, is calculated from a User's
[Record](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L96-L106)
on the
[Record page](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/components/RecordFigures.svelte#L7-L11).

## 3. High-level architecture

![PoolWithFriends component diagram](diagrams/components.svg)

[PlantUML source](diagrams/components.puml)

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
  requests ([ADR 0011](adr/0011-every-join-needs-the-creators-approval.md)).
- **picks**: Picks, including Former Members' Picks, which the Creator may
  delete ([ADR 0008](adr/0008-picks-outlive-membership.md)). It reads the Pool through pools before saving or showing a Pick.
- **resolutions**: the Decider's Resolution of a Bet. It owns no table and works
  through pools and picks.
- **scores**: Records and Leaderboards, calculated through pools, picks and
  users. It owns no table.
- **shared**: what every module uses: the token verifier, the login and viewer
  guards, the Supabase client, the input checks, the clock and the error
  handlers.

[`create_app()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/app.py#L47-L63)
builds each module's service, hands it the services it depends on, and
registers each module's routes
([§5.3](#53-dependency-injection--choosing-each-services-collaborators-in-one-place)).

**External systems.** Supabase Auth holds Accounts and issues access tokens.
When it creates an Account, a database trigger creates the Account's User.
PostgreSQL holds the application's tables, and Flask reaches them through
Supabase's Data API.
[ADR 0012](adr/0012-flask-reaches-postgres-directly.md) moves Flask to a direct
connection with plain SQL, which is not implemented yet, so the diagram shows
the Data API. Supabase Auth emails the links to confirm an email address
and to reset a password. It is to send them through a team Gmail account
([ADR 0010](adr/0010-confirm-email-through-a-team-gmail-account.md)), which is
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
  ([ADR 0003](adr/0003-flask-is-the-only-door-to-app-tables.md)). Row-level
  security with no policies refuses every direct request made with Supabase's
  public key, so nobody can skip Flask's checks; Flask connects with the secret
  key.
- **Tokens are checked locally**
  ([ADR 0001](adr/0001-verify-supabase-tokens-locally.md)). Both servers check
  a token's signature with Supabase's cached public signing keys instead of
  calling Supabase Auth on every request.
- **One Flask app, split by business area.** A modular monolith, rather than MVC
  layers or microservices: see
  [the decision in the architecture document](architecture.md#1-a-modular-monolith-not-mvc-or-microservices).
  Modules call each other only through services, and shared depends on no
  module ([dependency rules](architecture.md#dependency-rules)). The
  dependencies point towards pools: picks needs pools, resolutions needs pools
  and picks, scores needs pools, picks and users, and nothing depends on
  resolutions or scores.

## 4. Future change scenarios: coupling, cohesion, and design decisions

### 4.1. Scenario 1 — Multiple Rounds and the interaction between Pools and Picks (Iteration 1)

**First documented:** 2026-11-08
([`207e0cb`](https://github.com/MESW-LES-2627/les-project-group-8/commit/207e0cb9f61b89c276054db67bc2453d8cb97bd2)). The
analysis describes the code at [`aec780d7`](https://github.com/MESW-LES-2627/les-project-group-8/tree/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d) (`main`, 8 November
2026), and its code links point to that revision.

#### Change scenario and design context

The application has two related domain areas: **managing competitions** and **recording participants' Picks**. Pool management defines a Pool, its Bets, their possible Outcomes and the deadline for accepting answers. Participation records each User's Pick for a Bet and allows them to change it while answering is open. These responsibilities are implemented in the `pools` and `picks` modules, coordinated by PoolService and PickService within the same Flask application.

At `aec780d7`, every Bet in a Pool shares the Pool's
[`deadline`](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/backend/pools/models.py#L74), and
[`Pool.status()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/backend/pools/models.py#L80-L82) is open until it passes.
When someone submits a Pick,
[`PickService.save_pick()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/backend/picks/service.py#L32-L50) asks
PoolService for the whole Pool. It then finds the Bet, checks whether the Pool
is open and the Bet is unresolved, and verifies that the chosen Outcome belongs
to that Bet. Although the services are separate, PickService
therefore knows the Pool's internal structure and applies rules belonging to
pool management.

We chose [US29](iterations/1/i01.d003-user-stories.md#us29-organize-multiple-rounds-in-a-pool--later) from the detailed requirements linked by the [MVP](iterations/1/i01.d002-mvp.md). Rounds divide a Pool into named stages, each containing its own Bets and deadline. This lets the organizer keep recurring events within one competition instead of creating a separate Pool each time. For example, a Pool covering a TV show's season could have a Round for each episode, grouping the Bets about that episode. Earlier Picks and results remain part of the same Pool as new Rounds are added. One Round could close while another still accepts Picks. Adding this feature would make the existing dependency more complex: PickService would otherwise need to understand the new Round structure and replace its Pool-wide closing check. Our proposal addresses both the feature and this coupling between responsibilities.

The relevant implementation boundaries are [PoolService](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/backend/pools/service.py) and [PickService](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/backend/picks/service.py).

#### Coupling and cohesion analysis

**Integration strength.** The current interaction combines model coupling, because PickService understands Pool, Bet and Outcome structures, and functional coupling, because it applies pool-related business rules. The validation operation moves this interaction towards contract coupling: PickService needs to understand the request and its success or rejection, while PoolService owns the rules behind that response. This reduces shared knowledge.

**Distance.** We measure distance in the source code. `picks` and `pools` are separate modules of the backend, so PickService and the Pool are far apart, and the change keeps them so. Pool, PoolService and a future Round are in the same module, `pools`, so they are close. Keeping Round and Bet authoring together keeps their necessary joint changes local. A separate Round service would put a strong relationship, a Round's need for its Pool's authority and its Bets, between parts that are far apart.

**Volatility.** Competition structure and participation rules belong to our core prediction domain, where further evolution is expected. US29 provides a concrete example of changing deadline rules. The structure PickService reads also changed twice in the week before `aec780d7`: Outcomes became two to ten, in order ([`938bfea`](https://github.com/MESW-LES-2627/les-project-group-8/commit/938bfeaae0f1e8dd4543e8ca08af5a804f676830)), and Pools came to contain Bets, each with its own Picks ([`dc58c9a`](https://github.com/MESW-LES-2627/les-project-group-8/commit/dc58c9aae7f4acf07ab6083169967e83c9639dff), [ADR 0004](adr/0004-pools-contain-bets.md)). The refactoring does not make these business rules less volatile. A later change to deadline ownership could stay within pool management while the validation contract remains stable. Changes to that contract would still affect PickService.

Each link, before → after the proposed change. The last column names each
combination of strength and distance as Khononov's
[balanced coupling model](https://github.com/vladikk/modularity/blob/main/skills/balanced-coupling/SKILL.md)
does, where balance = (strength XOR distance) OR NOT volatility: high cohesion
(strong and close) and loose coupling (weak and far) are balanced, and tight
coupling (strong and far) is balanced only if the shared knowledge rarely
changes.

| Link | Strength | Distance | Volatility | Balance |
| :- | :- | :- | :- | :- |
| PickService → Pool, Bet and Outcome | Model and functional: it finds the Bet and checks the deadline, the result and the Outcome → contract: it only asks whether the Pick is allowed | Far: `picks` → `pools` | Often: two changes in the week before `aec780d7`, and US29 changes the deadline rule → rarely for the contract, an estimate: its answer stays "allowed" or "rejected, and why" while the rules behind it change | Tight coupling on volatile knowledge, unbalanced → loose coupling, balanced |
| PoolService → Pool → Round | – → functional: PoolService applies each Round's deadline | Close: all in `pools` | Often, like the rules | – → high cohesion, balanced |
| Frontend → a Pool's JSON (`deadline`, `status`) | Model: the pages know the Pool's one deadline and status | Far: another application, through the REST API | Often: US29 changes it | Tight coupling on volatile knowledge, unbalanced → unchanged |

The last link stays unbalanced: the Pool pages know the shape of a Pool, which US29 changes. The proposal does not fix it, so the pages change with the API (see the impact below).

Cohesion improves because PoolService owns competition availability rules and PickService owns participant answers. This follows Khononov's balance because strong relationships remain local within pool management, while less knowledge crosses into the Picks module.

#### Alternatives, decision, and consequences

We compared three options:

| Option | Benefits | Drawbacks | Complexity |
| :- | :- | :- | :- |
| **PickService learns Rounds.** It finds the Bet's Round and checks the Round's deadline itself. | The smallest change: no new contract between the services. | PickService knows even more of the Pool's structure (Pool, Round, Bet, Outcome), so model and functional coupling grow, and each new deadline rule changes `picks` as well as `pools`. | Low at first, growing with each rule. |
| **PoolService checks the Pick** (chosen). PickService asks it whether a Pick is allowed. | The Pool's rules stay in `pools`; PickService only needs the answer, which is contract coupling. | PoolService's interface grows, and the contract must define its rejections without exposing Rounds. | Medium: one operation, its errors and its tests. |
| **A separate Round service.** Rounds get their own service, in a module of their own or deployed on its own. | Round rules change in one place, apart from the rest of the Pool. | A Round needs its Pool's authority and its Bets, so the Round service and `pools` would call each other. Deployed on its own, it adds network calls and a deployment without a business boundary of its own. | High. |

The proposed decision is to keep Round authoring within pool management and
introduce an explicit validation operation on PoolService when implementing
multiple Rounds in a subsequent sprint.

Round will belong to pool management, with Pool remaining the authoring aggregate
root established by [ADR 0004](adr/0004-pools-contain-bets.md). Pool remains responsible for the organizer's authority and the arrangement of its Rounds, each Round determines when its Bets accept Picks. Existing Pools can be treated as having one Round, and adding another must preserve earlier answers and results. Round uses the same language and ownership rules as Pool and Bet, so this change does not justify a new bounded context.

PickService will ask PoolService whether a Pick is allowed through an explicit
operation, such as `validate_pick_target()`. PoolService will check the Bet's
relationship to the Pool, the Round's deadline, whether the Bet is unresolved
and whether the Outcome is valid. PickService will retain responsibility for
recording or replacing the participant's answer. Reading saved Picks should
also use an interface that hides how Bets are grouped into Rounds.

**Impact beyond the two services.** `Pool.deadline` and `Pool.status()` would
move to Round, and a Bet would belong to a Round instead of
[directly to its Pool](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/backend/pools/models.py#L61). Everything that reads
the Pool's one deadline or status changes with them:

- **Repository**: `SupabasePoolRepository` selects, saves and reads the deadline
  ([L13](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/backend/pools/repository.py#L13),
  [L42](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/backend/pools/repository.py#L42),
  [L96](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/backend/pools/repository.py#L96)); it would read and save Rounds
  with their Bets.
- **Migrations**: the deadline is a column of `pools`
  ([`001_init.sql`](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/backend/migrations/001_init.sql#L11)). A new migration
  would add a table of Rounds, give each existing Pool one Round with the Pool's
  deadline, move its Bets into that Round, and drop the column.
- **PoolService and routes**: adding a Bet
  [checks that the Pool is open](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/backend/pools/service.py#L50-L51), creating
  a Pool [validates one deadline](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/backend/pools/service.py#L112-L123), and a
  Pool's JSON has [one `deadline` and one `status`](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/backend/pools/routes.py#L45-L46).
  Each would become per Round, which changes the API the frontend calls.
- **Pool pages**: the [types](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/frontend/src/lib/types.ts#L19-L20), the
  [Pool card](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/frontend/src/lib/components/PoolCard.svelte#L22), the
  [Pool form](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/frontend/src/lib/components/PoolForm.svelte#L82-L91) and
  [its action](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/frontend/src/routes/pools/new/+page.server.ts#L27-L35), the
  [status badge](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/frontend/src/lib/components/StatusBadge.svelte#L4-L8), the
  [Bet card](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/frontend/src/lib/components/BetCard.svelte#L54) and the
  [Pool page](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/frontend/src/routes/pools/%5Bid%5D/+page.svelte#L23-L28)
  show or ask for one deadline and status per Pool.
- **Tests**: the [fake repository](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/backend/tests/fakes.py) and acceptance
  tests such as
  [`test_us2_create_pool.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/backend/tests/acceptance/test_us2_create_pool.py)
  and [`test_us10_pick.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/backend/tests/acceptance/test_us10_pick.py)
  build Pools with one deadline.

**Costs.** This keeps changes to competition structure and deadlines together
while letting PickService focus on saving answers. In exchange, PoolService's
interface grows by the validation operation and by a way to read a Pool's Bets
that hides their Rounds, and the contract must define its rejections without
exposing Round internals. Existing Pools need the data migration above, which
must keep their Picks and results. The repository, routes, pages and tests above
change in the same release, because the API changes.

#### Since then (`b1216dd`)

At [`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`, 11 December 2026), Rounds are not
built yet: the deadline is still [the Pool's](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L160).
The Pick rules did leave PickService, but for the Pool itself rather than a
PoolService operation: [`Pool.answer()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L341-L350)
checks that the User is a Member, that the Bet is in the Pool and still takes
Picks, and reads the answer, and
[`PickService.save_pick()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/service.py#L100-L113) saves what
it returns. The deadline rule has kept moving, as the volatility above expected:
[ADR 0009](adr/0009-picks-lock-and-reveal-apart-from-the-deadline.md) gives a
Pool and each of its Bets a Pick lock, a deadline and a Reveal instead of one
deadline. It is not built yet, but it changes the same rule, now inside
`Pool.answer()` rather than in PickService.

### 4.2. Scenario 2 — Supporting open-ended Bets alongside multiple-choice Bets (Iteration 2)

**First documented:** 2026-11-20
([`428778b`](https://github.com/MESW-LES-2627/les-project-group-8/commit/428778bdf1eec291c44569bbf21d91a9fd411a5c)). The
analysis describes the code at [`58f3a2cb`](https://github.com/MESW-LES-2627/les-project-group-8/tree/58f3a2cb136bdc3def7e1a93b6a1df8117044ef2) (`main`, 20 November
2026), and its code links point to that revision.

#### Change scenario and design context

An organizer running a football prediction Pool may want to ask “Who will
score first?” without listing every possible player. [US28](iterations/2/i02.d003-user-stories.md#us28-create-and-answer-an-open-ended-bet--later)
describes this feature, and the [vision domain model](https://github.com/MESW-LES-2627/les-project-group-8/blob/58f3a2cb136bdc3def7e1a93b6a1df8117044ef2/docs/diagrams/1/DomainModel.puml)
already includes `OpenEndedBet`. This scenario uses the current shared Pool
deadline and can be implemented independently of the Rounds proposal.

At `58f3a2cb`, each Bet has two to ten predefined Outcomes. Radio buttons and dropdowns
are two presentations of the same choice format
([ADR 0004](adr/0004-pools-contain-bets.md)). `PoolService` validates the
option list when creating a Bet. `PickService` loads the Pool, finds the Bet,
checks whether it accepts Picks, and verifies that the submitted `outcome_id`
belongs to it. The repository stores the Outcome ID, and `ScoreService`
compares it with the winning Outcome when computing Records.
[PoolService](https://github.com/MESW-LES-2627/les-project-group-8/blob/58f3a2cb136bdc3def7e1a93b6a1df8117044ef2/backend/pools/service.py#L114-L127) · [PickService](https://github.com/MESW-LES-2627/les-project-group-8/blob/58f3a2cb136bdc3def7e1a93b6a1df8117044ef2/backend/picks/service.py#L46-L59) · [Pick repository](https://github.com/MESW-LES-2627/les-project-group-8/blob/58f3a2cb136bdc3def7e1a93b6a1df8117044ef2/backend/picks/repository.py#L25-L29) · [ScoreService](https://github.com/MESW-LES-2627/les-project-group-8/blob/58f3a2cb136bdc3def7e1a93b6a1df8117044ef2/backend/scores/service.py#L26-L28)

The first implementation will let organizers create a text Bet without an
option list and let participants submit, retrieve, and replace a text Pick.
Both formats follow the same rules for identity, deadline, and visibility.
Each User has at most one Pick per Bet. A blank, oversized, or otherwise
invalid answer leaves the previous Pick intact. Before the deadline, a User
can read only their own Picks. From the deadline onward, the existing reveal
rule applies to both formats.

#### Coupling and cohesion analysis

**Strength.** `PickService` is coupled to the Pool and Bet models because it
traverses `pool.bets` and reads Bet options and resolution state. It also relies
on their behavior to decide whether a Pick can be saved. A second dependency
is the assumption that every answer is an Outcome ID. That assumption connects
authoring, submission, persistence, API serialization, frontend rendering, and
scoring. Representing `ChoiceAnswer` and `TextAnswer` explicitly and placing
format-specific validation behind an `AnswerValidationStrategy` contract lets
the shared submission flow depend on a validation operation and its result.
Each strategy owns the rules for its answer format. `PickService` still depends
on Pool structure, and the strategies need the Bet's answer configuration.
The two modules also need to agree on the Bet's declared answer type.

**Distance.** We measure distance in the source code, as in Scenario 1.
`pools`, `picks` and `scores` are separate modules of the backend, so they are
far apart. Keeping answer validation inside `picks` limits the number of
modules involved when a format rule changes. The answer
representation also crosses the HTTP boundary. Flask serializers, OpenAPI,
SvelteKit types, form actions, and components must agree on the payload and
response fields. Keeping the existing choice payload reduces coordination for
current clients. Adding text still requires a database migration and changes
on both sides of the API.
[OpenAPI](https://github.com/MESW-LES-2627/les-project-group-8/blob/58f3a2cb136bdc3def7e1a93b6a1df8117044ef2/docs/iterations/2/i02.d007.openapi.yaml#L610-L615) · [Frontend types](https://github.com/MESW-LES-2627/les-project-group-8/blob/58f3a2cb136bdc3def7e1a93b6a1df8117044ef2/frontend/src/lib/types.ts#L56-L61) · [Bet form](https://github.com/MESW-LES-2627/les-project-group-8/blob/58f3a2cb136bdc3def7e1a93b6a1df8117044ef2/frontend/src/lib/components/BetForm.svelte#L58-L63) · [Bet card](https://github.com/MESW-LES-2627/les-project-group-8/blob/58f3a2cb136bdc3def7e1a93b6a1df8117044ef2/frontend/src/lib/components/BetCard.svelte#L66-L82)

**Volatility.** Volatility is the likelihood that a component will need to
change over time. We expect answer-format validation to have higher volatility
than the shared Pick submission flow. US28 leaves text limits open, so the text
validator is likely to change as the team agrees on accepted input. The vision
also includes numerical and list-selection Bets, making additional validators
plausible. Choice validation has lower expected volatility because the existing
rule that an Outcome must belong to its Bet is already defined and tested.

The one-Pick-per-User-and-Bet invariant and identity checks have lower expected
volatility because the planned formats use the same participation rules.
Deadline and visibility logic may change when Rounds are introduced, as analyzed
in Scenario 1. Resolution and scoring are likely to change when the team defines
how text answers are judged. API serializers, frontend forms and repository
mappings will change when a new answer format is introduced, while adjustments
to an existing format's validation should usually stay within its strategy,
tests and any matching UI hints. These are qualitative expectations based on
the backlog and unresolved requirements. The Strategy contract is intended to
keep the common submission flow stable as format-specific rules evolve, at the
cost of maintaining that contract and the selection of strategies.

Each link, before → after the proposed change, with the balance named as in
Scenario 1:

| Link | Strength | Distance | Volatility | Balance |
| :- | :- | :- | :- | :- |
| PickService → the Bet's Outcomes | Model and functional: it reads `bet.options` and applies the rule that an answer is one of them → contract: it asks the strategy for the Bet's answer type for a validated answer | Far: `picks` → `pools` → close: the strategies are in `picks` | Often: US28 adds text, and the vision adds numerical and list-selection Bets → rarely for the contract, an estimate: it stays "a validated answer, or a `ValidationError`" as formats are added | Tight coupling on volatile knowledge, unbalanced → high cohesion, balanced |
| Answer strategies → the Bet's answer configuration | – → model: each strategy reads the Bet's settings for its format, and both modules must agree on the answer type | Far: `picks` → `pools` | Often: each new format brings its own settings | – → tight coupling on volatile knowledge, unbalanced |
| Pick storage, API and pages → the answer's shape | Model: the repository, the OpenAPI, the frontend types and the Bet card all assume one `outcome_id` | Far: across modules and the REST API | Often: each new format changes it | Tight coupling on volatile knowledge, unbalanced → unchanged |

The last two links stay unbalanced. The typed answer is mapped at each
boundary, so a new format still changes storage, the API and the pages, and the
strategies depend on how `pools` describes each format.

**Cohesion.** The `pools` module defines which answer format a Bet accepts and
validates its configuration. The `picks` module validates and stores a User's
answer and owns the common submission and visibility rules. The `scores`
module calculates Records and ranks. Keeping one submission flow gives
both formats the same identity, deadline, and replacement behavior.

#### Alternatives, decision, and consequences

We compared three options:

| Option | Benefits | Drawbacks | Complexity |
| :- | :- | :- | :- |
| **Two optional fields on the domain Pick.** | The smallest model change. | Every consumer must work out which field is present, and the model needs an invariant against Picks with both fields or neither. | Low at first, spread across every consumer. |
| **One typed answer and one submission flow** (chosen). A Pick contains either `ChoiceAnswer` or `TextAnswer`. | The valid shapes are explicit, and each format's validation is in one place. | Mapping code at the API and persistence boundaries. | Medium. |
| **Separate submission services for choice and text.** | Each service could evolve on its own. | Both need the same identity, deadline, replacement and privacy rules, which must be kept in step. | High for two simple formats. |

Within the chosen option, format validation can use functions selected inside
PickService or Strategy implementations behind one interface. Functions have
less setup for two formats. Strategy localizes changes as formats gain
different rules, but adds an interface, implementations and a selection
mechanism.

**Decision for the next implementation sprint.** Choose option 2. Introduce
a Bet answer type (`choice` or `text`) independently of its presentation,
and give Pick one typed `answer`. Keep one `PickService` and apply the
**Strategy pattern** to answer validation within the `picks` module. Define
an `AnswerValidationStrategy` interface with an operation such as
`validate(payload, bet_configuration) -> Answer`, returning a validated
`ChoiceAnswer` or `TextAnswer` or raising the existing `ValidationError`.
`ChoiceAnswerValidator` checks that the supplied Outcome belongs to the Bet.
`TextAnswerValidator` trims text and checks the limit agreed by the team before
implementation. A mapping from Bet type to validator selects the strategy.
An unsupported type produces a validation error before any Pick is saved.

PickService keeps the common identity, availability and replacement checks,
invokes the selected strategy, and passes the validated answer to its
repository. PoolService continues to validate Bet configuration when authoring.
This choice follows the expected evolution toward further Bet types and gives
each format one place for its validation rules. The extra interface and
selection mapping add complexity for the initial two formats. A new format
requires a strategy and a mapping entry, together with API, storage and UI
support. A change to the shared validation contract can affect every strategy.

Keep the existing `outcome_id` field in choice requests and responses.
Add `answer_text` for text requests and responses. Reject requests that
supply both fields, supply neither, or use the wrong field for the Bet type.
In PostgreSQL, keep both formats in the existing Picks table, enforce that
exactly one answer column is populated, and retain the foreign key for
choice Outcomes and the uniqueness of `(bet_id, user_id)`. Mark existing
Bets as `choice` and preserve their Picks and winning Outcomes. The
repository maps the two storage columns to the typed domain answer.
[Pick repository](https://github.com/MESW-LES-2627/les-project-group-8/blob/58f3a2cb136bdc3def7e1a93b6a1df8117044ef2/backend/picks/repository.py#L43-L48) · [Schema migration](https://github.com/MESW-LES-2627/les-project-group-8/blob/58f3a2cb136bdc3def7e1a93b6a1df8117044ef2/backend/migrations/20261104210948_pool_contains_bets.sql#L40-L47)

The first release will support creation, submission, editing, and reveal
for text Bets. While the team defines how to judge equivalent text answers,
the Resolve endpoint will reject text Bets and their Picks will contribute
zero wins and zero losses. A User with only a text Pick can still appear
with a `0/0` Record, as a User with only an unresolved choice Pick can today.
The cost of this staged delivery is that organizers can collect and reveal
text answers before they can score them.

The sprint acceptance checks will cover creation without options, saving
and reloading a text Pick, preserving the previous answer after an invalid
replacement, and revealing both answer formats at the same deadline.
Each strategy will have focused tests for valid and invalid answers. Submission
tests will check selection by Bet type and that a validation error preserves
the saved Pick.
An existing choice Bet and its saved Picks must still work through the
same API after migration.

#### Since then (`b1216dd`)

At [`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`, 11 December 2026), open-ended Bets
are built ([migration](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/migrations/20261125120000_open_ended_bets.sql)),
with answers of up to 500 characters. The Decider can also resolve one, by
judging each of its Picks correct or not
([US33](iterations/3/i03.d003-user-stories.md#us33-resolve-an-open-ended-bet--done)),
so text Picks count towards Records. That replaced the staged delivery above,
where Resolve rejected text Bets.

The first implementation followed the decision: `AnswerValidationStrategy` and
its two validators were in
[`picks/answers.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/picks/answers.py#L23-L59), and
PickService chose one by the Bet's answer type on every request
([`save_pick`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/picks/service.py#L84-L86)). Two
refactorings then moved the strategy and widened its job:

- **The Bet holds its strategy**
  ([`0037c52`](https://github.com/MESW-LES-2627/les-project-group-8/commit/0037c52a778a7dbeac2027413ddc14dd6e49aacb)). The Data
  Class smell of [§6.2](#62-data-class--pool-bet-and-leaderboardentry) showed
  that the Pool's rules lived in the services, and that `PickService` knew a
  Bet had a Strategy. The strategies moved to
  [`pools/answers.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/answers.py#L71-L87), and the
  repository gives each Bet the strategy for its
  [answer type](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/answers.py#L30-L34) when it builds the Bet.
  PickService now calls `Pool.answer()` and never sees a strategy.
  `ChoiceAnswer` and `TextAnswer` moved with them, which avoids a
  `pools` ↔ `picks` cycle.
- **The strategy reads the Resolution too**
  ([`acb95e1`](https://github.com/MESW-LES-2627/les-project-group-8/commit/acb95e196d1740dead23a916637d7ef01e5a7598)).
  Resolving text Bets (US33) had added a branch on the answer type to
  `Bet.resolve`, while the same Bet already handed its answers to the strategy.
  `AnswerStrategy` now has `parse_answer` and `parse_resolution`, so each type
  keeps its rules for a Pick and for a Resolution in one class
  ([`TextAnswerStrategy`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/answers.py#L114-L137)).

In the terms of the table above, moving the strategies into `pools` puts each
one next to the Bet whose settings it reads, so the link from the strategies to
the Bet's answer configuration is now close: high cohesion instead of tight
coupling. The last link is still unbalanced, because storage, scoring and JSON
still branch on the answer type, as
[§5.1](#51-strategy--validating-a-picks-answer-by-the-bets-answer-type) lists
among the pattern's disadvantages.

## 5. Design patterns

[5.1. Strategy](#51-strategy--validating-a-picks-answer-by-the-bets-answer-type) · [5.2. State](#52-state--what-a-pool-and-a-bet-allow-in-each-phase) · [5.3. Dependency Injection](#53-dependency-injection--choosing-each-services-collaborators-in-one-place) · [5.4. Layered Architecture](#54-layered-architecture--separating-business-rules-from-http-and-storage) · [5.5. Aggregates](#55-aggregates--deciding-which-objects-must-change-together) · [5.6. Repositories](#56-repositories--keeping-the-database-behind-collections-of-aggregates) · [5.7. Value Objects](#57-value-objects--describing-answers-results-and-references-without-identity) · [5.8. Entities](#58-entities--what-makes-a-user-pool-bet-or-pick-the-same-thing) · [5.9. Facade](#59-facade--one-door-from-the-page-server-to-flask) · [5.10. Side-Effect-Free Functions](#510-side-effect-free-functions--the-pool-decides-the-repository-writes)

Each section describes the pattern at the commit cited there, then compares
it with [`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`, 11 December 2026) as the Iteration 4 snapshot.

### 5.1. Strategy — validating a Pick's answer by the Bet's answer type

Implements the decision of [Scenario 2](#42-scenario-2--supporting-open-ended-bets-alongside-multiple-choice-bets-iteration-2).
The implementation and figure below describe [`232377a`](https://github.com/MESW-LES-2627/les-project-group-8/tree/232377afd8229e2fc095c6ec842c3baa9a766341) (6 December 2026).

#### Problem in context

Two requests send a payload whose rules depend on the Bet's answer type: a
Member's Pick and the Decider's Resolution. Each is checked against two kinds
of rules before anything is written:

- **Rules every Bet shares**, in the Pool. For a Pick: the User is a Member,
  the Bet is in the Pool, the Pool is open and the Bet is unresolved
  ([`Pool.answer`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L271-L277)).
  For a Resolution: the Bet exists, the User is the Decider, the Bet is
  unresolved and the deadline has passed
  ([`Pool.resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L286-L292)).
- **Rules of the Bet's answer type**. For a choice Bet, the answer and the
  winning Outcome are the id of one of the Bet's Outcomes. For a text Bet, the
  answer is trimmed text of 1 to 500 characters, and the Resolution judges
  every text Pick as correct or not. Each type refuses the other's fields.

Answer types are an open set: every new kind of Bet (a number, a date, a
ranking) brings its own rules for a valid answer and a valid Resolution. With
one type, its rule sat inline in `save_pick`, after the shared checks
([`save_pick` at `5457dfb`, lines 55–61](https://github.com/MESW-LES-2627/les-project-group-8/blob/5457dfb58ed400ece87c899bdf5ea5475524d15e/backend/picks/service.py#L55-L61)).
Growing that into one branch per type means:

- every new type edits the methods that enforce the shared rules;
- the code that asks for an answer or a Resolution must know every type and
  test which one it has.

The design question is how to add a pair of rules, one for the Pick and one
for the Resolution, without changing how the Pool checks who may act and when.

#### The pattern: selection and implementation

**Pattern and rationale.** We applied
[Strategy](https://refactoring.guru/design-patterns/strategy). Reading what is submitted for a Bet is a family of algorithms with a variant per answer type, and which variant applies depends on the Bet. Each variant is a class behind one interface, and each Bet holds the one for its type. Choosing the strategy and using it happen in different places:

- **Choice**, once, when the pool repository builds a Bet from its row:
  [`_to_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/repository.py#L247-L259)
  calls [`answer_strategy_for(answer_type)`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/answers.py#L154-L155)
  and gives the result to the Bet.
- **Use**, on every Pick and every Resolution:
  [`Pool.answer`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L269-L278)
  and [`Pool.resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L280-L294)
  run the shared rules and call
  [`bet.parse_answer(payload)`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L117-L119)
  or [`bet.resolve(payload, pick_ids)`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L125-L133),
  which delegate to `self.answer_strategy`.

Nothing on the use side names a concrete strategy or tests the answer type.
`Pool`, `Bet`,
[`PickService.save_pick`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/picks/service.py#L94-L107)
and
[`ResolutionService.resolve_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/resolutions/service.py#L14-L20)
run the same lines for every Bet, whichever strategy it holds.

**Why pass a function for the Picks?** A choice Bet already has everything
needed to check the winner in its Outcomes. Resolving a text Bet requires
information from another module. [`ResolutionService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/resolutions/service.py#L14-L20)
passes a function that can fetch the Pick ids. The strategy decides whether
and when to call it.

| Submission to the Decider's endpoint | What the strategy checks | Reads Pick ids? |
| --- | --- | --- |
| [Choice winner](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/answers.py#L104-L111) | The winning id belongs to this Bet's Outcomes. | Never |
| [Text judgements with a non-boolean value](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/answers.py#L127-L134) | Rejects the malformed judgements before checking coverage. | No |
| [Well-formed text judgements](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/answers.py#L135-L137) | The submitted ids must match the Bet's Pick ids exactly. | Yes |

Fetching the ids up front would make every choice Resolution pay for a read
it cannot use. Passing `PickService` itself would give the strategies access
to operations such as saving Picks. The callback exposes just the one query
they need. Its cost is that a call to `parse_resolution` can now involve a
database read, even though its signature mentions no repository.

**What if the query misses a Pick?** If a query returns only part of
the Pick list, a perfect match against that list would still leave Picks
unjudged. [`PickService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/picks/service.py#L86-L92) compares the number of
ids with the total before the strategy sees them. The [US33 test](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/tests/acceptance/test_us33_resolve_open_ended.py#L140-L152)
submits a judgement for every visible id and expects a rejection with the
Resolution and Records unchanged.

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Strategy | [`AnswerStrategy`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/answers.py#L71-L87): `parse_answer(payload, bet)` and `parse_resolution(payload, bet, pick_ids)` | The interface every answer type implements. `answer_type` names the type it handles. |
| ConcreteStrategy | [`ChoiceAnswerStrategy`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/answers.py#L90-L111) | The answer's `outcome_id` and the Resolution's `winning_outcome_id` must be one of `bet.options`. Returns a `ChoiceAnswer` or a `ChoiceResolution`. |
| ConcreteStrategy | [`TextAnswerStrategy`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/answers.py#L114-L137) | The answer's `answer_text` is trimmed, 1–500 characters. The Resolution's `judgements` must classify every text Pick, whose ids `pick_ids` returns. Returns a `TextAnswer` or a `TextResolution`. |
| Context | [`Bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L102-L133): field `answer_strategy`, methods `parse_answer` and `resolve` | Delegates to its strategy and passes itself, so the choice strategy can read `options`. `resolve` stores the strategy's result in `resolution`. `Bet.answer_type` is read from the strategy, so the two cannot disagree. |
| Client that chooses | [`_to_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/repository.py#L247-L259), with [`answer_strategy_for`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/answers.py#L140-L155) | Maps the stored `answer_type` to its strategy. Strategies keep no state, so each type has one shared instance. The map is checked at startup: a type without a strategy stops the app. |
| Code that uses | [`Pool.answer`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L269-L278) and [`Pool.resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L280-L294), called by [`PickService.save_pick`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/picks/service.py#L94-L107) and [`ResolutionService.resolve_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/resolutions/service.py#L14-L20) | Run the shared rules, then ask the Bet; the services save the result. |

**Illustration:**

```mermaid
classDiagram
    direction LR
    class SupabasePoolRepository {
        <<Client>>
        +get_pool(pool_id) Pool
    }
    class PickService {
        +save_pick(pool_id, bet_id, payload, user) Pick
    }
    class ResolutionService {
        +resolve_bet(pool_id, bet_id, payload, user) Bet
    }
    class Pool {
        +bets: tuple~Bet~
        +answer(bet_id, payload, by) Answer
        +resolve(bet_id, payload, by, pick_ids) Bet
    }
    class Bet {
        <<Context>>
        +options: tuple~Outcome~
        +answer_strategy: AnswerStrategy
        +resolution: Resolution
        +answer_type() AnswerType
        +parse_answer(payload) Answer
        +resolve(payload, pick_ids)
    }
    class AnswerStrategy {
        <<Strategy>>
        +answer_type: AnswerType
        +parse_answer(payload, bet) Answer
        +parse_resolution(payload, bet, pick_ids) Resolution
    }
    class ChoiceAnswerStrategy {
        <<ConcreteStrategy>>
        +parse_answer(payload, bet) ChoiceAnswer
        +parse_resolution(payload, bet, pick_ids) ChoiceResolution
    }
    class TextAnswerStrategy {
        <<ConcreteStrategy>>
        +parse_answer(payload, bet) TextAnswer
        +parse_resolution(payload, bet, pick_ids) TextResolution
    }
    SupabasePoolRepository ..> Bet : chooses, with answer_strategy_for(answer_type)
    PickService ..> Pool : answer(bet_id, payload, by)
    ResolutionService ..> Pool : resolve(bet_id, payload, by, pick_ids)
    Pool ..> Bet : uses, with parse_answer and resolve
    Bet o--> "1" AnswerStrategy : answer_strategy
    AnswerStrategy <|.. ChoiceAnswerStrategy
    AnswerStrategy <|.. TextAnswerStrategy
```

*Figure: Strategy in the `pools` module. The repository chooses each Bet's
strategy; `Pool` and the services only use the Bet.*
[PlantUML source](diagrams/3/answer-strategy.puml)

#### Consequences and alternatives

**Advantages.**

- *A new answer type needs no new branch to choose its rules.* It needs an `AnswerType` value,
  one `AnswerStrategy` subclass with both methods and its entry in
  [`_STRATEGIES`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/answers.py#L144-L146).
  `Pool.answer` and `Pool.resolve` do not change, so the shared rules are not
  touched for each new type.
- *One place per type.* Each type's rules for answers and Resolutions are one
  class, apart from the shared rules and from the other types.
- *The rules always match the Bet.* No caller maps types to strategies, so
  none can apply the wrong one.

**Disadvantages.**

- *Indirection.* `Pool.answer` and `Pool.resolve` do not show what a valid
  answer or Resolution is. A reader follows the Bet into `answers.py` and has
  to know which strategy the repository chose for that Bet.
- *Every place that builds a Bet must choose.* A Bet built without a strategy
  gets the choice one, the
  [field's default](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L110).
- *The accepted fields still name every type.* The allow-lists in
  [`save_pick`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/picks/service.py#L96-L97)
  and [`Bet.resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L131-L132)
  list each type's field, so a type with a new field edits them too.
- *Code outside the Bet still branches on the type.* Bet creation
  ([`parse_new_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L341-L356)),
  scoring
  ([`_is_correct`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/scores/models.py#L39-L44)),
  storage
  ([`_answer_columns`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/picks/repository.py#L64-L77),
  [`_to_resolution`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/repository.py#L262-L267),
  [`publish_resolution`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/service.py#L100-L108))
  and JSON
  ([`_resolution_to_json`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/serializers.py#L90-L95),
  [`pick_to_json`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/picks/routes.py#L62-L63))
  each have a branch per type, so a new type edits them too. The strategy
  keeps to one job, parsing what a Bet receives; one that also knew database
  columns or the API's format would tie the domain to the schema and to HTTP.
- *More classes than two types need.* A conditional would be shorter today;
  the classes pay off as types are added.

**Alternatives.**

- *A conditional on `bet.answer_type` in the Pool or the Bet.* `Bet.resolve`
  worked this way before this change
  ([`Bet.resolve` at `492cf5e`, lines 141–156](https://github.com/MESW-LES-2627/les-project-group-8/blob/492cf5ec237f946827d30015dc187a15b5f60ff0/backend/pools/models.py#L141-L156)).
  Shortest with two types, but every new type edits the methods with the
  shared rules, and choosing the rules and using them become the same code.
- *The caller chooses the strategy*, our first version: `PickService` held a
  map from answer type to strategy and looked one up on every request
  ([`save_pick` at `28e3f6d`, lines 84–86](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/picks/service.py#L84-L86)).
  Same classes, but the code that used the strategy also chose it, and the Bet
  was plain data. [§6.2](#62-data-class--pool-bet-and-leaderboardentry) moved
  the choice to where the Bet is built.

#### Iteration 4 — the same strategies under a new deadline rule

US45 lets the Creator close picking early. A Member can therefore lose the
right to submit an otherwise valid answer while the Bet's options and answer
type stay exactly the same. [`Pool.close_picking`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L230-L237)
moves the deadline to the current time. [`Pool.answer` and `Pool.resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L341-L366)
take `now` explicitly and check the phase before delegating to the Bet.

The [repository still selects the strategy](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L326-L338)
when it loads the Bet. [`AnswerStrategy` and both implementations](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/answers.py#L71-L137)
are unchanged from `232377a`. Closing a Pool early changes **when** it accepts
Picks and Resolutions. Each strategy still decides **what** makes a
submission valid for its Bet.

### 5.2. State — what a Pool and a Bet allow in each phase

The implementation and figure below describe [`232377a`](https://github.com/MESW-LES-2627/les-project-group-8/tree/232377afd8229e2fc095c6ec842c3baa9a766341) (6 December 2026).

#### Problem in context

What a Pool allows depends on whether its deadline has passed, and what a Bet
allows depends on whether it has its Resolution:

| Action | Open Pool | Locked Pool |
| --- | --- | --- |
| Add a Bet | allowed | refused |
| Make a Pick | allowed, if the Bet is unresolved | refused |
| Request to join, approve a request | allowed | refused |
| Resolve a Bet | refused | allowed, if the Bet is unresolved |
| Read every User's Picks | hidden | shown |

The planned changes include Pools that are open, locked, closed or resolved,
Bets with their own times, and a Creator who closes, locks or reveals early
([ADR 0009](adr/0009-picks-lock-and-reveal-apart-from-the-deadline.md)). Each
new phase changes what the actions allow. Before this pattern, each service
tested the phase itself, after its other checks
([`resolve_bet` at `6227ce4`, lines 65–68](https://github.com/MESW-LES-2627/les-project-group-8/blob/6227ce4b04031f764940d08c033d5733e463a6ea/backend/pools/service.py#L65-L68),
[`save_pick` at `6227ce4`, lines 50–53](https://github.com/MESW-LES-2627/les-project-group-8/blob/6227ce4b04031f764940d08c033d5733e463a6ea/backend/picks/service.py#L50-L53)).
Growing that into one branch per phase means:

- every new phase edits every action;
- each action must know every phase and test which one applies.

A Pool can have two Bets at the same deadline, one already resolved and the
other still waiting for its Decider. A single Pool phase cannot distinguish
them. Conversely, an unresolved Bet alone cannot say whether it is time to
make a Pick or to publish the Resolution. Making a Pick and resolving a Bet each require both decisions.

#### The pattern: selection and implementation

**Pattern and rationale.** We applied
[State](https://refactoring.guru/design-patterns/state). What a Pool or a Bet allows changes with its phase. Each phase is a class behind one interface, and each action asks the current state instead of testing the phase. Deciding the state and using it happen in different places:

- **Derivation**, in one place per Context, on every call:
  [`Pool.state(now)`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L152-L153)
  returns the locked state once the clock reaches the deadline, and
  [`Bet.state`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L121-L123)
  returns the resolved state once the Bet has a Resolution. Neither is stored.
- **Use**, in every action:
  [`add_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L168-L173),
  [`request_join`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L227-L238),
  [`approve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L250-L255),
  [`answer`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L269-L278),
  [`resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L280-L294)
  and [`reveal`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L161-L166)
  call one method of the state, such as `self.state().require_pick()`.

These actions name no concrete state and do not test the deadline. The
Contexts derive the state on demand. A Pool locks at its deadline. A Bet
becomes resolved when
[`Bet.resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L125-L133)
sets its Resolution. Neither goes back.

The Pool's phase reaches the frontend as `status`, which
[`Pool.status()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L155-L156)
reads from its state
([`pool_view_to_json`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/serializers.py#L54)).
The page offers the resolve form only when it is `LOCKED`; for a Bet, it reads
`resolution`
([`ResolveControl`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/frontend/src/lib/components/ResolveControl.svelte#L11-L25)).

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| State | [`PoolState`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/states.py#L22-L41): `reveal(picks)`, `require_bet_creation`, `require_pick`, `require_resolution`, `require_join` | What a Pool does that depends on its deadline. `status` names the phase for the API. |
| ConcreteState | [`OpenPoolState`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/states.py#L44-L60) | Allows Bets, Picks and Join requests; refuses Resolutions. `reveal` raises [`PicksNotRevealed`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/states.py#L15-L19) without calling `picks`, so hidden Picks are never read. |
| ConcreteState | [`LockedPoolState`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/states.py#L63-L79) | Refuses Bets, Picks and Join requests; allows Resolutions. `reveal` returns `picks()`. |
| State | [`BetState`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/states.py#L82-L87): `require_pick`, `require_resolution` | What a Bet allows depending on its Resolution. |
| ConcreteState | [`UnresolvedBetState`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/states.py#L90-L95) | Allows a Pick and a Resolution. |
| ConcreteState | [`ResolvedBetState`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/states.py#L98-L103) | Refuses a Pick and a second Resolution. |
| Context | [`Pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L136-L294): `state(now)` | Derives its state from the deadline and the clock. States keep no data, so each phase has [one shared instance](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/states.py#L106-L109). |
| Context | [`Bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L102-L133): `state` | Derives its state from `resolution`. |
| Code that uses | The `Pool` actions above; through `reveal`, [`PickService.picks_after_deadline`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/picks/service.py#L67-L69) | Call one method of the state and continue, or stop with its error. |

**Illustration:**

```mermaid
classDiagram
    direction LR
    class Pool {
        <<Context>>
        +deadline: datetime
        +bets: tuple~Bet~
        +state(now) PoolState
        +add_bet(payload, by) NewBet
        +request_join(by, now) Membership
        +approve(user_id, by) Membership
        +answer(bet_id, payload, by) Answer
        +resolve(bet_id, payload, by, pick_ids) Bet
        +reveal(picks) T
    }
    class Bet {
        <<Context>>
        +resolution: Resolution
        +state() BetState
        +resolve(payload, pick_ids)
    }
    class PoolState {
        <<State>>
        +status: PoolStatus
        +reveal(picks) T
        +require_bet_creation()
        +require_pick()
        +require_resolution()
        +require_join()
    }
    class OpenPoolState {
        <<ConcreteState>>
    }
    class LockedPoolState {
        <<ConcreteState>>
    }
    class BetState {
        <<State>>
        +require_pick()
        +require_resolution()
    }
    class UnresolvedBetState {
        <<ConcreteState>>
    }
    class ResolvedBetState {
        <<ConcreteState>>
    }
    Pool o--> "*" Bet : bets
    Pool ..> PoolState : selects by deadline
    Bet ..> BetState : selects by resolution
    PoolState <|.. OpenPoolState
    PoolState <|.. LockedPoolState
    BetState <|.. UnresolvedBetState
    BetState <|.. ResolvedBetState
```

*Figure: State in the `pools` module. `Pool` and `Bet` derive their state on
every call. At `232377a`, `now` is optional on `Pool.state`
and `request_join`. A repeated pending request returns `None`.*
[PlantUML source](diagrams/3/pool-bet-state.puml) · [SVG](diagrams/3/pool-bet-state.svg)

#### Consequences and alternatives

**Advantages.**

- *A new phase leaves the actions unchanged.* It needs a `PoolStatus` value,
  one `PoolState` subclass and the condition in `Pool.state()` that returns
  it. `add_bet`, `request_join`, `approve`, `answer`, `resolve` and `reveal`
  do not change. For example, moving the deadline to the present would
  make the next call derive the locked state without a transition job.
- *One place per phase.* What an open Pool allows, and the error for each
  refusal, is one class.
- *The state cannot disagree with the data.* It is derived from the deadline
  and the Resolution on every call, never stored, so no code moves a Pool to
  locked at its deadline and no stored phase can go stale.

**Disadvantages.**

- *Indirection.* `Pool.answer` does not show when Picks close. A reader
  follows `self.state()` into `states.py` and has to know which state applies
  at that instant.
- *A new action edits every state.* Join requests added `require_join` to
  `PoolState` and to both of its states
  ([`e84297e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e84297e710221708e20f71795a305be90e2506c3)).
  Phases are cheap to add; actions are not.
- *The order of the checks stays in the actions.* When a request breaks
  several rules, the order of the calls decides the error:
  [`Pool.resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L291-L292)
  asks the Bet's state before the Pool's, so a resolved Bet is a conflict even
  before the deadline. The states cannot express that order.
- *An open Pool reaches callers as an exception.* `reveal` raises
  `PicksNotRevealed` before the deadline, and each caller catches it for its
  own answer: the User's own Picks in
  [`list_picks`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/picks/service.py#L24-L29),
  an empty leaderboard in
  [`get_leaderboard`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/scores/service.py#L23-L26),
  a conflict for a Record in
  [`_scores_by_pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/scores/service.py#L54-L59).
- *More classes than two phases need.* `UnresolvedBetState` allows
  everything; one `if` on `resolution` would be shorter today.

**Alternatives.**

- *A conditional on the phase in each action*, the code before this pattern:
  each service compared `pool.status()` and the Bet's winner itself
  ([`resolve_bet` at `6227ce4`, lines 65–68](https://github.com/MESW-LES-2627/les-project-group-8/blob/6227ce4b04031f764940d08c033d5733e463a6ea/backend/pools/service.py#L65-L68)).
  Shortest with two phases, but every new phase edits every action, and each
  action restates which phases allow it.
- *A stored state that transitions*, the usual form of the pattern: the
  Context keeps its current state object, and an event replaces it. Nothing
  happens in the application when the deadline arrives. A scheduled job
  could run late, and checking for a missed transition on every request
  would bring the deadline comparison back into the request path.

#### Iteration 4 — which state decides each new action?

At the deadline, [`ClosedPoolState`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/states.py#L77-L96) now reports [`CLOSED`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/states.py#L10-L12).
[`Pool.state(now)`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L168-L179) still derives one of two
states, and [`ResolveControl`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/components/ResolveControl.svelte#L11-L28)
uses the new name. [ADR 0009](adr/0009-picks-lock-and-reveal-apart-from-the-deadline.md)
reserves `LOCKED` for a separate Pick lock. That third phase is still planned.

| Action | Which state decides? | Effect on the rules |
| --- | --- | --- |
| [Move the deadline or close picking now (US45)](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L219-L237) | [`PoolState.require_deadline_change`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/states.py#L50-L96) | Both operations stop once the Pool closes. Editing the name can still succeed. |
| [Approve all pending requests (US49)](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L317-L327) | `PoolState.require_join` | Approving one request and approving all share the same cutoff. Neither concrete state needed a new method. |
| [Delete a Bet (US51)](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L198-L204) | [`BetState.require_deletion`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/states.py#L99-L129) | The Creator can delete an unresolved Bet on either side of the Pool deadline. A published Resolution prevents deletion. |

US45 and US51 each added an operation to one state interface and both of
its implementations. US49 reused an existing decision. The cost of a new
action depends on whether it asks a new question of the state.

Putting deletion on `PoolState` would have made both Pool phases consult
the Bet to reach the same decision.

### 5.3. Dependency Injection — choosing each service's collaborators in one place

The backend implementation and figure below describe [`0a00d85`](https://github.com/MESW-LES-2627/les-project-group-8/tree/0a00d85b92a940f7a445c2c98d45cdc649957d08) (7 December 2026).

Sources:

1. Martin Fowler, [Inversion of Control Containers and the Dependency Injection pattern](https://martinfowler.com/articles/injection.html), 23 January 2004: sections "Forms of Dependency Injection" and "Separating Configuration from Use".
2. Mark Seemann, [Composition Root](https://blog.ploeh.dk/2011/07/28/CompositionRoot/), 28 July 2011.
3. Mark Seemann, [Pure DI](https://blog.ploeh.dk/2014/06/10/pure-di/), 10 June 2014.
4. Mark Seemann, [Service Locator is an Anti-Pattern](https://blog.ploeh.dk/2010/02/03/ServiceLocatorisanAnti-Pattern/), 3 February 2010.
5. Flask documentation, [Application Factories](https://flask.palletsprojects.com/en/stable/patterns/appfactories/).

#### Problem in context

The services need collaborators whose implementation depends on where the code
runs:

| Collaborator | In production | In the tests |
| --- | --- | --- |
| Storage of Users, Pools and Picks | Supabase repositories | in-memory fakes |
| Access-token check | Supabase's published keys | one test key |
| The current time | the system clock | a time the test sets |

The set grows: another storage, another identity provider or another source of
time adds a row. A class that builds or finds its own collaborators must know
every option and how to configure it. The clock worked this way before
`0a00d85`: the Pool read the system time itself
([`is_past_deadline` at `232377a`, lines 149–150](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/pools/models.py#L149-L150)),
so tests replaced it by patching the module
([`test_us15` at `232377a`, lines 30–35](https://github.com/MESW-LES-2627/les-project-group-8/blob/232377afd8229e2fc095c6ec842c3baa9a766341/backend/tests/acceptance/test_us15_reveal_picks.py#L30-L35)).

The problem is choosing each implementation without the code that uses it
knowing which one it got.

#### The pattern: selection and implementation

**Pattern and rationale.** We applied Dependency Injection. A separate assembler gives each object the implementations it depends on, so the configuration of the services is apart from their use [1]. The assembler is a Composition Root, one place at the application's entry point where the object graph is composed [2], written by hand without a DI container, which Seemann calls Pure DI [3]. Configuring and using happen in different places:

- **Configuration**, once per app, in
  [`create_app`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/app.py#L31-L65), the function Gunicorn calls to start
  the backend. It takes the repositories, verifier and clock it is given, or
  builds the Supabase ones, the verifier for the published keys and the system
  clock ([lines 38–45](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/app.py#L38-L45)). Then it builds the services,
  guards and blueprints and hands each its collaborators
  ([lines 47–63](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/app.py#L47-L63)).
- **Use**, everywhere else: `PoolService` calls `self._repository` and
  `self._clock()`, a route calls its service, a guard calls
  `verifier.user_id(token)`. None of them knows which implementation it holds.

In the running backend, `app.py` is the only module that imports the concrete
repositories. When the caller supplies no repositories or verifier,
`create_app` calls [`get_supabase_client`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/shared/db.py#L9-L15)
and [`TokenVerifier.from_env`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/shared/auth.py#L45-L51)
to read the Supabase settings from the environment.
The services pass `now=self._clock()` to the Pool
([`Pool.answer`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/pools/models.py#L269-L278)), which holds no clock.

Fowler's assembler injects an implementation of a Java interface [1]. Our
repositories share an implicit interface. A fake fits where a Supabase
repository does by providing the methods the service calls.

**Mapping to the implementation.**

| Role | Concrete implementation | Explanation |
| --- | --- | --- |
| Composition Root, the assembler [1], [2] | [`create_app`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/app.py#L31-L65) | Builds the whole graph by hand [3]. The tests build their own app through it, passing other parts ([`client` fixture](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/tests/conftest.py#L32-L42)), which Flask's application factory is meant for [5]. |
| Constructor Injection [1] | Services: [`UserService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/users/service.py#L12-L13), [`PoolService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/pools/service.py#L13-L15), [`PickService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/picks/service.py#L18-L21), [`ResolutionService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/resolutions/service.py#L11-L14), [`ScoreService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/scores/service.py#L16-L19) | Each receives the collaborators it uses: its repository, if it has one, and the services it calls. `PoolService`, `PickService` and `ResolutionService` also receive the clock. |
| Constructor Injection [1] | Repositories: [`SupabaseUserRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/users/repository.py#L7-L8), [`SupabasePoolRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/pools/repository.py#L47-L48), [`SupabasePickRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/picks/repository.py#L14-L15) | Each receives the Supabase client that [`get_supabase_client`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/shared/db.py#L9-L15) builds from the environment. |
| Constructor Injection [1] | [`TokenVerifier`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/shared/auth.py#L30-L31) | Receives the function that finds a token's signing key: from the published keys ([`for_jwks`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/shared/auth.py#L38-L43)) or one test key ([`for_public_key`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/shared/auth.py#L33-L36)). |
| Constructor Injection [1], in a factory function | [`create_pools_blueprint`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/pools/routes.py#L22-L24) and the other `create_*_blueprint`, [`create_login_guard`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/shared/auth.py#L69), [`create_viewer_guard`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/shared/auth.py#L87) | Each receives its collaborators once, from `create_app`, and builds a Blueprint or a guard that keeps them in a closure. Fowler's forms are written for classes; we treat these factories as constructors, since they play that role. |
| Dependencies with two implementations | [`Clock`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/shared/clock.py#L6): [`system_clock`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/shared/clock.py#L9-L10) or [`FakeClock`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/tests/fakes.py#L32-L39). Repositories: `Supabase*Repository` or `Fake*Repository` | The code that uses them sees only the calls it makes. |

**Illustration:**

```mermaid
classDiagram
    direction LR
    class create_app {
        <<Composition Root>>
        +create_app(user_repo, pool_repo, pick_repo, token_verifier, clock) Flask
    }
    class client_fixture {
        <<Test composition>>
        +client(user_repo, pool_repo, pick_repo, clock)
    }
    class PoolService {
        +PoolService(repository, clock)
    }
    class PickService {
        +PickService(repository, pools, clock)
    }
    class SupabasePoolRepository {
        +SupabasePoolRepository(client)
    }
    class FakePoolRepository
    class Clock {
        <<type>>
        +__call__() datetime
    }
    class system_clock {
        <<function>>
    }
    class FakeClock {
        +now: datetime
    }
    client_fixture ..> create_app : passes fakes and FakeClock
    create_app ..> PoolService : builds, injects repository and clock
    create_app ..> PickService : builds, injects repository, PoolService and clock
    PickService --> PoolService : pools
    PoolService --> SupabasePoolRepository : repository, in production
    PoolService --> FakePoolRepository : repository, in tests
    PoolService --> Clock : clock
    Clock <|.. system_clock : in production
    Clock <|.. FakeClock : in tests
```

*Figure: Dependency Injection for the pools slice. `create_app` chooses each
implementation; `PoolService` and `PickService` only use what they receive.*
[PlantUML source](diagrams/3/dependency-injection.puml)

#### Consequences and alternatives

**Advantages.**

- *Configuration in one place.* A replacement repository that supports the
  same operations can be wired in `create_app` without changing the services
  or routes [1].
- *Explicit dependencies.* The constructor tells us that `PickService` needs
  both a way to store Picks and a way to ask about Pools. We can see why
  `PoolService` must be built first without tracing a request.
- *The tests build the same app with other parts.* The [client fixture](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/tests/conftest.py#L32-L42)
  calls `create_app` with in-memory repositories, a verifier that trusts
  a test key and a clock the test controls. A request still goes through
  the production routes, services and domain rules. For example, the
  [US15 test](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/tests/acceptance/test_us15_reveal_picks.py#L11-L39)
  makes the same request just before and exactly at the deadline to check
  when Ana can see Bruno's Pick, without waiting or patching the Pool.
- *No container.* The graph is plain Python in one function [3].

**Disadvantages.**

- *A trade-off of using Python's duck typing.* A fake can stand in for a
  repository without inheriting from a common base class. Since we declare
  no repository interface, `create_app` can accept a fake that lacks
  `create_or_replace`. The missing method only surfaces when [the service tries to save a valid Pick](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/picks/service.py#L96-L109).
- *The assembly is manual.* When a service gains a collaborator, its call in
  `create_app` has to change and, if needed, the order of construction:
  `PickService` needs `PoolService` first
  ([lines 47–53](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/app.py#L47-L53)).

**Alternatives.**

- *Each class builds its own collaborators.* A service would create its
  repository from the environment, as the Pool read the system time before
  `0a00d85`. Shorter, but every class knows the configuration, and tests
  replace implementations by patching modules.
- *A Service Locator*, such as services kept in Flask's `current_app.config`
  and fetched by each class. Fowler finds it roughly equivalent to injection
  for application classes, with a slight edge, and prefers injection for
  classes used in several applications [1]. Seemann calls it an anti-pattern,
  because it hides a class's dependencies until run time [4]. We chose
  injection so that each class's collaborators show in its signature.
- *A DI container library.* It builds the graph from registrations. Five
  services, three repositories, a verifier and a clock fit in one readable
  function [3].

#### Iteration 4 — the clock reaches scoring

US34 added Pool wins to a User's Record. A User can lead a Pool while a
Bet still awaits its Resolution. To count that lead as a win, the Pool
must be past its deadline, contain at least one Bet and have a Resolution
for every Bet ([`Pool.is_resolved`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L168-L173)).
Scoring now needs the time as well as the results.

At [`0a00d85`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/app.py#L47-L51), `ScoreService` received three services.
The only change to [`create_app`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/app.py#L47-L51) was to pass it the
same clock as the other three time-dependent services. [`ScoreService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/service.py#L16-L40)
reads that clock and passes the instant to [`UserRecord.of`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L108-L125).
The model can use one instant for every Pool in the Record.

Adding a fourth service that needs the clock required one more constructor
argument. The caller of `create_app` still supplies a single clock, regardless
of how many services use it.

### 5.4. Layered Architecture — separating business rules from HTTP and storage

We introduced the layers in the first backend refactoring, on 21 October
2026 (Iteration 0). We trace the split through Pool creation, then look at how the
five backend modules share those responsibilities at
[`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`, 11 December 2026).

#### Problem in context

In Iteration 0 a Pool was a single question with two Outcomes. Even then,
answering “Is this Pool still open?” took us into the Flask application.
[`Pool.status()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/aaf9b548bcc545cc275b786e205b6d1438ae9f6c/backend/pool_api/domain.py#L58-L60) converted its deadline
to a string and called [`compute_status` in `app.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/aaf9b548bcc545cc275b786e205b6d1438ae9f6c/backend/app.py#L31-L41),
which parsed it back into a date to compare it with the clock. The
[domain module imported the application](https://github.com/MESW-LES-2627/les-project-group-8/blob/aaf9b548bcc545cc275b786e205b6d1438ae9f6c/backend/pool_api/domain.py#L1-L10).
Importing it to check a deadline also [built a Flask app](https://github.com/MESW-LES-2627/les-project-group-8/blob/aaf9b548bcc545cc275b786e205b6d1438ae9f6c/backend/app.py#L230-L233).

Creating a Pool exposed the same problem in the other direction. The
[`POST /api/pools` handler](https://github.com/MESW-LES-2627/les-project-group-8/blob/aaf9b548bcc545cc275b786e205b6d1438ae9f6c/backend/app.py#L178-L220) read JSON, called
the validation rules, chose between three storage paths, inserted the Pool
and its Outcomes on the Supabase path, read them back and built the HTTP
response. If Supabase credentials were missing, the application silently
[fell back to an in-memory list](https://github.com/MESW-LES-2627/les-project-group-8/blob/aaf9b548bcc545cc275b786e205b6d1438ae9f6c/backend/app.py#L119-L148). A client
could receive a successful response and lose the Pool on restart.

The layout itself was a problem. The
[refactoring issue](https://github.com/MESW-LES-2627/les-project-group-8/issues/11)
describes the code as hard to explain and hard to iterate on. Users were
built on top of the refactoring
([#14](https://github.com/MESW-LES-2627/les-project-group-8/pull/14)), and
[Picks came next](https://github.com/MESW-LES-2627/les-project-group-8/blob/7f487adc5fcf94a05b5511294e1d9b578d05eb3f/docs/architecture.md#L133-L135).
Each new area would have repeated the same mix of request handling, rules
and storage, and each would have had to be understood on its own.

We wanted to check rules such as “the deadline must be in the future” and
“the two Outcomes must be distinct” directly, without sending a request
or configuring a database. We also needed to exercise the real HTTP
endpoints with predictable data. Tests needed temporary storage, but a
deployment without credentials had to fail instead of falling back to it.

#### The pattern: selection and implementation

**Pattern and rationale.** We applied **Layered Architecture** (Eric Evans,
*Domain-Driven Design Reference*, 2015, Part II, “Layered Architecture”,
p. 10). Evans asks for three things. The program is partitioned into layers,
and each layer depends only on the layers below it. The domain model is
concentrated in one layer, and its objects do not display or store
themselves or manage application tasks. The domain has no dependency on
the user interface, the application logic or the infrastructure. He names
isolation as the key goal. Our four layers are Presentation (what Evans
calls the user interface), Application, Domain and Infrastructure. The [Iteration 0 design decision](https://github.com/MESW-LES-2627/les-project-group-8/blob/7f487adc5fcf94a05b5511294e1d9b578d05eb3f/docs/architecture.md#L98-L116)
records why we split the single Flask file and kept one deployment.
[§3](#3-high-level-architecture) describes the business areas that became
modules. The layers separate responsibilities *within* those modules.

We also wanted a structure the team could repeat. The
[architecture document written the same day](https://github.com/MESW-LES-2627/les-project-group-8/blob/7f487adc5fcf94a05b5511294e1d9b578d05eb3f/docs/architecture.md#L3)
gives every module the same four files, “so once you understand one module
you understand all of them”, and
[explains how to add the next one](https://github.com/MESW-LES-2627/les-project-group-8/blob/7f487adc5fcf94a05b5511294e1d9b578d05eb3f/docs/architecture.md#L126-L131).
This matches the problem Evans describes: domain code spread through other
code is hard to see and reason about.

The refactoring took two steps. [`bf42754`](https://github.com/MESW-LES-2627/les-project-group-8/commit/bf4275487ecf3d480a52089c92b089599f65f374) introduced
`pools` and `shared`. [`b704aaf`](https://github.com/MESW-LES-2627/les-project-group-8/commit/b704aaf7df7d4d77984f69097ca06bcfc2af2008) switched the app to the
new code and moved in-memory storage into the tests. The important change
in dependency direction is visible in the status rule. The
[route now asks the Pool for its status](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/routes.py#L26-L38).
[`Pool.status(now)`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/models.py#L40-L56) compares two dates
and returns a `PoolStatus`. It can do that without importing the application,
knowing the JSON date format or knowing where the Pool came from.

**Where the infrastructure sits.** Because the domain may not depend on the
infrastructure, the infrastructure cannot be a layer below it. In our code
it sits above the domain. The
[repository imports the model](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/repository.py#L5)
to build Pools, while the
[model imports only the standard library](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/models.py#L1-L11).
[`PoolService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/service.py#L16-L18)
receives the repository in its constructor and
[never imports its module](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/service.py#L1-L7).
Only [`create_app`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/app.py#L18-L33)
chooses the concrete repository
([§5.3](#53-dependency-injection--choosing-each-services-collaborators-in-one-place)).
The domain is therefore the bottom of the import graph. Evans accepts
related patterns, such as Hexagonal Architecture, to the degree that they
keep the domain free of other concerns. Ours keeps storage out of the domain
this way.

**Mapping to the implementation at `b704aaf`.**

The first refactoring separated responsibilities even where two layers
still shared a file. For example, `service.py` contained both the application
service and the rules for creating a Pool.

| Layer | Concrete implementation | Responsibility | Dependencies on other layers |
| --- | --- | --- | --- |
| Presentation | [Pools Blueprint and JSON serializers](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/routes.py#L11-L45), [HTTP error handlers](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/shared/errors.py#L15-L30) | Handle requests to list or create Pools and translate results and errors into HTTP responses. | Calls **Application** through `PoolService` and reads **Domain** objects for the response. It calls [`pool.status()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/routes.py#L32) with no time, so the Pool [reads the system clock itself](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/models.py#L52-L56). The clock is injected later ([§5.3](#53-dependency-injection--choosing-each-services-collaborators-in-one-place)). |
| Application | [`PoolService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/service.py#L16-L25) | Coordinates listing and creation, supplying the Guest User as Creator. | Calls **Domain** validation before a write and uses the injected **Infrastructure** repository to list and save Pools. |
| Domain | [`Pool`, `NewPool`, `Outcome`, `UserSummary` and `PoolStatus`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/models.py#L8-L56), [creation rules in `service.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/service.py#L28-L74) | Determines Pool status and requires a future deadline and two distinct Outcomes at creation. | The model classes use only the standard library. The creation rules share a file with **Application** and use [an exception defined alongside **Presentation** handlers](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/shared/errors.py#L3-L18). |
| Infrastructure | [`SupabasePoolRepository` and its row mapper](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/repository.py#L15-L56) | Reads and writes the Pools and Outcomes tables and reconstructs Pools from rows. | Uses **Domain** types as inputs and results, accepting `NewPool` and returning `Pool` objects. |

**Illustration.**

![Pool creation in Iteration 0. PoolService obtains a validated NewPool before calling the repository. The route asks the returned Pool for its status.](diagrams/3/layered-pool-creation.svg)

*Figure: The successful creation path at `b704aaf`. The creation rules and the Pool
appear in green. A validation failure stops the sequence before the first
write.* [PlantUML source](diagrams/3/layered-pool-creation.puml)

#### Consequences and alternatives

**What became easier to test?** We already had [direct tests of the domain](https://github.com/MESW-LES-2627/les-project-group-8/blob/aaf9b548bcc545cc275b786e205b6d1438ae9f6c/backend/tests/test_domain.py#L42-L55).
Their [`NewPool.from_payload`](https://github.com/MESW-LES-2627/les-project-group-8/blob/aaf9b548bcc545cc275b786e205b6d1438ae9f6c/backend/pool_api/domain.py#L94-L100) called
back into `app.py`. After the split, each question could be put directly
to the code responsible for answering it.

| Question at the time of the refactoring | Entry point | What the check needs |
| --- | --- | --- |
| Does the Pool lock at the exact deadline? | [`Pool.status(NOW)`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/tests/test_domain.py#L88-L97) | A Pool and a fixed instant. The model imports [only the Python standard library](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/models.py#L1-L11). |
| Do “Yes” and “yes ” count as distinct Outcomes? | [`parse_new_pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/tests/test_domain.py#L69-L80) | A payload, a Creator and a time. The [rule](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/service.py#L51-L60) trims and folds case before comparing. No Pool needs to be saved. |
| Does a valid request return 201 and the expected representation? | [`client.post("/api/pools")`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/tests/test_pools_api.py#L18-L30) | The [real app with a fake repository](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/tests/conftest.py#L9-L18). The request goes through the same route, service and model as in production. |

These examples show the testing options the design gave us. Later in
Iteration 0 we [replaced these tests with acceptance tests](https://github.com/MESW-LES-2627/les-project-group-8/commit/0815b4caa072f5388b5cd58d0dd0200b7bcf5efb)
to organise the suite by user story. The ability to call a rule directly
is independent of the level at which we choose to test a story.

**Both stores take and return domain objects.** The
[in-memory implementation](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/tests/fakes.py#L9-L29) moved into the tests.
It and `SupabasePoolRepository` both accept a `NewPool` and return a `Pool`,
so the service works with either. Choosing one is the injection described in
[§5.3](#53-dependency-injection--choosing-each-services-collaborators-in-one-place).
With no credentials, [the Supabase client setup](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/shared/db.py#L9-L15)
now fails at startup instead of falling back to memory.

**What became easier to change?** When Pools gained two to ten ordered
Outcomes ([`938bfea`](https://github.com/MESW-LES-2627/les-project-group-8/commit/938bfeaae0f1e8dd4543e8ca08af5a804f676830)), the change crossed several layers.
Each had a different reason to change. The [validation rule](https://github.com/MESW-LES-2627/les-project-group-8/blob/938bfeaae0f1e8dd4543e8ca08af5a804f676830/backend/pools/service.py#L55-L68)
checked the number and uniqueness of the options. The [repository](https://github.com/MESW-LES-2627/les-project-group-8/blob/938bfeaae0f1e8dd4543e8ca08af5a804f676830/backend/pools/repository.py#L44-L68)
stored their positions and sorted them on the way back. The
[JSON representation](https://github.com/MESW-LES-2627/les-project-group-8/blob/938bfeaae0f1e8dd4543e8ca08af5a804f676830/backend/pools/routes.py#L34-L46) exposed the
presentation choice. The [POST handler](https://github.com/MESW-LES-2627/les-project-group-8/blob/938bfeaae0f1e8dd4543e8ca08af5a804f676830/backend/pools/routes.py#L25-L29)
itself stayed unchanged. It still handed the payload to the service and
returned the resulting Pool. Later features followed the same split. When
we added deadline changes,
[`PoolService.update_pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L87-L90)
reused `get_pool` to load the Pool. The [Pool itself](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L214-L222)
checks whether the change is allowed, so the new handler needed no storage
or deadline logic.

**Costs and limits.** Following one creation now takes a reader from the
route through the service and the model to the repository. The first split
also left much of the business logic in services. As the model grew, the
services began making decisions about objects they had loaded. The
[Data Class refactoring in §6.2](#62-data-class--pool-bet-and-leaderboardentry)
moved those decisions closer to the data. Isolation is still incomplete:
the [check against Evans at `b1216dd`](#iteration-4--how-the-backend-layers-fit-together)
shows where the model still depends on the user interface.

**Alternatives.**

- *Keep the original Flask handlers and extract validation helpers.* We
  already had [`validate_pool_payload`](https://github.com/MESW-LES-2627/les-project-group-8/blob/aaf9b548bcc545cc275b786e205b6d1438ae9f6c/backend/app.py#L63-L116). With only
  two Pool endpoints, extracting helpers was easy to implement. It still
  left [listing](https://github.com/MESW-LES-2627/les-project-group-8/blob/aaf9b548bcc545cc275b786e205b6d1438ae9f6c/backend/app.py#L162-L176)
  and [creation](https://github.com/MESW-LES-2627/les-project-group-8/blob/aaf9b548bcc545cc275b786e205b6d1438ae9f6c/backend/app.py#L178-L204)
  responsible for choosing a store and handling database calls alongside
  HTTP requests.
- *Declare the ports, as Hexagonal Architecture does.* Our repositories
  already depend on the model and reach
  the services by injection, but the operations they offer are not declared
  anywhere. [`PoolService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L25-L27)
  accepts any object as its repository, and
  [`FakePoolRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/tests/fakes.py#L64-L70)
  matches `SupabasePoolRepository` only because we keep their methods in
  step. Declaring each port as a `typing.Protocol`, and moving the
  exceptions to a module without Flask, would make that contract explicit
  and remove the model's dependency on Flask. It would add a type for each
  of the three repositories, whose only other implementations are the fakes
  in the tests.
- *Move creation into a database function.* The [Iteration 0 SQL function](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/migrations/002_create_pool_fn.sql#L6-L31)
  could insert the Pool and its Outcomes in one transaction. It left
  validation in Python, and the [backend did not call it](https://github.com/MESW-LES-2627/les-project-group-8/blob/7f487adc5fcf94a05b5511294e1d9b578d05eb3f/docs/architecture.md#L133-L136).
  Using it for the writes alone would couple the repository to the function's
  parameters and return type. Moving the creation rules into SQL as well
  would couple those rules to the database schema and deployment. Changing
  the allowed number of Outcomes would then require a database migration
  to update the function. Keeping the same check in Python for early feedback
  would give us two versions of the rule to keep in step.

#### Iteration 4 — how the backend layers fit together

By Iteration 4, the backend had grown to [five modules](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/app.py#L38-L64).
The same four layers still organize the work, although each module uses
only the layers it needs. [`ScoreService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/service.py#L16-L40)
gets its data through other services, so Scores has no repository of its
own.

**Mapping to the implementation at `b1216dd`.**

| Layer | Concrete implementation | Responsibility | Dependencies on other layers |
| --- | --- | --- | --- |
| Presentation | [Five Flask Blueprints](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/app.py#L59-L64), [JSON serializers](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/serializers.py#L9-L46) and [HTTP error handlers](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/shared/errors.py#L27-L35) | Translate HTTP requests into use case calls and format responses for each view. | Calls **Application** services and reads **Domain** values such as Pool status when building responses. |
| Application | [`UserService`, `PoolService`, `PickService`, `ResolutionService` and `ScoreService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/app.py#L47-L51) | Coordinate use cases across modules, including publishing results and building Leaderboards. | Asks the **Domain** for decisions and calculations. Users, Pools and Picks call **Infrastructure** at run time through injected repositories, without importing them. Resolutions and Scores reuse those services. |
| Domain | [`Pool`, `Bet` and `Membership`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L68-L176), [`Pick`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/models.py#L11-L23), [`User`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/users/models.py#L7-L9), [states](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/states.py#L29-L110), [`AnswerStrategy`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/answers.py#L71-L87) and [scoring model](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L14-L97) | Determines who may act, validates answers and results, and calculates scores and ranks. | The model imports no routes, services or repositories. [Model exceptions](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L8-L10) still come from [a module that imports Flask for **Presentation**](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/shared/errors.py#L3-L30). |
| Infrastructure | [`SupabaseUserRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/users/repository.py#L10-L23), [`SupabasePoolRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L48-L76) and [`SupabasePickRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/repository.py#L16-L67) | Encapsulate database queries, writes and row mapping for Users, Pools and Picks. | Constructs **Domain** objects from stored data, including [a Pool with its Bets and Memberships](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L274-L290). |

**Which layer imports which.** The infrastructure still sits above the
domain. [Only `create_app` imports the repositories](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/app.py#L10-L28),
to inject them.

| Layer | Imports | Imports none of |
| --- | --- | --- |
| Presentation | [Flask, services, models and serializers](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/routes.py#L3-L19) | repositories |
| Application | [models, the clock and errors](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L3-L22), and [other services](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/service.py#L3-L13) | routes, repositories |
| Domain | [other models, errors and input checks](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L3-L30), and [models of other modules](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L3-L10) | routes, services, repositories |
| Infrastructure | [the models it builds](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L3-L22) | routes, services |

Presentation also reads the model directly: the serializers call
`Pool.status(now)` without going through a service. Evans asks only that
each layer depend on layers below it, not necessarily the next one, so this
is allowed.

Evans also asks for loose coupling to the layers above. Apart from the
Flask dependency described below, no lower layer imports a higher one: it
reaches upward only through what it is given or what it raises. The model reports a broken rule by raising an exception,
and the [error handlers](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/shared/errors.py#L27-L35)
that Presentation registers turn it into an HTTP status. When a Pool needs
Picks, the service passes it a function that loads them.
[`Pool.reveal`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L184-L189)
calls [the one from `PickService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/service.py#L75)
only after the Pool's deadline, and
[`Pool.resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L352-L366)
calls [the one from `ResolutionService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/resolutions/service.py#L19-L21)
to find the text Picks to judge. The model never learns where the Picks
are stored.

![Backend layers in Iteration 4. Presentation, Application and Infrastructure import the domain; Application calls the repositories at run time through injection; the domain still imports exceptions from a module that imports Flask.](diagrams/3/layered-architecture.svg)

*Figure: Imports between the backend layers at `b1216dd`. Solid arrows
are imports. The dashed arrow is a call at run time through a repository
that `create_app` injects. The red arrow is the model's remaining
dependency on Flask. The shared clock, authentication and application
setup are omitted.* [PlantUML source](diagrams/3/layered-architecture.puml)

**How far the backend follows Evans at `b1216dd`.**

- *The domain model is in one layer.* At `b704aaf` the creation rules
  still sat in `service.py`. Now [`parse_new_pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L369-L380)
  lives with the model, and a Pool
  [decides who can submit a Pick or resolve a Bet](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L341-L366).
  We can test these rules without creating the Flask app or connecting
  to a database.
- *The domain objects do not display or store themselves, or manage
  application tasks.* The [serializers](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/serializers.py#L17-L46)
  format them: the home page and the Pool page show different details, yet
  both call `Pool.status(now)` to decide whether a Pool is open. The
  [repositories build them from rows](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L274-L290).
  [`PoolService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L1)
  loads a Pool, calls it and saves what it returns.
- *The domain has no dependency on the user interface.* Only in part. The
  model reads request payloads itself: [`Bet.resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L144-L152)
  and [`Pool.add_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L191-L196)
  take the JSON body and check its field names. Its
  [exceptions](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L8-L10)
  come from [a module that imports Flask](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/shared/errors.py#L1-L4)
  to register the HTTP handlers. Renaming a request field changes the
  model, and importing the model still imports Flask.

### 5.5. Aggregates — deciding which objects must change together

We first drew aggregates in the Iteration 0 EventStorming, and the code
reached its current boundaries in Iteration 4. We follow how they formed,
then map the aggregates at [`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`,
11 December 2026), the Iteration 4 snapshot. Each step of the timeline links
to its own commit.

#### Problem in context

Our first boundaries came from the
[Iteration 0 EventStorming board](https://github.com/MESW-LES-2627/les-project-group-8/blob/1b737ad504552c60869e3fe3a4e1461101d5aa08/docs/diagrams/Prediction-Pools-EventStorming-aligned.drawio.png),
which gave each group of commands an aggregate of its own. It has seven,
which [§2.1](#21-eventstorming-results) redraws as User, Pool, Template,
Membership, Bet, Pick and Resolution. The board said which commands change
each aggregate, but not which rules must hold whenever one of them changes,
and most of our rules involve several of them at once:

| Rule or open question | On the board |
| --- | --- |
| A Pick names one of its Bet's Outcomes. | Two aggregates: *Submit prediction* is on Pick, and *Define question outcomes* keeps the Outcomes on Bet. |
| No Pick is made or changed after the deadline. | *Lock round predictions* is on Pool, but the Picks it locks belong to Pick. |
| Only Members make Picks, and the Creator decides who joins. | *Accept invitation* is on Pool, a policy then issues *Create participation* on Membership, and Picks are on Pick. |
| A Resolution names one of its Bet's Outcomes and is set by the Decider. | *Record question result* is on Resolution, while the Outcomes it names are on Bet. |
| What happens to a Member's Picks when they leave? | *Remove participant* is on Pool, and no policy says what happens to that Member's Picks. |

The board left open which of these rules must hold every time one of the
objects changes, and which can be checked separately. Each answer had a
price. Kept as drawn, the boundaries make every rule above cross
aggregates, so a service would read two or three of them before each
change. Merged into one aggregate under the Pool, they would make every Pick
change the Pool, so two Members picking at the same time would write the
same aggregate. Choosing the boundaries was the design decision, and no
single feature settled it: they moved several times as features brought new
rules.

Our code did not start from the board's boundaries. At
[`b704aaf`](https://github.com/MESW-LES-2627/les-project-group-8/commit/b704aaf7df7d4d77984f69097ca06bcfc2af2008) (21 October),
[a Pool was a single question](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/models.py#L40-L56)
that held its Outcomes and the winning Outcome. The first schema already had
a [`picks` table that pointed at the Pool](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/migrations/001_init.sql#L24-L31),
which no code used yet.

#### The pattern: selection and implementation

**Pattern and rationale.** We applied **Aggregates** (Eric Evans,
*Domain-Driven Design Reference*, 2015, Part II, “Aggregates”, p. 16).
Evans starts from our problem. When objects are linked by many
associations, their changes are hard to keep consistent: an object can be
caught out by a change to one of its parts, and cautious locking makes users
get in each other's way. He asks us to cluster entities and value objects
into aggregates, make one entity the root of each, and let outside objects
hold references to the root only. The root enforces the invariants of the
whole aggregate, and the same boundaries govern transactions. Within a
boundary, consistency rules apply synchronously; across boundaries, updates
are handled asynchronously. When the boundaries stop guiding these
decisions, Evans asks us to reconsider the model. The timeline below shows
us doing that more than once.

The Pool fits as the root because most of the rules above are about it: its
deadline, its Creator and Decider, its Members and the Outcomes of its Bets.
A Pool loaded with its Bets and Memberships can check all of them. Picks
stayed outside. Each Member writes their own, so saving a Pick never writes
the Pool, and Members do not compete for it.
[ADR 0004](adr/0004-pools-contain-bets.md) recorded the decision on
4 November (Iteration 1): “Pool is the aggregate root for authoring”, and a
Pick belongs to one User and one Bet, so that “One Pick per
`(bet_id, user_id)` allows independent answers within the same Pool”.

**How the aggregates formed.**

| Iteration | What changed | Where the boundaries moved |
| --- | --- | --- |
| 0 | [`b704aaf`](https://github.com/MESW-LES-2627/les-project-group-8/commit/b704aaf7df7d4d77984f69097ca06bcfc2af2008) (21 Oct): a Pool is one question, with its Outcomes and winning Outcome. [`#14`](https://github.com/MESW-LES-2627/les-project-group-8/pull/14) (22 Oct) adds the `users` module. | One Pool holds what the board calls Pool, Bet and Resolution. User is apart from the start. |
| 1 | [`af2fe78`](https://github.com/MESW-LES-2627/les-project-group-8/commit/af2fe7802b9bfc72d0c93a89d102b88e6ff1d460) (4 Nov): a `picks` module with its own [`Pick`](https://github.com/MESW-LES-2627/les-project-group-8/blob/af2fe7802b9bfc72d0c93a89d102b88e6ff1d460/backend/picks/models.py#L7-L15) and repository. [`PickService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/af2fe7802b9bfc72d0c93a89d102b88e6ff1d460/backend/picks/service.py#L21-L44) checks that the Pool is open and that the Outcome is one of its options. | Pick becomes an aggregate of its own and refers to its Pool by id. The rules on Picks live in a service. |
| 1 | [ADR 0004](adr/0004-pools-contain-bets.md), [`05ef7b1`](https://github.com/MESW-LES-2627/les-project-group-8/commit/05ef7b103c627285323ca381d4c1f2454442ae6b) and [`dc58c9a`](https://github.com/MESW-LES-2627/les-project-group-8/commit/dc58c9aae7f4acf07ab6083169967e83c9639dff) (4–5 Nov): [a Pool contains Bets](https://github.com/MESW-LES-2627/les-project-group-8/blob/dc58c9aae7f4acf07ab6083169967e83c9639dff/backend/pools/models.py#L58-L85), each with its Outcomes and winning Outcome. The [migration](https://github.com/MESW-LES-2627/les-project-group-8/blob/05ef7b103c627285323ca381d4c1f2454442ae6b/backend/migrations/20261104210948_pool_contains_bets.sql#L31-L52) moves Outcomes and Picks from the Pool to the Bet, and keeps a Pick's Outcome and a Bet's winning Outcome within that Bet. | Bet and Outcome enter the Pool aggregate, and a Pick now refers to a Bet. Rounds are left for later. |
| 2 | [`f386d46`](https://github.com/MESW-LES-2627/les-project-group-8/commit/f386d4626562b1a7f294673c69d1b1982c5c337b) and [`e7c79ca`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e7c79caf0f5d724983ac86fa3b6dcc4d405f38d1) (11–17 Nov): [`PoolService.resolve_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/e7c79caf0f5d724983ac86fa3b6dcc4d405f38d1/backend/pools/service.py#L58-L82) lets only the Decider resolve a Bet, after the deadline and only once. [`036c79e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/036c79ef4df2686ec13f1ac2909ca8c0016a2082) (13 Nov): Scores read Pools and Picks through their services. | The Resolution stays in its Bet and is written through `PoolService`. Scores are calculated, not stored, so no aggregate holds them. |
| 3 | [`e46f5d1`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e46f5d1db63a647b91a1fca1dde6208d412ebb8d) (25 Nov) and [`152cda1`](https://github.com/MESW-LES-2627/les-project-group-8/commit/152cda1c8ad7fe2fff67e66ed76a1c8722a44ed5) (1 Dec): open-ended Bets, and [`ChoiceResolution` and `TextResolution`](https://github.com/MESW-LES-2627/les-project-group-8/blob/152cda1c8ad7fe2fff67e66ed76a1c8722a44ed5/backend/pools/models.py#L71-L83) in place of the winning Outcome. | The boundaries stay and the Bet holds more. The rules are still spread over four services ([§6.2](#62-data-class--pool-bet-and-leaderboardentry)). |
| 4 | [`c19396f`](https://github.com/MESW-LES-2627/les-project-group-8/commit/c19396f7c2e0615b50e1194b9576b63c568adafd) (3 Dec): “Pool enforces its own rules”, the refactoring of [§6.2](#62-data-class--pool-bet-and-leaderboardentry). | The root enforces the aggregate's rules. Services load the Pool, call one method and save what it returns. |
| 4 | [ADR 0011](adr/0011-every-join-needs-the-creators-approval.md), [`9ed1e4e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/9ed1e4e137775fedf3f382026c1ee348e8cc6567) and [`e84297e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e84297e710221708e20f71795a305be90e2506c3) (5 Dec): Members and Join requests become [`memberships` of the Pool](https://github.com/MESW-LES-2627/les-project-group-8/blob/9ed1e4e137775fedf3f382026c1ee348e8cc6567/backend/migrations/20261205140000_memberships.sql#L9-L17). [ADR 0008](adr/0008-picks-outlive-membership.md) and [`8ad4506`](https://github.com/MESW-LES-2627/les-project-group-8/commit/8ad450679ee8b0f8bc7a67b7eac3fa2010603c87): a removed Member's Picks stay unless the Creator deletes them. | Membership enters the Pool aggregate. Pick stays outside, so it outlives the membership. |

![The seven aggregates of the Iteration 0 board and where each ended up at b1216dd: Pool, Bet, Resolution and Membership in the Pool aggregate, and Pick and User in aggregates of their own.](diagrams/3/aggregates-over-time.svg)

*Figure: Where each aggregate of the Iteration 0 board ended up at `b1216dd`.
The board's names are the glossary's current terms, as in
[§2.1](#21-eventstorming-results). Each arrow names the commit or ADR that
placed it. Template, outside the MVP, is left out.*
[PlantUML source](diagrams/3/aggregates-over-time.puml)

**Mapping to the implementation at `b1216dd`.**

| Element of the pattern | Concrete implementation | What it does here |
| --- | --- | --- |
| Aggregate root | [`Pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L155-L366) | Services load it whole before changing any of its Bets, Outcomes, Resolutions or Memberships, and save what its methods return. The repository [reads it whole](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L39-L45) in [one query](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L79-L81) and [builds it](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L274-L290). Only the home list builds a Pool without its Bets and Decider, to read it ([§6.7](#67-large-class--pool-handles-lifecycle-bets-membership-and-join-requests)). |
| Entity inside the boundary | [`Bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L121-L152) | Has its own id. Resolving it returns a resolved copy for the repository to save ([`409466d`](https://github.com/MESW-LES-2627/les-project-group-8/commit/409466d8a3169cd5a6f7b57be460ef7094e9d975)); at `b1216dd` it changed in place. It is found through [`Pool.find_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L181-L182). Only `Pool.answer` and `Pool.resolve` call [`parse_answer`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L136-L138) and [`resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L144-L152). |
| Value objects inside the boundary | [`Outcome`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L81-L84), [`Membership`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L67-L73), [`UserSummary`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L47-L56), [`ChoiceResolution` and `TextResolution`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/answers.py#L54-L68) | Frozen, so a change replaces them: approving a Join request [returns a new `Membership`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L317-L322). |
| Invariants enforced by the root | The root's methods, such as [`add_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L191-L196), [`answer`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L341-L350) and [`resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L352-L366) | Each checks who acts and what the Pool allows now, then returns what the repository saves. The next table lists them. |
| Outside objects refer to the root only | [`PoolService.delete_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L72-L85) | Even when a request names only a Bet, the service [loads the Bet's Pool](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L95-L104) and asks it. |
| References between aggregates by identity | [`Pick`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/models.py#L10-L21) holds `bet_id` and `user_id`, and the Pool holds Users as [`UserSummary`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L47-L56) values | A Pick holds no Pool or Bet object, so loading Picks never loads a Pool. |
| One repository per root | [`SupabasePoolRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L48-L50), [`SupabasePickRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/repository.py#L16-L18) and [`SupabaseUserRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/users/repository.py#L10-L23) | Bets, Outcomes and Memberships have no repository of their own. The Pool's repository writes them, as Evans asks (“Repositories”, p. 17). |
| Rules across aggregates | [`Pool.reveal`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L184-L189), the `pick_ids` of [`Pool.resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L352-L366), and [`PickService.save_pick`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/service.py#L100-L113) | The Pool decides. The Picks come through a function the service passes, or the Pick repository writes them after the Pool has checked. |

**The invariants and how each write keeps them.** The root checks each
rule. The last column shows what the write or the database enforces again,
in case another request changes the data after the Pool was read.

| Invariant | Checked by | Kept when saving |
| --- | --- | --- |
| Only the Creator adds or deletes Bets. Bets are added only while the Pool is open, and only unresolved Bets are deleted. | [`add_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L191-L196), [`require_bet_deletion`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L198-L204) | The delete [removes the Bet only while it is unresolved](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L209-L220), and the database cascades to its Outcomes and Picks. |
| Only Members make Picks, on a Bet of this Pool, while the Pool is open and the Bet unresolved, with an answer that suits the Bet. | [`answer`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L341-L350) | The database allows [one Pick per User and Bet, naming an Outcome of that Bet](https://github.com/MESW-LES-2627/les-project-group-8/blob/05ef7b103c627285323ca381d4c1f2454442ae6b/backend/migrations/20261104210948_pool_contains_bets.sql#L39-L47). |
| Only the Decider resolves a Bet, once, after the deadline, with an Outcome of that Bet. | [`resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L352-L366) | The Resolution is written [only while the Bet is unresolved](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L228-L239), and the [winning Outcome must belong to the Bet](https://github.com/MESW-LES-2627/les-project-group-8/blob/05ef7b103c627285323ca381d4c1f2454442ae6b/backend/migrations/20261104210948_pool_contains_bets.sql#L50-L52). |
| Only the Creator edits the Pool. The deadline moves only while the Pool is open and only into the future, so a Closed Pool never reopens. | [`changes_from`, `close_picking`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L206-L237) | A new deadline is saved [only while the stored one is still in the future](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L133-L152). |
| Users join only while the Pool is open, and only the Creator approves, rejects or removes. Each User has at most one Membership per Pool. | [`request_join` to `leave`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L295-L339), [`remove`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L274-L280) | [One row per Pool and User](https://github.com/MESW-LES-2627/les-project-group-8/blob/9ed1e4e137775fedf3f382026c1ee348e8cc6567/backend/migrations/20261205140000_memberships.sql#L9-L17). Approving and deleting act [only while the row still has the expected status](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L169-L207). |
| The Creator is always a Member, so they can't leave or be removed. | [`membership_of`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L243-L248), [`leave`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L334-L339), [`remove`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L274-L280) | [Triggers add the Creator and refuse to delete or demote them](https://github.com/MESW-LES-2627/les-project-group-8/blob/9ed1e4e137775fedf3f382026c1ee348e8cc6567/backend/migrations/20261205140000_memberships.sql#L30-L63). |

![Class diagram of the three aggregates at b1216dd. The Pool aggregate has Pool as root, with Bets, Outcomes, Resolutions and Memberships. Pick and User are aggregates of their own. Picks refer to Bets and Users by id, and each repository loads and saves one root.](diagrams/3/aggregates.svg)

*Figure: The aggregates at `b1216dd`. Roots are dark green. Filled
diamonds join the parts of the Pool aggregate. Dashed arrows are references
by identity to another aggregate. Each repository loads and saves one root.*
[PlantUML source](diagrams/3/aggregates.puml)

#### Consequences and alternatives

**What became easier?**

- *Each rule is in one place.* At the start of Iteration 4, learning what a
  Pool allows meant reading four services
  ([§6.2](#62-data-class--pool-bet-and-leaderboardentry)). At `b1216dd` it
  means reading `Pool`. A service operation loads the Pool, calls one method
  and saves the result, as
  [`PoolService.create_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L68-L70)
  and
  [`ResolutionService.resolve_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/resolutions/service.py#L16-L22)
  show.
- *Members do not write the same aggregate.* A Pick is an aggregate of its
  own, so [saving one](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/repository.py#L56-L67)
  upserts one row keyed by Bet and User and never writes the Pool. Members
  can pick at the same moment without changing the same rows, so one
  Member's Pick never waits for another's. The Pool changes only when its
  Creator or Decider acts.
- *Concurrent changes are detected instead of lost.* Every write to the Pool
  aggregate goes through its repository, so it can carry the condition the
  root checked. [`_save`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L97-L102)
  refuses a new deadline when another request closed the Pool after it was
  read. [`publish_resolution`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L162-L170)
  answers with a conflict when another request resolved the Bet first.
  [`request_join`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L104-L119) reads
  the Pool again when two requests to join race, and returns the one saved
  first. No row is locked.
- *The database keeps the boundaries too.* The keys in the table above stop
  a Pick or a Resolution from naming another Bet's Outcome, whatever the code
  does. A Pick cannot outlive its Bet: deleting a Bet cascades to its Picks.
- *Scores need no update across aggregates.* On the board, resolving a Bet
  triggered recalculating the Records. `ScoreService`
  [counts them when they are read](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/service.py#L68-L91),
  from Pools and revealed Picks. A Resolution changes only its Bet, and
  nothing has to be brought in line afterwards.

**What the pattern costs here.**

- *The whole aggregate is loaded to change one part.* Saving one Pick loads
  the Pool with every Bet, Outcome and Membership (sequence diagram below),
  because the root needs them to decide. The cost grows with the Pool.
  [`get_pool_for_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L95-L104)
  loads only the Bet being deleted, which is all that rule needs.
- *A rule between two aggregates holds only when it is checked.* The Pool
  decides whether a Pick may be saved, but the Pick aggregate is written
  separately, and its upsert does not repeat the Pool's checks. If the
  Creator closes picking between the two, the Pick is still saved. Evans
  accepts this for updates across boundaries, and here the window is one
  request long. Removing a Member and deleting their Picks likewise writes
  [two aggregates, one after the other](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/service.py#L34-L41).
- *Moving a boundary needs a data migration.* The database mirrors the
  boundaries, so moving Bets into the Pool
  [rewrote the foreign keys of Outcomes and Picks](https://github.com/MESW-LES-2627/les-project-group-8/blob/05ef7b103c627285323ca381d4c1f2454442ae6b/backend/migrations/20261104210948_pool_contains_bets.sql#L31-L59),
  and bringing Memberships in took
  [a new table, two triggers and a backfill](https://github.com/MESW-LES-2627/les-project-group-8/blob/9ed1e4e137775fedf3f382026c1ee348e8cc6567/backend/migrations/20261205140000_memberships.sql#L9-L71).
  Both changes had an ADR.
- *Every rule goes through the root, and the root is one class.* The root
  takes every rule about Bets, Members, the deadline and Resolutions, so
  [`Pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L155-L366) has 29 methods,
  25 of them public, and each Iteration 4 story below changed it. US54
  ([`3c76b57`](https://github.com/MESW-LES-2627/les-project-group-8/commit/3c76b5731b00b88f077b954e470ca0e4ae09bfef))
  brought it to 30. The pattern needs one root, not one class:
  [§6.7](#67-large-class--pool-handles-lifecycle-bets-membership-and-join-requests) names the class a Large Class. State
  ([§5.2](#52-state--what-a-pool-and-a-bet-allow-in-each-phase)) and Strategy
  ([§5.1](#51-strategy--validating-a-picks-answer-by-the-bets-answer-type))
  keep it smaller: the Pool asks its state whether an action is allowed, and
  the Bet asks its strategy how to read an answer.

![Saving a Pick at b1216dd. PickService loads the Pool through PoolService in one query, Pool.answer checks the Membership, the Bet and both states and returns the Answer, and SupabasePickRepository upserts the Pick.](diagrams/3/pick-across-aggregates.svg)

*Figure: Saving a Pick at `b1216dd`. The Pool aggregate is read whole to
decide, and only the Pick aggregate is written.*
[PlantUML source](diagrams/3/pick-across-aggregates.puml)

**Alternatives.**

- *Keep the board's boundaries.* Bet, Membership and Resolution would each
  be an aggregate with its own repository. Every rule in the first table
  would cross aggregates, so services would read two or three of them and
  check the rule between them. Until Iteration 3 our rules lived in services
  in this way, even though the data was already in one Pool, and
  [§6.2](#62-data-class--pool-bet-and-leaderboardentry) describes the cost:
  nothing stopped a new use case from skipping a check. We would also need
  three more repositories, each with a fake for the tests.
- *Put everything in one aggregate.* With
  Picks inside the Pool, under each Membership, every rule could be checked
  at once. But every Pick would change the Pool, so Members picking at the
  same moment would write the same aggregate, and one of them would have to
  fail or wait. Removing a Member would also delete their Picks with the
  Membership, which [ADR 0008](adr/0008-picks-outlive-membership.md) rejects
  so that leaving cannot erase a User's losses.
- *Split the root inside the boundary.* We considered this later, on
  15 December 2026, when the group found the Pool to be a Large Class while
  reviewing the code smells ([§6.7](#67-large-class--pool-handles-lifecycle-bets-membership-and-join-requests)). The Membership rules would move
  into a part the Pool holds, with no repository of its own, so the boundary
  and the transactions stay as they are. It is not implemented.

#### Iteration 4 — how the aggregates hold up

Iteration 4 gave the Pool many new rules: Join requests, Members, listed
Pools, deadline changes, editing a Pool and deleting Bets. None needed a new
aggregate or repository. Each story added methods to the root. The last
column shows what each write checks again when it saves.

| Story | New rule in the root | How the write keeps it |
| --- | --- | --- |
| US35, Join requests ([`e84297e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e84297e710221708e20f71795a305be90e2506c3)) | [`request_join`, `cancel_request`, `approve`, `reject`, `leave`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L295-L339) | A [request is saved only if the User has no row yet](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L154-L167). Approving and deleting act [only on a row that still has the expected status](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L169-L207). |
| US37, listed Pools ([`97ba625`](https://github.com/MESW-LES-2627/les-project-group-8/commit/97ba6259a28bd5f10c6a0444dc860df1f616029b)) | [`readable_by`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L250-L255) | Nothing is written: the rule decides who reads the Pool. |
| US38, removing Members ([`8ad4506`](https://github.com/MESW-LES-2627/les-project-group-8/commit/8ad450679ee8b0f8bc7a67b7eac3fa2010603c87)) | [`require_member_manager`, `remove`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L269-L280) | The Membership is deleted only while it is still a Member's. `PickService` keeps or deletes the Picks ([ADR 0008](adr/0008-picks-outlive-membership.md)). |
| US45, moving the deadline ([`feb47a5`](https://github.com/MESW-LES-2627/les-project-group-8/commit/feb47a5dc7b7cc5015daf32448cbe4d8f2519ae0)) | [`changes_from`, `close_picking`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L206-L237) | A new deadline is saved [only while the stored one is still in the future](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L133-L152). |
| US49, editing a Pool and approving all ([`aef8e3e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/aef8e3ee7f49f319e86abaa7e66d2a947dddec13)) | [`changes_from`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L206-L228), [`approve_all`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L324-L327) | All [rows still pending](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L183-L194) become Memberships. |
| US51, deleting a Bet ([`5ee8ec2`](https://github.com/MESW-LES-2627/les-project-group-8/commit/5ee8ec25f2cc52ac5d0408e5a88e7187f3e7d77b)) | [`require_bet_deletion`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L198-L204) | The Bet is deleted [only while it is unresolved](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L209-L220). |

**What does not hold yet.** We know of three places where the code falls
short of the boundaries. The first two come from the `supabase` library,
which reaches Postgres through Supabase's REST API. There, each request is a
transaction of its own, so a write that takes several requests cannot be
all-or-nothing. This is a limit of that API, not of the aggregates. Issue
[#31](https://github.com/MESW-LES-2627/les-project-group-8/issues/31) has
tracked moving to Psycopg and transactions since 30 October, and
[ADR 0012](adr/0012-flask-reaches-postgres-directly.md), accepted on
9 December, decides it: one transaction per request, with plain SQL.

- *A Bet and its Outcomes are two inserts.*
  [`create_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L241-L271)
  deletes the Bet again if inserting its Outcomes fails, “until #31
  introduces transactions”.
- *Removing a Member and deleting their Picks are two writes.* ADR 0012
  names this case too. Since Evans uses the aggregate boundaries to govern
  transactions, one transaction for both goes beyond his rule. Both writes
  come from one Creator's request and touch only that User's rows.
- *A Pick refers to a Bet, not to its root.* Evans lets outside objects
  refer only to the root, yet a Pick keeps a `bet_id`, and the database ties
  it to the Bet. In the code, every use of that id goes through the Pool:
  [`get_pool_for_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L95-L104)
  and [`Pool.answer`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L341-L350) find
  the Bet inside its Pool.

**What comes next.** The planned changes stay inside the same boundaries.
[ADR 0009](adr/0009-picks-lock-and-reveal-apart-from-the-deadline.md) gives
a Pool and each of its Bets a Pick lock, a deadline and a Reveal; those
rules belong in `Pool.answer` and `Pool.reveal`, inside the root.
[Scenario 1](#41-scenario-1--multiple-rounds-and-the-interaction-between-pools-and-picks-iteration-1)
keeps Rounds in pool management with the Pool as root, so a Round would sit
between the Pool and its Bets, inside the same aggregate.

### 5.6. Repositories — keeping the database behind collections of aggregates

We introduced repositories in the first backend refactoring, on 21 October
2026 (Iteration 0), together with the layers of
[§5.4](#54-layered-architecture--separating-business-rules-from-http-and-storage).
We follow how they grew from one repository with two methods, then map them
at [`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`, 11 December 2026), the Iteration 4
snapshot. The last subsection looks at the move to Psycopg planned in
Iteration 4, which relies on them.

#### Problem in context

Before the refactoring, the Flask handlers queried Supabase themselves.
[`POST /api/pools`](https://github.com/MESW-LES-2627/les-project-group-8/blob/aaf9b548bcc545cc275b786e205b6d1438ae9f6c/backend/app.py#L178-L220)
[inserted the Pool, inserted its Outcomes and read both back](https://github.com/MESW-LES-2627/les-project-group-8/blob/aaf9b548bcc545cc275b786e205b6d1438ae9f6c/backend/app.py#L192-L211),
naming the tables, the columns and the relationships PostgREST should embed.
[`GET /api/pools`](https://github.com/MESW-LES-2627/les-project-group-8/blob/aaf9b548bcc545cc275b786e205b6d1438ae9f6c/backend/app.py#L162-L176) did the same to
list Pools, or read an in-memory list when Supabase was not configured.
[§5.4](#54-layered-architecture--separating-business-rules-from-http-and-storage)
describes how this mixed HTTP, rules and storage. Taking storage out of the
handlers raised a question of its own: how much of the database should the
rest of the code see? Three things made the answer matter.

- *The database library was a provisional choice.* The
  [Iteration 0 decision](https://github.com/MESW-LES-2627/les-project-group-8/blob/7f487adc5fcf94a05b5511294e1d9b578d05eb3f/docs/architecture.md#L106-L110)
  kept `supabase-py`, which reaches Postgres through Supabase's REST API,
  because it was already set up. It also recorded the price: the Pool and
  its Outcomes could not be inserted in one transaction. Raw SQL with
  Psycopg was named as the first thing to change if that became a problem,
  and [#31](https://github.com/MESW-LES-2627/les-project-group-8/issues/31) asked for it on 30 October. Whatever the
  services and the model depended on would have to survive a change of
  query technology.
- *PostgREST shapes every query.* To read a Pool with its parts in one
  request, a query
  [embeds the related tables through foreign-key hints](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L24-L45),
  such as `outcomes!outcomes_bet_id_fkey(...)`. To read more rows than one
  response holds, it
  [pages past the server's row cap](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/repository.py#L29-L45).
  None of this is about prediction pools, and in a service it would hide the
  rule being applied.
- *A query can go around the aggregate.*
  [§5.5](#55-aggregates--deciding-which-objects-must-change-together) makes
  the Pool decide about its Bets and their Resolutions. A query that reads a
  Bet's winning Outcome straight from its table gets the answer without the
  Pool. The first version of Scores did this in Iteration 2 (timeline below).

We also needed the tests to run without a database, while a deployment
without credentials had to fail
([§5.4](#54-layered-architecture--separating-business-rules-from-http-and-storage)).

#### The pattern: selection and implementation

**Pattern and rationale.** We applied **Repositories** (Eric Evans,
*Domain-Driven Design Reference*, 2015, Part II, “Repositories”, p. 17).
Evans describes the same problems. The technical complexity of database
access overwhelms the code that uses it, and queries without limits pull
fields out of objects or build objects from inside an aggregate, behind its
root's back. Domain logic then drifts into queries and application code,
and entities become containers of data. His answer has four parts, which
the mapping table below follows:

1. For each aggregate type that needs global access, a repository gives the
   illusion of an in-memory collection of all objects of its root type,
   through a well-known global interface.
2. Its methods add and remove objects and hide the actual insertion and
   removal.
3. Its methods select objects by criteria that domain experts would
   recognise, and return them fully instantiated, hiding the storage and
   query technology.
4. Only roots that need direct access get a repository, and application
   logic delegates all storage and access to them.

The pattern fits because each of our problems is one that Evans names.
Hiding the query technology is what the Iteration 0 decision needed: if only
repositories know PostgREST, replacing `supabase-py` changes only them. The
[architecture document written the same day](https://github.com/MESW-LES-2627/les-project-group-8/blob/7f487adc5fcf94a05b5511294e1d9b578d05eb3f/docs/architecture.md#L92)
gives the pattern this reason: “Services don't know how or where data is
stored”. Its [dependency rules](https://github.com/MESW-LES-2627/les-project-group-8/blob/7f487adc5fcf94a05b5511294e1d9b578d05eb3f/docs/architecture.md#L56)
add that a repository never calls a service, so the dependency runs one
way. The fourth part ties the pattern to
[§5.5](#55-aggregates--deciding-which-objects-must-change-together): the
roots decide which repositories exist.

**How the repositories grew.**

| Iteration | What changed | What it shows |
| --- | --- | --- |
| 0 | [`b704aaf`](https://github.com/MESW-LES-2627/les-project-group-8/commit/b704aaf7df7d4d77984f69097ca06bcfc2af2008) (21 Oct): [`SupabasePoolRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/repository.py#L15-L42) with `list_pools` and `create_pool`. It takes a `NewPool`, returns a `Pool`, and [`_to_pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/repository.py#L45-L56) builds it from the row. The in-memory store [moves into the tests](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/tests/fakes.py#L9-L29) with the same two methods. | A collection of Pools, with a second implementation in memory. The library is used in one file. |
| 0 | [#14](https://github.com/MESW-LES-2627/les-project-group-8/pull/14) (22 Oct): [`SupabaseUserRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/8f1fc2ec9bd9a94a1fbf99182b6e85f546842f66/backend/users/repository.py#L6-L15) with `add` and `get`. | The same shape for the second root. |
| 1 | [`e916c58`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e916c58ec5c97ff742b06cf8f43329bf5ae35349) and [`b32261d`](https://github.com/MESW-LES-2627/les-project-group-8/commit/b32261d56d0572fd2fb944e05407e28e30b40b2f) (3 Nov): sign-up moves to Supabase Auth, [a trigger creates each User](https://github.com/MESW-LES-2627/les-project-group-8/blob/e916c58ec5c97ff742b06cf8f43329bf5ae35349/backend/migrations/003a_create_user_on_signup.sql#L1-L7), and the User repository loses `add`. | Users are added outside the app, so their collection only finds them, and later renames them. |
| 1 | [`af2fe78`](https://github.com/MESW-LES-2627/les-project-group-8/commit/af2fe7802b9bfc72d0c93a89d102b88e6ff1d460) (4 Nov): [`SupabasePickRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/af2fe7802b9bfc72d0c93a89d102b88e6ff1d460/backend/picks/repository.py#L10-L35), whose `create_or_replace` upserts the one Pick a User has in a Pool. | A collection for the Pick root, where adding a Pick replaces the User's previous one. |
| 1 | [`dc58c9a`](https://github.com/MESW-LES-2627/les-project-group-8/commit/dc58c9aae7f4acf07ab6083169967e83c9639dff) (5 Nov): a Pool is [read with its Bets and their Outcomes in one query](https://github.com/MESW-LES-2627/les-project-group-8/blob/dc58c9aae7f4acf07ab6083169967e83c9639dff/backend/pools/repository.py#L12-L17), and [`create_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/dc58c9aae7f4acf07ab6083169967e83c9639dff/backend/pools/repository.py#L57-L84) saves a Bet and its Outcomes through the Pool repository. | Bets get no repository: the parts of the Pool are written through the root's. |
| 2 | [`9360edd`](https://github.com/MESW-LES-2627/les-project-group-8/commit/9360edd7fe07be9404730b2b8fdc806349c84cf9) (12 Nov): the leaderboard (US22) adds [`SupabaseScoreRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/9360edd7fe07be9404730b2b8fdc806349c84cf9/backend/scores/repository.py#L12-L39), which reads Picks [joined with their User and their Bet's winning Outcome](https://github.com/MESW-LES-2627/les-project-group-8/blob/9360edd7fe07be9404730b2b8fdc806349c84cf9/backend/scores/repository.py#L5-L8). [`036c79e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/036c79ef4df2686ec13f1ac2909ca8c0016a2082) (13 Nov) removes it, and `ScoreService` reads through `PoolService` and `PickService`. | Scores are not an aggregate, so they get no repository. Their query had read a Bet's result without the Pool. |
| 2 | [`e7c79ca`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e7c79caf0f5d724983ac86fa3b6dcc4d405f38d1) (17 Nov): [`resolve_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/e7c79caf0f5d724983ac86fa3b6dcc4d405f38d1/backend/pools/repository.py#L57-L68) writes the winning Outcome only while the Bet has none. | The write keeps the root's rule if another request got there first ([§5.5](#55-aggregates--deciding-which-objects-must-change-together)). |
| 3 | [`e46f5d1`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e46f5d1db63a647b91a1fca1dde6208d412ebb8d) (25 Nov) and [`152cda1`](https://github.com/MESW-LES-2627/les-project-group-8/commit/152cda1c8ad7fe2fff67e66ed76a1c8722a44ed5) (1 Dec): open-ended Bets. A Pick's [answer goes into one of two columns](https://github.com/MESW-LES-2627/les-project-group-8/blob/e46f5d1db63a647b91a1fca1dde6208d412ebb8d/backend/picks/repository.py#L54-L67), and a Bet's [`resolved` flag becomes a `ChoiceResolution` or a `TextResolution`](https://github.com/MESW-LES-2627/les-project-group-8/blob/152cda1c8ad7fe2fff67e66ed76a1c8722a44ed5/backend/pools/repository.py#L166-L171). | The repository builds the new value objects. Services see an `Answer` or a `Resolution`, never the columns. |
| 4 | [`e84297e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e84297e710221708e20f71795a305be90e2506c3), [`8ad4506`](https://github.com/MESW-LES-2627/les-project-group-8/commit/8ad450679ee8b0f8bc7a67b7eac3fa2010603c87), [`feb47a5`](https://github.com/MESW-LES-2627/les-project-group-8/commit/feb47a5dc7b7cc5015daf32448cbe4d8f2519ae0), [`39cf2e9`](https://github.com/MESW-LES-2627/les-project-group-8/commit/39cf2e9ff87528e77314807d9dc150f20098b13f), [`aef8e3e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/aef8e3ee7f49f319e86abaa7e66d2a947dddec13), [`5ee8ec2`](https://github.com/MESW-LES-2627/les-project-group-8/commit/5ee8ec25f2cc52ac5d0408e5a88e7187f3e7d77b) and [`5b744ea`](https://github.com/MESW-LES-2627/les-project-group-8/commit/5b744eab3e943e4d4b37888a0f2cf3235ade563c) (5–10 Dec): the Pool repository goes from [6 public methods](https://github.com/MESW-LES-2627/les-project-group-8/blob/1f5ddc275f6cddc347e08b5c278a4203b8b9eae8/backend/pools/repository.py) to 15, and the Pick repository from 4 to 6. | The new methods are named after what Users do: `add_join_request`, `approve_join_request`, `delete_membership`, `delete_unresolved_bet`. |
| 4 | [ADR 0012](adr/0012-flask-reaches-postgres-directly.md) and [`48ba840`](https://github.com/MESW-LES-2627/les-project-group-8/commit/48ba84087a7a31e21a01409c0c1f5dfc76589ac9) (9 Dec): Psycopg replaces `supabase-py` one repository at a time, with the fakes and the acceptance tests unchanged. | The isolation becomes the migration plan ([last subsection](#iteration-4--the-repositories-as-the-path-to-psycopg)). |

**Mapping to the implementation at `b1216dd`.**

| Element of the pattern | Concrete implementation | What it does here |
| --- | --- | --- |
| A repository for each aggregate type that needs global access | [`SupabasePoolRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L48-L50), [`SupabasePickRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/repository.py#L16-L18) and [`SupabaseUserRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/users/repository.py#L6-L23) | One for each root of [§5.5](#55-aggregates--deciding-which-objects-must-change-together). Bets, Outcomes, Memberships and Resolutions are saved through the Pool's. |
| The illusion of an in-memory collection | [`FakeUserRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/tests/fakes.py#L44-L61), [`FakePoolRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/tests/fakes.py#L64-L253) and [`FakePickRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/tests/fakes.py#L256-L322) | The fakes are that collection: lists and dictionaries with the same methods. [Every acceptance test](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/tests/conftest.py#L32-L42) runs on them through `create_app`, and the services cannot tell the two apart. |
| A well-known global interface | The methods each pair offers, which [`create_app` passes to the services](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/app.py#L38-L51) | Not global: each service receives its repository in its constructor ([§5.3](#53-dependency-injection--choosing-each-services-collaborators-in-one-place)). Not declared either: the interface exists because the two implementations keep the same methods ([§5.4](#54-layered-architecture--separating-business-rules-from-http-and-storage)). |
| Methods that add and remove objects | [`create_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L241-L271), [`add_join_request`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L154-L167), [`delete_membership`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L196-L207), [`delete_unresolved_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L209-L220), [`create_or_replace` and `delete_user_picks`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/repository.py#L51-L67) | A Bet goes into `bets` and its Outcomes into `outcomes`, but the service makes one call. Deleting a Bet leaves its Outcomes and Picks to the database's cascade. |
| Selection by criteria that domain experts recognise | [`get_pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L79-L81), [`get_pool_for_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L95-L104), [`list_pools(member_id, viewer_id)`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L52-L76), [`list_user_picks(bet_ids, user_id)`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/repository.py#L20-L21), [`pool_ids_with_picks(user_id)`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/repository.py#L29-L45) | The criteria come from the glossary: the Pool that owns a Bet, a User's Pools, a Member's Picks on these Bets. How PostgREST embeds tables and pages past its row cap stays inside. |
| Fully instantiated objects, hiding the storage and query technology | [`_to_pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L274-L290), [`_to_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L326-L338), [`_to_resolution`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L341-L346), [`_to_pick` and `_to_answer`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/repository.py#L74-L98) | A Pool comes back with its Bets, Outcomes, Resolutions and Memberships. No service sees a row: only [`shared/db.py` imports the library](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/shared/db.py#L6-L15), and only the three repositories use the client it creates. |
| Repositories only for roots that need direct access | [`ScoreService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/service.py#L16-L40) | Reads Pools and Picks through their services, and has no repository. |
| Application logic delegates storage and access | [`PoolService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L25-L28), [`PickService.save_pick`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/service.py#L100-L113) | A service loads through a repository, asks the model and saves through a repository. It imports neither the repository nor the library. |

![Class diagram of the repositories at b1216dd. PoolService, PickService and UserService each call one set of repository methods that the code does not declare. A Supabase repository and an in-memory fake implement each set, and only the Supabase repositories use the supabase client.](diagrams/3/repositories.svg)

*Figure: The repositories at `b1216dd`. Each service calls one set of
methods, shown as an interface the code does not declare. A Supabase
repository and an in-memory fake implement each set. Only the Supabase
repositories use the client from `shared/db.py`.*
[PlantUML source](diagrams/3/repositories.puml)

#### Consequences and alternatives

**What became easier?**

- *The query technology stays in four files.* Only `shared/db.py` and the
  three repositories use `supabase-py`. A service reads as its use
  case: [`save_pick`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/service.py#L100-L113)
  loads the Pool, asks it to accept the answer and hands the answer to
  [`create_or_replace`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/repository.py#L56-L67).
  Which column holds a choice and which a text, and that both are written so
  that replacing a Pick clears the other, is known only to
  [`_answer_columns`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/repository.py#L85-L92).
- *The storage can change behind the same objects.* An open-ended Bet is
  resolved without a winning Outcome, so the table gained a `resolved` flag
  and the text judgements. Only
  [`_to_resolution`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L341-L346)
  reads them. The model asks whether a Bet
  [has a Resolution](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L140-L142).
- *The tests run on real collections.* The fakes are the in-memory
  collections Evans describes, so the acceptance tests run the real routes,
  services and model without a database. A story's tests do not change when
  the storage does, and the Psycopg plan relies on this
  ([last subsection](#iteration-4--the-repositories-as-the-path-to-psycopg)).
- *Reads across modules reuse the rules.* Removing the score repository in
  [`036c79e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/036c79ef4df2686ec13f1ac2909ca8c0016a2082) made the leaderboard read the same Pools
  and Picks as the rest of the app, through their services. The same commit
  removed a second fetch of the Bets.

**What the pattern costs here.**

- *Two implementations of each collection to keep in step.* Every new way
  to find or change data is a method on the repository and the same
  behaviour on its fake, including the conditions on writes: the fake's
  `update_pool` saves a new deadline
  [only while the stored one is in the future, “like the real update”](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/tests/fakes.py#L144-L157).
  In Iteration 4 the Pool repository went from 6 to 15 public methods, some
  for a single screen, such as
  [`get_pick_counts`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L83-L93)
  for the Creator's Pool page. The acceptance tests check the services
  against the fakes. The Supabase repositories are tested with
  [a stand-in for the client's query chain](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/tests/test_pool_repository.py#L10-L53),
  which checks the queries sent, not what Postgres returns. Nothing checks
  that a fake and its repository agree.
- *A transaction does not fit in one repository.* Each repository hides its
  own writes, so a use case that changes two aggregates has no repository to
  own a transaction around both.
  [`PickService.remove_member`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/service.py#L34-L41)
  ends the Membership through the Pool repository, then deletes the Picks
  through the Pick repository.
  [ADR 0012](adr/0012-flask-reaches-postgres-directly.md) rejected one
  transaction per repository method for this reason: writes across
  repositories would need extra methods or a unit-of-work object. It puts
  the transaction around the HTTP request instead, outside the repositories.
  [§5.5](#iteration-4--how-the-aggregates-hold-up) describes why, with
  `supabase-py`, a repository method that sends several requests cannot be
  all-or-nothing either.

**Alternatives.**

- *Let services query the database.* Services would call the `supabase`
  client, as the Iteration 0 handlers did. That saves a repository and a fake
  per module. But each service would know the tables, the foreign-key hints
  and the row cap. Testing a rule would need a database, or a stand-in for
  the query chain like the one above for every service. Moving to Psycopg
  would mean editing every service instead of three repositories.
- *One gateway per table.* A class per table with generic reads, inserts
  and deletes would also keep the library out of the services. But services
  would then assemble a Pool from `pools`, `bets`, `outcomes` and
  `memberships` themselves, and could insert a Bet or delete a Membership
  without asking the Pool. That is the access to the inside of an aggregate
  that Evans warns against. The rules of
  [§5.5](#55-aggregates--deciding-which-objects-must-change-together) would
  hold only if every new use case remembered to load the Pool first, and the
  Pool aggregate would need four classes and four fakes instead of one.
- *Declare each repository's methods.*
  [§5.4](#54-layered-architecture--separating-business-rules-from-http-and-storage)
  discusses declaring them as `typing.Protocol` ports. It would make
  explicit what each fake must offer, and give Evans's well-known interface
  a place in the code, without changing the repositories.

#### Iteration 4 — the repositories as the path to Psycopg

On 9 December the team recorded
[ADR 0012](adr/0012-flask-reaches-postgres-directly.md).
The backend will reach Postgres with Psycopg and plain parameterized SQL,
run each HTTP request in one transaction, and stop using the `supabase`
library. We identified that the library is
[used only by `shared/db.py` and the three repositories](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/docs/assets/iterations/4/grilling-psycopg-migration.md#L30-L32),
so we [split #31 by repository](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/docs/assets/iterations/4/grilling-psycopg-migration.md#L82-L93).
At the time of writing, all five issues are open.

| Step | Issue | What changes |
| --- | --- | --- |
| 1 | [#387](https://github.com/MESW-LES-2627/les-project-group-8/issues/387) (US43) | The Psycopg connection setup, first used by a Pool search query. |
| 2 | [#510](https://github.com/MESW-LES-2627/les-project-group-8/issues/510) | One transaction per request, and the 2 methods of the users repository in SQL. |
| 3 | [#511](https://github.com/MESW-LES-2627/les-project-group-8/issues/511) | The 6 methods of the picks repository. |
| 4 | [#512](https://github.com/MESW-LES-2627/les-project-group-8/issues/512) | The 15 methods of the pools repository. `create_bet` drops its cleanup by deletion, and removing a Member with `picks=delete` becomes all-or-nothing. |
| 5 | [#513](https://github.com/MESW-LES-2627/les-project-group-8/issues/513) | The Supabase client and keys leave the backend. |

Each of #510 to #512 requires that the in-memory fakes and the acceptance
tests stay unchanged and pass.
The services call the fakes' methods, so the Psycopg repositories must keep
each method's name, arguments and results, and the routes, services and
model need not change. Steps 2 to 4
[run both clients side by side](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/docs/assets/iterations/4/grilling-psycopg-migration.md#L95-L96).
This works because `create_app` gives each service its repository
separately
([§5.3](#53-dependency-injection--choosing-each-services-collaborators-in-one-place)):
the users repository can move to Psycopg while Pools and Picks still use
Supabase. Each step also adds integration tests against the local Supabase
Postgres for the methods it moves, so the Psycopg repositories, unlike the
Supabase ones, will be checked against a real database.

![What issue #31 changes. The routes, services and model keep calling the same repository methods. The Supabase repositories are replaced one at a time by Psycopg repositories, and the in-memory fakes stay unchanged.](diagrams/3/repositories-psycopg.svg)

*Figure: What #31 changes. The services keep calling the same repository
methods. Psycopg repositories replace the Supabase ones one at a time, and
the fakes stay as they are. The connection setup, the request transaction
and `create_app` change too, and are left out.*
[PlantUML source](diagrams/3/repositories-psycopg.puml)

**Where the isolation is not complete yet.** One method still carries
PostgREST into its result.
[`text_pick_ids_for_resolution`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/repository.py#L47-L49)
returns the ids of a Bet's text Picks and the total number of its Picks.
[`pick_ids_to_judge`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/service.py#L92-L98)
compares the two, so that a response capped by PostgREST cannot make a
partial judgement look complete. With plain SQL no response is capped, but
the plan keeps the method's result as it is, since the fakes do not change.

**What comes next.** When #512 is done, the two writes that
[§5.5](#iteration-4--how-the-aggregates-hold-up) lists as not yet
all-or-nothing will share the request's transaction. If the plan holds,
the repositories will have hidden two query technologies behind the same
methods, which is what Evans asks of them.

### 5.7. Value Objects — describing answers, results and references without identity

Value objects arrived with the first backend refactoring, on 21 October
2026 (Iteration 0), and later features added more. We list them with the
commit that introduced each one, then show how we use them at
[`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`, 11 December 2026), the Iteration 4
snapshot.

#### Problem in context

Few objects in our model have to be told apart over time. A Pool, a Bet and
a Pick keep their identity while their details change: when a User changes
their answer, it is still their Pick on that Bet. Most of what the model
handles only describes something: who created a Pool, one Outcome of a Bet,
an answer, a result, a User's wins and losses. These objects raised
questions of their own.

- *Answers and results are compared.* A choice Pick is correct when its
  answer names the winning Outcome. The comparison must not depend on which
  object holds the answer or where it was read from.
- *A Pool shows Users from another aggregate.*
  [§5.5](#55-aggregates--deciding-which-objects-must-change-together) keeps
  User apart, yet a Pool shows its Creator, Decider and Members by name. It
  needs a reference and a name, not a User it could change.
- *What a rule checked must reach the database unchanged.* The model checks
  a new Pool, a new Bet or a change to a Pool, and the repository saves it
  ([§5.6](#56-repositories--keeping-the-database-behind-collections-of-aggregates)).
  Nothing in between should be able to alter it.
- *An answer comes in two kinds.* It is a chosen Outcome or a free text, and
  a Resolution is a winning Outcome or a judgement of each text Pick. Without
  a type for each kind, every rule would check which of two fields is set.

#### The pattern: selection and implementation

**Pattern and rationale.** We applied **Value Objects** (Eric Evans,
*Domain-Driven Design Reference*, 2015, Part II, “Value Objects”, p. 12).
Evans sets apart the objects that describe or compute a characteristic of a
thing. Giving them an identity adds analysis, can cost performance, and
makes every object in the model look alike. When only an element's
attributes and logic matter, he asks us to make it a value object: let it
express the meaning of its attributes and carry the related behaviour, treat
it as immutable, make its operations side-effect-free functions, and give it
no identity. Each case above is about attributes only: an answer, a name for
display, a checked request, a kind of result.

In Python, `@dataclass(frozen=True)` gives most of this. Its fields cannot
be reassigned, two instances with equal fields are equal, and
`dataclasses.replace` builds a changed copy. Closed sets of values, such as
a Membership's status, are `str` enums.

**When they were introduced.** Before the refactoring,
[`UserSummary` and `Outcome`](https://github.com/MESW-LES-2627/les-project-group-8/blob/aaf9b548bcc545cc275b786e205b6d1438ae9f6c/backend/pool_api/domain.py#L19-L34)
were ordinary classes whose attributes could be reassigned, each with a
`to_dict` for the response. [`b704aaf`](https://github.com/MESW-LES-2627/les-project-group-8/commit/b704aaf7df7d4d77984f69097ca06bcfc2af2008) made them, and
the new `NewPool`,
[frozen dataclasses](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/models.py#L14-L38), and
left the JSON to the routes. At `b1216dd` all 19 value objects have that
form. We group them here by what they do:

| Kind | Value objects, with the commit that introduced them | How we use them at `b1216dd` |
| --- | --- | --- |
| References to another aggregate | [`UserSummary`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L47-L56): [`b704aaf`](https://github.com/MESW-LES-2627/les-project-group-8/commit/b704aaf7df7d4d77984f69097ca06bcfc2af2008) (Iteration 0) | A Pool holds its Creator, Decider and each Member as an id and a name, [built from a `User`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L54-L56). The id refers to the User aggregate, and the name is for display. |
| Descriptions inside the Pool aggregate | [`Outcome`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L81-L84): `b704aaf` (0). [`BetPresentation`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L40-L44): [`dc58c9a`](https://github.com/MESW-LES-2627/les-project-group-8/commit/dc58c9aae7f4acf07ab6083169967e83c9639dff) (1). [`Membership` and `MembershipStatus`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L59-L73): [`e84297e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e84297e710221708e20f71795a305be90e2506c3) (4) | A Bet holds its Outcomes in a tuple, and a Pool its Memberships. [`oldest_first`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L76-L78) orders Join requests by when they were made. |
| Answers and results | [`AnswerType`, `ChoiceAnswer` and `TextAnswer`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/answers.py#L30-L51): [`e46f5d1`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e46f5d1db63a647b91a1fca1dde6208d412ebb8d) (3). [`ChoiceResolution` and `TextResolution`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/answers.py#L54-L68): [`152cda1`](https://github.com/MESW-LES-2627/les-project-group-8/commit/152cda1c8ad7fe2fff67e66ed76a1c8722a44ed5) (3) | A Pick holds an `Answer` and a Bet a `Resolution`. The strategies of [§5.1](#51-strategy--validating-a-picks-answer-by-the-bets-answer-type) build them, and the repository maps them to columns. |
| Checked requests | [`NewPool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L87-L96): `b704aaf` (0). [`NewBet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L113-L118): `dc58c9a` (1). [`PoolChanges`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L99-L110): [`feb47a5`](https://github.com/MESW-LES-2627/les-project-group-8/commit/feb47a5dc7b7cc5015daf32448cbe4d8f2519ae0) (4). [`PoolQuery`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/listing.py#L38-L60) and [its filters](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/listing.py#L13-L27): [`ed09b67`](https://github.com/MESW-LES-2627/les-project-group-8/commit/ed09b679c226718c650da8fba1f5bab104bf95cc) (4) | The model turns a request into one of these. The repository saves a `NewPool`, a `NewBet` or a `PoolChanges`, and the service [filters the home list](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L39) with a `PoolQuery`. |
| Calculated results | [`RecordPool` and `UserRecord`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L69-L120): [`5fcdc93`](https://github.com/MESW-LES-2627/les-project-group-8/commit/5fcdc9374b1726d718b13e4f11ad532c1b34cc54) (3). [`Score` and `LeaderboardEntry`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L13-L62): [`81cea7d`](https://github.com/MESW-LES-2627/les-project-group-8/commit/81cea7d828b989ebabc506389b2c8e29dce9e271) (4). [`FormerMember`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/models.py#L24-L29): [`8ad4506`](https://github.com/MESW-LES-2627/les-project-group-8/commit/8ad450679ee8b0f8bc7a67b7eac3fa2010603c87) (4). [`PoolListItem`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/listing.py#L30-L35): `ed09b67` (4). [`PlayedPool` and `PlayedPools`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L77-L93): [`39cf2e9`](https://github.com/MESW-LES-2627/les-project-group-8/commit/39cf2e9ff87528e77314807d9dc150f20098b13f) and [`40a1ab0`](https://github.com/MESW-LES-2627/les-project-group-8/commit/40a1ab0884ad5a40a085fa9c79debb658cfc461b) (4) | Built from Pools and Picks on every read and never stored. `LeaderboardEntry` existed since Iteration 2 as a class whose rank was set from outside; [§6.2](#62-data-class--pool-bet-and-leaderboardentry) describes how `81cea7d` made it a value. |

**Mapping to the implementation at `b1216dd`.**

| Element of the pattern | Concrete implementation | What it does here |
| --- | --- | --- |
| Classify an element as a value object when only its attributes and logic matter | The 19 frozen dataclasses above, against [`Bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L121-L130) and [`Pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L155-L166), which are mutable and have ids | Two Bets with the same statement are different questions. Two answers that name the same Outcome are the same answer. |
| Express the meaning of its attributes | [`ChoiceAnswer` and `TextAnswer`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/answers.py#L37-L51), [`MembershipStatus`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L59-L64) | A Pick holds an answer of one kind, not two fields of which one is empty. A status is one of three named values, not any string. |
| Give it related behaviour | [`UserSummary.of`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L54-L56), [`Score.counting`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L22-L27), [`PoolQuery.matches`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/listing.py#L46-L60), [`UserRecord.of`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L108-L120) | A query decides whether a Pool matches it, a Score counts one more win or loss, and a Record sums a User's Scores. |
| Treat it as immutable | `frozen=True`, with `replace` where something changes | Approving a Join request [returns a copy of the request](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L317-L322) with the status `MEMBER`. `ScoreService` marks former Members [on copies of the entries](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/service.py#L29-L32). |
| Make its operations side-effect-free functions | [`Score.counting`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L22-L27), [`leaderboard`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L55-L62), `PoolQuery.matches` | `counting` returns a new Score and leaves the old one as it was. `leaderboard` builds each entry with its rank. `matches` only reads. |
| Give it no identity | [`_is_correct`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L40-L45), `Membership` | A choice Pick is correct when its answer equals `ChoiceAnswer(winning_outcome_id)`, so equality is by value. A Membership has no id: the Pool finds it by its User. `Outcome` keeps the id the database gives it, because answers and Resolutions name it by that id, and no Outcome changes after its Bet is created. |

![Class diagram of the main value objects at b1216dd. Pool, Bet and Pick are entities. UserSummary, Membership, Outcome, the Resolutions and the Answers are values they hold. NewBet and PoolChanges are values the Pool returns for the repository to save. Score and LeaderboardEntry are calculated from Picks and Resolutions.](diagrams/3/value-objects.svg)

*Figure: The main value objects at `b1216dd`, in green, and the entities that
hold or return them, in grey. Filled diamonds mean the entity holds the
value. The value objects of the Record, the home list and Pool creation
are left out.*
[PlantUML source](diagrams/3/value-objects.puml)

#### Consequences and alternatives

**What became easier?**

- *Correctness is a comparison.* For a choice Bet, `_is_correct` needs one
  `==`, whatever object holds the answer and wherever it was read from.
- *What a rule checked reaches the repository as it was.*
  [`parse_new_pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L369-L380)
  returns a `NewPool`, and `Pool.request_join` a `Membership`, which
  [the service passes to the repository](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L112-L118).
  Nothing in between can change them.
- *The Pool that was read is not changed.*
  [`changes_from`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L206-L228) and
  [`close_picking`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L230-L237) return
  a `PoolChanges`, and `approve` returns a copy of the Join request, instead
  of changing the Pool. A write the repository refuses leaves nothing to
  undo in memory.
- *Scores are built, not updated.* `counting` returns a new Score and
  `leaderboard` builds entries already ranked, so no rank or total is set
  from outside.

**What the pattern costs here.**

- *Each change is a new object that has to be put back.* `counting` does
  not change the Score it is called on, so
  [`count_scores`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L30-L37) stores
  the result in its dictionary for every Pick. A Membership approved in
  memory is not in the Pool that was read, so
  [`approve_request`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L129-L135)
  returns the one the repository saved.
- *Python's immutability is shallow.* `frozen=True` stops a field from being
  reassigned, but not a dictionary inside it from changing.
  [`TextResolution`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/answers.py#L61-L65) keeps
  its judgements in a dictionary, so the fake repository
  [copies it before storing it](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/tests/fakes.py#L243-L244).
  Other collections are tuples, which cannot change, as in `NewBet.options`
  and `PlayedPools.pools`.

**Alternatives.**

- *Pass the row's primitive values.* Rules could use `outcome_id` and
  `answer_text` strings, and statuses as plain strings, as they come from
  the database. That saves the classes, but every rule would check which
  field is set, and a misspelt status would show up only when a request
  failed. The repository is where we turn columns into values instead
  ([§5.6](#56-repositories--keeping-the-database-behind-collections-of-aggregates)).
- *Give them identity.* Memberships, answers and Scores could be objects
  with ids that change in place, as `LeaderboardEntry` was until the
  refactoring of [§6.2](#62-data-class--pool-bet-and-leaderboardentry).
  Two equal answers would then be equal only if compared field by field, and
  an object shared by two holders could change under both. The database
  already keys a Membership by its Pool and User, so an id of its own would
  add nothing the model uses.

#### Iteration 4 — values for the new stories

Iteration 4 added no entity, and 9 of the 19 value objects come from it,
counting `LeaderboardEntry`, which became one there. The new stories needed
descriptions, requests and results, not new things to follow:

- *Join requests (US35).*
  [`request_join`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L295-L306)
  returns a new `Membership` for the repository to save, and `approve`
  returns a copy with the status `MEMBER`.
- *Moving the deadline and editing a Pool (US45, US49).* `changes_from` and
  `close_picking` return a `PoolChanges` that holds only what changes.
  `None` keeps the stored value.
- *Filtering the home list (US39).*
  [`parse_pool_query`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/listing.py#L63-L71)
  turns the query string into a `PoolQuery` once and rejects invalid
  combinations. The service then asks it which Pools match.
- *Removing Members and the Record (US38, US34).* `FormerMember`,
  `PlayedPool` and `PlayedPools` are built from Pools and Picks on each
  request, like the `Score` and `LeaderboardEntry` of the refactoring in
  [§6.2](#62-data-class--pool-bet-and-leaderboardentry).

**What comes next.** The next Pool settings go into `PoolChanges`: its
docstring says US46 will add the Pick lock time and US48 the Pick
visibility, settings that
[ADR 0009](adr/0009-picks-lock-and-reveal-apart-from-the-deadline.md)
introduces. Each is a new field in a value the repository already saves.

### 5.8. Entities — what makes a User, Pool, Bet or Pick the same thing

Our model has four entities: User, Pool, Bet and Pick. How each one is
identified was settled in Iteration 1, when Users began to take their id
from their Supabase Auth Account. We show where each identity comes from,
then how the code keeps it at [`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`,
11 December 2026), the Iteration 4 snapshot.

#### Problem in context

Each of these objects changes while staying the same thing. A Pool is
renamed, its deadline moves and it closes. A Bet gets its Resolution. A User
changes their display name. A Pick gets a new answer. After each change the
rest of the app must still treat it as the same object: a renamed User's
Picks still count on their Record, and a Pick whose answer changed is still
that User's only Pick on the Bet.

Three things made this hard to get right:

- *Attributes do not tell them apart.* Two Users may share a display name,
  and two Pools may share a name. The
  [glossary](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/GLOSSARY.md#L13-L14) ties each User to exactly
  one Account, not to a name.
- *The same thing appears in many forms.* A person is an Account in Supabase
  Auth, a row in `users`, a `User` in the users module, a `UserSummary` in
  each Pool they created or joined, a `user_id` on each of their Picks and a
  line on each Leaderboard. Every request builds these objects again from
  the database.
- *A wrong identity corrupts data without failing.* In Iteration 0 every
  Pool was created by
  [one Guest User](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/pools/service.py#L9-L25), so
  nothing could tell two people apart. Once real Users existed, a request
  body that named a `user_id` would have let one User act for another.

#### The pattern: selection and implementation

**Pattern and rationale.** We applied **Entities** (Eric Evans,
*Domain-Driven Design Reference*, 2015, Part II, “Entities”, p. 11). Evans
describes objects that keep a thread of identity through a life cycle and
across representations while their attributes change, and that must be told
apart even when their attributes are equal. Mistaking one for another can
corrupt data. He asks us to make identity primary to the object's
definition, keep the class focused on life-cycle continuity and identity,
define a way to tell each object apart regardless of its form or history,
be alert to requirements that match objects by attributes, and give each
one a unique identifier, which may come from outside or be created by the
system. The identifier must follow the distinctions the model makes: the
model has to define what it means to be the same thing.

Our four objects pass the test that
[§5.7](#57-value-objects--describing-answers-results-and-references-without-identity)
applies the other way round. Two Users with the same name are two people,
and two Bets with the same statement are two questions.

**Where each identity comes from.**

| Entity | What makes it the same thing | Where its id comes from | Since |
| --- | --- | --- | --- |
| User | Its Account. Each Account has exactly one User, and each User exactly one Account ([glossary](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/GLOSSARY.md#L13-L14)). | Supabase Auth. [A trigger creates the User with the Account's id](https://github.com/MESW-LES-2627/les-project-group-8/blob/e916c58ec5c97ff742b06cf8f43329bf5ae35349/backend/migrations/003a_create_user_on_signup.sql#L21-L43), and [a foreign key ties the two](https://github.com/MESW-LES-2627/les-project-group-8/blob/b32261d56d0572fd2fb944e05407e28e30b40b2f/backend/migrations/003b_remove_guest_user.sql#L27-L32). | [`e916c58`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e916c58ec5c97ff742b06cf8f43329bf5ae35349) and [`b32261d`](https://github.com/MESW-LES-2627/les-project-group-8/commit/b32261d56d0572fd2fb944e05407e28e30b40b2f) (3 Nov, Iteration 1). Before, [`UserService` generated a random id](https://github.com/MESW-LES-2627/les-project-group-8/blob/c793644e8399a610932c95eeda9da9e724d42832/backend/users/service.py#L17-L21) (21 Oct), and every Pool's Creator was the Guest User. |
| Pool | Its id. | [Postgres generates it](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/migrations/001_init.sql#L7-L16). | The first schema (Iteration 0). |
| Bet | Its id, inside its Pool. | [Postgres generates it](https://github.com/MESW-LES-2627/les-project-group-8/blob/05ef7b103c627285323ca381d4c1f2454442ae6b/backend/migrations/20261104210948_pool_contains_bets.sql#L11-L13). | [`05ef7b1`](https://github.com/MESW-LES-2627/les-project-group-8/commit/05ef7b103c627285323ca381d4c1f2454442ae6b) (4 Nov, Iteration 1), when Bets entered the Pool ([§5.5](#55-aggregates--deciding-which-objects-must-change-together)). |
| Pick | Its id, with at most one Pick per User and Bet. | Postgres generates the id, and [the pair is unique](https://github.com/MESW-LES-2627/les-project-group-8/blob/05ef7b103c627285323ca381d4c1f2454442ae6b/backend/migrations/20261104210948_pool_contains_bets.sql#L39-L47). | The first schema allowed [one Pick per User and Pool](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/migrations/001_init.sql#L24-L31). `05ef7b1` made it one per User and Bet ([ADR 0004](adr/0004-pools-contain-bets.md)). |

**Mapping to the implementation at `b1216dd`.**

| Element of the pattern | Concrete implementation | What it does here |
| --- | --- | --- |
| Identity is primary to the definition | `id` is the first field of [`User`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/users/models.py#L6-L9), [`Pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L155-L166), [`Bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L121-L130) and [`Pick`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/models.py#L10-L21) | Rules compare ids, never whole objects. [`_require_editor`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L239-L241) checks `by.id` against the Creator's, and [`find_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L181-L182) matches a Bet by its id. No production code compares two entities with `==`. |
| A way to tell each object apart regardless of its form | `UserSummary`, `Membership.user`, `Pick.user_id` and `Score.user_id` for a User; `RecordPool` and `PlayedPool` for a Pool | Each form carries the id. Each read builds new objects, as [the fake repository's comment says](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/tests/fakes.py#L107-L111), so two objects for one Pool are matched by id. [`membership_of`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L243-L248) finds a User's place in a Pool by id. |
| Requirements that match objects by attributes | One Pick per User and Bet, which [`create_or_replace`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/repository.py#L56-L67) upserts on `(bet_id, user_id)` | A new answer updates the existing row, so the Pick keeps its id. The [fake](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/tests/fakes.py#L301-L322) does the same. Names never identify: [`members`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L257-L263) sorts by name and breaks ties by id. |
| A unique identifier, from outside or created by the system | [`TokenVerifier.user_id`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/shared/auth.py#L53-L66) and [the login guard](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/shared/auth.py#L69-L80); `gen_random_uuid()` | A User's id comes from outside: the token's `sub` is the Account's id, and the guard loads the User with it. Pools, Bets and Picks get their ids from the database. [`get_user`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/users/service.py#L15-L19) looks up only well-formed UUIDs. |
| The identifier follows the model's distinctions | The foreign key from `users` to `auth.users`, and the unique pair on `picks` | “Each Account has exactly one User” ([glossary](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/GLOSSARY.md#L13-L14)) and “at most one Pick per Bet” ([glossary](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/GLOSSARY.md#L73-L74)) hold in the database, whatever the code does. |
| Life-cycle continuity | [`rename_user`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/users/service.py#L21-L29), `update_pool`, `resolve_bet`, `create_or_replace` | Renaming changes only the name. Editing a Pool, resolving a Bet and changing an answer keep the id. Who acts comes from the token: [`save_pick`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/service.py#L100-L103) refuses a `user_id` in the body, and `rename_user` renames only the logged-in User. |
| A class focused on identity and life cycle | `User` and `Pick` | Both are an id with their data. `Pool` is also the aggregate root ([§5.5](#55-aggregates--deciding-which-objects-must-change-together)) and carries its rules. It hands what depends on its phase to its State ([§5.2](#52-state--what-a-pool-and-a-bet-allow-in-each-phase)), and what depends on the answer type to its Bets' strategies ([§5.1](#51-strategy--validating-a-picks-answer-by-the-bets-answer-type)). |

![One User across its representations at b1216dd. A Supabase Auth Account and the User share an id, set by a trigger. The access token's sub is that id, and the login guard loads the User with it. Pools hold the User as a UserSummary, Memberships hold a UserSummary, and Picks and Scores hold the user_id.](diagrams/3/entities.svg)

*Figure: One User across its representations at `b1216dd`. Supabase Auth
is in orange, entities in grey and dark green, value objects in light green.
Each arrow is a link by the User's id.*
[PlantUML source](diagrams/3/entities.puml)

#### Consequences and alternatives

**What became easier?**

- *A User can rename without touching anything else.* `rename_user` changes
  one row. Pools, Memberships, Picks and Scores refer to the id, and each
  read [joins `users`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L39-L45),
  so they show the new name at once.
- *Who acts comes from the Account, not from the request.*
  [`parse_new_pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L369-L380)
  takes the Creator and Decider from the token, and no request body can name
  another User. Since `b32261d`, each Pool's Creator is a real person.
- *Changing an answer keeps the Pick.* The upsert updates the User's row for
  that Bet, so a User never has two Picks on one Bet, and the database
  refuses a second one whatever the code does.

**What the pattern costs here.**

- *Python compares dataclasses by value.* `Pool` and `Bet` are
  `@dataclass`, whose `==` compares every field, so two objects for the same
  Pool, read before and after a rename, are unequal. We compare ids instead,
  but nothing in the classes enforces it. `eq=False`, or an `__eq__` on the
  id, would make the classes say what the model means.
- *The User's identity depends on Supabase Auth.* A User cannot exist
  without an Account. The app never creates one, and the tests
  [seed Users directly](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/tests/fakes.py#L48-L50),
  standing in for the trigger. Leaving Supabase Auth would mean keeping each
  User's id while moving the Accounts.
  [ADR 0012](adr/0012-flask-reaches-postgres-directly.md) leaves Auth in
  place.

**Alternatives.**

- *Identify Users by name or email.* Names are not unique. The email belongs
  to the Account, which the glossary keeps apart from the User. Matching
  people by their attributes is what Evans warns against.
- *Keep an id generated by the backend.* As in Iteration 0, the app would
  keep its own id and a separate link to the Account, two identities to keep
  in step. The
  [migration that removed the Guest User](https://github.com/MESW-LES-2627/les-project-group-8/blob/b32261d56d0572fd2fb944e05407e28e30b40b2f/backend/migrations/003b_remove_guest_user.sql#L9-L14)
  shows the cost: Users made through the removed `POST /api/users` had no
  Account, and had to be dealt with before the foreign key could be added.

#### Iteration 4 — identity in the new stories

Iteration 4 added no entity. Its stories rely on the identities above.

| Story | How identity is used |
| --- | --- |
| US35, Join requests ([`e84297e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e84297e710221708e20f71795a305be90e2506c3)) | A User has at most one Membership per Pool: the table's [primary key is the Pool and the User](https://github.com/MESW-LES-2627/les-project-group-8/blob/9ed1e4e137775fedf3f382026c1ee348e8cc6567/backend/migrations/20261205140000_memberships.sql#L9-L17). Asking again [returns the request already pending](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L111-L115). |
| US38, removing Members ([`8ad4506`](https://github.com/MESW-LES-2627/les-project-group-8/commit/8ad450679ee8b0f8bc7a67b7eac3fa2010603c87)) | A removed Member's Picks keep their `user_id` and still count ([ADR 0008](adr/0008-picks-outlive-membership.md)). [`is_former_member`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L265-L267) checks those Users against the Pool's Memberships by id. |
| US45 and US49, editing a Pool ([`feb47a5`](https://github.com/MESW-LES-2627/les-project-group-8/commit/feb47a5dc7b7cc5015daf32448cbe4d8f2519ae0), [`aef8e3e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/aef8e3ee7f49f319e86abaa7e66d2a947dddec13)) | The name, description, listing and deadline change and the id does not, so Members and Picks stay with the Pool. |
| US51, deleting a Bet ([`5ee8ec2`](https://github.com/MESW-LES-2627/les-project-group-8/commit/5ee8ec25f2cc52ac5d0408e5a88e7187f3e7d77b)) | The request names only the Bet. [`get_pool_for_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L95-L104) finds its Pool by the Bet's id, and the Bet's Picks are deleted with it. |
| US34, the Record ([`39cf2e9`](https://github.com/MESW-LES-2627/les-project-group-8/commit/39cf2e9ff87528e77314807d9dc150f20098b13f)) | [`UserRecord.of`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L108-L120) collects one User's Scores across Pools by their id. |

**What comes next.** [ADR 0012](adr/0012-flask-reaches-postgres-directly.md)
changes how the backend reaches Postgres but leaves Supabase Auth in place,
so each User keeps its Account's id, and Pools, Bets and Picks keep the ids
the database gives them.

### 5.9. Facade — one door from the page server to Flask

Every call the frontend makes to Flask goes through one module,
[`lib/server/api.ts`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/server/api.ts), which
[§3](#3-high-level-architecture) lists as the one caller of Flask's REST
API. We show when it was introduced and how the page server uses it at
[`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`, 11 December 2026), the Iteration 4
snapshot.

#### Problem in context

The SvelteKit page server calls Flask for the browser, which
[never calls the backend directly](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/env.ts#L4-L9).
Each call needs the same handling:

- the base URL, read when the request is made, so that `vite build` works
  without it;
- JSON headers, and the logged-in Account's access token as a bearer token,
  which Flask verifies ([ADR 0001](adr/0001-verify-supabase-tokens-locally.md));
- a time limit, so that a slow backend does not hold the page;
- Flask's errors: a failed connection, a body that is not JSON, and the
  `{error}` envelope with its status code;
- the path and method of each endpoint, with ids encoded in the URL.

By Iteration 4, seven route files made 25 different calls. Writing that
handling in each load function and form action would tie every route to how
Flask is reached, and a change to it, such as sending the token, would touch
every route.

#### The pattern: selection and implementation

**Pattern and rationale.** We applied
[Facade](https://refactoring.guru/design-patterns/facade). A facade gives a
simple interface to a complex subsystem and offers only what its clients
need. Here the subsystem is Flask's REST API together with the platform's
`fetch`, and the clients are the page server's routes. The routes call
operations named for what they need, such as `requestToJoin(poolId, token)`.
Only the facade knows paths, headers and Flask's error format. The subsystem
does not know the facade exists: Flask answers any HTTP client.

The facade is a TypeScript module, not a class. A module is loaded once and
its exports are its interface, so it plays the single facade object that
refactoring.guru says is enough in most cases. Nothing in the pattern needs
subclasses.

**When it was introduced.** The facade is as old as the frontend.
[`95c83cd`](https://github.com/MESW-LES-2627/les-project-group-8/commit/95c83cd9a7d38a1ae37c631aff38bad4b761a514) (21 Oct, Iteration 0) added
[`request`](https://github.com/MESW-LES-2627/les-project-group-8/blob/95c83cd9a7d38a1ae37c631aff38bad4b761a514/frontend/src/lib/server/api.ts#L24-L60),
`ApiError` and [two operations](https://github.com/MESW-LES-2627/les-project-group-8/blob/95c83cd9a7d38a1ae37c631aff38bad4b761a514/frontend/src/lib/server/api.ts#L62-L71),
`listPools` and `createPool`. No route file has ever called `fetch` itself.
Later changes to how Flask is called went into `request` alone:

- [`e916c58`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e916c58ec5c97ff742b06cf8f43329bf5ae35349) (3 Nov, Iteration 1) added the bearer
  token, and [`ce1bbec`](https://github.com/MESW-LES-2627/les-project-group-8/commit/ce1bbec23d70160de49fa3c2064562376d14515f) the same day narrowed
  `request`'s options to a method, a JSON body and the token.
- [`35b4ccc`](https://github.com/MESW-LES-2627/les-project-group-8/commit/35b4ccc15db89eb38277379d08355edb451358e9) (19 Nov, Iteration 2) logged every failed
  call to Flask, to debug an issue on Cloudflare Workers, and
  [`bb1ece8`](https://github.com/MESW-LES-2627/les-project-group-8/commit/bb1ece8d0236c3b88a57242a0a4b3c95c334428c) (3 Dec, Iteration 4) removed the logging.
  Neither touched a route.

The operations grew with the stories: 2 at the end of Iteration 0, then 7,
9 and 11 at the end of Iterations 1 to 3, and 25 at `b1216dd`.

**Mapping to the implementation at `b1216dd`.**

| Element of the pattern | Concrete implementation | What it does here |
| --- | --- | --- |
| Facade | The 25 exported operations of [`api.ts`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/server/api.ts#L85-L282), from `listPools` to `savePick` | Each operation names what a route needs and makes one request, with its path, method and body. For example, [`requestToJoin`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/server/api.ts#L105-L108) is a `POST` to the Pool's requests. |
| The facade's own work, hidden from its clients | [`request`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/server/api.ts#L27-L83), [`apiBase`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/server/api.ts#L19-L25) and [`poolPath`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/server/api.ts#L103) | Reads the base URL, sets the JSON headers and the bearer token, stops after 15 seconds, and turns a failed connection or Flask's `{error}` envelope into an [`ApiError`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/server/api.ts#L6-L17) with the status code. |
| Complex subsystem | Flask's REST API under `/api`, and `fetch`, `Headers`, `AbortSignal` and `URLSearchParams` | Does not know the facade. Flask checks the token and answers whoever calls it. |
| Client | Seven route files, such as [`pools/[id]/+page.server.ts`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L5-L20), and the helper [`membershipAction`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/server/membership.ts#L24-L48) | They import operations and `ApiError`, nothing else. [The only `fetch` call](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/server/api.ts#L52-L62) in `frontend/src` is inside `request`. |
| All client code talks to the subsystem through the facade | A convention, which §3 records | Nothing in the code stops a route from calling `fetch`, but no route file ever has. |
| Additional facade | Not used | One module covers all five backend modules (see the alternatives). |

![The Facade at b1216dd. The Pool page, six more route files and membership.ts are clients. They call the operations of lib/server/api.ts and catch its ApiError. The module calls fetch with JSON, the bearer token and a 15-second limit, and fetch reaches Flask's REST API. Four route test files replace the module's operations.](diagrams/3/facade.svg)

*Figure: The Facade at `b1216dd`. Clients are in blue, the facade in dark
green, and the subsystem in orange.*
[PlantUML source](diagrams/3/facade.puml)

#### Consequences and alternatives

**What became easier?**

- *A change to how Flask is called happens in one place.* Sending the token
  (`e916c58`) and adding and removing the logging (`35b4ccc`, `bb1ece8`)
  changed `request` and no route.
- *Routes read in the domain's terms.* A route calls `requestToJoin`,
  `approveJoinRequest` or `closePicking`, and knows no path or method. If
  Flask moves an endpoint, one operation changes.
- *Route tests replace the facade, not HTTP.* Four route test files mock
  `api.ts`. The
  [Pool page's test](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/routes/pools/%5Bid%5D/page.server.test.ts#L7-L15)
  replaces six operations, and
  [makes `getPool` fail with a 401](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/routes/pools/%5Bid%5D/page.server.test.ts#L66-L68)
  to check an expired session. No route test builds an HTTP response.
- *Only the facade knows how Flask words its errors.* A 403 from Flask means
  either that the token's Account has no User or that a business rule
  refused the request, and only the message tells them apart. At `b1216dd`
  the routes told them apart themselves:
  [`membershipAction`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/server/membership.ts#L41-L43)
  and [the Pool page](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L238-L240)
  compared the message with a copy of Flask's text, and
  [the account page](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/routes/account/+page.server.ts#L37-L39)
  treated every 403 as no User. [`942632f`](https://github.com/MESW-LES-2627/les-project-group-8/commit/942632f67ee17e8f918cca09243a3e8632c4b86a) moved the comparison
  into the facade as [`ApiError.noUser`](https://github.com/MESW-LES-2627/les-project-group-8/blob/942632f67ee17e8f918cca09243a3e8632c4b86a/frontend/src/lib/server/api.ts#L6-L25).
  Every route now asks the same question, and if Flask rewords the message,
  only the facade changes.

**What the pattern costs here.**

- *The facade grows with every endpoint.* It holds 25 operations in 282
  lines and depends on every backend module. refactoring.guru warns that a
  facade can become a god object coupled to everything. A new endpoint is
  also written more than once: the Flask route, its operation in `api.ts`,
  and its types in
  [`lib/types.ts`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/types.ts), written by hand
  to match the iteration's
  [OpenAPI file](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/docs/iterations/4/i04.d007.openapi.yaml).
  The backend's API tests check Flask's responses against the OpenAPI, but
  [only the Contract Task](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/docs/agents/issue-tracker.md#L54-L55)
  keeps `lib/types.ts` in step, by hand.
- *The facade hides how to call Flask, not what Flask's answers mean.*
  `ApiError` keeps the HTTP status, so the routes still decide what a 401, a
  403 or a 404 means for the page. There are 28 such checks in seven files,
  and `membershipAction` gathers them for the eight membership actions.
  Turning the statuses into domain errors inside the facade would remove
  them from the routes. But each route answers differently: one sends the
  visitor to log in, another shows a 404 page, another a form error.
  And `ApiError.noUser` still depends on the wording of Flask's message,
  because Flask's error body has no code; for now,
  [the backend's acceptance tests pin that wording](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/tests/acceptance/test_us5_see_who_i_am.py#L72).

**Alternatives.**

- *Call `fetch` in each route.* The base URL, the token, the time limit and
  Flask's error format would be repeated in seven files, and route tests
  would have to fake HTTP responses.
- *Export only `request`.* The shared handling stays, but every route would
  know each endpoint's path and method. That is a helper, not a facade.
- *One facade per backend module*, which refactoring.guru calls additional
  facades. The files would be smaller, but the Pool page alone uses 13
  operations from four backend modules, so it would import from four
  facades.
- *Generate the client from the OpenAPI file.* Paths and types would follow
  the documented API. This needs a build step, and the OpenAPI file, which
  no tool derives from Flask today, would have to match Flask exactly.

#### Iteration 4 — 14 new operations through the same door

Iteration 4 added 14 operations, more than the 11 of all earlier iterations
together. `request` changed only to drop the logging (`bb1ece8`).

| Story | Operations added |
| --- | --- |
| US35, Join requests and leaving a Pool ([`e84297e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e84297e710221708e20f71795a305be90e2506c3)) | `requestToJoin`, `cancelJoinRequest`, `listJoinRequests`, `approveJoinRequest`, `rejectJoinRequest`, `leavePool` |
| US38, removing Members ([`8ad4506`](https://github.com/MESW-LES-2627/les-project-group-8/commit/8ad450679ee8b0f8bc7a67b7eac3fa2010603c87)) | `removeMember`, `listFormerMembers`, `deleteFormerMemberPicks` |
| US45, managing a Pool ([`e36f6cf`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e36f6cfb163e5259a3e0b99e95a68af74bf23c20)) | `updatePool`, `closePicking` |
| US49, approving all Join requests ([`5ccfdfa`](https://github.com/MESW-LES-2627/les-project-group-8/commit/5ccfdfa70722a8a120828ed733b8eb827a60a20f)) | `approveAllJoinRequests` |
| US34, the Record page ([`cfb75fb`](https://github.com/MESW-LES-2627/les-project-group-8/commit/cfb75fb48f16c63af5942599e9cd16be2f229e9b)) | `listPlayedPools` |
| US51, deleting a Bet ([`5ee8ec2`](https://github.com/MESW-LES-2627/les-project-group-8/commit/5ee8ec25f2cc52ac5d0408e5a88e7187f3e7d77b)) | `deleteBet` |

From Iteration 4, each story is split into one Task per layer, and
[the frontend Task fakes the API calls in its own tests](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/docs/agents/issue-tracker.md#L52-L56),
so it never waits for the backend
([`35bab49`](https://github.com/MESW-LES-2627/les-project-group-8/commit/35bab4967c12b4263808d1b914ec805d113ff0fc)). The calls it fakes are the facade's
operations, so the frontend can be built against an operation before Flask
has the endpoint.

**What comes next.**
[ADR 0012](adr/0012-flask-reaches-postgres-directly.md) changes how Flask
reaches Postgres, not its REST API, so the facade and the routes stay as
they are.

### 5.10. Side-Effect-Free Functions — the Pool decides, the repository writes

The rules of the Pool aggregate and of scoring are operations that return a
result and change nothing, since [`409466d`](https://github.com/MESW-LES-2627/les-project-group-8/commit/409466d8a3169cd5a6f7b57be460ef7094e9d975) removed the
last exception. The writes are kept apart, in the repositories. We show when this shape appeared and how it
looks at
[`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`, 11 December 2026), the Iteration 4
snapshot.

#### Problem in context

The rules of a request combine. Saving a Pick needs the User to be a
Member, the Bet to belong to the Pool, the Pool to be open, the Bet to be
unresolved, and the answer to fit the Bet's answer type
([§5.1](#51-strategy--validating-a-picks-answer-by-the-bets-answer-type)).
Resolving a Bet checks the Bet, the Decider, both states and the payload,
in an order that decides the status code. Scoring chains
calculations: whether each Pick is correct, each User's wins and losses,
the ranks of a Leaderboard with ties and, since US34, who won each Pool.

At the end of Iteration 3, three things made the result of these
operations hard to predict without reading them:

- *Calculations changed the objects they built.* `ScoreService` counted a
  User's wins by adding to the `LeaderboardEntry` it had just created
  ([`iter-3`, lines 65–83](https://github.com/MESW-LES-2627/les-project-group-8/blob/1f5ddc275f6cddc347e08b5c278a4203b8b9eae8/backend/scores/service.py#L65-L83)),
  then ranked by setting each entry's `rank`
  ([lines 24–33](https://github.com/MESW-LES-2627/les-project-group-8/blob/1f5ddc275f6cddc347e08b5c278a4203b8b9eae8/backend/scores/service.py#L24-L33)).
  `get_record` added each Pool's wins to a `UserRecord`
  ([lines 39–49](https://github.com/MESW-LES-2627/les-project-group-8/blob/1f5ddc275f6cddc347e08b5c278a4203b8b9eae8/backend/scores/service.py#L39-L49)). An entry's
  rank depended on which loops had already run on it.
- *An operation read an input nobody passed.* `Pool.state()` with no
  argument read the system clock
  ([lines 115–116](https://github.com/MESW-LES-2627/les-project-group-8/blob/1f5ddc275f6cddc347e08b5c278a4203b8b9eae8/backend/pools/models.py#L115-L116)),
  so two calls could give two answers.
  [§5.3](#53-dependency-injection--choosing-each-services-collaborators-in-one-place)
  describes how tests had to patch the module.
- *Deciding and writing were one method.* `PickService.save_pick` read the
  Pool's state and the Bet's, validated the answer and saved it
  ([lines 63–88](https://github.com/MESW-LES-2627/les-project-group-8/blob/1f5ddc275f6cddc347e08b5c278a4203b8b9eae8/backend/picks/service.py#L63-L88)).
  What a request was allowed to do had no result of its own. It existed
  only as the path through a service method that ended in a write.

The problem is to keep rules that combine predictable: a caller should know
what an operation returns and what it changes without reading how it works.

#### The pattern: selection and implementation

**Pattern and rationale.** We applied **Side-Effect-Free Functions** (Eric
Evans, *Domain-Driven Design Reference*, 2015, Part III, “Side-Effect-Free
Functions”, p. 21). Evans asks us to place as much of the program's logic
as possible into functions, operations that return results with no
observable side effects. Commands, the operations that change observable
state, are kept apart, in very simple operations that return no domain
information. Complex logic can move into value objects, all of whose
operations should be functions.

Here the functions are the Pool's methods and the scores module. The
commands are the repositories' writes. An application service joins them:
it loads the Pool, reads the clock once, calls one function and passes its
result to one command.
[§5.5](#55-aggregates--deciding-which-objects-must-change-together) shows
this sequence for saving a Pick. Each function that depends on the time
receives it as `now`, so the same arguments give the same answer.

**When it was introduced.** In Iteration 4, as three refactorings:

- [`c19396f`](https://github.com/MESW-LES-2627/les-project-group-8/commit/c19396f7c2e0615b50e1194b9576b63c568adafd) (3 Dec), the first step of the refactoring in
  [§6.2](#62-data-class--pool-bet-and-leaderboardentry). `Pool.add_bet`,
  `Pool.answer` and `Pool.resolve` run the checks the services ran. The
  first two return a value “for the repository to save”. In the commit's
  words, “The services load the Pool, call one method and save what it
  returns.”
- [`81cea7d`](https://github.com/MESW-LES-2627/les-project-group-8/commit/81cea7d828b989ebabc506389b2c8e29dce9e271) (5 Dec). `Score.counting` returns a new
  Score, `leaderboard` builds the entries already ranked, and
  `UserRecord.of` adds up a User's Scores, so no rank or total is set from
  outside. `ScoreService` lost its counting loops.
- [`0a00d85`](https://github.com/MESW-LES-2627/les-project-group-8/commit/0a00d85b92a940f7a445c2c98d45cdc649957d08) (7 Dec). The Pool's time-dependent methods
  take `now` instead of reading the clock.

**Mapping to the implementation at `b1216dd`.**

| Element of the pattern | Concrete implementation | What it does here |
| --- | --- | --- |
| Functions: operations that return results with no observable side effects | At `b1216dd`, 24 of the 25 public methods of [`Pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L155-L366), and all 25 since `409466d`. Among them are 11 queries, such as [`state(now)`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L175-L179) and [`membership_of`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L243-L248), and six decisions: [`add_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L191-L196), [`changes_from`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L206-L228), [`close_picking`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L230-L237), [`request_join`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L295-L306), [`approve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L317-L322) and [`answer`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L341-L350) | A decision checks the rules and returns what changes, a `NewBet`, `PoolChanges`, `Membership` or `Answer`, or raises. No method assigns to the Pool's fields, so the Pool a service holds is the Pool it read. |
| Functions that only check | Seven of those methods return `None`, such as [`require_bet_deletion`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L198-L204), [`approve_all`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L324-L327) and [`leave`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L334-L339) | They raise when a rule forbids the change. The command after them needs only ids the service already has, so they have nothing to return. |
| Compositions of calculations | [`count_scores`, `_is_correct` and `leaderboard`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L30-L66), [`UserRecord.of` and `_is_first`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L108-L125) | `UserRecord.of` adds up a User's Scores across Pools and asks `_is_first`, which reuses `leaderboard`, whether they won each one. None of them changes its arguments. |
| Commands, in very simple operations | The repositories' writes, such as [`update_pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L133-L152) and [`create_or_replace`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/repository.py#L56-L67) | They turn a value into rows, with no rule of their own except the conditions in the costs below. A service calls its command after its functions, as [`create_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L68-L70) does with `add_bet`. [`ScoreService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/service.py#L16-L91) has no command. |
| … that return no domain information | Not followed, by choice | The commands return the saved `Pool`, `Membership`, `Bet` or `Pick`, `None` when the database refused a conditional write, or `True` or a count for a delete. The response shows what only the database knows, such as a Pick's `id`, its `created_at` and its User's name ([`_PICK_COLUMNS`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/repository.py#L10)), and one request that selects the saved row gets them. We identified this trade-off and kept the decision: a strict command would need a second request to read the row after each write (see the alternatives). |
| Move complex logic into value objects | `Score.counting`, `PoolQuery.matches` | [§5.7](#57-value-objects--describing-answers-results-and-references-without-identity) maps these, with the rule that every operation of a value object is a function. |
| The one exception at `b1216dd`, removed afterwards | [`Pool.resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L352-L366) | [`Bet.resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L144-L152) assigned the Bet's Resolution, and `Pool.resolve` returned the changed Bet for [`publish_resolution`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L162-L170) to save. [`409466d`](https://github.com/MESW-LES-2627/les-project-group-8/commit/409466d8a3169cd5a6f7b57be460ef7094e9d975) makes [`Bet.resolve` return a resolved copy](https://github.com/MESW-LES-2627/les-project-group-8/blob/409466d8a3169cd5a6f7b57be460ef7094e9d975/backend/pools/models.py#L144-L152), as it did before [`232377a`](https://github.com/MESW-LES-2627/les-project-group-8/commit/232377afd8229e2fc095c6ec842c3baa9a766341), so [`Pool.resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/409466d8a3169cd5a6f7b57be460ef7094e9d975/backend/pools/models.py#L352-L365) is a decision like `answer`. No service changed, and the backend's tests pass without changes. |

![Class diagram of side-effect-free functions at b1216dd, with resolve as 409466d left it. PoolService, PickService and ResolutionService call a Pool function first and a repository command second. The Pool's queries, decisions and checks change nothing. The scores module's functions count and rank for ScoreService, which has no command. The repositories' writes are the commands. Pool.resolve is a decision too: Bet.resolve returns a resolved copy.](diagrams/3/side-effect-free-functions.svg)

*Figure: Functions and commands at `b1216dd`, with `resolve` as `409466d`
left it. Services are in blue, the functions in green, the commands in
orange, and the Bet in grey.*
[PlantUML source](diagrams/3/side-effect-free-functions.puml)

#### Consequences and alternatives

**What became easier?**

- *Calculations can be reused.* `leaderboard` changes nothing, so US34
  reused it to find Pool wins: [`_is_first`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L123-L125)
  ranks a Pool's Scores and looks for the User at rank 1
  ([`39cf2e9`](https://github.com/MESW-LES-2627/les-project-group-8/commit/39cf2e9ff87528e77314807d9dc150f20098b13f)). Before `81cea7d`, a rank existed only as a
  field that `get_leaderboard` set on the entries it had counted.
- *The instant of a decision is in its call.* The service reads the clock
  once and passes `now`, so
  [`UserRecord.of`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L108-L120) judges every Pool
  against the same instant, and a test sets the time instead of patching
  the model
  ([§5.3](#53-dependency-injection--choosing-each-services-collaborators-in-one-place)).
- *A refused request writes nothing.* The function runs before the
  command, so a broken rule raises before any write. The
  [US28 test](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/tests/acceptance/test_us28_open_ended.py#L149-L164)
  sends five invalid answers over a saved one and checks that the saved
  answer is unchanged. [US17](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/tests/acceptance/test_us17_resolve_bet.py#L77-L84)
  does the same for an invalid winner. This held before `c19396f` too,
  where each service placed its checks before its write. Now every change
  to a Pool asks the Pool first and writes last.

**What the pattern costs here.**

- *Every input is a parameter.* Thirteen of the Pool's methods take `now`,
  most take the acting User as `by`, and `Pool.resolve` takes five
  arguments, one of them a function that reads the text Picks to judge. A
  service passes the same values to every call.
- *A decision is made on the Pool as it was read.* The command runs
  afterwards, and another request may change the Pool in between. A
  command that must not act on an old decision repeats its rule as a
  condition in the query, such as
  [`update_pool`'s deadline](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L148-L152), and
  returns `None` when the condition fails. The service then turns `None`
  into an error ([`_save`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L97-L102)) or tries
  again ([`request_join`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L104-L119)). Such a
  rule is written twice, in the function and in the query, and part of the
  decision moves into the service.
  [§5.5](#55-aggregates--deciding-which-objects-must-change-together) lists
  which writes carry a condition and which do not.

**Alternatives.**

- *Let the Pool change itself and save it whole.* `approve` would set the
  status of a Membership inside the Pool, and the repository would write
  the changed Pool. `supabase-py` does not track changes, so the repository
  would have to compare the Pool with the stored rows to know what to
  write. Every later call in the request would see the changed Pool.
- *Commands that return nothing.* The service would read the saved row in
  a second request after each write, and that read could already show a
  later change.
- *Give the model the clock instead of `now`.* Each method would read the
  time when it needs it, and two calls in one request could judge the same
  Pool at different instants.

#### Iteration 4 — new stories as a function and a command

`c19396f` came early in Iteration 4. The stories that followed put their
rules in the Pool or the scores module, and their writes in the repository:

| Story | Function on the Pool or in the scores module | Command on the repository |
| --- | --- | --- |
| US35, Join requests and leaving a Pool ([`e84297e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e84297e710221708e20f71795a305be90e2506c3)) | `request_join`, `approve`; the checks `cancel_request`, `reject`, `leave` | `add_join_request`, `approve_join_request`, `delete_membership` |
| US38, removing Members ([`8ad4506`](https://github.com/MESW-LES-2627/les-project-group-8/commit/8ad450679ee8b0f8bc7a67b7eac3fa2010603c87)) | the checks `remove`, `require_member_manager` | `delete_membership`, `delete_user_picks` |
| US45, moving the deadline ([`feb47a5`](https://github.com/MESW-LES-2627/les-project-group-8/commit/feb47a5dc7b7cc5015daf32448cbe4d8f2519ae0)) | `changes_from`, `close_picking` | `update_pool` |
| US34, Pool wins in the Record ([`39cf2e9`](https://github.com/MESW-LES-2627/les-project-group-8/commit/39cf2e9ff87528e77314807d9dc150f20098b13f)) | `is_resolved(now)`, `_is_first`, `UserRecord.of(…, now)` | none |
| US49, editing a Pool and approving all requests ([`aef8e3e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/aef8e3ee7f49f319e86abaa7e66d2a947dddec13)) | `changes_from` for the name, description and Listed; the check `approve_all` | `update_pool`, `approve_all_join_requests` |
| US51, deleting a Bet ([`5ee8ec2`](https://github.com/MESW-LES-2627/les-project-group-8/commit/5ee8ec25f2cc52ac5d0408e5a88e7187f3e7d77b)) | the check `require_bet_deletion` | `delete_unresolved_bet` |

`approve_all` began as a decision. At `aef8e3e` it returned every pending
request as a membership
([lines 312–316](https://github.com/MESW-LES-2627/les-project-group-8/blob/aef8e3ee7f49f319e86abaa7e66d2a947dddec13/backend/pools/models.py#L312-L316)), but
[the service](https://github.com/MESW-LES-2627/les-project-group-8/blob/aef8e3ee7f49f319e86abaa7e66d2a947dddec13/backend/pools/service.py#L116-L119)
ignored that value:
[the command](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L183-L194)
approves the requests pending when it runs, including any made after the
Pool was read.
[`5dcedde`](https://github.com/MESW-LES-2627/les-project-group-8/commit/5dceddeed77061e9424320e5aca731afa6696a09) made it a check that returns `None`, so the
function no longer claims a result the command does not use.

One service method still has two commands:
[`PickService.remove_member`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/service.py#L34-L41) ends the
Membership and then deletes the Picks, across two aggregates
([§5.6](#56-repositories--keeping-the-database-behind-collections-of-aggregates)).

**What comes next.**
[ADR 0012](adr/0012-flask-reaches-postgres-directly.md) runs each request
in one transaction, rolled back when the response is 400 or above. The
functions do not change, since they never wrote. A request whose second
command fails would also undo its first.

## 6. Code smells and refactorings

Smells and refactorings use the names in the
[Refactoring.Guru catalog](https://refactoring.guru/refactoring/catalog).
Evidence for §§6.1–6.3 points to commit
[`28e3f6d`](https://github.com/MESW-LES-2627/les-project-group-8/tree/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16)
on `staging`. Evidence for §§6.4–6.5 points to commit
[`ce99813`](https://github.com/MESW-LES-2627/les-project-group-8/tree/ce99813b30439c65a648cb67e2ef868829033d72), for §6.6 to
[`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3), the Iteration 4 snapshot, and for §§6.7–6.11 to
[`06aac94`](https://github.com/MESW-LES-2627/les-project-group-8/tree/06aac943ff024195c0e925039186f85efd2c7dad).
These links keep showing the code as reviewed after it changes.

| | Smell | Where | Refactoring | Status |
| :- | :- | :- | :- | :- |
| 6.1 | Comments | `PickService.list_all_picks` | Rename Method, Move Method | Implemented |
| 6.2 | Data Class | `Pool`, `Bet`, `LeaderboardEntry` | Extract Method, Move Method | Implemented |
| 6.3 | Duplicate Code | `_utc_iso`, `_is_uuid` | Move Method | Partially implemented |
| 6.4 | Long Method | Pool page `load()` | Extract Method | Implemented |
| 6.5 | Feature Envy | `scores._is_correct()` | Move Method | Not implemented |
| 6.6 | Feature Envy | `ApiError` checks in the page server | Extract Method, Move Method, Move Field | Implemented |
| 6.7 | Large Class | `Pool` | Extract Class, Extract Method | Not implemented |
| 6.8 | Divergent Change | `Pool`, `Bet` payload parsing | Extract Class, Introduce Parameter Object | Implemented |
| 6.9 | Primitive Obsession | `pool_id`/`bet_id`/`user_id`, `scores` models | Replace Data Value with Object | Implemented |
| 6.10 | Shotgun Surgery | `AnswerType` variants across backend & frontend | Move Method, Replace Conditional with Polymorphism | Not implemented |
| 6.11 | Duplicate Code | Pool page `actions` error/session handling | Extract Method | Not implemented |

### 6.1. Comments — the deadline rule on `list_all_picks`

#### Location and evidence

[`PickService.list_all_picks`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/picks/service.py#L41-L55)
is public and returns every User's Picks in a Pool, whatever the deadline.
Its first line is a comment
([line 42](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/picks/service.py#L42)):
it ignores the deadline, so no route may return it while the Pool is open
(US16). Nothing in the method checks this. Three endpoints reach it, and each
caller checks the deadline itself first:

| Endpoint | Caller that checks | Then calls |
| :- | :- | :- |
| `GET /pools/{id}/picks` | [`PickService.list_picks`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/picks/service.py#L32-L39) (`picks_are_public`) | `list_all_picks` |
| `GET /pools/{id}/leaderboard` | [`ScoreService.get_leaderboard`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/scores/service.py#L21-L22) (`picks_are_public`) | `_records_in` → `list_all_picks` |
| `GET /users/{id}/record` | [`ScoreService._selected_pools`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/scores/service.py#L58-L62) (409 if a Pool is open) | `_records_in` → `list_all_picks` |

This is the [Comments](https://refactoring.guru/smells/comments) smell: the
comment states a rule the code needs but does not enforce.

#### Design consequences

Three callers each check the deadline themselves before calling it, and the
method trusts them. The only thing telling a fourth caller to do the same is the
comment at `picks/service.py:42`. The rule it protects is US16, that nobody sees
another User's Picks before the deadline, which is the most sensitive rule in
the app. A new endpoint that lists Picks, such as an export, would leak them if
its author missed the comment, and no existing test would fail: the US16 tests
only go through the three endpoints above. The method is public on purpose,
because `scores` needs every Pick to count wins and losses, so making it private
is not an option.

#### Possible refactoring

[Rename Method](https://refactoring.guru/rename-method), for example to
`picks_after_deadline`, so the name carries the rule at every call site instead
of a comment that only someone reading the method sees.

The Data Class refactoring in [§6.2](#62-data-class--pool-bet-and-leaderboardentry)
then moves the rule into the Pool, with the other State checks. A method such
as `Pool.reveal(picks)` returns the Picks once the deadline has passed and
raises before it, so the Pool enforces the rule instead of trusting each caller,
and the comment goes. The callers stop reading `pool.state()` and only decide
what an open Pool means for them, by handling that error: own Picks, an empty
list or 409.

For a comment that states a rule, the catalog's treatment is
[Introduce Assertion](https://refactoring.guru/introduce-assertion). Its page
prefers an exception when a user's action can cause the condition and the code
can handle it. Here a request before the deadline causes it and each caller
handles it, so the Pool raises an error instead of asserting.

#### Implementation status

Implemented. The method is now `picks_after_deadline`, and it returns
`pool.reveal(...)`, so the Pool raises `PicksNotRevealed` before the deadline
and the comment is gone. The callers catch that error instead of reading
`picks_are_public`, which the Pool's States no longer have. The repository's
`list_all_picks` still ignores the deadline: `PickService.former_members`
calls it at any time, and returns the Creator only a count per former Member
(US38).

### 6.2. Data Class — `Pool`, `Bet` and `LeaderboardEntry`

#### Location and evidence

[`Bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/pools/models.py#L88-L101)
and [`Pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/pools/models.py#L104-L123)
are [Data Classes](https://refactoring.guru/smells/data-class): fields, a state
lookup and `find_bet`. The [architecture](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/docs/architecture.md#modules) describes
models as "plain dataclasses" on purpose. Every decision about them is made by
services that read their fields, which is Feature Envy on the other side:

- [`PoolService.create_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/pools/service.py#L46-L55)
  compares `pool.creator.id` and calls `pool.state().require_bet_creation()`.
- [`PoolService.require_resolvable_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/pools/service.py#L57-L67)
  calls `pool.find_bet`, compares `pool.decider.id` and calls two state guards.
- [`PickService.save_pick`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/picks/service.py#L63-L88)
  calls `pool.find_bet`, two state guards and the strategy for `bet.answer_type`.
- [`ScoreService.get_leaderboard`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/scores/service.py#L19-L33)
  ranks [`LeaderboardEntry`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/scores/models.py#L6-L12)
  objects whose `rank` starts at 0 and is set from outside, after sorting.

#### Design consequences

A Pool's rules exist only as sequences of calls in services. "Only the decider
resolves, only after the deadline, only once" is checked by
`require_resolvable_bet`, but `publish_resolution` is a separate public method
on the same service. `ResolutionService` must remember to call the first before
the second, and nothing in `Pool` or `Bet` stops a new use case from skipping
it. To learn what a Pool allows, a reader has to read four services.

The patterns leak as well. Eight call sites in three services know that a Pool
or a Bet has a State object (`pool.state().require_pick()` and similar), and `PickService`
knows that a Bet has a Strategy. A caller should only have to ask the Pool to
do something.

#### Possible refactoring

1. [Extract Method](https://refactoring.guru/extract-method) on each guard block
   in the services, then [Move Method](https://refactoring.guru/move-method)
   onto the aggregate: `Pool.add_bet(new_bet, by)`, `Pool.answer(bet_id, raw)`
   and `Pool.resolve(bet_id, raw, by, pick_ids)`, plus `Pool.reveal(picks)`,
   which takes over the deadline check of
   [§6.1](#61-comments--the-deadline-rule-on-list_all_picks). Each checks the
   State itself and delegates to the Bet. The Bet holds the answer strategy of
   [§5.1](#51-strategy--validating-a-picks-answer-by-the-bets-answer-type),
   chosen once when the repository builds it, instead of `PickService`
   choosing it on every call. The methods return what the repository saves.
2. Move Method for the counting and ranking in `ScoreService` into the scores
   models, so a Leaderboard is built already ranked.

Expected result: services load, call one domain method and save; no caller
mentions a State or a Strategy. Risks: when a request breaks several rules,
the order of the checks decides between 400, 403 and 409, so it must not
change. Resolving a text Bet needs that Bet's Pick ids from `picks`, so the
service fetches them before calling `Pool.resolve`; checking that the response
was not truncated stays in `PickService`. For the Bet to build answers,
`ChoiceAnswer` and `TextAnswer` move from `picks` to `pools`, which avoids a
`pools` ↔ `picks` cycle. The acceptance
tests for US10–US20, US29 and US33 pin the order through the HTTP API; only
`tests/fakes.py` builds Bets differently.

#### Implementation status

Implemented, as a series of pull requests. The Bet holds its answer
strategy ([§5.1](#51-strategy--validating-a-picks-answer-by-the-bets-answer-type)),
`Pool.add_bet`, `Pool.answer` and `Pool.resolve` check the Pool's rules, so
no service calls a State guard, and `Pool.reveal` guards the Picks that
`picks_after_deadline` returns
([§6.1](#61-comments--the-deadline-rule-on-list_all_picks)). The scores models
count a Pool's Scores and build its Leaderboard already ranked, so a
`LeaderboardEntry` gets its rank when it is created.

Two things stay outside the objects. A Pick or a `LeaderboardEntry` gets
`former_member` from its service after it is built, because it depends on the
Pool's memberships. Code outside the Bet still branches on its answer type, as
the disadvantages of
[§5.1](#51-strategy--validating-a-picks-answer-by-the-bets-answer-type) list.

### 6.3. Duplicate Code — `_utc_iso` and `_is_uuid`

#### Location and evidence

Two helpers exist twice, byte for byte ([Duplicate Code](https://refactoring.guru/smells/duplicate-code)):

- `_utc_iso`, which writes every timestamp in the API, in
  [`pools/presentation.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/pools/presentation.py#L50-L51)
  and [`picks/routes.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/picks/routes.py#L48-L49).
- `_is_uuid`, which turns a malformed id into a 404, in
  [`pools/service.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/pools/service.py#L162-L167)
  and [`users/service.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/users/service.py#L38-L43).

#### Design consequences

The timestamp format is part of the API: every timestamp is UTC and ends in `Z`.
The tests pin it for Pools only
([`test_us2_create_pool.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/tests/acceptance/test_us2_create_pool.py#L181));
the Pick test accepts either form
([`test_us10_pick.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/tests/acceptance/test_us10_pick.py#L58)).
If one copy changed, Pools and Picks would disagree and no test would fail.

Without `_is_uuid`, PostgREST rejects a malformed id and the generic handler
answers 500 instead of 404. Every new lookup by id has to remember to copy it.

Both functions are short and have not changed so far, so this is the least
costly smell here. It is listed because the format is a contract the frontend
relies on, and its owner today is whichever copy changes first.

#### Possible refactoring

[Move Method](https://refactoring.guru/move-method) of one copy into `shared/`,
removing the other: `is_uuid` next to the other input checks in
`shared/validation.py`, and `utc_iso` in a new `shared/json.py`. Both modules
import them. `shared/` still
depends on no module, as [rule 3](architecture.md#dependency-rules) requires.
The risk is close to none. The strings must stay the same, which the US2
deadline assertion and the malformed-id cases in the US18 tests check.

#### Implementation status

Partially implemented. Since
[`7aec7f2`](https://github.com/MESW-LES-2627/les-project-group-8/commit/7aec7f26703e77a45e89ac6f8d11939106a5a959),
`is_uuid` is in `shared/validation.py`, called by `users`, `pools` and `picks`.
`_utc_iso` still has two copies.

### 6.4. Long Method — loading the Pool page

#### Location and evidence

The Pool page's [`load()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/ce99813b30439c65a648cb67e2ef868829033d72/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L118-L202)
is 85 lines long. It handles Pool errors and previews, coordinates three
additional requests, and builds the page data. The Pool fetch already has a
helper, [`readPool()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/ce99813b30439c65a648cb67e2ef868829033d72/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L105-L116).
The remaining mix of request handling and response construction makes this a
[Long Method](https://refactoring.guru/smells/long-method).

#### Design consequences

The shape of the page data is assembled separately for a
[failed Pool request](https://github.com/MESW-LES-2627/les-project-group-8/blob/ce99813b30439c65a648cb67e2ef868829033d72/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L132-L141),
a [preview](https://github.com/MESW-LES-2627/les-project-group-8/blob/ce99813b30439c65a648cb67e2ef868829033d72/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L146-L155),
and a [full Pool](https://github.com/MESW-LES-2627/les-project-group-8/blob/ce99813b30439c65a648cb67e2ef868829033d72/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L192-L200).
Adding a field that the page always expects takes three edits, and missing
one branch can produce inconsistent page data. The two places that handle a
`401`, [the Pool fetch](https://github.com/MESW-LES-2627/les-project-group-8/blob/ce99813b30439c65a648cb67e2ef868829033d72/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L110-L112)
and [the Picks fetch](https://github.com/MESW-LES-2627/les-project-group-8/blob/ce99813b30439c65a648cb67e2ef868829033d72/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L183-L185),
both clear cookies and reset `locals.session`. A change to session cleanup
needs to reach both paths.

#### Possible refactoring

Use [Extract Method](https://refactoring.guru/extract-method) to move the Picks
request and its error handling to `loadPicks()`. Extract the session cleanup
shared with `readPool()` and the default page data shared by the failure and
preview branches. Keep the pending Join request count and the order in which
requests start in `load()`. Preserve the anonymous retry in `readPool()` after
a `401` and the Picks fetch's handling of `403`. The
[US37 preview test](https://github.com/MESW-LES-2627/les-project-group-8/blob/ce99813b30439c65a648cb67e2ef868829033d72/frontend/e2e/visibility.spec.ts#L47)
covers what the visitor sees. A focused loader test could verify that the
preview starts none of the three requests and that a `401` on either fetch
clears the session.

#### Implementation status

Implemented in
[`fc3cc97`](https://github.com/MESW-LES-2627/les-project-group-8/commit/fc3cc97773e7eadde65245ed453498eed95a64b5).
The [Pool page loader](https://github.com/MESW-LES-2627/les-project-group-8/blob/fc3cc97773e7eadde65245ed453498eed95a64b5/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L104-L203)
delegates Pick loading to `loadPicks()`, uses `clearLocalSession()` for both
`401` paths, and builds the failure and preview responses through
`emptyPoolPage()`. The [loader tests](https://github.com/MESW-LES-2627/les-project-group-8/blob/fc3cc97773e7eadde65245ed453498eed95a64b5/frontend/src/routes/pools/%5Bid%5D/page.server.test.ts)
cover the anonymous retry, the preview without follow-up requests, and the
handling of Picks errors on the full page.

### 6.5. Feature Envy — scoring knows how a Resolution determines correctness

#### Location and evidence

[`scores._is_correct()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/ce99813b30439c65a648cb67e2ef868829033d72/backend/scores/models.py#L39-L44)
inspects the Resolution type and compares a choice answer with the winning
Outcome. For free-text Picks, it reads `pick.is_correct`, which
[`PickService._all_picks()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/ce99813b30439c65a648cb67e2ef868829033d72/backend/picks/service.py#L71-L84)
fills from `TextResolution.judgements`. This is
[Feature Envy](https://refactoring.guru/smells/feature-envy): the function
reads only the data of the Pick and the Resolution. It is the scoring case of the
branching outside the Bet described in
[§5.1](#51-strategy--validating-a-picks-answer-by-the-bets-answer-type).

#### Design consequences

Changing how a Resolution represents correctness requires checking both
modules. For example, if the Pick service stops populating `is_correct` when it
loads a free-text Pick, that Pick can stop contributing to the Record even
though its Resolution still contains a judgement. The counting code treats a
missing judgement as neither a win nor a loss, so the resulting totals can
look valid.

#### Possible refactoring

Use [Move Method](https://refactoring.guru/move-method) to put the correctness
rules in the existing
[`AnswerStrategy`](https://github.com/MESW-LES-2627/les-project-group-8/blob/ce99813b30439c65a648cb67e2ef868829033d72/backend/pools/answers.py#L71-L110),
which already parses answers and Resolutions. `Bet` can expose the operation
and delegate with the Pick ID, answer and Resolution. The strategy keeps the
rules that vary by answer type together. Scoring and Pick annotation use the
same rule, while storage and serialization retain their existing roles.
Preserve the Pick response and the Reveal check,
and keep `False` distinct from `None`. The
[US33 tests](https://github.com/MESW-LES-2627/les-project-group-8/blob/ce99813b30439c65a648cb67e2ef868829033d72/backend/tests/acceptance/test_us33_resolve_open_ended.py#L45)
check published judgements and Record totals. The
[US31 tests](https://github.com/MESW-LES-2627/les-project-group-8/blob/ce99813b30439c65a648cb67e2ef868829033d72/backend/tests/acceptance/test_us31_leaderboard.py#L26)
cover ordering, ties and the empty Leaderboard before the deadline.

#### Implementation status

Not implemented.

### 6.6. Feature Envy — the routes decide which 403 means an Account has no User

#### Location and evidence

Flask answers 403 both when the token's Account has no User and when a
business rule refuses the request. Only
[the message](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/shared/auth.py#L76-L79) tells them
apart. At `b1216dd`, three places in the page server worked out from an
`ApiError` whether its Account has no User:
[`membershipAction`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/server/membership.ts#L41-L43),
[`submitPoolChange`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L238-L240) and
[the `pick` action](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L440-L442). Each tests
`err.status === 403 && err.message === NO_USER`. The copy of Flask's text,
[`NO_USER`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/server/membership.ts#L6-L7), lives in `membership.ts`,
which reads no answer from Flask itself.
[The account page](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/routes/account/+page.server.ts#L37-L39) and
[the new-Pool page](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/routes/pools/new/+page.server.ts#L42-L44) answer the
same question another way: for them every 403 means no User.

This is [Feature Envy](https://refactoring.guru/smells/feature-envy): each
fragment reads only the `ApiError`'s data, its status and its message, and
none of the data of the code around it. The fragments sit in module
functions rather than methods, as `_is_correct()` does in
[§6.5](#65-feature-envy--scoring-knows-how-a-resolution-determines-correctness), but the data
they read belongs to an object, the `ApiError`, and that is where the
catalog's treatment moves them.

#### Design consequences

The page server's knowledge of Flask's answers is meant to sit in the
facade ([§5.9](#59-facade--one-door-from-the-page-server-to-flask)), but this
part of it was copied into three places. If Flask rewords the message, each
copy has to change. A missed one turns the redirect to `/no-user` into a
form error, and no frontend test covers that redirect, so nothing would
fail. The two pages with the looser rule also make a reader check which rule
applies where.

#### Possible refactoring

1. [Extract Method](https://refactoring.guru/extract-method) on the
   condition, named for its purpose: the Account has no User. The catalog
   applies it when only part of a method touches another object's data.
2. [Move Method](https://refactoring.guru/move-method) into `ApiError`, which
   holds all the data the condition uses, as the getter `noUser`.
3. [Move Field](https://refactoring.guru/move-field) of `NO_USER` from
   `membership.ts` to `api.ts`, next to the method that uses it, and stop
   exporting it.
4. Replace the condition in the three places with `err.noUser`, and the bare
   `status === 403` checks in the account and new-Pool pages too.

Preserve the redirect to `/no-user` for an Account without a User, and keep
every other 403 as a form error. Step 4 changes the rule in the account and
new-Pool pages without changing what they do:
[renaming](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/users/service.py#L21-L29) and
[creating a Pool](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L63-L66) raise no
403 of their own, so their only 403 comes from the login guard. The
[backend's acceptance tests](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/tests/acceptance/test_us5_see_who_i_am.py#L72)
pin Flask's wording. A route test that rejects a call with that 403 and
expects `/no-user` would cover the frontend side.

#### Implementation status

Implemented in [`942632f`](https://github.com/MESW-LES-2627/les-project-group-8/commit/942632f67ee17e8f918cca09243a3e8632c4b86a).
[`ApiError.noUser`](https://github.com/MESW-LES-2627/les-project-group-8/blob/942632f67ee17e8f918cca09243a3e8632c4b86a/frontend/src/lib/server/api.ts#L6-L25)
holds the condition and Flask's text, and
[`membershipAction`](https://github.com/MESW-LES-2627/les-project-group-8/blob/942632f67ee17e8f918cca09243a3e8632c4b86a/frontend/src/lib/server/membership.ts#L38-L40)
and the four routes ask it. The route tests still pass, but none covers the
redirect itself yet.

### 6.7. Large Class — `Pool` handles lifecycle, bets, membership, and join requests

#### Location and evidence

[`Pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/models.py#L156-L376)
has 10 fields and 30 methods (220 lines).
[§5.5](#55-aggregates--deciding-which-objects-must-change-together) counted
29 at `b1216dd`; US54 added `awaiting_resolution_count`
([`3c76b57`](https://github.com/MESW-LES-2627/les-project-group-8/commit/3c76b5731b00b88f077b954e470ca0e4ae09bfef)).
The methods span four distinct responsibilities:

1. Lifecycle, status, and editing (`is_past_deadline`, `is_resolved`, `state`, `status`, `awaiting_resolution_count`, `reveal`, `changes_from`, `close_picking`, `_require_editor`);
2. Bet authoring, picking, and resolution (`find_bet`, `add_bet`, `require_bet_deletion`, `answer`, `resolve`);
3. Membership and visibility (`membership_of`, `readable_by`, `members`, `is_former_member`, `require_member_manager`, `remove`, `_membership`, `leave`);
4. Join-request workflow (`_require_creator`, `_pending_request`, `request_join`, `cancel_request`, `pending_requests`, `approve`, `approve_all`, `reject`).

It also repeats creator-authorization checks in five places
([`_require_editor`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/models.py#L248-L250),
[`require_member_manager`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/models.py#L278-L281),
[`_require_creator`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/models.py#L294-L296),
and inline checks in
[`add_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/models.py#L202-L203)
and [`require_bet_deletion`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/models.py#L208-L209)).
Meanwhile, [`_to_list_item`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/repository.py#L293-L310)
constructs a dummy `Pool` with `decider=creator` and empty `bets=()` just so
[`PoolListItem`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/listing.py#L31-L50)
can reuse `is_past_deadline` and `membership_of`. This is
[Large Class](https://refactoring.guru/smells/large-class).

**How the class grew.** The smell came from fixing another one, and most of
all from the Memberships:

| When | What changed | Methods of `Pool` |
| :- | :- | :- |
| 2 December, [`28e3f6d`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/pools/models.py#L104-L123) | The Data Class of [§6.2](#62-data-class--pool-bet-and-leaderboardentry): `state`, `status`, `find_bet`. | 3 |
| 3 December, [`c19396f`](https://github.com/MESW-LES-2627/les-project-group-8/commit/c19396f7c2e0615b50e1194b9576b63c568adafd), [`4d1524d`](https://github.com/MESW-LES-2627/les-project-group-8/commit/4d1524d31e288f06cdbbd2c5e8dd40ef27047590) | §6.2's refactoring moves the services' rules into the Pool: `add_bet`, `answer`, `resolve`, and `reveal` from [§6.1](#61-comments--the-deadline-rule-on-list_all_picks). | 7 |
| 5 December, [`e84297e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e84297e710221708e20f71795a305be90e2506c3) | Memberships join the Pool aggregate (US35, [ADR 0011](adr/0011-every-join-needs-the-creators-approval.md)): requesting to join, cancelling, approving, rejecting and leaving. | 17 |
| 5 December, [`97ba625`](https://github.com/MESW-LES-2627/les-project-group-8/commit/97ba6259a28bd5f10c6a0444dc860df1f616029b), [`8ad4506`](https://github.com/MESW-LES-2627/les-project-group-8/commit/8ad450679ee8b0f8bc7a67b7eac3fa2010603c87), [`641e8e7`](https://github.com/MESW-LES-2627/les-project-group-8/commit/641e8e7dc01807aa525f54616e0385e1d6b815f5) | US37 `readable_by`, US38 managing Members, and `is_past_deadline`. | 23 |
| 7–10 December, [`39cf2e9`](https://github.com/MESW-LES-2627/les-project-group-8/commit/39cf2e9ff87528e77314807d9dc150f20098b13f), [`feb47a5`](https://github.com/MESW-LES-2627/les-project-group-8/commit/feb47a5dc7b7cc5015daf32448cbe4d8f2519ae0), [`aef8e3e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/aef8e3ee7f49f319e86abaa7e66d2a947dddec13), [`5ee8ec2`](https://github.com/MESW-LES-2627/les-project-group-8/commit/5ee8ec25f2cc52ac5d0408e5a88e7187f3e7d77b), [`3c76b57`](https://github.com/MESW-LES-2627/les-project-group-8/commit/3c76b5731b00b88f077b954e470ca0e4ae09bfef) | US34 `is_resolved`, US45 moving the deadline, US49 `approve_all`, US51 `require_bet_deletion`, US54 `awaiting_resolution_count`. | 30 |

When §6.2 was fixed there were no Memberships yet. That refactoring gave the
Pool four methods; the Membership rules gave it 16 of today's 30 (US35, US37,
US38 and `approve_all` from US49). They went into the root because they are
rules of the Pool aggregate ([§5.5](#55-aggregates--deciding-which-objects-must-change-together)),
and nothing divided them inside it.

#### Design consequences

Every change to join requests, member management, bet lifecycle, or pool settings
modifies the same class. Constructing a partial `Pool` for home-page listing
hides that `decider` and `bets` are unpopulated there—calling `is_resolved` or
`find_bet` on `PoolListItem.pool` would silently return wrong results.

#### Possible refactoring

We reached this proposal on 15 December 2026, when the group found this smell
while reviewing these sections
([#553](https://github.com/MESW-LES-2627/les-project-group-8/pull/553)) and
discussed whether a Large Class at the root of an aggregate can be split
without splitting the aggregate.

The Pool has to stay the root, but the aggregate does not have to be one
class. Vernon has the root offer one surface and delegate to the parts inside
it [1]. In a thread about a team that split a large aggregate into several
classes without moving its boundary, Greg Young answers that nothing says one
aggregate is one class, and Rickard Öberg that an aggregate is not a class [2]. So the treatment is
[Extract Class](https://refactoring.guru/extract-class) inside the boundary,
not a new aggregate:

1. Extract Class of the Membership rules into a value object, `Memberships`,
   holding the Creator and the Pool's `Membership` values. It takes the queries
   `membership_of`, `members` and `is_former_member`, and the private helpers
   `_membership`, `_pending_request` and `_require_creator`. Like the Pool's,
   its methods return values or raise and change nothing
   ([§5.10](#510-side-effect-free-functions--the-pool-decides-the-repository-writes)).
2. The decisions stay in `Pool` as its surface, each asking `Memberships`:
   `request_join`, `approve` and `approve_all` also check `state(now)`,
   `answer` the Bet and the state, and `readable_by` reads `listed`.
   `cancel_request`, `pending_requests`, `reject`, `remove` and `leave` stay
   too, so every rule is still checked through the root.
3. [Extract Method](https://refactoring.guru/extract-method) to unify the
   creator-check guard.

The boundary and the transactions do not change. The Pool repository builds
`Memberships` from the rows it already reads, so there is no new repository.
Making Membership an aggregate of its own is the alternative §5.5 rejects:
joining, picking and reading an unlisted Pool depend on the Pool's deadline,
Creator or `listed`, so each of those rules would cross aggregates and move
back into the services, as before §6.2.

Two smells wait on either side of the cut. Moving a decision that needs the
Pool's state into `Memberships` would make it
[Feature Envy](https://refactoring.guru/smells/feature-envy) of the Pool, so
step 2 keeps those in the root. Keeping the three queries on `Pool` as
one-line forwards would add a [Middle Man](https://refactoring.guru/smells/middle-man),
so the callers that only ask, the serializers, `PickService` and
`ScoreService`, ask `pool.memberships`. The error order (403 vs 404 vs 409)
must not change. Acceptance tests in `test_us35_request_to_join.py`,
`test_us37_unlisted_pools.py`, `test_us38_manage_members.py`, and
`test_us49_edit_pool_and_approve_all.py` cover these invariants.

Sources:

1. Vaughn Vernon, *Implementing Domain-Driven Design*, Addison-Wesley, 2013, chapter 10, "Aggregates", [section "Implementation"](https://www.informit.com/articles/article.aspx?p=2020371&seqNum=8): "Using Law of Demeter and Tell, Don't Ask".
2. [Resizing Event Driven Aggregates](https://groups.google.com/g/dddcqrs/c/AcAX3AmP-KQ), DDD/CQRS Google Group, 2021: the replies by Greg Young and Rickard Öberg.

#### Implementation status

Not implemented.

### 6.8. Divergent Change — `Pool` and `Bet` parse raw HTTP JSON payloads inside domain methods

#### Location and evidence

The Pool, its Bets and their answer strategies take the request's JSON body
as a `dict` and read it themselves, in
[`pools/models.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/models.py) and
[`pools/answers.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/answers.py):

- [`Pool.add_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/models.py#L200-L205)
  hands the body to [`parse_new_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/models.py#L421-L437), and
  [`parse_new_pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/models.py#L377-L387) reads a new Pool's;
- [`Pool.changes_from`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/models.py#L215-L238)
  calls `require_json_object(payload)` and `accept_only(payload, "name", "description", "listed", "deadline")`;
- [`Bet.resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/models.py#L145-L153)
  calls `require_json_object(payload)` and `accept_only(payload, "winning_outcome_id", "judgements")`;
- [`Pool.answer`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/models.py#L350-L359) takes `payload: dict`, and
  [`AnswerStrategy`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/answers.py#L71-L137)
  reads its keys.

This is [Divergent Change](https://refactoring.guru/smells/divergent-change):
`pools/models.py` changes when a rule of the Pool changes and also when the
API renames a field or changes the shape of a body.
[§5.4](#54-layered-architecture--separating-business-rules-from-http-and-storage)
already says so: "Renaming a request field changes the model".

#### Design consequences

Each method mixes two kinds of check: the body's shape (a JSON object, the
fields an endpoint reads, the type of each) and the rules of the Pool (who
acts, what its state allows, a deadline in the future). Calling the Pool from
anywhere but a route needs a `dict` with the exact wire keys.

#### Possible refactoring

Our sources separate the two checks the same way. Percival and Gregory check a
message's syntax at the edge and its business rules in the domain model [1].
Khorikov keeps data from the outside world out of the domain classes [2], and
warns that moving the rules out of the entity "encourages business logic
leakage" [3]. King parses the input once, at the boundary, into a type that
keeps what was checked [4]. So only the shape leaves the Pool:

1. [Extract Class](https://refactoring.guru/extract-class): typed inputs,
   `PoolInput`, `BetInput`, `AnswerInput` and `ResolutionInput`, each
   holding a body's fields once their JSON types are checked.
2. [Move Method](https://refactoring.guru/move-method): reading the body
   moves to `pools/requests.py`, which the services call before loading the
   Pool.
3. The Pool, the Bet and the strategies take these inputs, never a `dict`,
   and keep every rule, in the same order as before. Which field an answer
   must have still depends on the Bet's answer type
   ([§5.1](#51-strategy--validating-a-picks-answer-by-the-bets-answer-type)),
   so the strategy refuses the other field, as before.

The cost is the order of the status codes. The body's shape is now checked
before anything else, as `PickService.save_pick` already did, so a request
that breaks a rule and also sends a body that is not a JSON object gets 400,
not 403 or 409.

Sources:

1. Harry Percival and Bob Gregory, *Architecture Patterns with Python*, O'Reilly, 2020, [Appendix E, "Validation"](https://www.cosmicpython.com/book/appendix_validation.html): sections "Validating at the Edge", "Validating Semantics" and "Validating Pragmatics".
2. Vladimir Khorikov, [Always valid vs not always valid domain model](https://enterprisecraftsmanship.com/posts/always-valid-vs-not-always-valid-domain-model/), 7 August 2017: section "Summary".
3. Vladimir Khorikov, [Validation and DDD](https://enterprisecraftsmanship.com/posts/validation-and-ddd/), 13 September 2016: section "Solution 2: checking validity in the application services layer".
4. Alexis King, [Parse, don't validate](https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/), 5 November 2019.

#### Implementation status

Implemented in
[`685d5a6`](https://github.com/MESW-LES-2627/les-project-group-8/commit/685d5a68e3d18f372e953a119b15c6b80d84d502).
A first attempt in [#553](https://github.com/MESW-LES-2627/les-project-group-8/pull/553)
([`6698be9`](https://github.com/MESW-LES-2627/les-project-group-8/commit/6698be967bb24a23220631bee62978f8c82bc96e))
also moved the deadline and options rules into the parsing module and the
order of the checks into the services, which brings back the
[§6.2](#62-data-class--pool-bet-and-leaderboardentry) smell; that part was
reverted. [`pools/requests.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/685d5a68e3d18f372e953a119b15c6b80d84d502/backend/pools/requests.py)
reads each body, and
[`Pool.changes_from`](https://github.com/MESW-LES-2627/les-project-group-8/blob/685d5a68e3d18f372e953a119b15c6b80d84d502/backend/pools/models.py)
still checks 403, 409, then 400 for a value. The only test that changed is
the case in `test_us18_resolve_only_as_decider.py` where a non-decider sends
a body that is not a JSON object.

### 6.9. Primitive Obsession — raw `str` IDs and `(user_id, user_name)` pairs

#### Location and evidence

Entity identifiers (`pool_id`, `bet_id`, `user_id`) are passed across services as
raw `str` (often untyped), and user summaries are stored as separate primitives
in `scores`:

- [`PoolService.get_pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/service.py#L41-L45)
  checks `is_uuid(pool_id)` without normalizing, whereas
  [`PoolService.delete_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/service.py#L72-L75)
  and [`PickService.delete_former_member_picks`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/picks/service.py#L60-L65)
  manually call `str(UUID(...))`, and
  [`PickService.save_pick`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/picks/service.py#L110)
  only calls `str(bet_id)`.
- In [`scores/models.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/scores/models.py),
  [`Score`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/scores/models.py#L14-L20),
  [`PlayedPools`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/scores/models.py#L88-L93),
  and [`UserRecord`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/scores/models.py#L97-L106)
  store `user_id: str` and `user_name: str` as separate fields instead of
  `UserSummary`
  ([`pools/models.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/models.py#L48-L57)).

This is [Primitive Obsession](https://refactoring.guru/smells/primitive-obsession).

#### Design consequences

Every service method accepting an ID from a URL path must remember to validate
and normalize the UUID itself; omitting `is_uuid` or `str(UUID(...))` lets
malformed or non-canonical UUIDs reach PostgREST (producing 500s instead of 404s
or breaking string equality). Repeating `(user_id, user_name)` in three `scores`
classes duplicates the user-summary representation already modeled in `pools`.

#### Possible refactoring

Use [Replace Data Value with Object](https://refactoring.guru/replace-data-value-with-object)
to introduce a validated, normalized UUID identifier type (or boundary parser)
at route/service entry points, and reuse `UserSummary` (or a shared `UserRef`)
in `Score`, `PlayedPools`, and `UserRecord`. Risk is low; malformed-ID cases in
`test_us18_resolve_only_as_decider.py`, `test_us51_delete_bet.py`, and
`test_us38_manage_members.py` plus `test_us31_leaderboard.py` and
`test_us32_record_across_pools.py` verify the 404 and JSON output contracts.

#### Implementation status

Implemented. `normalize_uuid` and `require_uuid` in `backend/shared/validation.py`
centralize UUID validation and canonical normalization for `PoolService.get_pool`,
`PoolService.delete_bet`, and `PickService.delete_former_member_picks`, and
`Score`, `PlayedPools`, and `UserRecord` in `backend/scores/models.py` now store
`user: User` instead of separate `user_id` and `user_name` strings.

### 6.10. Shotgun Surgery — adding or changing an `AnswerType` variant

#### Location and evidence

Although `AnswerStrategy`
([`pools/answers.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/answers.py#L71-L155))
encapsulates answer and resolution parsing, adding a new `AnswerType` (such as
numeric or list-selection Bets from §§2.1–2.2) still requires coordinated edits
across at least 7 files outside `answers.py`:

- [`parse_new_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/models.py#L427-L437)
  (`if answer_type == AnswerType.TEXT:`);
- [`PoolService.publish_resolution`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/service.py#L162-L167)
  (`if isinstance(resolved.resolution, TextResolution):`);
- [`bet_to_json`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/serializers.py#L101-L115)
  and `_resolution_to_json` (`isinstance(..., ChoiceResolution)` / `TextResolution`);
- [`_to_resolution`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/repository.py#L342-L347)
  (`if answer_type == AnswerType.TEXT:`);
- [`pick_to_json`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/picks/routes.py#L62-L63)
  (`isinstance(pick.answer, ChoiceAnswer)` / `TextAnswer`);
- [`_answer_columns` and `_to_answer`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/picks/repository.py#L85-L98);
- [`validateBet`, `readAnswer`, and `resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L52-L107)
  and [`BetCard.svelte`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/frontend/src/lib/components/BetCard.svelte#L45-L146).

This is [Shotgun Surgery](https://refactoring.guru/smells/shotgun-surgery).

#### Design consequences

Adding a new Bet answer type forces small, easy-to-miss conditional edits across
domain parsing, service persistence, repositories, JSON serializers, and
SvelteKit handlers. Forgetting one branch (e.g., `_answer_columns` or
`_resolution_to_json`) causes runtime `TypeError`s or silent `None` fields in
API responses.

#### Possible refactoring

Use [Move Method](https://refactoring.guru/move-method) and
[Replace Conditional with Polymorphism](https://refactoring.guru/replace-conditional-with-polymorphism)
to move serialization, DB-column mapping, and resolution-persistence dispatch
onto `AnswerStrategy` (or a per-`AnswerType` codec registry), while keeping
`pools` independent of `picks` by having `Answer` / `Resolution` objects expose
generic column/JSON dictionaries. Acceptance tests in
`test_us26_multiple_choice.py`, `test_us28_open_ended.py`, and
`test_us33_resolve_open_ended.py` verify both existing answer types.

#### Implementation status

Not implemented.

### 6.11. Duplicate Code — repeated action session and error handling on the Pool page

#### Location and evidence

In [`pools/[id]/+page.server.ts`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L223-L497),
[`submitPoolChange`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L223-L248)
already centralizes session checks, `401 -> endSession + redirect`,
`403 err.noUser -> redirect('/no-user')`, and `ApiError` status mapping for six
actions (`join`, `cancelRequest`, `leave`, `updatePool`, `closePicking`,
`deleteBet`). However, four other actions in the same file duplicate that
`try/catch` block inline:

- [`resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L297-L343)
  omits the `err.noUser -> redirect('/no-user')` check;
- [`disableResolveConfirm`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L345-L370)
  redirects *any* `403` to `/no-user` and treats only `400` as a client error;
- [`addBet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L372-L429)
  omits `err.noUser` and `409`;
- [`pick`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L431-L497)
  collapses `400`, `403`, and `404` into HTTP `400`.

This is [Duplicate Code](https://refactoring.guru/smells/duplicate-code).

#### Design consequences

Session-expiry and `noUser` handling have already drifted across actions in the
same file: an account without a User profile submitting `resolve` or `addBet`
sees a generic form error instead of being redirected to `/no-user`, and any
future change to cookie cleanup or auth redirects must be updated in five
places.

#### Possible refactoring

Use [Extract Method](https://refactoring.guru/extract-method) to generalize
`submitPoolChange` (parameterizing client-error status codes, `noUser` handling,
and redirect target) so all ten actions share one session and `ApiError`
handler. Trade-off: `pick`'s intentional `403/404 -> 400` mapping and `addBet`'s
`403` behavior must be preserved via options, which can be verified with unit
tests on `actions` alongside `frontend/e2e/` pool tests.

#### Implementation status

Not implemented.

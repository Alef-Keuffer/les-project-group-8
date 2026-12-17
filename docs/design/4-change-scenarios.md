# 4. Future change scenarios: coupling, cohesion, and design decisions

Three changes we expected, the coupling and cohesion each would strain, and the
design decision we took. Each scenario ends with what was built since.

## 4.1. Scenario 1 — Multiple Rounds and the interaction between Pools and Picks (Iteration 1)

**First documented:** 2026-11-08
([`207e0cb`](https://github.com/MESW-LES-2627/les-project-group-8/commit/207e0cb9f61b89c276054db67bc2453d8cb97bd2)). The
analysis describes the code at [`aec780d7`](https://github.com/MESW-LES-2627/les-project-group-8/tree/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d) (`main`, 8 November
2026), and its code links point to that revision.

### Change scenario and design context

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

We chose [US29](../iterations/1/i01.d003-user-stories.md#us29-organize-multiple-rounds-in-a-pool--later) from the detailed requirements linked by the [MVP](../mvp.md). Rounds divide a Pool into named stages, each containing its own Bets and deadline. This lets the organizer keep recurring events within one competition instead of creating a separate Pool each time. For example, a Pool covering a TV show's season could have a Round for each episode, grouping the Bets about that episode. Earlier Picks and results remain part of the same Pool as new Rounds are added. One Round could close while another still accepts Picks. Adding this feature would make the existing dependency more complex: PickService would otherwise need to understand the new Round structure and replace its Pool-wide closing check. Our proposal addresses both the feature and this coupling between responsibilities.

The relevant implementation boundaries are [PoolService](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/backend/pools/service.py) and [PickService](https://github.com/MESW-LES-2627/les-project-group-8/blob/aec780d7f7aa34396ed6e05bfc8bb7a74a54d51d/backend/picks/service.py).

### Coupling and cohesion analysis

**Integration strength.** The current interaction combines model coupling, because PickService understands Pool, Bet and Outcome structures, and functional coupling, because it applies pool-related business rules. The validation operation moves this interaction towards contract coupling: PickService needs to understand the request and its success or rejection, while PoolService owns the rules behind that response. This reduces shared knowledge.

**Distance.** We measure distance in the source code. `picks` and `pools` are separate modules of the backend, so PickService and the Pool are far apart, and the change keeps them so. Pool, PoolService and a future Round are in the same module, `pools`, so they are close. Keeping Round and Bet authoring together keeps their necessary joint changes local. A separate Round service would put a strong relationship, a Round's need for its Pool's authority and its Bets, between parts that are far apart.

**Volatility.** Competition structure and participation rules belong to our core prediction domain, where further evolution is expected. US29 provides a concrete example of changing deadline rules. The structure PickService reads also changed twice in the week before `aec780d7`: Outcomes became two to ten, in order ([`938bfea`](https://github.com/MESW-LES-2627/les-project-group-8/commit/938bfeaae0f1e8dd4543e8ca08af5a804f676830)), and Pools came to contain Bets, each with its own Picks ([`dc58c9a`](https://github.com/MESW-LES-2627/les-project-group-8/commit/dc58c9aae7f4acf07ab6083169967e83c9639dff), [ADR 0004](../adr/0004-pools-contain-bets.md)). The refactoring does not make these business rules less volatile. A later change to deadline ownership could stay within pool management while the validation contract remains stable. Changes to that contract would still affect PickService.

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

### Alternatives, decision, and consequences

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
root established by [ADR 0004](../adr/0004-pools-contain-bets.md). Pool remains responsible for the organizer's authority and the arrangement of its Rounds, each Round determines when its Bets accept Picks. Existing Pools can be treated as having one Round, and adding another must preserve earlier answers and results. Round uses the same language and ownership rules as Pool and Bet, so this change does not justify a new bounded context.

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

### Since then (`b1216dd`)

At [`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`, 11 December 2026), Rounds are not
built yet: the deadline is still [the Pool's](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L160).
The Pick rules did leave PickService, but for the Pool itself rather than a
PoolService operation: [`Pool.answer()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L341-L350)
checks that the User is a Member, that the Bet is in the Pool and still takes
Picks, and reads the answer, and
[`PickService.save_pick()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/service.py#L100-L113) saves what
it returns. The deadline rule has kept moving, as the volatility above expected:
[ADR 0009](../adr/0009-picks-lock-and-reveal-apart-from-the-deadline.md) gives a
Pool and each of its Bets a Pick lock, a deadline and a Reveal instead of one
deadline. It is not built yet, but it changes the same rule, now inside
`Pool.answer()` rather than in PickService.

## 4.2. Scenario 2 — Supporting open-ended Bets alongside multiple-choice Bets (Iteration 2)

**First documented:** 2026-11-20
([`428778b`](https://github.com/MESW-LES-2627/les-project-group-8/commit/428778bdf1eec291c44569bbf21d91a9fd411a5c)). The
analysis describes the code at [`58f3a2cb`](https://github.com/MESW-LES-2627/les-project-group-8/tree/58f3a2cb136bdc3def7e1a93b6a1df8117044ef2) (`main`, 20 November
2026), and its code links point to that revision.

### Change scenario and design context

An organizer running a football prediction Pool may want to ask “Who will
score first?” without listing every possible player. [US28](../iterations/2/i02.d003-user-stories.md#us28-create-and-answer-an-open-ended-bet--later)
describes this feature, and the [vision domain model](https://github.com/MESW-LES-2627/les-project-group-8/blob/58f3a2cb136bdc3def7e1a93b6a1df8117044ef2/docs/diagrams/1/DomainModel.puml)
already includes `OpenEndedBet`. This scenario uses the current shared Pool
deadline and can be implemented independently of the Rounds proposal.

At `58f3a2cb`, each Bet has two to ten predefined Outcomes. Radio buttons and dropdowns
are two presentations of the same choice format
([ADR 0004](../adr/0004-pools-contain-bets.md)). `PoolService` validates the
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

### Coupling and cohesion analysis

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

### Alternatives, decision, and consequences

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

### Since then (`b1216dd`)

At [`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`, 11 December 2026), open-ended Bets
are built ([migration](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/migrations/20261125120000_open_ended_bets.sql)),
with answers of up to 500 characters. The Decider can also resolve one, by
judging each of its Picks correct or not
([US33](../iterations/3/i03.d003-user-stories.md#us33-resolve-an-open-ended-bet--done)),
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
  Class smell of [§6.2](6-code-smells.md#62-data-class--pool-bet-and-leaderboardentry) showed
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
[§5.1](5-design-patterns.md#51-strategy--validating-a-picks-answer-by-the-bets-answer-type) lists
among the pattern's disadvantages.

## 4.3. Scenario 3 — Per-Bet lock and deadline (Iteration 4)

**First documented:** 2026-12-17. The analysis describes the code at
[`29a0c78`](https://github.com/MESW-LES-2627/les-project-group-8/tree/29a0c78c3b3f52712711bc2d7872768021e2fe13)
(`staging`, 17 December 2026). The change it chose is at
[`86fea0e`](https://github.com/MESW-LES-2627/les-project-group-8/tree/86fea0e610911583b0e70901ef49bc6f12352088),
the head of [#415](https://github.com/MESW-LES-2627/les-project-group-8/issues/415).
The decision is [ADR 0016](../adr/0016-a-bet-has-its-own-phase-from-one-shared-schedule.md),
taken in the [per-Bet grilling session](../assets/iterations/4/grilling-per-bet-deadline.md).

### Change scenario and design context

[US47](../stories/US47.md) lets the Creator give one Bet its own Pick lock
and deadline, earlier than the Pool's. A Pool about a match weekend can then
close Saturday's Bets on Saturday while Sunday's still take Picks.

At `29a0c78`, one Pool phase decides every action. The per-Bet actions ask
two states. Making a Pick asks the Pool's state, then the Bet's
([`models.py` lines 586–587](https://github.com/MESW-LES-2627/les-project-group-8/blob/29a0c78c3b3f52712711bc2d7872768021e2fe13/backend/pools/models.py#L586-L587)),
and withdrawing a Pick and resolving do the same. The Pool's state answers
for the Pick lock and deadline, through
[`require_pick`, `require_bet_edit` and `require_resolution` on `PoolState`](https://github.com/MESW-LES-2627/les-project-group-8/blob/29a0c78c3b3f52712711bc2d7872768021e2fe13/backend/pools/states.py#L30-L66).
The Bet's state answers only whether it has a Resolution. The Pick write
in the repository checks the Pool's lock
([`picks/repository.py` line 112](https://github.com/MESW-LES-2627/les-project-group-8/blob/29a0c78c3b3f52712711bc2d7872768021e2fe13/backend/picks/repository.py#L112)).

US47 therefore moves the question "may this Pick be made?" from the Pool to
the Bet. A Bet can be locked or closed while its Pool is open.

### Coupling and cohesion analysis

**Strength.** The per-Bet actions in `Pool` have model coupling to
`PoolState`: they rely on the Pool's phase standing for every Bet's. With
US47, that knowledge is wrong for any Bet with its own times. Each per-Bet
action would have to compare the Bet's times with the clock itself, which is
functional coupling on the time rule: the same comparison in every action.

**Distance.** `Pool`, `Bet`, `states.py` and the new `schedule.py` are all in
`pools/`, so the links inside the model are close. The Pick, Bet edit and
Resolution SQL guards are in `picks/repository.py` and `pools/repository.py`,
a layer away from the model.

**Volatility.** Times have changed often: US45 moved the deadline, US46
added the Pick lock, US48 added a reveal time, and US47 adds a pair per
Bet. The time rule is likely to change again, for example with the Rounds of
[§4.1](#41-scenario-1--multiple-rounds-and-the-interaction-between-pools-and-picks-iteration-1).

Each link, before → after the change, in the terms of the balanced coupling
model of §4.1:

| Link | Strength | Distance | Volatility | Balance |
| :- | :- | :- | :- | :- |
| Per-Bet actions → the time rule | Model: they trust the Pool's phase → contract: they ask `BetState` | Close: `pools/` | Often | High cohesion on knowledge US47 makes wrong → high cohesion on the Bet's own phase |
| `PoolState` → per-Bet actions | Functional: four per-Bet methods → none | Close | Often | Low cohesion: Pool-wide and per-Bet rules in one class → high cohesion |
| `Pool.state` and `Pool.bet_state` → the time comparison | – → functional: both call `Schedule.phase` | Close | Often | – → high cohesion, balanced: one comparison |
| SQL guards → the time rule | Functional: `COALESCE(lock_at, deadline)` on the Pool → functional: `LEAST` over the Bet's and the Pool's times | Far: the repository layer | Often | Tight coupling on volatile knowledge, unbalanced → unchanged |

The last link stays unbalanced. A write must close a race in its own
transaction ([ADR 0012](../adr/0012-flask-reaches-postgres-directly.md)), so
the SQL repeats the rule `Schedule.phase` holds. A change to the rule edits
both. The repository tests in `backend/tests/integration/` exercise each
guard against a Bet with its own times.

### Alternatives, decision, and consequences

| Option | Benefits | Drawbacks | Complexity |
| :- | :- | :- | :- |
| **Keep one Pool state and test the Bet's times in each action.** | Fewest classes. | Every per-Bet action restates the time rule: the conditional the State pattern removed ([§5.2](5-design-patterns.md#52-state--what-a-pool-and-a-bet-allow-in-each-phase)). | Low at first, growing with each action. |
| **A Pool state composed from its Bets' states.** | One state for the page. | Loses the Pool's own lock and deadline, which still govern Join requests and adding Bets. | Medium. |
| **Give the Bet its own phase states, derived from one shared `Schedule`** (chosen). | Each action asks the state of what it acts on; one comparison of times with the clock. | Two parallel hierarchies, and the Pool, not the Bet, derives the Bet's state. | Medium. |
| **Rewrite a Bet's times when the Pool's move earlier.** | No clamping on read. | Loses what the Creator set, and cannot be undone if the Pool's deadline moves later again. | Medium, with data loss. |

**Decision.** Option 3
([ADR 0016](../adr/0016-a-bet-has-its-own-phase-from-one-shared-schedule.md)).
What changed, and where, at `86fea0e`:

- **`Schedule`** ([`schedule.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/schedule.py#L14-L37)):
  a value object with `phase(now)` and `within(other)`
  ([§5.7](5-design-patterns.md#57-value-objects--describing-answers-results-and-references-without-identity)).
- **`BetState`** ([`states.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/states.py#L122-L226)):
  open, locked, closed and resolved, with the four per-Bet methods
  `PoolState` lost
  ([§5.2](5-design-patterns.md#iteration-4-moving-the-phase-to-the-bet)).
- **`Pool`** ([`models.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/models.py#L293-L314)):
  `bet_schedule` clamps a Bet's times by the Pool's, and `bet_state` derives
  its state. Every per-Bet action now asks `bet_state`. Before, making a Pick,
  withdrawing one and resolving asked both the Pool's and the Bet's state, a
  Bet edit only the Pool's, and deletion only the Bet's.
- **Saving a Bet's times**
  ([`_validate_bet_times`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/models.py#L724-L742)):
  a Bet's times must be no later than the Pool's deadline when they are
  saved. Later moves of the Pool's times are handled by clamping on read.
- **SQL guards**: the Pick, Bet edit and Resolution writes compare `now` with
  the Bet's effective times
  ([Pick](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/picks/repository.py#L20-L22),
  [Bet edit and Resolution](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/repository.py#L46-L49)).
- **API**: a Bet's response carries its stored and effective times and its
  `status` ([`docs/openapi.yaml`](../openapi.yaml)).

**Consequences.** A Bet can be resolved while its Pool is open or locked. A
new per-Bet action asks `BetState` and a new Pool-wide action asks
`PoolState`; neither touches the time rule. #415 left the reveal on the
Pool's deadline; [#630](https://github.com/MESW-LES-2627/les-project-group-8/issues/630) moved the reveal, the count of Bets
awaiting Resolution and the Leaderboard to each Bet's effective deadline
([§6.11](6-code-smells.md#611-speculative-generality--bet_deadline-ignores-its-bet)).
The acceptance tests in
[`test_us47_bet_lock_and_deadline.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/tests/acceptance/test_us47_bet_lock_and_deadline.py)
cover the per-Bet rules.

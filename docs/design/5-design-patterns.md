# 5. Design patterns

[5.1. Strategy](#51-strategy--validating-a-picks-answer-by-the-bets-answer-type) · [5.2. State](#52-state--what-a-pool-and-a-bet-allow-in-each-phase) · [5.3. Dependency Injection](#53-dependency-injection--choosing-each-services-collaborators-in-one-place) · [5.4. Layered Architecture](#54-layered-architecture--separating-business-rules-from-http-and-storage) · [5.5. Aggregates](#55-aggregates--deciding-which-objects-must-change-together) · [5.6. Repositories](#56-repositories--keeping-the-database-behind-collections-of-aggregates) · [5.7. Value Objects](#57-value-objects--describing-answers-results-and-references-without-identity) · [5.8. Entities](#58-entities--what-makes-a-user-pool-bet-or-pick-the-same-thing) · [5.9. Facade](#59-facade--one-door-from-the-page-server-to-flask) · [5.10. Side-Effect-Free Functions](#510-side-effect-free-functions--the-pool-decides-the-repository-writes)

Each section describes the pattern at the commit cited there, then compares
it with [`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`, 11 December 2026) as the Iteration 4 snapshot.

## 5.1. Strategy — validating a Pick's answer by the Bet's answer type

Implements the decision of [Scenario 2](4-change-scenarios.md#42-scenario-2--supporting-open-ended-bets-alongside-multiple-choice-bets-iteration-2).
The implementation and figure below describe [`232377a`](https://github.com/MESW-LES-2627/les-project-group-8/tree/232377afd8229e2fc095c6ec842c3baa9a766341) (6 December 2026).

### Problem in context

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

### The pattern: selection and implementation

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
    class PostgresPoolRepository {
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
    PostgresPoolRepository ..> Bet : chooses, with answer_strategy_for(answer_type)
    PickService ..> Pool : answer(bet_id, payload, by)
    ResolutionService ..> Pool : resolve(bet_id, payload, by, pick_ids)
    Pool ..> Bet : uses, with parse_answer and resolve
    Bet o--> "1" AnswerStrategy : answer_strategy
    AnswerStrategy <|.. ChoiceAnswerStrategy
    AnswerStrategy <|.. TextAnswerStrategy
```

*Figure: Strategy in the `pools` module. The repository chooses each Bet's
strategy; `Pool` and the services only use the Bet.*
[PlantUML source](../diagrams/3/answer-strategy.puml)

### Consequences and alternatives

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
  was plain data. [§6.2](6-code-smells.md#62-data-class--pool-bet-and-leaderboardentry) moved
  the choice to where the Bet is built.
- *A subclass of Bet per answer type*, as the domain model draws it
  ([§2.2](2-domain.md#22-domain-model)): a `ChoiceBet` and a `TextBet`, each with its
  own `parse_answer` and `resolve`. The repository would still choose one per
  row, as it now chooses the strategy, so nothing gets simpler. And the
  subclasses would only be worth it if each also saved and showed itself, so
  that a new type touched one class and no branch outside it. That is the
  responsibility [§5.4](#54-layered-architecture--separating-business-rules-from-http-and-storage)
  gives to the repositories and the serializers, not to the domain. With the
  layers kept apart, a new type still edits each layer, so subclasses would
  move only the parsing, which the strategy already holds, and make the
  answer type part of what a Bet is instead of something it holds.

### Iteration 4 — the same strategies under a new deadline rule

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

## 5.2. State — what a Pool and a Bet allow in each phase

The implementation and figure below describe [`232377a`](https://github.com/MESW-LES-2627/les-project-group-8/tree/232377afd8229e2fc095c6ec842c3baa9a766341) (6 December 2026).

### Problem in context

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
([ADR 0009](../adr/0009-picks-lock-and-reveal-apart-from-the-deadline.md)). Each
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

### The pattern: selection and implementation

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
[PlantUML source](../diagrams/3/pool-bet-state.puml) · [SVG](../diagrams/3/pool-bet-state.svg)

### Consequences and alternatives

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

### Iteration 4 — which state decides each new action?

At the deadline, [`ClosedPoolState`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/states.py#L77-L96) now reports [`CLOSED`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/states.py#L10-L12).
[`Pool.state(now)`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L168-L179) still derives one of two
states, and [`ResolveControl`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/components/ResolveControl.svelte#L11-L28)
uses the new name. [ADR 0009](../adr/0009-picks-lock-and-reveal-apart-from-the-deadline.md)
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

### Iteration 4: moving the phase to the Bet

US47 gives each Bet its own Pick lock and deadline, so a Bet can be locked
or closed while its Pool is still open
([ADR 0016](../adr/0016-a-bet-has-its-own-phase-from-one-shared-schedule.md)).
This subsection describes
[`86fea0e`](https://github.com/MESW-LES-2627/les-project-group-8/tree/86fea0e610911583b0e70901ef49bc6f12352088),
the head of [#415](https://github.com/MESW-LES-2627/les-project-group-8/issues/415),
and tests the claims above against its diff from `staging`.

**Two parallel hierarchies.** The pattern is extended, not replaced. Each
action now asks the state of the thing it acts on:

- [`PoolState`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/states.py#L34-L56)
  (open, locked, closed, resolved) keeps the Pool-wide actions: adding a Bet,
  Join requests and their approval, and changing the Pool's own times.
- [`BetState`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/states.py#L130-L154)
  takes the per-Bet actions: making and withdrawing a Pick, resolving, and
  editing a Bet. It has the same phases as the Pool:
  [`OpenBetState`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/states.py#L157-L170),
  [`LockedBetState`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/states.py#L173-L187),
  [`ClosedBetState`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/states.py#L190-L203)
  and
  [`ResolvedBetState`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/states.py#L206-L216),
  a subclass of the closed state, because a resolved Bet is closed.

Both are derived on every call from one
[`Schedule`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/schedule.py#L14-L37)
([§5.7](#57-value-objects--describing-answers-results-and-references-without-identity)),
whose `phase(now)` holds the comparison of the times with the clock.
[`Pool.state`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/models.py#L356-L360)
maps the Pool's Schedule to a `PoolState`.
[`Pool.bet_state`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/models.py#L307-L314)
maps the Bet's effective Schedule,
[`bet_schedule`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/models.py#L300-L305),
to a `BetState`. The effective Schedule is the Bet's own, clamped by the
Pool's, so a closed Pool always has closed Bets.

**Mapping to the implementation at `86fea0e`.**

| Pattern role | Concrete implementation | What changed from `staging` |
| --- | --- | --- |
| State | `PoolState`: `require_bet_creation`, `require_join`, `require_deadline_change`, `require_lock_change`, `require_lock_now` | Lost `require_bet_edit`, `require_pick`, `require_pick_withdrawal` and `require_resolution`. |
| State | `BetState`: `require_pick`, `require_pick_withdrawal`, `require_resolution`, `require_edit`, `require_deletion` | Gained `require_edit` and a `status`; phases decide `require_pick`, `require_pick_withdrawal` and `require_resolution`, not only the Resolution. |
| ConcreteState | `OpenBetState`, `LockedBetState`, `ClosedBetState`, `ResolvedBetState` | Replace `UnresolvedBetState`. |
| Context | `Pool`: `state(now)` and `bet_state(bet, now)` | `Bet.state` is gone: a Bet's phase needs its Pool's Schedule, so the Pool derives it ([§5.5](#55-aggregates--deciding-which-objects-must-change-together)). |
| Code that uses | [`pickable_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/models.py#L616-L624), [`require_pick_withdrawal`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/models.py#L626-L633), [`resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/models.py#L635-L649), [`bet_changes_from`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/models.py#L381-L399), [`require_bet_deletion`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/models.py#L401-L407) | Making a Pick, withdrawing one and resolving asked both the Pool's state and the Bet's; a Bet edit asked only the Pool's, and deletion only the Bet's. Each now asks only `bet_state`. |

```mermaid
classDiagram
    direction LR
    class Schedule {
        <<Value Object>>
        +lock_at: datetime
        +deadline: datetime
        +phase(now) Phase
        +within(other) Schedule
    }
    class Pool {
        <<Context>>
        +schedule: Schedule
        +state(now) PoolState
        +bet_schedule(bet) Schedule
        +bet_state(bet, now) BetState
    }
    class Bet {
        +lock_at: datetime
        +deadline: datetime
        +resolution: Resolution
    }
    class PoolState {
        <<State>>
        +require_bet_creation()
        +require_join()
        +require_deadline_change()
        +require_lock_change()
        +require_lock_now()
    }
    class BetState {
        <<State>>
        +require_pick()
        +require_pick_withdrawal()
        +require_resolution()
        +require_edit(changes_structure)
        +require_deletion()
    }
    Pool o--> "*" Bet : bets
    Pool ..> Schedule : derives from
    Pool ..> PoolState : selects by its Schedule
    Pool ..> BetState : selects by the Bet's effective Schedule
    PoolState <|.. OpenPoolState
    PoolState <|.. LockedPoolState
    PoolState <|.. ClosedPoolState
    ClosedPoolState <|-- ResolvedPoolState
    BetState <|.. OpenBetState
    BetState <|.. LockedBetState
    BetState <|.. ClosedBetState
    ClosedBetState <|-- ResolvedBetState
```

*Figure: State at `86fea0e`. The Pool is the Context of both hierarchies.
The shared instances of each state, such as `OPEN_POOL`, predate this
change.*

**Did the claims hold?**

| Claim above | Verdict | Evidence in the diff |
| --- | --- | --- |
| *A new phase leaves the actions unchanged.* | Refuted for this change, though no action gained a branch. | The Bet gained three phases (open, locked, closed). No action tests a phase: each still calls one method of a state. But a Bet cannot know its phase without its Pool's times, so the phases moved the Context: a Bet cannot know its phase without its Pool's times, so `Bet.state` became `Pool.bet_state`, and the five actions in the table above each changed a line. `require_bet_deletion` also gained a `now` parameter, because a Bet's state now depends on the clock. The claim holds only for a phase that the existing Context can derive. |
| *A new action edits every state.* | Confirmed, with inheritance limiting the cost. | Moving Bet edits to the Bet added `require_edit` to `BetState` and to three of its four states; `ResolvedBetState` inherits the closed one. Moving four actions out of `PoolState` removed twelve methods from its three concrete states. Inheritance limited the cost: `require_deletion` has a default on `BetState`, so only the resolved state overrides it. |

Two disadvantages listed above changed. *More classes than two phases need*
no longer applies: the Bet has four states, for three phases and the
Resolution. *The order of the checks stays
in the actions* applies less: `resolve` asked the Bet's state and then the
Pool's, and now asks one state, so `bet_state` sets the order by testing the
Resolution first.

One new cost: the SQL guards repeat the time rule that `Schedule.phase`
holds, as the last link of the
coupling table in [Scenario 3](4-change-scenarios.md#43-scenario-3--per-bet-lock-and-deadline-iteration-4) shows.

## 5.3. Dependency Injection — choosing each service's collaborators in one place

The backend implementation and figure below describe [`0a00d85`](https://github.com/MESW-LES-2627/les-project-group-8/tree/0a00d85b92a940f7a445c2c98d45cdc649957d08) (7 December 2026).

Sources:

1. Martin Fowler, [Inversion of Control Containers and the Dependency Injection pattern](https://martinfowler.com/articles/injection.html), 23 January 2004: sections "Forms of Dependency Injection" and "Separating Configuration from Use".
2. Mark Seemann, [Composition Root](https://blog.ploeh.dk/2011/07/28/CompositionRoot/), 28 July 2011.
3. Mark Seemann, [Pure DI](https://blog.ploeh.dk/2014/06/10/pure-di/), 10 June 2014.
4. Mark Seemann, [Service Locator is an Anti-Pattern](https://blog.ploeh.dk/2010/02/03/ServiceLocatorisanAnti-Pattern/), 3 February 2010.
5. Flask documentation, [Application Factories](https://flask.palletsprojects.com/en/stable/patterns/appfactories/).

### Problem in context

The services need collaborators whose implementation depends on where the code
runs:

| Collaborator | In production | In the tests |
| --- | --- | --- |
| Storage of Users, Pools and Picks | Postgres repositories | in-memory fakes |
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

### The pattern: selection and implementation

**Pattern and rationale.** We applied Dependency Injection. A separate assembler gives each object the implementations it depends on, so the configuration of the services is apart from their use [1]. The assembler is a Composition Root, one place at the application's entry point where the object graph is composed [2], written by hand without a DI container, which Seemann calls Pure DI [3]. Configuring and using happen in different places:

- **Configuration**, once per app, in
  [`create_app`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/app.py#L31-L65), the function Gunicorn calls to start
  the backend. It takes the repositories, verifier and clock it is given, or
  builds the Postgres ones, the verifier for the published keys and the system
  clock ([lines 38–45](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/app.py#L38-L45)). Then it builds the services,
  guards and blueprints and hands each its collaborators
  ([lines 47–63](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/app.py#L47-L63)).
- **Use**, everywhere else: `PoolService` calls `self._repository` and
  `self._clock()`, a route calls its service, a guard calls
  `verifier.user_id(token)`. None of them knows which implementation it holds.

In the running backend, `app.py` is the only module that imports the concrete
repositories. When the caller supplies no connection pool or verifier,
`create_app` calls [`create_connection_pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/44678a8/backend/shared/db.py#L15-L30)
and [`TokenVerifier.from_env`](https://github.com/MESW-LES-2627/les-project-group-8/blob/44678a8/backend/shared/auth.py#L46-L51)
to read `DATABASE_URL` and `JWKS_URL` from the environment.
The services pass `now=self._clock()` to the Pool
([`Pool.answer`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/pools/models.py#L269-L278)), which holds no clock.

Fowler's assembler injects an implementation of a Java interface [1]. Our
repositories share an implicit interface. A fake fits where a Postgres
repository does by providing the methods the service calls.

**Mapping to the implementation.**

| Role | Concrete implementation | Explanation |
| --- | --- | --- |
| Composition Root, the assembler [1], [2] | [`create_app`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/app.py#L31-L65) | Builds the whole graph by hand [3]. The tests build their own app through it, passing other parts ([`client` fixture](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/tests/conftest.py#L32-L42)), which Flask's application factory is meant for [5]. |
| Constructor Injection [1] | Services: [`UserService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/users/service.py#L12-L13), [`PoolService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/pools/service.py#L13-L15), [`PickService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/picks/service.py#L18-L21), [`ResolutionService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/resolutions/service.py#L11-L14), [`ScoreService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/scores/service.py#L16-L19) | Each receives the collaborators it uses: its repository, if it has one, and the services it calls. `PoolService`, `PickService` and `ResolutionService` also receive the clock. |
| Constructor Injection [1] | Repositories: [`PostgresUserRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/1f83dac40cc7272ed0437146201971d0adf386f9/backend/users/repository.py#L19-L20), [`PostgresPoolRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/1f83dac40cc7272ed0437146201971d0adf386f9/backend/pools/repository.py#L46-L47), [`PostgresPickRepository`](https://github.com/MESW-LES-2627/les-project-group-8/blob/1f83dac40cc7272ed0437146201971d0adf386f9/backend/picks/repository.py#L18-L19) | Each receives the getter for the request's connection, which [`use_request_transaction`](https://github.com/MESW-LES-2627/les-project-group-8/blob/1f83dac40cc7272ed0437146201971d0adf386f9/backend/shared/db.py#L42) returns for the pool that [`create_connection_pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/1f83dac40cc7272ed0437146201971d0adf386f9/backend/shared/db.py#L24) builds from `DATABASE_URL` ([`create_app`, lines 44–48](https://github.com/MESW-LES-2627/les-project-group-8/blob/1f83dac40cc7272ed0437146201971d0adf386f9/backend/app.py#L44-L48)). |
| Constructor Injection [1] | [`TokenVerifier`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/shared/auth.py#L30-L31) | Receives the function that finds a token's signing key: from the published keys ([`for_jwks`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/shared/auth.py#L38-L43)) or one test key ([`for_public_key`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/shared/auth.py#L33-L36)). |
| Constructor Injection [1], in a factory function | [`create_pools_blueprint`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/pools/routes.py#L22-L24) and the other `create_*_blueprint`, [`create_login_guard`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/shared/auth.py#L69), [`create_viewer_guard`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/shared/auth.py#L87) | Each receives its collaborators once, from `create_app`, and builds a Blueprint or a guard that keeps them in a closure. Fowler's forms are written for classes; we treat these factories as constructors, since they play that role. |
| Dependencies with two implementations | [`Clock`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/shared/clock.py#L6): [`system_clock`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/shared/clock.py#L9-L10) or [`FakeClock`](https://github.com/MESW-LES-2627/les-project-group-8/blob/0a00d85b92a940f7a445c2c98d45cdc649957d08/backend/tests/fakes.py#L32-L39). Repositories: `Postgres*Repository` or `Fake*Repository` | The code that uses them sees only the calls it makes. |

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
    class PostgresPoolRepository {
        +PostgresPoolRepository(get_connection)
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
    PoolService --> PostgresPoolRepository : repository, in production
    PoolService --> FakePoolRepository : repository, in tests
    PoolService --> Clock : clock
    Clock <|.. system_clock : in production
    Clock <|.. FakeClock : in tests
```

*Figure: Dependency Injection for the pools slice. `create_app` chooses each
implementation; `PoolService` and `PickService` only use what they receive.*
[PlantUML source](../diagrams/3/dependency-injection.puml)

### Consequences and alternatives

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

### Iteration 4 — the clock reaches scoring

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

## 5.4. Layered Architecture — separating business rules from HTTP and storage

We introduced the layers in the first backend refactoring, on 21 October
2026 (Iteration 0). We trace the split through Pool creation, then look at how the
five backend modules share those responsibilities at
[`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`, 11 December 2026).

### Problem in context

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

### The pattern: selection and implementation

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
[§3](3-architecture.md#3-high-level-architecture) describes the business areas that became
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

![Pool creation in Iteration 0. PoolService obtains a validated NewPool before calling the repository. The route asks the returned Pool for its status.](../diagrams/3/layered-pool-creation.svg)

*Figure: The successful creation path at `b704aaf`. The creation rules and the Pool
appear in green. A validation failure stops the sequence before the first
write.* [PlantUML source](../diagrams/3/layered-pool-creation.puml)

### Consequences and alternatives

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
[Data Class refactoring in §6.2](6-code-smells.md#62-data-class--pool-bet-and-leaderboardentry)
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

### Iteration 4 — how the backend layers fit together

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

![Backend layers in Iteration 4. Presentation, Application and Infrastructure import the domain; Application calls the repositories at run time through injection; the domain still imports exceptions from a module that imports Flask.](../diagrams/3/layered-architecture.svg)

*Figure: Imports between the backend layers at `b1216dd`. Solid arrows
are imports. The dashed arrow is a call at run time through a repository
that `create_app` injects. The red arrow is the model's remaining
dependency on Flask. The shared clock, authentication and application
setup are omitted.* [PlantUML source](../diagrams/3/layered-architecture.puml)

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

## 5.5. Aggregates — deciding which objects must change together

We first drew aggregates in the Iteration 0 EventStorming, and the code
reached its current boundaries in Iteration 4. We follow how they formed,
then map the aggregates at [`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`,
11 December 2026), the Iteration 4 snapshot. Each step of the timeline links
to its own commit.

### Problem in context

Our first boundaries came from the
[Iteration 0 EventStorming board](https://github.com/MESW-LES-2627/les-project-group-8/blob/1b737ad504552c60869e3fe3a4e1461101d5aa08/docs/diagrams/Prediction-Pools-EventStorming-aligned.drawio.png),
which gave each group of commands an aggregate of its own. It has seven,
which [§2.1](2-domain.md#21-eventstorming-results) redraws as User, Pool, Template,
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

### The pattern: selection and implementation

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
[ADR 0004](../adr/0004-pools-contain-bets.md) recorded the decision on
4 November (Iteration 1): “Pool is the aggregate root for authoring”, and a
Pick belongs to one User and one Bet, so that “One Pick per
`(bet_id, user_id)` allows independent answers within the same Pool”.

**How the aggregates formed.**

| Iteration | What changed | Where the boundaries moved |
| --- | --- | --- |
| 0 | [`b704aaf`](https://github.com/MESW-LES-2627/les-project-group-8/commit/b704aaf7df7d4d77984f69097ca06bcfc2af2008) (21 Oct): a Pool is one question, with its Outcomes and winning Outcome. [`#14`](https://github.com/MESW-LES-2627/les-project-group-8/pull/14) (22 Oct) adds the `users` module. | One Pool holds what the board calls Pool, Bet and Resolution. User is apart from the start. |
| 1 | [`af2fe78`](https://github.com/MESW-LES-2627/les-project-group-8/commit/af2fe7802b9bfc72d0c93a89d102b88e6ff1d460) (4 Nov): a `picks` module with its own [`Pick`](https://github.com/MESW-LES-2627/les-project-group-8/blob/af2fe7802b9bfc72d0c93a89d102b88e6ff1d460/backend/picks/models.py#L7-L15) and repository. [`PickService`](https://github.com/MESW-LES-2627/les-project-group-8/blob/af2fe7802b9bfc72d0c93a89d102b88e6ff1d460/backend/picks/service.py#L21-L44) checks that the Pool is open and that the Outcome is one of its options. | Pick becomes an aggregate of its own and refers to its Pool by id. The rules on Picks live in a service. |
| 1 | [ADR 0004](../adr/0004-pools-contain-bets.md), [`05ef7b1`](https://github.com/MESW-LES-2627/les-project-group-8/commit/05ef7b103c627285323ca381d4c1f2454442ae6b) and [`dc58c9a`](https://github.com/MESW-LES-2627/les-project-group-8/commit/dc58c9aae7f4acf07ab6083169967e83c9639dff) (4–5 Nov): [a Pool contains Bets](https://github.com/MESW-LES-2627/les-project-group-8/blob/dc58c9aae7f4acf07ab6083169967e83c9639dff/backend/pools/models.py#L58-L85), each with its Outcomes and winning Outcome. The [migration](https://github.com/MESW-LES-2627/les-project-group-8/blob/05ef7b103c627285323ca381d4c1f2454442ae6b/backend/migrations/20261104210948_pool_contains_bets.sql#L31-L52) moves Outcomes and Picks from the Pool to the Bet, and keeps a Pick's Outcome and a Bet's winning Outcome within that Bet. | Bet and Outcome enter the Pool aggregate, and a Pick now refers to a Bet. Rounds are left for later. |
| 2 | [`f386d46`](https://github.com/MESW-LES-2627/les-project-group-8/commit/f386d4626562b1a7f294673c69d1b1982c5c337b) and [`e7c79ca`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e7c79caf0f5d724983ac86fa3b6dcc4d405f38d1) (11–17 Nov): [`PoolService.resolve_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/e7c79caf0f5d724983ac86fa3b6dcc4d405f38d1/backend/pools/service.py#L58-L82) lets only the Decider resolve a Bet, after the deadline and only once. [`036c79e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/036c79ef4df2686ec13f1ac2909ca8c0016a2082) (13 Nov): Scores read Pools and Picks through their services. | The Resolution stays in its Bet and is written through `PoolService`. Scores are calculated, not stored, so no aggregate holds them. |
| 3 | [`e46f5d1`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e46f5d1db63a647b91a1fca1dde6208d412ebb8d) (25 Nov) and [`152cda1`](https://github.com/MESW-LES-2627/les-project-group-8/commit/152cda1c8ad7fe2fff67e66ed76a1c8722a44ed5) (1 Dec): open-ended Bets, and [`ChoiceResolution` and `TextResolution`](https://github.com/MESW-LES-2627/les-project-group-8/blob/152cda1c8ad7fe2fff67e66ed76a1c8722a44ed5/backend/pools/models.py#L71-L83) in place of the winning Outcome. | The boundaries stay and the Bet holds more. The rules are still spread over four services ([§6.2](6-code-smells.md#62-data-class--pool-bet-and-leaderboardentry)). |
| 4 | [`c19396f`](https://github.com/MESW-LES-2627/les-project-group-8/commit/c19396f7c2e0615b50e1194b9576b63c568adafd) (3 Dec): “Pool enforces its own rules”, the refactoring of [§6.2](6-code-smells.md#62-data-class--pool-bet-and-leaderboardentry). | The root enforces the aggregate's rules. Services load the Pool, call one method and save what it returns. |
| 4 | [ADR 0011](../adr/0011-every-join-needs-the-creators-approval.md), [`9ed1e4e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/9ed1e4e137775fedf3f382026c1ee348e8cc6567) and [`e84297e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e84297e710221708e20f71795a305be90e2506c3) (5 Dec): Members and Join requests become [`memberships` of the Pool](https://github.com/MESW-LES-2627/les-project-group-8/blob/9ed1e4e137775fedf3f382026c1ee348e8cc6567/backend/migrations/20261205140000_memberships.sql#L9-L17). [ADR 0008](../adr/0008-picks-outlive-membership.md) and [`8ad4506`](https://github.com/MESW-LES-2627/les-project-group-8/commit/8ad450679ee8b0f8bc7a67b7eac3fa2010603c87): a removed Member's Picks stay unless the Creator deletes them. | Membership enters the Pool aggregate. Pick stays outside, so it outlives the membership. |

![The seven aggregates of the Iteration 0 board and where each ended up at b1216dd: Pool, Bet, Resolution and Membership in the Pool aggregate, and Pick and User in aggregates of their own.](../diagrams/3/aggregates-over-time.svg)

*Figure: Where each aggregate of the Iteration 0 board ended up at `b1216dd`.
The board's names are the glossary's current terms, as in
[§2.1](2-domain.md#21-eventstorming-results). Each arrow names the commit or ADR that
placed it. Template, outside the MVP, is left out.*
[PlantUML source](../diagrams/3/aggregates-over-time.puml)

**Mapping to the implementation at `b1216dd`.**

| Element of the pattern | Concrete implementation | What it does here |
| --- | --- | --- |
| Aggregate root | [`Pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L155-L366) | Services load it whole before changing any of its Bets, Outcomes, Resolutions or Memberships, and save what its methods return. The repository [reads it whole](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L39-L45) in [one query](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L79-L81) and [builds it](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L274-L290). Only the home list builds a Pool without its Bets and Decider, to read it ([§6.7](6-code-smells.md#67-large-class--pool-handles-lifecycle-bets-membership-and-join-requests)). |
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

![Class diagram of the three aggregates at b1216dd. The Pool aggregate has Pool as root, with Bets, Outcomes, Resolutions and Memberships. Pick and User are aggregates of their own. Picks refer to Bets and Users by id, and each repository loads and saves one root.](../diagrams/3/aggregates.svg)

*Figure: The aggregates at `b1216dd`. Roots are dark green. Filled
diamonds join the parts of the Pool aggregate. Dashed arrows are references
by identity to another aggregate. Each repository loads and saves one root.*
[PlantUML source](../diagrams/3/aggregates.puml)

### Consequences and alternatives

**What became easier?**

- *Each rule is in one place.* At the start of Iteration 4, learning what a
  Pool allows meant reading four services
  ([§6.2](6-code-smells.md#62-data-class--pool-bet-and-leaderboardentry)). At `b1216dd` it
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
  [§6.7](6-code-smells.md#67-large-class--pool-handles-lifecycle-bets-membership-and-join-requests) names the class a Large Class. State
  ([§5.2](#52-state--what-a-pool-and-a-bet-allow-in-each-phase)) and Strategy
  ([§5.1](#51-strategy--validating-a-picks-answer-by-the-bets-answer-type))
  keep it smaller: the Pool asks its state whether an action is allowed, and
  the Bet asks its strategy how to read an answer.

![Saving a Pick at b1216dd. PickService loads the Pool through PoolService in one query, Pool.answer checks the Membership, the Bet and both states and returns the Answer, and SupabasePickRepository upserts the Pick.](../diagrams/3/pick-across-aggregates.svg)

*Figure: Saving a Pick at `b1216dd`. The Pool aggregate is read whole to
decide, and only the Pick aggregate is written.*
[PlantUML source](../diagrams/3/pick-across-aggregates.puml)

**Alternatives.**

- *Keep the board's boundaries.* Bet, Membership and Resolution would each
  be an aggregate with its own repository. Every rule in the first table
  would cross aggregates, so services would read two or three of them and
  check the rule between them. Until Iteration 3 our rules lived in services
  in this way, even though the data was already in one Pool, and
  [§6.2](6-code-smells.md#62-data-class--pool-bet-and-leaderboardentry) describes the cost:
  nothing stopped a new use case from skipping a check. We would also need
  three more repositories, each with a fake for the tests.
- *Put everything in one aggregate.* With
  Picks inside the Pool, under each Membership, every rule could be checked
  at once. But every Pick would change the Pool, so Members picking at the
  same moment would write the same aggregate, and one of them would have to
  fail or wait. Removing a Member would also delete their Picks with the
  Membership, which [ADR 0008](../adr/0008-picks-outlive-membership.md) rejects
  so that leaving cannot erase a User's losses.
- *Split the root inside the boundary.* We considered this later, on
  15 December 2026, when the group found the Pool to be a Large Class while
  reviewing the code smells ([§6.7](6-code-smells.md#67-large-class--pool-handles-lifecycle-bets-membership-and-join-requests)). The Membership rules would move
  into a part the Pool holds, with no repository of its own, so the boundary
  and the transactions stay as they are. It is not implemented.

### Iteration 4 — how the aggregates hold up

Iteration 4 gave the Pool many new rules: Join requests, Members, listed
Pools, deadline changes, editing a Pool and deleting Bets. None needed a new
aggregate or repository. Each story added methods to the root. The last
column shows what each write checks again when it saves.

| Story | New rule in the root | How the write keeps it |
| --- | --- | --- |
| US35, Join requests ([`e84297e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e84297e710221708e20f71795a305be90e2506c3)) | [`request_join`, `cancel_request`, `approve`, `reject`, `leave`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L295-L339) | A [request is saved only if the User has no row yet](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L154-L167). Approving and deleting act [only on a row that still has the expected status](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L169-L207). |
| US37, listed Pools ([`97ba625`](https://github.com/MESW-LES-2627/les-project-group-8/commit/97ba6259a28bd5f10c6a0444dc860df1f616029b)) | [`readable_by`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L250-L255) | Nothing is written: the rule decides who reads the Pool. |
| US38, removing Members ([`8ad4506`](https://github.com/MESW-LES-2627/les-project-group-8/commit/8ad450679ee8b0f8bc7a67b7eac3fa2010603c87)) | [`require_member_manager`, `remove`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L269-L280) | The Membership is deleted only while it is still a Member's. `PickService` keeps or deletes the Picks ([ADR 0008](../adr/0008-picks-outlive-membership.md)). |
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
[ADR 0012](../adr/0012-flask-reaches-postgres-directly.md), accepted on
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
[ADR 0009](../adr/0009-picks-lock-and-reveal-apart-from-the-deadline.md) gives
a Pool and each of its Bets a Pick lock, a deadline and a Reveal; those
rules belong in `Pool.answer` and `Pool.reveal`, inside the root.
[Scenario 1](4-change-scenarios.md#41-scenario-1--multiple-rounds-and-the-interaction-between-pools-and-picks-iteration-1)
keeps Rounds in pool management with the Pool as root, so a Round would sit
between the Pool and its Bets, inside the same aggregate.

## 5.6. Repositories — keeping the database behind collections of aggregates

We introduced repositories in the first backend refactoring, on 21 October
2026 (Iteration 0), together with the layers of
[§5.4](#54-layered-architecture--separating-business-rules-from-http-and-storage).
We follow how they grew from one repository with two methods, then map them
at [`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`, 11 December 2026), the Iteration 4
snapshot. The last subsection looks at the move to Psycopg planned in
Iteration 4, which relies on them.

### Problem in context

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

### The pattern: selection and implementation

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
| 4 | [ADR 0012](../adr/0012-flask-reaches-postgres-directly.md) and [`48ba840`](https://github.com/MESW-LES-2627/les-project-group-8/commit/48ba84087a7a31e21a01409c0c1f5dfc76589ac9) (9 Dec): Psycopg replaces `supabase-py` one repository at a time, with the fakes and the acceptance tests unchanged. | The isolation becomes the migration plan ([last subsection](#iteration-4--the-repositories-as-the-path-to-psycopg)). |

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

![Class diagram of the repositories at b1216dd. PoolService, PickService and UserService each call one set of repository methods that the code does not declare. A Supabase repository and an in-memory fake implement each set, and only the Supabase repositories use the supabase client.](../diagrams/3/repositories.svg)

*Figure: The repositories at `b1216dd`. Each service calls one set of
methods, shown as an interface the code does not declare. A Supabase
repository and an in-memory fake implement each set. Only the Supabase
repositories use the client from `shared/db.py`.*
[PlantUML source](../diagrams/3/repositories.puml)

### Consequences and alternatives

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
  [ADR 0012](../adr/0012-flask-reaches-postgres-directly.md) rejected one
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

### Iteration 4 — the repositories as the path to Psycopg

On 9 December the team recorded
[ADR 0012](../adr/0012-flask-reaches-postgres-directly.md).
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

![What issue #31 changes. The routes, services and model keep calling the same repository methods. The Supabase repositories are replaced one at a time by Psycopg repositories, and the in-memory fakes stay unchanged.](../diagrams/3/repositories-psycopg.svg)

*Figure: What #31 changes. The services keep calling the same repository
methods. Psycopg repositories replace the Supabase ones one at a time, and
the fakes stay as they are. The connection setup, the request transaction
and `create_app` change too, and are left out.*
[PlantUML source](../diagrams/3/repositories-psycopg.puml)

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

## 5.7. Value Objects — describing answers, results and references without identity

Value objects arrived with the first backend refactoring, on 21 October
2026 (Iteration 0), and later features added more. We list them with the
commit that introduced each one, then show how we use them at
[`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`, 11 December 2026), the Iteration 4
snapshot.

### Problem in context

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

### The pattern: selection and implementation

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
| Calculated results | [`RecordPool` and `UserRecord`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L69-L120): [`5fcdc93`](https://github.com/MESW-LES-2627/les-project-group-8/commit/5fcdc9374b1726d718b13e4f11ad532c1b34cc54) (3). [`Score` and `LeaderboardEntry`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L13-L62): [`81cea7d`](https://github.com/MESW-LES-2627/les-project-group-8/commit/81cea7d828b989ebabc506389b2c8e29dce9e271) (4). [`FormerMember`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/picks/models.py#L24-L29): [`8ad4506`](https://github.com/MESW-LES-2627/les-project-group-8/commit/8ad450679ee8b0f8bc7a67b7eac3fa2010603c87) (4). [`PoolListItem`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/listing.py#L30-L35): `ed09b67` (4). [`PlayedPool` and `PlayedPools`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L77-L93): [`39cf2e9`](https://github.com/MESW-LES-2627/les-project-group-8/commit/39cf2e9ff87528e77314807d9dc150f20098b13f) and [`40a1ab0`](https://github.com/MESW-LES-2627/les-project-group-8/commit/40a1ab0884ad5a40a085fa9c79debb658cfc461b) (4) | Built from Pools and Picks on every read and never stored. `LeaderboardEntry` existed since Iteration 2 as a class whose rank was set from outside; [§6.2](6-code-smells.md#62-data-class--pool-bet-and-leaderboardentry) describes how `81cea7d` made it a value. |

**Mapping to the implementation at `b1216dd`.**

| Element of the pattern | Concrete implementation | What it does here |
| --- | --- | --- |
| Classify an element as a value object when only its attributes and logic matter | The 19 frozen dataclasses above, against [`Bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L121-L130) and [`Pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L155-L166), which are mutable and have ids | Two Bets with the same statement are different questions. Two answers that name the same Outcome are the same answer. |
| Express the meaning of its attributes | [`ChoiceAnswer` and `TextAnswer`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/answers.py#L37-L51), [`MembershipStatus`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L59-L64) | A Pick holds an answer of one kind, not two fields of which one is empty. A status is one of three named values, not any string. |
| Give it related behaviour | [`UserSummary.of`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L54-L56), [`Score.counting`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L22-L27), [`PoolQuery.matches`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/listing.py#L46-L60), [`UserRecord.of`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L108-L120) | A query decides whether a Pool matches it, a Score counts one more win or loss, and a Record sums a User's Scores. |
| Treat it as immutable | `frozen=True`, with `replace` where something changes | Approving a Join request [returns a copy of the request](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L317-L322) with the status `MEMBER`. `ScoreService` marks former Members [on copies of the entries](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/service.py#L29-L32). |
| Make its operations side-effect-free functions | [`Score.counting`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L22-L27), [`leaderboard`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L55-L62), `PoolQuery.matches` | `counting` returns a new Score and leaves the old one as it was. `leaderboard` builds each entry with its rank. `matches` only reads. |
| Give it no identity | [`_is_correct`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L40-L45), `Membership` | A choice Pick is correct when its answer equals `ChoiceAnswer(winning_outcome_id)`, so equality is by value. A Membership has no id: the Pool finds it by its User. `Outcome` keeps the id the database gives it, because answers and Resolutions name it by that id, and no Outcome changes after its Bet is created. |

![Class diagram of the main value objects at b1216dd. Pool, Bet and Pick are entities. UserSummary, Membership, Outcome, the Resolutions and the Answers are values they hold. NewBet and PoolChanges are values the Pool returns for the repository to save. Score and LeaderboardEntry are calculated from Picks and Resolutions.](../diagrams/3/value-objects.svg)

*Figure: The main value objects at `b1216dd`, in green, and the entities that
hold or return them, in grey. Filled diamonds mean the entity holds the
value. The value objects of the Record, the home list and Pool creation
are left out.*
[PlantUML source](../diagrams/3/value-objects.puml)

### Consequences and alternatives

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
  refactoring of [§6.2](6-code-smells.md#62-data-class--pool-bet-and-leaderboardentry).
  Two equal answers would then be equal only if compared field by field, and
  an object shared by two holders could change under both. The database
  already keys a Membership by its Pool and User, so an id of its own would
  add nothing the model uses.

### Iteration 4 — values for the new stories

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
  [§6.2](6-code-smells.md#62-data-class--pool-bet-and-leaderboardentry).

**What comes next.** The next Pool settings go into `PoolChanges`: its
docstring says US46 will add the Pick lock time and US48 the Pick
visibility, settings that
[ADR 0009](../adr/0009-picks-lock-and-reveal-apart-from-the-deadline.md)
introduces. Each is a new field in a value the repository already saves.

**`Schedule`: when picking locks and closes (US47).** At
[`86fea0e`](https://github.com/MESW-LES-2627/les-project-group-8/tree/86fea0e610911583b0e70901ef49bc6f12352088),
the head of [#415](https://github.com/MESW-LES-2627/les-project-group-8/issues/415),
a Pool and each of its Bets have a Pick lock and a deadline
([ADR 0016](../adr/0016-a-bet-has-its-own-phase-from-one-shared-schedule.md)).
[`Schedule`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/schedule.py#L14-L37)
holds that pair. It is a value object for the same reasons as the others:

- *Only its attributes matter.* It is a frozen dataclass of `lock_at` and
  `deadline`; two Schedules with the same times are equal. Neither the Pool
  nor the Bet stores one: [`Pool.schedule`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/models.py#L293-L295)
  builds it from the Pool's columns when asked.
- *It carries the related behaviour.*
  [`phase(now)`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/schedule.py#L21-L27)
  is the comparison of the times with the clock that the Pool's and the
  Bet's states both derive from
  ([§5.2](#iteration-4-moving-the-phase-to-the-bet)). Before
  [`389cddb`](https://github.com/MESW-LES-2627/les-project-group-8/commit/389cddb381b320a486a6d86a7f5a1f681e775051)
  it was written inline in `Pool.state`.
- *Its operations are side-effect-free functions*
  ([§5.10](#510-side-effect-free-functions--the-pool-decides-the-repository-writes)).
  `phase` and `within` return a result and change nothing.

[`within(other)`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/schedule.py#L34-L37)
is also an example of **Closure of Operations** (Evans, *Domain-Driven Design
Reference*, 2015, Part III, “Closure of Operations”, p. 24). Evans suggests, where
it fits, an operation whose return type is the type of its arguments, so it
adds no dependency on another concept. `within` takes a Schedule and returns
one, with each time the earlier of the two.
[`Pool.bet_schedule`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/models.py#L300-L305)
is a Bet's own Schedule `within` the Pool's, and the result answers
`phase(now)` like any other Schedule. At
[`ad93a1f`](https://github.com/MESW-LES-2627/les-project-group-8/tree/ad93a1fd75b08cc7d596baf604485b20fbd176e1),
the head of [#630](https://github.com/MESW-LES-2627/les-project-group-8/issues/630),
the clamp lives in
[`Pool.schedule_for(lock_at, deadline)`](https://github.com/MESW-LES-2627/les-project-group-8/blob/ad93a1fd75b08cc7d596baf604485b20fbd176e1/backend/pools/models.py#L307-L309),
and `bet_schedule` calls it with the Bet's times. The home list has a Bet's
deadline but no `Bet`, so
[`PoolListItem.awaiting_resolution_count`](https://github.com/MESW-LES-2627/les-project-group-8/blob/ad93a1fd75b08cc7d596baf604485b20fbd176e1/backend/pools/listing.py#L51-L56)
asks `schedule_for` for the same Schedule. A third level of times, such as the
Rounds of [§4.1](4-change-scenarios.md#41-scenario-1--multiple-rounds-and-the-interaction-between-pools-and-picks-iteration-1),
would be one more `within`.

The cost is the one listed above for every value here: the Bet keeps its
times as the Creator set them, and the clamped Schedule is built again on
each read, never stored.

## 5.8. Entities — what makes a User, Pool, Bet or Pick the same thing

Our model has four entities: User, Pool, Bet and Pick. How each one is
identified was settled in Iteration 1, when Users began to take their id
from their Supabase Auth Account. We show where each identity comes from,
then how the code keeps it at [`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`,
11 December 2026), the Iteration 4 snapshot.

### Problem in context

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

### The pattern: selection and implementation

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
| Pick | Its id, with at most one Pick per User and Bet. | Postgres generates the id, and [the pair is unique](https://github.com/MESW-LES-2627/les-project-group-8/blob/05ef7b103c627285323ca381d4c1f2454442ae6b/backend/migrations/20261104210948_pool_contains_bets.sql#L39-L47). | The first schema allowed [one Pick per User and Pool](https://github.com/MESW-LES-2627/les-project-group-8/blob/b704aaf7df7d4d77984f69097ca06bcfc2af2008/backend/migrations/001_init.sql#L24-L31). `05ef7b1` made it one per User and Bet ([ADR 0004](../adr/0004-pools-contain-bets.md)). |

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

![One User across its representations at b1216dd. A Supabase Auth Account and the User share an id, set by a trigger. The access token's sub is that id, and the login guard loads the User with it. Pools hold the User as a UserSummary, Memberships hold a UserSummary, and Picks and Scores hold the user_id.](../diagrams/3/entities.svg)

*Figure: One User across its representations at `b1216dd`. Supabase Auth
is in orange, entities in grey and dark green, value objects in light green.
Each arrow is a link by the User's id.*
[PlantUML source](../diagrams/3/entities.puml)

### Consequences and alternatives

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
  [ADR 0012](../adr/0012-flask-reaches-postgres-directly.md) leaves Auth in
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

### Iteration 4 — identity in the new stories

Iteration 4 added no entity. Its stories rely on the identities above.

| Story | How identity is used |
| --- | --- |
| US35, Join requests ([`e84297e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e84297e710221708e20f71795a305be90e2506c3)) | A User has at most one Membership per Pool: the table's [primary key is the Pool and the User](https://github.com/MESW-LES-2627/les-project-group-8/blob/9ed1e4e137775fedf3f382026c1ee348e8cc6567/backend/migrations/20261205140000_memberships.sql#L9-L17). Asking again [returns the request already pending](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/service.py#L111-L115). |
| US38, removing Members ([`8ad4506`](https://github.com/MESW-LES-2627/les-project-group-8/commit/8ad450679ee8b0f8bc7a67b7eac3fa2010603c87)) | A removed Member's Picks keep their `user_id` and still count ([ADR 0008](../adr/0008-picks-outlive-membership.md)). [`is_former_member`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/models.py#L265-L267) checks those Users against the Pool's Memberships by id. |
| US45 and US49, editing a Pool ([`feb47a5`](https://github.com/MESW-LES-2627/les-project-group-8/commit/feb47a5dc7b7cc5015daf32448cbe4d8f2519ae0), [`aef8e3e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/aef8e3ee7f49f319e86abaa7e66d2a947dddec13)) | The name, description, listing and deadline change and the id does not, so Members and Picks stay with the Pool. |
| US51, deleting a Bet ([`5ee8ec2`](https://github.com/MESW-LES-2627/les-project-group-8/commit/5ee8ec25f2cc52ac5d0408e5a88e7187f3e7d77b)) | The request names only the Bet. [`get_pool_for_bet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/pools/repository.py#L95-L104) finds its Pool by the Bet's id, and the Bet's Picks are deleted with it. |
| US34, the Record ([`39cf2e9`](https://github.com/MESW-LES-2627/les-project-group-8/commit/39cf2e9ff87528e77314807d9dc150f20098b13f)) | [`UserRecord.of`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/backend/scores/models.py#L108-L120) collects one User's Scores across Pools by their id. |

**What comes next.** [ADR 0012](../adr/0012-flask-reaches-postgres-directly.md)
changes how the backend reaches Postgres but leaves Supabase Auth in place,
so each User keeps its Account's id, and Pools, Bets and Picks keep the ids
the database gives them.

## 5.9. Facade — one door from the page server to Flask

Every call the frontend makes to Flask goes through one module,
[`lib/server/api.ts`](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/lib/server/api.ts), which
[§3](3-architecture.md#3-high-level-architecture) lists as the one caller of Flask's REST
API. We show when it was introduced and how the page server uses it at
[`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`, 11 December 2026), the Iteration 4
snapshot.

### Problem in context

The SvelteKit page server calls Flask for the browser, which
[never calls the backend directly](https://github.com/MESW-LES-2627/les-project-group-8/blob/b1216dd20903a68d2ab64da1c2e38ce4f80585c3/frontend/src/env.ts#L4-L9).
Each call needs the same handling:

- the base URL, read when the request is made, so that `vite build` works
  without it;
- JSON headers, and the logged-in Account's access token as a bearer token,
  which Flask verifies ([ADR 0001](../adr/0001-verify-supabase-tokens-locally.md));
- a time limit, so that a slow backend does not hold the page;
- Flask's errors: a failed connection, a body that is not JSON, and the
  `{error}` envelope with its status code;
- the path and method of each endpoint, with ids encoded in the URL.

By Iteration 4, seven route files made 25 different calls. Writing that
handling in each load function and form action would tie every route to how
Flask is reached, and a change to it, such as sending the token, would touch
every route.

### The pattern: selection and implementation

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

![The Facade at b1216dd. The Pool page, six more route files and membership.ts are clients. They call the operations of lib/server/api.ts and catch its ApiError. The module calls fetch with JSON, the bearer token and a 15-second limit, and fetch reaches Flask's REST API. Four route test files replace the module's operations.](../diagrams/3/facade.svg)

*Figure: The Facade at `b1216dd`. Clients are in blue, the facade in dark
green, and the subsystem in orange.*
[PlantUML source](../diagrams/3/facade.puml)

### Consequences and alternatives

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
  to match the
  [OpenAPI file](../openapi.yaml).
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

### Iteration 4 — 14 new operations through the same door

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
[ADR 0012](../adr/0012-flask-reaches-postgres-directly.md) changes how Flask
reaches Postgres, not its REST API, so the facade and the routes stay as
they are.

## 5.10. Side-Effect-Free Functions — the Pool decides, the repository writes

The rules of the Pool aggregate and of scoring are operations that return a
result and change nothing, since [`409466d`](https://github.com/MESW-LES-2627/les-project-group-8/commit/409466d8a3169cd5a6f7b57be460ef7094e9d975) removed the
last exception. The writes are kept apart, in the repositories. We show when this shape appeared and how it
looks at
[`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3) (`staging`, 11 December 2026), the Iteration 4
snapshot.

### Problem in context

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

### The pattern: selection and implementation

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
  [§6.2](6-code-smells.md#62-data-class--pool-bet-and-leaderboardentry). `Pool.add_bet`,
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

![Class diagram of side-effect-free functions at b1216dd, with resolve as 409466d left it. PoolService, PickService and ResolutionService call a Pool function first and a repository command second. The Pool's queries, decisions and checks change nothing. The scores module's functions count and rank for ScoreService, which has no command. The repositories' writes are the commands. Pool.resolve is a decision too: Bet.resolve returns a resolved copy.](../diagrams/3/side-effect-free-functions.svg)

*Figure: Functions and commands at `b1216dd`, with `resolve` as `409466d`
left it. Services are in blue, the functions in green, the commands in
orange, and the Bet in grey.*
[PlantUML source](../diagrams/3/side-effect-free-functions.puml)

### Consequences and alternatives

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

### Iteration 4 — new stories as a function and a command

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
[ADR 0012](../adr/0012-flask-reaches-postgres-directly.md) runs each request
in one transaction, rolled back when the response is 400 or above. The
functions do not change, since they never wrote. A request whose second
command fails would also undo its first.

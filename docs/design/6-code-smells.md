# 6. Code smells and refactorings

Smells and refactorings use the names in the
[Refactoring.Guru catalog](https://refactoring.guru/refactoring/catalog).
Evidence for §§6.1–6.3 points to commit
[`28e3f6d`](https://github.com/MESW-LES-2627/les-project-group-8/tree/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16)
on `staging`. Evidence for §§6.4–6.5 points to commit
[`ce99813`](https://github.com/MESW-LES-2627/les-project-group-8/tree/ce99813b30439c65a648cb67e2ef868829033d72), for §6.6 to
[`b1216dd`](https://github.com/MESW-LES-2627/les-project-group-8/tree/b1216dd20903a68d2ab64da1c2e38ce4f80585c3), the Iteration 4 snapshot, for §§6.7–6.10 to
[`06aac94`](https://github.com/MESW-LES-2627/les-project-group-8/tree/06aac943ff024195c0e925039186f85efd2c7dad), and for §6.11 to
[`29a0c78`](https://github.com/MESW-LES-2627/les-project-group-8/tree/29a0c78c3b3f52712711bc2d7872768021e2fe13).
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
| 6.8 | Divergent Change | `Pool`, `Bet` reading request bodies | Extract Class, Move Method | Implemented |
| 6.9 | Data Clumps | `(user_id, user_name)` in `scores` | Preserve Whole Object | Implemented |
| 6.10 | Duplicate Code | Pool page `actions` error/session handling | Extract Method, Move Method | Not implemented |
| 6.11 | Speculative Generality | `Pool.bet_deadline` | Inline Method, once US47 gives the parameter a use | Implemented |

## 6.1. Comments — the deadline rule on `list_all_picks`

### Location and evidence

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

### Design consequences

Three callers each check the deadline themselves before calling it, and the
method trusts them. The only thing telling a fourth caller to do the same is the
comment at `picks/service.py:42`. The rule it protects is US16, that nobody sees
another User's Picks before the deadline, which is the most sensitive rule in
the app. A new endpoint that lists Picks, such as an export, would leak them if
its author missed the comment, and no existing test would fail: the US16 tests
only go through the three endpoints above. The method is public on purpose,
because `scores` needs every Pick to count wins and losses, so making it private
is not an option.

### Possible refactoring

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

### Implementation status

Implemented. The method is now `picks_after_deadline`, and it returns
`pool.reveal(...)`, so the Pool raises `PicksNotRevealed` before the deadline
and the comment is gone. The callers catch that error instead of reading
`picks_are_public`, which the Pool's States no longer have. The repository's
`list_all_picks` still ignores the deadline: `PickService.former_members`
calls it at any time, and returns the Creator only a count per former Member
(US38).

## 6.2. Data Class — `Pool`, `Bet` and `LeaderboardEntry`

### Location and evidence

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

### Design consequences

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

### Possible refactoring

1. [Extract Method](https://refactoring.guru/extract-method) on each guard block
   in the services, then [Move Method](https://refactoring.guru/move-method)
   onto the aggregate: `Pool.add_bet(new_bet, by)`, `Pool.answer(bet_id, raw)`
   and `Pool.resolve(bet_id, raw, by, pick_ids)`, plus `Pool.reveal(picks)`,
   which takes over the deadline check of
   [§6.1](#61-comments--the-deadline-rule-on-list_all_picks). Each checks the
   State itself and delegates to the Bet. The Bet holds the answer strategy of
   [§5.1](5-design-patterns.md#51-strategy--validating-a-picks-answer-by-the-bets-answer-type),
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

### Implementation status

Implemented, as a series of pull requests. The Bet holds its answer
strategy ([§5.1](5-design-patterns.md#51-strategy--validating-a-picks-answer-by-the-bets-answer-type)),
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
[§5.1](5-design-patterns.md#51-strategy--validating-a-picks-answer-by-the-bets-answer-type) list.

## 6.3. Duplicate Code — `_utc_iso` and `_is_uuid`

### Location and evidence

Two helpers exist twice, byte for byte ([Duplicate Code](https://refactoring.guru/smells/duplicate-code)):

- `_utc_iso`, which writes every timestamp in the API, in
  [`pools/presentation.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/pools/presentation.py#L50-L51)
  and [`picks/routes.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/picks/routes.py#L48-L49).
- `_is_uuid`, which turns a malformed id into a 404, in
  [`pools/service.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/pools/service.py#L162-L167)
  and [`users/service.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/users/service.py#L38-L43).

### Design consequences

The timestamp format is part of the API: every timestamp is UTC and ends in `Z`.
The tests pin it for Pools only
([`test_us2_create_pool.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/tests/acceptance/test_us2_create_pool.py#L181));
the Pick test accepts either form
([`test_us10_pick.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/28e3f6d4a8e7e90f1f344dcf206fdb660fd84d16/backend/tests/acceptance/test_us10_pick.py#L58)).
If one copy changed, Pools and Picks would disagree and no test would fail.

Without `_is_uuid`, Postgres rejects a malformed id with Psycopg's
`InvalidTextRepresentation`, which aborts the request's transaction, and the
generic handler answers 500 instead of 404. Every new lookup by id has to remember to copy it.

Both functions are short and have not changed so far, so this is the least
costly smell here. It is listed because the format is a contract the frontend
relies on, and its owner today is whichever copy changes first.

### Possible refactoring

[Move Method](https://refactoring.guru/move-method) of one copy into `shared/`,
removing the other: `is_uuid` next to the other input checks in
`shared/validation.py`, and `utc_iso` in a new `shared/json.py`. Both modules
import them. `shared/` still
depends on no module, as [rule 3](../architecture.md#dependency-rules) requires.
The risk is close to none. The strings must stay the same, which the US2
deadline assertion and the malformed-id cases in the US18 tests check.

### Implementation status

Partially implemented. Since
[`7aec7f2`](https://github.com/MESW-LES-2627/les-project-group-8/commit/7aec7f26703e77a45e89ac6f8d11939106a5a959),
`is_uuid` is in `shared/validation.py`, called by `users`, `pools` and `picks`.
Since [`6698be9`](https://github.com/MESW-LES-2627/les-project-group-8/commit/6698be967bb24a23220631bee62978f8c82bc96e),
`pools` and `picks` call `require_uuid` and `normalize_uuid` next to it,
which also return the id in its canonical form; `users` still calls `is_uuid`.
`_utc_iso` still has two copies.

## 6.4. Long Method — loading the Pool page

### Location and evidence

The Pool page's [`load()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/ce99813b30439c65a648cb67e2ef868829033d72/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L118-L202)
is 85 lines long. It handles Pool errors and previews, coordinates three
additional requests, and builds the page data. The Pool fetch already has a
helper, [`readPool()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/ce99813b30439c65a648cb67e2ef868829033d72/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L105-L116).
The remaining mix of request handling and response construction makes this a
[Long Method](https://refactoring.guru/smells/long-method).

### Design consequences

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

### Possible refactoring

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

### Implementation status

Implemented in
[`fc3cc97`](https://github.com/MESW-LES-2627/les-project-group-8/commit/fc3cc97773e7eadde65245ed453498eed95a64b5).
The [Pool page loader](https://github.com/MESW-LES-2627/les-project-group-8/blob/fc3cc97773e7eadde65245ed453498eed95a64b5/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L104-L203)
delegates Pick loading to `loadPicks()`, uses `clearLocalSession()` for both
`401` paths, and builds the failure and preview responses through
`emptyPoolPage()`. The [loader tests](https://github.com/MESW-LES-2627/les-project-group-8/blob/fc3cc97773e7eadde65245ed453498eed95a64b5/frontend/src/routes/pools/%5Bid%5D/page.server.test.ts)
cover the anonymous retry, the preview without follow-up requests, and the
handling of Picks errors on the full page.

## 6.5. Feature Envy — scoring knows how a Resolution determines correctness

### Location and evidence

[`scores._is_correct()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/ce99813b30439c65a648cb67e2ef868829033d72/backend/scores/models.py#L39-L44)
inspects the Resolution type and compares a choice answer with the winning
Outcome. For free-text Picks, it reads `pick.is_correct`, which
[`PickService._all_picks()`](https://github.com/MESW-LES-2627/les-project-group-8/blob/ce99813b30439c65a648cb67e2ef868829033d72/backend/picks/service.py#L71-L84)
fills from `TextResolution.judgements`. This is
[Feature Envy](https://refactoring.guru/smells/feature-envy): the function
reads only the data of the Pick and the Resolution. It is the scoring case of the
branching outside the Bet described in
[§5.1](5-design-patterns.md#51-strategy--validating-a-picks-answer-by-the-bets-answer-type).

### Design consequences

Changing how a Resolution represents correctness requires checking both
modules. For example, if the Pick service stops populating `is_correct` when it
loads a free-text Pick, that Pick can stop contributing to the Record even
though its Resolution still contains a judgement. The counting code treats a
missing judgement as neither a win nor a loss, so the resulting totals can
look valid.

### Possible refactoring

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

### Implementation status

Not implemented.

## 6.6. Feature Envy — the routes decide which 403 means an Account has no User

### Location and evidence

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

### Design consequences

The page server's knowledge of Flask's answers is meant to sit in the
facade ([§5.9](5-design-patterns.md#59-facade--one-door-from-the-page-server-to-flask)), but this
part of it was copied into three places. If Flask rewords the message, each
copy has to change. A missed one turns the redirect to `/no-user` into a
form error, and no frontend test covers that redirect, so nothing would
fail. The two pages with the looser rule also make a reader check which rule
applies where.

### Possible refactoring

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

### Implementation status

Implemented in [`942632f`](https://github.com/MESW-LES-2627/les-project-group-8/commit/942632f67ee17e8f918cca09243a3e8632c4b86a).
[`ApiError.noUser`](https://github.com/MESW-LES-2627/les-project-group-8/blob/942632f67ee17e8f918cca09243a3e8632c4b86a/frontend/src/lib/server/api.ts#L6-L25)
holds the condition and Flask's text, and
[`membershipAction`](https://github.com/MESW-LES-2627/les-project-group-8/blob/942632f67ee17e8f918cca09243a3e8632c4b86a/frontend/src/lib/server/membership.ts#L38-L40)
and the four routes ask it. The route tests still pass, but none covers the
redirect itself yet. A later action, `disableResolveConfirm`
([`872917c`](https://github.com/MESW-LES-2627/les-project-group-8/commit/872917cb9aaf4facbd3b5dd109796ed9b09716ee), US53),
checks a bare 403 again; [§6.10](#610-duplicate-code--repeated-action-session-and-error-handling-on-the-pool-page)
lists it among the copies that drifted.

## 6.7. Large Class — `Pool` handles lifecycle, bets, membership, and join requests

### Location and evidence

[`Pool`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/pools/models.py#L156-L376)
has 10 fields and 30 methods (220 lines).
[§5.5](5-design-patterns.md#55-aggregates--deciding-which-objects-must-change-together) counted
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
| 5 December, [`e84297e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/e84297e710221708e20f71795a305be90e2506c3) | Memberships join the Pool aggregate (US35, [ADR 0011](../adr/0011-every-join-needs-the-creators-approval.md)): requesting to join, cancelling, approving, rejecting and leaving. | 17 |
| 5 December, [`97ba625`](https://github.com/MESW-LES-2627/les-project-group-8/commit/97ba6259a28bd5f10c6a0444dc860df1f616029b), [`8ad4506`](https://github.com/MESW-LES-2627/les-project-group-8/commit/8ad450679ee8b0f8bc7a67b7eac3fa2010603c87), [`641e8e7`](https://github.com/MESW-LES-2627/les-project-group-8/commit/641e8e7dc01807aa525f54616e0385e1d6b815f5) | US37 `readable_by`, US38 managing Members, and `is_past_deadline`. | 23 |
| 7–10 December, [`39cf2e9`](https://github.com/MESW-LES-2627/les-project-group-8/commit/39cf2e9ff87528e77314807d9dc150f20098b13f), [`feb47a5`](https://github.com/MESW-LES-2627/les-project-group-8/commit/feb47a5dc7b7cc5015daf32448cbe4d8f2519ae0), [`aef8e3e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/aef8e3ee7f49f319e86abaa7e66d2a947dddec13), [`5ee8ec2`](https://github.com/MESW-LES-2627/les-project-group-8/commit/5ee8ec25f2cc52ac5d0408e5a88e7187f3e7d77b), [`3c76b57`](https://github.com/MESW-LES-2627/les-project-group-8/commit/3c76b5731b00b88f077b954e470ca0e4ae09bfef) | US34 `is_resolved`, US45 moving the deadline, US49 `approve_all`, US51 `require_bet_deletion`, US54 `awaiting_resolution_count`. | 30 |

When §6.2 was fixed there were no Memberships yet. That refactoring gave the
Pool four methods; the Membership rules gave it 16 of today's 30 (US35, US37,
US38 and `approve_all` from US49). They went into the root because they are
rules of the Pool aggregate ([§5.5](5-design-patterns.md#55-aggregates--deciding-which-objects-must-change-together)),
and nothing divided them inside it.

### Design consequences

Every change to join requests, member management, bet lifecycle, or pool settings
modifies the same class. Constructing a partial `Pool` for home-page listing
hides that `decider` and `bets` are unpopulated there—calling `is_resolved` or
`find_bet` on `PoolListItem.pool` would silently return wrong results.

### Possible refactoring

We reached this proposal on 15 December 2026, when the group found this smell
while reviewing these sections
([#553](https://github.com/MESW-LES-2627/les-project-group-8/pull/553)) and
discussed whether a Large Class at the root of an aggregate can be split
without splitting the aggregate.

The Pool has to stay the root, but the aggregate does not have to be one
class: the root can stay the only way in and hand work to parts inside the
boundary. So the treatment is
[Extract Class](https://refactoring.guru/extract-class) inside the boundary,
not a new aggregate:

1. Extract Class of the Membership rules into a value object, `Memberships`,
   holding the Creator and the Pool's `Membership` values. It takes the queries
   `membership_of`, `members` and `is_former_member`, and the private helpers
   `_membership`, `_pending_request` and `_require_creator`. Like the Pool's,
   its methods return values or raise and change nothing
   ([§5.10](5-design-patterns.md#510-side-effect-free-functions--the-pool-decides-the-repository-writes)).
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

### Implementation status

Not implemented. US47 changed the class without splitting it. At
[`86fea0e`](https://github.com/MESW-LES-2627/les-project-group-8/tree/86fea0e610911583b0e70901ef49bc6f12352088),
the head of [#415](https://github.com/MESW-LES-2627/les-project-group-8/issues/415):

- By #415's head, `Pool` gains three methods:
  [`schedule`, `bet_schedule` and `bet_state`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/models.py#L293-L314).
  The comparison of times with the clock moves out of `Pool.state` into the
  [`Schedule`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/schedule.py#L14-L37)
  value object, an Extract Class of one rule, not of the four
  responsibilities above.
- [`PoolState`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/states.py#L34-L56)
  loses its per-Bet methods, `require_bet_edit`, `require_pick`,
  `require_pick_withdrawal` and `require_resolution`, to
  [`BetState`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/states.py#L130-L154)
  ([§5.2](5-design-patterns.md#iteration-4-moving-the-phase-to-the-bet)).
  The Pool's states now hold only Pool-wide rules.
- `Bet.state` is gone. A Bet's phase needs its Pool's times, so the Pool
  derives it, and responsibility 2 grows inside the root.
- At [`ad93a1f`](https://github.com/MESW-LES-2627/les-project-group-8/tree/ad93a1fd75b08cc7d596baf604485b20fbd176e1), the head of [#630](https://github.com/MESW-LES-2627/les-project-group-8/issues/630), `Pool` gains
  [`schedule_for`](https://github.com/MESW-LES-2627/les-project-group-8/blob/ad93a1fd75b08cc7d596baf604485b20fbd176e1/backend/pools/models.py#L307-L309)
  and [`any_bet_closed`](https://github.com/MESW-LES-2627/les-project-group-8/blob/ad93a1fd75b08cc7d596baf604485b20fbd176e1/backend/pools/models.py#L369-L371),
  and loses `bet_deadline` ([§6.11](#611-speculative-generality--bet_deadline-ignores-its-bet)).

## 6.8. Divergent Change — `Pool` and `Bet` parse raw HTTP JSON payloads inside domain methods

### Location and evidence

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
[§5.4](5-design-patterns.md#54-layered-architecture--separating-business-rules-from-http-and-storage)
already says so: "Renaming a request field changes the model".

### Design consequences

Each method mixes two kinds of check: the body's shape (a JSON object, the
fields an endpoint reads, the type of each) and the rules of the Pool (who
acts, what its state allows, a deadline in the future). Calling the Pool from
anywhere but a route needs a `dict` with the exact wire keys.

### Possible refactoring

Looking online for sources and discussions on where a request body should be
read, we found a few opinions. Percival and Gregory check a message's syntax
at the edge and its business rules in the domain model [1]. Khorikov keeps
data from the outside world out of the domain classes [2], and warns that
moving the rules out of the entity "encourages business logic leakage" [3].
Both fit what
[§5.5](5-design-patterns.md#55-aggregates--deciding-which-objects-must-change-together) already
says: the rules stay in the root. So only the shape leaves the Pool:

1. [Extract Class](https://refactoring.guru/extract-class): typed inputs,
   `PoolInput`, `BetInput`, `AnswerInput` and `ResolutionInput`, each
   holding a body's fields once their JSON types are checked.
2. [Move Method](https://refactoring.guru/move-method): reading the body
   moves to `pools/requests.py`, which the services call before loading the
   Pool.
3. The Pool, the Bet and the strategies take these inputs, never a `dict`,
   and keep every rule, in the same order as before. Which field an answer
   must have still depends on the Bet's answer type
   ([§5.1](5-design-patterns.md#51-strategy--validating-a-picks-answer-by-the-bets-answer-type)),
   so the strategy refuses the other field, as before.

The cost is the order of the status codes. The body's shape is now checked
before anything else, as `PickService.save_pick` already did, so a request
that breaks a rule and also sends a body that is not a JSON object gets 400,
not 403 or 409.

Consulted online:

1. Harry Percival and Bob Gregory, *Architecture Patterns with Python*, O'Reilly, 2020, [Appendix E, "Validation"](https://www.cosmicpython.com/book/appendix_validation.html): sections "Validating at the Edge", "Validating Semantics" and "Validating Pragmatics".
2. Vladimir Khorikov, [Always valid vs not always valid domain model](https://enterprisecraftsmanship.com/posts/always-valid-vs-not-always-valid-domain-model/), 7 August 2017: section "Summary".
3. Vladimir Khorikov, [Validation and DDD](https://enterprisecraftsmanship.com/posts/validation-and-ddd/), 13 September 2016: section "Solution 2: checking validity in the application services layer".

### Implementation status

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

## 6.9. Data Clumps — `(user_id, user_name)` in `scores`

### Location and evidence

Three classes in [`scores/models.py`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/scores/models.py) store the same
two fields for a User, `user_id: str` and `user_name: str`:
[`Score`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/scores/models.py#L14-L20),
[`PlayedPools`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/scores/models.py#L88-L93)
and [`UserRecord`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/scores/models.py#L97-L106).
[`count_scores`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/scores/models.py#L35) takes the User of a Pick apart
to build a Score, `Score(pick.user_id, pick.user.name)`, and the routes put
the two fields back together as `{"id": …, "name": …}`. This is
[Data Clumps](https://refactoring.guru/smells/data-clumps): the same group of
fields appears in several places.

### Design consequences

A User is shown the same way everywhere, by id and name, but `scores` keeps
its own copy of that shape. If a User gained a field to show next to the name,
each of the three classes and the three places in the routes that build the
JSON would change. Meanwhile [`Pick`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/picks/models.py#L11-L21) and
[`FormerMember`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/backend/picks/models.py#L25-L29) already hold the whole `User`.

### Possible refactoring

[Preserve Whole Object](https://refactoring.guru/preserve-whole-object):
`Score`, `PlayedPools` and `UserRecord` hold the `User` instead of its
two fields, and `count_scores` passes `pick.user` along. `User` rather than
`UserSummary`, because the Score is built from `Pick.user`, which is a
`User`; a `UserSummary` would need a conversion for no gain. The cost is
the one `Pick` already has: `User` also carries
`confirm_before_resolution`, which these classes never read. The leaderboard
and Record tests (`test_us31_leaderboard.py`,
`test_us32_record_across_pools.py`) pin the JSON, which does not change.

### Implementation status

Implemented in
[`6698be9`](https://github.com/MESW-LES-2627/les-project-group-8/commit/6698be967bb24a23220631bee62978f8c82bc96e).

## 6.10. Duplicate Code — repeated action session and error handling on the Pool page

### Location and evidence

The Pool page has ten form actions in
[`pools/[id]/+page.server.ts`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L265-L497).
Each calls the API and handles its errors the same way: a 401 ends the
session and sends the visitor to log in, an Account without a User goes to
`/no-user`, and the expected statuses become form errors, with 502 for the
rest. That handling is written six times, in two files:

- [`membershipAction`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/frontend/src/lib/server/membership.ts#L33-L43), for `join`, `cancelRequest` and
  `leave`, and [`submitPoolChange`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L234-L247), for `updatePool`,
  `closePicking` and `deleteBet`. The two `catch` blocks are the same
  line for line.
- Four actions repeat it inline, and each copy has drifted:
  - [`resolve`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L328-L339) never sends an Account without a User to `/no-user`;
  - [`disableResolveConfirm`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L353-L367) sends any 403 to `/no-user`,
    the check that [§6.6](#66-feature-envy--the-routes-decide-which-403-means-an-account-has-no-user)
    moved into `ApiError.noUser`; it came later, with
    [`872917c`](https://github.com/MESW-LES-2627/les-project-group-8/commit/872917cb9aaf4facbd3b5dd109796ed9b09716ee) (US53);
  - [`addBet`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L408-L426) does not check `noUser` either, and its list
    of expected statuses leaves out 409, so a refusal because the Pool is
    closed comes back as 502;
  - [`pick`](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/frontend/src/routes/pools/%5Bid%5D/+page.server.ts#L463-L476) turns 400, 403 and 404 into 400, on purpose, to
    show the message on the Bet.

`resolve`, `addBet` and `pick` also send a logged-out visitor back to the
action's URL after logging in (`loginPath(url)`), while `membershipAction`
[sends them back to the page](https://github.com/MESW-LES-2627/les-project-group-8/blob/06aac943ff024195c0e925039186f85efd2c7dad/frontend/src/lib/server/membership.ts#L19).

This is [Duplicate Code](https://refactoring.guru/smells/duplicate-code).

### Design consequences

The copies have already drifted, and the drift is visible: an Account without
a User who resolves a Bet or adds one sees an error on the form instead of the
`/no-user` page, and a Creator adding a Bet to a closed Pool gets a 502. A
change to how a session ends or where a visitor returns must be made in six
places. The same 401 handling is also in the `account`, `pools/new` and
`pools/[id]/members` actions, outside this smell.

### Possible refactoring

[Extract Method](https://refactoring.guru/extract-method) and
[Move Method](https://refactoring.guru/move-method): one function in
`lib/server`, generalizing `membershipAction`, that every action calls with
its API call, its form fields and its fallback message. Two options keep the
differences that are wanted: how `pick` maps statuses, and the page to come
back to. `submitPoolChange` and the four inline copies go. The
`frontend/e2e/` Pool tests cover the actions, and unit tests of the function
would cover each status.

### Implementation status

Not implemented.

## 6.11. Speculative Generality — `bet_deadline` ignores its Bet

### Location and evidence

At [`29a0c78`](https://github.com/MESW-LES-2627/les-project-group-8/tree/29a0c78c3b3f52712711bc2d7872768021e2fe13)
(`staging`, 17 December 2026),
[`Pool.bet_deadline(bet)`](https://github.com/MESW-LES-2627/les-project-group-8/blob/29a0c78c3b3f52712711bc2d7872768021e2fe13/backend/pools/models.py#L280-L282)
takes a Bet and returns the Pool's deadline. Its docstring says why: "Until
US47 gives Bets their own deadlines, it is the Pool's." US48 added it
([`a01603e`](https://github.com/MESW-LES-2627/les-project-group-8/commit/a01603e02c5180adece12fff66e04b41092d1366))
so that
[`bet_closed`](https://github.com/MESW-LES-2627/les-project-group-8/blob/29a0c78c3b3f52712711bc2d7872768021e2fe13/backend/pools/models.py#L284-L285),
[`bet_revealed`](https://github.com/MESW-LES-2627/les-project-group-8/blob/29a0c78c3b3f52712711bc2d7872768021e2fe13/backend/pools/models.py#L287-L293)
and, through them,
[`reveals_bet_to`](https://github.com/MESW-LES-2627/les-project-group-8/blob/29a0c78c3b3f52712711bc2d7872768021e2fe13/backend/pools/models.py#L302-L306)
would not change when US47 came. At the time US47 was closed as Not planned,
so the parameter waited for a feature nobody was building. This is
[Speculative Generality](https://refactoring.guru/smells/speculative-generality):
an unused parameter added for a case that may never come.

### Design consequences

The signature promised more than the code did. "At the bet's deadline", the
default Pick visibility, read like a per-Bet rule, but it always meant the
Pool's deadline. [#622](https://github.com/MESW-LES-2627/les-project-group-8/issues/622)
proposed removing that option from the form as redundant with "At the
pool's deadline". The two options differed only in name, because
`bet_deadline` ignored its Bet. The
[per-Bet grilling session](../assets/iterations/4/grilling-per-bet-deadline.md)
closed #622 and reopened US47 instead.

### Possible refactoring

Refactoring.Guru's treatment for an unused parameter is
[Remove Parameter](https://refactoring.guru/remove-parameter). Here the
product already defined a Bet's own lock and deadline in `GLOSSARY.md`, so
the generality was not speculative for long. We chose the other way out:
build the case the parameter waited for, so the parameter is used. Once
the Bet's effective Schedule exists, `bet_deadline(bet)` is only
`bet_schedule(bet).deadline`, so [Inline Method](https://refactoring.guru/inline-method)
removes it. US47 gives each Bet its own times
([§4.3](4-change-scenarios.md#43-scenario-3--per-bet-lock-and-deadline-iteration-4)),
and the per-Bet phase of
[§5.2](5-design-patterns.md#iteration-4-moving-the-phase-to-the-bet) reads them.
The acceptance tests of US47 and US48 cover the behaviour.

### Implementation status

Implemented, in two steps:

1. At [`86fea0e`](https://github.com/MESW-LES-2627/les-project-group-8/tree/86fea0e610911583b0e70901ef49bc6f12352088), the head of [#415](https://github.com/MESW-LES-2627/les-project-group-8/issues/415),
   [`Pool.bet_schedule(bet)`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/models.py#L300-L305)
   reads the Bet's own times and decides what the Bet allows. The reveal did
   not yet:
   [`bet_deadline`](https://github.com/MESW-LES-2627/les-project-group-8/blob/86fea0e610911583b0e70901ef49bc6f12352088/backend/pools/models.py#L316-L319)
   still returned the Pool's deadline.
2. At [`ad93a1f`](https://github.com/MESW-LES-2627/les-project-group-8/tree/ad93a1fd75b08cc7d596baf604485b20fbd176e1), the head of [#630](https://github.com/MESW-LES-2627/les-project-group-8/issues/630)
   ([`72ac1cf`](https://github.com/MESW-LES-2627/les-project-group-8/commit/72ac1cf24e073b26769db7992a092084102b98d5)), `bet_deadline` is gone.
   [`bet_closed`](https://github.com/MESW-LES-2627/les-project-group-8/blob/ad93a1fd75b08cc7d596baf604485b20fbd176e1/backend/pools/models.py#L320-L322) and
   [`bet_revealed`](https://github.com/MESW-LES-2627/les-project-group-8/blob/ad93a1fd75b08cc7d596baf604485b20fbd176e1/backend/pools/models.py#L324-L330) read
   `bet_schedule(bet)`, so a Bet closes and reveals at its effective
   deadline. The count of Bets awaiting Resolution and the Leaderboard
   follow each Bet too:
   [`awaiting_resolution_count` and `any_bet_closed`](https://github.com/MESW-LES-2627/les-project-group-8/blob/ad93a1fd75b08cc7d596baf604485b20fbd176e1/backend/pools/models.py#L365-L371),
   and [`ScoreService.get_leaderboard`](https://github.com/MESW-LES-2627/les-project-group-8/blob/ad93a1fd75b08cc7d596baf604485b20fbd176e1/backend/scores/service.py#L22-L33),
   which counts only Picks on closed Bets.

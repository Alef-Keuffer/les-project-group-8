# Grilling session: per-Bet lock and deadline, revived

- **Date:** 2026-12-17 UTC.
- **Who:** Alef Keuffer, with Claude Code (Claude Opus 5.5) running the
  `grill-with-docs` skill.
- **Result:** US47 ([#413](https://github.com/MESW-LES-2627/les-project-group-8/issues/413))
  is reopened for iteration 4, and
  [#622](https://github.com/MESW-LES-2627/les-project-group-8/issues/622) and its
  PR [#623](https://github.com/MESW-LES-2627/les-project-group-8/pull/623) are
  superseded. The State pattern of §5.2 is extended rather than replaced:
  [ADR 0016](../../../adr/0016-a-bet-has-its-own-phase-from-one-shared-schedule.md).

This is a structured record of the session. Alef's messages are quoted word for
word. The AI's questions are shortened to their decision and its recommended
answer.

## 1. How it started

> My friend is asking to remove deadline per bet because it would destroy his
> entire state pattern for the OOD class. He said it would require an entire
> report to describe the refactoring. Could it be done in a way that was really
> good to get the best grade? I know #413 is marked as not planned and #622
> removes "At the bet's deadline" from the form. My goal here is to change that

## 2. Facts the AI looked up

At `origin/staging` commit `93e0fa9`:

- #413 (US47) is closed as Not planned. Its story file,
  [`docs/stories/US47.md`](../../../stories/US47.md), still holds ACs 47.1 to 47.9.
- #622 removes "At the bet's deadline" from the Pick visibility select because
  `Pool.bet_deadline(bet)` returns the Pool's deadline. PR #623 implements it.
- [`backend/pools/models.py`](../../../../backend/pools/models.py):
  `bet_deadline`, `bet_closed` and `bet_revealed` already take a Bet;
  `bet_deadline` ignores it. `Pool.state(now)` compares the Pool's `deadline`
  and `lock_at` with `now`.
- [`backend/pools/states.py`](../../../../backend/pools/states.py): `PoolState`
  holds both Pool-wide actions (Bets, joins, Pool times) and per-Bet actions
  (Picks, withdrawal, Resolution, Bet edits). `BetState` covers only the
  Resolution.
- [§5.2](../../../design/5-design-patterns.md#52-state--what-a-pool-and-a-bet-allow-in-each-phase)
  claims "A new phase leaves the actions unchanged" and lists "A new action
  edits every state" as a disadvantage.
- `GLOSSARY.md` already defines a Bet's own Pick lock and deadline, so #622
  contradicted the domain model rather than the code.

## 3. Decisions

| # | Topic | Decision |
| :- | :- | :- |
| Q1 | #413 and #622 | Reopen #413. Close #622 and PR #623 as superseded, linking this record. "At the bet's deadline" stays the default Pick visibility. |
| Q2 | Scope | All of US47, 47.1 to 47.9, with 47.6 (per-Bet "now" buttons) as stretch. |
| Q3, Q7 | State design | A Bet gets its own phase states: open, locked, closed, and resolved as a kind of closed. Per-Bet actions move from `PoolState` to `BetState`; `PoolState` keeps the Pool-wide ones. Both are derived from one `Schedule` value object (`lock_at`, `deadline`, `phase(now)`); a Bet's effective Schedule is its own clamped by its Pool's. Alef: "yes that's better." [ADR 0016](../../../adr/0016-a-bet-has-its-own-phase-from-one-shared-schedule.md). |
| Q4, Q8 | Report | No standalone report. §6.11 Speculative Generality (`bet_deadline` ignoring its Bet), resolved by US47; §4.3 change scenario "Per-Bet lock and deadline"; §5.2 "Iteration 4: moving the phase to the Bet", testing its own claims against the diff; §5.7 `Schedule` as a Value Object; §6.7 implementation status, since `PoolState` loses the per-Bet methods. **Amended 2026-12-17:** §4.3, §6.11 and the §6.7 status update dropped; the graded report holds exactly two change scenarios and ten code smells ([grilling-design-report-cap.md](grilling-design-report-cap.md)). |
| Q5 | ADR | Yes: ADR 0016. |
| Q6 | Iteration | Iteration 4. |
| Q9 | Pool times move earlier | A Bet keeps its stored times and is clamped when read; nothing is rewritten. "No later than the Pool's" is checked only when the Bet's times are saved. |
| Q10 | Fallback order | (1) ADR and backend: `Schedule`, `BetState`, migration, API, acceptance tests; (2) the report sections, written against the merged backend commit; (3) the frontend form and Bet card; (4) 47.6. The report needs only (1). |
| Q11 | Awaiting Resolution | `awaiting_resolution_count` and "Needs resolution" count closed, unresolved Bets while the Pool is still open or locked. |

## 4. Patterns in the Q7 design

Asked after the session closed: "Which patterns are we using in Q7?"

| Pattern | Where | New or reused |
| :- | :- | :- |
| State (GoF), [§5.2](../../../design/5-design-patterns.md#52-state--what-a-pool-and-a-bet-allow-in-each-phase) | Two parallel hierarchies: `PoolState` (open, locked, closed, resolved) keeps the Pool-wide actions; `BetState` (open, locked, closed, resolved as a kind of closed) takes the per-Bet actions. Both derived on every call, never stored. | Extended |
| Value Object (DDD), [§5.7](../../../design/5-design-patterns.md#57-value-objects--describing-answers-results-and-references-without-identity) | `Schedule(lock_at, deadline)`: immutable, no identity, holds the only time rule in `phase(now)`. | New use |
| Closure of Operations (Evans, Supple Design) | `Schedule.within(other) -> Schedule` returns the type it takes, so clamping composes. Described under §5.7. | New |
| Side-Effect-Free Functions, [§5.10](../../../design/5-design-patterns.md#510-side-effect-free-functions--the-pool-decides-the-repository-writes) | `phase(now)` and `within` compute without writing. | Reused |
| Aggregate, [§5.5](../../../design/5-design-patterns.md#55-aggregates--deciding-which-objects-must-change-together) | `Pool.bet_state(bet, now)` stays on the root, since a Bet needs its Pool's Schedule. | Reused |

The shared state instances (`OPEN_POOL` and the others) resemble Flyweight but
predate this design, so the report does not claim them as new.

## 5. Glossary changes

- **Bet:** its own times are set no later than its Pool's, and each is the
  earlier of its own and its Pool's (Q9).
- **Pick:** withdrawn while the Bet is open, not the Pool (Q3).

## 6. Next step

Alef runs `/to-tickets` on this record. Each ticket is then implemented in a
fresh session with `/implement <ticket>`.

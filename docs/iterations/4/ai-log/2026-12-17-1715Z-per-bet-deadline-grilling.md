# Revive per-Bet lock and deadline without breaking the State pattern

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5), `grill-with-docs` skill.
- **Outcome:** The [grilling record](../../../assets/iterations/4/grilling-per-bet-deadline.md) and [ADR 0016](../../../adr/0016-a-bet-has-its-own-phase-from-one-shared-schedule.md): US47 (#413) is reopened for iteration 4, #622 and PR #623 are superseded, and a Bet gets its own phase states derived from one shared `Schedule`.
- **Delegated:** The AI read #413, #622, `US47.md`, `states.py`, `models.py`, §5.2 and ADR 0009 on `staging`, found that `Pool.bet_deadline(bet)` already exists but ignores its Bet, proposed the per-Bet `BetState`, the `Schedule` value object and the report sections, and wrote the record, the ADR, two glossary edits and this entry.
- **What we decided ourselves, and why:** Alef set the goal of keeping per-Bet deadlines against a teammate's request to drop them for the State pattern's sake, asked twice for a better design than the first proposal (which led to `Schedule` replacing two copies of the time rule, and to the §6.11 smell), and chose iteration 4 over the AI's recommendation of the next iteration.
- **How we checked:** Each claim about the code was read from `origin/staging` at `93e0fa9`. The design is not yet implemented or tested.
- **Notes:** After the session, Alef asked which patterns the Q7 design uses; the AI added them as section 4 of the record and checked that its §5 anchors resolve and that no report section yet names Closure of Operations. Next, `/to-tickets` on the record in a fresh session.

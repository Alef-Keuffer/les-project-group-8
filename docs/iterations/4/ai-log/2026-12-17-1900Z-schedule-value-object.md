# Derive the Pool's phase from a `Schedule` value object

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) as an implementation sub-agent, `code-review` and `pr` skills.
- **Outcome:** #629, the US47 prefactor: `backend/pools/schedule.py` with `Schedule.phase(now)` and `Schedule.within(other)`, and `Pool.state`, `is_past_deadline` and `bet_closed` deriving the phase from it ([ADR 0016](../../../adr/0016-a-bet-has-its-own-phase-from-one-shared-schedule.md)).
- **Delegated:** The AI wrote the unit tests first (`backend/tests/test_schedule.py`), then `Schedule`, then routed the Pool's time comparisons through it, and ran a two-axis review (standards and spec) in sub-agents.
- **Where it was wrong:** The first commit left `bet_closed` comparing the deadline with `now` outside `Schedule`; the spec review caught it and the follow-up commit fixed it.
- **How we checked:** The backend suite passed unchanged (508 passed, 103 database-backed tests skipped with no local Postgres); `lint-imports` kept all 5 contracts.

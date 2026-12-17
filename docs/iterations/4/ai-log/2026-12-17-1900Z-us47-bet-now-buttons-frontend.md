# Per-Bet "now" buttons on the Bet card

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) as an implementation sub-agent, `tdd`, `code-review` and `pr` skills.
- **Outcome:** #632, US47 AC 47.6: the Creator gets "Lock picks now" and "Close picking now" on an open Bet's card (only Close on a locked one), behind the Pool's inline confirm step, with the 47.6 e2e test, the US47 recording and a showcase capture.
- **Delegated:** The AI first reran the backend suite with #630 under the rebased #416 (653 passed, nothing to fix), then wrote `BetPickingControl.svelte`, the `lockBet` and `closeBet` API calls and page actions, their unit tests, the e2e test, the story and showcase steps and the `docs/testing.md` row. It ran a two-axis review (standards and spec) in sub-agents.
- **Where it was wrong:** The first confirm step closed only on Cancel, unlike the Pool's, which also closes on Escape and on focus-out, and its copy claimed the pool's other bets "stay open" even when one was already locked or closed; the review caught both, fixed in the review-fixes commit.
- **How we checked:** Backend suite against the local Supabase (653 passed), `pnpm test` (504 passed), `pnpm check` (0 errors), the full Playwright spec suite (158 passed, including 47.6), the US47 story recording and the desktop showcase (the confirm capture looked right).

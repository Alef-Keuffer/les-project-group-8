# Per-Bet "Lock picks now" and "Close picking now" endpoints

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) as an implementation sub-agent, `code-review` and `pr` skills.
- **Outcome:** #416, US47 AC 47.6: `POST /bets/{id}/lock` and `POST /bets/{id}/close` set only that Bet's own lock or deadline to now, documented in `docs/openapi.yaml` and `frontend/src/lib/types.ts`.
- **Delegated:** The AI added `require_lock_now` and `require_close_now` to `BetState`, `Pool.lock_bet` and `Pool.close_bet`, the routes and service methods, a `require_unlocked` SQL guard on the Bet update, the OpenAPI entries, acceptance tests for 47.6 and a repository integration test. It ran a two-axis review (standards and spec) in sub-agents.
- **Where it was wrong:** Three new tests had no Given/When/Then comments, and the buttons reused the "being edited" conflict message; the review caught both, fixed in the review-fixes commit.
- **How we checked:** Backend suite (536 passed, 113 database-backed tests skipped: Docker was not running, so the new integration test did not run locally), `lint-imports` (5 contracts kept), `@redocly/cli lint docs/openapi.yaml` (valid, 2 existing warnings), `pnpm --dir frontend check` (0 errors).

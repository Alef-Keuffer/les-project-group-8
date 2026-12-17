# Pages site: iteration panel and in-iteration flow chart

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, as an implementation sub-agent, with the `tdd` skill; pnpm; actionlint; lychee.
- **Outcome:** [#590](https://github.com/MESW-LES-2627/les-project-group-8/issues/590): `scripts/iteration_panel.py` writes `iterations.json` from the iteration boards (3 on) in the publish job, and the site's `iterations/` page shows, per iteration, done of planned points split into value, enabling and bugs, the items added mid-iteration apart, the carry-over and a flow chart of points closed per day.
- **Delegated:** The AI chose the start-date source (the board's `createdAt`: an iteration starts the day after its board was created), wrote the panel logic test-first (4 unittest cases: planned/added split, what counts, done and carry-over on a closed board, an open board's flow range), the page, the workflow step and the docs in `docs/pipeline.md`.
- **How we checked:** The tests pass; the script ran against the live boards (iterations 3 and 4) and with a bad token (warns, exits 0, `available: false`); the site's lint, type-check, tests and build pass, with and without `iterations.json`; lychee on `docs/pipeline.md`; `actionlint`.
- **Notes:** The start-date rule is the AI's call and needs the team's review: on it, iteration 4's E8 participation stories (added on 2026-12-05 after their grilling) count as added mid-iteration. Nothing links to the page yet, to avoid conflicts with the other site pages being built in parallel. Not run live in the workflow.

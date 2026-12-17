# Iteration panel: review fixes

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, as an implementation sub-agent, with the `tdd` skill; pnpm; actionlint.
- **Outcome:** [#590](https://github.com/MESW-LES-2627/les-project-group-8/issues/590): the start date moves to a hand-written `Start: YYYY-MM-DD` line in each backlog doc (iteration 3: 2026-11-25, iteration 4: 2026-12-05); dropped items stay in their group and are listed apart; the flow starts on the board's creation day so it sums to done; enabling is issue type Task outside a story, anything else unclassified; iterations 1 and 2 get a counts-only panel; the Traceability check runs the panel's tests.
- **What we decided ourselves, and why:** Alef decided the start date is written by hand at planning, since the board's creation day put iteration 4's planned stories in "added".
- **Delegated:** Finding the planning dates from the board items' `createdAt` clusters, the git history and the AI-log entries; writing the changes test-first.
- **How we checked:** 11 unittest cases pass; the script ran against the live boards (each board's flow total equals its done); the site's lint, type-check, tests and build pass, with and without `iterations.json`; `actionlint`.
- **Notes:** Iteration 4 had no backlog doc, so `i04.d008-iteration-backlog.md` starts with only its start date and links.

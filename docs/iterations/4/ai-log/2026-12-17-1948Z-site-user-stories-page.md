# Pages site: the User Stories line page with velocity per iteration

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, as an implementation sub-agent, with the `tdd` skill; pnpm; Playwright; `gh`.
- **Outcome:** [#650](https://github.com/MESW-LES-2627/les-project-group-8/issues/650): `lines/stories/` lists the stories on the iteration board from the GitHub snapshot with assignee, estimate, MVP outcome and a link to their acceptance tests, and a velocity bar per iteration, iterations 0–3 linking their claims on their tags.
- **Delegated:** The AI wrote `site/src/lib/stories.ts` test-first (Vitest), the route, the registry and Iterations-page links, and the `docs/pipeline.md` text.
- **What we decided ourselves, and why:** The Iterations page stays and links to the line page instead of redirecting, because it holds each iteration's planned/added, dropped and carry-over detail that the line page does not repeat. Velocity bars in items (iterations 1–2) and points (3 on) are scaled apart, since the units do not compare.
- **How we checked:** Site test, lint, check and build pass with and without the pinned views; screenshots of the page looked at in light and dark, desktop and mobile.
- **Notes:** The AI chose the test seams (`increment`, `velocity`) itself, as a sub-agent with no one to confirm them with.

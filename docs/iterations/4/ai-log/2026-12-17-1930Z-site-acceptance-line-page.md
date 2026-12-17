# Pages site: the Acceptance Tests line page, the line-page template

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, as an implementation sub-agent, with the `tdd` skill; pnpm; Playwright.
- **Outcome:** [#642](https://github.com/MESW-LES-2627/les-project-group-8/issues/642): `lines/acceptance/` shows the Acceptance Tests line as a summary and figures, a per-story coverage heat grid, ACs with tests collapsed to counts per suite, gaps listed plainly and the claim section's links; `site/src/lib/LinePage.svelte` is the template the other line pages fill; `traceability/` redirects to it.
- **Delegated:** The AI wrote `coverage()` in `traceability.ts` test-first (Vitest), the template, its loader helper `line.server.ts`, the route, the redirect, skipping redirect pages in the screenshot route list (test-first), the open-story capture and the `docs/pipeline.md` text.
- **What we decided ourselves, and why:** Gaps are the live ACs of Done stories with no test, the same population as the home row's figure, so the two numbers agree; stories not yet Done are not counted as gaps.
- **How we checked:** Site test, lint, check and build pass; screenshots looked at in light and dark, desktop and mobile, closed and with a story open.
- **Notes:** The SvelteKit router follows a same-page hash link with pushState, so a `hashchange` listener never fires; the template reads `page.url.hash` instead. The document page (#644) still listens for `hashchange` and may miss in-page links for the same reason.

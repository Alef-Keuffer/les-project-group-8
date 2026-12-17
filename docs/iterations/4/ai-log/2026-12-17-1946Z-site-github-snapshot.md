# Pages site: the GitHub snapshot and the Repository health line page

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, as an implementation sub-agent, with the `tdd` skill; pnpm; Playwright; `gh`.
- **Outcome:** [#647](https://github.com/MESW-LES-2627/les-project-group-8/issues/647): `publish.yml` writes `snapshot.json` (pull requests, issues, board, CI runs, compare, branch rules) next to the views, frozen with the tag; `lines/repository/` shows merged pull requests, approvals, authors and issues closed, with a per-day PR timeline and secondary "GitHub ↗" links.
- **Delegated:** The AI wrote `scripts/github_snapshot.py` and `site/src/lib/snapshot.ts` test-first (unittest, Vitest), the workflow step, the route, the open-day capture, the pinned fixture and the `docs/pipeline.md` text.
- **What we decided ourselves, and why:** The window is the previous tag's commit to the published commit, so a tag's snapshot covers its iteration; a rerun of a tag copies its snapshot back from `gh-pages` instead of refetching, so it never changes.
- **How we checked:** Ran the script against the real repository (116 PRs, 501 runs, no errors); site test, lint, check and build pass; screenshots looked at in light and dark, desktop and mobile.
- **Notes:** The workflow step itself has not run in CI yet; the frozen-copy branch only runs on a tag rerun.

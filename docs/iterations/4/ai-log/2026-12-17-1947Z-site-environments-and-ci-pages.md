# Pages site: the Staging/Production server and CI/CD line pages

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, as an implementation sub-agent, with the `tdd` skill; pnpm; Playwright; `gh`.
- **Outcome:** [#654](https://github.com/MESW-LES-2627/les-project-group-8/issues/654): `lines/environments/` shows production and staging with their claim URLs, the branch each deploys from, the deploy workflows and Render services on it, the latest deploy and the merge rules; `lines/ci/` lists every workflow with its runs from the frozen snapshot and the required status checks with the workflow that runs each.
- **Delegated:** The AI wrote `site/src/lib/pipeline.ts` test-first (Vitest: workflow parsing, deploys per branch, required checks, runs per workflow), the two routes, the CI open-workflow capture and the `docs/pipeline.md` text.
- **Where it was wrong:** It first matched the required check `e2e` to `publish.yml` too, whose `e2e` job only calls E2E on push; fixed in the same branch by matching checks only to workflows a pull request runs.
- **How we checked:** Site test, lint, check and build pass; captures of both pages looked at against the pinned snapshot.
- **Notes:** The environment-to-branch mapping (`main` is production, `staging` is staging) is the one fact typed in the site; the workflows and `render.yaml` confirm or flag it as a gap.

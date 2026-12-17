# Every deliverable opens with an executive summary

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5), `tdd` skill, run as a subagent implementing one ticket of spec #636.
- **Outcome:** Issue [#643](https://github.com/MESW-LES-2627/les-project-group-8/issues/643): the `## Summary` form in [`docs/writing.md`](../../../writing.md#deliverables-the-executive-summary), the agent instruction in [`AGENTS.md`](../../../../AGENTS.md), the AI-critique disclosure in the [coalescing prompt](../../../ai-log.md#coalescing-prompt), summaries on the iteration 4 deliverables, and the check `site/src/lib/summaries.test.ts`.
- **Delegated:** The AI chose the summary form (first `##` section is `## Summary`), wrote every summary, wrote the failing check first and then the summaries that pass it, and widened the Site CI path filter so Markdown changes under `docs/` run the check.
- **What we decided ourselves, and why:** That the AI writes summaries at writing time and a human reviews them in the PR, never at build time (decision 15 of the Pages site redesign grilling, ADR 0017). These summaries are AI-written and wait for that review.
- **How we checked:** `pnpm test`, `pnpm lint` and `pnpm check` in `site/`; `lychee --offline --include-fragments` on the changed docs.
- **Notes:** The iteration 4 claim, vision and AI critique do not exist on this branch yet. The check lists the living deliverables and adds every Markdown file the claim links once `docs/iterations/4/CLAIM.md` exists. `docs/openapi.yaml` is YAML and has no `## Summary`.

# The `story-task` label and its rule

- **Who:** Alef Keuffer.
- **Tools:** Claude Code 2.1.332 (Claude Opus 5.5), `/implement` and `/code-review` skills.
- **Outcome:** Created the `story-task` label and documented when to add it, for [#610](https://github.com/MESW-LES-2627/les-project-group-8/issues/610).
- **Delegated:** Started the issue, created the label, edited `docs/agents/issue-tracker.md`, `docs/agents/pr-labels.md` and `AGENTS.md`, and ran a two-axis review (standards and spec) in sub-agents.
- **Where it was wrong:** The first draft named the same Tasks "implementation steps" and "story steps", and repeated the label's definition and the never-on-PRs rule in three files. The review caught both; fixed on the same branch.
- **How we checked:** `gh label list --search story-task` for the name and description; standards and spec review sub-agents.
- **Notes:** The **Technical work** view filter still reads `type:Task,Bug`; #612 changes it. Relabelling existing Tasks is #611.

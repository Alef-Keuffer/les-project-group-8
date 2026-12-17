# Technical work view filter set and documented

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5), `/implement` and `/code-review` skills.
- **Outcome:** The **Technical work** view on board "Group 8 — Iteration 4" has filter `type:Task,Bug -label:story-task -label:epic`, and [`docs/agents/issue-tracker.md`](../../../agents/issue-tracker.md) gives that filter and its grouping, for [#612](https://github.com/MESW-LES-2627/les-project-group-8/issues/612).
- **Delegated:** Read the board's views over GraphQL, set view 4's filter with `updateProjectV2View`, edited the views list, and ran a two-axis review of the change.
- **Where it was wrong:** The first draft said the mutation could not set the filter, repeating the ticket. Schema introspection shows `filter` is a top-level input; only grouping is missing.
- **How we checked:** The mutation's response returned the new filter. Grouping by `Parent issue` is left to a human in the GitHub UI.

# Technical work view documented with its new filter and grouping

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5), `/implement` skill.
- **Outcome:** [`docs/agents/issue-tracker.md`](../../../agents/issue-tracker.md) gives the **Technical work** view's filter and grouping, for [#612](https://github.com/MESW-LES-2627/les-project-group-8/issues/612).
- **Delegated:** Read the board's views over GraphQL, confirmed view 4 still had the old filter and no grouping, and edited the views list.
- **What we decided ourselves, and why:** The filter and grouping on the board are set by hand in the GitHub UI, because the `updateProjectV2View` mutation only takes `visibleFieldIds`.

# Decide that a story's estimate is the sum of its Tasks

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5), `grilling` skill.
- **Outcome:** The [grilling record](../../../assets/iterations/4/grilling-parent-story-estimates.md): a story's `Estimate` is the sum of its Task sub-issues', kept by hand, superseding Q13 of the iteration 4 scope grilling; one Task to rewrite `docs/agents/issue-tracker.md` and backfill the iteration 4 board.
- **Delegated:** The AI found the earlier decision (Q13) and its double-counting reason, tied the proposal to the Backlog criterion in `docs/evaluation.md`, checked that GitHub Projects has no number-field rollup, asked the questions with recommended answers, and wrote the record and this entry.
- **What we decided ourselves, and why:** Alef proposed reversing Q13, so the story estimate a reviewer looks for is on the story. Alef asked for a reminder when a story's sum is still pending, which became both a doc sentence and a temporary comment on the story (Q10, Q11).
- **How we checked:** The Q13 wording and its reason were read from the repo at commit `051206e`; the rollup gap from GitHub's sub-issue fields docs.
- **Notes:** A follow-up session ran `/to-tickets` (Matt Pocock's `to-tickets` skill) on the record. Alef approved the single Task from Q9 over a docs/backfill split; the AI filed it as [#519](https://github.com/MESW-LES-2627/les-project-group-8/issues/519) (type Task, `ready-for-agent`, unassigned, `Estimate` 1 on the Iteration 4 board).

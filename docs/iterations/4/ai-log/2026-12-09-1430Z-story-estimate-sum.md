# Story estimate = sum of its Tasks: convention and iteration 4 backfill

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5), `implement` skill (Matt Pocock's skills).
- **Outcome:** [#519](https://github.com/MESW-LES-2627/les-project-group-8/issues/519): the story estimate rule in `docs/agents/issue-tracker.md`, and the Iteration 4 board backfilled.
- **Delegated:** The AI rewrote the estimate paragraph and the planning row from the [grilling record](../../../assets/iterations/4/grilling-parent-story-estimates.md), read the board through the GraphQL API, summed each story's Task sub-issues (other sub-issue types left out) and wrote the 25 story `Estimate`s.
- **Where it was wrong:** The first board query nested every story's sub-issues and their project items, and hit GitHub's secondary rate limit; a flat item query joined locally replaced it. The first write sent `7.0` with `gh api -F`, which GitHub rejected as not a Float, so nothing was written until it sent integers. Both were fixed in the session, with no commit.
- **How we checked:** Re-read the board after the writes: every story's `Estimate` equals its Tasks' sum, and no epic has an `Estimate`. Every story's Tasks were already estimated, so no story was left empty and no comment was posted. Every story had at least one Task. Only the Iteration 4 project (number 27) was written; the iteration 3 board was not touched.

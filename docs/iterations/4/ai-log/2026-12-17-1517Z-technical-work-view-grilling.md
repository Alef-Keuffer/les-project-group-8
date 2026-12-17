# Decide what the board's Technical work view shows

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5), `grill-with-docs` skill.
- **Outcome:** The [grilling record](../../../assets/iterations/4/grilling-technical-work-view.md): story steps get the label `story-task`; the **Technical work** view filters `type:Task,Bug -label:story-task -label:epic` and groups by `Parent issue`; iteration 4 keeps its own board.
- **Delegated:** The AI listed the board's views and items, found the 24 technical Tasks under the technical epics #31 and #573, traced the board-per-iteration rule to iteration 2, checked the GraphQL schema for view mutations, asked the questions with recommended answers, and wrote the record and this entry.
- **What we decided ourselves, and why:** Alef rejected a `no:parent-issue` filter because technical Tasks also have parents (Q2), pointed out that the Epics view's hierarchy already shows story steps (Q3), asked to see parents to keep the list uncluttered, which became grouping by `Parent issue` (Q6, Q9), and questioned the board per iteration, kept only because iteration 4 is the last (Q7).
- **How we checked:** Board #27's views and items were read through the GitHub GraphQL API at commit `26d69339`. The AI first claimed views could not be edited through the API; Alef challenged it, and introspection showed `updateProjectV2View` sets `filter` but not the grouping.
- **Notes:** Next, `/to-tickets` on the record in a fresh session.

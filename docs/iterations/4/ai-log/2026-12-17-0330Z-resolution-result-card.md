# Clearer result and picks on a resolved Bet

- **Who:** João.
- **Tools:** Claude Code (Claude Opus 5.5).
- **Outcome:** `BetPicks` now shows the result line, the viewer's own Pick and one bar per Outcome with its pickers, replacing the "Correct picks" and "Other outcomes" sections ([BetPicks.svelte](../../../../frontend/src/lib/components/BetPicks.svelte)).
- **Delegated:** Explaining why the staging layout read as confusing, proposing five layouts inspired by existing apps (chat polls, quiz results, pick'em tables), drawing mockups of four of them, then implementing the chosen one with its component tests, story checks and the testing doc line.
- **What we decided ourselves, and why:** João found the staging version hard to read (headings, outcomes and names looked alike, and "Your pick" read as an outcome) and chose the combination of a personal result card and vote bars, so the page first answers "did I get it right?" and then "what did the group pick?".
- **Where it was wrong:** It ran a global Prettier without the project's settings, which reformatted the whole test file; the edits were redone on the original file before committing.
- **How we checked:** All 195 component tests and `svelte-check` pass; a screenshot of the component in the dark and light themes was compared with the mockup. The Playwright stories were not run locally.

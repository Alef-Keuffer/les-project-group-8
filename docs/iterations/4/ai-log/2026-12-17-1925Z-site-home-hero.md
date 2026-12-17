# Pages site: home page hero

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, as an implementation sub-agent, with the `tdd` skill; pnpm; Playwright.
- **Outcome:** [#641](https://github.com/MESW-LES-2627/les-project-group-8/issues/641): above the ledger, the home page shows the core user journey's recording, MVP progress from the badge's data and the production and staging links from the claim (`site/src/lib/Hero.svelte`, `site/src/lib/hero.ts`).
- **Delegated:** The AI wrote the claim's environment parser test-first (Vitest), the hero component reusing `StoryRecording.svelte` and the ledger's meter, the loader change and the `docs/pipeline.md` text.
- **What we decided ourselves, and why:** No recording of the whole journey exists, so the hero uses US31, whose story test walks the MVP path on camera (sign in, create a Pool with Bets, pick, friends join, deadline, resolve, Leaderboard), rather than adding a new recording to `stories.story.ts`.
- **How we checked:** Site test, lint, check and build pass; screenshots looked at in light and dark, desktop and mobile: the hero fits the first desktop screen and stacks on the phone.

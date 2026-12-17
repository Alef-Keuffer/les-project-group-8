# Pages site: house components in rendered Markdown

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, as an implementation sub-agent, with the `tdd` skill; pnpm; Playwright.
- **Outcome:** [#645](https://github.com/MESW-LES-2627/les-project-group-8/issues/645): rendered documents show chips for story ids, issue and PR numbers, retrospective items, ADR references and repo paths, styled GitHub alerts, test-id lists collapsed to their count, and SVG diagrams inline that open full screen to zoom (`site/src/lib/document.ts`, `site/src/lib/zoom.ts`, `site/src/routes/docs/[...path]/`).
- **Delegated:** The AI wrote the `marked` extensions test-first (Vitest), the zoom script, the page styles from the product's tokens, the screenshot captures and the `docs/pipeline.md` text.
- **What we decided ourselves, and why:** Chips link to the site page when one exists, else to the file at the ref (grilling decision 16, ADR 0017); a diagram linked from a paragraph is shown below it so the sentence stays intact.
- **How we checked:** Site test, lint, check and build pass; screenshots of an admonition, an opened test-id list and a zoomed diagram looked at on desktop.
- **Notes:** No claim-linked iteration 3 document shows a diagram, so the zoom capture is skipped until one does; references inside a link's text stay plain, since a link cannot hold another.

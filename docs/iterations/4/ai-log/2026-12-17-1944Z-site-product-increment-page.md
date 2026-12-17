# Pages site: Product Increment line page

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, as an implementation sub-agent, with the `tdd` skill; pnpm; Playwright.
- **Outcome:** [#649](https://github.com/MESW-LES-2627/les-project-group-8/issues/649): `site/src/routes/lines/increment/` shows the MVP burn-up as its main visual, then each delivered story with its status, known debt and recording, or a gap when it has none; `/gallery/` and `/progress/` redirect there.
- **Delegated:** The AI wrote the test that a dropped (Obsolete) story leaves the increment and the fix in `scripts/product_increment.py`, `recordings()` in `site/src/lib/gallery.ts` test-first, the page, the burn-up moved into `Burnup.svelte`, and the `docs/pipeline.md` text.
- **What we decided ourselves, and why:** A dropped story is one whose derived status is `Obsolete`, filtered where the increment is generated, so the Release body and the site agree; US36, US43 and US44 were still on the Iteration 4 board.
- **How we checked:** Script unit tests, site test, lint, check and build (with and without views) pass; screenshots looked at in dark desktop and light mobile.

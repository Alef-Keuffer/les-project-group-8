# Pages site: the Product Vision line page with the ADR index

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, as an implementation sub-agent, with the `tdd` skill; pnpm; Playwright.
- **Outcome:** [#651](https://github.com/MESW-LES-2627/les-project-group-8/issues/651): `lines/vision/` shows the vision board's fields, the non-goals and the MVP outcomes from the documents the claim links, each linking its rendered page, and an index of every ADR with its title, status and what superseded it; ADRs get document pages.
- **Delegated:** The AI wrote `adr()`, `visionBoard()` and `mvpOutcomes()` in `site/src/lib/vision.ts` test-first (Vitest), frontmatter stripping in the document renderer (test-first), the ADR entries of the document route, the line page and loader, and the `docs/pipeline.md` text.
- **How we checked:** Site test, lint, check and build pass; screenshots of the page looked at in dark desktop and light mobile, and an ADR page checked for leftover frontmatter.
- **Notes:** An ADR without frontmatter or a superseded banner reads as accepted. Adding 16 ADR pages adds 64 screenshots to the site capture.

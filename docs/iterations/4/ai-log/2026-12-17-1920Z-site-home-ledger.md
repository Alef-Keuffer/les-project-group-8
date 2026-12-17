# Pages site: home page as a ledger of the grading lines

- **Who:** Alef Keuffer.
- **Tools:** Claude Code (Claude Opus 5.5) in T3 Code, as an implementation sub-agent, with the `tdd` skill; pnpm; Playwright; lychee.
- **Outcome:** [#639](https://github.com/MESW-LES-2627/les-project-group-8/issues/639): the site's home page lists the grading sheet's lines (`site/src/lib/lines.ts`), each with a sentence, a figure and a small visual (`site/src/lib/glance.ts`), opening in place to its claim section; `docs/templates/claim.md` opens with "Start here" linking the site.
- **Delegated:** The AI wrote the line registry, the glance and the per-section links in `claim.ts` test-first (Vitest), the page and its visual, the expanded-row screenshot capture, the claim template and the `docs/pipeline.md` text.
- **What we decided ourselves, and why:** Iteration 4 has no `CLAIM.md` yet, so "Start here" went into a new claim template rather than a stub claim that would link documents not written yet.
- **How we checked:** Site test, lint, check and build pass; screenshots looked at in light and dark, desktop and mobile; lychee offline on the template and `docs/pipeline.md`.
- **Notes:** Unit Tests, Retrospective, Increment, environments, CI/CD and Repository health have no site data yet, so their rows fall back to the claim section's first sentence and link count until their line pages and the snapshot land.

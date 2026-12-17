# Grilling session: redesigning the GitHub Pages site

- **Date:** 2026-12-17.
- **Who:** Alef Keuffer, with Claude Code (Claude Opus 5.5) running the
  `grill-with-docs` skill.
- **Result:** [ADR 0017](../../../adr/0017-the-site-is-the-reading-surface-the-claim-is-the-contract.md)
  and the decisions below; a throwaway prototype comes before tickets.

This is a structured record of the session. Alef's messages are quoted word for
word. The AI's questions are shortened to their decision and recommended answer.

## 1. How it started

> https://mesw-les-2627.github.io/les-project-group-8/staging/ looks terrible.
> It looks like it wasn't done with the least but if care. It doesn't make a
> reader want to engage with it and also basically just repeats what we have on
> github but worse. The page is an opportunity to invite the grader to look into
> our deliverables with joy.

## 2. Facts the AI looked up

- The site is `site/` on `staging` (SvelteKit, `adapter-static`, `marked`), built
  and deployed by `.github/workflows/publish.yml` to `gh-pages` under
  `/staging/` and, per tag, `/iter-N/`. It has no CSS beyond browser defaults
  and per-page scoped styles.
- Its front page renders `CLAIM.md` as is. That follows Q10 of
  [the link-maxxing session](grilling-link-maxxing.md) on `staging`: "The
  site's front page renders `CLAIM.md` itself … so claim and site cannot
  drift."
- Defects seen on the live pages, 2026-12-17:
  - Story gallery: each GIF's first frame is the login screen, so every card
    looks alike (US2 "Create a two-option pool" shows a login form).
  - Retrospective chain: the Problem, Owner and Evidence columns are empty on
    every row.
  - Traceability explorer: walls of raw pytest ids; US1 shows "No test" for
    1.2–1.5.
- The product's own look (dark surface, lime accent, monospace labels) appears
  nowhere on the site.
- The retrospective chain's empty columns are a data gap, not only a parser
  bug: iteration 3's "Do differently" bullets have no Problem or Owner, and
  iteration 4's retrospective is still its template ("_To fill at the
  review_").
- On staging data (2026-12-17): 239 of 265 acceptance criteria of Done stories
  have a test; 599 tests, all passed; 58 PRs merged into `staging` since
  2026-12-05, all approved, by 5 authors. The increment list still includes
  dropped stories (US36, US43), whose recordings do not exist.
- [`docs/evaluation.md`](../../../evaluation.md): the staff open `CLAIM.md` on
  the tag and follow only its permalinks; evidence counts only when reachable
  from the claim; the claim carries no self-score; ten lines with quoted bands.

## 3. Decisions

| # | Decision | Answer |
| :--- | :--- | :--- |
| 1 | The site's job | A guided tour for the grader, built on the rubric in `docs/evaluation.md`, not on invented criteria. |
| 2 | Visual identity | The product's own look, light and dark, from the same tokens as `frontend/`. |
| 3 | Defects found | In scope: retrospective chain columns, gallery first frames, traceability test-id walls. |
| 4 | Budget | The full redesign of every page, plus new views. |
| 5 | Where this record lives | Here, on `docs/staging-site-redesign`. |
| 6 | The home page | The ten lines of `evaluation.md` in sheet order (plus Product Delivery at the Finale), one panel each, showing inline what that line's "Look for" asks for. The current six pages become drill-downs from their line. |
| 7 | Site and claim | `CLAIM.md` keeps every permalink the rules require and opens with "Start here" linking the site. The site takes each line's links from the matching claim section. |
| 8 | Self-score | None on the site: no scores, bands or "meets 8–10" labels. Known gaps are stated plainly. |
| 9 | First screen | The core user journey as one recording, MVP progress from the badge data, and links to production and staging. |
| 10 | Reader stays on the site | Every document the claim links is built from the tag into a styled site page (OpenAPI as a browsable API reference). One small "source on `iter-N`" permalink per page. Rendered pages must not look worse than the rest of the site. |
| 11 | GitHub-only artefacts | Issues, PRs, the board, CI runs and the compare are snapshotted into JSON by `publish.yml` and shown on the site, frozen with the tag; "open on GitHub" is secondary. |
| 12 | Diagrams | Inline and zoomable wherever a document references them. |
| 13 | New views | ADR index, AI-log timeline, PR timeline, velocity per iteration, each under its line. |
| 14 | Disclosure levels | Home panel (one sentence, one visual) → line page (executive summary, key visuals, evidence list) → rendered document (summary first, sections collapsed, sticky table of contents) → source on GitHub. |
| 15 | Who writes summaries | The AI, at writing time: the agent that writes or updates a deliverable writes its summary, a human reviews it in the PR, and it is committed to the tag. Never generated at build time. Disclosed in the AI critique. |
| 16 | Rendered Markdown | House components: styled sortable tables, in-site chips for `US12`, `#179`, `I3-DD2`, ADRs and paths, highlighted code, admonitions, long test-id lists collapsed to counts. |
| 17 | Checking the look | Site pages join the PR screenshot diff, desktop and mobile, light and dark, only on `site/**` changes plus a manual trigger. |
| 18 | Before tickets | A throwaway prototype of the home page and the Acceptance Tests line page, with real iteration 3 data, settles the look. |
| 19 | Story recordings | The card shows the recording's last frame (the story's outcome) and plays on hover, tap or scroll into view; still under `prefers-reduced-motion` until clicked. Same for the first screen's core journey. A recording whose last frame misses its outcome gets a final pause in `stories.story.ts`. |
| 20 | Iterations 0–3 | No `/iter-1/` to `/iter-3/`: the old tags lack summaries and snapshot data. They stay as burn-up and velocity points linking their claims. |
| 21 | ADR | [ADR 0017](../../../adr/0017-the-site-is-the-reading-surface-the-claim-is-the-contract.md), superseding Q10 of the link-maxxing session. |
| 22 | Prototype verdict | Home: the hero of variant A (journey recording, MVP progress, both environments) above the ledger of variant C (one row per line, sentence and figure, expanding in place to its visual). Each closed row also gets a small visual (meter, sparkline or chip). Line pages follow the Acceptance Tests page: summary and figures, then the main visual, then the evidence with tests collapsed to counts and gaps shown. The grid (A) is too heavy and the chapters (B) too long for a grader scanning ten lines. The prototype is on the local branch `prototype/pages-site-redesign`. |

## 4. In Alef's words

Alef on rendered documents:

> we can't make them render ugly. Also remember, progressive disclousure and
> executive summaries.

Alef on the site's ambition:

> I want to make the page so good the graders don't even prefer to look at the
> CLAIM.md.

Alef on keeping the reader on the site (decision 10):

> sure, but will that just quickly leave the website and go to github? We
> don't want that I think.

# Grilling session: the iteration 4 claim and closing the iteration

- **Date:** 2026-12-17.
- **Who:** Alef Keuffer, with Claude Code (Claude Opus 5.5) running the
  `grill-with-docs` skill.
- **Result:** the decisions below, and a "Close iteration 4" epic whose
  sub-issues are what is left before tag `iter-4`.

This is a structured record of the session. Alef's messages are quoted word for
word. The AI's questions are shortened to their decision and recommended answer.

## 1. How it started

> I want to scaffold the claim.md for this iteration

and, after the first round:

> I also want to add that scaffolding here. Basically what we'll need to
> finish this iteration

## 2. Facts the AI looked up

- `staging` is far ahead of `main`: ADRs 0013–0017, the living documents
  (`docs/mvp.md`, `docs/testing.md`, `docs/data-model.md`,
  `docs/openapi.yaml`), the generated views on Pages and the Release, and
  `docs/iterations/4/` with the vision, the backlog and a retrospective
  skeleton. No `docs/iterations/4/CLAIM.md` exists yet.
- [`docs/evaluation.md`](../../../evaluation.md) on `staging` says the claim
  links living documents through the `iter-N` tag permalink, links the Release
  `iter-N` and its Pages copy, and embeds the MVP progress badge.
- [`site/src/lib/claim.ts`](../../../../site/src/lib/claim.ts) splits the claim
  at its `##` headings and matches `User Stories`, `Acceptance Tests` and
  `Product Increment` by name. Issue #639 reads each line's links from the
  claim section of the same name, and requires the iteration 4 claim to open
  with "Start here" linking the site.
- [`docs/pipeline.md`](../../../pipeline.md#product-increment): the only
  hand-written part of the Product Increment is the review verdict, in the
  claim's Product Increment section, which embeds the badge linked to
  `releases/tag/iter-N#product-increment`.
- [ADR 0015](../../../adr/0015-living-documents-have-one-file-bound-documents-one-per-iteration.md)
  makes the vision a living file under `docs/`, but the
  [vision board references session](grilling-vision-board-references.md) (Q4)
  put it in `docs/iterations/4/i04.d001-vision.md`.
- `i04.d010-ai-critique.md` does not exist; `docs/iterations/4/ai-log/` holds
  about 49 entries. No iteration 4 board screenshots are in the repository.
  `docs-links` fails on a link to a missing file.
- The published Product Increment on `/staging/` (2026-12-17) reads "46 of 46
  stories Done", but every row's "Where to see it" is `none` (no story file has
  a `route:`), US39–US42 have outcome `none`, and US47 has no GIF.

## 3. Decisions

| # | Decision | Answer |
| :- | :- | :- |
| 1 | Base branch | `staging`. The claim is `docs/iterations/4/CLAIM.md`, in a PR to `staging`. |
| 2 | What the scaffold holds | Every permalink and a short sentence per section, written now. Facts known only at the end of the iteration get a `_To fill before tagging_` placeholder. Nothing can be filled after the tag: the staff read the claim frozen on it. |
| 3 | Shape | Iteration 3's: tag and previous tag, the "What \| Link" table, then one `##` section per grading line in sheet order, headings exactly as the sheet names them (the site matches on them). |
| 4 | Start here | The claim opens with "Start here" linking `https://mesw-les-2627.github.io/les-project-group-8/iter-4/`. |
| 5 | Product Delivery | Left out. It is added to whichever review's claim is the Finale. |
| 6 | Vision | Becomes the living `docs/vision.md` (`git mv` from `docs/iterations/4/i04.d001-vision.md`), as ADR 0015 says. `i03.d001-vision.md` gets the banner pointing to it. The claim links `blob/iter-4/docs/vision.md`. |
| 7 | Stories in this increment | No story issues typed in the claim. It links the generated backlog, the Release, the story index and the Iteration 4 board. |
| 8 | Board screenshots | Posted later by Alef: `initial-board.png`, `initial-technical-work.png`, `final-board.png`, `final-technical-work.png` under `docs/assets/iterations/4/`. The claim holds placeholders until then. |
| 9 | AI critique | Written now from the iteration 4 AI-log entries in iteration 3's shape (tools, key human decision, concrete miss with fix link, verdict), and disclosing that the AI writes the executive summaries (#643). One final pass before tagging. |
| 10 | Product Increment section | Embeds `iter-4/badge.svg` linked to `releases/tag/iter-4#product-increment`, then the verdict as a placeholder. |
| 11 | Design report in the claim | Not linked. |
| 12 | Product Increment gaps | Fixed before tagging, as one ticket: `route:` in the story files, an outcome (or the reason for none) for US39–US42, a GIF for US47. |
| 13 | Where the finish list lives | A "Close iteration 4" epic issue, one sub-issue per item, blockers as native dependencies. The claim never holds a to-do list. |
| 14 | What is left before `iter-4` | Claim scaffold; vision move; AI critique; board screenshots; Product Increment gaps; the sprint goal written into `i04.d008` (it still quotes the board description); the retrospective filled; executive summaries (#643); the claim's verdict and placeholders filled; promotion PR `staging` to `main`, then tag `iter-4`; check that the publish run, the Release, `/iter-4/` and every claim link resolve. The rest of the site epic #636 is stretch. |

## 4. In Alef's words

On the screenshots (decision 8):

> Remember me to add the screenshots.

On the AI critique (decision 9):

> we should already have information enough to fill it from the logs.

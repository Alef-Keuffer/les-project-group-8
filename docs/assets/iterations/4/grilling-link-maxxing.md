# Grilling session: link maxxing after the professor's feedback

- **Date:** 2026-12-17 UTC.
- **Who:** Alef Keuffer, with Claude Code (Claude Opus 5.5) running the
  `grill-with-docs` skill (`grilling` plus `domain-modeling`) from Matt
  Pocock's [Skills For Real Engineers](https://github.com/mattpocock/skills).
- **Result:** 30 decisions below, three ADRs
  ([0013](../../../adr/0013-one-file-per-story-holds-its-acceptance-criteria.md),
  [0014](../../../adr/0014-generated-views-are-published-never-committed.md),
  [0015](../../../adr/0015-living-documents-have-one-file-bound-documents-one-per-iteration.md)),
  to be ticketed with `/to-tickets`.

This is a structured record of the session. Alef's messages are quoted word for
word. The AI's questions are shortened to their decision and its recommended
answer.

## 1. How it started

> I received some feedback from the professor. In another session I'm already
> working on the product vision feedback.
>
> This are my notes on the feedback:
>
> Add situation point to our product increment. That way we can see something
> as a percentage of the mvp
>
> progressive disclousure. Like see more
>
> go beyond the simple product vision table. Adapt it, go beyond the template.
> Should be inspirational
>
> What to do differently in the retrospective, use a table connecting what did
> not go well -> do differently. To go beyond, we can connect our "went well"
> with the previous retrospective's "do differently", so that our current went
> well is a result of implementing the do differently of the previous
> iteration
>
> With regards to reducing data redundancy in the repo
>
> - our issues repeat estimate in text while we have a field in the project.
>   That should not happen
> - We repeat in the issue, acceptance criteria that already lives in another
>   document. We should have entities live in one place and other places just
>   reference it. In this case, to implement this with AI in mind, we would
>   split our giant document that has all user stories into files (similar to
>   how we have ai-logs in individual files)
> - We trace user stories to acceptance criteria to tests in a table that is
>   hand-edited. This is bad. This should be an artifact produced by code, in
>   cicd. It makes no sense for humans or agents to be hand editing that table
>
> GOAL: LINK MAXXING

Later in the session:

> Could we also do a github pages to explain everything visually and
> interactively? So the grader even likes going through our project and seeing
> the process?

## 2. Facts the AI looked up

At commit `26d6933`:

- Iteration 4 has no `i04.d003-user-stories.md`. The ACs of US47–US58 live only
  in their issue bodies, for example
  [US58 (#472)](https://github.com/MESW-LES-2627/les-project-group-8/issues/472).
  In iteration 3 the issue bodies copied the AC tables of
  [`i03.d003-user-stories.md`](../../../iterations/3/i03.d003-user-stories.md),
  for example [US33 (#180)](https://github.com/MESW-LES-2627/les-project-group-8/issues/180).
- Story issues carry `**Estimate:** …` text. The
  [iteration 3 backlog](../../../iterations/3/i03.d008-iteration-backlog.md)
  has a typed `Points` column. A story's board `Estimate` is the sum of its
  Tasks, "kept by hand"
  ([`docs/agents/issue-tracker.md`](../../../agents/issue-tracker.md), line 31).
- A story's status is written three times: in its heading in
  `i03.d003-user-stories.md`, in the issue state, and on the board.
- [`i03.d011-acceptance-tests.md`](../../../iterations/3/i03.d011-acceptance-tests.md)
  is a hand-kept AC-to-test map. Playwright test titles already start with AC
  ids (`'57.1 …'`); pytest test names do not.
- The [retrospective template](../../../templates/retrospective.md) allows
  bullets only, at most 5 per heading.
- The product increment is the "Delivered in `iter-3`" table, with no
  MVP-wide progress.
- The repository is public and GitHub Pages is not enabled. Alef is an admin.
- Course rules ([`docs/evaluation.md`](../../../evaluation.md)): the staff
  follow only the permalinks of `CLAIM.md` on the tag, a dead link caps its
  line at 4, and "A wiki page that is not on the tag counts for nothing."

## 3. Decisions

| Q | Decision | Answer |
| :- | :- | :- |
| 1 | Scope | Product vision is handled in another session. Changes apply from iteration 4 on; the iteration 0–3 documents stay frozen on their tags. |
| 2 | What the "situation point" measures | **MVP progress**: stories Done ÷ in-scope MVP stories (Obsolete and Later excluded), per MVP outcome and overall. Each story counts toward one primary MVP outcome. |
| 3 | Where MVP progress lives | A short block at the top of the Product Increment, with the long tables under `<details>` "See more". The claim quotes the overall figure and links to the block. Alef: "A lot of the feedback I received was about having kind of a very succinct summary, where if I wanted to understand more about it, I could be pointed to a more detailed version." |
| 4 | Did not go well → Do differently | One table, one row per problem: problem, evidence, action (or "accept" with a reason), owner. Each action has a stable id `I<N>-DD<k>` with an anchor. |
| 5 | Went well ← previous Do differently | "Went well" opens with a table of the previous `I<N-1>-DD<k>` items: outcome (Done, Partly, Not done) and evidence in the compare. Not-done items stay visible and carry forward with a link to the old id. |
| 6 | One home for estimates | The board's `Estimate` field only. Remove `**Estimate:**` text from story issues (open issues and iteration 3–4 stories) and the `Points` column from the backlog document. |
| 7 | The story's `Estimate` sum | A GitHub Action recomputes it on a schedule and on demand. The "Estimate pending" comment goes away. |
| 8 | One home for acceptance criteria | One file per story in `docs/stories/`; the issue links to it. See [ADR 0013](../../../adr/0013-one-file-per-story-holds-its-acceptance-criteria.md). |
| 9 | AC-to-test traceability | Generated in CI from the JUnit results of the real runs. Tests name their ACs: a pytest marker and Playwright tags. |
| 10 | GitHub Pages | The claim stays the graded entry point; Pages is its visual layer. The site's front page renders `CLAIM.md` itself, each section expanding into the generated views, so claim and site cannot drift. Relative repo links become tag permalinks. A frozen copy per tag (`/iter-4/`) with a version switcher, and an MVP progress trend across tags, parsed from the frozen status headings of each `i0N.d003`. The link check also runs on the built site. |
| 11 | Generated artifacts | Nothing generated is committed: a committed snapshot is itself a stored copy of derived data. On tag push, a workflow generates everything from the tag and its CI results into a GitHub Release `iter-N` (Markdown body plus JSON assets) and Pages `/iter-N/`. The claim shows the MVP % through an SVG badge from that run. Every push to `staging` runs the same generation into `/staging/`, so a broken generator shows before tagging. See [ADR 0014](../../../adr/0014-generated-views-are-published-never-committed.md). |
| 11c | How Pages is deployed | Pushes to a `gh-pages` branch, so `/iter-N/` directories accumulate; an Actions artifact deploy would replace the whole site each time. Each PR's CI writes its matrix and MVP progress to the job summary. No per-PR Pages previews. |
| 12 | What the Pages site shows first | Overview (MVP progress, iteration timeline), traceability explorer (story → AC → test → result), retrospective chain (`I<N>-DD` → next "Went well"), story gallery. Velocity, ADR index and AI-log timeline later. |
| 13 | Site tech | A separate SvelteKit app, `site/`, with `@sveltejs/adapter-static`: the team's existing stack. |
| 14 | Summary first, detail one click away | A house rule for every document, not only claim-linked ones. Alef: "this could be applied more generally I think, so we don't have documents overloading the reader." |
| 14b | Where "summary first" is written, and what changes now | A short writing guide, `docs/writing.md`, linked from `AGENTS.md`, states the rule and its reason: the professor's feedback asked for "a very succinct summary" that points to "a more detailed version", and long documents overload the reader, human or agent. `docs/design.md` (3393 lines), which the staff open, becomes a summary page plus one file per section in `docs/design/` now. Other documents follow the rule when next changed. Alef: "we have to record the reasoning." |
| 15 | Status of stories with no issue | A frozen `status:` in the story file, only for stories that predate story issues. Every other story's status comes from its issue. |
| 16 | Story file shape | `docs/stories/US58.md`, named by id only so a rename never breaks a link. Frontmatter: `id`, `title`, `epic`, `outcome`, `issue`, optional `route` (where to see it on production), optional `amends` and (legacy only) `status`. Body: story sentence, AC table with stable ids, notes. MVP outcomes get stable ids `O1`–`O6` with anchors. All stories US1–US58 are migrated. |
| 17 | CI strictness for traceability | A test naming an unknown or superseded AC, or a story file missing required fields, fails CI. An AC with no automated test is a gap shown in the matrix, with an optional `manual:` reason. The pipeline document lists this as an extra check. |
| 18 | Living documents | Vision, MVP, testing, data model and OpenAPI each become one living file under `docs/`, linked from the claim by tag permalink. Bound documents stay per iteration. The iteration 0–3 copies stay, frozen, with a banner. The vision session writes `docs/vision.md`. See [ADR 0015](../../../adr/0015-living-documents-have-one-file-bound-documents-one-per-iteration.md). |
| 20 | AC text as the test (Gherkin) | Not now: about 50 test files rewritten in the last iteration. AC-id tags plus `steps.py` give most of the benefit. Recorded in [ADR 0014](../../../adr/0014-generated-views-are-published-never-committed.md). |
| 21 | Where test results at a commit come from | Results depend on code, so they are keyed by the git tree hash of what the tests depend on (`backend/`, `frontend/`, `supabase/` and the two test workflow files). Every run that executes tests uploads its JUnit as artifact `junit-<key>`. The publish job reuses a matching artifact and labels the run and commit it came from; only on a miss does it call the test workflows. This avoids a flaky E2E rerun at tag time, which would mean no Release and dead claim links. |
| 22 | Traceability check in PRs | A fifth required status check in the `staging and main` ruleset, filtering paths inside the job as [ADR 0007](../../../adr/0007-required-checks-filter-paths-inside-the-job.md) does. |
| 23 | Version switcher range | Full views from `iter-4`. Iterations 0–3 appear only as points on the MVP progress trend, each linking to that tag's `CLAIM.md`. |
| 24 | Naming iteration 3's Do-differently items | `I3-DD1`…`I3-DD4` in bullet order, linking to the frozen heading. Anchored ids start with `I4-DD1`. |
| 25 | MVP progress denominator | Stories with an `outcome` that are not Obsolete, Later or labelled `stretch`. A second line plots the story count, so a drop reads as scope growth, not regression. |
| 25b | Representing work faithfully | A story-count % alone misleads: stories differ in size, technical work is invisible, scope moves, and iteration 3 and 4 points are different scales. Three views, each in its own labelled unit, and no number without its denominator: (1) an MVP burn-up across tags in stories, with the headline written "N of M stories"; (2) an iteration panel in points from iteration 3 on (counts before): planned (on the project before the iteration started, by project-item `createdAt`) vs done, items added mid-iteration apart, split into value (stories), enabling (Tasks outside a story) and bugs, carry-over listed, and no velocity comparison across iterations; (3) an in-iteration flow chart of points closed per day, by `closedAt`. All derived from GitHub and the story files. |
| 26 | Story status | Derived, never typed. Closed as completed: Done. Closed as not planned: Obsolete. Open and on the current iteration's project: In progress or Next, by its `Status`. Open and on no open iteration project, or labelled `stretch`: Later. Stories with no issue keep their frozen `status:` (Q15). |
| 27 | Iteration backlog | Generated from the iteration's project: story, epic, estimate, assignee, blocked-by (GitHub's issue relationships) and outcome. Only the sprint goal stays hand-written in `iNN.d008-iteration-backlog.md`, which links to the generated view. The "Estimate rationale" column is dropped; a rationale, if needed, goes in the Task issue. |
| 28 | "Delivered in `iter-N`" | Generated: story, outcome and status derived; GIF from the story gallery by id; `route:` from the story file; known debt from open `debt`-labelled sub-issues of the story. Only the review verdict ("accept", "accept with debt", "a different product") stays hand-written. |

## 4. Next step

Alef runs `/to-tickets` on this record. Each ticket is then implemented in a
fresh session started with `/implement <ticket>`.

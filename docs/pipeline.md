# Pipeline

## Summary

A change reaches `staging` or `main` only through a pull request with one approval and five passing required checks (`test`, `verify`, `e2e`, `lychee`, `traceability`), and nobody can bypass them. Each merge to `staging` deploys the staging environment; a promotion pull request takes `staging` to `main` and production, and the `iter-N` tag marks that merge commit. On each push to `staging` and each tag, `publish.yml` publishes the generated views and the site.

How a change is checked and how it reaches staging and production. This is a
living document: update it in the same PR that changes a workflow or the
Render Blueprint, and whenever the branch rules change.

| Environment | Frontend (Cloudflare Workers) | Backend (Render) |
| --- | --- | --- |
| Production | <https://les-frontend.les-h.workers.dev> | <https://les-backend-ocd4.onrender.com> |
| Staging | <https://les-frontend-staging.les-h.workers.dev> | <https://les-backend-staging.onrender.com> |

## Workflows

Every workflow in [`.github/workflows/`](../.github/workflows/). Feature PRs
target `staging`; `staging` is promoted to `main` by a PR (see
[Deployment](#deployment)).

| File | Trigger | What it runs | Blocks a merge |
| --- | --- | --- | --- |
| [`backend-ci.yml`](../.github/workflows/backend-ci.yml) | Every PR; push to `main` or `staging` changing `backend/` or the workflow; manual; called by `publish.yml` | pytest with line and branch coverage (`test` job) | Yes: required check `test` |
| [`frontend-ci.yml`](../.github/workflows/frontend-ci.yml) | Every PR; push to `main` or `staging` changing `frontend/` or the workflow; manual | Type-check, Vitest with coverage, build (`verify` job) | Yes: required check `verify` |
| [`e2e.yml`](../.github/workflows/e2e.yml) | Every PR; manual; called by `publish.yml` | Playwright against a throwaway local Supabase ([ADR 0005](adr/0005-e2e-tests-use-a-throwaway-local-supabase.md)) (`e2e` job) | Yes: required check `e2e` |
| [`docs-links.yml`](../.github/workflows/docs-links.yml) | Every PR; manual | lychee over every Markdown file, offline (`lychee` job) | Yes: required check `lychee` |
| [`traceability.yml`](../.github/workflows/traceability.yml) | Every PR; push to `main` or `staging`; manual | The AC-to-test matrix in the run's summary, failing on a test that names an unknown or superseded AC ([Extra checks](#extra-checks)) (`traceability` job) | Yes: required check `traceability` |
| [`publish.yml`](../.github/workflows/publish.yml) | Push to `staging`; push of an `iter-*` tag; manual on one of those refs | The [generated views](#generated-views) and the [site](#the-site) to GitHub Pages, and for a tag the GitHub Release (`find` and `publish` jobs; calls Backend CI and E2E on a miss) | No (runs after merge or tag) |
| [`site-ci.yml`](../.github/workflows/site-ci.yml) | Every PR; push to `staging` changing `site/` or the workflow; manual | Prettier, type-check, Vitest and build of the [Pages site](#the-site) (`changes` and `site` jobs) | No |
| [`screenshots.yml`](../.github/workflows/screenshots.yml) | PR changing `frontend/`, `site/` or the workflow; manual (site only) | Before and after screenshots of each changed screen and site page, in a PR comment | No, by design |
| [`stories.yml`](../.github/workflows/stories.yml) | Push to `staging`; manual | One GIF and one still (its last frame) per user story, published to the `screenshots` branch | No (runs after merge) |
| [`deploy-staging.yml`](../.github/workflows/deploy-staging.yml) | Push to `staging` changing `frontend/` or the workflow; manual | Builds and deploys the staging frontend | No (runs after merge) |
| [`deploy.yml`](../.github/workflows/deploy.yml) | Push to `main` changing `frontend/` or the workflow; manual | Builds and deploys the production frontend | No (runs after merge) |
| [`link-closing-issues.yml`](../.github/workflows/link-closing-issues.yml) | PR into any branch but `main` opened, edited, reopened or merged | Links the issues the PR body closes, and closes them once its commits are in `staging` ([ADR 0006](adr/0006-stories-close-on-merge-into-staging.md)) | No |
| [`board-in-review.yml`](../.github/workflows/board-in-review.yml) | PR into any branch but `main` opened, edited, reopened, synchronized or ready for review; hourly; manual | Requests the reviewers in [`.github/reviewers.txt`](../.github/reviewers.txt) except the author, and sets `In review` on issues the PR body closes when they are still `To do` or `In progress` ([Issue tracker](agents/issue-tracker.md)) | No |
| [`close-epic.yml`](../.github/workflows/close-epic.yml) | Issue closed; called by `link-closing-issues.yml` | Closes an epic once all its stories are closed | No |
| [`pr-labels.yml`](../.github/workflows/pr-labels.yml) | PR into any branch opened, edited, synchronized or reopened | Sets a kind label when the PR has none (failing when it still has none) and adds area labels from changed paths ([PR labels](agents/pr-labels.md)) (`kind` and `area` jobs) | No |
| [`story-estimates.yml`](../.github/workflows/story-estimates.yml) | Daily at 05:17 UTC; manual (`dry_run` input); PR changing the script, its test or the workflow | Runs the summing test, then sets each story's `Estimate` on the open iteration board to the sum of its Tasks ([Issue tracker](agents/issue-tracker.md)); PR runs only test | No |

A PR into `staging` or `main` merges only once the five required checks pass and
the PR is approved (see [Ruleset](#ruleset)).

Backend CI, Frontend CI, E2E, Traceability and Site CI run on every PR but filter paths inside the
job: a small `changes` job decides, and a real job that has nothing to check
is skipped, which GitHub reports as success. A workflow skipped by `paths:`
would leave a required check pending forever
([ADR 0007](adr/0007-required-checks-filter-paths-inside-the-job.md)).

## Extra checks

Besides the tests, CI does the following.

- **Type-check.** `pnpm check` (svelte-check) in
  [`frontend-ci.yml`](../.github/workflows/frontend-ci.yml) and
  [`site-ci.yml`](../.github/workflows/site-ci.yml), before the tests.
- **Formatting.** `pnpm lint` (`prettier --check`) in
  [`site-ci.yml`](../.github/workflows/site-ci.yml).
- **Coverage reports.** [`backend-ci.yml`](../.github/workflows/backend-ci.yml)
  and [`frontend-ci.yml`](../.github/workflows/frontend-ci.yml) write a line
  and branch coverage table to the run's summary and upload the HTML report as
  an artifact (`backend-coverage-html`, `frontend-coverage-html`). Report
  only: no threshold fails the run.
- **JUnit results by key.** [`backend-ci.yml`](../.github/workflows/backend-ci.yml)
  uploads its JUnit XML as artifact `junit-<key>-backend`, and
  [`e2e.yml`](../.github/workflows/e2e.yml) as `junit-<key>-e2e`, kept 90
  days. The key, from [`scripts/test-key.sh`](../scripts/test-key.sh), is the
  git tree hash of what the tests depend on, so a docs-only commit keeps it.
  Both suites require every acceptance test to name the acceptance criteria it
  checks, or to say why it checks none. In the backend, each test under an
  `acceptance/` directory has the pytest marker `ac` or `no_ac` with a reason
  ([`backend/tests/ac_markers.py`](../backend/tests/ac_markers.py)), or
  collection fails. In the E2E suite, each test in a spec that imports
  [`frontend/e2e/ac-tags.ts`](../frontend/e2e/ac-tags.ts) starts its title with
  its AC ids and has one Playwright tag `@ac:<id>` per id, or has the
  annotation `{ type: 'no-ac', description: '<reason>' }`; a test with
  neither, or with both, fails. In both XMLs each id is an `ac` property of the
  test; an E2E `no-ac` reason is a `no-ac` property.
- **AC-to-test matrix.** [`traceability.yml`](../.github/workflows/traceability.yml)
  runs [`scripts/traceability.py`](../scripts/traceability.py) and writes its
  matrix (story, AC, tests, result) and its gaps to the run's summary. It reads
  the [story files](stories/README.md), the AC ids the tests name, and the
  `junit-<key>-backend` and `junit-<key>-e2e` artifacts of the commit's key
  when they exist. It never waits for them: a suite with no artifact yet shows
  its tests as "no result yet", and a rerun picks the results up. The summary
  names the run and commit each suite's results came from. It fails when a test
  names an unknown or superseded AC, a story file misses a required field, an
  AC id cell is not a valid id, or an AC id belongs to another story or is
  listed twice. An AC with no test is a gap, not a failure; the story file's
  `manual:` field can give the reason it is checked by hand.
  Above the matrix, the summary shows each story's [derived status](#story-status-and-mvp-progress)
  and the MVP progress, overall and per outcome, each as "N of M stories".
- **Docs dead-link check.** [`docs-links.yml`](../.github/workflows/docs-links.yml)
  checks every local link and `#anchor` in every Markdown file. Links to the
  `iter-N` tags resolve to the checkout, so a claim's permalinks are checked
  before the tag exists.
- **Screenshot diffs.** [`screenshots.yml`](../.github/workflows/screenshots.yml)
  captures each screen the PR's showcase specs cover, on the base and on the
  PR, at desktop and mobile width. One PR comment, edited on each push, shows
  before, after and diff images. A visual change never fails it; only a crash
  of the showcase specs does. A PR changing `site/` also captures every site
  page (see [The site](#the-site)) the same way, light and dark, in the same
  comment; each app's jobs skip when the PR does not change it.
- **Story GIFs.** [`stories.yml`](../.github/workflows/stories.yml) records
  each test in `frontend/e2e/*.story.ts` on every push to `staging` and
  rewrites the
  [story gallery](https://github.com/MESW-LES-2627/les-project-group-8/blob/screenshots/stories/README.md)
  on the `screenshots` branch: a GIF and a still, the recording's last frame,
  per story. A failed story is left out and fails the run. So does a still
  that is byte-identical to another story's: each story ends on its own
  outcome, brought into frame by the test's last steps.

## Generated views

[`publish.yml`](../.github/workflows/publish.yml) publishes the views that are
generated, never committed ([ADR 0014](adr/0014-generated-views-are-published-never-committed.md)):
the [Product Increment](#product-increment), the MVP progress, the AC-to-test matrix, the story index, the epic map and
the iteration backlog.

| Ref | Pages directory | Release |
| --- | --- | --- |
| `staging`, on each push | `/staging/`, replaced each time | None |
| Tag `iter-N`, when pushed | `/iter-N/`, frozen | `iter-N`, titled "Iteration N" |

The site is <https://mesw-les-2627.github.io/les-project-group-8/>. Pages
serves the `gh-pages` branch, and each run replaces only its own directory,
so the `/iter-N/` directories accumulate. The first run creates `gh-pages`;
after it, an admin sets Settings > Pages to deploy from the `gh-pages` branch,
`/` (root), once. A manual run publishes the ref it runs on:
`gh workflow run publish.yml --ref iter-N`. Any other ref fails.

1. **`find`** picks the directory and computes the [test results key](#extra-checks).
   For each suite it looks for a `junit-<key>-<suite>` artifact whose
   uploading job passed (`test` for backend, `e2e` for E2E), with
   [`scripts/junit-artifacts.sh`](../scripts/junit-artifacts.sh) `--passed`:
   a failed job uploads its XML too, so its results are not reused. Results
   reused from a PR run name their commit "PR head `<sha>`".
2. **`backend`** and **`e2e`** run only for a suite with no such artifact:
   they call [`backend-ci.yml`](../.github/workflows/backend-ci.yml) and
   [`e2e.yml`](../.github/workflows/e2e.yml), which have a `workflow_call`
   trigger for this. Reusing a passed run avoids a flaky E2E rerun at tag
   time, which would leave no Release and dead claim links (grilling Q21).
3. **`publish`** runs [`scripts/traceability.py`](../scripts/traceability.py)
   with `--json` on the reused results, or on the results the called suites
   uploaded in this run, even if they failed. It fails, publishing nothing,
   when the generator reports errors. Then
   [`scripts/product_increment.py`](../scripts/product_increment.py) writes the
   [Product Increment](#product-increment), and
   [`scripts/iteration_backlog.py`](../scripts/iteration_backlog.py) reads the
   board through `PROJECT_TOKEN`: on tag `iter-N`, the board "Group 8 —
   Iteration N"; on `staging`, a manual run (`workflow_dispatch`) or a tag
   with no iteration folder, the open board. With no `PROJECT_TOKEN`, or when
   the board read fails, there is no backlog: the read warns, and the other
   views still publish. Then
   [`scripts/publish_views.py`](../scripts/publish_views.py) writes the
   directory and the job pushes it to `gh-pages`. On a tag, it creates the
   Release, or replaces the body and assets of an existing one that this
   workflow wrote. It fails rather than replace a Release whose body does not
   start with "Generated from", such as the hand-written `iter-1` to `iter-3`
   ones. A tag with no `docs/iterations/N/` folder, such as a test tag
   `iter-99`, gets a draft Release: not public, and never Latest.

Each directory holds:

| File | Content |
| --- | --- |
| `views.md` | The Release body: the ref, commit and run it came from, for a tag the claim and the compare link from the previous iteration, each suite's results run and commit, then the Product Increment, the matrix with each story's status (the MVP progress instead when there is no Product Increment), the story index and the epic map, then `backlog.md`. |
| `traceability.json` | The [JSON output](#the-json-output). Also a Release asset. |
| `badge.svg` | MVP progress, "N of M stories" or "not available". Also a Release asset. The claim embeds it from Pages ([evaluation](evaluation.md#rules-that-cap-scores)). |
| `increment.md` | The [Product Increment](#product-increment): the MVP progress block, then "Delivered in `<ref>`". |
| `increment.json` | The same as JSON: `ref`, `progress` (as in [the JSON output](#the-json-output)), `board` (`title`, `url`), `gallery`, `gifs` (`sha`, `ids`, `stills`: the `screenshots` commit read, the story ids with a GIF there and those with a still, or `null`) and `delivered[]`, each with `id`, `title`, `issue`, `outcome`, `status`, `route`, `gif` and `debt[]` (`number`, `title`); `delivered` is `null` when the board could not be read. Also a Release asset. |
| `backlog.md`, `backlog.json` | The iteration backlog (grilling Q27): one row per story on the board, with its epic (the parent issue), board Estimate, assignees, open blocked-by issues and outcome (from its story file); then a technical-work table of the Tasks and Bugs with no parent story, with their type, Estimate, assignees and open blockers (grilling Q25b). Also Release assets. |
| `iterations.json` | The data of the site's [iteration panel](#the-site), from [`scripts/iteration_panel.py`](../scripts/iteration_panel.py). |
| `index.html` | The [site](#the-site)'s front page; its `_app/` and `__data.json` sit next to it. |

The `gh-pages` root holds `versions.json`, the list of published directories
the version switcher reads, and an `index.html` that redirects to `/staging/`.
The publish job rewrites both on each run.

### Product Increment

[`scripts/product_increment.py`](../scripts/product_increment.py) generates the
Product Increment (grilling Q3, Q28). It opens with a short block, the MVP
progress overall and per outcome as "N of M stories". Under a `<details>`
"See more" comes the "Delivered in `<ref>`" table, one row per story issue on
the iteration's board: for tag `iter-N` the "Group 8 — Iteration N" board,
otherwise the open one with the highest number. A story whose derived status
is `Obsolete` was dropped, so it has no row even while its issue stays on the
board. Each row has:

| Column | From |
| --- | --- |
| Story | The story file at the ref and its issue. |
| Outcome, Status | The story file's `outcome` and the [derived status](#story-status-and-mvp-progress). |
| Where to see it | The story file's `route`. |
| GIF | The [story gallery](https://github.com/MESW-LES-2627/les-project-group-8/blob/screenshots/stories/README.md), by story id, pinned to the `screenshots` commit it was read at. |
| Known debt | The story issue's open sub-issues labelled `debt` ([when to use it](agents/issue-tracker.md#known-debt)). |

It reads the board, the sub-issues and the gallery through `gh` with
`PROJECT_TOKEN`. Without the token, or when GitHub cannot be read, the table
says it is not available; the block still shows. Status is derived against the
open board, so a tag republished after its board closed shows its still-open
stories as `Later`.

Only the review verdict is hand-written: one of "accept", "accept with debt" or
"a different product" ([evaluation](evaluation.md#6-product-increment-bound)),
with its reason, in the "Product Increment" section of
`docs/iterations/N/CLAIM.md`. That section embeds the badge, which quotes the
overall figure, and links it to the Release's "Product Increment" heading,
`https://github.com/MESW-LES-2627/les-project-group-8/releases/tag/iter-N#product-increment`,
where the block and the generated table render. It repeats nothing the table
holds.

### GitHub snapshot

The publish job writes `snapshot.json` next to the other views
([`scripts/github_snapshot.py`](../scripts/github_snapshot.py), ADR 0017), so
the site shows GitHub's state without sending the reader there. Its window
runs from the previous tag's commit (`iter-(N-1)` on tag `iter-N`, the last
tag on `staging`) to the published commit. It holds: `pulls` and `issues`
created or closed in the window (each pull request with its approvers other
than the author), `board` (the iteration's board items with Status, Estimate
and assignees), `runs` (Actions runs on `staging` and `main` created in the
window), `compare` (the previous tag to this commit, with its commits) and
`rules` (the rules in force on `main` and `staging`). Everything is read with
`github.token`, the board alone with `PROJECT_TOKEN`. A part that cannot be
read is `null`, its reason in `errors`; a snapshot that fails altogether is
missing. Either shows on the site as a gap. A tag's snapshot is taken at its
first publish; a rerun copies it back from `gh-pages`, so it never changes.
The format is typed in [`site/src/lib/snapshot.ts`](../site/src/lib/snapshot.ts)
(`version: 1`); read it through `view('snapshot.json')`.

### The site

[`site/`](../site/) is a SvelteKit app with `@sveltejs/adapter-static`, the
claim's visual layer (grilling Q10, Q13). The publish job builds it into each
directory after the views, so its front page and the views come from the same
ref.

- **Look.** The site wears the product's look: its fonts and colour tokens
  come from [`frontend/src/tokens.css`](../frontend/src/tokens.css), which
  `frontend/src/app.css` imports too, so the two cannot drift; a unit test
  (`site/src/lib/tokens.test.ts`) fails on a colour written in the site
  itself. The tokens are dark on `:root` and light on `html.light`; a script
  in `site/src/app.html` sets `light` from `prefers-color-scheme`, so the site
  follows the reader's system. Every page renders inside the shell:
  `SiteHeader.svelte` (logo, version switcher, page links) and `site.css`
  (base styles, `.wrap` page width, `.label` mono label), both in
  `site/src/lib/`.
- **Front page.** First a hero
  ([`Hero.svelte`](../site/src/lib/Hero.svelte)): the core user journey as
  one recording, the story `JOURNEY` in
  [`hero.ts`](../site/src/lib/hero.ts) (US31, which walks the
  [MVP path](mvp.md#core-user-journey-mvp-path) on camera), with the story
  gallery's playback rules; MVP progress from `traceability.json`'s
  `progress`, the badge's own data; and the production and staging links,
  read from the claim's lines that start with "Production" and "Staging".
  A missing one shows as a gap. Then a ledger of the grading sheet's lines (ADR 0017): the ten
  lines of [evaluation](evaluation.md#the-ten-lines) in sheet order, plus
  Product Delivery when the claim has that section (the Finale). The lines
  are `LINES` in [`site/src/lib/lines.ts`](../site/src/lib/lines.ts), each
  with the claim heading that holds its evidence and the site pages that
  drill into it; a unit test fails when they stop matching the sheet. The
  claim is `docs/iterations/N/CLAIM.md` on tag `iter-N`, the highest N's on
  `staging`. Each closed row shows a sentence, a figure and a small visual
  ([`glance.ts`](../site/src/lib/glance.ts)): from `traceability.json` for
  Product Vision (MVP outcomes), User Stories (stories Done) and Acceptance
  Tests (criteria of Done stories with a test), from the iteration's
  `ai-log/` for AI critique, and otherwise the claim section's first sentence
  and its links. A row opens in place (a native `<details>`, so by keyboard
  too) to its claim section, so the evidence links are the claim's own, never
  typed in the site. Each relative link becomes a permalink to the tag, or on
  `staging` to the commit; images point at the raw file. A claim section with
  a generated view ends in a "See the generated view" block that expands into
  it: User Stories into the story index and the epic map, Acceptance Tests
  into the matrix, Product Increment into the Product Increment (the MVP
  progress when there is none); the mapping is `VIEWS_FOR` in
  [`site/src/lib/claim.ts`](../site/src/lib/claim.ts). A line with no claim
  section shows as a gap; a claim section with no line is listed under the
  ledger. No score or band is shown. The claim's headings and its "Start
  here" link to the site come from the
  [claim template](templates/claim.md). The page links `views.md`,
  `traceability.json`, `increment.md` and `backlog.md` when they were
  generated.
- **Line pages.** A line's page is `lines/<key>/`, built on one template,
  [`LinePage.svelte`](../site/src/lib/LinePage.svelte) (grilling decision 22):
  crumbs, the line's number and title, a summary box, figures, the line's main
  visual, its gaps (each said plainly, as a `.pill.gap` count), the links of
  the line's claim section (so they match the claim, never typed in the site),
  and a "generated from" bar. Its loader calls `lineClaim(key)` in
  [`line.server.ts`](../site/src/lib/line.server.ts) for the line and its
  claim section. To add one: create `site/src/routes/lines/<key>/` with a
  `+page.server.ts` returning `lineClaim('<key>')` plus the line's data, and a
  `+page.svelte` that fills `LinePage`; then point the line's `pages` in
  `LINES` at `/lines/<key>`, which links it from the home row, and replace the
  old page it supersedes with a redirect.
- **Acceptance Tests** (`lines/acceptance/`). From `traceability.json`
  ([`coverage`](../site/src/lib/traceability.ts)): the share of live ACs of
  Done stories with a test (the home row's figure), the distinct tests passed,
  and a heat grid of stories coloured by the share of their live ACs with a
  test. A cell opens its story below, where each AC shows its tests as a count
  per suite that expands to the test ids, each linking its source file at the
  tag or commit and its suite's run; an AC with no test shows its `manual:`
  reason, if any, and a gap. The live ACs of Done stories with no test are
  the page's gaps. `traceability/`, the old explorer (grilling Q12), now
  redirects here.
- **Repository health** (`lines/repository/`). From the
  [GitHub snapshot](#github-snapshot) ([`health`](../site/src/lib/snapshot.ts)):
  the pull requests merged in the window, how many someone other than the
  author approved, their authors, and the issues closed; then a bar per day of
  merges, each opening that day's pull requests below with author, base,
  dates and approvers, and a secondary "GitHub ↗" link. Merged pull requests
  with no approval, a part the snapshot could not read, or no snapshot at all
  are the page's gaps.
- **Staging/Production server** (`lines/environments/`). Production and
  staging, each with its URL from the claim's links (as the home hero reads
  them), the branch it deploys from (`main` and `staging`), the deploy
  workflows a push to that branch runs (a job named `deploy`), the Render
  services in [`render.yaml`](../render.yaml) on that branch, its latest
  deploy run and the approvals and required checks a merge into it needs, both
  from the [GitHub snapshot](#github-snapshot); then the four steps by which a
  tag reaches production ([`pipeline.ts`](../site/src/lib/pipeline.ts)). A
  missing URL, deploy workflow or Render service, a red latest deploy, or no
  snapshot are the page's gaps.
- **CI/CD** (`lines/ci/`). Every workflow in `.github/workflows/` at the build,
  with its triggers and, from the snapshot, its runs on `staging` and `main`
  (a strip of the latest twelve that opens into the list); the required
  status checks of the snapshot's branch rules, each with the pull-request
  workflow whose job it is; and the share of runs that passed. A required
  check no workflow runs, a workflow whose latest run failed, or no snapshot
  are the page's gaps. Neither page calls GitHub at build time.
- **User Stories** (`lines/stories/`). The stories in this increment: the
  issues on the [GitHub snapshot](#github-snapshot)'s board titled
  `USn: title` (a story's Tasks and the epics are left out), each with its
  assignees and `Estimate` from the board, its MVP `outcome` from
  `traceability.json`, and its live ACs linking the Acceptance Tests page
  ([`stories.ts`](../site/src/lib/stories.ts)). Stories closed as not planned
  are counted, not listed. Then the velocity per iteration from
  `iterations.json`: done of committed, in points from iteration 3 and in
  items before, each unit scaled on its own because they do not compare;
  iteration 0, with no board, shows as "no board". Iterations 0 to the one
  before last link their claims on their tags; no `/iter-1/` to `/iter-3/` is
  built (grilling decision 20). A story missing an assignee, an estimate, an
  outcome or ACs, a missing board or snapshot, or no `iterations.json` are the
  page's gaps. The Iterations page links here and keeps each iteration's
  detail.
- **Product Vision** (`lines/vision/`). From the vision and MVP documents
  the claim's Product Vision section links, read at the tag
  ([`vision.ts`](../site/src/lib/vision.ts)): the vision board's fields (the
  `###` blocks of `## Product Vision Board`, without the template's prompts),
  its `## Non-goals`, and the list under the MVP's `## MVP Outcomes`, each
  linking its rendered document. A board field of the
  [template](templates/product-vision-board.md) that is missing, a missing
  non-goals section, or an unlinked document is a gap. Then the ADR index:
  every `docs/adr/` file at the tag with its title and status, from its
  frontmatter `status:`, else a `> Superseded by ADR N` or `> Partly
  superseded by ADR N` banner, else accepted; a superseded ADR links the one
  that superseded it.
- **Unit Tests** (`lines/unit/`). From the first Markdown file the claim's
  Unit Tests section links, the testing document
  ([`testingReport`](../site/src/lib/unit.ts)): its `## Testing policy` and its
  `### Coverage` metrics report, rendered side by side, with figures from the
  coverage tables (branch coverage of the domain services, weighted by
  branches, and of each suite). Its gaps are the policy's "Known gaps" line,
  one per issue, and every file the report shows at 0% of lines. Tests per
  pull request are a stated gap until a snapshot lists them; the page links
  the compare from the previous tag instead.
- **Product Increment** (`lines/increment/`). The MVP progress, the stories
  delivered, how many have a recording and the known debt, as figures; then
  the MVP burn-up; then one card per row of `increment.json`'s `delivered`
  (so a dropped story is not there), with its status, outcome, issue, route,
  known debt and recording. A delivered story without a recording is a gap.
  `progress/` and `gallery/` now redirect here.
- **AI critique** (`lines/ai/`). The group's disclosure, the
  `iNN.d010-ai-critique.md` the claim's AI critique section links: its
  summary, and its "Key human decision" and "A concrete miss" sections in
  full, each linking its section of the rendered disclosure. Below, the
  AI-log timeline: every raw entry of the claim's iteration
  ([`docs/ai-log.md`](ai-log.md)), oldest first by file name, each opening as
  a rendered page and tagged when it records a human decision or a miss
  ([`ailog.ts`](../site/src/lib/ailog.ts)). Gaps: no disclosure, no summary,
  a missing section, or a miss that links no commit or pull request. No score
  is shown.
- **MVP burn-up** ([`Burnup.svelte`](../site/src/lib/Burnup.svelte)). It plots, per tag, the stories Done and the
  stories in scope, the denominator, so a drop reads as scope growth (grilling
  Q25, Q25b). Its headline is this ref's MVP progress, "N of M stories".
  Iterations 0 to 3 are points only, parsed from the `### USn: title — Status`
  headings of each tag's `i0N.d003-user-stories.md`, with the same scope rule:
  those documents predate `outcome`, so each story's `outcome` comes from
  today's `docs/stories/USn.md` by id, and `stretch`, a GitHub label, is not
  applied; a tag without such headings, like `iter-0`, is skipped. The site
  and publish workflows fetch the `iter-*` tags for this. From `iter-4` on,
  each point is that directory's `traceability.json`, read at view time from
  `versions.json` like the switcher; each tag is fetched on its own, and one
  that fails reads "not available" while the others still plot. A tag's row
  reads like the headline. Each point links its tag's `CLAIM.md`. The parser is
  [`site/src/lib/burnup.ts`](../site/src/lib/burnup.ts); the frozen points come
  from [`burnup.server.ts`](../site/src/lib/burnup.server.ts).
- **Iterations page** (`iterations/`). Per iteration, each in its own
  section (grilling Q25b, views 2 and 3): done of planned, the items added
  mid-iteration apart, each split into value (stories), enabling (issue type
  Task outside a story), bugs (issue type Bug) and unclassified (any other
  issue that is no story or epic); the items dropped; the carry-over; and a
  flow chart of what was closed per day, by `closedAt`. From iteration 3 on
  the figures are points, the board's `Estimate`, so iteration 3 and 4 points
  are different scales and no figure compares iterations; each cell says how
  many items have no `Estimate`. Iterations 1 and 2 (boards #22 and #24) had
  no Estimates, so their panel counts items.
  - **Start date.** An iteration's start is the line `Start: YYYY-MM-DD` in
    its backlog doc, `docs/iterations/N/iNN.d008-iteration-backlog.md`,
    written by hand at planning: the last day of planning. An item is
    planned when it was on the board (project-item `createdAt`) by the end
    of that day, UTC; later items are added mid-iteration. A backlog doc
    without the line shows no planned/added split, never a guessed one.
  - **End.** An iteration ends when its board is closed. An item is done
    when closed as completed before that. An item closed as not planned or
    duplicate before that stays in its group, is never done, and is listed
    as dropped; one closed later carries over, like an open one.
  - **Flow.** It runs from the board's creation day (or an earlier day a
    counted item was closed) to the board's close, or today while open, so
    its total equals done.

  A Task under a story is never counted on its own. On tag `iter-N` the page
  shows iterations 1 to N, with the start dates of that tag's backlog docs.
  [`scripts/iteration_panel.py`](../scripts/iteration_panel.py) reads the
  boards through `PROJECT_TOKEN`; when it cannot, it warns and the page says
  the panel is not available.
- **Documents** (`docs/<repo path without .md>/`, ADR 0017). Every Markdown
  file the claim links, relative or as a `blob` link at any ref, every ADR in
  `docs/adr/`, and every raw AI-log entry of the claim's iteration, gets a page
  built from the checkout being published: the tag, or on `staging` the
  commit. A frontmatter block (an ADR's `status:`) is left out. The page opens with the document's `## Summary`
  ([format](writing.md#deliverables-the-executive-summary)), or a gap when it
  has none; every other `##` section starts collapsed, and a link to a
  section or a heading inside one opens it. A contents list follows the
  reader on a wide screen and sits above the document on a phone. Tables
  sort by any column, fenced code is highlighted at build time
  (highlight.js), relative links become permalinks as on the front page, and
  one "source on `ref`" link leads to the file on GitHub. House components
  replace plain Markdown: story ids (`US12`), issue and PR numbers (`#179`),
  retrospective items (`I3-DD2`), ADR references (`ADR 0003`) and repo paths
  in code become chips that open the referenced document's page in the site
  when it has one, else the file at the ref (issues and PRs open on GitHub);
  GitHub alerts (`> [!NOTE]`) render as styled boxes; a table cell or
  paragraph holding only a list of more than three test ids collapses to its
  count; and an SVG diagram, shown as an image or linked from a paragraph,
  appears inline and opens full screen to zoom. The renderer is
  `renderDocument` in [`site/src/lib/document.ts`](../site/src/lib/document.ts),
  the one Markdown-to-page pipeline; `claimDocuments` lists the documents and
  `documentRoute` gives a document's page.
- **API reference** (`api/<repo path without .yaml>/`, ADR 0017). Every
  OpenAPI file (`*openapi*.yaml`) the claim links gets a page built from the
  same checkout: the API's title, version, description and servers, then each
  endpoint with its method, path, parameters, request body and responses,
  every `$ref` resolved into nested fields, and the same "source on `ref`"
  link. It is parsed at build time (the `yaml` package) and laid out in the
  site's tokens, not a third-party viewer.
  [`site/src/lib/openapi.ts`](../site/src/lib/openapi.ts) has
  `apiReference`, `claimApis` and `apiRoute`.
- **Version switcher.** It lists `/staging/` and each `/iter-N/` from `iter-4`
  on (grilling Q23), read from `versions.json` at view time, so a frozen
  directory still lists later tags.
- **Sprint Retrospective** (`lines/retrospective/`, grilling Q12). The
  retrospective chain: every `I<N>-DD<k>` action in a retrospective's "Do
  differently" table, and every previous action its "What went well" table
  rates ([format](templates/retrospective.md)), grouped by iteration, with its
  Problem, Evidence and Owner, its outcome linked to that row's table in
  iteration N+1, and its change: the `iter-N...iter-(N+1)` compare, up to this
  build's commit while N+1 is the latest retrospective's iteration. A field the
  retrospective does not record (iteration 3 wrote its actions as bullets)
  shows as "not recorded" and is a gap, as are the previous iteration's
  unrated actions and a latest retrospective with no `**Next action:**`. The
  summary names the latest real next action. A carried-forward action links
  back to its old id. `retrospectives/`, the old chain, redirects here. The
  parser is [`site/src/lib/retro.ts`](../site/src/lib/retro.ts).
- **Story recordings** (grilling Q12). Each delivered story's recording from
  the `screenshots` branch the [Stories workflow](../.github/workflows/stories.yml)
  writes, as `scripts/product_increment.py` read it into `increment.json`'s
  `gifs`. A card shows the recording's still, its last frame, and plays the GIF on hover, on
  tap and while in view; under `prefers-reduced-motion` only a click plays it
  ([`StoryRecording.svelte`](../site/src/lib/StoryRecording.svelte), which
  every page showing a recording uses). A recording from a gallery without
  stills shows a play button instead. A story without a GIF is listed with
  none; when the gallery could not be read, no recordings show.
- **Link check.** lychee checks the built directory before the push, offline:
  the site's own files and anchors, and the repo's `blob`, `raw` and `tree`
  links remapped to the checkout being published. Those are the claim's
  permalinks to the tag or commit, the views' links to `staging` or `iter-N`,
  and the claim's own absolute `iter-N` links, which
  [Docs links](../.github/workflows/docs-links.yml) remaps the same way. A
  dead link fails the run and nothing is published. It leaves unchecked:
  - issue, pull request, Actions run, compare and board URLs, and other
    external links;
  - repo links pinned to another commit;
  - the version switcher's links and the burn-up's points from `iter-4` on,
    which the browser builds from `versions.json`;
  - links inside raw HTML in the claim, which the site does not rewrite.

Build it locally from `site/` with `pnpm install` and `pnpm build`. Without
the `SITE_*` variables the publish job sets, it renders this checkout's latest
claim with no generated views. A new page is one folder under
`site/src/routes/`: the root layout adds the version switcher and the page
styles, and [`site/src/lib/env.ts`](../site/src/lib/env.ts) reads the
`SITE_*` variables.

`pnpm screenshots` builds the site from the views pinned in `site/e2e/views/`
(copies of `staging`'s) and captures every page in `build/` at desktop and
mobile width, light and dark (`prefers-color-scheme` emulation), into
`site/showcase/`. It emulates reduced motion, so recordings stay on their
stills, and serves every still from `site/e2e/views/still.png`, so captures
need no network. [`screenshots.yml`](../.github/workflows/screenshots.yml)
runs it on the base and the PR. A new route is captured with no edit; an
interactive state, such as an expanded section, needs its own capture in
`site/e2e/screens.showcase.ts`. Refresh the pinned views when a page needs
fields they lack.

## Ruleset

The [`staging and main` ruleset](https://github.com/MESW-LES-2627/les-project-group-8/rules/28493042)
targets `staging` and `main`. A change reaches a targeted branch only through a
pull request that has:

- at least 1 approval from someone other than the PR's author;
- the required checks `test` (Backend CI), `verify` (Frontend CI), `e2e`
  (E2E), `lychee` (Docs links) and `traceability` (Traceability) passing,
  each from GitHub Actions.

The bypass list is empty, so admins follow the same rules. Nobody can push
to a targeted branch directly. GitHub reports a job skipped by its `changes`
filter as success, so a docs-only PR merges once approved. All three merge
methods are allowed. The promotion from `staging` to `main` uses a merge
commit. The PR branch does not have to be up to date with its base.

## Deployment

| Branch or tag | Frontend | Backend |
| --- | --- | --- |
| PR branch | Not deployed. E2E runs the app in CI. | Not deployed |
| `staging` | Worker `les-frontend-staging`, by [`deploy-staging.yml`](../.github/workflows/deploy-staging.yml) | Render `les-backend-staging`, by [`render.yaml`](../render.yaml) |
| `main` | Worker `les-frontend`, by [`deploy.yml`](../.github/workflows/deploy.yml) | Render `les-backend`, by [`render.yaml`](../render.yaml) |
| `iter-N` tag | Tags the promotion's merge commit on `main`, which production runs | Same |

**Frontend.** Both workflows build the SvelteKit app and run `wrangler deploy`
(staging with `--env staging`), using the `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID` secrets. They run only when the push changes
`frontend/` or the workflow; a manual run deploys anyway. Each environment's
settings are in [`frontend/wrangler.jsonc`](../frontend/wrangler.jsonc).

**Backend.** The backend is not deployed by a GitHub Action. Render reads the
Blueprint in [`render.yaml`](../render.yaml): one web service per branch, each
with `autoDeployTrigger: checksPass`. On a push that changes `backend/` (the
`rootDir`), Render waits until the commit's GitHub checks pass, Backend CI
included, then builds and starts the new version. If a check fails, Render
keeps the previous version. Render shows its deploys in its own dashboard, not
in the Actions tab.

**How a tag reaches production.**

1. Feature PRs merge into `staging`. Staging redeploys and is checked there.
2. A PR from `staging` into `main` promotes it, merged with a merge commit.
3. The push to `main` runs `deploy.yml` if `frontend/` changed, and Backend CI
   if `backend/` changed, after which Render deploys `les-backend`.
4. Tag `iter-N` goes on that merge commit on `main`, so the tag is what
   production runs. No manual script deploys anything.

## Story status and MVP progress

[`scripts/traceability.py`](../scripts/traceability.py) derives each story's
status; nobody types it (grilling Q15, Q26). With `--github`, it reads the
story issues and the current iteration's project (the open "Group 8 —
Iteration" project with the highest number) through `gh`, with the
`PROJECT_TOKEN` secret in CI ([board access](agents/issue-tracker.md#board-access-from-workflows-project_token)).
Without that token, a story with an issue shows `Unknown`.

| Story | Status |
| --- | --- |
| Issue closed as completed | `Done` |
| Issue closed as not planned (or as a duplicate) | `Obsolete` |
| Issue open, labelled `stretch` | `Later` |
| Issue open, not on the current iteration's project, or `Not Planned` there | `Later` |
| Issue open, `To do` on the current iteration's project | `Next` |
| Issue open, `In progress`, `In review` or `Done` on it | `In progress` |
| No `issue:` in the story file | its frozen `status:` |

MVP progress is the stories `Done` out of the stories that have an `outcome`
and are not `Obsolete`, `Later` or labelled `stretch` (grilling Q2, Q25), per
outcome and overall. Each figure is written "N of M stories", never a bare
percentage. While a story it would count is `Unknown`, the figure is not
available: the summary says how many stories' issue states could not be read
rather than show a deflated count. An `Obsolete` story's ACs are not gaps.

### The JSON output

`--json <file>` writes what the publish job and the site read:

| Field | Value |
| --- | --- |
| `stories[]` | One per `docs/stories/USn.md`, in id order. |
| `stories[].id`, `.title` | `US58`, `Confirm my email`. |
| `stories[].frontmatter` | The story file's frontmatter as strings (`outcome`, `epic`, `issue`, `route`, `amends`, a legacy `status`), without `manual`. |
| `stories[].status` | The derived status: `Done`, `Obsolete`, `Later`, `Next`, `In progress` or `Unknown`. |
| `stories[].stretch` | `true` when the story's issue is labelled `stretch`. |
| `stories[].acs[]` | `id`, `superseded`, `live` (counted in the matrix), `manual` (the reason, or `null`) and `tests[]`, each with `suite` (`backend` or `e2e`), `name`, `result` (`passed`, `failed`, `skipped` or `no result yet`) and `file`, the test's repo path: from the source for a scanned test, from the JUnit classname for one with a result (pytest runs in `backend/`, Playwright's `testDir` is `e2e`). |
| `progress.available` | `false` when a story in scope is `Unknown`: then `done` undercounts, so show no figure. |
| `progress.overall` | `{"done": N, "total": M, "unknown": U}` for the MVP; `U` is the stories in scope that are `Unknown`. |
| `progress.outcomes` | The same per outcome: `{"O1": {"done": N, "total": M, "unknown": U}, …}`, for the outcomes with a story in scope; an outcome with `U` above 0 has no figure. |
| `gaps[]` | Each live AC with no test: `story`, `ac`, `manual`. |
| `errors[]` | The messages that fail the check. |
| `junit` | Per suite with results: the `key`, `run_id`, `head_sha` and `event` (`pull_request`, `push`, or empty when not given) they came from. |

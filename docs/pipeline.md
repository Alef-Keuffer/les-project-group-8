# Pipeline

How a change is checked and how it reaches staging and production. This is a
living document: update it in the same PR that changes a workflow or the
Render Blueprint, and whenever the branch rules change.

| Environment | Frontend (Cloudflare Workers) | Backend (Render, current) | Backend Worker (Cloudflare) |
| --- | --- | --- | --- |
| Production | <https://les-frontend.les-h.workers.dev> | <https://les-backend-ocd4.onrender.com> | Worker `les-backend` |
| Staging | <https://les-frontend-staging.les-h.workers.dev> | <https://les-backend-staging.onrender.com> | Worker `les-backend-staging` |

## Workflows

Every workflow in [`.github/workflows/`](../.github/workflows/). Feature PRs
target `staging`; `staging` is promoted to `main` by a PR (see
[Deployment](#deployment)).

| File | Trigger | What it runs | Blocks a merge |
| --- | --- | --- | --- |
| [`backend-ci.yml`](../.github/workflows/backend-ci.yml) | Every PR; push to `main` or `staging` changing `backend/` or the workflow; manual | pytest with line and branch coverage (`test` job) | Yes: required check `test` |
| [`frontend-ci.yml`](../.github/workflows/frontend-ci.yml) | Every PR; push to `main` or `staging` changing `frontend/` or the workflow; manual | Type-check, Vitest with coverage, build (`verify` job) | Yes: required check `verify` |
| [`e2e.yml`](../.github/workflows/e2e.yml) | Every PR; manual | Playwright against a throwaway local Supabase ([ADR 0005](adr/0005-e2e-tests-use-a-throwaway-local-supabase.md)) (`e2e` job) | Yes: required check `e2e` |
| [`docs-links.yml`](../.github/workflows/docs-links.yml) | Every PR; manual | lychee over every Markdown file, offline (`lychee` job) | Yes: required check `lychee` |
| [`screenshots.yml`](../.github/workflows/screenshots.yml) | PR changing `frontend/` or the workflow | Before and after screenshots of each changed screen, in a PR comment | No, by design |
| [`stories.yml`](../.github/workflows/stories.yml) | Push to `staging`; manual | One GIF per user story, published to the `screenshots` branch | No (runs after merge) |
| [`deploy-staging.yml`](../.github/workflows/deploy-staging.yml) | Push to `staging` changing `frontend/` or the workflow; manual | Builds and deploys the staging frontend | No (runs after merge) |
| [`deploy.yml`](../.github/workflows/deploy.yml) | Push to `main` changing `frontend/` or the workflow; manual | Builds and deploys the production frontend | No (runs after merge) |
| [`deploy-backend-staging.yml`](../.github/workflows/deploy-backend-staging.yml) | Push to `staging` changing `backend/` or the workflow; manual | Deploys the staging backend Worker with `deploy-worker.sh` | No (runs after merge) |
| [`deploy-backend.yml`](../.github/workflows/deploy-backend.yml) | Push to `main` changing `backend/` or the workflow; manual | Deploys the production backend Worker with `deploy-worker.sh` | No (runs after merge) |
| [`link-closing-issues.yml`](../.github/workflows/link-closing-issues.yml) | PR into any branch but `main` opened, edited, reopened or merged | Links the issues the PR body closes, and closes them once its commits are in `staging` ([ADR 0006](adr/0006-stories-close-on-merge-into-staging.md)) | No |
| [`board-in-review.yml`](../.github/workflows/board-in-review.yml) | PR into any branch but `main` opened, edited, reopened, synchronized or ready for review; hourly; manual | Requests the reviewers in [`.github/reviewers.txt`](../.github/reviewers.txt) except the author, and sets `In review` on issues the PR body closes when they are still `To do` or `In progress` ([Issue tracker](agents/issue-tracker.md)) | No |
| [`close-epic.yml`](../.github/workflows/close-epic.yml) | Issue closed; called by `link-closing-issues.yml` | Closes an epic once all its stories are closed | No |
| [`pr-labels.yml`](../.github/workflows/pr-labels.yml) | PR into any branch opened, edited, synchronized or reopened | Sets a kind label when the PR has none (failing when it still has none) and adds area labels from changed paths ([PR labels](agents/pr-labels.md)) (`kind` and `area` jobs) | No |

A PR into `staging` or `main` merges only once the four required checks pass and
the PR is approved (see [Ruleset](#ruleset)).

Backend CI, Frontend CI and E2E run on every PR but filter paths inside the
job: a small `changes` job decides, and a real job that has nothing to check
is skipped, which GitHub reports as success. A workflow skipped by `paths:`
would leave a required check pending forever
([ADR 0007](adr/0007-required-checks-filter-paths-inside-the-job.md)).

## Extra checks

Besides the tests, CI does the following.

- **Type-check.** `pnpm check` (svelte-check) in
  [`frontend-ci.yml`](../.github/workflows/frontend-ci.yml), before the tests.
- **Coverage reports.** [`backend-ci.yml`](../.github/workflows/backend-ci.yml)
  and [`frontend-ci.yml`](../.github/workflows/frontend-ci.yml) write a line
  and branch coverage table to the run's summary and upload the HTML report as
  an artifact (`backend-coverage-html`, `frontend-coverage-html`). Report
  only: no threshold fails the run.
- **Docs dead-link check.** [`docs-links.yml`](../.github/workflows/docs-links.yml)
  checks every local link and `#anchor` in every Markdown file. Links to the
  `iter-N` tags resolve to the checkout, so a claim's permalinks are checked
  before the tag exists.
- **Screenshot diffs.** [`screenshots.yml`](../.github/workflows/screenshots.yml)
  captures each screen the PR's showcase specs cover, on the base and on the
  PR, at desktop and mobile width. One PR comment, edited on each push, shows
  before, after and diff images. A visual change never fails it; only a crash
  of the showcase specs does.
- **Story GIFs.** [`stories.yml`](../.github/workflows/stories.yml) records
  each test in `frontend/e2e/*.story.ts` on every push to `staging` and
  rewrites the
  [story gallery](https://github.com/MESW-LES-2627/les-project-group-8/blob/screenshots/stories/README.md)
  on the `screenshots` branch. A failed story is left out and fails the run.

## Ruleset

The [`staging and main` ruleset](https://github.com/MESW-LES-2627/les-project-group-8/rules/28493042)
targets `staging` and `main`. A change reaches a targeted branch only through a
pull request that has:

- at least 1 approval from someone other than the PR's author;
- the required checks `test` (Backend CI), `verify` (Frontend CI), `e2e`
  (E2E) and `lychee` (Docs links) passing, each from GitHub Actions.

The bypass list is empty, so admins follow the same rules. Nobody can push
to a targeted branch directly. GitHub reports a job skipped by its `changes`
filter as success, so a docs-only PR merges once approved. All three merge
methods are allowed. The promotion from `staging` to `main` uses a merge
commit. The PR branch does not have to be up to date with its base.

## Deployment

| Branch or tag | Frontend | Backend (Render, current) | Backend Worker (Cloudflare) |
| --- | --- | --- | --- |
| PR branch | Not deployed. E2E runs the app in CI. | Not deployed | Not deployed |
| `staging` | Worker `les-frontend-staging`, by [`deploy-staging.yml`](../.github/workflows/deploy-staging.yml) | Render `les-backend-staging`, by [`render.yaml`](../render.yaml) | Worker `les-backend-staging`, by [`deploy-backend-staging.yml`](../.github/workflows/deploy-backend-staging.yml) |
| `main` | Worker `les-frontend`, by [`deploy.yml`](../.github/workflows/deploy.yml) | Render `les-backend`, by [`render.yaml`](../render.yaml) | Worker `les-backend`, by [`deploy-backend.yml`](../.github/workflows/deploy-backend.yml) |
| `iter-N` tag | Tags the promotion's merge commit on `main`, which production runs | Same | Same |

**Frontend.** Both workflows build the SvelteKit app and run `wrangler deploy`
(staging with `--env staging`), using the `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID` secrets. They run only when the push changes
`frontend/` or the workflow; a manual run deploys anyway. Each environment's
settings are in [`frontend/wrangler.jsonc`](../frontend/wrangler.jsonc).

**Backend (Render, current).** The frontend still points at Render. Render reads
the Blueprint in [`render.yaml`](../render.yaml): one web service per branch,
each with `autoDeployTrigger: checksPass`. On a push that changes `backend/`
(the `rootDir`), Render waits until the commit's GitHub checks pass, Backend CI
included, then builds and starts the new version. If a check fails, Render
keeps the previous version. Render shows its deploys in its own dashboard, not
in the Actions tab.

**Backend Worker (Cloudflare).** The same backend is prepared as Python Workers
in [`backend/wrangler.jsonc`](../backend/wrangler.jsonc) and
[`backend/worker.py`](../backend/worker.py). The two backend deploy workflows
run [`backend/deploy-worker.sh`](../backend/deploy-worker.sh) (staging with
`--env staging`), which stages the Worker files and runs `pywrangler deploy` with
the same `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets as the
frontend. `JWKS_URL` is a public var in `wrangler.jsonc`; `DATABASE_URL` is a
Worker secret set per Worker in the Cloudflare dashboard (or with
`wrangler secret put`), not in GitHub. The Workers are deployed in parallel
with Render; the frontend's `API_URL` stays on Render until the Worker is
verified on staging.

**How a tag reaches production.**

1. Feature PRs merge into `staging`. Staging redeploys and is checked there.
2. A PR from `staging` into `main` promotes it, merged with a merge commit.
3. The push to `main` runs `deploy.yml` if `frontend/` changed,
   `deploy-backend.yml` if `backend/` changed, and Backend CI if `backend/`
   changed, after which Render deploys `les-backend`.
4. Tag `iter-N` goes on that merge commit on `main`, so the tag is what
   production runs. No manual script deploys anything.

## Agent skills

### Issue tracker

Issues live in this repo's GitHub Issues and are managed with the `gh` CLI. Starting a story, Task or Bug: `bash scripts/start-issue.sh <n>` before the first commit, which assigns you and sets the board to `In progress`. When that work is finished: `bash scripts/finish-issue.sh <n>` pushes the branch, opens the pull request, requests reviewers, and sets the board to `In review`. See `docs/agents/issue-tracker.md`.

### Stacked PRs

Creating a branch on a stack, linking a branch or PR into one, or a "stack N": see `docs/agents/stacked-prs.md`.

### Triage labels

The five default triage labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human` and `wontfix`. See `docs/agents/triage-labels.md`.

### PR labels

Every PR gets one kind label from a workflow; issue-only labels (triage, `epic`, `story-task`) never go on PRs. See `docs/agents/pr-labels.md`.

### Domain docs

Before implementing a change or fixing review comments, read [GLOSSARY.md](GLOSSARY.md) and the relevant [ADRs](docs/adr/) on the branch you're changing. If the proposed fix conflicts with an accepted decision, flag the conflict before coding. See [domain guidance](docs/agents/domain.md).

### Backend database access

Follow [ADR 0012](docs/adr/0012-flask-reaches-postgres-directly.md) and [the Psycopg decision](docs/architecture.md#2-raw-sql-with-psycopg-instead-of-supabase-py). Repositories run SQL on the request's connection that `create_app()` injects and never open their own. Do not add RPCs or other database functions for application logic; migrations may still define constraints and triggers for data integrity. Close a race with a SQL guard in the request's transaction, not with a cleanup write after a failure.

### Backend architecture

Before changing backend code, read the [dependency rules](docs/architecture.md#dependency-rules) and follow the nearest sibling feature.

### Visual captures

A PR that ships a UI user story adds its recording to `frontend/e2e/stories.story.ts`. A PR that adds or changes any user-facing route, panel, modal, or collapsed/interactive UI state adds or updates its capture in `frontend/e2e/screens.showcase.ts` so the PR's screenshot diff shows the change (guarding newly introduced triggers with `if (await locator.count())` so the base capture still passes). Site pages are captured automatically from `site/build/` (`site/e2e/screens.showcase.ts`); a site PR adds a capture there only for an interactive state, such as an expanded section.

### Writing docs

Every document opens with a succinct summary, with detail one click away: see [the writing guide](docs/writing.md).

Writing or updating a deliverable (a document the iteration claim links): write or update its `## Summary` section in the same change, as the first `##` section, and leave it for a human to review in the pull request. Never generate summaries at build time. See [the executive summary](docs/writing.md#deliverables-the-executive-summary).

## Course evaluation

Assessing an iteration or preparing for a review: follow `docs/evaluation.md`.

## AI usage log

At the end of a working session where AI was used: write a raw entry per `docs/ai-log.md` and commit it with the work.

## Agent skills

### Issue tracker

Issues live in this repo's GitHub Issues and are managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Stacked PRs

Creating a branch on a stack, linking a branch or PR into one, or a "stack N": see `docs/agents/stacked-prs.md`.

### Triage labels

The five default triage labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human` and `wontfix`. See `docs/agents/triage-labels.md`.

### PR labels

Every PR gets one kind label from a workflow; the triage labels and `epic` never go on PRs. See `docs/agents/pr-labels.md`.

### Domain docs

Single-context: one root `GLOSSARY.md` plus `docs/adr/`. See `docs/agents/domain.md`.

### Backend architecture

Before changing backend code, read the [dependency rules](docs/architecture.md#dependency-rules) and follow the nearest sibling feature.

### Visual captures

A PR that ships a UI user story adds its recording to `frontend/e2e/stories.story.ts`; a PR that adds a user-facing route adds it to `frontend/e2e/screens.showcase.ts`.

## Course evaluation

Assessing an iteration or preparing for a review: follow `docs/evaluation.md`.

## AI usage log

At the end of a working session where AI was used: write a raw entry per `docs/ai-log.md` and commit it with the work.

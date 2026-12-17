# PR labels

Every pull request from a branch in this repo, on any base branch, has exactly one **kind** label and zero or more **area** labels. `.github/workflows/pr-labels.yml` sets them when a PR is opened, edited, synchronized or reopened. A PR from a fork gets a read-only token, so the workflow cannot label it and labels are added by hand.

## Kinds

| When | Label |
| :- | :- |
| The PR closes a user story | `user-story` (wins over `enhancement`) |
| Other `feat` | `enhancement` |
| `fix` | `bug` |
| `docs` | `documentation` |
| `ci` | `ci` |
| `test` | `test` |
| `refactor` | `refactor` |
| Promotion from `staging` into `main` | `release` |
| CI probes and "do not merge" demos | `do-not-merge` |
| Deployment and environment changes, set by hand | `deployment` |
| Accessibility fixes, set by hand | `accessibility` |

The prefix is the Conventional Commits type in the PR title, such as `fix(auth): ...`. A PR closes a user story when its body says `Closes #<n>` (or `Fixes`, `Resolves`) for an issue labelled `user-story`. A title containing "do not merge" gets `do-not-merge`. Precedence, highest first: `do-not-merge`, `release`, `user-story`, then the title prefix. So a `fix:` PR that closes a story gets `user-story`.

## Areas

| Paths | Label |
| :- | :- |
| `frontend/` | `area:frontend` |
| `backend/` | `area:backend` |
| `supabase/` | `area:database` |
| `site/` | `area:site` |

Docs and CI changes get no area label. Rules live in `.github/labeler.yml`.

## What the workflow does

- **Kind (`kind` job):** sets a kind only when the PR has none, and never overwrites an existing kind. It warns (`::warning::`) when the title has a prefix and the existing kind no longer matches it, for example after a title change from `feat:` to `chore:` (it doesn't warn about `deployment` or `accessibility`). It fails when the PR still has no kind, such as a title with no prefix or a `chore:` prefix. The check is not required, so the PR can still merge. Add a kind by hand and re-run the check.
- **Area (`area` job):** `actions/labeler` adds area labels from changed paths and never removes them (`sync-labels: false`). It warns (`::warning::`) for each area label on the PR whose paths no longer appear in its diff.

## Never on PRs

- The triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), `epic` and `story-task` are for issues only. `story-task` marks a Task that is one step of a user story (see **Splitting a story into Tasks** in [`issue-tracker.md`](issue-tracker.md)).
- `Object Oriented Design` is outside this standard. Leave it as it is.

## Agent fallback

The agent doesn't label a PR when it opens it; the workflow does. When the check fails, the agent adds the kind that fits. When `deployment` or `accessibility` fits better than the kind the workflow set, the agent swaps it in.

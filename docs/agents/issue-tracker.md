# Issue tracker: GitHub

Epics and user stories for this repo live as GitHub issues. Use the `gh` CLI for all operations.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments`.
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Make an issue a sub-issue of a parent**: `gh issue create --parent <parent> ...`, or `gh issue edit <parent> --add-sub-issue <child>` afterwards (`gh` 2.94+). Older `gh`: `gh api --method POST repos/<owner>/<repo>/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>` (database id, as in **Blocking** below). Without sub-issues, put `Part of #<parent>` at the top of the child body.
- **Comment on an issue**: `gh issue comment <number> --body "..."`
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Close**: `gh issue close <number> --comment "..."`

- **Link to a repo file from an issue, PR or comment body**: use an absolute URL, `https://github.com/MESW-LES-2627/les-project-group-8/blob/<commit-sha>/<path>`. GitHub resolves a relative path such as `docs/foo.md` against the page URL there (`…/pull/docs/foo.md`), not the repo, so the link breaks. Use a commit SHA instead of a branch name so the link still works after the branch is deleted.
  The one exception is a story issue's link to its story file: see **Story files**.
- **Files an issue refers to must already be on `staging`**: link every repo file an issue body names (an ADR, a grilling record, a spec), using a `staging` commit SHA. If the file only exists on an unmerged branch (for example a grilling's ADR and record before `/to-tickets`), merge that docs PR into `staging` first, then create the issues.

Infer the repo from `git remote -v`; `gh` does this automatically when run inside a clone.

## Project board

Issues are tracked on the current iteration's org project, **Group 8 — Iteration N** (owner `MESW-LES-2627`): the open project with that title and the highest number. Never hardcode its number or ids; the snippets below look them up. Work is three levels deep: an **epic** (label `epic`) is a parent issue whose sub-issues are **user stories** (label `user-story`), and from iteration 4 each story's sub-issues are its story steps, issues of type `Task` (see **Splitting a story into Tasks**). Other technical work has issue type `Task` and defects issue type `Bug`; both go on the board too, with no story. Stories keep the `user-story` label; never write technical work as an "As a developer…" story. The board's `Status` field has `To do`, `In progress`, `In review`, `Done`. Sub-issues of an issue already on the board are added to it automatically, in `To do`, so epics stay in the project. Its views:

- **Iteration N board**: stories only (`label:user-story`), in swimlanes by `Parent issue`. Each iteration's claim links it as `views/1`, so edit it in place and never recreate it.
- **Technical work**: Tasks and Bugs that are not story steps (`type:Task,Bug -label:story-task -label:epic`), grouped by `Parent issue`. Each epic whose sub-issues are Tasks is a group with those Tasks under it; parentless Tasks and Bugs sit under "No parent issue". The `updateProjectV2View` mutation can set the filter but not the grouping, which is set in the GitHub UI only.
- **Epics**: a table of epics with their `Sub-issues progress`.
- **Roadmap**: epics only.

Earlier iterations' boards are closed and kept as a record; never add issues to them.

From iteration 3, every Task and Bug gets points in the board's `Estimate` field at iteration planning, before work starts (Fibonacci 1, 2, 3, 5, 8, with reference story US22 #77 = 3; split any Task over 8). In iteration 3, stories carried their own points, and they keep them. From iteration 4 a story's `Estimate` is the sum of its Task sub-issues' `Estimate`s, not an independent guess, so a story can exceed 8. [`.github/workflows/story-estimates.yml`](../../.github/workflows/story-estimates.yml) keeps the sum on the open iteration board, daily and on demand (`gh workflow run story-estimates.yml`, with `-f dry_run=true` to print the changes and write nothing). Never write a story's `Estimate` by hand. An empty story `Estimate` means its Tasks are not all estimated yet; never put a placeholder there. A story with no Task sub-issues, such as an iteration 3 story, is left as it is. Epics have no `Estimate`.

Report story points from stories, and task points from Tasks with no parent story plus Bugs; never count a Task under a story. The board's unfiltered group totals count story points twice (story and its Tasks); that is accepted. Cycle time is read from the `Status` history; hours are not logged.

GitHub's board automation only reacts to issues **linked** to a PR, and `Closes #N` only links when the PR targets `main`. Our feature PRs target `staging`, so `.github/workflows/link-closing-issues.yml` links each PR to the issues its body closes (`Closes`, `Fixes`, `Resolves #<n>`) on every PR event and in an hourly sweep of open PRs, since GitHub sometimes starts no run for an event, and closes them once its commits are in `staging`, stack members included (ADR 0006). `Done` means merged into `staging`, not live on `main`. This needs the `project` scope on `gh` (`gh auth refresh -h github.com -s project`) for the hand moves below. Epics are never moved. Assigning someone does not change `Status`: the board stays `To do` until the issue is started.

| When | Do |
| :--- | :--- |
| A new iteration starts | Create its board, switch on its **Auto-add to project** workflow (Project → Workflows, filtered to this repo; UI only), and close the previous board. |
| Iteration planning (from iteration 3) | Set `Estimate` on every Task and Bug planned for the iteration (in iteration 3, on every story too). From iteration 4, the story's `Estimate` follows from its Tasks; leave it to the workflow. |
| You start an issue (story, Task or Bug) | Run `bash scripts/start-issue.sh <n>` before the first commit (**Start an issue**). |
| Its PR into `staging` opens | Run `bash scripts/finish-issue.sh <n>` (**Finish an issue**). It pushes, opens the pull request, requests reviewers and sets the issue `In review`. |
| The PR merges into `staging` | The workflow closes the issue; `Item closed` moves it to `Done`. Once an epic's last story closes, `.github/workflows/close-epic.yml` closes the epic, whether the story was closed by the workflow or by hand. |
| `staging` is promoted to `main` | The promotion PR lists no issues (except once, below). |

A stack member merged into its parent branch closes its stories when that branch's commits reach `staging`. A PR whose commits never reach `staging` closes nothing.

One time only: stories merged into `staging` before ADR 0006 are closed by the next promotion PR, with one `Closes #<n>` each.

### Board access from workflows (`PROJECT_TOKEN`)

Actions' `github.token` cannot read or write Projects v2 boards owned by an organization. Workflows that read or write the board (a story's `Status` or `Estimate`) use the repository secret `PROJECT_TOKEN` for those board calls only, for example `GH_TOKEN: ${{ secrets.PROJECT_TOKEN }}` on the board step. Keep `github.token` for everything else: `PROJECT_TOKEN` cannot write to pull requests, issues or the repository.

- **What it is**: a classic personal access token with only the `project` scope. The repository is public, so reading its issues needs no extra scope.
- **Owner**: the GitHub account `Alef-Keuffer`.
- **Expires**: 2027-02-15. Before then, the owner creates a new token with the same scope and replaces the secret (`gh secret set PROJECT_TOKEN`).
- **Checked**: on 2026-12-17, a local `gh` call with this token listed the "Group 8 — Iteration 4" board.

If a board workflow fails with a permission error, check first that the token has not expired.

### Story files

From iteration 4, a user story's acceptance criteria live in its story file, `docs/stories/USn.md` ([format](../stories/README.md), [ADR 0013](../adr/0013-one-file-per-story-holds-its-acceptance-criteria.md)). The story issue's body is only the story sentence and a link to that file on `staging`, `https://github.com/MESW-LES-2627/les-project-group-8/blob/staging/docs/stories/USn.md`: the one exception to the commit-SHA rule, because the file is living, named by id only, and `staging` is never deleted. The body holds no AC table and no `**Estimate:**` text. What the file holds, and what never goes in it, is in the [format](../stories/README.md). Changing an AC means a pull request that edits the file.

A new story starts with its file:

1. Write `docs/stories/USn.md`, with every required field except `issue`, and open a pull request into `staging`.
2. Once it merges, create the story issue (label `user-story`, sub-issue of its epic) with the story sentence and the `staging` link to the file.
3. Add `issue: <number>` to the file in the story's first Task pull request.

### Splitting a story into Tasks

From iteration 4, a story is never one person's vertical slice. It gets one `Task` sub-issue per layer it touches, so several people can work on it at once:

1. **Contract**: only when the story changes a request or response shape the frontend relies on (including a field Flask doesn't return yet) or the database schema. It holds the request and response schemas in `docs/openapi.yaml`, the matching types in `frontend/src/lib/types.ts`, and the migration. It merges first.
2. **Backend**: the service and endpoint, with API tests that assert the response shape the OpenAPI documents.
3. **Frontend**: the UI, coded against `frontend/src/lib/types.ts`, with the API calls faked in its own tests, so it never waits for the backend.
4. **Acceptance**: the story's e2e acceptance tests and its recording in `frontend/e2e/stories.story.ts`. Its PR body lists both `Closes #<acceptance task>` and `Closes #<story>`, because `close-epic.yml` only closes epics.

Add the `story-task` label to each of these Tasks when the story is split (`gh issue create --label story-task ...`, or `gh issue edit <n> --add-label story-task` for an existing issue), so the **Technical work** view can filter story steps out. A story step is a `Task` whose parent issue has the `user-story` label. The label never goes on a technical epic's Tasks (such as #31 or #573), on Bugs or on PRs.

Contract blocks Backend and Frontend; Backend and Frontend block Acceptance. Record each edge as a native dependency (see **Blocking** under **Wayfinding operations**). A story that changes no contract has no Contract Task, so its Backend and Frontend Tasks start at once. The story moves to `In progress` when its first Task does (`start-issue.sh` does that). It moves to `In review` when a pull request closes the story itself, not when a Task's pull request opens.

**Find the board and the issue's item** (adding an issue that is already on the board returns its existing item):

```sh
o=MESW-LES-2627
proj=$(gh project list --owner $o --format json \
  --jq '[.projects[] | select(.closed | not) | select(.title | startswith("Group 8 — Iteration"))] | max_by(.number) | .number')
pid=$(gh project view "$proj" --owner $o --format json --jq .id)
item=$(gh project item-add "$proj" --owner $o --url "https://github.com/$o/les-project-group-8/issues/<n>" --format json --jq .id)
```

**Set a status** (`To do`, `In progress`, `In review` or `Done`):

```sh
field=$(gh project field-list "$proj" --owner $o --format json --jq '.fields[] | select(.name=="Status") | .id')
opt=$(gh project field-list "$proj" --owner $o --format json --jq '.fields[] | select(.name=="Status") | .options[] | select(.name=="<status>") | .id')
gh project item-edit --id "$item" --project-id "$pid" --field-id "$field" --single-select-option-id "$opt"
```

**Set an estimate**:

```sh
field=$(gh project field-list "$proj" --owner $o --format json --jq '.fields[] | select(.name=="Estimate") | .id')
gh project item-edit --id "$item" --project-id "$pid" --field-id "$field" --number <points>
```

### Known debt

A known shortcoming a story leaves behind, which the team accepts for now and fixes later, is a sub-issue of that story labelled `debt` (issue type `Task` or `Bug`): a missing edge case, a shortcut, a race, a gap a manual check covers. Open it when the story's pull request merges with the shortcoming in it, or when a review finds one. Keep it open until it is fixed. The story's row in the generated "Delivered in `iter-N`" table lists its open `debt` sub-issues as its known debt ([Product Increment](../pipeline.md#product-increment)), so never write debt into the story file or the claim. A defect that breaks an AC is a plain `Bug` without the `debt` label. Work unrelated to a story is not debt either.

### Start an issue

People are assigned at planning, while the issue is still `To do`. Cycle time starts at the later change to `In progress`, so assigning `@me` is not starting the issue. `gh issue edit <n> --add-assignee @me` on its own leaves the card in `To do`.

Before the first commit on a story, Task or Bug:

```sh
bash scripts/start-issue.sh <n>
```

The command assigns `@me` and sets `In progress`. When `<n>` is a Task whose parent story is still `To do` (or `Not Planned`), that story moves to `In progress` too. It refuses an epic. It needs the `project` scope, like the other board commands; if the board rejects the token, run `gh auth refresh -h github.com -s project` and run the command again before committing. It exits non-zero if the issue, or that parent story, is still `To do` afterwards. Do not commit until it exits 0.

`bash scripts/start-issue.sh --dry-run <n>` prints those moves and writes nothing.

Nothing else sets `In progress`. If this command was skipped, the card stays `To do` until the pull request opens, and the coding time is missing from the status history.

### Finish an issue

When the work is committed:

```sh
bash scripts/finish-issue.sh <n>
```

The command refuses a dirty tree, `main` and `staging`. It pushes the branch, then opens a pull request if the branch does not have one. The pull request targets `staging`, or the nearest local branch the work was cut from when that branch is not already in `staging` (the stack parent). The body lists `Closes #<n>` for every issue passed to the command. It requests everyone in [`.github/reviewers.txt`](../../.github/reviewers.txt) except the author, and sets each of those issues to `In review`. It does not move a parent story; the story goes to `In review` when a pull request closes the story. `link-closing-issues.yml` still links the `Closes` lines. `bash scripts/finish-issue.sh --dry-run <n>` prints the push, the pull request and the board move, and writes nothing.

If the pull request was opened without that command, [`.github/workflows/board-in-review.yml`](../../.github/workflows/board-in-review.yml) requests the same reviewers and sets each issue the body closes to `In review` when it is still `To do` or `In progress`. A draft is skipped. The workflow cannot push. The hourly sweep and `gh workflow run board-in-review.yml` run only once that file is on `main`. A pull request event runs from the pull request's branch.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues, using the `gh pr` equivalents:

- **Read a PR**: `gh pr view <number> --comments` and `gh pr diff <number>` for the diff.
- **List external PRs for triage**: `gh api --paginate 'repos/{owner}/{repo}/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Comment / label / close**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either: resolve with `gh pr view 42` and fall back to `gh issue view 42`.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Read it as in **Read an issue** above.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. `gh issue create --label wayfinder:map`.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue (see **Make an issue a sub-issue of a parent**). Where sub-issues aren't enabled, add the child to a task list in the map body and put `Part of #<map>` at the top of the child body. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, the ticket is assigned to the driving dev.
- **Blocking**: GitHub's **native issue dependencies**, the canonical, UI-visible representation. Add an edge with `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric **database id** (`gh api repos/<owner>/<repo>/issues/<n> --jq .id`, _not_ the `#number` or `node_id`). GitHub reports `issue_dependencies_summary.blocked_by` (open blockers only, the live gate). Where dependencies aren't available, fall back to a `Blocked by: #<n>, #<n>` line at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Frontier query**: list the map's open children (`gh issue list --state open`, scoped to the map's sub-issues / task list), drop any with an open blocker (`issue_dependencies_summary.blocked_by > 0`, or an open issue in the `Blocked by` line) or an assignee; first in map order wins.
- **Claim**: for a story, Task or Bug, `bash scripts/start-issue.sh <n>` before the first commit (see **Start an issue**), the session's first write. For a wayfinder ticket, `gh issue edit <n> --add-assignee @me`.
- **Resolve**: `gh issue comment <n> --body "<answer>"`, then `gh issue close <n>`, then append a context pointer (gist + link) to the map's Decisions-so-far.

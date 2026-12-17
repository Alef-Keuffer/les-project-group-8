# User stories

Each user story lives in its own file here, `USn.md`, named by its id only, so
renaming a story never breaks a link. The file is the one home of the story's
acceptance criteria (ACs). Its GitHub issue holds only the story sentence and a
link to the file. See [ADR 0013](../adr/0013-one-file-per-story-holds-its-acceptance-criteria.md).

Status, estimate and assignee never go in the file: they come from the story's
issue and the board ([how status is derived](../pipeline.md#story-status-and-mvp-progress)).
The one exception is `status` on a legacy story (below).

## Frontmatter

| Field     | Required | Value |
| --------- | -------- | ----- |
| `id`      | yes      | The story id, the same as the file name: `US58`. |
| `title`   | yes      | The story title, without the id: `Confirm my email`. |
| `epic`    | yes      | The epic id: `E1`. |
| `outcome` | no       | The MVP outcome the story serves, `O1`–`O6`, as in [`mvp.md`](../mvp.md#mvp-outcomes-what-the-user-can-do). Only stories with an outcome count toward MVP progress. |
| `issue`   | no       | The story issue's number: `472`. A new story's file comes first, so its first pull request has none; the story's first Task pull request adds it (see [issue-tracker.md](../agents/issue-tracker.md#story-files)). A legacy story has none. |
| `route`   | no       | Where to see the story on production: `/signup`. |
| `amends`  | no       | The ids of other stories' ACs this story changes: `[1.1, 1.6]`. |
| `manual`  | no       | The ACs checked by hand, each with the reason, one indented `AC: reason` line per AC (below). The AC-to-test matrix shows the reason instead of a gap. |
| `status`  | legacy only | The frozen status of a story that predates story issues and so has no issue: `Done`, `Obsolete`, `Later`. Every other story's status comes from its issue. |

An AC with no automated test is a gap in the AC-to-test matrix
([`scripts/traceability.py`](../../scripts/traceability.py)). When it is
checked by hand, say why:

```yaml
manual:
  58.6: <why this AC is checked by hand>
```

## Body

1. `# USn: <title>`.
2. The story sentence: `**As** …, **I want** …, **so that** …`. A story may lack
   one only when it is `Obsolete` and its source has none.
3. For a story with `amends`: one line naming each AC it replaces and what still holds.
4. `## Acceptance criteria`: a table with columns `AC`, `Given`, `When`,
   `Then`. Each AC id is `<story number>.<k>` (`58.1`). An id never changes
   and is never reused, so tests can name it.
5. `## Notes` (optional): the grilling decisions, ADRs and other context behind the story.

## Superseding an AC

An AC that another story replaces keeps its row and id. Its id cell is struck
through and its `Then` cell ends with the AC that replaces it:

```markdown
| ~~1.1~~ | I am on the sign-up page | I sign up … | I am logged in … Superseded by 58.1 ([US58](US58.md)). |
```

The replacing story lists the old id in `amends`. An AC can be superseded by
more than one AC: its `Then` cell names each of them. A test names only live ACs.

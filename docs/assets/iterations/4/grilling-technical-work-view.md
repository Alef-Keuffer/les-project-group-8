# Grilling session: the Technical work view

- **Date:** 2026-12-17 UTC.
- **Who:** Alef Keuffer, with Claude Code (Claude Opus 5.5) running the
  `grill-with-docs` skill (`grilling` and `domain-modeling`) from Matt
  Pocock's [Skills For Real Engineers](https://github.com/mattpocock/skills).
- **Result:** story steps get the label `story-task`. The board's
  **Technical work** view filters them and the epics out and groups by
  `Parent issue`. Iteration 4 keeps its own board.

This is a structured record of the session. Alef's messages are quoted word for
word. The AI's questions are shortened to their decision and its recommended
answer.

## 1. How it started

> I think our technical work tab on the project board is too polluted with user
> story subissues which are not true technical tasks like migrating database, ci
> changes, etc. Can't we do better? What are your thoughts?

## 2. Facts the AI looked up

At commit `26d69339`, on board #27 "Group 8 — Iteration 4" (178 items):

- The **Technical work** view (`views/4`) filters `type:Task,Bug`. Every
  story's Contract, Backend, Frontend and Acceptance Task matches it: about 64
  of the first 100 items listed.
- [`docs/agents/issue-tracker.md`](../../../agents/issue-tracker.md) already
  separates the two kinds of Task for reporting: task points come from "Tasks
  with no parent story plus Bugs".
- 24 technical Tasks do have a parent: the technical epics #31 (Psycopg,
  #510–#513) and #573 (Link maxxing, #574–#593). Both epics are issue type
  `Task` with label `epic`. So "no parent" is the wrong test. The test is
  whether the parent is a story, and a Projects filter cannot test a parent's
  label.
- Issue types are defined for the whole `MESW-LES-2627` organisation, shared
  with the other groups.
- The board-per-iteration rule was decided in iteration 2
  ([AI log](../../../iterations/2/i02.d005-ai-log.md), line 73) with no
  recorded reason. Boards #22, #24 and #26 are closed.
- `GLOSSARY.md` holds domain terms only, so the new process term goes in
  `docs/agents/issue-tracker.md`.

## 3. Decisions

| # | Topic | Decision |
| :- | :- | :- |
| Q1 | What technical work is | A Task or Bug whose parent is not a story: work with no parent, and the children of technical epics. Matches the existing task-points rule. |
| Q2 | Filter only, or a marker | Alef: "We can't just change the filter because we have technical tasks with parent issue." A `no:parent-issue` filter would hide #510–#513 and #574–#593. Superseded by Q5. |
| Q3 | A view for story steps | None. Alef: "Can't we already see them in the hierarchy in the epics tab?" The Epics view's hierarchy shows epic, story and Task. |
| Q4 | Carry the rule to later boards | Moot after Q7. |
| Q5 | The marker | Label `story-task` on every story step, added when a story is split into Tasks; a one-off loop labels the existing ones. Rejected: a `technical` label (forgetting it hides the work the view exists for) and a new issue type (organisation-wide). |
| Q6 | Technical epics in the view | Alef: "Isn't it useful to see parents so we don't get a cluttered list of items?" Settled by Q9. |
| Q7 | One board per iteration | Kept. Iteration 4 is the last, so a single project with an `Iteration` field would not repay its migration. In hindsight it would have saved rebuilding the views each iteration; a lesson for the retrospective, not an ADR. |
| Q8 | Iterations left after 4 | 0. |
| Q9 | Showing parents | Filter `type:Task,Bug -label:story-task -label:epic`, grouped by `Parent issue`: each technical epic is a group heading, and parentless work and Bugs fall under "No parent issue". |

## 4. Next step

The view filter is set through the GraphQL `updateProjectV2View` mutation.
Its `configuration` input takes only `visibleFieldIds`, so the grouping by
`Parent issue` is set in the GitHub UI. `docs/agents/issue-tracker.md` gains the `story-task`
label in **Splitting a story into Tasks** and the new filter in the list of
views.

# Grilling session: estimates on parent stories

- **Date:** 2026-12-09 UTC.
- **Who:** Alef Keuffer, with Claude Code (Claude Opus 5.5) running the
  `grilling` skill from Matt Pocock's
  [Skills For Real Engineers](https://github.com/mattpocock/skills).
- **Result:** a story's `Estimate` is the sum of its Task sub-issues'
  estimates. This supersedes Q13 of the
  [iteration 4 scope grilling](grilling-iteration-4-scope.md), to be ticketed
  with `/to-tickets`.
- **Summary:** see the session entry
  [2026-12-09-1400Z-parent-story-estimates-grilling.md](../../../iterations/4/ai-log/2026-12-09-1400Z-parent-story-estimates-grilling.md).

This is a structured record of the session. Alef's messages are quoted word for
word. The AI's questions are shortened to their decision and its recommended
answer.

## 1. How it started

> For each user story issue, we have estimates for the subissues, but not for
> the parent. I think we should have an estimate for the parent. What do you
> think?

## 2. Facts the AI looked up

At commit `051206e`:

- Q13 of the [iteration 4 scope grilling](grilling-iteration-4-scope.md)
  decided "On the Task sub-issues only; a story's points are their sum."
- [`docs/agents/issue-tracker.md`](../../../agents/issue-tracker.md) (line 30)
  gives the reason: from iteration 4 a story has no `Estimate` of its own "so
  nothing is counted twice". Line 37 sets `Estimate` at planning on Tasks and
  Bugs only.
- [`docs/evaluation.md`](../../../evaluation.md) (line 80), Backlog: "Each
  story has an assignee, an estimate, a link to its acceptance tests, and an
  MVP outcome." A reviewer opening a story issue finds its `Estimate` empty.
- GitHub Projects has no built-in rollup of a custom number field from
  sub-issues. Its only sub-issue field is "Sub-issue progress", a count of
  completed sub-issues
  ([GitHub Docs](https://docs.github.com/en/enterprise-cloud@latest/issues/planning-and-tracking-with-projects/understanding-fields/about-parent-issue-and-sub-issue-progress-fields)).

## 3. Decisions

| # | Topic | Decision |
| :- | :- | :- |
| Q1 | Reason | The evaluation rubric and readability: a reviewer sees a story's estimate without adding up its sub-issues. Planning stays Task-first, as in Q13. |
| Q2 | Source of the number | The story's `Estimate` is the sum of its Task sub-issues' `Estimate`s, not an independent guess. "Split anything over 8" applies to Tasks only, so a story may sum to 13 or more. |
| Q3 | Field | The same `Estimate` field. Reports count story points from stories, and task points from Tasks with no parent story plus Bugs; a Task under a story is never counted. Board group totals that are not filtered by type count story points twice; accepted. |
| Q4 | Scope | From iteration 4. Backfill the open iteration 4 board now. Iteration 3 stories keep their own points; closed boards are not edited. |
| Q5 | Epics | No `Estimate`. Their stories carry the points. |
| Q6 | Keeping the sum right | By hand, no workflow: write the sum at planning, once the story's Tasks are estimated, and again whenever one of its Tasks is added, removed or re-estimated. A workflow would need a GitHub App or PAT for Projects v2 events. |
| Q7 | Story with unestimated Tasks | Its `Estimate` stays empty, never a placeholder, until every Task has one. An empty story `Estimate` means planning is unfinished. Alef: "add a comment so we remember." |
| Q8 | Where it is recorded | This record supersedes Q13; the rule is rewritten in `docs/agents/issue-tracker.md` (lines 30 and 37). No ADR: it would only repeat the convention. |
| Q9 | Ticket | One Task, 1 point: rewrite the `issue-tracker.md` convention and backfill the story estimates on the iteration 4 board. |
| Q10 | The reminder for Q7 | Both: a sentence in `docs/agents/issue-tracker.md` saying an empty story `Estimate` means its Tasks are not all estimated, and a comment on the story issue (Q11). |
| Q11 | Story comment lifecycle | At planning, a story whose Tasks are not all estimated gets one comment: "Estimate pending: Tasks #a, #b have no `Estimate` yet. Story `Estimate` = sum of its Tasks (`docs/agents/issue-tracker.md`)." Whoever sets the sum deletes the comment, rather than editing it. Both steps go in the `issue-tracker.md` table's "Iteration planning" row. The backfill posts no comments, since it sets every iteration 4 sum at once. |

## 4. Next step

Alef runs `/to-tickets` on this record. The Task is then implemented in a
fresh session with `/implement <ticket>`.

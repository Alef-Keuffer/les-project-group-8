# Retrospective template

Copy everything below the horizontal rule into `docs/iterations/N/iNN.d009-retrospective.md` and replace the placeholders.
The tables link each problem to an action, and each action to its outcome in the next iteration ([grilling record, Q4, Q5 and Q24](../assets/iterations/4/grilling-link-maxxing.md#3-decisions)).

## Format rules

- **Headings, in order:** `What went well`, `What did not go well → Do differently`, then `Puzzles`.
- **Action ids:** every action gets a stable id `I<N>-DD<k>`, where `N` is this iteration and `k` counts from 1 in row order. Never renumber or reuse an id once the retrospective is merged.
- **Anchors:** put `<a id="iN-ddk"></a>` (lower case, for example `<a id="i4-dd1"></a>I4-DD1`) at the start of the id cell. GitHub renders it invisibly, and `iNN.d009-retrospective.md#i4-dd1` links straight to the row.
- **What went well opens with the previous actions:** one row per `I<N-1>-DD<k>` item, linked to its anchor in the previous retrospective on the `iter-(N-1)` tag. Outcome is `Done`, `Partly` or `Not done`; evidence is a link into the [`iter-(N-1)...iter-N` compare](https://github.com/MESW-LES-2627/les-project-group-8/compare) (a PR, commit, issue or file).
- **Not done stays visible:** a `Partly` or `Not done` item keeps its row and carries forward as a new `I<N>-DD<k>` action whose cell links the old id.
- **Did not go well → Do differently:** one table, at most **5 rows**, one row per problem: problem, evidence, action (or `Accept: <reason>`), owner.
- **Bullets:** at most **4 bullets** after the Went-well table and at most **5** under Puzzles. Every bullet is one sentence with at least one link to concrete evidence (a compare, PR, issue, commit, board view, screenshot, or doc).
- **Process before product:** make how the team works (planning, board hygiene, reviews, CI, testing) the body; product notes are secondary.
- **Puzzles:** each bullet is one open question the team has not yet resolved; once resolved, move it to one of the first two headings in a later retrospective.
- **Closing line:** end with `**Next action:**` naming the one action id that matters most, and its owner.

---

# Retrospective

## What went well

Previous actions, checked against the [`iter-(N-1)...iter-N` compare](https://github.com/MESW-LES-2627/les-project-group-8/compare/iter-(N-1)...iter-N):

| Id | Outcome | Evidence |
| :- | :- | :- |
| [I(N-1)-DD1](https://github.com/MESW-LES-2627/les-project-group-8/blob/iter-(N-1)/docs/iterations/(N-1)/i0(N-1).d009-retrospective.md#i(n-1)-dd1): <one-line summary of the action> | Done | [PR #123](https://github.com/MESW-LES-2627/les-project-group-8/pull/123) |

- Up to 4 more single-sentence bullets on process (then product), each linked to evidence.

## What did not go well → Do differently

| Id | Problem | Evidence | Action | Owner |
| :- | :- | :- | :- | :- |
| <a id="iN-dd1"></a>IN-DD1 | <one sentence> | [issue #123](https://github.com/MESW-LES-2627/les-project-group-8/issues/123) | <one actionable process change, or `Accept: <reason>`; for a carried-forward item, add "carries forward" and a link to the old I(N-1)-DDk anchor> | <name> |

## Puzzles

- Up to 5 open questions (one sentence each, with a link to evidence); once resolved, move to one of the headings above in a later retrospective.

**Next action:** IN-DD<k> (Owner: <name>).

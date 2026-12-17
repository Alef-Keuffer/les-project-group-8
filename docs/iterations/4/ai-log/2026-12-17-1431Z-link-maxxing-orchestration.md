# Epic #573 (link maxxing) implemented as one stack of PRs

- **Who:** Alef Keuffer.
- **Tools:** Claude Code 2.1.332 (Claude Opus 5.5) in T3 Code, with the `implement-spec`, `code-review` and `tdd` skills; one fresh subagent per ticket for implementing, reviewing, fixing and stacking.
- **Outcome:** the 20 sub-issues of [#573](https://github.com/MESW-LES-2627/les-project-group-8/issues/573) and Bug [#604](https://github.com/MESW-LES-2627/les-project-group-8/issues/604) as stack #596 on `staging`, PRs [#594](https://github.com/MESW-LES-2627/les-project-group-8/pull/594) to [#620](https://github.com/MESW-LES-2627/les-project-group-8/pull/620).
- **Delegated:** the AI orchestrated the epic. Subagents implemented each ticket, a Standards reviewer and a Spec reviewer checked each ticket, fixers applied the findings, and mergers rebased each branch onto the stack top and opened its PR. The orchestrator fixed small findings itself, ran a dry-run release (`iter-99`, deleted afterwards) and moved the duplicated board lookups into `scripts/board.py`.
- **What we decided ourselves, and why:**
  - One `gh stack` instead of an integration branch, so each ticket is reviewed as its own PR.
  - Review per ticket on two axes instead of one review of the whole stack, which would overload the reviewer.
  - US 3.3 and 9.2 are superseded by a wider 45.7. US39–US42 have no outcome, because no stakeholder outcome fits them.
  - An iteration's start date is written by hand in its backlog doc, not derived from the board.
- **Where it was wrong:**
  - `board-in-review.yml` asked for a permission that does not exist (`organization-projects`). Fixed in Bug #604, [PR #607](https://github.com/MESW-LES-2627/les-project-group-8/pull/607).
  - Mergers left new PRs as drafts without reviewers, assignee or a Conventional Commits title. Fixed by hand on each PR, and the merger brief now covers it.
  - New issue bodies linked to story files that only exist after the stack merges. The old bodies were restored until then.
- **How we checked:** two reviewers per ticket, CI on every PR, a dry-run publish of both the reuse and the rebuild path, and a live before/after diff of every board script's output for the `board.py` refactor.
- **Notes:** after the stack reaches `staging`, three steps remain: apply the new issue bodies, add the `traceability` and `site` checks to the `staging and main` ruleset, and confirm the `/staging/` Pages publish.

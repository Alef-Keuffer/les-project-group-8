# finish-issue.sh finds the branch's open pull request

- **Who:** Alef Keuffer.
- **Tools:** Claude Code 2.1.332 (Claude Opus 5.5), `/implement` and `/code-review` skills.
- **Outcome:** `scripts/finish-issue.sh` passes the branch to `gh pr view` and only reuses an open pull request, fixing [#560](https://github.com/MESW-LES-2627/les-project-group-8/issues/560).
- **Delegated:** The AI made the two-line fix the issue described and checked it with `--dry-run` on a branch with an open pull request and on one without. It then ran a two-axis review and fixed what the review found.
- **Where it was wrong:** The first fix took the issue's suggested change as complete. `gh pr view <branch>` also returns merged and closed pull requests. So a reused branch name would have edited an old pull request instead of opening a new one. The spec review caught it, and the second commit on this branch adds the `state == OPEN` check.
- **How we checked:** `bash scripts/finish-issue.sh --dry-run 560` on three branches: one with no pull request, one named after open PR #557's head, and one named after merged PR #553's head. The first and third took the no-pull-request path, and the second found #557.

# Move an issue to In progress when work starts

- **Who:** Alef Keuffer.
- **Tools:** Cursor (Grok 4.7) in T3 Code, `gh` CLI.
- **Outcome:** `scripts/start-issue.sh` assigns the current user and sets `In progress` before the first commit. `scripts/finish-issue.sh` pushes the branch, opens the pull request, requests the other teammates and sets `In review`. `board-in-review.yml` does the reviewers and the status when a pull request was opened without that command.
- **Delegated:** Read the issue-tracker rules, the existing issue workflows and who reviews pull requests. Added the start and finish scripts, the reviewer list, the backstop workflow, and the matching notes in `AGENTS.md`, `docs/agents/issue-tracker.md`, `docs/agents/stacked-prs.md` and `docs/pipeline.md`.
- **Where it was wrong:** The first dry-run of `start-issue.sh` failed with permission denied because it executed `mark-in-progress.sh` directly. It now invokes that script with `bash`.
- **How we checked:** `bash -n` on the scripts. `start-issue.sh --dry-run` on #451 would assign it and set #451 and parent story #450. `--status "In review"` on #451 would set only #451, not #450. Done #402 was left as it was. `request-reviewers.sh` on #498 would ask PedroLunet and negarpoormehdi, the teammates who are not the author and have not already reviewed. `finish-issue.sh --dry-run` on a dirty tree stopped before any push. Afterwards #450 and #451 were still `To do` and #402 was still `Done`.
- **Notes:** Reviewers are the four teammates in `.github/reviewers.txt`, not the teaching staff. The hourly sweep and `workflow_dispatch` start only once the workflow is on `main`. A pull request run uses the branch. The job warns and exits 0 if the Actions token cannot edit the org project or request a review.

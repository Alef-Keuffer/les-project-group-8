# Stacked PRs

We chain dependent PRs with the `gh stack` extension (`github/gh-stack`). The trunk is `staging`.

- **Start work on a stack:** check out its top branch, then `gh stack add <branch>` before the first commit. The new branch sits on the stack from the start.
- **Start a new stack:** `gh stack init --base staging <bottom> … <top>`, which creates missing branches and adopts existing ones.
- **Put an existing branch or PR on a stack:** `gh stack link --base staging <bottom> … <top>`, every member in order, as branch names, PR numbers or URLs. It keeps the PRs already in the stack and opens PRs for branches that lack one. `.git/gh-stack` is `gh stack`'s own state: change it only through `gh stack`.
- **Push and open PRs:** `bash scripts/finish-issue.sh <n>` on the branch being finished. It pushes, opens a pull request into the stack parent when the branch was cut from one, requests reviewers and sets the issue `In review`. `gh stack submit --auto` still opens every member of a stack; it leaves the body empty, so run `finish-issue.sh` on each branch afterwards (it keeps the open pull request and adds the `Closes` lines). Check that each PR's Development section lists the issues its body closes (`gh pr view <n> --json closingIssuesReferences`). If one is missing, the hourly sweep links it, or run `link-closing-issues.yml` by hand with `gh workflow run`.
- **"Stack N"** is a stack number, separate from PR and issue numbers: `gh api repos/MESW-LES-2627/les-project-group-8/stacks/N` lists its PRs in order.
- **Issues close when their PR's commits reach `staging`**, from `Closes #<n>` in its body, whether the PR merged into `staging` or into its parent branch (see `issue-tracker.md`).

On a Mac, Finder can drop a `.DS_Store` into `.git/worktrees`, and every local `gh stack` command then fails with `worktree administration path ".../.DS_Store" is not a directory`. Delete that file and rerun.

Always pass `--base staging` to `gh stack init` and `gh stack link`. Without it they use the default branch, `main`: `gh stack link` moves the bottom PR's base to `main`, and GitHub won't change a PR's base while the PR is in a stack, so it can't be moved back.

#!/usr/bin/env bash
# Push the current branch, open its pull request if it has none, request reviewers,
# and set the issues it closes to In review.
#
#   bash scripts/finish-issue.sh [--dry-run] <issue-number> [more issues]
#
# The pull request targets staging, or the nearest local branch it was cut from
# when that branch is not already in staging (a stack parent). The body lists
# one "Closes #<n>" per issue. Reviewers are .github/reviewers.txt except the
# author. The command refuses main, staging, a detached HEAD, and a dirty tree.
#
# --dry-run prints the push, the pull request and the board move, and writes nothing.
set -euo pipefail
export GH_PROMPT_DISABLED=1

dry=0
if [ "${1:-}" = --dry-run ]; then
  dry=1
  shift
fi

issues=""
for n in "$@"; do
  case $n in
    *[!0-9]*) echo "not an issue number: $n" >&2; exit 2 ;;
    *) issues="$issues $n" ;;
  esac
done

branch=$(git symbolic-ref --short HEAD 2>/dev/null) || {
  echo "This checkout is detached. Check out the branch the work is on." >&2
  exit 1
}
case $branch in
  main | staging)
    echo "Refusing to open a pull request from $branch." >&2
    exit 1
    ;;
esac
if [ -n "$(git status --porcelain)" ]; then
  echo "Commit or stash changes before opening the pull request." >&2
  exit 1
fi

if [ -z "${REPO:-}" ]; then
  REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
fi
export REPO
dir=$(cd "$(dirname "$0")" && pwd)
CLOSING_RE='(^|[^[:alnum:]_])(close[sd]?|fix(e[sd])?|resolve[sd]?):? +#'

if ! git rev-parse --verify --quiet origin/staging >/dev/null; then
  git fetch origin staging
fi

pr=""
pr_json=""
if pr_json=$(gh pr view "$branch" --repo "$REPO" --json number,baseRefName,body,state 2>/dev/null) && [ "$(jq -r .state <<<"$pr_json")" = OPEN ]; then
  pr=$(jq -r .number <<<"$pr_json")
fi

if [ -z "$issues" ]; then
  if [ -z "$pr" ]; then
    echo "usage: bash scripts/finish-issue.sh [--dry-run] <issue-number> [more issues]" >&2
    exit 2
  fi
  issues=$(printf '%s\n' "$(jq -r .body <<<"$pr_json")" | grep -oiE "${CLOSING_RE}[0-9]+" | grep -oE '[0-9]+$' | sort -u || true)
  if [ -z "$issues" ]; then
    echo "PR #$pr closes no issues. Pass the issue numbers." >&2
    exit 2
  fi
fi

base=staging
if [ -n "$pr" ]; then
  base=$(jq -r .baseRefName <<<"$pr_json")
else
  best=""
  for b in $(git for-each-ref --format='%(refname:short)' refs/heads); do
    case $b in
      "$branch" | main | staging) continue ;;
    esac
    if git merge-base --is-ancestor "$b" HEAD; then
      if [ -z "$best" ] || git merge-base --is-ancestor "$best" "$b"; then
        best=$b
      fi
    fi
  done
  if [ -n "$best" ] && ! git merge-base --is-ancestor "$best" origin/staging; then
    base=$best
  fi
fi

if [ "$base" = staging ]; then
  tip=origin/staging
else
  tip=$base
fi
if ! git rev-parse --verify --quiet "$tip" >/dev/null; then
  echo "Cannot find $tip." >&2
  exit 1
fi
count=$(git rev-list --count "$tip..HEAD")

title=$(git log -1 --format=%s)
body=""
for n in $issues; do
  body="${body}Closes #${n}"$'\n'
done

if [ -z "$pr" ] && [ "$count" -eq 0 ]; then
  echo "No commits on $branch that $tip does not already have." >&2
  exit 1
fi

if [ "$dry" -eq 1 ]; then
  if [ "$count" -gt 0 ]; then
    echo "Would push $branch to origin."
  else
    echo "$branch is already on origin."
  fi
  if [ -z "$pr" ]; then
    echo "Would open a pull request into $base."
    echo "Title: $title"
    printf '%s' "$body"
  else
    echo "Pull request #$pr already exists, into $base."
  fi
  echo "Would request reviewers from .github/reviewers.txt, except the author."
  DRY_RUN=1 bash "$dir/set-board-status.sh" --status "In review" $issues
  if [ -n "$pr" ]; then
    DRY_RUN=1 bash "$dir/request-reviewers.sh" "$pr"
  fi
  exit 0
fi

if [ "$count" -gt 0 ]; then
  git push -u origin HEAD
fi

if [ -z "$pr" ]; then
  gh pr create --repo "$REPO" --base "$base" --head "$branch" --title "$title" --body "$body" >/dev/null
  pr=$(gh pr view "$branch" --repo "$REPO" --json number --jq .number)
  echo "Opened #$pr into $base."
else
  existing=$(jq -r '.body // ""' <<<"$pr_json")
  extra=""
  for n in $issues; do
    if ! printf '%s\n' "$existing" | grep -qiE "${CLOSING_RE}${n}([^0-9]|$)"; then
      extra="${extra}Closes #${n}"$'\n'
    fi
  done
  if [ -n "$extra" ]; then
    gh pr edit "$pr" --repo "$REPO" --body "${existing}"$'\n'"${extra}" >/dev/null
    echo "Added closing lines to #$pr."
  fi
fi

fail=0
bash "$dir/request-reviewers.sh" "$pr" || fail=1
bash "$dir/set-board-status.sh" --status "In review" --add $issues || fail=1
exit "$fail"

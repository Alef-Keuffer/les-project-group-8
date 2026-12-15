#!/usr/bin/env bash
# Request the people in .github/reviewers.txt on a pull request, except its author
# and anyone already asked or already reviewing.
#
#   bash scripts/request-reviewers.sh [pr-number ...]
#
# With no numbers, PR is used when set, otherwise every open pull request that
# does not target main and is not a draft. A miss only warns. The command exits
# non-zero when a named pull request could not be updated.
#
# DRY_RUN=1 prints the requests and writes nothing.
set -euo pipefail
export GH_PROMPT_DISABLED=1

dry=0
if [ "${DRY_RUN:-}" = 1 ]; then dry=1; fi

if [ -z "${REPO:-}" ]; then
  REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
fi

root=$(git rev-parse --show-toplevel)
file="$root/.github/reviewers.txt"
if [ ! -f "$file" ]; then
  echo "Missing $file" >&2
  exit 1
fi

team=""
while IFS= read -r line || [ -n "$line" ]; do
  line=${line%%#*}
  line=$(printf '%s' "$line" | tr -d '[:space:]')
  [ -z "$line" ] && continue
  team="$team $line"
done < "$file"
if [ -z "$team" ]; then
  echo "$file lists nobody." >&2
  exit 1
fi

cli=""
while [ $# -gt 0 ]; do
  case $1 in
    *[!0-9]*) echo "not a pull request number: $1" >&2; exit 2 ;;
    *) cli="$cli $1"; shift ;;
  esac
done

if [ -z "$cli" ] && [ -n "${PR:-}" ]; then
  cli=$PR
fi
explicit=0
if [ -n "$cli" ]; then explicit=1; fi

if [ "$explicit" -eq 0 ]; then
  cli=$(gh pr list --repo "$REPO" --state open --limit 200 --json number,baseRefName,isDraft \
    --jq '.[] | select(.baseRefName != "main" and .isDraft == false) | .number') || {
    echo "::warning::Could not list open pull requests."
    exit 0
  }
fi

fail=0
for pr in $cli; do
  if ! meta=$(gh pr view "$pr" --repo "$REPO" --json author,isDraft,baseRefName,reviewRequests,reviews); then
    echo "::warning::Could not read #$pr."
    if [ "$explicit" -eq 1 ]; then fail=1; fi
    continue
  fi
  draft=$(jq -r .isDraft <<<"$meta")
  base=$(jq -r .baseRefName <<<"$meta")
  if [ "$draft" = true ] || [ "$base" = main ]; then
    echo "Skipping #$pr."
    continue
  fi
  author=$(jq -r .author.login <<<"$meta")
  already=$(jq -r '[.reviewRequests[].login, .reviews[].author.login] | unique | .[]' <<<"$meta")
  want=""
  for login in $team; do
    if printf '%s\n' "$author" "$already" | grep -ixq "$login"; then
      continue
    fi
    if [ -z "$want" ]; then want=$login; else want="$want,$login"; fi
  done
  if [ -z "$want" ]; then
    echo "Reviewers already set on #$pr."
    continue
  fi
  if [ "$dry" -eq 1 ]; then
    echo "Would request $want on #$pr."
    continue
  fi
  if ! gh pr edit "$pr" --repo "$REPO" --add-reviewer "$want" >/dev/null; then
    echo "::warning::Could not request reviewers on #$pr."
    if [ "$explicit" -eq 1 ]; then fail=1; fi
    continue
  fi
  echo "Requested $want on #$pr."
done

exit "$fail"

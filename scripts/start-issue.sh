#!/usr/bin/env bash
# Assign @me to a story, Task or Bug and set it In progress before the first commit.
# A parent user story that is still To do moves too. Epics are refused.
set -euo pipefail
export GH_PROMPT_DISABLED=1

dry=0
if [ "${1:-}" = --dry-run ]; then
  dry=1
  shift
fi
if [ $# -ne 1 ] || ! printf '%s\n' "$1" | grep -Eq '^[0-9]+$'; then
  echo "usage: bash scripts/start-issue.sh [--dry-run] <issue-number>" >&2
  exit 2
fi
n=$1
dir=$(cd "$(dirname "$0")" && pwd)

if [ -z "${REPO:-}" ]; then
  REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
fi
export REPO
owner=${REPO%/*}
name=${REPO#*/}

json=$(gh api graphql -f query='query($o:String!,$r:String!,$n:Int!){repository(owner:$o,name:$r){issue(number:$n){labels(first:20){nodes{name}}}}}' \
  -f o="$owner" -f r="$name" -F n="$n")
if [ "$(jq -r '.data.repository.issue' <<<"$json")" = null ]; then
  echo "Issue #$n was not found in $REPO." >&2
  exit 1
fi
if [ "$(jq -r 'any(.data.repository.issue.labels.nodes[]; .name=="epic")' <<<"$json")" = true ]; then
  echo "Issue #$n is an epic. Epics stay where they are; start one of its stories or tasks." >&2
  exit 1
fi

if [ "$dry" -eq 1 ]; then
  echo "Would assign #$n to @me."
  DRY_RUN=1 bash "$dir/set-board-status.sh" --add "$n"
  exit 0
fi

gh issue edit "$n" --repo "$REPO" --add-assignee @me
bash "$dir/set-board-status.sh" --add "$n"

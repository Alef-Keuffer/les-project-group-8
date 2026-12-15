#!/usr/bin/env bash
# Set Status on the current iteration board.
#
#   bash scripts/set-board-status.sh [--status "In progress"] [--add] [issues]
#   bash scripts/set-board-status.sh --status "In review" [issues]
#
# Default status is "In progress". With no issue numbers, every open pull
# request that does not target main is scanned, and each issue its body closes
# (Closes, Fixes, Resolves) is moved when the move is still a step forward.
# "In progress" moves "To do" or an empty status, and a parent user story that
# is still there. "In review" moves "To do", an empty status, or "In progress",
# and does not touch the parent story. Epics are never moved. "Done" and
# "Not Planned" stay as they are.
#
# With issue numbers, those issues are moved and the command exits non-zero if
# one of them did not reach the status (or a later one). --add puts a missing
# issue on the board first, and for "In progress" also moves "Not Planned".
# A miss while scanning only warns, and the command exits 0.
#
# DRY_RUN=1 prints the moves and writes nothing.
set -euo pipefail
export GH_PROMPT_DISABLED=1

dry=0
if [ "${DRY_RUN:-}" = 1 ]; then dry=1; fi

add=0
status_name="In progress"
cli=""
while [ $# -gt 0 ]; do
  case $1 in
    --add) add=1; shift ;;
    --status)
      shift
      status_name=${1:-}
      if [ -z "$status_name" ]; then
        echo "usage: --status \"In progress\" | \"In review\"" >&2
        exit 2
      fi
      shift
      ;;
    --) shift; break ;;
    -*) echo "unknown option: $1" >&2; exit 2 ;;
    *) cli="$cli $1"; shift ;;
  esac
done
case $status_name in
  "In progress" | "In review") ;;
  *) echo "status must be \"In progress\" or \"In review\"." >&2; exit 2 ;;
esac
for n in $cli; do
  case $n in
    *[!0-9]*) echo "not an issue number: $n" >&2; exit 2 ;;
  esac
done

if [ -z "${REPO:-}" ]; then
  REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
fi
owner=${REPO%/*}
name=${REPO#*/}
# Same character as the board title: "Group 8 — Iteration N".
prefix="Group 8 — Iteration"
CLOSING_RE='(^|[^[:alnum:]_])(close[sd]?|fix(e[sd])?|resolve[sd]?):? +#[0-9]+'

find_project() {
  local cursor="" page has num best=0
  while true; do
    if [ -z "$cursor" ]; then
      page=$(gh api graphql -f query='query($o:String!){organization(login:$o){projectsV2(first:50){pageInfo{hasNextPage endCursor}nodes{number title closed}}}}' -f o="$owner") || return 1
    else
      page=$(gh api graphql -f query='query($o:String!,$c:String!){organization(login:$o){projectsV2(first:50,after:$c){pageInfo{hasNextPage endCursor}nodes{number title closed}}}}' -f o="$owner" -f c="$cursor") || return 1
    fi
    num=$(jq --arg prefix "$prefix" '[.data.organization.projectsV2.nodes[] | select(.closed | not) | select(.title | startswith($prefix))] | max_by(.number) | .number // 0' <<<"$page") || return 1
    if [ "$num" -gt "$best" ]; then best=$num; fi
    has=$(jq -r '.data.organization.projectsV2.pageInfo.hasNextPage' <<<"$page") || return 1
    if [ "$has" != true ]; then break; fi
    cursor=$(jq -r '.data.organization.projectsV2.pageInfo.endCursor' <<<"$page") || return 1
  done
  if [ "$best" -eq 0 ]; then return 1; fi
  printf '%s\n' "$best"
}

if ! proj=$(find_project); then
  echo "::warning::Could not find the open iteration board."
  if [ -n "$cli" ]; then exit 1; fi
  exit 0
fi
echo "Iteration board #$proj."

meta=$(gh api graphql -f query='query($o:String!,$n:Int!){organization(login:$o){projectV2(number:$n){id field(name:"Status"){... on ProjectV2SingleSelectField{id options{id name}}}}}}' -f o="$owner" -F n="$proj") || {
  echo "::warning::Could not read the iteration board."
  if [ -n "$cli" ]; then exit 1; fi
  exit 0
}
pid=$(jq -r '.data.organization.projectV2.id // empty' <<<"$meta")
field=$(jq -r '.data.organization.projectV2.field.id // empty' <<<"$meta")
opt=$(jq -r --arg name "$status_name" 'first(.data.organization.projectV2.field.options[]? | select(.name==$name) | .id) // empty' <<<"$meta")
if [ -z "$pid" ] || [ -z "$field" ] || [ -z "$opt" ]; then
  echo "::warning::The iteration board has no Status option named $status_name."
  exit 0
fi

fetch_issue() {
  gh api graphql -f query='query($o:String!,$r:String!,$n:Int!){repository(owner:$o,name:$r){issue(number:$n){id number labels(first:20){nodes{name}} parent{number labels(first:20){nodes{name}}} projectItems(first:20){nodes{id project{number} fieldValueByName(name:"Status"){... on ProjectV2ItemFieldSingleSelectValue{name}}}}}}}' \
    -f o="$owner" -f r="$name" -F n="$1"
}

item_id() {
  jq -r --argjson p "$proj" 'first(.data.repository.issue.projectItems.nodes[] | select(.project.number==$p) | .id) // empty' <<<"$json"
}

item_status() {
  jq -r --argjson p "$proj" 'first(.data.repository.issue.projectItems.nodes[] | select(.project.number==$p) | .fieldValueByName.name) // empty' <<<"$json"
}

# A move only goes forward. "Not Planned" moves only when someone is starting
# the issue (--add) and the target is "In progress".
wants_move() {
  case $status_name in
    "In progress")
      case $1 in
        "" | "To do") return 0 ;;
        "Not Planned") [ "$add" -eq 1 ]; return ;;
        *) return 1 ;;
      esac
      ;;
    "In review")
      case $1 in
        "" | "To do" | "In progress") return 0 ;;
        *) return 1 ;;
      esac
      ;;
  esac
  return 1
}

set_status() {
  local n=$1 item=$2
  if [ "$dry" -eq 1 ]; then
    echo "Would set #$n to $status_name."
    return 0
  fi
  if ! gh api graphql -f query='mutation($project:ID!,$item:ID!,$field:ID!,$option:String!){updateProjectV2ItemFieldValue(input:{projectId:$project,itemId:$item,fieldId:$field,value:{singleSelectOptionId:$option}}){projectV2Item{id}}}' \
    -f project="$pid" -f item="$item" -f field="$field" -f option="$opt" >/dev/null; then
    echo "::warning::Could not set #$n to $status_name."
    return 1
  fi
  echo "Set #$n to $status_name."
}

add_item() {
  local n=$1 node=$2
  if [ "$dry" -eq 1 ]; then
    echo "Would add #$n to the iteration board."
    return 0
  fi
  if ! gh api graphql -f query='mutation($project:ID!,$content:ID!){addProjectV2ItemById(input:{projectId:$project,contentId:$content}){item{id}}}' \
    -f project="$pid" -f content="$node" >/dev/null; then
    echo "Could not add #$n (it may already be on the board); reading it again."
    return 1
  fi
  echo "Added #$n to the iteration board."
}

seen=""
watch=""
explicit=0
if [ -n "$cli" ]; then explicit=1; fi

move() {
  local n=$1 id st node parent epic
  case " $seen " in
    *" $n "*) return 0 ;;
  esac
  seen="$seen $n"
  if ! json=$(fetch_issue "$n"); then
    echo "::warning::Could not read #$n."
    return 0
  fi
  if [ "$(jq -r '.data.repository.issue' <<<"$json")" = null ]; then
    echo "::warning::#$n is not an issue in $REPO."
    return 0
  fi
  epic=$(jq -r 'any(.data.repository.issue.labels.nodes[]; .name=="epic")' <<<"$json")
  if [ "$epic" = true ]; then
    echo "Skipping #$n; epics are not moved."
    return 0
  fi
  id=$(item_id)
  st=$(item_status)
  node=$(jq -r '.data.repository.issue.id' <<<"$json")
  if [ -z "$id" ] && [ "$add" -eq 1 ]; then
    add_item "$n" "$node" || true
    if [ "$dry" -eq 1 ]; then
      id=dry
      st="To do"
    elif json=$(fetch_issue "$n"); then
      id=$(item_id)
      st=$(item_status)
    fi
  fi
  if [ -z "$id" ]; then
    echo "Skipping #$n; not on the iteration board."
  elif wants_move "$st"; then
    set_status "$n" "$id" || true
  fi
  # The story starts when its first task does. A task's PR does not put the
  # story In review; that happens when a PR body closes the story itself.
  if [ "$status_name" != "In progress" ]; then return 0; fi
  parent=$(jq -r '.data.repository.issue.parent | select(. != null) | select(any(.labels.nodes[]; .name=="user-story")) | .number // empty' <<<"$json")
  if [ -n "$parent" ]; then
    if [ "$explicit" -eq 1 ]; then watch="$watch $parent"; fi
    move "$parent"
  fi
}

if [ "$explicit" -eq 1 ]; then
  for n in $cli; do
    watch="$watch $n"
    move "$n"
  done
else
  if [ -n "${PR:-}" ]; then
    prs=$PR
  else
    prs=$(gh pr list --repo "$REPO" --state open --limit 200 --json number,baseRefName,isDraft \
      --jq '.[] | select(.baseRefName != "main" and .isDraft == false) | .number') || {
      echo "::warning::Could not list open pull requests."
      exit 0
    }
  fi
  for pr in $prs; do
    if ! meta=$(gh pr view "$pr" --repo "$REPO" --json body,isDraft); then
      echo "::warning::Could not read #$pr."
      continue
    fi
    if [ "$(jq -r .isDraft <<<"$meta")" = true ]; then
      continue
    fi
    body=$(jq -r .body <<<"$meta")
    numbers=$(printf '%s\n' "$body" | grep -oiE "$CLOSING_RE" | grep -oE '[0-9]+$' | sort -u || true)
    for n in $numbers; do
      move "$n"
    done
  done
fi

fail=0
if [ "$dry" -eq 0 ] && [ "$explicit" -eq 1 ]; then
  for n in $watch; do
    if ! json=$(fetch_issue "$n"); then
      echo "Could not read #$n after the update." >&2
      fail=1
      continue
    fi
    if [ "$(jq -r 'any(.data.repository.issue.labels.nodes[]; .name=="epic")' <<<"$json")" = true ]; then
      continue
    fi
    st=$(item_status)
    case $status_name in
      "In progress") ok="|In progress|In review|Done|" ;;
      "In review") ok="|In review|Done|" ;;
    esac
    case "$ok" in
      *"|$st|"*) ;;
      *)
        echo "Issue #$n is still ${st:-off the iteration board}." >&2
        fail=1
        ;;
    esac
  done
fi
exit "$fail"

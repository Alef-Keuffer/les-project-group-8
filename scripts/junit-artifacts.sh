#!/usr/bin/env bash
# Downloads the JUnit results of a test results key and prints the scripts/traceability.py arguments naming them
# (grilling Q21). Usage: scripts/junit-artifacts.sh KEY DIR [--passed]
# For each suite, the newest unexpired `junit-KEY-SUITE` artifact is unzipped into DIR/SUITE/. With --passed, only
# an artifact of a run that concluded `success` counts, since a failed run uploads its XML too (publish.yml).
# A suite with no such artifact is left out, with a note on stderr. Needs GH_TOKEN (actions: read) and GITHUB_REPOSITORY.
set -euo pipefail
key=$1 dir=$2 passed=${3:-}
args=(--key "$key")
for suite in backend e2e; do
  found=""
  # "<artifact id> <run id> <head sha>", newest first, so the output names the run and commit the results came from.
  while read -r id run sha; do
    if [ -z "$passed" ] || [ "$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$run" --jq .conclusion)" = success ]; then
      found="$id $run $sha"
      break
    fi
  done < <(gh api "repos/$GITHUB_REPOSITORY/actions/artifacts?name=junit-$key-$suite&per_page=100" \
    --jq '.artifacts[] | select(.expired | not) | "\(.id) \(.workflow_run.id) \(.workflow_run.head_sha)"')
  if [ -z "$found" ]; then
    echo "No junit-$key-$suite${passed:+ from a passed run} yet." >&2
    continue
  fi
  read -r id run sha <<< "$found"
  mkdir -p "$dir/$suite"
  gh api "repos/$GITHUB_REPOSITORY/actions/artifacts/$id/zip" > "$dir/$suite.zip"
  unzip -q -o "$dir/$suite.zip" -d "$dir/$suite"
  args+=(--junit "$suite=$dir/$suite/junit.xml" --run "$suite=$run:$sha")
done
echo "${args[*]}"

#!/usr/bin/env bash
# Downloads the JUnit results of a test results key and prints the scripts/traceability.py arguments naming them
# (grilling Q21). Usage: scripts/junit-artifacts.sh KEY DIR [--passed]
# For each suite, the newest unexpired `junit-KEY-SUITE` artifact is unzipped into DIR/SUITE/. With --passed, only
# an artifact whose uploading job (`test` for backend, `e2e` for e2e) concluded `success` counts, since a failed job
# uploads its XML too (publish.yml); another job of the run failing does not matter. --run names the run's event,
# so results from a PR run read "PR head <sha>". A suite with no such artifact is left out, with a note on stderr.
# Needs GH_TOKEN (actions: read) and GITHUB_REPOSITORY. Self-check: scripts/junit-artifacts.test.sh.
set -euo pipefail
key=$1 dir=$2 passed=""
[ "${3:-}" = --passed ] && passed=1
args=(--key "$key")
for suite in backend e2e; do
  found=""
  job=$([ "$suite" = backend ] && echo test || echo e2e)
  # "<artifact id> <run id> <head sha>", newest first, so the output names the run and commit the results came from.
  while read -r id run sha; do
    # A called workflow's job is named "<caller job> / <job>".
    if [ -z "$passed" ] || [ "$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$run/jobs" --jq \
      "[.jobs[] | select(.name == \"$job\" or (.name | endswith(\" / $job\")))][0].conclusion")" = success ]; then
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
  event=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$run" --jq .event)
  mkdir -p "$dir/$suite"
  gh api "repos/$GITHUB_REPOSITORY/actions/artifacts/$id/zip" > "$dir/$suite.zip"
  unzip -q -o "$dir/$suite.zip" -d "$dir/$suite"
  args+=(--junit "$suite=$dir/$suite/junit.xml" --run "$suite=$run:$sha:$event")
done
echo "${args[*]}"

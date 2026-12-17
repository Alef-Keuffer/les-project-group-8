#!/usr/bin/env bash
# Self-check for junit-artifacts.sh against a fake `gh` that answers from JSON fixtures through jq: --passed judges
# an artifact by the job that uploaded it, not the whole run, and --run names a PR run's event.
set -euo pipefail
script="$(cd "$(dirname "$0")" && pwd)/junit-artifacts.sh"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin" "$work/api" "$work/zip"
cat > "$work/bin/gh" <<'GH'
#!/usr/bin/env bash
# gh api PATH [--jq EXPR]: the fixture named after PATH, filtered by EXPR.
path=${2#repos/o/r/}
file="$FIXTURES/$(printf %s "$path" | tr '/?&=' '____')"
[ -f "$file" ] || { echo "fake gh: no fixture for $path" >&2; exit 1; }
if [ "${3:-}" = --jq ]; then jq -r "$4" "$file"; else cat "$file"; fi
GH
chmod +x "$work/bin/gh"
fixture() { printf %s "$2" > "$work/api/$(printf %s "$1" | tr '/?&=' '____')"; }
artifact() { echo "{\"id\": $1, \"expired\": false, \"workflow_run\": {\"id\": $2, \"head_sha\": \"sha$2\"}}"; }
run() { fixture "actions/runs/$1" "{\"event\": \"$2\", \"conclusion\": \"failure\"}"; fixture "actions/runs/$1/jobs" "{\"jobs\": $3}"; }

# Backend: the newest artifact's `test` job failed; the older one's passed though another job failed its run.
fixture "actions/artifacts?name=junit-k-backend&per_page=100" "{\"artifacts\": [$(artifact 3 30), $(artifact 2 20)]}"
run 30 push '[{"name": "test", "conclusion": "failure"}, {"name": "changes", "conclusion": "success"}]'
run 20 push '[{"name": "test", "conclusion": "success"}, {"name": "coverage", "conclusion": "failure"}]'
# E2E: a PR run, called from another workflow, so its job is "<caller> / e2e".
fixture "actions/artifacts?name=junit-k-e2e&per_page=100" "{\"artifacts\": [$(artifact 5 50)]}"
run 50 pull_request '[{"name": "e2e / e2e", "conclusion": "success"}]'
echo '<testsuites/>' > "$work/zip/junit.xml"
for id in 2 3 5; do (cd "$work/zip" && zip -q - junit.xml > "$work/api/actions_artifacts_${id}_zip"); done

export PATH="$work/bin:$PATH" FIXTURES="$work/api" GITHUB_REPOSITORY=o/r
out="$(bash "$script" k "$work/out" --passed 2> /dev/null)"
[[ $out == *"--run backend=20:sha20:push"* ]] || { echo "FAIL: --passed did not judge by the test job: $out"; exit 1; }
[[ $out == *"--run e2e=50:sha50:pull_request"* ]] || { echo "FAIL: e2e from a PR run: $out"; exit 1; }
[ -f "$work/out/backend/junit.xml" ] || { echo "FAIL: backend JUnit not unzipped"; exit 1; }

out="$(bash "$script" k "$work/out2" anything 2> /dev/null)"
[[ $out == *"--run backend=30:sha30:push"* ]] || { echo "FAIL: a third argument other than --passed filtered: $out"; exit 1; }
echo "junit-artifacts.sh: ok"

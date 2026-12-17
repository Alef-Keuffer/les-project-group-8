#!/usr/bin/env bash
# Self-check for test-key.sh: the same tree gives the same key, a docs/ change keeps it, a backend/ change does not.
set -euo pipefail
key_script="$(cd "$(dirname "$0")" && pwd)/test-key.sh"
repo="$(mktemp -d)"
trap 'rm -rf "$repo"' EXIT
cd "$repo"
git init -q
git config user.email check@example.com
git config user.name check
mkdir -p backend docs .github/workflows
echo app > backend/app.py
echo doc > docs/readme.md
echo ci > .github/workflows/backend-ci.yml
git add -A && git commit -qm one

first="$(bash "$key_script")"
[ "$first" = "$(bash "$key_script" HEAD)" ] || { echo "FAIL: same tree gave two keys"; exit 1; }

echo more >> docs/readme.md && git commit -qam docs
[ "$first" = "$(bash "$key_script")" ] || { echo "FAIL: a docs/ change changed the key"; exit 1; }

echo more >> backend/app.py && git commit -qam backend
[ "$first" != "$(bash "$key_script")" ] || { echo "FAIL: a backend/ change kept the key"; exit 1; }

second="$(bash "$key_script")"
echo more >> .github/workflows/backend-ci.yml && git commit -qam ci
[ "$second" != "$(bash "$key_script" HEAD)" ] || { echo "FAIL: a workflow change kept the key"; exit 1; }
echo "test-key.sh: ok"

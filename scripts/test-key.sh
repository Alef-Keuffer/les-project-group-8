#!/usr/bin/env bash
# Prints the key of the test results at a commit (default HEAD): the hash of the git trees the tests depend on.
# A commit that changes none of them (docs only, say) keeps the key, so its JUnit artifact `junit-<key>-<suite>`
# can be reused instead of rerunning the tests (grilling Q21). Self-check: scripts/test-key.test.sh.
set -euo pipefail
git ls-tree "${1:-HEAD}" -- backend frontend supabase scripts/local-supabase.sh \
  .github/workflows/backend-ci.yml .github/workflows/e2e.yml | git hash-object --stdin

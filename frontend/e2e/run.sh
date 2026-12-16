#!/usr/bin/env bash
# Runs the Playwright specs against a throwaway local Supabase (ADR 0005): a fresh
# stack from scripts/local-supabase.sh, every migration in backend/migrations/
# applied in sorted order, and the stack removed on exit. Needs Docker and the
# Supabase CLI. Extra arguments go to `playwright test`. SHOWCASE="desktop mobile"
# runs Playwright once per viewport, each against an empty database, on the same
# stack and the same build.
set -euo pipefail
cd "$(dirname "$0")/../.."

# Started, migrated and described by the same script as Backend CI's integration tests.
trap 'supabase stop --no-backup > /dev/null' EXIT
scripts/local-supabase.sh start
# Assigned first, so set -e stops here if the script fails.
# DATABASE_URL and JWKS_URL are Flask's; SUPABASE_* are SvelteKit's, seed.ts's and pool.ts's.
env_lines=$(scripts/local-supabase.sh env)
set -a
eval "$env_lines"
set +a

# Playwright starts Flask with `flask`: use the backend's venv when there is one.
if [ -d backend/.venv ]; then
	export PATH="$PWD/backend/.venv/bin:$PATH"
fi

cd frontend
# Once, for every viewport: playwright.config.ts only previews it.
pnpm exec vite build

read -ra viewports <<< "${SHOWCASE:-}"
[ "${#viewports[@]}" -gt 0 ] || viewports=('')
for i in "${!viewports[@]}"; do
	if [ "$i" -gt 0 ]; then
		# An empty database for the next viewport, without restarting the stack.
		(cd .. && supabase db reset --no-seed && scripts/local-supabase.sh migrate)
	fi
	SHOWCASE=${viewports[$i]} pnpm exec playwright test "$@"
done

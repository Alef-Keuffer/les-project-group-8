#!/usr/bin/env bash
# Runs the Playwright specs against a throwaway local Supabase (ADR 0005): a fresh
# stack, every migration in backend/migrations/ applied in sorted order, and the
# stack removed on exit. Needs Docker and the Supabase CLI. Extra arguments go to
# `playwright test`. SHOWCASE="desktop mobile" runs Playwright once per viewport,
# each against an empty database, on the same stack and the same build.
set -euo pipefail
export LC_ALL=C # sorts 003_ before 003a_, the order the hosted project was migrated in
cd "$(dirname "$0")/../.."

# The hosted project signs with ES256, so the local one does too (ADR 0001).
keys=supabase/signing_keys.json
if [ ! -s "$keys" ]; then
	echo '[]' > "$keys"
	# Removed on failure, or the next run would see a non-empty file and skip this.
	supabase gen signing-key --algorithm ES256 --append < /dev/null || { rm -f "$keys"; exit 1; }
fi

# A stack left over from a killed run would already hold the migrations.
supabase stop --no-backup > /dev/null 2>&1 || true
trap 'supabase stop --no-backup > /dev/null' EXIT
supabase start

# psql inside the database container, so the host needs no Postgres client.
db=supabase_db_$(sed -n 's/^project_id = "\(.*\)"$/\1/p' supabase/config.toml)
migrate() {
	for migration in backend/migrations/*.sql; do
		echo "Applying $migration"
		docker exec -i "$db" \
			psql -q -U postgres -d postgres -v ON_ERROR_STOP=1 < "$migration"
	done
}
migrate

# Prefixed, because the CLI's API_URL is Supabase's while the frontend's is Flask's.
# Assigned first, so set -e stops here if `supabase status` fails.
status=$(supabase status -o env)
eval "$(sed 's/^/LOCAL_/' <<< "$status")"
export SUPABASE_URL=$LOCAL_API_URL
export SUPABASE_PUBLISHABLE_KEY=$LOCAL_PUBLISHABLE_KEY
export SUPABASE_KEY=$LOCAL_SECRET_KEY # Flask's
export DATABASE_URL=$LOCAL_DB_URL # Flask's transaction connection

# Playwright starts Flask with `flask`: use the backend's venv when there is one.
if [ -d backend/.venv ]; then
	export PATH="$PWD/backend/.venv/bin:$PATH"
fi

if [ "${E2E_DB_TESTS:-}" = 1 ]; then
	(cd backend && python -m pytest -q tests/integration/test_pool_deletion_concurrency.py)
fi

cd frontend
# Once, for every viewport: playwright.config.ts only previews it.
pnpm exec vite build

read -ra viewports <<< "${SHOWCASE:-}"
[ "${#viewports[@]}" -gt 0 ] || viewports=('')
for i in "${!viewports[@]}"; do
	if [ "$i" -gt 0 ]; then
		# An empty database for the next viewport, without restarting the stack.
		(cd .. && supabase db reset --no-seed && migrate)
	fi
	SHOWCASE=${viewports[$i]} pnpm exec playwright test "$@"
done

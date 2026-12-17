#!/usr/bin/env bash
# Deploy the backend as a Cloudflare Python Worker.
#
# Wrangler attaches every file under the entry point's directory to the bundle, so
# deploying from backend/ would upload local virtualenvs and tests. Stage only the
# Worker's Python code and dependencies in a temporary directory, then deploy from there.
#
#   ./deploy-worker.sh --env staging
#   ./deploy-worker.sh --dry-run --outdir /tmp/worker-bundle
set -euo pipefail
cd "$(dirname "$0")"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
stage="$work/app"
mkdir -p "$stage"

cp pyproject.toml wrangler.jsonc worker.py app.py "$stage/"
cp -R shared users pools picks resolutions scores "$stage/"
find "$stage" -name '__pycache__' -type d -prune -exec rm -rf {} +

cd "$stage"
UV_PROJECT_ENVIRONMENT="$work/venv" uv run pywrangler sync
rm -rf .venv-workers
npx --yes wrangler deploy "$@"

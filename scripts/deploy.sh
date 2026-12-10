#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

project_ref="${SUPABASE_PROJECT_REF:-jcxbdufwhmxyzvatphkm}"
supabase db push --remote="${IGLOO_DATABASE_URL:-$project_ref}" --include-all --yes

# MCP checks its OAuth JWT, hook checks an agent key, and embed checks its shared header.
supabase functions deploy mcp hook embed --remote="$project_ref" --use-api --no-verify-jwt
./scripts/set-secrets.sh

if [[ -f web/package.json ]]; then
  cd web
  pnpm build
  pnpm wrangler deploy
fi

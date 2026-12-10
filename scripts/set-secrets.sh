#!/usr/bin/env bash
set +x
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

project_ref="${SUPABASE_PROJECT_REF:-jcxbdufwhmxyzvatphkm}"
export IGLOO_EMBED_URL="${IGLOO_EMBED_URL:-https://${project_ref}.supabase.co/functions/v1/embed}"

if [[ -z "${SUPABASE_SERVICE_ROLE_KEY:-}" ]]; then
  SUPABASE_SERVICE_ROLE_KEY="$(
    supabase projects api-keys --remote="$project_ref" --reveal --output json |
      jq -er '.[] | select(.name == "service_role") | .api_key | strings | select(startswith("eyJ"))'
  )"
fi
export SUPABASE_SERVICE_ROLE_KEY

if [[ -z "${IGLOO_DATABASE_URL:-}" ]]; then
  export PGPASSWORD="${SUPABASE_DB_PASSWORD:?Set SUPABASE_DB_PASSWORD or IGLOO_DATABASE_URL}"
  IGLOO_DATABASE_URL="postgresql://postgres.${project_ref}@${SUPABASE_POOLER_HOST:-aws-2-us-east-1.pooler.supabase.com}:5432/postgres?sslmode=require"
fi

psql -X -q -v ON_ERROR_STOP=1 "$IGLOO_DATABASE_URL" <<'SQL'
\getenv embed_url IGLOO_EMBED_URL
\getenv embed_key SUPABASE_SERVICE_ROLE_KEY
begin;
select pg_advisory_xact_lock(hashtext('igloo embed vault secrets')) as locked \gset

with changes(name, secret) as (
  values ('igloo_embed_url', :'embed_url'), ('igloo_embed_service_key', :'embed_key')
)
select case when v.id is null then vault.create_secret(c.secret, c.name)::text
            else vault.update_secret(v.id, c.secret)::text end
from changes c left join vault.secrets v on v.name = c.name
\g /dev/null
commit;
SQL
printf '%s\n' 'Embedding credentials saved to Vault.'

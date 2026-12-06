#!/usr/bin/env bash
# Restore a Lovable Cloud database export (pg_dump custom format) into your own Supabase project.
#
# Usage:
#   export TARGET_DB_URL='postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres'
#   bash scripts/migrate/restore-db.sh path/to/lovable_export.backup
#
# Needs pg_restore/psql >= 17 (the Lovable database runs PostgreSQL 17).
# Use the SESSION pooler (port 5432) or the direct connection, not the transaction pooler (6543).
# Run it against a NEW, EMPTY Supabase project. It is not meant to be re-run on the same project.
set -euo pipefail

DUMP="${1:?usage: restore-db.sh <export.backup>}"
: "${TARGET_DB_URL:?set TARGET_DB_URL to the new Supabase connection string}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

ver="$(pg_restore --version | grep -oE '[0-9]+' | head -1)"
if [ "$ver" -lt 17 ]; then echo "pg_restore $ver found; need >= 17" >&2; exit 1; fi

psql_t() { psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -q "$@"; }

echo "==> 1/7 Inspecting the export"
pg_restore -l "$DUMP" > "$WORK/toc.all"
echo "    $(wc -l < "$WORK/toc.all") TOC entries"

echo "==> 2/7 Extensions used by the app (vector, pg_cron, pgcrypto)"
psql_t <<'SQL'
create extension if not exists pgcrypto with schema extensions;
create extension if not exists vector with schema extensions;
create extension if not exists pg_cron;
SQL

echo "==> 3/7 Auth users and identities (passwords keep working: bcrypt hashes are copied)"
# users before identities (identities.user_id references users.id)
{ grep -E "TABLE DATA auth users " "$WORK/toc.all" || true; grep -E "TABLE DATA auth identities " "$WORK/toc.all" || true; } > "$WORK/toc.auth"
if [ -s "$WORK/toc.auth" ]; then
  pg_restore --data-only --no-owner -L "$WORK/toc.auth" -d "$TARGET_DB_URL" "$DUMP"
else
  echo "    (no auth.users data found in export — users will need to sign up again)"
fi

echo "==> 4/7 public schema: tables, functions, RLS policies, grants and data"
# Everything in schema public. The default Supabase project already has an empty public schema,
# so the CREATE SCHEMA entry itself is skipped.
grep -E "^[0-9]+; [0-9]+ [0-9]+ [A-Z ]+ public " "$WORK/toc.all" | grep -v " SCHEMA - public " > "$WORK/toc.public"
# Grants that name Lovable-internal roles can fail harmlessly; review any other error printed here.
pg_restore --no-owner -L "$WORK/toc.public" -d "$TARGET_DB_URL" "$DUMP" || echo "    pg_restore reported errors above — review them (ACL errors for missing roles are expected)"

echo "==> 5/7 App objects that live outside public: triggers on auth.*, storage policies"
grep -E "TRIGGER auth |POLICY storage objects " "$WORK/toc.all" > "$WORK/toc.extra" || true
if [ -s "$WORK/toc.extra" ]; then
  # Supabase's default storage policies may already exist under the same name; continue past those.
  pg_restore --no-owner -L "$WORK/toc.extra" -d "$TARGET_DB_URL" "$DUMP" || echo "    (some entries already existed — check the messages above)"
fi

echo "==> 6/7 Storage buckets (rows only; upload the files with upload-storage.ts)"
grep -E "TABLE DATA storage buckets " "$WORK/toc.all" > "$WORK/toc.buckets" || true
if [ -s "$WORK/toc.buckets" ]; then
  pg_restore --data-only --no-owner -L "$WORK/toc.buckets" -d "$TARGET_DB_URL" "$DUMP" || true
fi
psql_t -f "$(dirname "$0")/buckets.sql"

echo "==> 7/7 Scheduled jobs (pg_cron)"
psql_t -f "$(dirname "$0")/cron.sql"

echo
echo "Done. Quick check:"
psql "$TARGET_DB_URL" -At -c "select 'users='||count(*) from auth.users union all select 'profiles='||count(*) from public.profiles union all select 'courses='||count(*) from public.courses union all select 'buckets='||count(*) from storage.buckets union all select 'cron_jobs='||count(*) from cron.job"

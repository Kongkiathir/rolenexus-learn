#!/usr/bin/env bash
# Restore the Lovable Cloud export into the self-hosted Supabase on this VPS.
#   bash deploy/vps/restore.sh /srv/rus-edx/backups/<export-file>
set -euo pipefail
DUMP="${1:?usage: restore.sh <export-file>}"
REPO_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
SB=/srv/rus-edx/supabase
sbenv() { grep "^$1=" "$SB/.env" | head -1 | cut -d= -f2-; }
PW="$(sbenv POSTGRES_PASSWORD)"; TENANT="$(sbenv POOLER_TENANT_ID)"
# session-mode pooler on localhost; password percent-encoded for the URL
PW_ENC="$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1],safe=""))' "$PW")"
export TARGET_DB_URL="postgresql://postgres.${TENANT}:${PW_ENC}@127.0.0.1:54322/postgres"
mkdir -p /srv/rus-edx/backups
bash "$REPO_DIR/scripts/migrate/restore-db.sh" "$DUMP" 2>&1 | tee "/srv/rus-edx/backups/restore-$(date +%Y%m%d-%H%M).log"
systemctl restart rus-edx

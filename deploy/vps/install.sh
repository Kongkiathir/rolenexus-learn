#!/usr/bin/env bash
# RUS-EdX — one-time VPS setup (Ubuntu 24.04, run as root from the repo checkout).
#
#   bash deploy/vps/install.sh [--domain rus-edx.site]
#
# Safe on a shared server: installs only what is missing (Docker, Caddy, Node 22, postgresql-client-17),
# puts self-hosted Supabase in /srv/rus-edx/supabase, adds ONE Caddy site file
# (/etc/caddy/sites/rus-edx.caddy), never rewrites the main Caddyfile, never touches ufw or disks.
set -euo pipefail

DOMAIN="rus-edx.site"
while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="$2"; shift 2 ;;
    *) echo "unknown option $1" >&2; exit 1 ;;
  esac
done
[ "$(id -u)" = 0 ] || { echo "run as root" >&2; exit 1; }
REPO_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
log() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }

mkdir -p /srv/rus-edx
avail_gb=$(df -BG --output=avail / | tail -1 | tr -dc 0-9)
[ "$avail_gb" -ge 10 ] || { echo "Need >=10 GB free on / (have ${avail_gb} GB)" >&2; exit 1; }

# ---------------------------------------------------------------- 2. packages
log "System packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q ca-certificates curl gnupg git jq openssl debian-keyring debian-archive-keyring apt-transport-https

if ! command -v caddy >/dev/null; then
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
fi
if ! command -v pg_restore >/dev/null || [ "$(pg_restore --version | grep -oE '[0-9]+' | head -1)" -lt 17 ]; then
  install -d /usr/share/postgresql-common/pgdg
  curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc
  echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $(. /etc/os-release; echo "$VERSION_CODENAME")-pgdg main" > /etc/apt/sources.list.d/pgdg.list
fi
if ! command -v node >/dev/null || [ "$(node -v | cut -c2- | cut -d. -f1)" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
fi
apt-get update -q
need=""; command -v caddy >/dev/null || need="$need caddy"
command -v node >/dev/null || need="$need nodejs"
dpkg -s postgresql-client-17 >/dev/null 2>&1 || need="$need postgresql-client-17"
[ -n "$need" ] && apt-get install -y -q $need
command -v docker >/dev/null || { curl -fsSL https://get.docker.com | sh; }

# Firewall is left untouched (shared server). Supabase ports are bound to 127.0.0.1 only.

# ---------------------------------------------------------------- 4. Supabase
SB=/srv/rus-edx/supabase
if [ ! -f "$SB/.env" ]; then
  log "Self-hosted Supabase (official setup.sh) -> $SB"
  cd /srv/rus-edx
  curl -fsSL https://raw.githubusercontent.com/supabase/supabase/master/docker/setup.sh -o /tmp/supabase-setup.sh
  sh /tmp/supabase-setup.sh -y -p supabase | grep -avE 'KEY|SECRET|PASSWORD|TOKEN|JWT|"k":|"d":'
fi
cd "$SB"
set_env() { # set_env KEY VALUE  (in $SB/.env)
  if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi
}
log "Configure Supabase for https://api.$DOMAIN"
set_env SUPABASE_PUBLIC_URL "https://api.$DOMAIN"
set_env API_EXTERNAL_URL "https://api.$DOMAIN/auth/v1"
set_env SITE_URL "https://$DOMAIN"
set_env ADDITIONAL_REDIRECT_URLS "https://$DOMAIN/**,https://www.$DOMAIN/**,http://localhost:3000/**"
set_env PROXY_DOMAIN "api.$DOMAIN"
set_env ENABLE_PHONE_SIGNUP false
set_env STUDIO_DEFAULT_ORGANIZATION "RUS-EdX"
set_env STUDIO_DEFAULT_PROJECT "rus-edx"
grep -q '^GOOGLE_ENABLED=' .env || printf 'GOOGLE_ENABLED=false\nGOOGLE_CLIENT_ID=\nGOOGLE_SECRET=\n' >> .env

# ports only on localhost (Docker bypasses ufw), Google OAuth + leaked-password check
cp "$REPO_DIR/deploy/vps/docker-compose.rusedx.yml" "$SB/docker-compose.rusedx.yml"
cf="$(grep '^COMPOSE_FILE=' .env | cut -d= -f2-)"
case ":$cf:" in *":docker-compose.rusedx.yml:"*) ;; *) set_env COMPOSE_FILE "$cf:docker-compose.rusedx.yml" ;; esac
chmod 600 .env
docker compose up -d
log "Waiting for Supabase to be healthy"
for i in $(seq 1 60); do
  curl -fsS -o /dev/null http://127.0.0.1:8000/auth/v1/health -H "apikey: $(grep '^ANON_KEY=' .env | cut -d= -f2-)" && break
  sleep 5
done
docker compose ps --format 'table {{.Name}}\t{{.Status}}'

# ---------------------------------------------------------------- 5. Caddy
log "Caddy reverse proxy"
mkdir -p /etc/caddy/sites
grep -q 'import /etc/caddy/sites/\*' /etc/caddy/Caddyfile 2>/dev/null || {
  [ -s /etc/caddy/Caddyfile ] && { echo "Main Caddyfile has no 'import /etc/caddy/sites/*' line — add it, then re-run" >&2; exit 1; }
  echo 'import /etc/caddy/sites/*.caddy' > /etc/caddy/Caddyfile; }
[ -f /etc/caddy/sites/rus-edx.caddy ] && cp /etc/caddy/sites/rus-edx.caddy "/etc/caddy/sites/rus-edx.caddy.bak-$(date +%Y%m%dT%H%M%S)" 2>/dev/null || true
sed "s/__DOMAIN__/$DOMAIN/g" "$REPO_DIR/deploy/vps/rus-edx.caddy" > /etc/caddy/sites/rus-edx.caddy
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
systemctl enable --now caddy
systemctl reload caddy

# ---------------------------------------------------------------- 6. app
bash "$REPO_DIR/deploy/vps/app.sh" --domain "$DOMAIN"

log "Done"
cat <<EOF
App:      https://$DOMAIN            (after DNS points here)
API:      https://api.$DOMAIN        (Supabase; Studio uses DASHBOARD_USERNAME/PASSWORD in $SB/.env)
Secrets:  $SB/.env  and  $REPO_DIR/.env   (root-only)
Next:     bash deploy/vps/restore.sh <lovable-export-file>
EOF

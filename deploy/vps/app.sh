#!/usr/bin/env bash
# Build and (re)start the RUS-EdX web app as a systemd service on 127.0.0.1:3000.
# Re-run after every `git pull` to deploy a new version.
#   bash deploy/vps/app.sh [--domain rus-edx.site]
set -euo pipefail
DOMAIN="rus-edx.site"
[ "${1:-}" = "--domain" ] && DOMAIN="$2"
REPO_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
SB=/srv/rus-edx/supabase
cd "$REPO_DIR"
sbenv() { grep "^$1=" "$SB/.env" | head -1 | cut -d= -f2-; }

# .env: created once from the Supabase secrets; existing values (AI keys etc.) are kept
if [ ! -f .env ]; then
  ANON="$(sbenv ANON_KEY)"; SERVICE="$(sbenv SERVICE_ROLE_KEY)"
  cat > .env <<EOF
VITE_SUPABASE_URL=https://api.$DOMAIN
VITE_SUPABASE_PUBLISHABLE_KEY=$ANON
VITE_SUPABASE_PROJECT_ID=rus-edx
SUPABASE_URL=https://api.$DOMAIN
SUPABASE_PUBLISHABLE_KEY=$ANON
SUPABASE_PROJECT_ID=rus-edx
SUPABASE_SERVICE_ROLE_KEY=$SERVICE
SCORM_LAUNCH_SECRET=$(openssl rand -hex 32)
PAYMENT_DEMO_WEBHOOK_SECRET=$(openssl rand -hex 32)
# Course AI — fill in, then re-run app.sh (see .env.example)
AI_BASE_URL=
AI_API_KEY=
AI_CHAT_MODEL=
AI_EMBED_BASE_URL=
AI_EMBED_API_KEY=
AI_EMBED_MODEL=
EOF
  chmod 600 .env
fi

echo "==> Install dependencies"
npm ci --legacy-peer-deps --no-audit --no-fund 2>/dev/null || npm install --legacy-peer-deps --no-audit --no-fund
echo "==> Build (Node server)"
set -a; . ./.env; set +a
NITRO_PRESET=node-server npx vite build

cat > /etc/systemd/system/rus-edx.service <<EOF
[Unit]
Description=RUS-EdX web app
After=network-online.target docker.service
Wants=network-online.target

[Service]
WorkingDirectory=$REPO_DIR
EnvironmentFile=$REPO_DIR/.env
Environment=NODE_ENV=production HOST=127.0.0.1 PORT=3000
ExecStart=/usr/bin/node $REPO_DIR/.output/server/index.mjs
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable rus-edx >/dev/null 2>&1
systemctl restart rus-edx
sleep 3
curl -fsS -o /dev/null -w "app http %{http_code}\n" http://127.0.0.1:3000/ || { journalctl -u rus-edx -n 30 --no-pager; exit 1; }

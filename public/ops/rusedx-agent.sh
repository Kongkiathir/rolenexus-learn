#!/usr/bin/env bash
# RUS-EdX host agent — runs ON YOUR SERVER (Linux). Sends real CPU/RAM/disk/queue samples,
# backup results and logs to the RUS-EdX Operations Console. Requires: bash, curl, sha256sum, awk.
#
# Config (/etc/rusedx-agent.env):
#   RUSEDX_URL=https://rus-edx.site            # portal base URL
#   RUSEDX_TOKEN=rusops_...                     # token shown once when the agent was created
#   RUSEDX_DISK_PATH=/                          # filesystem to measure
#   RUSEDX_QUEUE_CMD="redis-cli llen celery"    # optional: prints a number (e.g. Open edX Celery queue)
#   RUSEDX_SERVICES="nginx mysql mongod"        # optional: systemd units to report up/down
#
# Usage:
#   rusedx-agent.sh sample                                  # every minute from cron/systemd timer
#   rusedx-agent.sh backup <target> <file-or-dir> -- <command...>
#        targets: portal_db openedx_mysql openedx_mongo media config other
#        e.g. rusedx-agent.sh backup openedx_mysql /backup/edx-$(date +%F).sql.gz -- sh -c 'mysqldump --all-databases | gzip > /backup/edx-$(date +%F).sql.gz'
#   rusedx-agent.sh log <level> <source> <message>         # level: info warn error critical
#
# Cron example:  * * * * * root /usr/local/bin/rusedx-agent.sh sample >/dev/null 2>&1
#                0 2 * * * root /usr/local/bin/rusedx-agent.sh backup openedx_mysql ... -- ...
set -euo pipefail
[ -f /etc/rusedx-agent.env ] && . /etc/rusedx-agent.env
: "${RUSEDX_URL:?set RUSEDX_URL}"; : "${RUSEDX_TOKEN:?set RUSEDX_TOKEN}"
VERSION="1.0.0"
now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
json_str() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g' | tr -d '\n\r' | sed 's/^/"/; s/$/"/'; }

post() {
  curl -fsS --max-time 20 --retry 3 --retry-delay 5 -X POST "$RUSEDX_URL/api/public/ops/ingest" \
    -H "Authorization: Bearer $RUSEDX_TOKEN" -H "Content-Type: application/json" --data-binary "$1"
}

cpu_pct() {
  read -r _ a b c d e f g _ < /proc/stat; t1=$((a+b+c+d+e+f+g)); i1=$((d+e)); sleep 1
  read -r _ a b c d e f g _ < /proc/stat; t2=$((a+b+c+d+e+f+g)); i2=$((d+e))
  awk -v t=$((t2-t1)) -v i=$((i2-i1)) 'BEGIN{ if (t>0) printf "%.1f", (1-i/t)*100; else print "null" }'
}
mem_pct() { awk '/MemTotal/{t=$2}/MemAvailable/{a=$2}END{ if (t>0) printf "%.1f", (1-a/t)*100; else print "null" }' /proc/meminfo; }
disk_pct() { df -P "${RUSEDX_DISK_PATH:-/}" | awk 'NR==2{gsub("%","",$5); print $5}'; }
load1() { cut -d' ' -f1 /proc/loadavg; }
queue() { if [ -n "${RUSEDX_QUEUE_CMD:-}" ]; then v=$(sh -c "$RUSEDX_QUEUE_CMD" 2>/dev/null | tr -dc '0-9'); echo "${v:-null}"; else echo null; fi; }
services() {
  out=""; for s in ${RUSEDX_SERVICES:-}; do
    st=unknown; if command -v systemctl >/dev/null; then systemctl is-active --quiet "$s" && st=up || st=down; fi
    out="$out${out:+,}$(json_str "$s"):\"$st\""; done; echo "{$out}"
}

case "${1:-}" in
  sample)
    body="{\"agent_version\":\"$VERSION\",\"hostname\":$(json_str "$(hostname)"),\"metrics\":[{\"collected_at\":\"$(now)\",\"cpu_pct\":$(cpu_pct),\"mem_pct\":$(mem_pct),\"disk_pct\":$(disk_pct),\"load1\":$(load1),\"queue_depth\":$(queue),\"services\":$(services)}]}"
    post "$body" ;;
  backup)
    target="$2"; path="$3"; shift 3; [ "${1:-}" = "--" ] && shift
    id="$(hostname)-$target-$(date -u +%Y%m%dT%H%M%S)"; start="$(now)"
    post "{\"agent_version\":\"$VERSION\",\"backups\":[{\"id\":\"$id\",\"target\":\"$target\",\"status\":\"running\",\"started_at\":\"$start\"}]}" >/dev/null || true
    if "$@" 2>/tmp/rusedx-backup.err && [ -e "$path" ]; then
      if [ -d "$path" ]; then size=$(du -sb "$path" | cut -f1); sum=$(find "$path" -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum | cut -d' ' -f1)
      else size=$(stat -c %s "$path"); sum=$(sha256sum "$path" | cut -d' ' -f1); fi
      post "{\"backups\":[{\"id\":\"$id\",\"target\":\"$target\",\"status\":\"succeeded\",\"started_at\":\"$start\",\"data_point_at\":\"$start\",\"finished_at\":\"$(now)\",\"size_bytes\":$size,\"checksum\":\"sha256:$sum\",\"location\":$(json_str "$(hostname):$path")}]}"
    else
      err=$(tail -c 1500 /tmp/rusedx-backup.err 2>/dev/null || echo "backup file missing")
      post "{\"backups\":[{\"id\":\"$id\",\"target\":\"$target\",\"status\":\"failed\",\"started_at\":\"$start\",\"finished_at\":\"$(now)\",\"error\":$(json_str "$err")}]}"
      exit 1
    fi ;;
  log)
    post "{\"logs\":[{\"id\":\"$(hostname)-$(date +%s%N)\",\"at\":\"$(now)\",\"level\":\"$2\",\"source\":$(json_str "$3"),\"message\":$(json_str "$4")}]}" ;;
  *) sed -n '2,22p' "$0"; exit 2 ;;
esac

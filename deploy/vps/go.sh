#!/usr/bin/env bash
# Short entry points for typing in a web console (long lines get mangled there).
#   bash deploy/vps/go.sh install   -> install in background, log: /root/rus-edx-install.log
#   bash deploy/vps/go.sh log       -> last 30 log lines
#   bash deploy/vps/go.sh fetch     -> download the export from the URL assembled in /root/u
#   bash deploy/vps/go.sh restore   -> restore /srv/rus-edx/backups/export.backup
#   bash deploy/vps/go.sh status    -> service status
cd "$(dirname "$0")/../.."
case "${1:-}" in
  install) nohup bash deploy/vps/install.sh --domain rus-edx.site > /root/rus-edx-install.log 2>&1 &
           echo "install started (pid $!)";;
  log)     clear; chmod 600 /root/rus-edx-install.log
           grep -avE 'KEY|SECRET|PASSWORD|TOKEN|JWT|"k":|"d":|"x":|"y":' /root/rus-edx-install.log | tail -n 30;;
  fetch)   mkdir -p /srv/rus-edx/backups
           curl -fsSL -o /srv/rus-edx/backups/export.backup "$(tr -d '\n' < /root/u)" && rm -f /root/u
           ls -l /srv/rus-edx/backups/export.backup && pg_restore -l /srv/rus-edx/backups/export.backup | head -5;;
  restore) nohup bash deploy/vps/restore.sh /srv/rus-edx/backups/export.backup > /root/rus-edx-restore.log 2>&1 &
           echo "restore started";;
  rlog)    clear; grep -avE 'PASSWORD|postgresql://' /root/rus-edx-restore.log | tail -n 30;;
  scrub)   shred -u /root/rus-edx-install.log 2>/dev/null; echo "install log removed";;
  files)   bash deploy/vps/copy-storage-files.sh;;
  assets)  bash deploy/vps/fetch-lovable-assets.sh --commit && bash deploy/vps/app.sh;;
  status)  clear; cd /srv/rus-edx/supabase 2>/dev/null && docker compose ps --format 'table {{.Name}}\t{{.Status}}'
           systemctl is-active rus-edx caddy; curl -s -o /dev/null -w "app %{http_code}\n" http://127.0.0.1:3000/;;
  *) sed -n 2,8p "$0";;
esac

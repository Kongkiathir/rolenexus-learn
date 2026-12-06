#!/usr/bin/env bash
# Copy every image hosted on Lovable's asset CDN (/__l5e/assets-v1/...) into public/ at the SAME path,
# so existing URLs in code (*.asset.json) and in the database (course thumbnail_url) keep working.
#   bash deploy/vps/fetch-lovable-assets.sh [--commit]
set -euo pipefail
cd "$(dirname "$0")/../.."
SRC="${LOVABLE_ORIGIN:-https://rolenexus-learn.lovable.app}"
DUMP=/srv/rus-edx/backups/export.backup
re='/__l5e/assets-v1/[0-9a-f-]{36}/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp|gif|svg)'
{
  grep -rhoE "$re" src/assets src/lib src/routes 2>/dev/null || true
  [ -f "$DUMP" ] && pg_restore -a -f - "$DUMP" 2>/dev/null | grep -aoE "$re" || true
} | sort -u > /tmp/lovable-assets.txt
echo "$(wc -l < /tmp/lovable-assets.txt) asset URLs"
ok=0; bad=0
while read -r u; do
  dest="public$u"
  if [ -s "$dest" ]; then ok=$((ok+1)); continue; fi
  mkdir -p "$(dirname "$dest")"
  if curl -fsS -o "$dest.tmp" "$SRC$u"; then
    mv "$dest.tmp" "$dest"; ok=$((ok+1))
    meta="$(grep -rl "\"url\": \"$u\"" src/assets 2>/dev/null | head -1 || true)"
    if [ -n "$meta" ]; then
      want=$(grep -o '"size": [0-9]*' "$meta" | grep -o '[0-9]*'); got=$(stat -c %s "$dest")
      [ "$want" = "$got" ] || echo "SIZE MISMATCH $u want=$want got=$got"
    fi
  else
    rm -f "$dest.tmp"; bad=$((bad+1)); echo "FAILED $u"
  fi
done < /tmp/lovable-assets.txt
echo "ok=$ok failed=$bad"
if [ "${1:-}" = "--commit" ] && [ "$bad" = 0 ]; then
  git add public/__l5e
  git -c user.name="RUS-EdX deploy" -c user.email="deploy@rus-edx.site" commit -q -m "Self-host images previously served from Lovable's asset CDN" && git push -q && echo "committed + pushed"
fi

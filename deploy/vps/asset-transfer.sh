#!/usr/bin/env bash
# One-off helper to bring Lovable CDN images (/__l5e/assets-v1/...) onto this server when they can
# only be read from a logged-in Lovable browser session.
#   open   : create private bucket "transfer" + a temporary anon INSERT-only policy
#   finish : copy transfer/* into public/__l5e/assets-v1/*, verify sizes, drop policy + bucket,
#            commit + push, rebuild the app
set -euo pipefail
cd "$(dirname "$0")/../.."
SB=/srv/rus-edx/supabase
psqlx() { docker exec -i supabase-db psql -U postgres -v ON_ERROR_STOP=1 -q -At "$@"; }
case "${1:-}" in
  open)
    psqlx <<'SQL'
insert into storage.buckets (id, name, public) values ('transfer','transfer',false) on conflict (id) do nothing;
drop policy if exists "tmp transfer insert" on storage.objects;
create policy "tmp transfer insert" on storage.objects for insert to anon with check (bucket_id = 'transfer');
SQL
    echo "transfer bucket open";;
  finish)
    KEY="$(grep '^SERVICE_ROLE_KEY=' "$SB/.env" | cut -d= -f2-)"
    psqlx -c "drop policy if exists \"tmp transfer insert\" on storage.objects"
    n=0; bad=0
    # uploads land under transfer/x/<asset-id>/<file>; anything else (tests) is ignored
    for obj in $(psqlx -c "select name from storage.objects where bucket_id='transfer' and name ~ '^x/[0-9a-f-]{36}/'"); do
      name="${obj#x/}"
      dest="public/__l5e/assets-v1/$name"; mkdir -p "$(dirname "$dest")"
      curl -fsS -o "$dest" "http://127.0.0.1:8000/storage/v1/object/transfer/$obj" -H "Authorization: Bearer $KEY" -H "apikey: $KEY"
      meta="$(grep -rl "assets-v1/$name\"" src/assets 2>/dev/null | head -1 || true)"
      if [ -n "$meta" ]; then
        want=$(grep -o '"size": [0-9]*' "$meta" | grep -o '[0-9]*'); got=$(stat -c %s "$dest")
        [ "$want" = "$got" ] && echo "ok   $name ($got)" || { echo "SIZE MISMATCH $name want=$want got=$got"; bad=$((bad+1)); }
      else echo "ok?  $name ($(stat -c %s "$dest")) no asset.json"; fi
      n=$((n+1))
    done
    # cleanup through the Storage API (direct DELETE on storage tables is blocked); never fatal
    curl -s -o /dev/null -X POST "http://127.0.0.1:8000/storage/v1/bucket/transfer/empty" -H "Authorization: Bearer $KEY" -H "apikey: $KEY" || true
    sleep 2
    curl -s -o /dev/null -X DELETE "http://127.0.0.1:8000/storage/v1/bucket/transfer" -H "Authorization: Bearer $KEY" -H "apikey: $KEY" || true
    echo "copied=$n mismatches=$bad; transfer bucket + policy removed"
    empty=$(find public/__l5e -type f -size 0 | wc -l); echo "empty files left: $empty"
    if [ "$bad" = 0 ] && [ "$empty" = 0 ]; then
      git add public/__l5e && git -c user.name="RUS-EdX deploy" -c user.email="deploy@rus-edx.site" commit -q -m "Restore real image files for self-hosted Lovable assets" && git push -q && echo "committed + pushed"
      bash deploy/vps/app.sh
    fi;;
  *) sed -n 2,7p "$0";;
esac

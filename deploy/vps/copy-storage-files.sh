#!/usr/bin/env bash
# One-off: copy the 3 storage files that existed in Lovable Cloud (Dec 2026) into the self-hosted Supabase.
# Public course covers are fetched from Lovable Cloud's public URL; report.txt is test data ("hello").
set -euo pipefail
SB=/srv/rus-edx/supabase
KEY="$(grep '^SERVICE_ROLE_KEY=' "$SB/.env" | cut -d= -f2-)"
API=http://127.0.0.1:8000/storage/v1/object
SRC=https://jvxqrxdmzdeozbfqtfnt.supabase.co/storage/v1/object/public
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
up() { # up <bucket> <path> <file> <type>
  code=$(curl -s -o "$tmp/resp" -w '%{http_code}' -X POST "$API/$1/$2" \
    -H "Authorization: Bearer $KEY" -H "apikey: $KEY" -H "x-upsert: true" -H "Content-Type: $4" --data-binary "@$3")
  echo "$code $1/$2"; [ "$code" = 200 ] || cat "$tmp/resp"
}
d=cd62deaa-8325-4f85-83ed-9ec0d703e8d1
for f in 67e338e1-e7d7-494d-af36-f87b6b413bff.jpg bcb0a617-09b5-4d2e-a5c2-7be04d554352.jpg; do
  curl -fsS -o "$tmp/$f" "$SRC/course-thumbnails/$d/$f"
  echo "$(sha256sum "$tmp/$f" | cut -c1-16) $f (expect 27b3a7a1097e3b82)"
  up course-thumbnails "$d/$f" "$tmp/$f" image/jpeg
done
printf hello > "$tmp/report.txt"
up assignment-files 7a047494-b7be-4eaa-8ac1-c935836f5bd4/aec58a65-6746-4a69-b7aa-7c7e3ae02143/report.txt "$tmp/report.txt" application/octet-stream
docker exec supabase-db psql -U postgres -At -c "select bucket_id, count(*) from storage.objects group by 1"

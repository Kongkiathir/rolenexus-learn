# ติดตั้ง RUS-EdX บน VPS Z.com (ทั้งระบบ)

เครื่อง: `vps-2026-10-28-14-40` · 118.27.150.101 · 8 Core / 16 GB · Ubuntu 24.04 · ดิสก์ระบบ 50 GB + ดิสก์ข้อมูล 100 GB (→ `/srv`)

```
Internet ─▶ Caddy :443 ─┬─ rus-edx.site      ─▶ app (Node, systemd rus-edx) 127.0.0.1:3000
                        ├─ www.rus-edx.site  ─▶ redirect
                        └─ api.rus-edx.site  ─▶ Supabase gateway 127.0.0.1:8000 (Auth/REST/Storage/Studio)
Supabase (Docker, /srv/supabase): Postgres 17 + Storage ไฟล์อยู่บน /srv  · พอร์ตทั้งหมดผูก 127.0.0.1 · ufw เปิดแค่ 22/80/443
```

## DNS (GoDaddy)
| Type | Name | Value |
|---|---|---|
| A | `api` | 118.27.150.101 |
| A | `@` | 118.27.150.101 (เปลี่ยนตอน cutover — ตอนนี้ชี้ Lovable) |
| CNAME/A | `www` | rus-edx.site / 118.27.150.101 |

## ขั้นตอน (บน Console ของ VPS, root)
```sh
apt-get update && apt-get install -y gh
gh auth login -h github.com -p https -w          # อนุมัติรหัสที่ github.com/login/device
gh repo clone Kongkiathir/rolenexus-learn /opt/rus-edx -- -b standalone-supabase
lsblk                                             # หาดิสก์ 100G ที่ยังไม่มี mountpoint (เช่น vdb)
bash /opt/rus-edx/deploy/vps/install.sh --domain rus-edx.site --data-disk /dev/vdb
# ดาวน์โหลดไฟล์ export จากลิงก์ในอีเมล Lovable ไปที่ /srv/backups/ แล้ว
bash /opt/rus-edx/deploy/vps/restore.sh /srv/backups/<ไฟล์ export>
```
อัปเดตเวอร์ชันใหม่: `cd /opt/rus-edx && git pull && bash deploy/vps/app.sh`

## หลังติดตั้ง
- ความลับทั้งหมดอยู่ที่ `/srv/supabase/.env` และ `/opt/rus-edx/.env` (root เท่านั้น) — Studio ใช้ `DASHBOARD_USERNAME/PASSWORD`
- Google login: ใส่ `GOOGLE_ENABLED=true`, `GOOGLE_CLIENT_ID`, `GOOGLE_SECRET` ใน `/srv/supabase/.env` (redirect URI = `https://api.rus-edx.site/auth/v1/callback`) แล้ว `cd /srv/supabase && docker compose up -d`
- SMTP: แก้ `SMTP_*` ใน `/srv/supabase/.env` (ค่าเริ่มต้นส่งอีเมลไม่ได้จริง)
- Backup: ตั้ง cron `pg_dump` รายวันไป `/srv/backups` + เปิด Auto-Backup ดิสก์ใน Z.com (TOR: รายวัน เก็บ 30 วัน, RPO ≤ 24 ชม.)
- Supabase Cloud project `rus-edx` ที่สร้างไว้ก่อนหน้าไม่ใช้แล้ว ลบได้

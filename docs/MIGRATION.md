# ย้าย RUS-EdX ออกจาก Lovable Cloud ไปใช้ Supabase ของตัวเอง

สิ่งที่ต้องย้าย: โค้ด (GitHub แล้ว) · ฐานข้อมูล + ผู้ใช้ · ไฟล์ใน Storage 9 buckets · Secrets · Google sign-in · โฮสต์เว็บ + โดเมน rus-edx.site
ข้อมูลต้นทาง: Lovable Cloud, PostgreSQL 17, ภูมิภาค Asia Pacific (Tokyo), ใช้พื้นที่ ~0.28 GB

> อย่ากด **Remove database** ใน Lovable จนกว่าจะตรวจว่าระบบใหม่ทำงานครบ — การลบจะลบไฟล์ export และไฟล์ทั้งหมดด้วย

## 1. ดาวน์โหลดไฟล์ export ฐานข้อมูล
1. สั่ง export แล้วเมื่อ 6 ธ.ค. 2569 (More → Database → Manage → Settings → Export data) — Lovable จะส่งอีเมลลิงก์ดาวน์โหลด
2. หรือดาวน์โหลดจาก More → Storage → bucket `database_export_...`
3. เก็บไฟล์ไว้นอก repo (ไฟล์นี้มีข้อมูลผู้ใช้และ hash รหัสผ่าน)
สั่ง export ใหม่ได้วันละ 1 ครั้ง

## 2. สร้าง Supabase project ใหม่
> ✅ สร้างแล้ว 6 ธ.ค. 2569: project `rus-edx` · ref `trwyvsotmdurvclldkll` · Southeast Asia (Singapore) · PostgreSQL 17.12 · extensions vector/pg_cron/pgcrypto พร้อมใช้
> ✅ ตั้งแล้ว: Site URL `https://rus-edx.site`, Redirect URLs `https://rus-edx.site/**`, `https://www.rus-edx.site/**`, `http://localhost:3000/**`
> ⚠️ Free plan: project จะถูก pause อัตโนมัติเมื่อไม่มีการใช้งานราว 1 สัปดาห์, Storage 1 GB, และ leaked-password protection ใช้ได้เฉพาะ Pro — ก่อนเปิดใช้งานจริงควรอัปเกรดเป็น Pro
- supabase.com → New project → Region: Tokyo (ap-northeast-1) หรือ Singapore, Postgres 17
- จดค่า: Project URL, anon/publishable key, service_role/secret key, รหัสผ่านฐานข้อมูล
- Connection string: Connect → **Session pooler** (port 5432)

## 3. กู้ฐานข้อมูล
ต้องมี `pg_restore`/`psql` เวอร์ชัน 17 ขึ้นไป (macOS: `brew install postgresql@17`)

```sh
export TARGET_DB_URL='postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres'
bash scripts/migrate/restore-db.sh ~/Downloads/<export-file>
```

สคริปต์ทำ: เปิด extension (vector, pg_cron) → นำเข้า auth.users/identities (รหัสผ่านเดิมใช้ได้) → schema `public` ทั้งหมดพร้อมข้อมูล RLS และสิทธิ์ → trigger บน auth.* และ policy ของ storage → สร้าง 9 buckets → ตั้ง cron 3 งาน
ข้อความ error เรื่อง GRANT ให้ role ที่ไม่มีในโปรเจกต์ใหม่ถือว่าปกติ; error อื่นต้องตรวจ

## 4. ย้ายไฟล์ Storage
1. Lovable → More → Storage → เปิดแต่ละ bucket แล้วดาวน์โหลดไฟล์ โดยคงชื่อโฟลเดอร์/ไฟล์เดิม
2. วางเป็นโครงสร้าง `storage-export/<bucket>/<path เดิม>` (โฟลเดอร์นี้อยู่ใน .gitignore)
3. รัน:
```sh
SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<secret> npx tsx scripts/migrate/upload-storage.ts storage-export
```
Buckets: public = `faculty-logos`, `course-thumbnails`; private = `syllabi`, `course-media`, `scorm-content`, `assignment-files`, `appeal-evidence`, `certificate-assets`, `ops-evidence`
ถ้ามีไฟล์จำนวนมากจนดาวน์โหลดทีละไฟล์ไม่ไหว: เครื่องมือ open-source "Lovable Cloud to Supabase Exporter" (github.com/dreamlit-ai/lovable-cloud-to-supabase-exporter) ใช้ edge function ชั่วคราวดึงไฟล์ทั้งหมด — ลบ function นั้นทิ้งทันทีหลังใช้

## 5. ตั้งค่า Auth ใน Supabase
- Authentication → URL Configuration: Site URL = `https://rus-edx.site`; Redirect URLs เพิ่ม `https://rus-edx.site/**`, `http://localhost:3000/**`
- Providers → Google: สร้าง OAuth client ใน Google Cloud (Authorized redirect URI = `https://<ref>.supabase.co/auth/v1/callback`) แล้วใส่ Client ID/Secret
- Multi-Factor → เปิด TOTP
- Password → เปิด leaked password protection (เหมือนเดิม)
- SMTP: ตั้งผู้ให้บริการส่งอีเมลของตัวเอง (ค่าเริ่มต้นของ Supabase จำกัดจำนวนมาก) และแปลเทมเพลตอีเมลเป็นไทย
- ผู้ใช้ที่ login ค้างไว้ต้องเข้าสู่ระบบใหม่ 1 ครั้ง (session เดิมใช้ไม่ได้)

## 6. ตั้งค่า .env และ Secrets
`cp .env.example .env` แล้วใส่ค่า Supabase ใหม่
- `SCORM_LAUNCH_SECRET`, `PAYMENT_DEMO_WEBHOOK_SECRET`: Lovable ไม่แสดงค่าเดิม → สร้างใหม่ `openssl rand -hex 32` (SCORM launch token เดิมจะหมดอายุ ผู้เรียนเปิดบทเรียนใหม่ได้ตามปกติ)
- `LOVABLE_API_KEY`, `LOVABLE_CRON_SECRET`: ไม่ใช้แล้ว
- Course AI: ตั้ง `AI_BASE_URL/AI_API_KEY/AI_CHAT_MODEL` และ `AI_EMBED_*` (embedding ต้องได้ vector 3072 มิติ) — ถ้าเปลี่ยนโมเดล embedding จาก `google/gemini-embedding-2` ให้ผู้สอนกด ingest เอกสาร AI ใหม่ทุกรายวิชา

## 7. Deploy
`npm run build` ได้ `.output/` สำหรับ Cloudflare Workers (`npx nitro deploy --prebuilt` หรือ `npx wrangler deploy` ตาม `.output/server/wrangler.json`)
- ตั้ง env ฝั่ง server ทั้งหมดเป็น secrets ของ Worker; ค่า `VITE_*` ต้องมีตอน build
- ถ้าต้องการโฮสต์อื่น (Node/Vercel/Netlify) เปลี่ยน Nitro preset ใน `vite.config.ts` (ตรวจตัวเลือกของ `@lovable.dev/vite-tanstack-config` ก่อน)
- ย้ายโดเมน: Lovable → More → Domains ถอด rus-edx.site แล้วชี้ DNS ไปโฮสต์ใหม่

## 8. ตรวจรับ
- [ ] เข้าสู่ระบบด้วยบัญชีเดิม (รหัสผ่านเดิม) และ Google ได้
- [ ] จำนวน users/courses/enrollments/orders ตรงกับ Lovable (เทียบด้วย SQL editor เดิม)
- [ ] ภาพปกรายวิชา โลโก้คณะ แผนการสอน PDF เปิดได้
- [ ] วิดีโอ 4 รายวิชาเล่นได้และบันทึกตำแหน่งดูค้าง
- [ ] `select * from cron.job` มี 3 งาน
- [ ] unit tests ผ่าน; integration tests รันกับ project staging (ไม่ใช่ production)
- [ ] หลังตรวจครบ: ตัดการเชื่อม GitHub ใน Lovable และพิจารณาลบ Lovable Cloud database

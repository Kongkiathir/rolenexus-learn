# CLAUDE.md — คู่มือพัฒนา RUS-EdX สำหรับ Claude Code

RUS-EdX (Rajamangala Open Learning) คือ Portal การเรียนออนไลน์ของมหาวิทยาลัยเทคโนโลยีราชมงคลสุวรรณภูมิ
และเป็น "ส่วนต่อขยาย" ของ Open edX: Portal ดูแลบัญชี สิทธิ์ แคตตาล็อก การลงทะเบียน การเงิน เกรด ประกาศนียบัตร
ส่วน Open edX (LMS/Studio) เป็นเจ้าของโครงสร้างและเนื้อหารายวิชาเมื่อเชื่อมต่อจริง

กฎสถาปัตยกรรมที่ต้องรักษา (ห้ามละเมิด): @AGENTS.md
กฎย่อยตามโมดูล: `src/lib/AGENTS.md`, `src/lib/ai/AGENTS.md`, `src/lib/help/AGENTS.md`, `src/lib/ops/AGENTS.md`, `src/lib/offline/AGENTS.md`
ข้อกำหนดตั้งต้น (TOR ตามที่สั่งพัฒนา): `docs/tor/original-requirements.md`
สถานะงานที่ทำแล้ว: `roadmap.md` · การย้ายระบบออกจาก Lovable Cloud: `docs/MIGRATION.md`

## วิธีทำงาน (ทุกงาน)

1. ก่อนเริ่ม: อ่านโค้ดและ schema ที่ใช้อยู่จริง แล้วสรุปว่างานนี้ครอบคลุม TOR ข้อใด (โมดูล 0–15 ใน `docs/tor/original-requirements.md`) และ dependency ภายนอกที่ต้องรอ
2. ทุกฟีเจอร์ต้องมีครบ 7 ข้อ: migration, RLS/ตรวจสิทธิ์ฝั่ง server, หน้าจอที่บันทึกจริง, validation+loading/empty/error, audit log, ข้อมูลทดสอบแยก (`is_demo`, `@test.invalid`), test ทั้ง happy path / invalid input / unauthorized
3. ห้ามจำลองผลสำเร็จ: integration ที่ยังไม่มี credentials ต้องเป็น DEMO/SANDBOX; สถานะ VERIFIED ได้เฉพาะเมื่อมี health check จริง (`checkStatusChange` ใน `src/lib/integrations.ts`)
4. ห้ามเก็บ secret ฝั่ง frontend — ค่า secret อ่านผ่าน `process.env` ใน `*.server.ts` หรือ server functions เท่านั้น; ตัวแปร `VITE_*` คือค่าสาธารณะ
5. หลังทำเสร็จ: รัน test, อัปเดต `roadmap.md` (ทำงานจริงอะไร ผลทดสอบตัวเลขจริง ส่วนที่ยังรอระบบภายนอก), และสรุปให้เจ้าของโครงการเป็นภาษาไทย
6. UI ภาษาไทยเป็นหลัก ทุกข้อความผ่าน `src/lib/i18n.tsx` (th/en) และต้องใช้ได้ที่ 1920/768/375px, ผ่าน WCAG AA
7. ไม่แสดงคำว่า "Open edX" หรือชื่อแหล่งเนื้อหาภายนอกบนหน้าจอผู้ใช้ (คำสั่งเจ้าของโครงการ) — ใช้ `src/lib/presentation-labels.ts`; ชื่อในโค้ด/ID/การเชื่อมต่อภายในคงไว้

## Stack และคำสั่ง

- TanStack Start (React 19, file routes ใน `src/routes`, server functions `*.functions.ts`, server-only `*.server.ts`) + Vite 8 + Tailwind 4 + shadcn/ui
- Supabase: Postgres 17 + RLS + SECURITY DEFINER RPCs, Auth (email/password, Google, TOTP MFA), Storage 9 buckets, pg_cron, pgvector
- Build ผ่าน `@lovable.dev/vite-tanstack-config` (แพ็กเกจ npm สาธารณะ ใช้นอก Lovable ได้) → Nitro, preset เริ่มต้น Cloudflare Workers (`.output/`)

```sh
npm install --legacy-peer-deps   # หรือ bun install (มี bun.lock)
cp .env.example .env             # ใส่ค่า Supabase ของโปรเจกต์ตัวเอง
npm run dev                      # http://localhost:3000 (port ตาม config)
npm run build                    # .output/ สำหรับ deploy
npx vitest run --exclude "**/*.integration.test.ts"   # unit tests (ไม่ต้องใช้ฐานข้อมูล)
npx vitest run src/test/<name>.integration.test.ts    # integration ต้องชี้ไปที่ฐานข้อมูล staging เท่านั้น
```

- Schema: migration อยู่ใน `drizzle/migrations/*.sql` (SQL ล้วน, ใช้เลขต่อจากไฟล์ล่าสุด). ฐานข้อมูลจริงอาจมีการเปลี่ยนแปลงที่ไม่อยู่ในโฟลเดอร์นี้ (roadmap อ้าง 0046 แต่ไฟล์สุดท้ายคือ 0044) — หลังย้ายฐานข้อมูลให้สร้าง baseline ด้วย `supabase db pull` แล้วใช้ `supabase/migrations/` เป็นแหล่งหลักต่อไป
- Types: `src/integrations/supabase/types.ts` — สร้างใหม่ด้วย `npx supabase gen types typescript --project-id <ref> > src/integrations/supabase/types.ts` ทุกครั้งที่แก้ schema
- Help reference: `bun scripts/gen-help-reference.ts` หลังแก้ schema/API
- ไฟล์ที่ Lovable สร้าง (`src/integrations/supabase/client*.ts`, `auth-middleware.ts`, `src/integrations/lovable/*`) แก้ได้แล้วเพราะไม่ได้ใช้ Lovable Cloud ต่อ แต่ให้แก้เท่าที่จำเป็น

## Git และ Lovable

- repo นี้ยัง sync สองทางกับ Lovable ที่ branch `main` — push เข้า `main` จะไปปรากฏใน Lovable ด้วย
- ห้าม force push / rebase / amend commit ที่ push แล้ว
- พัฒนาบน feature branch แล้ว merge ผ่าน PR; ถ้าเลิกใช้ Lovable แล้ว ให้ตัดการเชื่อม GitHub ใน Lovable (More → Developer → Git) ก่อน

## สถานะเทียบ TOR (ณ ธ.ค. 2569)

| โมดูล | สถานะ | ที่ยังขาด / ติดภายนอก |
|---|---|---|
| 1 Identity & Access | ทำแล้ว | CAPTCHA (รอ Turnstile keys), ThaID (รอ DOPA อนุมัติ + credentials) |
| 2 Catalog structure | ทำแล้ว | ความก้าวหน้าอัตโนมัติจาก Open edX |
| 3 คำขอเปิดรายวิชา + Provisioning | ทำแล้ว (DEMO) | Open edX URL + OAuth client เพื่อ provisioning จริง |
| 4 Catalog/Coming Soon/แจ้งเตือน | ทำแล้ว | การส่งอีเมลจริง, refund ผ่าน gateway จริง |
| 5 Enrollment | ทำแล้ว | webhook secret ของ gateway จริง |
| 6 Commerce | ทำแล้ว (demo gateway) | เลือกผู้ให้บริการ PromptPay/บัตร + sandbox keys, เลขผู้เสียภาษี/ที่อยู่ผู้ขาย, อีเมลใบเสร็จ ≤5 นาที |
| 7 Workspace/Content | ทำแล้ว | Studio sync, transcoder HLS, xAPI LRS, Zoom/Meet OAuth |
| 8 Assessments | ทำแล้ว | — |
| 9 Gradebook | ทำแล้ว | Registrar API + รูปแบบไฟล์ทางการ, ระเบียบเกรด/ช่วงอุทธรณ์/รหัสนักศึกษา |
| 10 Analytics/Comms | ทำแล้ว | Web Push, การส่ง Email/LINE จริง |
| 11 Course AI (RAG) | ทำแล้ว | ตั้ง `AI_*` (ดู .env.example); Fine-tune รอผู้ว่าจ้างยืนยัน |
| 12 Certificates | ทำแล้ว | ลายเซ็นดิจิทัล (PAdES) ยังไม่รองรับ — ต้องมี signing certificate |
| 13 PWA/Offline | ทำแล้ว | — |
| 14 Operations Console | หน้าจอพร้อม | agent/telemetry บนแม่ข่ายจริง, alert Email/LINE, ผล load test จริง, restore drill จริง |
| 15 Help/Training/TOR | หน้าจอพร้อม | ตาราง `tor_items` มีแค่รหัสข้อ (4, 5.1–5.29, 6) — requirement/implementation/test_ref ยังว่าง ต้องกรอกจาก TOR ฉบับทางการ; หลักฐานการอบรมจริง |

งานถัดไปที่แนะนำ (ตามลำดับ):
1. ย้ายฐานข้อมูลตาม `docs/MIGRATION.md` และ deploy บนโดเมน rus-edx.site
2. ขอ TOR ฉบับทางการ → กรอก `tor_items` (ข้อ 4, 5.1–5.29, 6) ให้ชี้ไปที่ไฟล์/test จริง; เพิ่ม test ที่ยังไม่มีสำหรับข้อที่ยังไม่ Verified
3. ติดตั้ง Open edX (ด้านล่าง) แล้วเปลี่ยน adapter จาก DEMO → SANDBOX → VERIFIED ทีละตัว
4. Email (Supabase SMTP + ผู้ให้บริการส่งอีเมล) และ LINE Messaging API สำหรับ notification_jobs
5. Payment gateway ไทยที่มี PromptPay (เช่น Omise/Opn, 2C2P, GB Prime Pay — ให้มหาวิทยาลัยเลือก) ผ่าน `payment-gateway.server.ts`

## การต่อยอด Open edX

### สัญญาอนุญาต — สำคัญ
Open edX **ไม่ใช่ MIT**: แกนหลัก `openedx-platform` (LMS/Studio) และ repo สำคัญอื่นใช้ **AGPLv3**; ไลบรารีสำหรับเรียก API และ XBlock ส่วนใหญ่ใช้ Apache 2.0
- Portal นี้ติดต่อ Open edX ผ่าน HTTP API เท่านั้น → เป็นโปรแกรมแยก ไม่ต้องเปิดซอร์สตาม AGPL ให้คงขอบเขตนี้ไว้ (ห้าม copy โค้ด Open edX เข้ามาใน repo นี้)
- ถ้าแก้โค้ด Open edX หรือเขียน plugin/XBlock ที่ link กับโค้ด AGPL แล้วให้ผู้ใช้ใช้งานผ่านเครือข่าย ต้องเผยแพร่ซอร์สส่วนนั้นภายใต้ AGPLv3 — เก็บไว้ใน repo แยก (เช่น `rus-edx-openedx-plugins`) พร้อมไฟล์ LICENSE ที่ถูกต้อง
- ตรวจ LICENSE ของแต่ละ repo ก่อนใช้เสมอ และใช้เครื่องหมาย "Open edX" ตาม trademark guidelines ของ openedx.org

### การติดตั้ง
- ใช้ Tutor (ชุดติดตั้ง Docker ทางการ) กับ named release ล่าสุดที่รองรับ — ตรวจเลข release และขั้นตอนจาก docs.openedx.org ก่อนติดตั้ง อย่าเดา
- แยก LMS (`lms.<domain>`) และ Studio (`studio.<domain>`); ตั้ง `OPENEDX_BASE_URL`, `OPENEDX_STUDIO_URL`, `OPENEDX_ORG`
- สร้าง OAuth2 application แบบ client credentials สำหรับ service user ที่มีสิทธิ์ staff เท่าที่จำเป็น → `OPENEDX_CLIENT_ID/SECRET`

### จุดเชื่อมที่มีอยู่แล้ว (ต่อยอดจากตรงนี้)
- `src/lib/provisioning.server.ts` — ขอ token ที่ `/oauth2/access_token` แล้วสร้าง course run ผ่าน Studio `/api/v1/course_runs/`; ผลจริงเท่านั้นที่เปลี่ยนสถานะ (`provisioning_claim/finish`)
- `src/lib/content.server.ts` — อ่านโครงสร้างจาก Course Blocks API `/api/courses/v2/blocks/` แบบ one-way (`syncFromStudio`, `guard_studio_owned`)
- `src/lib/integrations.ts` — สถานะ adapter และ secrets ที่ต้องมี

### งาน Open edX ที่เหลือ (ทุกข้อ: ตรวจ endpoint กับ release ที่ติดตั้งจริงก่อนเขียนโค้ด)
1. Health check จริงของ adapter `openedx` (ขอ token + เรียก endpoint อ่านอย่างเดียว) → ตั้ง `hasHealthCheck: true` จึงจะ VERIFIED ได้
2. Enrollment mirror: เมื่อ `enroll_in_run` ยืนยันแล้ว สร้าง job ส่ง enrollment ไป LMS (Enrollment API) แบบ idempotent พร้อม retry; ถอน/ยกเลิกก็ส่งผลเช่นกัน
3. ความก้าวหน้า/completion และคะแนน: ดึงจาก Completion/Grades API เข้าตาราง progress/gradebook ผ่าน job ที่บันทึกจำนวนจริง (ห้ามข้ามขั้น certification ของ gradebook)
4. SSO: ให้ผู้เรียนเข้า LMS ด้วยบัญชีเดียวกับ Portal (Open edX third-party auth ผ่าน OAuth2/OIDC) — ออกแบบให้ Portal/Supabase เป็นผู้ยืนยันตัวตน แล้วตรวจความพร้อมของฟีเจอร์ OAuth server ใน Supabase ก่อนเลือกวิธี
5. Learning events: รับ event จาก LMS (openedx-events/event bus หรือ event-routing-backends → xAPI LRS) แทนการ polling; dedupe ด้วย event id ตามกติกาโมดูล 10
6. Deep link จากบทเรียนใน Portal ไปยัง unit ใน LMS โดยใช้ `external course key` + `content block identifier`
7. ส่วนขยายฝั่ง Open edX (ถ้าจำเป็น): Django plugin app / openedx-filters / MFE plugin slots / XBlock — อยู่ใน repo แยกภายใต้ AGPL

## ข้อห้ามสำคัญ (ซ้ำเพื่อเน้น)
- ไม่ส่ง answer key ไป browser ก่อนเวลา, ไม่คำนวณราคาฝั่ง client, ไม่ถือหน้า redirect เป็นหลักฐานชำระเงิน
- ไม่เขียนตาราง gradebook/ledger/audit ตรง — ผ่าน RPC ที่กำหนดเท่านั้น
- ไม่ commit `.env`, ไฟล์รหัสผ่านบัญชีทดสอบ หรือไฟล์ export ฐานข้อมูล
- integration test ใช้บัญชี `@test.invalid` และต้องลบข้อมูลที่สร้างทุกครั้ง; ห้ามรันกับฐานข้อมูล production

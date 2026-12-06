# RUS-EdX — ข้อกำหนดตั้งต้น (TOR ตามที่สั่งพัฒนา)

ที่มา: ข้อความคำสั่งของเจ้าของโครงการใน Lovable (7 ต.ค. – 12 พ.ย. 2569) คัดลอกตามต้นฉบับ (จัดหัวข้อ/รวมบรรทัดเพื่อให้อ่านง่าย; ข้อ 14 เดิมระบุชื่อ Lovable เปลี่ยนเป็น "แพลตฟอร์มโฮสต์")
ข้อ 0–16 คือข้อกำหนดระดับโมดูลที่ใช้เทียบกับ TOR (ตาราง `tor_items`: ข้อ 4, 5.1–5.29, 6)
เอกสาร TOR ฉบับทางการของมหาวิทยาลัยยังไม่อยู่ใน repo — เมื่อได้มาให้วางที่ `docs/tor/` และผูกข้อ 5.x กับโมดูลด้านล่าง

---

## 0. หลักการทั่วไป (ใช้กับทุกโมดูล)

พัฒนาระบบ RUS-EdX สำหรับมหาวิทยาลัยเทคโนโลยีราชมงคลสุวรรณภูมิ เป็น Portal และส่วนต่อขยายสำหรับ Open edX

- ก่อนแก้ไข ให้ตรวจโครงสร้างโปรเจกต์และ Backend ที่ใช้อยู่จริง
- ใช้ฐานข้อมูลถาวร Authentication และสิทธิ์ที่ตรวจฝั่ง Server
- ห้ามใช้เพียง localStorage หรือการซ่อนปุ่มเป็นกลไกความปลอดภัย
- รองรับ Admin, Instructor, Learner และ Observer
- เพิ่มขอบเขตสิทธิ์ตามคณะและรายวิชา โดย Observer อ่านได้เฉพาะข้อมูลที่ได้รับสิทธิ์
- ใช้ภาษาไทยเป็นหลัก รองรับภาษาอังกฤษ และหน้าจอ Desktop/Tablet/Mobile

ทุกโมดูลต้องมี:
1. Database schema และ migration
2. Server-side authorization หรือ RLS ที่เหมาะสม
3. หน้าจอและกระบวนการที่บันทึกข้อมูลจริง
4. Validation, loading, empty และ error states
5. Audit log สำหรับการเปลี่ยนข้อมูลสำคัญ
6. ข้อมูลทดสอบแยกจากข้อมูลใช้งาน
7. การทดสอบ happy path, invalid input และ unauthorized access

- กำหนด Integration Adapter สำหรับ Open edX ทะเบียน Payment Email LINE และ AI
- แยกสถานะ DEMO, SANDBOX, CONNECTED และ VERIFIED ให้ชัด
- ข้อมูลจำลองต้องติดป้าย DEMO และห้ามรายงานว่าเชื่อมระบบจริงแล้ว
- ห้ามเก็บ API secret ใน Frontend และห้ามสร้างตัวเลขผลทดสอบสมมติ
- ก่อนเริ่มแต่ละโมดูล ให้สรุป TOR ที่ครอบคลุมและ dependency
- หลังทำเสร็จ ให้รายงานสิ่งที่ทำงานจริง ผลทดสอบ และส่วนที่ยังรอระบบภายนอก

## 1. บัญชีผู้ใช้และสิทธิ์ (Identity & Access)

- สร้างระบบสมัครสมาชิก เข้าสู่ระบบ ยืนยันอีเมล กู้รหัสผ่าน โปรไฟล์ และ MFA โดยใช้บริการ Authentication จริง
- สร้าง role assignment ตามคณะและรายวิชา
- ผู้สอนเข้าถึงเฉพาะรายวิชาที่รับผิดชอบ
- ผู้ใช้เข้าถึงเฉพาะรายวิชาที่มีสิทธิ์
- Observer ห้ามแก้ข้อมูล ส่งงาน หรือทำข้อสอบ
- เพิ่มการอนุมัติสมาชิกแบบอัตโนมัติ/ตรวจสอบ CAPTCHA
- และ suspend/restore/delete account พร้อมเหตุผลและ Audit log
- สร้าง Guest Preview ที่ตั้งเนื้อหาสาธารณะและขีดจำกัด session ได้
- เมื่อสมัครสมาชิกให้ย้ายประวัติ Guest ที่ตรวจสอบความเป็นเจ้าของได้
- ห้ามนำประวัติของ session อื่นเข้าบัญชี
- เตรียม ThaID adapter โดยยังไม่แสดงว่าเชื่อมจริงหากไม่มีการอนุมัติและ credentials
- ทดสอบผู้ใช้ข้ามคณะ ผู้สอนข้ามรายวิชา และ Observer ที่เรียก API แก้ข้อมูลโดยตรง

## 2. โครงสร้างคณะ รายวิชา หลักสูตร (Catalog structure)

- สร้างคณะ/หน่วยงาน พร้อมชื่อ โลโก้ สี ธีม และผู้ดูแลคณะ
- สร้างรายวิชา หลักสูตร ชุดวิชา Micro Module และ Learning Path
- แยก Course Definition จาก Course Run เพื่อเปิดรายวิชาเดิมหลายภาคการศึกษา
- รองรับหลักสูตรฟรี เสียเงิน และจำกัดกลุ่ม
- สร้างความสัมพันธ์รายวิชา-ชุดวิชาแบบ many-to-many
- กำหนดเงื่อนไขผ่านรายวิชาและชุดวิชา เช่น ผ่านทุกรายวิชาบังคับ และเลือกผ่านวิชาเลือกตามจำนวนที่กำหนด
- ผู้สอนเห็นว่ารายวิชาตนอยู่ในชุดวิชาใด
- ผู้ใช้เห็นความก้าวหน้ารายวิชาและความก้าวหน้ารวมของชุดวิชา
- ตรวจป้องกัน Learning Path ที่อ้างอิงวนกลับ

## 3. คำขอเปิดรายวิชาและ Provisioning

- สร้าง workflow คำขอเปิดรายวิชา: Draft -> Submitted -> Faculty Review -> Central Review -> Approved พร้อม Returned และ Rejected ที่มีเหตุผล
- ฟอร์มมีรหัส ชื่อ คณะ ประเภท กลุ่มเป้าหมาย ชั่วโมง บทเรียน ช่วงเปิดสอน จำนวนรับ และไฟล์ PDF แผนการสอน
- ผู้ดูแลคณะอนุมัติเฉพาะคณะตน และผู้ดูแลกลางอนุมัติขั้นสุดท้าย
- ตั้ง deadline แจ้งเตือน และบันทึกความเห็นทุกขั้น
- แสดง timeline และความแตกต่างของข้อมูลเมื่อส่งคำขอใหม่
- เก็บประวัติคำขออย่างน้อย 5 ปีตามนโยบายที่ตั้งไว้
- หลังอนุมัติสร้าง provisioning job สำหรับ Open edX
- หากเชื่อมต่อไม่สำเร็จให้สถานะ provisioning_failed และ retry ได้
- ห้ามแสดงว่ารายวิชาพร้อมเรียนก่อนสร้างสำเร็จจริง

## 4. Catalog, Coming Soon และการแจ้งเตือน

- สร้าง Coming Soon และ Catalog ค้นหาตามคณะ หมวดหมู่ ราคา ระดับ และวันเปิด
- ให้ผู้ใช้กดสนใจและยกเลิกสนใจได้
- ตั้งวันเวลาเปิด-ปิดรับสมัคร โควตา ผู้สมัครขั้นต่ำ prerequisite Early Bird และ Preview Video
- ใช้ Asia/Bangkok สำหรับการแสดงเวลาและตรวจช่วงสมัครฝั่ง Server
- สร้าง notification jobs ก่อนปิดรับ 3 วันและ 1 วัน
- แจ้งเมื่อโควตาเกิน 80% และแสดงแนวโน้มการสมัครจากข้อมูลจริง
- รองรับ suspend/cancel รายวิชา พร้อมเหตุผล วันคาดว่าจะเปิดใหม่
- แจ้งผู้ลงทะเบียนภายใน 1 ชั่วโมงโดยติดตามสถานะส่งจริง
- การคืนเงินให้สร้าง refund job และรอผลจาก Gateway

## 5. การลงทะเบียน (Enrollment)

- สร้างการลงทะเบียนแบบ transactional ฝั่ง Server
- ป้องกันผู้ใช้ลงทะเบียนซ้ำใน Course Run เดียวกัน
- ตรวจคุณสมบัติ prerequisite และโควตาใน transaction เดียวกัน
- รองรับรอยืนยัน ยืนยันแล้ว Waiting List ไม่ผ่านเกณฑ์ ถอน และยกเลิก
- กรณีเสียเงินแยก seat reservation ที่มีวันหมดอายุจาก enrollment ที่ยืนยันแล้ว
- กำหนดนโยบาย webhook การชำระเงินที่มาถึงหลัง reservation หมดอายุ
- เพิ่มการอนุมัติพิเศษและเกินโควตาเฉพาะผู้มีสิทธิ์ พร้อมเหตุผล
- ย้ายรายวิชาต้องบันทึกต้นทาง ปลายทาง และนโยบายเทียบผลเรียน
- เลื่อน Waiting List ตามลำดับที่กำหนดโดยไม่แย่งที่นั่งซ้ำ
- ทดสอบสมัครพร้อมกัน 10 คำขอเมื่อเหลือ 1 ที่ ต้องมีผู้ได้รับที่นั่งเพียง 1 คน และที่เหลือเป็นไปตามนโยบาย Waiting List

## 6. การเงิน (Commerce)

- สร้าง Order, Order Item, Payment, Refund, Coupon และ Revenue Allocation
- คำนวณราคา ส่วนลด Bundle และค่าธรรมเนียมฝั่ง Server
- เชื่อม Payment Gateway ที่รองรับ PromptPay บัตร และช่องทางตาม TOR เริ่มด้วย Sandbox และระบุสถานะให้ชัดเจน
- ยืนยันการชำระจาก webhook ที่ตรวจลายเซ็นและยอดเงินแล้วเท่านั้น
- ห้ามใช้หน้า redirect สำเร็จเป็นหลักฐานรับเงิน
- ป้องกัน webhook ซ้ำด้วย idempotency
- สร้างใบเสร็จและแจ้งอีเมลภายใน 5 นาทีหลังยืนยันการรับเงิน
- รองรับนโยบายคืนเงิน คำขอคืนเงิน และติดตามผล Gateway
- สร้าง Dashboard รายรับรายวัน/เดือน/ปี แยกคณะ รายวิชา และช่องทาง
- ใช้ financial ledger และ reconciliation
- ห้ามนำยอดคำสั่งซื้อที่ยังไม่ชำระไปนับเป็นรายรับ

## 7. Course Workspace และ Open edX Adapter

- สร้าง Course Workspace และ Open edX Adapter
- กำหนด external course key และ content block identifier
- ใช้ Open edX Studio เป็นแหล่งหลักของโครงสร้างและเนื้อหาที่เชื่อมจริง
- หากยังไม่เชื่อม ให้ใช้ Demo Content Adapter พร้อมป้าย DEMO
- ห้าม sync สองทางโดยไม่มีเจ้าของข้อมูลและกติกา conflict
- รองรับ Chapters/Lessons จัดลำดับ Draft/Publish prerequisite วันปล่อยบทเรียน และสิทธิ์หมดอายุ เช่น 180 วัน
- เพิ่มวิดีโอปรับความเร็ว 0.5x-2x bookmark และโน้ตตาม timestamp
- PDF embed พร้อม annotation ที่บันทึกจริง
- อัปโหลด MP4/MOV ไป storage แล้วส่ง background job แปลงเป็น streaming format
- แสดง queued/processing/ready/failed โดยไม่จำลองการแปลงสำเร็จ
- SCORM 1.2/2004 ต้องเชื่อม runtime ที่รองรับ
- xAPI ต้องส่ง statement ไป LRS ที่ยืนยันตัวตนแล้ว
- ทดสอบ resume score completion และ isolation ระหว่างผู้ใช้
- เตรียม Zoom/Google Meet adapter และแสดงสถานะสิทธิ์เข้าถึง recording

## 8. แบบทดสอบและงานมอบหมาย (Assessments)

- สร้าง Question Bank แยกหมวด ความยาก และ Learning Outcome
- รองรับ Multiple Choice, True/False, Short Answer, Fill in the Blank และ Matching
- กำหนดเวอร์ชันข้อสอบและสุ่มตามสัดส่วน
- สร้าง Attempt ที่เก็บ question snapshot, choice order และ scoring rule
- ห้ามส่ง answer key หรือคำเฉลยไป Frontend ก่อนถึงเวลาที่อนุญาต
- จับเวลาฝั่ง Server บันทึกคำตอบทุก 30 วินาที เปิดต่อหลัง reconnect ได้ และส่งอัตโนมัติเมื่อหมดเวลา
- เพิ่มแผนผังข้อสอบ ยืนยันก่อนส่ง เตือนเหลือ 5 นาทีและ 1 นาที
- จำกัดจำนวนครั้ง ช่วงเวลาสอบ และกำหนดการเปิดเผยคะแนน/เฉลย
- รองรับ assignment upload deadline rubric และการตรวจโดยผู้สอน
- บันทึก tab visibility change และ warning
- ชี้แจงว่าเว็บทั่วไปป้องกันเปิดแท็บหรือโกงทุกวิธีไม่ได้ อย่ารายงานว่าป้องกันทุจริตสมบูรณ์
- คำนวณ difficulty/discrimination พร้อมระบุสูตรและจำนวนตัวอย่าง หากข้อมูลไม่พอให้แสดงว่าไม่เพียงพอ แทนการสร้างค่าขึ้นเอง

## 9. สมุดคะแนนและการรับรองผล (Gradebook)

- สร้าง Gradebook พร้อมองค์ประกอบคะแนน น้ำหนักรวม 100%
- Grade Scale A, B+, B, C+, C, D+, D, F, S และ U
- รองรับ Absolute และ Curve โดยให้กำหนดสูตรชัดเจน
- มี Preview ก่อนยืนยัน และนำเข้าคะแนน Excel พร้อมตรวจข้อมูล
- workflow: Draft Grades -> Submitted for Certification -> Returned/Certified -> Published
- ตรวจว่าทุก enrollment ที่ต้องมีผลเรียนบันทึกครบก่อนรับรอง
- ผู้ใช้เห็นผลอย่างเป็นทางการหลัง Published เท่านั้น
- การแก้คะแนนหลังประกาศต้องมีเหตุผล เวอร์ชัน ผู้ดำเนินการ และผู้อนุมัติ
- สร้างคำขออุทธรณ์ พร้อมหลักฐาน timeline และผลพิจารณา
- ส่งออกตามรูปแบบทะเบียน และมี API adapter
- บันทึก import/export job และความสำเร็จจริงทุกครั้ง

## 10. Learning Analytics และการสื่อสาร

- เก็บ Learning Event ที่มี user course lesson event time และ event id
- ป้องกัน event ซ้ำ และคำนวณความก้าวหน้าตามกติกา completion
- เวลาใช้งานให้นับเฉพาะ active session พร้อม heartbeat และ idle timeout ห้ามถือว่าเปิดหน้าทิ้งไว้เท่ากับเรียนจริง
- สร้างรายชื่อผู้ไม่เข้าเรียนเกิน 7 วัน
- Dashboard ผู้สอนและผู้บริหาร Completion Rate รายได้ หลักสูตรยอดนิยม
- Cohort Analysis และแผนที่ตามข้อมูลภูมิภาคที่มีจริง
- ระบุสูตร ตัวหาร ช่วงเวลา และเวลาปรับปรุงของ KPI
- เพิ่ม Announcement รายวิชา/กลุ่มเป้าหมาย Q&A Forum และแชต ตรวจสิทธิ์สมาชิกห้องสนทนาทุกครั้ง
- สร้าง notification preference quiet hours Email/Web Push
- และ scheduled report jobs พร้อม CSV/XLSX/PDF

## 11. AI รายวิชา (RAG)

- สร้าง AI รายวิชาที่ตอบจากเนื้อหาที่ผู้สอนอนุมัติ
- ใช้ retrieval แยกตาม course และตรวจสิทธิ์ก่อนค้นทุกครั้ง
- คำตอบต้องอ้างบทเรียน/หน้าเอกสาร และปฏิเสธเมื่อไม่มีข้อมูลรองรับ
- ผู้สอนเพิ่ม แก้ ลบ knowledge source ได้
- แสดง ingestion status และลบ chunk ที่เกี่ยวข้องเมื่อถอนเอกสาร
- รองรับ Normal Mode และ Chat Mode พร้อมประวัติสนทนา
- เพิ่มสรุปคำถามพบบ่อย แนะนำเนื้อหาที่ควรปรับปรุง
- และสร้าง Draft คำอธิบาย/ข้อสอบที่ต้องให้ผู้สอนอนุมัติก่อนเผยแพร่
- ห้ามเปิดเผยข้อสอบและ answer key ที่ยังไม่อนุญาต
- กำหนด token budget rate limit retention และต้นทุนต่อรายวิชา
- ทดสอบข้ามรายวิชาและ prompt injection จากเอกสาร
- ระบุให้ชัดว่าระบบนี้ใช้ RAG
- สร้าง Fine-tuning adapter แยกไว้หากผู้ว่าจ้างยืนยันว่าต้อง Fine-tune จริง ห้ามอ้างว่า RAG คือ Fine-tuning

## 12. ประกาศนียบัตรและ Badge

- สร้าง Template แยกคณะ รายวิชา และชุดวิชา
- กำหนดโลโก้ สี ชื่อผู้รับ วันที่ เลขเอกสาร และผู้ลงนาม
- คำนวณ eligibility ฝั่ง Server จากผลเรียนที่รับรองแล้ว
- ออก PDF ภาษาไทยที่ฝังฟอนต์ และป้องกันออกซ้ำ
- แยก Course Certificate, Program Certificate และ Micro Module Badge
- QR ต้องเชื่อม URL ตรวจสอบบนโดเมนมหาวิทยาลัย
- หน้าสาธารณะแสดงข้อมูลตามนโยบายและสถานะ valid/revoked/superseded
- ไม่เปิดเผยอีเมลหรือข้อมูลส่วนตัวเกินจำเป็น
- รองรับถอน ออกใหม่พร้อมยกเลิกฉบับเดิม และบันทึกเหตุผล
- สร้าง Collection และแชร์ URL สาธารณะ
- แยก signature image จาก cryptographic digital signature
- หากยังไม่มีระบบ signing certificate ให้ระบุว่ายังไม่รองรับลายเซ็นดิจิทัลจริง

## 13. PWA และ Offline

- สร้าง PWA รองรับ 1920px, 768px และ 375px
- offline เฉพาะบทเรียนและสื่อที่อนุญาตให้เก็บในอุปกรณ์
- เก็บ progress ใน IndexedDB เป็น queue ที่มี unique event id
- เมื่อกลับออนไลน์ให้ sync แบบ idempotent พร้อมกติกา conflict
- แสดงข้อมูลที่รอส่งและเวลาที่ sync ล่าสุด
- ไม่อนุญาต payment final exam การเปลี่ยนสิทธิ์ หรือการออกประกาศนียบัตรขณะ offline
- แยก cache ตามบัญชีและล้างข้อมูลเมื่อ logout
- ทดสอบ reconnect ซ้ำโดยความก้าวหน้าไม่ถูกนับซ้ำ

## 14. Operations Console

- สร้าง Operations Console ที่รับข้อมูลจาก monitoring service จริง
- แสดง health CPU RAM disk queue backup และ integration status
- หากไม่มี telemetry ให้แสดง unknown ไม่สร้างกราฟสมมติ
- เก็บ system log อย่างน้อย 90 วัน
- เชื่อม alert Email และ LINE Messaging API
- สร้างหน้า backup job restore drill และหลักฐานการทดสอบ
- เป้าหมาย backup รายวัน retention 30 วัน RTO <=4 ชั่วโมง RPO <=24 ชั่วโมง
- Dashboard นี้ต้องเชื่อม agent/API บนแม่ข่าย
- ห้ามอ้างว่าแพลตฟอร์มโฮสต์ตั้ง firewall Kubernetes autoscaling หรือ backup Open edX แล้วเพียงเพราะมีหน้าจอ
- จัดทำ load-test scenarios และ export script สำหรับเครื่องทดสอบภายนอก
- รายงานเฉพาะผลรันจริง พร้อม concurrent users latency errors และทรัพยากร
- แยกเป้าหมาย 100/150/300 คนจากเป้าหมาย 10,000 คนที่รอข้อยืนยัน

## 15. Help Center การอบรม และ TOR Acceptance

- สร้าง Help Center แยก Admin Instructor Learner และ Observer
- คู่มือไทย/อังกฤษ Quick Guide FAQ Helpdesk และ Technical Documentation ครอบคลุม Architecture API Database Schema และ Runbook
- สร้างทะเบียนการอบรม: Admin อย่างน้อย 2 ครั้ง ผู้เข้าอบรมอย่างน้อย 3 คนต่อครั้ง; Instructor อย่างน้อย 2 ครั้ง รองรับ Onsite/Online
- เก็บ attendance แบบประเมิน แบบทดสอบ และลิงก์วิดีโอ วิดีโอวิธีใช้แต่ละหัวข้อไม่เกิน 5 นาที
- ห้ามสร้างหลักฐานการอบรมที่ยังไม่ได้จัดจริง
- สร้าง TOR Acceptance Matrix ข้อ 4 ข้อ 5.1-5.29 และข้อ 6 แต่ละรายการมี requirement implementation test evidence และสถานะ
- ใช้ Not Started / In Progress / Blocked / Verified — Verified ต้องมีผลทดสอบหรือหลักฐานจริงเท่านั้น
- สร้างข้อมูลทดสอบและ walkthrough: สมัคร -> เปิดรายวิชา -> อนุมัติ -> เปิดรับสมัคร -> ชำระเงิน -> ลงทะเบียน -> เรียน -> สอบ -> รับรองผล -> ออกประกาศนียบัตร
- รวมกรณีส่งคืน Waiting List ถอน คืนเงิน อุทธรณ์ และถอนประกาศนียบัตร

---

## คำสั่งปรับปรุงภายหลัง (สรุป, 7 ต.ค. – 12 พ.ย. 2569)

| # | เรื่อง | ผลที่บันทึกไว้ |
|---|---|---|
| 17 | ตรวจหน้ารายละเอียดรายวิชา/บทเรียน/ข้อสอบ/สมุดเกรด ที่ 1920/768/375 ตามบทบาท | docs/detail-page-audit.md |
| 18 | ตัวอย่าง PDF ประกาศนียบัตรพร้อมตรามหาวิทยาลัย | RUS-EdX_certificate_DEMO_print_v2.pdf |
| 19–20, 42–43 | คอนทราสต์ WCAG AA ทุกหน้า/ทุกบทบาท และ hover/focus เมนู | docs/wcag-*.md |
| 21, 25, 44–46 | คู่มือการใช้งาน DOCX/PDF ทุก Role | RUS-EdX_User_Manual_All_Roles_v1–v3 |
| 22, 24 | ไม่แสดงคำว่า "Open edX" ในหน้าจอ (ยังไม่อ้างอิง) — การเชื่อมต่อภายในยังคงอยู่ | docs/system-name-role-audit.md, `presentation-labels.ts` |
| 23, 33–34, 55, 57–58 | บัญชีทดสอบสำหรับกรรมการ (root admin, committee-video) | ไฟล์ credentials แยก ไม่เก็บใน git |
| 26 | Audit log การเข้าสู่ระบบและการแก้ข้อมูลของบัญชีทดสอบ | docs/test-account-audit.md |
| 27–32 | ภาพ OG, favicon, ภาพพื้นหลังหน้าแรก | public/ |
| 30 | หน้าเครื่องมือตรวจ OG หลัง Publish | docs/og-inspector.md |
| 35–39 | ภาพปกรายวิชา อัปโหลด/สิทธิ์/สัดส่วน 16:9/จุดโฟกัส/alt text | docs/course-thumbnails.md |
| 40–41 | เมนูด้านบนแยกปุ่ม และใช้งานบนมือถือ | — |
| 47–50, 56 | นำเข้ารายวิชาวิดีโอ 4 รายวิชา (RUS-DT101–104) และไม่อ้างอิงแหล่งต้นฉบับในหน้าจอ | docs/dltv-*.md |
| 51–52, 59 | บันทึกตำแหน่งวิดีโอ/ความคืบหน้า และปุ่ม "เปิดวิดีโอ" | docs/video-resume-progress.md |
| 53–54, 60 | คู่มือเข้าเรียน 4 บทเรียน | RUS-EdX_4_Lessons_Manual_v1–v5 |
| 61–63 | พักการพัฒนาส่วน Cloud | ย้ายออกจาก Lovable Cloud (docs/MIGRATION.md) |

// Bilingual Help Center content. Each role gets a manual, quick guide and FAQ.
export type HelpRole = "admin" | "instructor" | "learner" | "observer";
export type L = { th: string; en: string };
export type Section = { title: L; body: L[] };
export type RoleHelp = { label: L; quick: L[]; manual: Section[]; faq: { q: L; a: L }[] };

const l = (th: string, en: string): L => ({ th, en });

export const HELP: Record<HelpRole, RoleHelp> = {
  admin: {
    label: l("ผู้ดูแลระบบ", "Admin"),
    quick: [
      l("เข้าเมนู ผู้ดูแลระบบ เพื่อจัดการบัญชี บทบาท และคณะ", "Open Admin to manage accounts, roles and faculties"),
      l("กำหนดบทบาทตามคณะหรือรายวิชา ผู้สอนเห็นเฉพาะวิชาที่รับผิดชอบ", "Assign roles per faculty or course; instructors only see their courses"),
      l("พิจารณาคำขอเปิดวิชาในเมนู คำขอเปิดวิชา (ส่งคืน/ปฏิเสธต้องใส่เหตุผล)", "Review course requests under Requests (return/reject need a reason)"),
      l("ตั้งค่ารอบเรียน ราคา โควตา และช่วงรับสมัครในหน้า จัดการหลักสูตร", "Set runs, prices, quotas and enrolment windows in Manage"),
      l("ติดตามรายรับและคืนเงินในหน้า การเงิน", "Track revenue and refunds in Finance"),
      l("ตรวจสถานะแม่ข่าย backup และการแจ้งเตือนในหน้า Ops", "Check servers, backups and alerts in Ops"),
    ],
    manual: [
      { title: l("บัญชีผู้ใช้", "Accounts"), body: [
        l("ระงับ/คืนสิทธิ์/ลบบัญชีต้องระบุเหตุผลทุกครั้ง และถูกบันทึกใน Audit log", "Suspend, restore and delete always require a reason and are written to the audit log"),
        l("บทบาทเก็บแยกจากโปรไฟล์ ผู้ใช้แก้บทบาทตนเองไม่ได้", "Roles are stored separately from profiles; users cannot change their own role"),
      ] },
      { title: l("คำขอเปิดรายวิชา", "Course requests"), body: [
        l("ลำดับ: ร่าง → ส่ง → คณะพิจารณา → ส่วนกลางพิจารณา → อนุมัติ", "Flow: Draft → Submitted → Faculty review → Central review → Approved"),
        l("เมื่ออนุมัติ ระบบสร้างงานเตรียมรายวิชา วิชาจะขึ้นแคตตาล็อกเมื่อเตรียมสำเร็จจริงเท่านั้น", "Approval creates a course preparation job; the course appears in the catalog only after it really succeeds"),
        l("ประวัติคำขอเก็บ 5 ปีและลบไม่ได้", "Request history is retained for 5 years and cannot be deleted"),
      ] },
      { title: l("การเงิน", "Finance"), body: [
        l("ราคาและส่วนลดคำนวณที่เซิร์ฟเวอร์เท่านั้น คำสั่งซื้อจะเป็น 'ชำระแล้ว' เมื่อได้รับ webhook ที่ตรวจลายเซ็นแล้ว", "Prices are computed on the server; an order is paid only after a signature-verified webhook"),
        l("คืนเงินต้องผ่านการอนุมัติ และสำเร็จเมื่อ Gateway ยืนยันผล", "Refunds need approval and complete only when the gateway confirms"),
      ] },
      { title: l("เกรดและประกาศนียบัตร", "Grades and certificates"), body: [
        l("ผู้รับรองเกรดต้องเป็นคนละคนกับผู้ส่ง แก้เกรดหลังประกาศต้องมีเหตุผลและผู้อนุมัติ", "The certifier must differ from the submitter; post-publication changes need a reason and approver"),
        l("ถอน/ออกใหม่ประกาศนียบัตรต้องระบุเหตุผล ฉบับเดิมเปลี่ยนเป็น revoked/superseded", "Revoke/reissue needs a reason; the old copy becomes revoked/superseded"),
      ] },
      { title: l("บันทึกการตรวจสอบบัญชีทดสอบ", "Test-account audit log"), body: [
        l("แท็บ บันทึกการตรวจสอบ ในหน้า ผู้ดูแลระบบ แสดงการเข้าสู่ระบบและการเปลี่ยนแปลงข้อมูลของบัญชีทดสอบ (ตัวกรองตั้งต้นคือเฉพาะบัญชีทดสอบ) ดูข้อมูลก่อน/หลังแก้ไขได้", "The Audit tab in Admin lists sign-ins and data changes made by test accounts (filtered to test accounts by default) with before/after details"),
        l("รหัสผ่าน โทเคน และกุญแจเฉลยถูกปกปิดเป็น [REDACTED] และแก้ไขหรือลบบันทึกไม่ได้", "Passwords, tokens and answer keys are shown as [REDACTED]; entries cannot be edited or deleted"),
      ] },
      { title: l("ตรวจ OG ก่อนแชร์ลิงก์", "OG check before sharing"), body: [
        l("เมนู ตรวจ OG อ่านชื่อ คำอธิบาย URL และภาพตัวอย่างจากเว็บที่เผยแพร่แล้ว พร้อมแจ้งข้อผิดพลาดของ metadata", "The OG check menu reads the title, description, URL and preview image of the published site and reports metadata problems"),
        l("รับเฉพาะโดเมนของโครงการ ผลเป็นตัวอย่างจากข้อมูลที่อ่านได้ ไม่ใช่การยืนยันจาก Facebook, LINE, LinkedIn, X หรือ WhatsApp", "Only project domains are accepted; the result is a preview from readable data, not confirmation from any social platform"),
      ] },
      { title: l("การอบรมและ TOR", "Training and TOR"), body: [
        l("ทะเบียนอบรมบันทึกการเข้าอบรม แบบประเมิน และแบบทดสอบได้หลังเริ่มอบรมจริงเท่านั้น", "Attendance, evaluations and quizzes can only be recorded after a session has actually started"),
        l("TOR Matrix: สถานะ Verified ต้องมีผลทดสอบและหลักฐานจริง", "TOR matrix: Verified requires a real test result and evidence"),
      ] },
    ],
    faq: [
      { q: l("ทำไมวิชาที่อนุมัติแล้วไม่ขึ้นแคตตาล็อก", "Why is an approved course missing from the catalog?"), a: l("งานเตรียมรายวิชายังไม่สำเร็จ ดูสถานะและกดลองใหม่ในหน้าคำขอ", "Course preparation has not succeeded yet; check status and retry on the request page") },
      { q: l("ทำไมอีเมลแจ้งเตือนเป็น 'skipped'", "Why are emails marked 'skipped'?"), a: l("ยังไม่ได้เชื่อมผู้ให้บริการอีเมล ระบบจึงไม่อ้างว่าส่งแล้ว", "No email provider is connected yet, so the system does not claim delivery") },
      { q: l("ทำไม Ops แสดง 'ไม่ทราบ'", "Why does Ops show 'unknown'?"), a: l("ยังไม่มี agent บนแม่ข่ายส่งข้อมูล หรือข้อมูลเก่ากว่า 15 นาที", "No server agent is reporting, or data is older than 15 minutes") },
    ],
  },
  instructor: {
    label: l("ผู้สอน", "Instructor"),
    quick: [
      l("ยื่นคำขอเปิดรายวิชาในเมนู คำขอเปิดวิชา", "Submit a course request under Requests"),
      l("จัดบทเรียน วิดีโอ PDF และ SCORM ใน Workspace ของวิชา", "Build lessons, videos, PDFs and SCORM in the course workspace"),
      l("สร้างคลังข้อสอบ แบบทดสอบ และงานมอบหมายในหน้า ประเมินผล", "Create the question bank, quizzes and assignments under Assess"),
      l("กรอกคะแนนและส่งเกรดให้ผู้รับรองในหน้า สมุดเกรด", "Enter scores and submit grades for certification in the gradebook"),
      l("อัปโหลดเอกสารให้ AI รายวิชา (RAG) ตอบจากเนื้อหาที่อนุมัติ", "Upload approved material for the course AI (RAG)"),
    ],
    manual: [
      { title: l("เนื้อหา", "Content"), body: [
        l("บทเรียนมีสถานะ ร่าง/เผยแพร่ ตั้งเวลาเปิดและบทเรียนก่อนหน้าได้", "Lessons are Draft/Published with release time and prerequisites"),
        l("ถ้าวิชาใช้ระบบจัดการเนื้อหาเป็นต้นทาง ให้แก้โครงสร้างที่ต้นทางแล้วซิงก์", "If an external content system owns the course, edit structure there and sync"),
        l("เลือกได้ว่าบทเรียนใดอนุญาตให้เก็บไว้เรียนออฟไลน์", "Choose which lessons may be saved for offline study"),
      ] },
      { title: l("ภาพปกรายวิชา", "Course cover"), body: [
        l("อัปโหลดภาพปก (JPG/PNG/WebP ไม่เกิน 5 MB) ตอนเพิ่มหรือแก้ไขรายวิชา ภาพแสดงในกรอบ 16:9 เท่ากันทุกหน้า", "Upload a cover (JPG/PNG/WebP, up to 5 MB) when adding or editing a course; it shows in a consistent 16:9 frame"),
        l("เลือกจุดโฟกัส 9 ตำแหน่งเพื่อให้เนื้อหาสำคัญอยู่ในกรอบ", "Choose one of 9 focus positions to keep the key content in frame"),
        l("กรอกคำอธิบายภาพปก (ไม่เกิน 500 ตัวอักษร) ใช้เป็น alt text สำหรับโปรแกรมอ่านหน้าจอ ถ้าเว้นว่างจะใช้ชื่อวิชา", "Add a cover description (max 500 chars) used as alt text for screen readers; blank falls back to the course title"),
        l("เฉพาะผู้ดูแลและผู้สอนของวิชานั้นเปลี่ยนภาพได้ ตรวจสิทธิ์ที่เซิร์ฟเวอร์", "Only admins and that course's instructors can change it; enforced server-side"),
      ] },
      { title: l("การสอบ", "Exams"), body: [
        l("ข้อสอบ 5 แบบ: ปรนัย ถูก/ผิด เติมคำ เติมช่องว่าง จับคู่ ผู้เรียนไม่เห็นเฉลยจนกว่าจะอนุญาต", "Five types: MCQ, T/F, short answer, fill-in, matching; learners never see keys early"),
        l("ระบบจับเวลาที่เซิร์ฟเวอร์ บันทึกทุก 30 วินาที ส่งอัตโนมัติเมื่อหมดเวลา", "Server timer, autosave every 30 s, auto-submit on expiry"),
      ] },
      { title: l("เกรด", "Grades"), body: [
        l("น้ำหนักองค์ประกอบต้องรวม 100% รองรับ A–F และ S/U แบบ Absolute หรือ Curve", "Component weights total 100%; A–F and S/U, absolute or curve"),
        l("อุทธรณ์ของผู้เรียนจะเข้ามาในสมุดเกรดเพื่อพิจารณา", "Learner appeals arrive in the gradebook for review"),
      ] },
    ],
    faq: [
      { q: l("ทำไมแก้บทเรียนไม่ได้", "Why can't I edit a lesson?"), a: l("วิชานี้ใช้ระบบจัดการเนื้อหาเป็นต้นทาง หรือคุณไม่ได้รับสิทธิ์สอนวิชานี้", "An external content system owns this course, or you are not assigned to teach it") },
      { q: l("AI ตอบว่า 'ไม่มีข้อมูล'", "The AI says it has no information"), a: l("AI ตอบเฉพาะจากเอกสารที่อนุมัติ ตรวจว่าเอกสารประมวลผลเสร็จแล้ว", "It only answers from approved sources; check ingestion finished") },
    ],
  },
  learner: {
    label: l("ผู้เรียน", "Learner"),
    quick: [
      l("สมัครสมาชิกและยืนยันอีเมล", "Sign up and verify your email"),
      l("ค้นหาวิชาในแคตตาล็อก กด 'สนใจ' สำหรับวิชาที่ยังไม่เปิด", "Find courses in the catalog; tap Interested for upcoming ones"),
      l("ลงทะเบียนหรือชำระเงิน ถ้าเต็มจะเข้าคิวรอโดยอัตโนมัติ", "Enrol or pay; if full you join the waiting list automatically"),
      l("เรียน ทำแบบทดสอบ และดูผลในเมนู ผลการเรียน", "Study, take quizzes and check results under Grades"),
      l("ดาวน์โหลดประกาศนียบัตรและแชร์ลิงก์ตรวจสอบ", "Download certificates and share the verification link"),
    ],
    manual: [
      { title: l("การลงทะเบียน", "Enrolment"), body: [
        l("ระบบตรวจวิชาที่ต้องผ่านก่อน โควตา และช่วงรับสมัครตามเวลาไทย", "Prerequisites, quota and the enrolment window are checked in Bangkok time"),
        l("ที่นั่งที่จองไว้ระหว่างรอชำระเงินมีวันหมดอายุ", "Seats held while you pay expire"),
      ] },
      { title: l("การเรียนออฟไลน์", "Offline study"), body: [
        l("บันทึกบทเรียนที่ผู้สอนอนุญาตได้สูงสุด 7 วัน ความก้าวหน้าจะส่งเมื่อกลับมาออนไลน์", "Save permitted lessons for up to 7 days; progress syncs when back online"),
        l("ชำระเงิน สอบปลายภาค และขอประกาศนียบัตรต้องออนไลน์", "Payment, final exams and certificates require a connection"),
      ] },
      { title: l("อุทธรณ์และคืนเงิน", "Appeals and refunds"), body: [
        l("ยื่นอุทธรณ์เกรดได้ภายในช่วงที่กำหนดหลังประกาศผล พร้อมแนบหลักฐาน", "Appeal a grade within the set window after publication, with evidence"),
        l("ขอคืนเงินได้จากหน้าคำสั่งซื้อ", "Request a refund from the order page"),
      ] },
    ],
    faq: [
      { q: l("จ่ายเงินแล้วแต่ยังไม่ได้ลงทะเบียน", "I paid but I'm not enrolled"), a: l("ระบบรอการยืนยันจาก Gateway หากเกินเวลาให้ติดต่อ Helpdesk พร้อมเลขคำสั่งซื้อ", "We wait for gateway confirmation; contact the helpdesk with your order number if it takes too long") },
      { q: l("เวลาเรียนออฟไลน์นับไหม", "Does offline time count?"), a: l("บทเรียนที่เรียนจบนับ แต่เวลาเรียนออฟไลน์ไม่นับเป็นชั่วโมงเรียน", "Completed lessons count; offline time is not credited as study hours") },
    ],
  },
  observer: {
    label: l("ผู้สังเกตการณ์", "Observer"),
    quick: [
      l("ดูรายวิชาและรายงานที่ได้รับสิทธิ์ตามคณะหรือรายวิชา", "View courses and reports you were granted per faculty or course"),
      l("ดู Dashboard และรายงานในเมนู วิเคราะห์ และ รายงาน", "Use Analytics and Reports"),
      l("ดู TOR Acceptance Matrix ได้แบบอ่านอย่างเดียว", "View the TOR acceptance matrix read-only"),
    ],
    manual: [
      { title: l("สิทธิ์ของผู้สังเกตการณ์", "Observer access"), body: [
        l("อ่านได้อย่างเดียว ไม่สามารถแก้ไข ส่งงาน หรือสอบได้ ระบบบล็อกที่เซิร์ฟเวอร์", "Read-only: cannot edit, submit or take exams; blocked on the server"),
        l("ข้อมูลภูมิภาคที่มีผู้เรียนน้อยกว่า 5 คนจะถูกปกปิด", "Regions with fewer than 5 learners are masked"),
      ] },
    ],
    faq: [
      { q: l("ทำไมไม่เห็นวิชาบางวิชา", "Why can't I see some courses?"), a: l("คุณเห็นเฉพาะคณะ/วิชาที่ผู้ดูแลกำหนดสิทธิ์ให้", "You only see faculties/courses an admin granted you") },
    ],
  },
};

export const TECH: Section[] = [
  { title: l("สถาปัตยกรรม", "Architecture"), body: [
    l("Portal: TanStack Start (React 19, SSR) บน Edge Worker; Backend: Lovable Cloud (Postgres + Auth + Storage)", "Portal: TanStack Start (React 19, SSR) on an edge worker; backend: Lovable Cloud (Postgres, Auth, Storage)"),
    l("การอนุญาตทั้งหมดใช้ Row Level Security และฟังก์ชัน SECURITY DEFINER ในฐานข้อมูล การซ่อนปุ่มเป็นเพียงความสะดวก", "All authorization is Row Level Security plus SECURITY DEFINER functions; hidden buttons are cosmetic"),
    l("เนื้อหาจากระบบต้นทางซิงก์ทางเดียวเข้าพอร์ทัล การเตรียมรายวิชาผ่านงานที่ติดตามสถานะได้", "External course content syncs one-way into the portal; course preparation uses tracked jobs"),
    l("Integration adapters: ระบบการเรียนรู้, ทะเบียน, Payment, Email, LINE, AI แต่ละตัวมีสถานะ DEMO/SANDBOX/CONNECTED/VERIFIED", "Adapters: learning platform, registrar, payment, email, LINE, AI, each DEMO/SANDBOX/CONNECTED/VERIFIED"),
    l("AI รายวิชาเป็น RAG (ค้นเนื้อหาแยกตามวิชา) ไม่ใช่ Fine-tuning", "Course AI is RAG (per-course retrieval), not fine-tuning"),
    l("PWA: service worker แคชเฉพาะหน้าสาธารณะ บทเรียนออฟไลน์เก็บใน IndexedDB แยกตามบัญชี", "PWA: the service worker caches public shell only; offline lessons live in per-account IndexedDB"),
  ] },
  { title: l("Runbook", "Runbook"), body: [
    l("Webhook ชำระเงินล้มเหลว: ตรวจ payment_webhook_events ยอดผิด/ซ้ำจะเข้า suspense ห้ามแก้สถานะคำสั่งซื้อด้วยมือ", "Payment webhook failures: check payment_webhook_events; mismatches go to suspense — never hand-edit order status"),
    l("เตรียมรายวิชาล้มเหลว: ดูข้อผิดพลาดในหน้าคำขอ แก้ข้อมูลการเชื่อมต่อแล้วกดลองใหม่", "Course preparation failed: read the error on the request page, fix connection credentials, press Retry"),
    l("แม่ข่ายไม่ส่งข้อมูล: ตรวจ rusedx-agent.sh (systemd timer) และ token ในแท็บ Agent ของ Ops", "Agent silent: check rusedx-agent.sh (systemd timer) and the token in Ops → Agent"),
    l("กู้คืนข้อมูล: ทำตามขั้นตอนของผู้ให้บริการ จากนั้นบันทึก Restore drill พร้อมหลักฐานเพื่อวัด RTO/RPO", "Restore: follow the provider procedure, then log a restore drill with evidence to measure RTO/RPO"),
    l("Load test: รัน k6-rusedx.js บนเครื่องภายนอก แล้วอัปโหลด summary JSON ในแท็บ Load test", "Load test: run k6-rusedx.js externally, then upload the summary JSON in Ops → Load test"),
    l("ทดสอบระบบ: bunx vitest run (การทดสอบ live ใช้บัญชี @test.invalid และลบข้อมูลเองหลังจบ)", "Tests: bunx vitest run (live tests use @test.invalid accounts and clean up)"),
  ] },
];

export const WALKTHROUGH: { step: L; where: string }[] = [
  { step: l("สมัครสมาชิกและยืนยันอีเมล", "Sign up and verify email"), where: "/auth" },
  { step: l("ผู้สอนยื่นคำขอเปิดรายวิชา (กรณีส่งคืน: แก้ไขแล้วส่งใหม่)", "Instructor submits a course request (returned case: revise and resubmit)"), where: "/requests" },
  { step: l("คณะและส่วนกลางอนุมัติ → เตรียมรายวิชา", "Faculty and central approve → course preparation"), where: "/requests" },
  { step: l("เปิดรอบเรียนและรับสมัคร (ราคา โควตา)", "Open the run for enrolment (price, quota)"), where: "/manage" },
  { step: l("ผู้เรียนชำระเงิน (ที่นั่งเต็ม → Waiting List)", "Learner pays (full → waiting list)"), where: "/catalog" },
  { step: l("ยืนยันการลงทะเบียน (ถอน → คิวถัดไปได้ที่นั่ง, ขอคืนเงิน)", "Enrolment confirmed (withdraw → next in queue promoted; refund)"), where: "/orders" },
  { step: l("เรียนบทเรียน", "Study lessons"), where: "/dashboard" },
  { step: l("ทำแบบทดสอบ", "Take the quiz"), where: "/dashboard" },
  { step: l("รับรองและประกาศผล (อุทธรณ์เกรด)", "Certify and publish grades (grade appeal)"), where: "/my-grades" },
  { step: l("ออกประกาศนียบัตร (ถอนพร้อมเหตุผล)", "Issue certificate (revoke with reason)"), where: "/certificates" },
];

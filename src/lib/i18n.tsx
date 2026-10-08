import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Locale = "th" | "en";

const dict = {
  th: {
    app_tagline: "พอร์ทัลการเรียนรู้ออนไลน์ มหาวิทยาลัยเทคโนโลยีราชมงคลสุวรรณภูมิ",
    hero_title: "เรียนรู้ได้ทุกที่ กับ RUS-EdX",
    hero_sub: "พอร์ทัลและส่วนต่อขยายสำหรับ Open edX ของมหาวิทยาลัย พร้อมสิทธิ์การเข้าถึงตามคณะและรายวิชา",
    sign_in: "เข้าสู่ระบบ",
    sign_up: "สมัครสมาชิก",
    sign_out: "ออกจากระบบ",
    try_preview: "ทดลองเรียนแบบ Guest",
    dashboard: "หน้าหลัก",
    profile: "โปรไฟล์",
    admin: "ผู้ดูแลระบบ",
    email: "อีเมล",
    password: "รหัสผ่าน",
    full_name: "ชื่อ-นามสกุล",
    forgot: "ลืมรหัสผ่าน",
    send_reset: "ส่งลิงก์ตั้งรหัสผ่านใหม่",
    reset_sent: "ส่งลิงก์ไปที่อีเมลแล้ว กรุณาตรวจสอบกล่องจดหมาย",
    check_email: "สมัครสำเร็จ กรุณายืนยันอีเมลจากลิงก์ที่ส่งไปก่อนเข้าสู่ระบบ",
    google: "ดำเนินการต่อด้วย Google",
    thaid: "เข้าสู่ระบบด้วย ThaID",
    thaid_pending: "ยังไม่เปิดใช้ — รอการอนุมัติและ credentials",
    mfa_title: "ยืนยันตัวตนสองขั้นตอน",
    mfa_code: "รหัส 6 หลักจากแอป Authenticator",
    verify: "ยืนยัน",
    new_password: "รหัสผ่านใหม่",
    save: "บันทึก",
    saved: "บันทึกแล้ว",
    cancel: "ยกเลิก",
    loading: "กำลังโหลด…",
    error_generic: "เกิดข้อผิดพลาด กรุณาลองใหม่",
    retry: "ลองอีกครั้ง",
    empty_courses: "ยังไม่มีรายวิชาที่คุณได้รับสิทธิ์",
    my_courses: "รายวิชาของฉัน",
    my_roles: "บทบาทของฉัน",
    pending_title: "บัญชีรอการอนุมัติ",
    pending_body: "ผู้ดูแลระบบจะตรวจสอบและอนุมัติบัญชีของคุณ",
    suspended_title: "บัญชีถูกระงับ",
    lessons: "บทเรียน",
    add_lesson: "เพิ่มบทเรียน",
    public_lesson: "เปิดให้ Guest ดูได้",
    submit_work: "ส่งงาน",
    submissions: "งานที่ส่ง",
    observer_note: "คุณเป็นผู้สังเกตการณ์ (Observer) — อ่านได้อย่างเดียว ไม่สามารถแก้ไข ส่งงาน หรือทำข้อสอบ",
    no_lessons: "ยังไม่มีบทเรียน",
    no_submissions: "ยังไม่มีงานที่ส่ง",
    users: "ผู้ใช้",
    settings: "การตั้งค่า",
    integrations: "การเชื่อมต่อระบบ",
    audit: "บันทึกการตรวจสอบ",
    reason: "เหตุผล",
    approve: "อนุมัติ",
    suspend: "ระงับ",
    restore: "คืนสถานะ",
    delete: "ลบบัญชี",
    assign_role: "กำหนดบทบาท",
    role: "บทบาท",
    scope: "ขอบเขต",
    faculty: "คณะ",
    course: "รายวิชา",
    status: "สถานะ",
    guest_title: "ทดลองเรียน (Guest Preview)",
    guest_start: "เริ่มทดลองเรียน",
    guest_limit: "ดูได้สูงสุด {n} บทเรียน",
    guest_left: "เหลือ {n} บทเรียน",
    guest_expires: "หมดเวลา",
    guest_disabled: "ปิดการทดลองเรียนชั่วคราว",
    guest_signup_cta: "สมัครสมาชิกเพื่อเก็บประวัติการเรียนนี้ไว้ในบัญชีของคุณ",
    mfa_enroll: "เปิดใช้ MFA",
    mfa_enabled: "เปิดใช้ MFA แล้ว",
    mfa_remove: "ปิด MFA",
    scan_qr: "สแกน QR ด้วยแอป Authenticator แล้วกรอกรหัส",
    language: "ภาษา",
    demo_notice: "ข้อมูลที่มีป้าย DEMO เป็นข้อมูลจำลองสำหรับทดสอบ ไม่ใช่ข้อมูลจริง",
  },
  en: {
    app_tagline: "Online learning portal, Rajamangala University of Technology Suvarnabhumi",
    hero_title: "Learn anywhere with RUS-EdX",
    hero_sub: "The university portal and Open edX extension, with access scoped by faculty and course.",
    sign_in: "Sign in",
    sign_up: "Sign up",
    sign_out: "Sign out",
    try_preview: "Try as guest",
    dashboard: "Dashboard",
    profile: "Profile",
    admin: "Admin",
    email: "Email",
    password: "Password",
    full_name: "Full name",
    forgot: "Forgot password",
    send_reset: "Send reset link",
    reset_sent: "Reset link sent. Please check your inbox.",
    check_email: "Account created. Please confirm your email before signing in.",
    google: "Continue with Google",
    thaid: "Sign in with ThaID",
    thaid_pending: "Not enabled — awaiting approval and credentials",
    mfa_title: "Two-factor verification",
    mfa_code: "6-digit code from your authenticator app",
    verify: "Verify",
    new_password: "New password",
    save: "Save",
    saved: "Saved",
    cancel: "Cancel",
    loading: "Loading…",
    error_generic: "Something went wrong. Please try again.",
    retry: "Retry",
    empty_courses: "You have no courses assigned yet",
    my_courses: "My courses",
    my_roles: "My roles",
    pending_title: "Account awaiting approval",
    pending_body: "An administrator will review and approve your account.",
    suspended_title: "Account suspended",
    lessons: "Lessons",
    add_lesson: "Add lesson",
    public_lesson: "Visible to guests",
    submit_work: "Submit work",
    submissions: "Submissions",
    observer_note: "You are an Observer — read-only. You cannot edit, submit work or take exams.",
    no_lessons: "No lessons yet",
    no_submissions: "No submissions yet",
    users: "Users",
    settings: "Settings",
    integrations: "Integrations",
    audit: "Audit log",
    reason: "Reason",
    approve: "Approve",
    suspend: "Suspend",
    restore: "Restore",
    delete: "Delete account",
    assign_role: "Assign role",
    role: "Role",
    scope: "Scope",
    faculty: "Faculty",
    course: "Course",
    status: "Status",
    guest_title: "Guest Preview",
    guest_start: "Start preview",
    guest_limit: "Up to {n} lessons",
    guest_left: "{n} lessons left",
    guest_expires: "Expires",
    guest_disabled: "Guest preview is currently disabled",
    guest_signup_cta: "Sign up to keep this preview history in your account",
    mfa_enroll: "Enable MFA",
    mfa_enabled: "MFA enabled",
    mfa_remove: "Disable MFA",
    scan_qr: "Scan the QR with an authenticator app, then enter the code",
    language: "Language",
    demo_notice: "Items labelled DEMO are simulated test data, not real records.",
  },
} as const;

export type DictKey = keyof (typeof dict)["th"];

const Ctx = createContext<{ locale: Locale; setLocale: (l: Locale) => void }>({
  locale: "th",
  setLocale: () => {},
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("th");
  useEffect(() => {
    const saved = window.localStorage.getItem("rus-locale");
    if (saved === "en" || saved === "th") setLocaleState(saved);
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const setLocale = (l: Locale) => {
    window.localStorage.setItem("rus-locale", l);
    setLocaleState(l);
  };
  return <Ctx.Provider value={{ locale, setLocale }}>{children}</Ctx.Provider>;
}

export function useI18n() {
  const { locale, setLocale } = useContext(Ctx);
  const t = (key: DictKey, vars?: Record<string, string | number>) => {
    let s: string = dict[locale][key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
    return s;
  };
  const pick = (th: string, en?: string | null) => (locale === "en" && en ? en : th);
  return { t, locale, setLocale, pick };
}

const errorMap: Record<string, { th: string; en: string }> = {
  coupon_invalid: { th: "ไม่พบคูปองนี้ หรือคูปองถูกปิดใช้งาน", en: "Coupon not found or inactive" },
  coupon_not_started: { th: "คูปองยังไม่เริ่มใช้งาน", en: "Coupon not valid yet" },
  coupon_expired: { th: "คูปองหมดอายุแล้ว", en: "Coupon expired" },
  coupon_used_up: { th: "คูปองถูกใช้ครบจำนวนแล้ว", en: "Coupon fully used" },
  coupon_user_limit: { th: "คุณใช้คูปองนี้ครบสิทธิ์แล้ว", en: "You already used this coupon" },
  coupon_min_subtotal: { th: "ยอดสั่งซื้อไม่ถึงขั้นต่ำของคูปอง", en: "Order below coupon minimum" },
  coupon_not_applicable: { th: "คูปองนี้ใช้กับรายวิชาที่เลือกไม่ได้", en: "Coupon does not apply to these courses" },
  order_total_must_be_positive: { th: "ส่วนลดเกินราคารายวิชา", en: "Discount exceeds the course price" },
  run_not_paid: { th: "รายการนี้ไม่ใช่รอบเรียนแบบเสียเงินที่เปิดรับ", en: "Not an open paid course run" },
  seat_not_available: { th: "ไม่มีที่นั่งว่างหรือคุณไม่ผ่านเงื่อนไข (อาจอยู่ใน Waiting List)", en: "No seat available or not eligible (you may be waitlisted)" },
  already_in_pending_order: { th: "รายวิชานี้อยู่ในคำสั่งซื้อที่รอชำระแล้ว", en: "This course is already in an unpaid order" },
  buyer_name_required: { th: "กรุณากรอกชื่อผู้ซื้อสำหรับใบกำกับภาษี", en: "Buyer name is required for the tax invoice" },
  invalid_tax_id: { th: "เลขประจำตัวผู้เสียภาษีต้องเป็นตัวเลข 13 หลัก", en: "Tax ID must be 13 digits" },
  invalid_item_count: { th: "เลือกรายวิชา 1–10 รายการ", en: "Choose 1–10 courses" },
  refund_not_eligible: { th: "รายการนี้ไม่อยู่ในเงื่อนไขคืนเงิน", en: "Not eligible for a refund" },
  refund_already_requested: { th: "มีคำขอคืนเงินที่ยังดำเนินการอยู่", en: "A refund request is already open" },
  refund_already_exists: { th: "มีรายการคืนเงินของการลงทะเบียนนี้แล้ว", en: "A refund already exists for this enrollment" },
  self_review_forbidden: { th: "ห้ามพิจารณาคำขอของตนเอง", en: "You cannot review your own request" },
  demo_gateway_not_configured: { th: "ระบบจำลองการชำระเงินยังไม่พร้อม", en: "Demo gateway not configured" },
  invalid_range: { th: "ช่วงวันที่ไม่ถูกต้อง", en: "Invalid date range" },
  waitlist_full: { th: "Waiting List เต็มแล้ว", en: "Waiting list is full" },
  already_enrolled: { th: "ผู้ใช้นี้ลงทะเบียนในรอบนี้อยู่แล้ว", en: "Already enrolled in this run" },
  user_not_found: { th: "ไม่พบผู้ใช้ที่ใช้งานอยู่ด้วยอีเมลนี้", en: "No active user with this email" },
  target_full: { th: "รอบปลายทางเต็มแล้ว", en: "Destination run is full" },
  only_confirmed_can_transfer: { th: "ย้ายได้เฉพาะผู้ที่ยืนยันแล้ว", en: "Only confirmed enrollments can be transferred" },
  not_enrolled: { th: "คุณยังไม่ได้ลงทะเบียนรอบนี้", en: "You are not enrolled in this run" },
  enrollment_not_open_yet: { th: "ยังไม่ถึงเวลาเปิดรับสมัคร", en: "Enrollment has not opened yet" },
  enrollment_closed: { th: "ปิดรับสมัครแล้ว", en: "Enrollment is closed" },
  prerequisite_not_met: { th: "ยังไม่ผ่านรายวิชาที่ต้องเรียนก่อน", en: "Prerequisites not met" },
  run_cancelled_final: { th: "รอบที่ยกเลิกแล้วเปลี่ยนสถานะไม่ได้", en: "A cancelled run cannot change status" },
  reopen_date_in_past: { th: "วันที่คาดว่าจะเปิดใหม่ต้องไม่ใช่วันที่ผ่านมาแล้ว", en: "Reopen date cannot be in the past" },
  "invalid_request_data: code_taken": { th: "รหัสวิชานี้มีอยู่แล้ว", en: "This course code already exists" },
  "invalid_request_data: syllabus": { th: "กรุณาแนบไฟล์ PDF แผนการสอน", en: "Please attach the syllabus PDF" },
  invalid_request_data: { th: "ข้อมูลคำขอไม่ครบหรือไม่ถูกต้อง", en: "Request data is incomplete or invalid" },
  reason_required: { th: "กรุณาระบุเหตุผลอย่างน้อย 5 ตัวอักษร", en: "A reason of at least 5 characters is required" },
  invalid_transition: { th: "ไม่สามารถดำเนินการในสถานะปัจจุบันได้", en: "Not allowed in the current status" },
  course_not_provisioned: { th: "เปิดรอบสอนไม่ได้: รายวิชายังไม่ถูกสร้างบน Open edX สำเร็จ", en: "Cannot open: course not yet provisioned on Open edX" },
  retention_policy: { th: "ลบไม่ได้: อยู่ในระยะเก็บประวัติตามนโยบาย", en: "Cannot delete: within retention period" },
  "row-level security": { th: "คุณไม่มีสิทธิ์ดำเนินการนี้", en: "You don't have permission for this" },
  learning_path_cycle: { th: "ไม่สามารถเพิ่มได้: Learning Path จะอ้างอิงวนกลับหาตัวเอง", en: "Not allowed: this would make the learning path loop back on itself" },
  payment_required: { th: "รายวิชานี้ต้องชำระเงิน แต่ระบบชำระเงินยังไม่เชื่อมต่อ (DEMO)", en: "Payment required, but payment is not connected yet (DEMO)" },
  restricted_group: { th: "รายวิชานี้เปิดเฉพาะกลุ่มที่กำหนด", en: "This run is restricted to a specific group" },
  run_not_open: { th: "รอบนี้ยังไม่เปิดรับลงทะเบียน", en: "This run is not open" },
  run_full: { th: "รอบนี้เต็มแล้ว", en: "This run is full" },
  observer_cannot_enroll: { th: "Observer ลงทะเบียนเรียนไม่ได้", en: "Observers cannot enroll" },
  duplicate: { th: "รหัสนี้มีอยู่แล้ว", en: "This code already exists" },
  forbidden: { th: "คุณไม่มีสิทธิ์ทำรายการนี้", en: "You are not allowed to do this" },
  missing_secrets: { th: "ยังไม่มี credentials ของระบบนี้ จึงตั้งสถานะเชื่อมต่อไม่ได้", en: "Credentials are missing, so this status can't be set" },
  approval_required: { th: "ต้องได้รับการอนุมัติจากหน่วยงานภายนอกก่อน", en: "External approval is required first" },
  no_health_check: { th: "ยังไม่มีการตรวจสอบการเชื่อมต่อจริง จึงตั้งเป็น VERIFIED ไม่ได้", en: "No real connection check exists, so VERIFIED is not allowed" },
  limit_reached: { th: "ครบจำนวนบทเรียนที่ทดลองได้แล้ว กรุณาสมัครสมาชิก", en: "Preview limit reached. Please sign up." },
  session_expired: { th: "หมดเวลาทดลองเรียน กรุณาเริ่มใหม่หรือสมัครสมาชิก", en: "Preview session expired" },
  guest_disabled: { th: "ปิดการทดลองเรียนชั่วคราว", en: "Guest preview is disabled" },
  captcha_required: { th: "กรุณายืนยัน CAPTCHA", en: "Please complete the CAPTCHA" },
  captcha_failed: { th: "CAPTCHA ไม่ผ่าน", en: "CAPTCHA failed" },
  captcha_not_configured: { th: "ระบบ CAPTCHA ยังไม่ได้ตั้งค่า กรุณาติดต่อผู้ดูแล", en: "CAPTCHA is not configured" },
};

export function friendlyError(e: unknown, locale: Locale) {
  let msg = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e);
  if (typeof e === "object" && e && "code" in e && (e as { code: string }).code === "23505") msg = "duplicate";
  for (const [k, v] of Object.entries(errorMap)) if (msg.includes(k)) return v[locale];
  return msg || dict[locale].error_generic;
}

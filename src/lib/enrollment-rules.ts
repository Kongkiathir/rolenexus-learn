// Labels and pure helpers for enrollment states. The database decides every transition.
export type EnrollmentStatus = "pending" | "confirmed" | "waitlisted" | "ineligible" | "withdrawn" | "cancelled";
export type CreditPolicy = "carry_progress" | "reset" | "review";

export const ENROLLMENT_STATUS_LABEL: Record<EnrollmentStatus, { th: string; en: string }> = {
  pending: { th: "รอยืนยัน", en: "Pending" },
  confirmed: { th: "ยืนยันแล้ว", en: "Confirmed" },
  waitlisted: { th: "Waiting List", en: "Waiting list" },
  ineligible: { th: "ไม่ผ่านเกณฑ์", en: "Ineligible" },
  withdrawn: { th: "ถอนแล้ว", en: "Withdrawn" },
  cancelled: { th: "ยกเลิกแล้ว", en: "Cancelled" },
};

export const CREDIT_POLICY_LABEL: Record<CreditPolicy, { th: string; en: string }> = {
  carry_progress: { th: "โอนความก้าวหน้าเดิม", en: "Carry progress" },
  reset: { th: "เริ่มใหม่ (ไม่เทียบผล)", en: "Reset" },
  review: { th: "รอผู้สอนพิจารณาเทียบผล", en: "Instructor review" },
};

export const REASON_LABEL: Record<string, { th: string; en: string }> = {
  prerequisite_not_met: { th: "ยังไม่ผ่านรายวิชาที่ต้องเรียนก่อน", en: "Prerequisites not met" },
  restricted_group: { th: "รายวิชานี้เปิดเฉพาะกลุ่มที่กำหนด", en: "Restricted to a specific group" },
  reservation_expired: { th: "หมดเวลากันที่นั่ง", en: "Reservation expired" },
  payment_after_expiry: { th: "ชำระเงินหลังหมดเวลา — จะคืนเงิน", en: "Paid after expiry — refund queued" },
  awaiting_payment: { th: "รอชำระเงิน", en: "Awaiting payment" },
  run_full: { th: "ที่นั่งเต็ม", en: "Run full" },
};

export interface MyEnrollment {
  enrollment_id: string;
  run_id: string;
  status: EnrollmentStatus;
  reason: string | null;
  waitlist_position: number | null;
  reserved_until: string | null;
  amount_due: number | null;
}

/** Active = holds or waits for a seat; the learner may withdraw. */
export const isActive = (s: EnrollmentStatus) => s === "pending" || s === "confirmed" || s === "waitlisted";

/** Minutes left on a seat reservation (0 when expired). */
export function minutesLeft(reservedUntil: string | null, now = new Date()): number {
  if (!reservedUntil) return 0;
  return Math.max(0, Math.ceil((new Date(reservedUntil).getTime() - now.getTime()) / 60000));
}

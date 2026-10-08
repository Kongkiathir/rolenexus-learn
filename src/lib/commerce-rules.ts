// Pure, client-safe helpers for orders/receipts. Money rules themselves live in the database.

export type OrderStatus = "pending_payment" | "paid" | "expired" | "cancelled" | "partially_refunded" | "refunded";
export type Channel = "promptpay" | "card" | "mobile_banking";

export const ORDER_STATUS_LABEL: Record<OrderStatus, { th: string; en: string }> = {
  pending_payment: { th: "รอชำระเงิน", en: "Awaiting payment" },
  paid: { th: "ชำระแล้ว", en: "Paid" },
  expired: { th: "หมดเวลาชำระ", en: "Expired" },
  cancelled: { th: "ยกเลิก", en: "Cancelled" },
  partially_refunded: { th: "คืนเงินบางส่วน", en: "Partially refunded" },
  refunded: { th: "คืนเงินแล้ว", en: "Refunded" },
};

export const CHANNEL_LABEL: Record<string, { th: string; en: string }> = {
  promptpay: { th: "พร้อมเพย์ (QR)", en: "PromptPay (QR)" },
  card: { th: "บัตรเครดิต/เดบิต", en: "Credit/debit card" },
  mobile_banking: { th: "Mobile Banking", en: "Mobile Banking" },
  unknown: { th: "ไม่ระบุ", en: "Unknown" },
};

export const REFUND_STATUS_LABEL: Record<string, { th: string; en: string }> = {
  requested: { th: "รอพิจารณา", en: "Requested" },
  approved: { th: "อนุมัติแล้ว รอส่ง Gateway", en: "Approved, awaiting gateway" },
  rejected: { th: "ไม่อนุมัติ", en: "Rejected" },
  processing: { th: "Gateway กำลังดำเนินการ", en: "Processing at gateway" },
  succeeded: { th: "คืนเงินสำเร็จ", en: "Refunded" },
  failed: { th: "Gateway ไม่สำเร็จ (ลองใหม่ได้)", en: "Gateway failed (retryable)" },
  cancelled: { th: "ยกเลิก", en: "Cancelled" },
};

/** Unpaid orders past their deadline are shown as expired even before the database marks them. */
export function effectiveOrderStatus(o: { status: string; expires_at: string }, now = new Date()): OrderStatus {
  if (o.status === "pending_payment" && new Date(o.expires_at).getTime() <= now.getTime()) return "expired";
  return o.status as OrderStatus;
}

/** Thai government fiscal year (Buddhist Era) — starts 1 October, Asia/Bangkok. */
export function thaiFiscalYear(d: Date): number {
  const bkk = new Date(d.getTime() + 7 * 3600_000);
  const y = bkk.getUTCFullYear();
  return (bkk.getUTCMonth() >= 9 ? y + 1 : y) + 543;
}

export function fmtTHB(n: number | string | null | undefined, locale: "th" | "en" = "th"): string {
  const v = Number(n ?? 0);
  return "฿" + v.toLocaleString(locale === "th" ? "th-TH" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function isValidTaxId(s: string): boolean {
  return s === "" || /^[0-9]{13}$/.test(s);
}

/** Only money confirmed by a verified gateway counts. Mirrors the ledger rule for UI summaries. */
export function countsAsRevenue(status: OrderStatus): boolean {
  return status === "paid" || status === "partially_refunded" || status === "refunded";
}

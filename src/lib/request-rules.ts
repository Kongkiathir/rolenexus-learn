// Pure rules for course-opening requests. UI hints only; the database function
// request_transition() is the single authority on who may do what.
import { z } from "zod";
import { thumbnailUrlSchema, thumbnailFocusSchema, thumbnailAltSchema } from './course-thumbnail-rules';

export type RequestStatus = "draft" | "submitted" | "faculty_review" | "central_review" | "approved" | "returned" | "rejected";
export type RequestAction = "submit" | "start_review" | "faculty_approve" | "central_approve" | "return" | "reject";
export type ProvisioningStatus = "pending" | "running" | "succeeded" | "provisioning_failed";

export const STATUS_LABEL: Record<RequestStatus, { th: string; en: string }> = {
  draft: { th: "ฉบับร่าง", en: "Draft" },
  submitted: { th: "ส่งคำขอแล้ว", en: "Submitted" },
  faculty_review: { th: "คณะกำลังตรวจสอบ", en: "Faculty review" },
  central_review: { th: "ส่วนกลางกำลังตรวจสอบ", en: "Central review" },
  approved: { th: "อนุมัติแล้ว", en: "Approved" },
  returned: { th: "ส่งกลับแก้ไข", en: "Returned" },
  rejected: { th: "ไม่อนุมัติ", en: "Rejected" },
};

export const COURSE_TYPES = ["credit", "non_credit", "micro_module"] as const;
export const COURSE_TYPE_LABEL: Record<(typeof COURSE_TYPES)[number], { th: string; en: string }> = {
  credit: { th: "รายวิชาหน่วยกิต", en: "Credit course" },
  non_credit: { th: "รายวิชาไม่นับหน่วยกิต", en: "Non-credit course" },
  micro_module: { th: "Micro Module", en: "Micro module" },
};

export const requestDataSchema = z
  .object({
    thumbnail_alt: thumbnailAltSchema,
    thumbnail_focus: thumbnailFocusSchema.default('center'),
    thumbnail_url: thumbnailUrlSchema.nullable().optional(),
    code: z.string().trim().regex(/^[A-Z0-9-]{2,20}$/, "code"),
    title_th: z.string().trim().min(2, "title_th").max(200, "title_th"),
    title_en: z.string().trim().min(2, "title_en").max(200, "title_en"),
    course_type: z.enum(COURSE_TYPES, { message: "course_type" }),
    target_group: z.string().trim().min(2, "target_group").max(500, "target_group"),
    hours: z.coerce.number().int("hours").min(1, "hours").max(500, "hours"),
    lessons: z.array(z.string().trim().min(1).max(200)).min(1, "lessons").max(200, "lessons"),
    term: z.string().regex(/^[1-3S]\/[0-9]{4}$/, "term"),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates"),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dates"),
    capacity: z.coerce.number().int("capacity").min(1, "capacity").max(10000, "capacity"),
    syllabus_path: z.string().regex(/\.pdf$/i, "syllabus_path"),
  })
  .refine((d) => d.end_date >= d.start_date, { message: "dates", path: ["end_date"] });

export type RequestData = z.infer<typeof requestDataSchema>;

export const FIELD_LABEL: Record<keyof RequestData, { th: string; en: string }> = {
  thumbnail_alt: { th: 'คำอธิบายภาพปก', en: 'Cover description' },
  thumbnail_focus: { th: 'จุดโฟกัสภาพ', en: 'Image focus' },
  thumbnail_url: { th: 'ภาพหน้าปกรายวิชา', en: 'Course thumbnail' },
  code: { th: "รหัสวิชา", en: "Code" },
  title_th: { th: "ชื่อวิชา (ไทย)", en: "Title (Thai)" },
  title_en: { th: "ชื่อวิชา (อังกฤษ)", en: "Title (English)" },
  course_type: { th: "ประเภท", en: "Type" },
  target_group: { th: "กลุ่มเป้าหมาย", en: "Target group" },
  hours: { th: "จำนวนชั่วโมง", en: "Hours" },
  lessons: { th: "บทเรียน", en: "Lessons" },
  term: { th: "ภาคการศึกษา", en: "Term" },
  start_date: { th: "วันเริ่ม", en: "Start date" },
  end_date: { th: "วันสิ้นสุด", en: "End date" },
  capacity: { th: "จำนวนรับ", en: "Capacity" },
  syllabus_path: { th: "แผนการสอน (PDF)", en: "Syllabus (PDF)" },
};

export const MAX_PDF_BYTES = 10 * 1024 * 1024;

export function checkPdf(file: { name: string; type: string; size: number }): string | null {
  if (!/\.pdf$/i.test(file.name) || (file.type && file.type !== "application/pdf")) return "not_pdf";
  if (file.size <= 0) return "empty";
  if (file.size > MAX_PDF_BYTES) return "too_large";
  return null;
}

export interface FieldChange {
  field: string;
  before: unknown;
  after: unknown;
}

/** Field-level differences between two submitted revisions. */
export function diffRevisions(before: Record<string, unknown> | null, after: Record<string, unknown>): FieldChange[] {
  if (!before) return [];
  const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).sort();
  return keys
    .filter((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null))
    .map((k) => ({ field: k, before: before[k] ?? null, after: after[k] ?? null }));
}

export function isOverdue(status: RequestStatus, deadline: string | null, now = new Date()): boolean {
  if (!deadline || status === "approved" || status === "rejected") return false;
  return new Date(deadline).getTime() < now.getTime();
}

export interface Actor {
  userId: string;
  isAdmin: boolean;
  facultyAdminOf: string[];
}

/** Which buttons to show. Mirrors request_transition(); never a security boundary. */
export function availableActions(
  req: { status: RequestStatus; requester_id: string; faculty_id: string },
  a: Actor,
): RequestAction[] {
  const own = req.requester_id === a.userId;
  const fadmin = a.isAdmin || a.facultyAdminOf.includes(req.faculty_id);
  if (own) return req.status === "draft" || req.status === "returned" ? ["submit"] : [];
  if (req.status === "submitted" && fadmin) return ["start_review", "return", "reject"];
  if (req.status === "faculty_review" && fadmin) return ["faculty_approve", "return", "reject"];
  if (req.status === "central_review" && a.isAdmin) return ["central_approve", "return", "reject"];
  return [];
}

/** The course is only "ready" once provisioning actually succeeded. */
export function isCourseReady(job: { status: ProvisioningStatus } | null | undefined): boolean {
  return job?.status === "succeeded";
}

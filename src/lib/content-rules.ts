// Client-safe helpers for the course workspace.
export const EXTERNAL_KEY_RE = /^course-v1:[A-Za-z0-9_.-]+\+[A-Za-z0-9_.-]+\+[A-Za-z0-9_.-]+$/;
export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

export const LOCK_LABEL: Record<string, { th: string; en: string }> = {
  draft: { th: "ยังไม่เผยแพร่", en: "Not published" },
  not_released: { th: "ยังไม่ถึงวันปล่อยบทเรียน", en: "Not released yet" },
  prerequisite: { th: "ต้องเรียนบทก่อนหน้าให้จบก่อน", en: "Complete the prerequisite first" },
  access_expired: { th: "สิทธิ์เข้าเรียนหมดอายุแล้ว", en: "Access expired" },
  no_access: { th: "ไม่มีสิทธิ์เข้าถึง", en: "No access" },
};
export const MEDIA_STATUS_LABEL: Record<string, { th: string; en: string }> = {
  uploaded: { th: "อัปโหลดแล้ว", en: "Uploaded" },
  queued: { th: "รอคิวแปลงไฟล์", en: "Queued" },
  processing: { th: "กำลังแปลงไฟล์", en: "Processing" },
  ready: { th: "พร้อมใช้งาน", en: "Ready" },
  failed: { th: "แปลงไม่สำเร็จ", en: "Failed" },
};
export const KIND_LABEL: Record<string, { th: string; en: string }> = {
  text: { th: "ข้อความ", en: "Text" }, video: { th: "วิดีโอ", en: "Video" }, pdf: { th: "PDF", en: "PDF" },
  scorm: { th: "SCORM", en: "SCORM" }, xapi: { th: "xAPI", en: "xAPI" }, live: { th: "สอนสด", en: "Live" },
};

export function fmtTimestamp(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return (h ? `${h}:${String(m).padStart(2, "0")}` : String(m)) + ":" + String(r).padStart(2, "0");
}

/** Accepts only uploads the pipeline can handle. */
export function classifyUpload(file: { name: string; type: string; size: number }): { kind: "video" | "pdf" | "scorm" } | { error: string } {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (file.size <= 0) return { error: "empty_file" };
  if (ext === "mp4" || ext === "mov") return file.size <= 500 * 1024 * 1024 ? { kind: "video" } : { error: "file_too_large" };
  if (ext === "pdf") return file.size <= 50 * 1024 * 1024 ? { kind: "pdf" } : { error: "file_too_large" };
  if (ext === "zip") return file.size <= 100 * 1024 * 1024 ? { kind: "scorm" } : { error: "file_too_large" };
  return { error: "unsupported_type" };
}

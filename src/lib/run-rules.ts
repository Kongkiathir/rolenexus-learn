// Pure helpers for course runs: Bangkok time, enrollment phase, pricing, filters.
// Display/UX only — the database (enroll_in_run, triggers) is the authority.
import { z } from "zod";

export const TZ = "Asia/Bangkok";

export function fmtBangkok(iso: string | null | undefined, locale: "th" | "en" = "th", withTime = true): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", {
    timeZone: TZ, day: "2-digit", month: "short", year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}),
  }).format(new Date(iso));
}

/** "2027-06-01T09:00" typed in a form = Bangkok wall time → ISO instant. */
export function bangkokLocalToIso(local: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  return new Date(`${local}:00+07:00`).toISOString();
}

/** ISO instant → "YYYY-MM-DDTHH:mm" in Bangkok, for datetime-local inputs. */
export function isoToBangkokLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 7 * 3600_000);
  return d.toISOString().slice(0, 16);
}

export type Phase = "coming_soon" | "open" | "closed" | "suspended" | "cancelled" | "draft";

export interface RunLike {
  status: string;
  enroll_opens_at: string | null;
  enroll_closes_at: string | null;
  access: "free" | "paid" | "restricted";
  price: number | string;
  early_bird_price: number | string | null;
  early_bird_until: string | null;
}

export function enrollmentPhase(r: RunLike, now = new Date()): Phase {
  if (r.status === "suspended" || r.status === "cancelled" || r.status === "draft") return r.status;
  if (r.status !== "open") return "closed";
  if (r.enroll_opens_at && now < new Date(r.enroll_opens_at)) return "coming_soon";
  if (r.enroll_closes_at && now >= new Date(r.enroll_closes_at)) return "closed";
  return "open";
}

export function effectivePrice(r: RunLike, now = new Date()): { price: number; earlyBird: boolean } {
  const base = Number(r.price);
  if (r.early_bird_price != null && r.early_bird_until && now < new Date(r.early_bird_until)) {
    return { price: Number(r.early_bird_price), earlyBird: true };
  }
  return { price: base, earlyBird: false };
}

export function quotaPct(enrolled: number, capacity: number | null): number | null {
  if (!capacity) return null;
  return Math.round((enrolled / capacity) * 100);
}
export const overQuotaAlert = (enrolled: number, capacity: number | null) => !!capacity && enrolled * 10 >= capacity * 8;

/** Only YouTube/Vimeo, converted to an embeddable https URL. */
export function videoEmbedUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^www\./, "");
  if (host === "youtube.com") {
    if (u.pathname.startsWith("/embed/")) return `https://www.youtube.com${u.pathname}`;
    const v = u.searchParams.get("v");
    return v && /^[\w-]{6,20}$/.test(v) ? `https://www.youtube.com/embed/${v}` : null;
  }
  if (host === "youtu.be") { const id = u.pathname.slice(1); return /^[\w-]{6,20}$/.test(id) ? `https://www.youtube.com/embed/${id}` : null; }
  if (host === "player.vimeo.com") return `https://player.vimeo.com${u.pathname}`;
  if (host === "vimeo.com") { const id = u.pathname.slice(1); return /^\d+$/.test(id) ? `https://player.vimeo.com/video/${id}` : null; }
  return null;
}

export interface CatalogFilter {
  q: string;
  faculty: string;
  category: string;
  level: string;
  price: "" | "free" | "paid" | "early_bird";
  startFrom: string; // YYYY-MM-DD
}

export function matchesFilter(
  r: RunLike & { starts_on: string; category: string; level: string },
  course: { faculty_id: string; code: string; title_th: string; title_en: string } | undefined,
  f: CatalogFilter,
  now = new Date(),
): boolean {
  if (!course) return false;
  if (f.faculty && course.faculty_id !== f.faculty) return false;
  if (f.category && r.category !== f.category) return false;
  if (f.level && r.level !== f.level) return false;
  if (f.startFrom && r.starts_on < f.startFrom) return false;
  const p = effectivePrice(r, now);
  if (f.price === "free" && p.price > 0) return false;
  if (f.price === "paid" && p.price === 0) return false;
  if (f.price === "early_bird" && !p.earlyBird) return false;
  const q = f.q.trim().toLowerCase();
  if (q && ![course.code, course.title_th, course.title_en].some((s) => s.toLowerCase().includes(q))) return false;
  return true;
}

export const LEVELS = ["all", "beginner", "intermediate", "advanced"] as const;
export const LEVEL_LABEL: Record<(typeof LEVELS)[number], { th: string; en: string }> = {
  all: { th: "ทุกระดับ", en: "All levels" },
  beginner: { th: "เริ่มต้น", en: "Beginner" },
  intermediate: { th: "กลาง", en: "Intermediate" },
  advanced: { th: "สูง", en: "Advanced" },
};

export const runSettingsSchema = z
  .object({
    category: z.string().trim().max(60),
    level: z.enum(LEVELS),
    enroll_opens_at: z.string().nullable(),
    enroll_closes_at: z.string().nullable(),
    capacity: z.number().int().positive().nullable(),
    min_enrollment: z.number().int().positive().nullable(),
    early_bird_price: z.number().positive().nullable(),
    early_bird_until: z.string().nullable(),
    preview_video_url: z.string().nullable(),
    price: z.number(),
    access: z.enum(["free", "paid", "restricted"]),
  })
  .superRefine((v, ctx) => {
    if (v.enroll_opens_at && v.enroll_closes_at && v.enroll_closes_at <= v.enroll_opens_at) ctx.addIssue({ code: "custom", message: "window_order", path: ["enroll_closes_at"] });
    if (v.min_enrollment && v.capacity && v.min_enrollment > v.capacity) ctx.addIssue({ code: "custom", message: "min_gt_cap", path: ["min_enrollment"] });
    if ((v.early_bird_price == null) !== (v.early_bird_until == null)) ctx.addIssue({ code: "custom", message: "early_bird_pair", path: ["early_bird_price"] });
    if (v.early_bird_price != null && (v.access !== "paid" || v.early_bird_price >= v.price)) ctx.addIssue({ code: "custom", message: "early_bird_price", path: ["early_bird_price"] });
    if (v.preview_video_url && !videoEmbedUrl(v.preview_video_url)) ctx.addIssue({ code: "custom", message: "video_url", path: ["preview_video_url"] });
  });

export const statusChangeSchema = z.object({
  status: z.enum(["suspended", "cancelled", "open"]),
  reason: z.string().trim(),
  expected_reopen_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
}).superRefine((v, ctx) => {
  if (v.status !== "open" && v.reason.length < 5) ctx.addIssue({ code: "custom", message: "reason_required", path: ["reason"] });
});

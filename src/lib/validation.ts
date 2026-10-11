import { z } from "zod";
import { thumbnailUrlSchema, thumbnailFocusSchema, thumbnailAltSchema } from './course-thumbnail-rules';

export const emailSchema = z.string().trim().email().max(255);
export const passwordSchema = z
  .string()
  .min(8, "password_min")
  .max(72)
  .regex(/[A-Za-z]/, "password_letter")
  .regex(/[0-9]/, "password_digit");

export const signUpSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: emailSchema,
  password: passwordSchema,
  captchaToken: z.string().max(4096).optional(),
  redirectTo: z.string().url().max(500),
});

export const reasonSchema = z.string().trim().min(5, "reason_min").max(500);

export const accountActionSchema = z.object({
  userId: z.string().uuid(),
  action: z.enum(["approve", "suspend", "restore", "delete"]),
  reason: reasonSchema,
});

export const roleAssignSchema = z
  .object({
    userId: z.string().uuid(),
    role: z.enum(["admin", "instructor", "learner", "observer", "faculty_admin"]),
    facultyId: z.string().uuid().nullable(),
    courseId: z.string().uuid().nullable(),
  })
  .refine((v) => !(v.facultyId && v.courseId), { message: "scope_one" })
  .refine((v) => v.role === "admin" || v.facultyId || v.courseId, { message: "scope_required" })
  .refine((v) => v.role !== "faculty_admin" || !!v.facultyId, { message: "faculty_scope_required" });

export const lessonSchema = z.object({
  title_th: z.string().trim().min(2).max(200),
  title_en: z.string().trim().max(200).default(""),
  body: z.string().trim().max(20000).default(""),
  is_public: z.boolean().default(false),
});

export const submissionSchema = z.object({
  content: z.string().trim().min(1).max(5000),
});

export const guestSettingsSchema = z.object({
  enabled: z.boolean(),
  session_minutes: z.number().int().min(5).max(240),
  max_lessons: z.number().int().min(1).max(50),
});

export const profileSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  locale: z.enum(["th", "en"]),
});

export type AccountAction = z.infer<typeof accountActionSchema>["action"];

export function actionToStatus(action: AccountAction): "active" | "suspended" | "deleted" {
  if (action === "suspend") return "suspended";
  if (action === "delete") return "deleted";
  return "active";
}

// ===== Catalog (module 2) =====
const hex = /^#[0-9a-fA-F]{6}$/;
export const facultySchema = z.object({
  code: z.string().trim().regex(/^[A-Z0-9-]{2,20}$/, "code_format"),
  name_th: z.string().trim().min(2).max(200),
  name_en: z.string().trim().min(2).max(200),
  unit_type: z.enum(["faculty", "unit"]),
  color: z.string().regex(hex, "color_format"),
  theme: z.enum(["light", "dark"]),
});

export const courseDefSchema = z.object({
  thumbnail_alt: thumbnailAltSchema,
    thumbnail_focus: thumbnailFocusSchema.default('center'),
  thumbnail_url: thumbnailUrlSchema.nullable().optional(),
  faculty_id: z.string().uuid(),
  code: z.string().trim().regex(/^[A-Z0-9-]{2,20}$/, "code_format"),
  title_th: z.string().trim().min(2).max(200),
  title_en: z.string().trim().min(2).max(200),
  description: z.string().trim().max(5000).default(""),
  credits: z.number().min(0).max(30),
});

const accessFields = {
  access: z.enum(["free", "paid", "restricted"]),
  price: z.number().min(0).max(1_000_000),
  restricted_faculty_id: z.string().uuid().nullable(),
};
function accessRules<T extends { access: string; price: number; restricted_faculty_id: string | null }>(v: T, ctx: z.RefinementCtx) {
  if (v.access === "paid" && !(v.price > 0)) ctx.addIssue({ code: "custom", message: "price_required", path: ["price"] });
  if (v.access !== "paid" && v.price !== 0) ctx.addIssue({ code: "custom", message: "price_must_be_zero", path: ["price"] });
  if ((v.access === "restricted") !== !!v.restricted_faculty_id)
    ctx.addIssue({ code: "custom", message: "restricted_group_required", path: ["restricted_faculty_id"] });
}

export const courseRunSchema = z
  .object({
    course_id: z.string().uuid(),
    term: z.string().regex(/^[1-3S]\/[0-9]{4}$/, "term_format"),
    starts_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    ends_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    status: z.enum(["draft", "open", "closed"]),
    capacity: z.number().int().positive().nullable(),
    ...accessFields,
  })
  .superRefine((v, ctx) => {
    if (v.ends_on < v.starts_on) ctx.addIssue({ code: "custom", message: "dates_order", path: ["ends_on"] });
    accessRules(v, ctx);
  });

export const programSchema = z
  .object({
    faculty_id: z.string().uuid(),
    kind: z.enum(["curriculum", "course_set", "micro_module"]),
    code: z.string().trim().regex(/^[A-Z0-9-]{2,30}$/, "code_format"),
    title_th: z.string().trim().min(2).max(200),
    title_en: z.string().trim().max(200).default(""),
    min_electives: z.number().int().min(0).max(100),
    is_published: z.boolean(),
    ...accessFields,
  })
  .superRefine(accessRules);

export const learningPathSchema = z.object({
  faculty_id: z.string().uuid(),
  code: z.string().trim().regex(/^[A-Z0-9-]{2,30}$/, "code_format"),
  title_th: z.string().trim().min(2).max(200),
  title_en: z.string().trim().max(200).default(""),
  is_published: z.boolean(),
});

export const progressSchema = z.object({
  progress_pct: z.number().int().min(0).max(100),
  passed: z.boolean(),
});

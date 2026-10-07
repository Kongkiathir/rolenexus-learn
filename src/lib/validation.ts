import { z } from "zod";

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
    role: z.enum(["admin", "instructor", "learner", "observer"]),
    facultyId: z.string().uuid().nullable(),
    courseId: z.string().uuid().nullable(),
  })
  .refine((v) => !(v.facultyId && v.courseId), { message: "scope_one" })
  .refine((v) => v.role === "admin" || v.facultyId || v.courseId, { message: "scope_required" });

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

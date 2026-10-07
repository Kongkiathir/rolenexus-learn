import { describe, expect, it } from "vitest";
import { checkStatusChange, effectiveStatus } from "@/lib/integrations";
import { canClaim, canViewMore } from "@/lib/guest-rules";
import { accountActionSchema, roleAssignSchema, signUpSchema } from "@/lib/validation";

const uuid = "00000000-0000-4000-8000-000000000001";

describe("integration status rules", () => {
  it("DEMO is always allowed", () => {
    expect(checkStatusChange({ key: "openedx", requested: "demo", secretsPresent: false, approvalRecorded: false }).ok).toBe(true);
  });
  it("CONNECTED is refused without credentials", () => {
    expect(checkStatusChange({ key: "openedx", requested: "connected", secretsPresent: false, approvalRecorded: false })).toEqual({ ok: false, error: "missing_secrets" });
  });
  it("ThaID needs approval even with credentials", () => {
    expect(checkStatusChange({ key: "thaid", requested: "connected", secretsPresent: true, approvalRecorded: false })).toEqual({ ok: false, error: "approval_required" });
  });
  it("VERIFIED is refused when no real health check exists", () => {
    expect(checkStatusChange({ key: "line", requested: "verified", secretsPresent: true, approvalRecorded: false })).toEqual({ ok: false, error: "no_health_check" });
  });
  it("stored CONNECTED shows as DEMO when credentials disappear", () => {
    expect(effectiveStatus("connected", false)).toBe("demo");
  });
});

describe("guest preview rules", () => {
  const base = { id: "s", created_at: new Date().toISOString(), claimed_by: null as string | null, expires_at: new Date(Date.now() + 60_000).toISOString() };
  it("unclaimed recent session can be claimed", () => {
    expect(canClaim(base).ok).toBe(true);
  });
  it("a session already claimed by another account cannot be claimed", () => {
    expect(canClaim({ ...base, claimed_by: uuid })).toEqual({ ok: false, error: "already_claimed" });
  });
  it("missing session (no token in this browser) cannot be claimed", () => {
    expect(canClaim(null)).toEqual({ ok: false, error: "no_session" });
  });
  it("session older than 24h after expiry cannot be claimed", () => {
    expect(canClaim({ ...base, expires_at: new Date(Date.now() - 25 * 3600_000).toISOString() })).toEqual({ ok: false, error: "too_old" });
  });
  it("lesson limit blocks a new lesson but allows re-reading", () => {
    expect(canViewMore(["a", "b", "c"], "d", 3)).toBe(false);
    expect(canViewMore(["a", "b", "c"], "a", 3)).toBe(true);
  });
});

describe("input validation", () => {
  it("rejects weak passwords at signup", () => {
    expect(signUpSchema.safeParse({ fullName: "สมชาย", email: "a@b.co", password: "short", redirectTo: "https://x.test" }).success).toBe(false);
  });
  it("account actions require a reason of at least 5 characters", () => {
    expect(accountActionSchema.safeParse({ userId: uuid, action: "suspend", reason: "no" }).success).toBe(false);
    expect(accountActionSchema.safeParse({ userId: uuid, action: "suspend", reason: "ทุจริตการสอบ" }).success).toBe(true);
  });
  it("non-admin roles must be scoped to a faculty or course", () => {
    expect(roleAssignSchema.safeParse({ userId: uuid, role: "observer", facultyId: null, courseId: null }).success).toBe(false);
    expect(roleAssignSchema.safeParse({ userId: uuid, role: "observer", facultyId: uuid, courseId: uuid }).success).toBe(false);
  });
});

import { courseRunSchema, facultySchema, programSchema } from "@/lib/validation";

describe("catalog validation", () => {
  const run = { course_id: uuid, term: "1/2569", starts_on: "2026-06-01", ends_on: "2026-10-01", status: "open" as const, capacity: null, access: "free" as const, price: 0, restricted_faculty_id: null };
  it("accepts a valid free run", () => expect(courseRunSchema.safeParse(run).success).toBe(true));
  it("rejects end date before start", () => expect(courseRunSchema.safeParse({ ...run, ends_on: "2026-05-01" }).success).toBe(false));
  it("rejects bad term format", () => expect(courseRunSchema.safeParse({ ...run, term: "2569/1" }).success).toBe(false));
  it("paid needs a price above 0", () => expect(courseRunSchema.safeParse({ ...run, access: "paid", price: 0 }).success).toBe(false));
  it("restricted needs an allowed faculty", () => expect(courseRunSchema.safeParse({ ...run, access: "restricted" }).success).toBe(false));
  it("faculty color must be #RRGGBB", () =>
    expect(facultySchema.safeParse({ code: "ENG", name_th: "วิศวะ", name_en: "Eng", unit_type: "faculty", color: "green", theme: "light" }).success).toBe(false));
  it("program electives count cannot be negative", () =>
    expect(programSchema.safeParse({ faculty_id: uuid, kind: "course_set", code: "SET-1", title_th: "ชุดวิชา", title_en: "", min_electives: -1, is_published: false, access: "free", price: 0, restricted_faculty_id: null }).success).toBe(false));
});

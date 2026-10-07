import { describe, expect, it } from "vitest";
import {
  bangkokLocalToIso, effectivePrice, enrollmentPhase, fmtBangkok, isoToBangkokLocal, matchesFilter, overQuotaAlert,
  runSettingsSchema, statusChangeSchema, videoEmbedUrl,
} from "@/lib/run-rules";

const base = { status: "open", enroll_opens_at: null, enroll_closes_at: null, access: "paid" as const, price: 1500, early_bird_price: 990, early_bird_until: "2027-01-15T00:00:00Z" };
const now = new Date("2027-01-10T00:00:00Z");

describe("Bangkok time", () => {
  it("form time is read as Bangkok (UTC+7)", () => expect(bangkokLocalToIso("2027-06-01T09:00")).toBe("2027-06-01T02:00:00.000Z"));
  it("round-trips back to Bangkok wall time", () => expect(isoToBangkokLocal("2027-06-01T02:00:00.000Z")).toBe("2027-06-01T09:00"));
  it("displays in Bangkok", () => expect(fmtBangkok("2027-06-01T17:30:00Z", "en")).toContain("00:30"));
});

describe("enrollment phase", () => {
  it("coming soon before opening", () => expect(enrollmentPhase({ ...base, enroll_opens_at: "2027-02-01T00:00:00Z" }, now)).toBe("coming_soon"));
  it("closed at/after closing", () => expect(enrollmentPhase({ ...base, enroll_closes_at: "2027-01-10T00:00:00Z" }, now)).toBe("closed"));
  it("suspended stays suspended", () => expect(enrollmentPhase({ ...base, status: "suspended" }, now)).toBe("suspended"));
});

describe("early bird", () => {
  it("applies before deadline", () => expect(effectivePrice(base, now)).toEqual({ price: 990, earlyBird: true }));
  it("regular price after deadline", () => expect(effectivePrice(base, new Date("2027-01-16T00:00:00Z"))).toEqual({ price: 1500, earlyBird: false }));
});

describe("quota alert at 80%", () => {
  it("39/50 no alert", () => expect(overQuotaAlert(39, 50)).toBe(false));
  it("40/50 alert", () => expect(overQuotaAlert(40, 50)).toBe(true));
  it("no capacity no alert", () => expect(overQuotaAlert(100, null)).toBe(false));
});

describe("catalog filters", () => {
  const run = { ...base, starts_on: "2027-03-01", category: "ธุรกิจ", level: "beginner" };
  const course = { faculty_id: "F1", code: "BUS101", title_th: "การตลาด", title_en: "Marketing" };
  const f = { q: "", faculty: "", category: "", level: "", price: "" as const, startFrom: "" };
  it("faculty", () => expect(matchesFilter(run, course, { ...f, faculty: "F2" }, now)).toBe(false));
  it("category + level", () => expect(matchesFilter(run, course, { ...f, category: "ธุรกิจ", level: "beginner" }, now)).toBe(true));
  it("free excludes paid", () => expect(matchesFilter(run, course, { ...f, price: "free" }, now)).toBe(false));
  it("early bird", () => expect(matchesFilter(run, course, { ...f, price: "early_bird" }, now)).toBe(true));
  it("start date", () => expect(matchesFilter(run, course, { ...f, startFrom: "2027-04-01" }, now)).toBe(false));
  it("search Thai title", () => expect(matchesFilter(run, course, { ...f, q: "ตลาด" }, now)).toBe(true));
});

describe("preview video", () => {
  it("youtube watch → embed", () => expect(videoEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("https://www.youtube.com/embed/dQw4w9WgXcQ"));
  it("rejects other hosts", () => expect(videoEmbedUrl("https://evil.example/x")).toBeNull());
  it("rejects http", () => expect(videoEmbedUrl("http://youtu.be/dQw4w9WgXcQ")).toBeNull());
});

describe("validation", () => {
  const ok = { category: "", level: "all" as const, enroll_opens_at: "2027-01-01T00:00:00Z", enroll_closes_at: "2027-02-01T00:00:00Z", capacity: 30, min_enrollment: 10, early_bird_price: null, early_bird_until: null, preview_video_url: null, price: 0, access: "free" as const };
  it("valid settings", () => expect(runSettingsSchema.safeParse(ok).success).toBe(true));
  it("close before open rejected", () => expect(runSettingsSchema.safeParse({ ...ok, enroll_closes_at: "2026-12-01T00:00:00Z" }).success).toBe(false));
  it("minimum above capacity rejected", () => expect(runSettingsSchema.safeParse({ ...ok, min_enrollment: 31 }).success).toBe(false));
  it("early bird on free run rejected", () => expect(runSettingsSchema.safeParse({ ...ok, early_bird_price: 10, early_bird_until: "2027-01-05T00:00:00Z" }).success).toBe(false));
  it("suspend needs a reason", () => expect(statusChangeSchema.safeParse({ status: "suspended", reason: "", expected_reopen_on: null }).success).toBe(false));
});

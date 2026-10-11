import { describe, expect, it } from "vitest";
import { availableActions, checkPdf, diffRevisions, isCourseReady, isOverdue, requestDataSchema } from "@/lib/request-rules";
import { provisionOpenEdx, runKey } from "@/lib/provisioning.server";

const valid = {
  code: "ENG301", title_th: "วิชา", title_en: "Course", course_type: "credit", target_group: "นักศึกษาปี 3",
  hours: 45, lessons: ["บทที่ 1"], term: "1/2570", start_date: "2027-06-01", end_date: "2027-09-30", capacity: 40,
  syllabus_path: "x/1.pdf",
};

describe("request form validation", () => {
  it('preserves submitted focus and rejects unrecognised positions', () => {
    expect(requestDataSchema.parse({ ...valid, thumbnail_focus: 'bottom-right' }).thumbnail_focus).toBe('bottom-right');
    expect(requestDataSchema.parse(valid).thumbnail_focus).toBe('center');
    expect(requestDataSchema.safeParse({ ...valid, thumbnail_focus: 'invalid' }).success).toBe(false);
  });
  it("accepts a complete request", () => expect(requestDataSchema.safeParse(valid).success).toBe(true));
  it("rejects end date before start date", () => expect(requestDataSchema.safeParse({ ...valid, end_date: "2027-05-01" }).success).toBe(false));
  it("rejects zero capacity", () => expect(requestDataSchema.safeParse({ ...valid, capacity: 0 }).success).toBe(false));
  it("rejects missing lessons", () => expect(requestDataSchema.safeParse({ ...valid, lessons: [] }).success).toBe(false));
  it("rejects non-PDF syllabus", () => expect(requestDataSchema.safeParse({ ...valid, syllabus_path: "x/1.docx" }).success).toBe(false));
});

describe("pdf check", () => {
  it("allows a PDF under 10 MB", () => expect(checkPdf({ name: "a.pdf", type: "application/pdf", size: 1000 })).toBeNull());
  it("blocks files over 10 MB", () => expect(checkPdf({ name: "a.pdf", type: "application/pdf", size: 10 * 1024 * 1024 + 1 })).toBe("too_large"));
  it("blocks other types", () => expect(checkPdf({ name: "a.png", type: "image/png", size: 10 })).toBe("not_pdf"));
});

describe("diff between revisions", () => {
  it("lists only changed fields", () => {
    expect(diffRevisions({ hours: 30, code: "A" }, { hours: 45, code: "A" })).toEqual([{ field: "hours", before: 30, after: 45 }]);
  });
  it("first revision has no diff", () => expect(diffRevisions(null, { a: 1 })).toEqual([]));
});

describe("deadline", () => {
  const now = new Date("2027-01-10T00:00:00Z");
  it("past deadline under review is overdue", () => expect(isOverdue("faculty_review", "2027-01-09T00:00:00Z", now)).toBe(true));
  it("approved is never overdue", () => expect(isOverdue("approved", "2027-01-09T00:00:00Z", now)).toBe(false));
});

describe("action visibility (mirrors server)", () => {
  const req = { requester_id: "u1", faculty_id: "ENG" };
  it("requester can only submit own draft", () => {
    expect(availableActions({ ...req, status: "draft" }, { userId: "u1", isAdmin: true, facultyAdminOf: ["ENG"] })).toEqual(["submit"]);
  });
  it("faculty admin of another faculty sees nothing", () => {
    expect(availableActions({ ...req, status: "submitted" }, { userId: "u2", isAdmin: false, facultyAdminOf: ["BUS"] })).toEqual([]);
  });
  it("only central admin acts at central review", () => {
    expect(availableActions({ ...req, status: "central_review" }, { userId: "u2", isAdmin: false, facultyAdminOf: ["ENG"] })).toEqual([]);
  });
});

describe("Open edX provisioning", () => {
  const d = { code: "ENG301", title_th: "ก", title_en: "A", term: "1/2570", start_date: "2027-06-01", end_date: "2027-09-30" };
  const cfg = { lmsUrl: "https://lms.x", studioUrl: "https://studio.x", clientId: "id", clientSecret: "s", org: "RUS" };
  it("run key from term", () => expect(runKey("2/2570")).toBe("2570T2"));
  it("fails without configuration", async () => {
    const r = await provisionOpenEdx({}, d, (() => { throw new Error("no call"); }) as any);
    expect(r.ok).toBe(false);
  });
  it("fails when Open edX returns an error", async () => {
    const f = (async (u: string) => (String(u).includes("oauth2") ? new Response(JSON.stringify({ access_token: "t" })) : new Response("boom", { status: 500 }))) as any;
    const r = await provisionOpenEdx(cfg, d, f);
    expect(r).toMatchObject({ ok: false });
  });
  it("succeeds only with a returned course id", async () => {
    const f = (async (u: string) => (String(u).includes("oauth2") ? new Response(JSON.stringify({ access_token: "t" })) : new Response(JSON.stringify({ id: "course-v1:RUS+ENG301+2570T1" }), { status: 201 }))) as any;
    expect(await provisionOpenEdx(cfg, d, f)).toEqual({ ok: true, externalId: "course-v1:RUS+ENG301+2570T1" });
  });
  it("course not ready unless job succeeded", () => {
    expect(isCourseReady({ status: "provisioning_failed" })).toBe(false);
    expect(isCourseReady({ status: "succeeded" })).toBe(true);
  });
});

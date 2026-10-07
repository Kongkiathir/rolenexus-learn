// @vitest-environment node
/**
 * Live tests for module 3 (course-opening request workflow) against the real backend.
 * Throw-away users (test-req-*@test.invalid); requests are flagged is_demo before cleanup.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env["SUPABASE_URL"];
const ANON = process.env["SUPABASE_PUBLISHABLE_KEY"];
const SERVICE = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const run = !!(URL && ANON && SERVICE);
const ENG = "11111111-0000-0000-0000-000000000001";
const BUS = "11111111-0000-0000-0000-000000000002";

function keyFetch(key: string): typeof fetch {
  return (input, init) => {
    const h = new Headers(init?.headers);
    if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
}
const mk = (key: string) => createClient(URL!, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: keyFetch(key) } });

describe.skipIf(!run)("course request workflow (live)", () => {
  const admin = run ? mk(SERVICE!) : (null as unknown as SupabaseClient);
  const tag = String(Date.now()).slice(-7);
  const pw = "Test-" + crypto.randomUUID();
  type Name = "inst" | "engAdmin" | "busAdmin" | "central" | "learner" | "obs";
  const ids = {} as Record<Name, string>;
  const c = {} as Record<Name, SupabaseClient>;
  const requests: string[] = [];
  const pdf = new Blob(["%PDF-1.4\n%test\n"], { type: "application/pdf" });

  async function makeUser(name: Name, roles: Array<{ role: string; faculty_id?: string }>) {
    const email = `test-req-${name}-${tag}@test.invalid`;
    const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
    if (error) throw error;
    ids[name] = data.user.id;
    await admin.from("profiles").update({ status: "active", is_demo: true }).eq("id", data.user.id);
    await admin.from("user_roles").delete().eq("user_id", data.user.id);
    if (roles.length) await admin.from("user_roles").insert(roles.map((r) => ({ user_id: data.user.id, ...r }) as any));
    const cl = mk(ANON!);
    const { error: se } = await cl.auth.signInWithPassword({ email, password: pw });
    if (se) throw se;
    c[name] = cl;
  }

  async function newRequest(code: string, extra: Record<string, unknown> = {}) {
    const { data, error } = await c.inst.from("course_requests").insert({ faculty_id: ENG, requester_id: ids.inst, draft: {} }).select("id").single();
    if (error) throw error;
    requests.push(data.id);
    const path = `${data.id}/syl.pdf`;
    const up = await c.inst.storage.from("syllabi").upload(path, pdf, { contentType: "application/pdf" });
    if (up.error) throw up.error;
    const draft = { code, title_th: "วิชาทดสอบ", title_en: "Test", course_type: "credit", target_group: "ทดสอบ", hours: 30,
      lessons: ["บทที่ 1", "บทที่ 2"], term: "1/2570", start_date: "2027-06-01", end_date: "2027-09-30", capacity: 30, syllabus_path: path, ...extra };
    const { error: ue } = await c.inst.from("course_requests").update({ draft }).eq("id", data.id);
    if (ue) throw ue;
    return data.id as string;
  }
  const tr = (cl: SupabaseClient, id: string, action: string, comment?: string) => cl.rpc("request_transition", { _id: id, _action: action, _comment: comment ?? null });

  beforeAll(async () => {
    await makeUser("inst", [{ role: "instructor", faculty_id: ENG }]);
    await makeUser("engAdmin", [{ role: "faculty_admin", faculty_id: ENG }]);
    await makeUser("busAdmin", [{ role: "faculty_admin", faculty_id: BUS }]);
    await makeUser("central", [{ role: "admin" }]);
    await makeUser("learner", []);
    await makeUser("obs", [{ role: "observer", faculty_id: ENG }]);
  }, 90_000);

  afterAll(async () => {
    for (const id of requests) {
      await admin.from("course_requests").update({ is_demo: true }).eq("id", id);
      await admin.from("notifications").delete().eq("request_id", id);
      const { data: jobs } = await admin.from("provisioning_jobs").select("course_id").eq("request_id", id);
      await admin.from("provisioning_jobs").delete().eq("request_id", id);
      await admin.from("course_request_events").delete().eq("request_id", id);
      await admin.from("course_request_revisions").delete().eq("request_id", id);
      await admin.from("course_requests").delete().eq("id", id);
      for (const j of jobs ?? []) await admin.from("courses").delete().eq("id", j.course_id);
      const { data: files } = await admin.storage.from("syllabi").list(id);
      if (files?.length) await admin.storage.from("syllabi").remove(files.map((f) => `${id}/${f.name}`));
    }
    for (const id of Object.values(ids)) await admin.auth.admin.deleteUser(id);
  }, 90_000);

  it("happy path: draft → submitted → faculty → central → approved, with provisioning job", async () => {
    const id = await newRequest(`T${tag}A`);
    expect((await tr(c.inst, id, "submit")).error).toBeNull();
    expect((await tr(c.engAdmin, id, "start_review", "รับเรื่อง")).error).toBeNull();
    expect((await tr(c.engAdmin, id, "faculty_approve", "ผ่านระดับคณะ")).error).toBeNull();
    expect((await tr(c.central, id, "central_approve", "อนุมัติ")).error).toBeNull();
    const { data: r } = await admin.from("course_requests").select("status, course_id, deadline_at").eq("id", id).single();
    expect(r!.status).toBe("approved");
    expect(r!.deadline_at).toBeNull();
    const { data: job } = await admin.from("provisioning_jobs").select("id, status").eq("request_id", id).single();
    expect(job!.status).toBe("pending");
    const { data: course } = await admin.from("courses").select("lifecycle").eq("id", r!.course_id).single();
    expect(course!.lifecycle).toBe("provisioning");
    const { data: ev } = await admin.from("course_request_events").select("action, comment").eq("request_id", id).order("created_at");
    expect(ev!.map((e) => e.action)).toEqual(["submit", "start_review", "faculty_approve", "central_approve"]);
    expect(ev![2]!.comment).toBe("ผ่านระดับคณะ");

    // not ready: a run cannot be opened before provisioning succeeds
    const open = await admin.from("course_runs").insert({ course_id: r!.course_id, term: "2/2570", starts_on: "2027-11-01", ends_on: "2028-02-01", status: "open" });
    expect(open.error?.message).toContain("course_not_provisioned");

    // failed provisioning, then a retry that succeeds
    await admin.rpc("provisioning_claim", { _job: job!.id });
    await admin.rpc("provisioning_finish", { _job: job!.id, _ok: false, _external: "", _error: "Open edX not configured", _actor: ids.central });
    const { data: failed } = await admin.from("provisioning_jobs").select("status, attempts").eq("id", job!.id).single();
    expect(failed).toEqual({ status: "provisioning_failed", attempts: 1 });
    expect((await admin.rpc("provisioning_claim", { _job: job!.id })).error).toBeNull();
    expect((await admin.rpc("provisioning_finish", { _job: job!.id, _ok: true, _external: "course-v1:RUS+T+2570T1", _error: "", _actor: ids.central })).error).toBeNull();
    const { data: after } = await admin.from("courses").select("lifecycle").eq("id", r!.course_id).single();
    expect(after!.lifecycle).toBe("active");
    const { data: runs } = await admin.from("course_runs").select("status").eq("course_id", r!.course_id);
    expect(runs).toEqual([{ status: "draft" }]);
  }, 30_000);

  it("incomplete request cannot be submitted", async () => {
    const id = await newRequest(`T${tag}B`, { hours: 0 });
    const { error } = await tr(c.inst, id, "submit");
    expect(error?.message).toContain("invalid_request_data: hours");
  });

  it("return requires a reason; resubmission creates revision 2 with history", async () => {
    const id = await newRequest(`T${tag}C`);
    await tr(c.inst, id, "submit");
    expect((await tr(c.engAdmin, id, "return", "")).error?.message).toContain("reason_required");
    expect((await tr(c.engAdmin, id, "return", "เพิ่มชั่วโมง")).error).toBeNull();
    const { data: cur } = await c.inst.from("course_requests").select("draft").eq("id", id).single();
    await c.inst.from("course_requests").update({ draft: { ...(cur!.draft as object), hours: 45 } }).eq("id", id);
    expect((await tr(c.inst, id, "submit")).error).toBeNull();
    const { data: revs } = await c.inst.from("course_request_revisions").select("revision, data").eq("request_id", id).order("revision");
    expect(revs!.map((r) => (r.data as any).hours)).toEqual([30, 45]);
  });

  it("reject is final", async () => {
    const id = await newRequest(`T${tag}D`);
    await tr(c.inst, id, "submit");
    expect((await tr(c.engAdmin, id, "reject", "ซ้ำกับวิชาเดิม")).error).toBeNull();
    expect((await tr(c.inst, id, "submit")).error?.message).toContain("invalid_transition");
  });

  it("other faculty's admin cannot see or review", async () => {
    const id = await newRequest(`T${tag}E`);
    await tr(c.inst, id, "submit");
    const { data } = await c.busAdmin.from("course_requests").select("id").eq("id", id);
    expect(data).toEqual([]);
    expect((await tr(c.busAdmin, id, "start_review")).error).not.toBeNull();
  });

  it("faculty admin cannot give final approval; requester cannot approve own", async () => {
    const id = await newRequest(`T${tag}F`);
    await tr(c.inst, id, "submit");
    await tr(c.engAdmin, id, "start_review");
    await tr(c.engAdmin, id, "faculty_approve");
    expect((await tr(c.engAdmin, id, "central_approve")).error).not.toBeNull();
    expect((await tr(c.inst, id, "central_approve")).error).not.toBeNull();
  });

  it("requester cannot change status directly or edit after submitting", async () => {
    const id = await newRequest(`T${tag}G`);
    const direct = await c.inst.from("course_requests").update({ status: "approved" } as any).eq("id", id);
    expect(direct.error).not.toBeNull();
    await tr(c.inst, id, "submit");
    const { data } = await c.inst.from("course_requests").update({ draft: { code: "HACK" } }).eq("id", id).select("id");
    expect(data ?? []).toEqual([]);
  });

  it("observer reads but cannot act; learner sees nothing", async () => {
    const id = await newRequest(`T${tag}H`);
    await tr(c.inst, id, "submit");
    const { data: seen } = await c.obs.from("course_requests").select("id").eq("id", id);
    expect(seen?.length).toBe(1);
    expect((await tr(c.obs, id, "start_review")).error).not.toBeNull();
    const { data: none } = await c.learner.from("course_requests").select("id").eq("id", id);
    expect(none).toEqual([]);
    expect((await c.learner.storage.from("syllabi").download(`${id}/syl.pdf`)).error).not.toBeNull();
  });

  it("users cannot run provisioning functions or delete history", async () => {
    expect((await c.central.rpc("provisioning_claim", { _job: crypto.randomUUID() })).error).not.toBeNull();
    const id = requests[0]!;
    const del = await admin.from("course_requests").delete().eq("id", id);
    expect(del.error?.message).toContain("retention_policy");
    const { data: r } = await admin.from("course_requests").select("retention_until, created_at").eq("id", id).single();
    const years = (new Date(r!.retention_until).getTime() - new Date(r!.created_at).getTime()) / (365.25 * 86400e3);
    expect(years).toBeGreaterThanOrEqual(4.99);
  });

  it("reviewers get notified on submit", async () => {
    const id = await newRequest(`T${tag}I`);
    await tr(c.inst, id, "submit");
    const { data } = await c.engAdmin.from("notifications").select("id").eq("request_id", id);
    expect(data?.length).toBe(1);
  });
});

// @vitest-environment node
/**
 * Live tests for module 4 (catalog, enrollment window, notifications, suspend/cancel, refunds).
 * Uses throw-away users (test-enr-*@test.invalid) and TEST courses (code T<tag>…) removed afterwards.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env["SUPABASE_URL"];
const ANON = process.env["SUPABASE_PUBLISHABLE_KEY"];
const SERVICE = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const run = !!(URL && ANON && SERVICE);
const ENG = "11111111-0000-0000-0000-000000000001";

function keyFetch(key: string): typeof fetch {
  return (input, init) => {
    const h = new Headers(init?.headers);
    if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
}
const mk = (key: string) => createClient(URL!, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: keyFetch(key) } });
const iso = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

describe.skipIf(!run)("enrollment & notifications (live)", () => {
  const admin = run ? mk(SERVICE!) : (null as unknown as SupabaseClient);
  const tag = String(Date.now()).slice(-7);
  const pw = "Test-" + crypto.randomUUID();
  type Name = "fadmin" | "l1" | "l2" | "l3" | "l4" | "obs";
  const ids = {} as Record<Name, string>;
  const c = {} as Record<Name, SupabaseClient>;
  let course = "", prereqCourse = "";
  let termN = 0;

  async function makeUser(name: Name, roles: Array<{ role: string; faculty_id?: string }>) {
    const email = `test-enr-${name}-${tag}@test.invalid`;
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
  async function newRun(extra: Record<string, unknown>) {
    termN += 1;
    const term = `2/${2600 + termN}`;
    const { data, error } = await c.fadmin.from("course_runs").insert({ course_id: course, term, starts_on: "2027-06-01", ends_on: "2027-09-30", status: "open", access: "free", price: 0, ...extra } as any).select("id").single();
    if (error) throw error;
    return data.id as string;
  }

  beforeAll(async () => {
    await makeUser("fadmin", [{ role: "faculty_admin", faculty_id: ENG }]);
    for (const n of ["l1", "l2", "l3", "l4"] as const) await makeUser(n, []);
    await makeUser("obs", [{ role: "observer", faculty_id: ENG }]);
    const a = await c.fadmin.from("courses").insert({ faculty_id: ENG, code: `T${tag}M`, title_th: "หลัก", title_en: "Main" }).select("id").single();
    const b = await c.fadmin.from("courses").insert({ faculty_id: ENG, code: `T${tag}P`, title_th: "พื้นฐาน", title_en: "Prereq" }).select("id").single();
    if (a.error || b.error) throw a.error ?? b.error;
    course = a.data.id; prereqCourse = b.data.id;
  }, 120_000);

  afterAll(async () => {
    for (const id of [course, prereqCourse]) {
      const { data: runs } = await admin.from("course_runs").select("id").eq("course_id", id);
      for (const r of runs ?? []) {
        await admin.from("refund_jobs").delete().eq("run_id", r.id);
        await admin.from("enrollment_transfers").delete().eq("from_run_id", r.id);
        await admin.from("enrollment_transfers").delete().eq("to_run_id", r.id);
        await admin.from("run_enrollments").delete().eq("run_id", r.id);
      }
      if (id) await admin.from("courses").delete().eq("id", id);
    }
    for (const id of Object.values(ids)) {
      await admin.from("notifications").delete().eq("user_id", id);
      await admin.from("notification_jobs").delete().eq("user_id", id);
      await admin.auth.admin.deleteUser(id);
    }
  }, 120_000);

  it("server rejects enrollment before the window opens and after it closes", async () => {
    const early = await newRun({ enroll_opens_at: iso(48), enroll_closes_at: iso(96) });
    expect((await c.l1.rpc("enroll_in_run", { _run: early })).error?.message).toContain("enrollment_not_open_yet");
    const late = await newRun({ enroll_opens_at: iso(-96), enroll_closes_at: iso(-1) });
    expect((await c.l1.rpc("enroll_in_run", { _run: late })).error?.message).toContain("enrollment_closed");
  });

  it("prerequisite must be passed first", async () => {
    await c.fadmin.from("course_prerequisites").insert({ course_id: course, prereq_course_id: prereqCourse });
    const r = await newRun({});
    const { data } = await c.l1.rpc("enroll_in_run", { _run: r });
    expect(data).toMatchObject({ status: "ineligible", reason: "prerequisite_not_met" });
    await c.fadmin.from("course_prerequisites").delete().eq("course_id", course);
  });

  it("interest toggles on and off; observer cannot mark interest", async () => {
    const r = await newRun({ enroll_opens_at: iso(48) });
    expect((await c.l1.from("run_interests").insert({ run_id: r, user_id: ids.l1 })).error).toBeNull();
    expect((await c.l1.from("run_interests").select("run_id").eq("run_id", r)).data?.length).toBe(1);
    await c.l1.from("run_interests").delete().eq("run_id", r).eq("user_id", ids.l1);
    expect((await c.l1.from("run_interests").select("run_id").eq("run_id", r)).data).toEqual([]);
    expect((await c.obs.from("run_interests").insert({ run_id: r, user_id: ids.obs })).error).not.toBeNull();
    expect((await c.l1.from("run_interests").insert({ run_id: r, user_id: ids.l2 })).error).not.toBeNull();
  });

  it("closing reminder (1 day) is queued and delivered to interested users", async () => {
    const r = await newRun({ enroll_opens_at: iso(-24), enroll_closes_at: iso(20) });
    await c.l2.from("run_interests").insert({ run_id: r, user_id: ids.l2 });
    await admin.rpc("run_notification_tick");
    const { data } = await admin.from("notification_jobs").select("kind, channel, status").eq("run_id", r).eq("user_id", ids.l2).order("channel");
    expect(data).toEqual([{ kind: "close_1d", channel: "email", status: "skipped" }, { kind: "close_1d", channel: "in_app", status: "sent" }]);
    await admin.rpc("run_notification_tick");
    const { count } = await admin.from("notification_jobs").select("id", { count: "exact", head: true }).eq("run_id", r).eq("user_id", ids.l2);
    expect(count).toBe(2); // no duplicates
  });

  it("80% quota alert reaches the faculty admin; trend counts real enrollments", async () => {
    const r = await newRun({ capacity: 5 });
    for (const n of ["l1", "l2", "l3"] as const) expect((await c[n].rpc("enroll_in_run", { _run: r })).error).toBeNull();
    expect((await admin.from("notification_jobs").select("id").eq("run_id", r).eq("kind", "quota_80")).data).toEqual([]);
    await c.l4.rpc("enroll_in_run", { _run: r });
    const { data: q } = await admin.from("notification_jobs").select("status").eq("run_id", r).eq("kind", "quota_80").eq("user_id", ids.fadmin).eq("channel", "in_app");
    expect(q).toEqual([{ status: "sent" }]);
    const { data: stats } = await c.fadmin.rpc("run_stats", { _run: r });
    expect((stats as any).enrolled).toBe(4);
    expect((stats as any).trend.reduce((s: number, t: any) => s + t.count, 0)).toBe(4);
    expect((await c.l1.rpc("run_stats", { _run: r })).error).not.toBeNull();
  });

  it("suspend requires a reason and notifies enrollees within 1 hour", async () => {
    const r = await newRun({});
    await c.l1.rpc("enroll_in_run", { _run: r });
    expect((await c.fadmin.from("course_runs").update({ status: "suspended" }).eq("id", r)).error?.message).toContain("reason_required");
    const reopen = new Date(Date.now() + 30 * 86400e3).toISOString().slice(0, 10);
    expect((await c.fadmin.from("course_runs").update({ status: "suspended", status_reason: "ผู้สอนลาป่วย", expected_reopen_on: reopen }).eq("id", r)).error).toBeNull();
    const { data: j } = await admin.from("notification_jobs").select("status, sent_at, deliver_by").eq("run_id", r).eq("user_id", ids.l1).eq("channel", "in_app").single();
    expect(j!.status).toBe("sent");
    expect(new Date(j!.sent_at!).getTime()).toBeLessThanOrEqual(new Date(j!.deliver_by!).getTime());
    const { data: n } = await c.l1.from("notifications").select("message_th").eq("run_id", r);
    expect(n?.[0]?.message_th).toContain("ผู้สอนลาป่วย");
  });

  it("cancel creates refund jobs for paid enrollments; cancellation is final", async () => {
    const r = await newRun({});
    await c.l1.rpc("enroll_in_run", { _run: r });
    await c.l2.rpc("enroll_in_run", { _run: r });
    await admin.from("run_enrollments").update({ amount_paid: 990 }).eq("run_id", r).eq("user_id", ids.l1);
    expect((await c.fadmin.from("course_runs").update({ status: "cancelled", status_reason: "ผู้สมัครไม่ถึงขั้นต่ำ" }).eq("id", r)).error).toBeNull();
    const { data: refunds } = await admin.from("refund_jobs").select("user_id, amount, status").eq("run_id", r);
    expect(refunds).toEqual([{ user_id: ids.l1, amount: 990, status: "pending" }]);
    expect((await c.fadmin.from("course_runs").update({ status: "open" }).eq("id", r)).error?.message).toContain("run_cancelled_final");
  });

  it("users cannot mark refunds, set paid amounts, or trigger notification jobs", async () => {
    expect((await c.fadmin.rpc("refund_record_attempt", { _job: crypto.randomUUID(), _status: "succeeded", _ref: "x", _error: "", _actor: ids.fadmin })).error).not.toBeNull();
    const { data: e } = await admin.from("run_enrollments").select("id").eq("user_id", ids.l1).limit(1).single();
    expect((await c.fadmin.from("run_enrollments").update({ amount_paid: 0 } as any).eq("id", e!.id)).error).not.toBeNull();
    expect((await c.l1.rpc("run_notification_tick")).error).not.toBeNull();
  });
});

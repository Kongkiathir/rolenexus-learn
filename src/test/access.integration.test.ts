// @vitest-environment node
/**
 * Live authorization tests against the real backend API (direct API calls, no UI).
 * Creates throw-away test accounts (test-*@test.invalid, flagged is_demo) and deletes them afterwards.
 * Skipped automatically when server credentials are not available.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env["SUPABASE_URL"];
const ANON = process.env["SUPABASE_PUBLISHABLE_KEY"];
const SERVICE = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const run = !!(URL && ANON && SERVICE);

const ENG = "11111111-0000-0000-0000-000000000001";
const ENG101 = "22222222-0000-0000-0000-000000000001";
const ENG202 = "22222222-0000-0000-0000-000000000002";
const BUS101 = "22222222-0000-0000-0000-000000000003";

function keyFetch(key: string): typeof fetch {
  return (input, init) => {
    const h = new Headers(init?.headers);
    if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
}
const mk = (key: string) =>
  createClient(URL!, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: keyFetch(key) } });

describe.skipIf(!run)("server-side access control (live)", () => {
  const admin = run ? mk(SERVICE!) : (null as unknown as SupabaseClient);
  const tag = Date.now();
  const pw = "Test-" + crypto.randomUUID();
  type Name = "admin" | "inst" | "learnA" | "learnB" | "obs" | "pend";
  const ids = {} as Record<Name, string>;
  const clients = {} as Record<Name, SupabaseClient>;

  async function makeUser(name: Name, status: "active" | "pending" | "suspended", roles: Array<{ role: string; faculty_id?: string; course_id?: string }>) {
    const email = `test-${name}-${tag}@test.invalid`;
    const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
    if (error) throw error;
    const id = data.user.id;
    ids[name] = id;
    await admin.from("profiles").update({ status, is_demo: true }).eq("id", id);
    await admin.from("user_roles").delete().eq("user_id", id); // drop bootstrap admin if any
    if (roles.length) await admin.from("user_roles").insert(roles.map((r) => ({ user_id: id, ...r }) as any));
    const c = mk(ANON!);
    const { error: se } = await c.auth.signInWithPassword({ email, password: pw });
    if (se) throw se;
    clients[name] = c;
  }

  beforeAll(async () => {
    await makeUser("admin", "active", [{ role: "admin" }]);
    await makeUser("inst", "active", [{ role: "instructor", course_id: ENG101 }]);
    await makeUser("learnA", "active", [{ role: "learner", course_id: ENG101 }]);
    await makeUser("learnB", "active", [{ role: "learner", course_id: BUS101 }]);
    await makeUser("obs", "active", [{ role: "observer", faculty_id: ENG }]);
    await makeUser("pend", "pending", [{ role: "learner", course_id: ENG101 }]);
  }, 60_000);

  afterAll(async () => {
    await admin.from("lessons").delete().like("title_th", `%TEST-${tag}%`);
    for (const id of Object.values(ids)) {
      await admin.from("submissions").delete().eq("user_id", id);
      await admin.auth.admin.deleteUser(id);
    }
  }, 60_000);

  // ---- cross-faculty learner ----
  it("cross-faculty learner cannot read another faculty's course", async () => {
    const { data } = await clients.learnB.from("courses").select("id").eq("id", ENG101);
    expect(data).toEqual([]);
  });
  it("cross-faculty learner cannot submit to another faculty's course", async () => {
    const { error } = await clients.learnB.from("submissions").insert({ course_id: ENG101, user_id: ids.learnB, content: "x" });
    expect(error).not.toBeNull();
  });

  // ---- enrolled learner happy path + invalid input ----
  it("learner can read enrolled course but not other courses in same faculty", async () => {
    const a = await clients.learnA.from("courses").select("id").eq("id", ENG101);
    const b = await clients.learnA.from("courses").select("id").eq("id", ENG202);
    expect(a.data?.length).toBe(1);
    expect(b.data).toEqual([]);
  });
  it("learner submits work to enrolled course (happy path)", async () => {
    const { error } = await clients.learnA.from("submissions").insert({ course_id: ENG101, user_id: ids.learnA, content: "งาน TEST" });
    expect(error).toBeNull();
  });
  it("empty submission is rejected (invalid input)", async () => {
    const { error } = await clients.learnA.from("submissions").insert({ course_id: ENG101, user_id: ids.learnA, content: "" });
    expect(error).not.toBeNull();
  });
  it("learner cannot submit as another user", async () => {
    const { error } = await clients.learnA.from("submissions").insert({ course_id: ENG101, user_id: ids.learnB, content: "spoof" });
    expect(error).not.toBeNull();
  });
  it("learner cannot change own account status", async () => {
    const { error } = await clients.learnA.from("profiles").update({ status: "active" } as any).eq("id", ids.learnA);
    expect(error).not.toBeNull();
  });
  it("learner can edit own name (happy path)", async () => {
    const { error } = await clients.learnA.from("profiles").update({ full_name: "ผู้เรียน TEST" }).eq("id", ids.learnA);
    expect(error).toBeNull();
  });
  it("pending user cannot self-approve", async () => {
    const { error } = await clients.pend.from("profiles").update({ status: "active" } as any).eq("id", ids.pend);
    expect(error).not.toBeNull();
  });
  it("users cannot forge audit log entries", async () => {
    const { error } = await clients.obs.from("audit_logs").insert({ action: "FAKE", table_name: "x" } as any);
    expect(error).not.toBeNull();
  });
  it("learner cannot grant self admin", async () => {
    const { error } = await clients.learnA.from("user_roles").insert({ user_id: ids.learnA, role: "admin" });
    expect(error).not.toBeNull();
  });
  it("learner cannot read audit log", async () => {
    const { data } = await clients.learnA.from("audit_logs").select("id").limit(1);
    expect(data).toEqual([]);
  });
  it("learner cannot call admin account-status function", async () => {
    const { error } = await clients.learnA.rpc("admin_set_account_status", { _target: ids.learnB, _status: "suspended", _reason: "พยายามระงับ" });
    expect(error).not.toBeNull();
  });

  // ---- instructor cross-course ----
  it("instructor can add a lesson to own course (happy path)", async () => {
    const { error } = await clients.inst.from("lessons").insert({ course_id: ENG101, title_th: `บท TEST-${tag}` });
    expect(error).toBeNull();
  });
  it("instructor cannot add a lesson to another course in the same faculty", async () => {
    const { error } = await clients.inst.from("lessons").insert({ course_id: ENG202, title_th: `ข้าม TEST-${tag}` });
    expect(error).not.toBeNull();
  });
  it("instructor update on another faculty's lessons changes nothing", async () => {
    const { data } = await clients.inst.from("lessons").update({ title_th: "hacked" }).eq("course_id", BUS101).select("id");
    expect(data ?? []).toEqual([]);
  });

  // ---- observer calling write APIs directly ----
  it("faculty observer can read lessons of courses in that faculty", async () => {
    const { data } = await clients.obs.from("lessons").select("id").eq("course_id", ENG202);
    expect((data ?? []).length).toBeGreaterThan(0);
  });
  it("faculty observer cannot read another faculty", async () => {
    const { data } = await clients.obs.from("courses").select("id").eq("id", BUS101);
    expect(data).toEqual([]);
  });
  it("observer direct INSERT lesson is rejected", async () => {
    const { error } = await clients.obs.from("lessons").insert({ course_id: ENG101, title_th: `obs TEST-${tag}` });
    expect(error).not.toBeNull();
  });
  it("observer direct UPDATE/DELETE lesson changes nothing", async () => {
    const u = await clients.obs.from("lessons").update({ title_th: "obs" }).eq("course_id", ENG101).select("id");
    const d = await clients.obs.from("lessons").delete().eq("course_id", ENG101).select("id");
    expect(u.data ?? []).toEqual([]);
    expect(d.data ?? []).toEqual([]);
  });
  it("observer direct submission (assignment/exam) is rejected", async () => {
    const { error } = await clients.obs.from("submissions").insert({ course_id: ENG101, user_id: ids.obs, content: "obs" });
    expect(error).not.toBeNull();
  });
  it("observer cannot change settings", async () => {
    const { data } = await clients.obs.from("app_settings").update({ value: { mode: "auto" } }).eq("key", "signup_approval").select("key");
    expect(data ?? []).toEqual([]);
  });

  // ---- account status ----
  it("pending account sees no courses", async () => {
    const { data } = await clients.pend.from("courses").select("id");
    expect(data).toEqual([]);
  });

  // ---- admin happy path + audit ----
  it("admin suspend without reason is rejected (invalid input)", async () => {
    const { error } = await clients.admin.rpc("admin_set_account_status", { _target: ids.learnB, _status: "suspended", _reason: "" });
    expect(error).not.toBeNull();
  });
  it("admin suspends with reason, it is audited, and the account loses access", async () => {
    const { error } = await clients.admin.rpc("admin_set_account_status", { _target: ids.learnB, _status: "suspended", _reason: "ทดสอบการระงับ TEST" });
    expect(error).toBeNull();
    const { data: log } = await clients.admin.from("audit_logs").select("reason, actor_id").eq("record_id", ids.learnB).eq("table_name", "profiles").order("id", { ascending: false }).limit(1);
    expect(log?.[0]?.reason).toBe("ทดสอบการระงับ TEST");
    expect(log?.[0]?.actor_id).toBe(ids.admin);
    const { data } = await clients.learnB.from("courses").select("id");
    expect(data).toEqual([]);
  });
  it("admin restores with reason", async () => {
    const { error } = await clients.admin.rpc("admin_set_account_status", { _target: ids.learnB, _status: "active", _reason: "คืนสถานะ TEST" });
    expect(error).toBeNull();
    const { data } = await clients.learnB.from("courses").select("id").eq("id", BUS101);
    expect(data?.length).toBe(1);
  });
  it("admin cannot change own status", async () => {
    const { error } = await clients.admin.rpc("admin_set_account_status", { _target: ids.admin, _status: "suspended", _reason: "ระงับตัวเอง" });
    expect(error).not.toBeNull();
  });

  // ---- guest tables are server-only ----
  it("signed-in users cannot read guest sessions directly", async () => {
    const { data, error } = await clients.learnA.from("guest_sessions").select("id").limit(1);
    expect(error !== null || (data ?? []).length === 0).toBe(true);
  });
});

// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL = process.env["SUPABASE_URL"], ANON = process.env["SUPABASE_PUBLISHABLE_KEY"], SERVICE = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const run = !!(URL && ANON && SERVICE);
const keyFetch = (key: string): typeof fetch => (input, init) => {
  const h = new Headers(init?.headers);
  if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
  h.set("apikey", key);
  return fetch(input, { ...init, headers: h });
};
const mk = (key: string) => createClient(URL!, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: keyFetch(key) } });

describe.skipIf(!run)("help center, training register, TOR matrix (live)", () => {
  const admin = run ? mk(SERVICE!) : (null as unknown as SupabaseClient);
  const tag = String(Date.now()).slice(-7);
  const pw = "Test-" + crypto.randomUUID();
  const made: string[] = []; const sessions: string[] = [];
  let adm: SupabaseClient, learner: SupabaseClient, learnerId = "";
  let torBefore: any;
  async function user(name: string, roles: Record<string, string>[]) {
    const email = `test-help-${name}-${tag}@test.invalid`;
    const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
    if (error) throw error;
    made.push(data.user.id);
    await admin.from("profiles").update({ status: "active", is_demo: true }).eq("id", data.user.id);
    await admin.from("user_roles").delete().eq("user_id", data.user.id);
    if (roles.length) await admin.from("user_roles").insert(roles.map((r) => ({ user_id: data.user.id, ...r }) as any));
    const c = mk(ANON!); await c.auth.signInWithPassword({ email, password: pw });
    return { c, id: data.user.id };
  }
  beforeAll(async () => {
    adm = (await user("adm", [{ role: "admin" }])).c;
    const l = await user("l", []); learner = l.c; learnerId = l.id;
    torBefore = (await admin.from("tor_items").select("*").eq("code", "5.29").single()).data;
  }, 60_000);
  afterAll(async () => {
    const { code, sort_order, section, updated_at, verified_by, verified_at, ...rest } = torBefore;
    await admin.from("tor_items").update(rest).eq("code", "5.29");
    for (const s of sessions) await admin.from("training_sessions").delete().eq("id", s);
    for (const id of made) { await admin.from("helpdesk_tickets").delete().eq("user_id", id); await admin.auth.admin.deleteUser(id); }
  }, 60_000);

  it("TOR: Verified is refused without test result and evidence; accepted with both", async () => {
    expect((await adm.from("tor_items").update({ status: "verified", requirement: "x" }).eq("code", "5.29")).error?.message).toContain("TOR_VERIFY_NEEDS_EVIDENCE");
    expect((await adm.from("tor_items").update({ status: "blocked" }).eq("code", "5.29")).error?.message).toContain("TOR_BLOCKED_NEEDS_REASON");
    const ok = await adm.from("tor_items").update({ status: "verified", requirement: "x", test_ref: "t", evidence: "e" }).eq("code", "5.29").select("verified_by").single();
    expect(ok.error).toBeNull();
    expect(ok.data!.verified_by).toBeTruthy();
  });
  it("TOR: learners cannot read or change the matrix", async () => {
    expect((await learner.from("tor_items").select("code")).data).toEqual([]);
    await learner.from("tor_items").update({ status: "verified" }).eq("code", "4");
    expect((await admin.from("tor_items").select("status").eq("code", "4").single()).data!.status).not.toBe("verified");
  });
  it("training: no attendance or 'held' for a session that has not happened", async () => {
    const s = await adm.from("training_sessions").insert({ audience: "admin", title: `T${tag} future`, mode: "online", meeting_url: "https://meet.example/x", trainer: "วิทยากร", starts_at: new Date(Date.now() + 86400e3).toISOString(), ends_at: new Date(Date.now() + 90000e3).toISOString() }).select("id").single();
    expect(s.error).toBeNull(); sessions.push(s.data!.id);
    expect((await adm.from("training_attendees").insert({ session_id: s.data!.id, full_name: "ก", attended: true })).error?.message).toContain("TRAINING_NOT_STARTED");
    expect((await adm.from("training_sessions").update({ status: "held" }).eq("id", s.data!.id)).error?.message).toContain("TRAINING_NOT_FINISHED");
    expect((await adm.from("training_sessions").insert({ audience: "instructor", title: `T${tag} bad`, mode: "onsite", trainer: "x", starts_at: new Date().toISOString(), ends_at: new Date(Date.now() + 1e6).toISOString() })).error).not.toBeNull(); // onsite needs a location
    expect((await learner.from("training_sessions").insert({ audience: "admin", title: `T${tag} hack`, mode: "online", meeting_url: "https://x", trainer: "x", starts_at: new Date().toISOString(), ends_at: new Date(Date.now() + 1e6).toISOString() })).error).not.toBeNull();
  });
  it("training: videos longer than 5 minutes are rejected", async () => {
    expect((await adm.from("training_videos").insert({ audience: "learner", topic: "t", title: "t", url: "https://v.example/1", duration_seconds: 301 })).error).not.toBeNull();
  });
  it("helpdesk: users see only their own tickets and cannot answer them", async () => {
    const t = await learner.from("helpdesk_tickets").insert({ user_id: learnerId, subject: "เข้าเรียนไม่ได้", body: "กดเข้าเรียนแล้วขึ้นข้อผิดพลาด" }).select("id").single();
    expect(t.error).toBeNull();
    expect((await learner.from("helpdesk_tickets").insert({ user_id: learnerId, subject: "x", body: "short" })).error).not.toBeNull();
    await learner.from("helpdesk_tickets").update({ staff_reply: "ตอบเอง", status: "answered" }).eq("id", t.data!.id);
    expect((await admin.from("helpdesk_tickets").select("status").eq("id", t.data!.id).single()).data!.status).toBe("open");
    expect((await adm.from("helpdesk_tickets").update({ staff_reply: "แก้ไขแล้ว", status: "answered" }).eq("id", t.data!.id)).error).toBeNull();
  });
});

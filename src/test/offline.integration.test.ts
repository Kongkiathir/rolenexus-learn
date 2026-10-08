// @vitest-environment node
/** Live tests for module 13: offline packages and idempotent replay of queued progress. Throw-away users removed afterwards. */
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
type U = { id: string; c: SupabaseClient };

describe.skipIf(!run)("offline lessons & replay (live)", () => {
  const admin = run ? mk(SERVICE!) : (null as unknown as SupabaseClient);
  const tag = String(Date.now()).slice(-7);
  const pw = "Test-" + crypto.randomUUID();
  const made: string[] = [];
  let fad: U, a: U, out: U;
  let course = "", runId = "", text = "", video = "";

  async function makeUser(name: string, roles: Array<Record<string, string>>): Promise<U> {
    const email = `test-of-${name}-${tag}@test.invalid`;
    const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
    if (error) throw error;
    made.push(data.user.id);
    await admin.from("profiles").update({ status: "active", is_demo: true, full_name: name }).eq("id", data.user.id);
    await admin.from("user_roles").delete().eq("user_id", data.user.id);
    if (roles.length) await admin.from("user_roles").insert(roles.map((r) => ({ user_id: data.user.id, ...r }) as any));
    const cl = mk(ANON!);
    const { error: se } = await cl.auth.signInWithPassword({ email, password: pw });
    if (se) throw se;
    return { id: data.user.id, c: cl };
  }

  beforeAll(async () => {
    fad = await makeUser("fad", [{ role: "faculty_admin", faculty_id: ENG }]);
    a = await makeUser("a", []); out = await makeUser("out", []);
    const cr = await fad.c.from("courses").insert({ faculty_id: ENG, code: `T${tag}OF`, title_th: "ทดสอบออฟไลน์", title_en: "Offline" }).select("id").single();
    if (cr.error) throw cr.error;
    course = cr.data.id;
    const r = await fad.c.from("course_runs").insert({ course_id: course, term: "1/2705", starts_on: "2026-01-01", ends_on: "2027-09-30", status: "open", access: "free", price: 0 } as any).select("id").single();
    if (r.error) throw r.error;
    runId = r.data.id;
    const e = await a.c.rpc("enroll_in_run", { _run: runId }); if (e.error) throw e.error;
    const l1 = await admin.from("lessons").insert({ course_id: course, title_th: "อ่าน", kind: "text", status: "published", body: "เนื้อหา", position: 1 } as any).select("id").single();
    const l2 = await admin.from("lessons").insert({ course_id: course, title_th: "วิดีโอ", kind: "video", status: "published", video_url: "https://example.org/v.mp4", position: 2, allow_offline: true } as any).select("id").single();
    text = l1.data!.id; video = l2.data!.id;
  }, 180_000);

  afterAll(async () => {
    await admin.from("lessons").delete().eq("course_id", course);
    await admin.from("run_enrollments").delete().eq("run_id", runId);
    await admin.from("course_runs").delete().eq("id", runId);
    await admin.from("courses").delete().eq("id", course);
    for (const id of made) await admin.auth.admin.deleteUser(id);
  }, 120_000);

  it("only teacher-allowed lessons can be packaged, only for users who can open them", async () => {
    expect((await a.c.rpc("offline_lesson_package", { _lesson: text })).error?.message).toContain("offline_not_allowed");
    await a.c.from("lessons").update({ allow_offline: true }).eq("id", text);
    expect((await admin.from("lessons").select("allow_offline").eq("id", text).single()).data!.allow_offline).toBe(false);
    expect((await fad.c.from("lessons").update({ allow_offline: true }).eq("id", text)).error).toBeNull();
    const p = await a.c.rpc("offline_lesson_package", { _lesson: text });
    expect(p.error).toBeNull();
    const until = Date.parse((p.data as any).offline_until);
    expect(until - Date.now()).toBeLessThanOrEqual(7 * 86400_000 + 5000);
    expect((await out.c.rpc("offline_lesson_package", { _lesson: text })).error?.message).toContain("not_authorized");
    expect((await a.c.rpc("offline_lesson_package", { _lesson: video })).error?.message).toContain("offline_media_unavailable");
    const list = (await a.c.rpc("offline_lessons", { _course: course })).data as Array<{ lesson_id: string }>;
    expect(list.map((x) => x.lesson_id)).toContain(text);
    expect(((await out.c.rpc("offline_lessons", { _course: course })).data as unknown[]).length).toBe(0);
  });

  it("replaying the same offline batch after reconnects counts it once", async () => {
    const t = new Date(Date.now() - 2 * 86400_000).toISOString(); // studied offline two days ago
    const batch = [
      { event_id: crypto.randomUUID(), lesson_id: text, event_type: "lesson_open", client_time: t, detail: { offline: true } },
      { event_id: crypto.randomUUID(), lesson_id: text, event_type: "lesson_complete", client_time: t, detail: { offline: true } },
    ];
    const fr = await a.c.rpc("record_learning_events", { _events: batch });
    expect(fr.error?.message ?? null).toBeNull();
    const first = fr.data as any;
    expect([first.accepted, first.duplicates]).toEqual([2, 0]);
    for (let i = 0; i < 3; i++) {
      const again = (await a.c.rpc("record_learning_events", { _events: batch })).data as any;
      expect([again.accepted, again.duplicates]).toEqual([0, 2]);
    }
    expect((await admin.from("learning_events").select("event_id").eq("user_id", a.id).in("event_id", batch.map((b) => b.event_id))).data).toHaveLength(2);
    expect((await admin.from("lesson_completions").select("lesson_id").eq("user_id", a.id).eq("lesson_id", text)).data).toHaveLength(1);
  });

  it("events older than 7 days are rejected with a reason", async () => {
    const old = { event_id: crypto.randomUUID(), lesson_id: text, event_type: "lesson_open", client_time: new Date(Date.now() - 8 * 86400_000).toISOString(), detail: {} };
    const r = (await a.c.rpc("record_learning_events", { _events: [old] })).data as any;
    expect(r.accepted).toBe(0);
    expect(r.rejected[0].code).toBe("invalid_time");
  });

  it("another user's queued events cannot be posted for a lesson they cannot open", async () => {
    const e = { event_id: crypto.randomUUID(), lesson_id: text, event_type: "lesson_open", client_time: new Date().toISOString(), detail: {} };
    const r = (await out.c.rpc("record_learning_events", { _events: [e] })).data as any;
    expect(r.accepted).toBe(0);
    expect(r.rejected).toHaveLength(1);
  });
});

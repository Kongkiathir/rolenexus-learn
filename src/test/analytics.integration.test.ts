// @vitest-environment node
/**
 * Live tests for module 10 (learning events, active time, analytics, announcements, forum, chat,
 * notification preferences, reports). Throw-away users (test-an-*@test.invalid) + TEST course removed afterwards.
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
type U = { id: string; c: SupabaseClient };
const ev = (lesson: string, type: string, detail: Record<string, unknown> = {}, id = crypto.randomUUID(), t = new Date().toISOString()) =>
  ({ event_id: id, lesson_id: lesson, event_type: type, client_time: t, detail });

describe.skipIf(!run)("analytics & communication (live)", () => {
  const admin = run ? mk(SERVICE!) : (null as unknown as SupabaseClient);
  const tag = String(Date.now()).slice(-7);
  const pw = "Test-" + crypto.randomUUID();
  const made: string[] = [];
  let fad: U, bus: U, inst: U, a: U, b: U, obs: U, out: U;
  let course = "", runId = "", video = "", text = "", other = "";

  async function makeUser(name: string, roles: Array<Record<string, string>>): Promise<U> {
    const email = `test-an-${name}-${tag}@test.invalid`;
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
    bus = await makeUser("bus", [{ role: "faculty_admin", faculty_id: BUS }]);
    a = await makeUser("a", []); b = await makeUser("b", []); out = await makeUser("out", []);
    const cr = await fad.c.from("courses").insert({ faculty_id: ENG, code: `T${tag}A`, title_th: "ทดสอบวิเคราะห์", title_en: "Analytics" }).select("id").single();
    if (cr.error) throw cr.error;
    course = cr.data.id;
    inst = await makeUser("inst", [{ role: "instructor", course_id: course }]);
    obs = await makeUser("obs", [{ role: "observer", course_id: course }]);
    const r = await fad.c.from("course_runs").insert({ course_id: course, term: "1/2702", starts_on: "2026-01-01", ends_on: "2027-09-30", status: "open", access: "free", price: 0 } as any).select("id").single();
    if (r.error) throw r.error;
    runId = r.data.id;
    for (const u of [a, b]) { const e = await u.c.rpc("enroll_in_run", { _run: runId }); if (e.error) throw e.error; }
    const l1 = await admin.from("lessons").insert({ course_id: course, title_th: "วิดีโอ", kind: "video", status: "published", video_url: "https://example.org/v.mp4", position: 1 } as any).select("id").single();
    const l2 = await admin.from("lessons").insert({ course_id: course, title_th: "อ่าน", kind: "text", status: "published", position: 2 } as any).select("id").single();
    if (l1.error || l2.error) throw l1.error ?? l2.error;
    video = l1.data.id; text = l2.data.id;
    const oc = await bus.c.from("courses").insert({ faculty_id: BUS, code: `T${tag}B`, title_th: "อื่น", title_en: "Other" }).select("id").single();
    const ol = await admin.from("lessons").insert({ course_id: oc.data!.id, title_th: "x", kind: "text", status: "published", position: 1 } as any).select("id").single();
    other = ol.data!.id;
  }, 180_000);

  afterAll(async () => {
    for (const cid of [course, (await admin.from("lessons").select("course_id").eq("id", other).maybeSingle()).data?.course_id].filter(Boolean) as string[]) {
      await admin.from("announcements").delete().eq("course_id", cid);
      await admin.from("chat_rooms").delete().eq("course_id", cid);
      await admin.from("forum_threads").delete().eq("course_id", cid);
      await admin.from("lessons").delete().eq("course_id", cid);
      const runs = (await admin.from("course_runs").select("id").eq("course_id", cid)).data ?? [];
      for (const r of runs) { await admin.from("run_enrollments").delete().eq("run_id", r.id); await admin.from("course_runs").delete().eq("id", r.id); }
      await admin.from("user_roles").delete().eq("course_id", cid);
      await admin.from("courses").delete().eq("id", cid);
    }
    for (const id of made) {
      await admin.from("report_runs").delete().eq("owner_id", id);
      await admin.from("report_schedules").delete().eq("owner_id", id);
      await admin.from("notifications").delete().eq("user_id", id);
      await admin.from("notification_jobs").delete().eq("user_id", id);
      await admin.auth.admin.deleteUser(id);
    }
  }, 180_000);

  it("events are idempotent, validated and scoped", async () => {
    const id = crypto.randomUUID();
    const r1 = (await a.c.rpc("record_learning_events", { _events: [ev(video, "lesson_open", {}, id), ev(video, "lesson_open", {}, id)] })).data as any;
    expect([r1.accepted, r1.duplicates]).toEqual([1, 1]);
    const r2 = (await a.c.rpc("record_learning_events", { _events: [ev(video, "lesson_open", {}, id)] })).data as any;
    expect([r2.accepted, r2.duplicates]).toEqual([0, 1]);
    const r3 = (await a.c.rpc("record_learning_events", { _events: [
      ev(video, "lesson_open", {}, undefined, new Date(Date.now() + 3600_000).toISOString()),
      ev(video, "hack"), ev(other, "lesson_open"),
    ] })).data as any;
    expect(r3.rejected.map((x: any) => x.code)).toEqual(["invalid_time", "invalid_type", "forbidden"]);
    const r4 = (await obs.c.rpc("record_learning_events", { _events: [ev(video, "lesson_open")] })).data as any;
    expect(r4.accepted).toBe(0);
    expect((await a.c.from("learning_events").insert({ user_id: a.id, event_id: crypto.randomUUID(), course_id: course, event_type: "lesson_open", client_time: new Date().toISOString() } as any)).error).not.toBeNull();
    expect((await b.c.from("learning_events").select("*").eq("user_id", a.id)).data).toHaveLength(0);
  });

  it("completion follows the rule: video ≥ 90 %, text needs explicit completion", async () => {
    await a.c.rpc("record_learning_events", { _events: [ev(video, "video_progress", { pct: 50 })] });
    expect((await admin.from("lesson_completions").select("*").eq("user_id", a.id).eq("lesson_id", video)).data).toHaveLength(0);
    await a.c.rpc("record_learning_events", { _events: [ev(video, "video_progress", { pct: 92 }), ev(text, "lesson_open")] });
    expect((await admin.from("lesson_completions").select("source").eq("user_id", a.id).eq("lesson_id", video)).data).toEqual([{ source: "video" }]);
    expect((await admin.from("lesson_completions").select("*").eq("user_id", a.id).eq("lesson_id", text)).data).toHaveLength(0);
    await a.c.rpc("record_learning_events", { _events: [ev(text, "lesson_complete")] });
    expect((await a.c.rpc("course_progress_pct", { _uid: a.id, _course: course })).data).toBe(100);
  });

  it("active time counts only visible + active heartbeats within 90 s", async () => {
    const s = crypto.randomUUID();
    expect(((await a.c.rpc("learning_heartbeat", { _session: s, _lesson: video, _visible: true, _active: true })).data as any).reason).toBe("started");
    expect(((await a.c.rpc("learning_heartbeat", { _session: s, _lesson: video, _visible: true, _active: true })).data as any).reason).toBe("too_soon");
    const back = (sec: number) => admin.from("learning_sessions").update({ last_beat_at: new Date(Date.now() - sec * 1000).toISOString() }).eq("id", s);
    await back(30);
    const ok = (await a.c.rpc("learning_heartbeat", { _session: s, _lesson: video, _visible: true, _active: true })).data as any;
    expect(ok.counted).toBeGreaterThanOrEqual(29); expect(ok.counted).toBeLessThanOrEqual(32);
    await back(30);
    expect(((await a.c.rpc("learning_heartbeat", { _session: s, _lesson: video, _visible: false, _active: true })).data as any)).toMatchObject({ counted: 0, reason: "hidden" });
    await back(30);
    expect(((await a.c.rpc("learning_heartbeat", { _session: s, _lesson: video, _visible: true, _active: false })).data as any)).toMatchObject({ counted: 0, reason: "idle" });
    await back(600);
    expect(((await a.c.rpc("learning_heartbeat", { _session: s, _lesson: video, _visible: true, _active: true })).data as any)).toMatchObject({ counted: 0, reason: "gap_too_long" });
    expect((await b.c.rpc("learning_heartbeat", { _session: s, _lesson: video, _visible: true, _active: true })).error?.message).toContain("forbidden");
  });

  it("inactive > 7 days list and teacher KPIs with formula/denominator", async () => {
    await admin.from("run_enrollments").update({ created_at: new Date(Date.now() - 10 * 86400_000).toISOString() } as any).eq("run_id", runId).eq("user_id", b.id);
    const list = (await inst.c.rpc("inactive_learners", { _run: runId, _days: 7 })).data as any[];
    expect(list.map((x) => x.user_id)).toEqual([b.id]);
    expect(list[0].never_active).toBe(true);
    expect((await a.c.rpc("inactive_learners", { _run: runId, _days: 7 })).error?.message).toContain("not_authorized");
    expect((await bus.c.rpc("teacher_dashboard", { _run: runId })).error?.message).toContain("not_authorized");
    const d = (await inst.c.rpc("teacher_dashboard", { _run: runId })).data as any;
    expect(d.completion_rate).toMatchObject({ value: 50, numerator: 1, denominator: 2 });
    expect(d.completion_rate.formula).toContain("÷");
    expect(d.inactive_7d.value).toBe(1);
    expect(d.computed_at).toBeTruthy();
  });

  it("executive dashboard is scoped to admin / faculty admin; small regions suppressed", async () => {
    await admin.from("profiles").update({ province: "เชียงใหม่" }).eq("id", a.id);
    const today = new Date().toISOString().slice(0, 10);
    const from = new Date(Date.now() - 365 * 86400_000).toISOString().slice(0, 10);
    const dr = await fad.c.rpc("exec_dashboard", { _faculty: ENG, _from: from, _to: today });
    expect(dr.error).toBeNull();
    const d = dr.data as any;
    expect(d.enrollments.formula).toBeTruthy();
    const north = d.regions.find((r: any) => r.region === "north");
    if (north) expect(north.learners === null || north.learners >= 5).toBe(true);
    expect((await fad.c.rpc("exec_dashboard", { _faculty: BUS, _from: from, _to: today })).error?.message).toContain("not_authorized");
    expect((await fad.c.rpc("exec_dashboard", { _faculty: null as any, _from: from, _to: today })).error?.message).toContain("not_authorized");
    expect((await inst.c.rpc("cohort_analysis", { _faculty: ENG, _from: from, _to: today })).error?.message).toContain("not_authorized");
    expect((await fad.c.rpc("cohort_analysis", { _faculty: ENG, _from: from, _to: today })).error).toBeNull();
    expect((await a.c.from("profiles").update({ province: "ไม่มีจังหวัดนี้" }).eq("id", a.id)).error).not.toBeNull();
  });

  it("announcements reach the target group and respect quiet hours on email", async () => {
    const now = new Date(Date.now() + 7 * 3600_000); // Bangkok clock
    const hh = now.getUTCHours();
    const pad = (h: number) => String((h + 24) % 24).padStart(2, "0") + ":00";
    expect((await a.c.from("notification_preferences").insert({ user_id: a.id, channels: { bogus: { email: true } } } as any)).error?.message).toContain("invalid_preferences");
    expect((await a.c.from("notification_preferences").insert({ user_id: a.id, quiet_start: pad(hh - 1), quiet_end: pad(hh + 2) } as any)).error).toBeNull();
    expect((await a.c.rpc("post_announcement", { _audience: "course", _course: course, _run: null as any, _faculty: null as any, _role: "all", _title: "แจ้ง", _body: "x", _publish_at: null as any })).error?.message).toContain("not_authorized");
    const ann = await inst.c.rpc("post_announcement", { _audience: "course", _course: course, _run: null as any, _faculty: null as any, _role: "learner", _title: "เลื่อนสอบ", _body: "สอบกลางภาคเลื่อน", _publish_at: null as any });
    expect(ann.error).toBeNull();
    expect((await a.c.from("announcements").select("id").eq("id", ann.data as string)).data).toHaveLength(1);
    expect((await out.c.from("announcements").select("id").eq("id", ann.data as string)).data).toHaveLength(0);
    expect((await a.c.from("notifications").select("message_th").eq("user_id", a.id).like("message_th", "%เลื่อนสอบ%")).data).toHaveLength(1);
    const email = (await admin.from("notification_jobs").select("status, due_at, last_error").eq("user_id", a.id).eq("ref_id", ann.data as string).eq("channel", "email").single()).data!;
    expect(email.status).toBe("skipped");
    expect(email.last_error).toBe("channel_not_connected");
    expect(new Date(email.due_at).getTime()).toBeGreaterThan(Date.now() + 30 * 60_000);
  });

  it("forum: members post, outsiders/observers cannot; accept, lock and reply notifications", async () => {
    const t = await a.c.from("forum_threads").insert({ course_id: course, title: "ถามเรื่องการบ้าน", body: "ข้อ 3 ทำอย่างไร" }).select("id").single();
    expect(t.error).toBeNull();
    expect((await out.c.from("forum_threads").select("id").eq("id", t.data!.id)).data).toHaveLength(0);
    expect((await out.c.from("forum_posts").insert({ thread_id: t.data!.id, body: "spam" })).error).not.toBeNull();
    expect((await obs.c.from("forum_threads").select("id").eq("id", t.data!.id)).data).toHaveLength(1);
    expect((await obs.c.from("forum_posts").insert({ thread_id: t.data!.id, body: "obs" })).error).not.toBeNull();
    const p = await inst.c.from("forum_posts").insert({ thread_id: t.data!.id, body: "ใช้สูตร x" }).select("id").single();
    expect(p.error).toBeNull();
    expect((await a.c.from("notifications").select("id").eq("user_id", a.id).like("message_th", "%ถามเรื่องการบ้าน%")).data).toHaveLength(1);
    expect((await b.c.rpc("forum_moderate", { _thread: t.data!.id, _post: p.data!.id, _action: "accept" })).error?.message).toContain("not_authorized");
    expect((await a.c.rpc("forum_moderate", { _thread: t.data!.id, _post: p.data!.id, _action: "accept" })).error).toBeNull();
    expect((await a.c.rpc("forum_moderate", { _thread: t.data!.id, _post: null as any, _action: "lock" })).error?.message).toContain("not_authorized");
    expect((await a.c.from("forum_threads").update({ is_locked: false, accepted_post_id: null } as any).eq("id", t.data!.id)).error?.message).toContain("protected_field");
    expect((await a.c.from("forum_threads").update({ title: "ถามเรื่องการบ้าน (แก้)" }).eq("id", t.data!.id)).error).toBeNull();
    await inst.c.rpc("forum_moderate", { _thread: t.data!.id, _post: null as any, _action: "lock" });
    expect((await b.c.from("forum_posts").insert({ thread_id: t.data!.id, body: "late" })).error).not.toBeNull();
    expect((await admin.from("forum_threads").select("accepted_post_id, is_locked").eq("id", t.data!.id).single()).data).toEqual({ accepted_post_id: p.data!.id, is_locked: true });
  });

  it("chat: membership is checked on every read and write", async () => {
    const room = await inst.c.rpc("chat_create_room", { _course: course, _name: "กลุ่ม 1", _members: [a.id, obs.id] });
    expect(room.error).toBeNull();
    const rid = room.data as string;
    expect((await inst.c.rpc("chat_create_room", { _course: course, _name: "x", _members: [out.id] })).error?.message).toContain("member_no_access");
    expect((await a.c.from("chat_messages").insert({ room_id: rid, body: "สวัสดี" })).error).toBeNull();
    expect((await b.c.from("chat_messages").insert({ room_id: rid, body: "แอบ" })).error).not.toBeNull();
    expect((await b.c.from("chat_messages").select("id").eq("room_id", rid)).data).toHaveLength(0);
    expect((await obs.c.from("chat_messages").select("id").eq("room_id", rid)).data).toHaveLength(1);
    expect((await obs.c.from("chat_messages").insert({ room_id: rid, body: "obs" })).error).not.toBeNull();
    expect((await a.c.rpc("chat_set_member", { _room: rid, _user: b.id, _add: true })).error?.message).toContain("not_authorized");
    await inst.c.rpc("chat_set_member", { _room: rid, _user: a.id, _add: false });
    expect((await a.c.from("chat_messages").select("id").eq("room_id", rid)).data).toHaveLength(0);
    expect((await a.c.from("chat_messages").insert({ room_id: rid, body: "ยังอยู่ไหม" })).error).not.toBeNull();
    expect((await b.c.rpc("chat_open_direct", { _course: course, _other: a.id })).error?.message).toContain("not_authorized");
    expect((await b.c.rpc("chat_open_direct", { _course: course, _other: inst.id })).error).toBeNull();
  });

  it("reports run under the owner's permissions and record real status", async () => {
    const ok = await inst.c.rpc("run_report_now", { _type: "teacher_run", _params: { run_id: runId }, _formats: ["csv", "pdf"] });
    const r = (await inst.c.from("report_runs").select("status, row_count, data").eq("id", ok.data as string).single()).data!;
    expect(r.status).toBe("succeeded");
    expect(r.row_count).toBe(2);
    const bad = await a.c.rpc("run_report_now", { _type: "teacher_run", _params: { run_id: runId }, _formats: ["csv"] });
    const br = (await a.c.from("report_runs").select("status, error").eq("id", bad.data as string).single()).data!;
    expect(br.status).toBe("failed");
    expect(br.error).toContain("not_authorized");
    expect((await a.c.rpc("save_report_schedule", { _name: "x", _type: "teacher_run", _params: { run_id: runId }, _cadence: "daily", _hour: 7, _formats: ["csv"] })).error?.message).toContain("not_authorized");
    expect((await inst.c.rpc("save_report_schedule", { _name: "รายสัปดาห์", _type: "inactive", _params: { run_id: runId, days: 7 }, _cadence: "weekly", _hour: 8, _formats: ["xlsx"] })).error).toBeNull();
    expect((await inst.c.rpc("run_due_reports" as any)).error).not.toBeNull();
  });
});

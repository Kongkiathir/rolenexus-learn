// @vitest-environment node
import { createClient } from "@supabase/supabase-js";
import { beforeAll, afterAll, it, expect, describe } from "vitest";
const url = process.env["SUPABASE_URL"] ?? "";
const key = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? "";
const service = process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";
const mk = (k: string) => createClient(url, k, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => {
  const headers = new Headers(init?.headers); headers.set("apikey", k);
  if (k.startsWith("sb_") && headers.get("Authorization") === `Bearer ${k}`) headers.delete("Authorization");
  return fetch(input, { ...init, headers });
} } });
describe.skipIf(!url || !key || !service)("video progress authorization (live)", () => {
  const admin = url ? mk(service) : null;
  const a = url ? mk(key) : null; const b = url ? mk(key) : null; const obs = url ? mk(key) : null;
  const users: string[] = []; let course = ""; let lesson = ""; let run = ""; let faculty = "";
  const tag = crypto.randomUUID().slice(0, 8);
  beforeAll(async () => {
    if (!admin || !a || !b || !obs) return;
    const f = await admin.from("faculties").insert({ code: `VP-${tag}`, name_th: "ทดสอบวิดีโอ", name_en: "Video test", is_demo: true }).select("id").single();
    if (f.error) throw f.error; faculty = f.data.id;
    const c = await admin.from("courses").insert({ faculty_id: faculty, code: `VP-${tag}`, title_th: "ทดสอบการเล่นต่อ", title_en: "Resume test", is_demo: true }).select("id").single();
    if (c.error) throw c.error; course = c.data.id;
    const l = await admin.from("lessons").insert({ course_id: course, title_th: "วิดีโอทดสอบ", title_en: "Video test", kind: "video", status: "published", is_demo: true }).select("id").single();
    if (l.error) throw l.error; lesson = l.data.id;
    const r = await admin.from("course_runs").insert({ course_id: course, term: "1/2569", starts_on: "2026-10-29", ends_on: "2027-10-29", status: "open", access: "free", is_demo: true }).select("id").single();
    if (r.error) throw r.error; run = r.data.id;
    for (const [i, client] of [a, b, obs].entries()) {
      const email = `test-vp-${tag}-${i}@test.invalid`; const password = crypto.randomUUID();
      const u = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (u.error) throw u.error; users.push(u.data.user.id);
      await admin.from("profiles").update({ status: "active", is_demo: true }).eq("id", u.data.user.id);
      await admin.from("user_roles").delete().eq("user_id", u.data.user.id);
      await admin.from("user_roles").insert({ user_id: u.data.user.id, role: i === 2 ? "observer" : "learner", course_id: course });
      const login = await client.auth.signInWithPassword({ email, password }); if (login.error) throw login.error;
      if (i < 2) { const e = await client.rpc("enroll_in_run", { _run: run }); if (e.error) throw e.error; }
    }
  }, 180000);
  afterAll(async () => {
    if (!admin) return;
    if (course) {
      await admin.from("video_lesson_progress").delete().eq("lesson_id", lesson);
      await admin.from("run_enrollments").delete().eq("run_id", run);
      await admin.from("user_roles").delete().eq("course_id", course);
      await admin.from("course_runs").delete().eq("id", run);
      await admin.from("courses").delete().eq("id", course);
    }
    for (const id of users) { await admin.from("notifications").delete().eq("user_id", id); await admin.from("notification_jobs").delete().eq("user_id", id); await admin.auth.admin.deleteUser(id); }
    if (faculty) await admin.from("faculties").delete().eq("id", faculty);
  }, 180000);
  it("persists position and unions watched ranges across sessions", async () => {
    const first = await a?.rpc("save_video_progress", { _lesson: lesson, _position: 40, _duration: 100, _ranges: [[0, 20]] });
    expect(first?.error).toBeNull();
    const next = await a?.rpc("save_video_progress", { _lesson: lesson, _position: 80, _duration: 100, _ranges: [[10, 30]] });
    expect(next?.data).toMatchObject({ position: 80, percent: 30, ranges: [[0, 30]] });
    const back = await a?.rpc("video_progress_state", { _lesson: lesson });
    expect(back?.data).toMatchObject({ position: 80, percent: 30 });
  });
  it("never exposes another learner's saved position", async () => {
    expect((await b?.rpc("video_progress_state", { _lesson: lesson }))?.data).toMatchObject({ position: 0, percent: 0 });
    expect((await b?.from("video_lesson_progress").select("*").eq("lesson_id", lesson))?.data).toEqual([]);
  });
  it("rejects observer writes", async () => {
    expect((await obs?.rpc("save_video_progress", { _lesson: lesson, _position: 5, _duration: 100, _ranges: [] }))?.error?.code).toBe("42501");
  });
  it("rejects invalid times and ranges", async () => {
    for (const values of [{ _position: -1, _ranges: [] }, { _position: 101, _ranges: [] }, { _position: 10, _ranges: [[0, 101]] }]) {
      expect((await a?.rpc("save_video_progress", { _lesson: lesson, _duration: 100, ...values }))?.error?.code).toBe("22023");
    }
  });
  it("rejects direct writes bypassing the save authority", async () => {
    await a?.from("video_lesson_progress").update({ position_seconds: 99 }).eq("lesson_id", lesson);
    expect((await a?.rpc("video_progress_state", { _lesson: lesson }))?.data).toMatchObject({ position: 80 });
    expect((await a?.from("video_lesson_progress").insert({ user_id: users[0], lesson_id: lesson, position_seconds: 99 }))?.error).toBeTruthy();
  });
  it("rejects anonymous access", async () => {
    expect((await mk(key).rpc("video_progress_state", { _lesson: lesson })).error?.code).toBe("42501");
  });
});
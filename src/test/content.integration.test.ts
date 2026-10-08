// @vitest-environment node
/**
 * Live tests for module 7 (course workspace, lesson gating, personal notes, SCORM attempts, xAPI, transcode jobs).
 * Throw-away users (test-ct-*@test.invalid) and a TEST course are removed afterwards.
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

describe.skipIf(!run)("course content (live)", () => {
  const admin = run ? mk(SERVICE!) : (null as unknown as SupabaseClient);
  const tag = String(Date.now()).slice(-7);
  const pw = "Test-" + crypto.randomUUID();
  const made: string[] = [];
  let teacher: { id: string; c: SupabaseClient }, busTeacher: { id: string; c: SupabaseClient };
  let a: { id: string; c: SupabaseClient }, b: { id: string; c: SupabaseClient }, obs: { id: string; c: SupabaseClient };
  let course = "", runId = "", chapter = "", l1 = "", l2 = "", lFuture = "", lDraft = "", lScorm = "";

  async function makeUser(name: string, roles: Array<Record<string, string>>) {
    const email = `test-ct-${name}-${tag}@test.invalid`;
    const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
    if (error) throw error;
    made.push(data.user.id);
    await admin.from("profiles").update({ status: "active", is_demo: true }).eq("id", data.user.id);
    await admin.from("user_roles").delete().eq("user_id", data.user.id);
    if (roles.length) await admin.from("user_roles").insert(roles.map((r) => ({ user_id: data.user.id, ...r }) as any));
    const c = mk(ANON!);
    const { error: se } = await c.auth.signInWithPassword({ email, password: pw });
    if (se) throw se;
    return { id: data.user.id, c };
  }
  const outline = async (c: SupabaseClient) => {
    const { data, error } = await c.rpc("course_outline", { _course: course });
    if (error) throw error;
    return new Map((data as any[]).map((r) => [r.lesson_id, r.lock_reason]));
  };

  beforeAll(async () => {
    teacher = await makeUser("teacher", [{ role: "faculty_admin", faculty_id: ENG }]);
    busTeacher = await makeUser("bus", [{ role: "faculty_admin", faculty_id: BUS }]);
    a = await makeUser("a", []);
    b = await makeUser("b", []);
    const c = await teacher.c.from("courses").insert({ faculty_id: ENG, code: `T${tag}C`, title_th: "ทดสอบเนื้อหา", title_en: "Content" }).select("id").single();
    if (c.error) throw c.error;
    course = c.data.id;
    obs = await makeUser("obs", [{ role: "observer", course_id: course }]);
    const r = await teacher.c.from("course_runs").insert({ course_id: course, term: "1/2701", starts_on: "2027-06-01", ends_on: "2027-09-30", status: "open", access: "free", price: 0, access_days: 180 } as any).select("id").single();
    if (r.error) throw r.error;
    runId = r.data.id;
    const ch = await teacher.c.from("course_chapters").insert({ course_id: course, title_th: "บทที่ 1", position: 1, status: "published" }).select("id").single();
    if (ch.error) throw ch.error;
    chapter = ch.data.id;
    const ins = async (v: Record<string, unknown>) => { const { data, error } = await teacher.c.from("lessons").insert({ course_id: course, chapter_id: chapter, body: "x", ...v } as any).select("id").single(); if (error) throw error; return data.id as string; };
    l1 = await ins({ title_th: "บท 1", position: 1, status: "published" });
    l2 = await ins({ title_th: "บท 2", position: 2, status: "published", prerequisite_lesson_id: l1 });
    lFuture = await ins({ title_th: "อนาคต", position: 3, status: "published", release_at: "2030-01-01T00:00:00Z" });
    lDraft = await ins({ title_th: "ร่าง", position: 4, status: "draft" });
    for (const u of [a, b]) { const e = await u.c.rpc("enroll_in_run", { _run: runId }); if (e.error) throw e.error; }
  }, 180_000);

  afterAll(async () => {
    if (course) {
      const { data: ls } = await admin.from("lessons").select("id").eq("course_id", course);
      const ids = (ls ?? []).map((x) => x.id);
      if (ids.length) { await admin.from("xapi_statements").delete().in("lesson_id", ids); await admin.from("lesson_completions").delete().in("lesson_id", ids); }
      await admin.from("run_enrollments").delete().eq("run_id", runId);
      await admin.from("user_roles").delete().eq("course_id", course);
      await admin.from("course_runs").delete().eq("course_id", course);
      await admin.from("courses").delete().eq("id", course);
    }
    for (const id of made) { await admin.from("notifications").delete().eq("user_id", id); await admin.from("notification_jobs").delete().eq("user_id", id); await admin.auth.admin.deleteUser(id); }
  }, 180_000);

  it("assigns block ids and enrollment expiry (180 days)", async () => {
    const { data } = await admin.from("lessons").select("block_id").eq("id", l1).single();
    expect(data!.block_id).toBe(`portal:${l1}`);
    const { data: e } = await admin.from("run_enrollments").select("access_expires_at").eq("run_id", runId).eq("user_id", a.id).single();
    const days = (new Date(e!.access_expires_at!).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(179.9);
    expect(days).toBeLessThan(180.1);
  });

  it("gates lessons: draft hidden, release date, prerequisite", async () => {
    const o = await outline(a.c);
    expect(o.has(lDraft)).toBe(false);
    expect(o.get(l1)).toBeNull();
    expect(o.get(l2)).toBe("prerequisite");
    expect(o.get(lFuture)).toBe("not_released");
    expect((await a.c.from("lessons").select("id").eq("id", l2)).data).toHaveLength(0);
    expect((await a.c.from("lessons").select("id").eq("id", lDraft)).data).toHaveLength(0);
    expect((await a.c.rpc("complete_lesson", { _lesson: l2, _source: "manual" })).error?.message).toContain("forbidden");
    expect((await a.c.rpc("complete_lesson", { _lesson: l1, _source: "manual" })).error).toBeNull();
    expect((await outline(a.c)).get(l2)).toBeNull();
    expect((await outline(b.c)).get(l2)).toBe("prerequisite"); // other learner unaffected
  });

  it("expired access locks lessons", async () => {
    await admin.from("run_enrollments").update({ access_expires_at: "2020-01-01T00:00:00Z" }).eq("run_id", runId).eq("user_id", b.id);
    expect((await outline(b.c)).get(l1)).toBe("access_expired");
    expect((await b.c.from("lessons").select("id").eq("id", l1)).data).toHaveLength(0);
    await admin.from("run_enrollments").update({ access_expires_at: new Date(Date.now() + 86_400_000).toISOString() }).eq("run_id", runId).eq("user_id", b.id);
  });

  it("rejects invalid structure and cross-faculty edits", async () => {
    expect((await teacher.c.from("lessons").update({ prerequisite_lesson_id: l2 }).eq("id", l1)).error?.message).toContain("prerequisite_cycle");
    expect((await busTeacher.c.from("course_chapters").insert({ course_id: course, title_th: "แอบเพิ่ม" }).select()).error).not.toBeNull();
    expect((await busTeacher.c.from("lessons").update({ status: "draft" }).eq("id", l1).select()).data ?? []).toHaveLength(0);
    expect((await teacher.c.from("courses").update({ external_course_key: "bad key" }).eq("id", course)).error).not.toBeNull();
  });

  it("notes/bookmarks/annotations are private and observer is read-only", async () => {
    expect((await a.c.from("lesson_notes").insert({ lesson_id: l1, t_seconds: 12.5, body: "โน้ต A" })).error).toBeNull();
    expect((await a.c.from("video_bookmarks").insert({ lesson_id: l1, t_seconds: 30, label: "จุดสำคัญ" })).error).toBeNull();
    expect((await a.c.from("pdf_annotations").insert({ lesson_id: l1, page: 2, x: 0.5, y: 0.25, body: "highlight" })).error).toBeNull();
    expect((await b.c.from("lesson_notes").select("id").eq("lesson_id", l1)).data).toHaveLength(0);
    expect((await b.c.from("lesson_notes").insert({ lesson_id: l1, user_id: a.id, body: "ปลอม" } as any)).error).not.toBeNull();
    expect((await a.c.from("pdf_annotations").insert({ lesson_id: l1, page: 1, x: 2, y: 0, body: "x" })).error).not.toBeNull();
    expect((await obs.c.from("lesson_notes").insert({ lesson_id: l1, body: "obs" })).error).not.toBeNull();
    expect((await obs.c.from("lessons").select("id").eq("id", l2)).data).toHaveLength(1); // observers read published content
  });

  it("SCORM: resume, score, completion and isolation between users", async () => {
    const asset = await teacher.c.from("media_assets").insert({ course_id: course, kind: "scorm", storage_path: `${course}/${tag}.zip`, original_name: "pkg.zip", mime: "application/zip", size_bytes: 10, uploaded_by: teacher.id, status: "ready" }).select("id").single();
    expect(asset.error).toBeNull();
    await admin.from("scorm_packages").insert({ asset_id: asset.data!.id, course_id: course, version: "1.2", title: "Pkg", launch_path: "index.html", file_count: 1 });
    lScorm = (await teacher.c.from("lessons").insert({ course_id: course, title_th: "SCORM", kind: "scorm", asset_id: asset.data!.id, status: "published", position: 5 } as any).select("id").single()).data!.id;
    const first = await a.c.rpc("scorm_get_attempt", { _lesson: lScorm });
    expect((first.data as any).resumed).toBe(false);
    expect((await a.c.rpc("scorm_commit", { _lesson: lScorm, _cmi: { "cmi.core.lesson_location": "p3", "cmi.suspend_data": "s=1", "cmi.core.lesson_status": "incomplete" } })).error).toBeNull();
    const resumed = await a.c.rpc("scorm_get_attempt", { _lesson: lScorm });
    expect((resumed.data as any).resumed).toBe(true);
    expect((resumed.data as any).cmi["cmi.core.lesson_location"]).toBe("p3");
    expect((resumed.data as any).cmi["cmi.suspend_data"]).toBe("s=1");
    const done = await a.c.rpc("scorm_commit", { _lesson: lScorm, _cmi: { "cmi.core.lesson_status": "passed", "cmi.core.score.raw": "88" } });
    expect((done.data as any).completed).toBe(true);
    const { data: att } = await admin.from("scorm_attempts").select("score_raw, lesson_status, location, commits").eq("user_id", a.id).single();
    expect(Number(att!.score_raw)).toBe(88);
    expect(att!.lesson_status).toBe("passed");
    expect(att!.location).toBe("p3");
    expect((await admin.from("lesson_completions").select("source").eq("user_id", a.id).eq("lesson_id", lScorm).single()).data!.source).toBe("scorm");
    // isolation
    expect(((await b.c.rpc("scorm_get_attempt", { _lesson: lScorm })).data as any).resumed).toBe(false);
    expect((await b.c.from("scorm_attempts").select("id").eq("user_id", a.id)).data).toHaveLength(0);
    // invalid & unauthorized
    expect((await a.c.rpc("scorm_commit", { _lesson: lScorm, _cmi: { "evil": "x" } })).error?.message).toContain("invalid_cmi");
    expect((await obs.c.rpc("scorm_commit", { _lesson: lScorm, _cmi: { "cmi.core.lesson_status": "passed" } })).error?.message).toContain("observer_read_only");
    expect((await busTeacher.c.rpc("scorm_get_attempt", { _lesson: lScorm })).error?.message).toContain("forbidden");
  }, 30_000);

  it("xAPI statement uses an account actor (no email) and stays pending until an LRS accepts it", async () => {
    const { data: id, error } = await a.c.rpc("xapi_record", { _lesson: l1, _verb: "completed", _result: { completion: true } });
    expect(error).toBeNull();
    const { data: s } = await admin.from("xapi_statements").select("status, statement").eq("id", id as unknown as string).single();
    expect(s!.status).toBe("pending");
    expect((s!.statement as any).actor.account.name).toBe(a.id);
    expect(JSON.stringify(s!.statement)).not.toContain("@test.invalid");
    expect((await a.c.rpc("xapi_record", { _lesson: l1, _verb: "hacked", _result: null as any })).error?.message).toContain("invalid_verb");
  });

  it("video upload queues a transcode job that only the service can complete", async () => {
    const v = await teacher.c.from("media_assets").insert({ course_id: course, kind: "video", storage_path: `${course}/${tag}.mp4`, original_name: "v.mp4", mime: "video/mp4", size_bytes: 10, uploaded_by: teacher.id }).select("id").single();
    expect(v.error).toBeNull();
    const { data: job } = await admin.from("transcode_jobs").select("id, status").eq("asset_id", v.data!.id).single();
    expect(job!.status).toBe("queued");
    expect((await admin.from("media_assets").select("status").eq("id", v.data!.id).single()).data!.status).toBe("queued");
    expect((await teacher.c.rpc("transcode_record", { _job: job!.id, _status: "ready", _provider: "x", _external: "", _stream: "https://x/y.m3u8", _error: "", _actor: teacher.id } as any)).error).not.toBeNull();
    expect((await admin.rpc("transcode_record", { _job: job!.id, _status: "ready", _provider: "x", _external: "", _stream: "", _error: "", _actor: teacher.id })).error?.message).toContain("stream_required");
    expect((await a.c.from("media_assets").select("id").eq("id", v.data!.id)).data).toHaveLength(0); // learners cannot see unattached originals
  });

  it("Studio-owned courses block portal edits (one-way sync)", async () => {
    await admin.from("courses").update({ content_source: "openedx" }).eq("id", course);
    expect((await teacher.c.from("course_chapters").insert({ course_id: course, title_th: "x" })).error?.message).toContain("owned_by_studio");
    expect((await teacher.c.from("lessons").update({ title_th: "แก้" }).eq("id", l1)).error?.message).toContain("owned_by_studio");
    await admin.from("courses").update({ content_source: "demo" }).eq("id", course);
  });
});

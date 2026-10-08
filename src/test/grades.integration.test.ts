// @vitest-environment node
/**
 * Live tests for module 9 (gradebook, certification, official grades, changes, appeals, export jobs).
 * Throw-away users (test-gb-*@test.invalid) and a TEST course are removed afterwards.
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
type U = { id: string; email: string; c: SupabaseClient };

describe.skipIf(!run)("gradebook (live)", () => {
  const admin = run ? mk(SERVICE!) : (null as unknown as SupabaseClient);
  const tag = String(Date.now()).slice(-7);
  const pw = "Test-" + crypto.randomUUID();
  const made: string[] = [];
  let inst: U, fad: U, bus: U, a: U, b: U, c: U, obs: U, outsider: U;
  let course = "", runId = "", mid = "", fin = "";

  async function makeUser(name: string, roles: Array<Record<string, string>>): Promise<U> {
    const email = `test-gb-${name}-${tag}@test.invalid`;
    const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
    if (error) throw error;
    made.push(data.user.id);
    await admin.from("profiles").update({ status: "active", is_demo: true, full_name: name }).eq("id", data.user.id);
    await admin.from("user_roles").delete().eq("user_id", data.user.id);
    if (roles.length) await admin.from("user_roles").insert(roles.map((r) => ({ user_id: data.user.id, ...r }) as any));
    const cl = mk(ANON!);
    const { error: se } = await cl.auth.signInWithPassword({ email, password: pw });
    if (se) throw se;
    return { id: data.user.id, email, c: cl };
  }
  const rows = (comp: string, list: Array<[U, number]>) => list.map(([u, s]) => ({ user_id: u.id, component_id: comp, score: s }));

  beforeAll(async () => {
    fad = await makeUser("fad", [{ role: "faculty_admin", faculty_id: ENG }]);
    bus = await makeUser("bus", [{ role: "faculty_admin", faculty_id: BUS }]);
    a = await makeUser("a", []); b = await makeUser("b", []); c = await makeUser("c", []); outsider = await makeUser("out", []);
    const cr = await fad.c.from("courses").insert({ faculty_id: ENG, code: `T${tag}G`, title_th: "ทดสอบเกรด", title_en: "Grades" }).select("id").single();
    if (cr.error) throw cr.error;
    course = cr.data.id;
    inst = await makeUser("inst", [{ role: "instructor", course_id: course }]);
    obs = await makeUser("obs", [{ role: "observer", course_id: course }]);
    const r = await fad.c.from("course_runs").insert({ course_id: course, term: "1/2702", starts_on: "2027-06-01", ends_on: "2027-09-30", status: "open", access: "free", price: 0 } as any).select("id").single();
    if (r.error) throw r.error;
    runId = r.data.id;
    await admin.from("course_runs").update({ is_demo: true }).eq("id", runId);
    for (const u of [a, b, c]) { const e = await u.c.rpc("enroll_in_run", { _run: runId }); if (e.error) throw e.error; }
  }, 180_000);

  afterAll(async () => {
    if (runId) {
      for (const t of ["grade_change_requests", "grade_appeals", "grade_jobs", "grade_results", "grade_components", "gradebooks", "run_enrollments"]) await admin.from(t as any).delete().eq("run_id", runId);
      await admin.from("official_grades").delete().eq("run_id", runId); // allowed only because the test run is DEMO
      await admin.from("course_runs").delete().eq("id", runId);
    }
    if (course) { await admin.from("user_roles").delete().eq("course_id", course); await admin.from("courses").delete().eq("id", course); }
    for (const id of made) { await admin.from("notifications").delete().eq("user_id", id); await admin.from("notification_jobs").delete().eq("user_id", id); await admin.auth.admin.deleteUser(id); }
  }, 180_000);

  it("only course staff can configure components; weights cannot exceed 100", async () => {
    const save = (u: U, name: string, w: number) => u.c.rpc("gb_save_component", { _run: runId, _id: null as any, _name: name, _weight: w, _max: 100, _source: "manual", _source_id: null as any, _sort: 0 });
    for (const u of [a, obs, bus, outsider]) expect((await save(u, "x", 10)).error?.message).toContain("not_authorized");
    expect((await a.c.from("grade_components").insert({ run_id: runId, name: "x", weight: 10 } as any)).error).not.toBeNull();
    const m = await save(inst, "กลางภาค", 40); expect(m.error).toBeNull(); mid = m.data as string;
    expect((await save(inst, "เกิน", 70)).error?.message).toContain("weights_exceed_100");
    const f = await save(inst, "ปลายภาค", 50); fin = f.data as string;
    expect((await inst.c.rpc("gb_transition", { _run: runId, _action: "submit", _reason: "" })).error?.message).toContain("weights_not_100");
    await inst.c.rpc("gb_save_component", { _run: runId, _id: fin, _name: "ปลายภาค", _weight: 60, _max: 100, _source: "manual", _source_id: null as any, _sort: 1 });
  });

  it("import validates rows and records the real job outcome", async () => {
    const res = await inst.c.rpc("gb_import_scores", { _run: runId, _file: "scores.xlsx", _rows: [
      { email: a.email, component_id: mid, score: "90" },
      { email: "nobody@test.invalid", component_id: mid, score: "50" },
      { email: outsider.email, component_id: mid, score: "50" },
      { email: b.email, component_id: mid, score: "abc" },
      { email: b.email, component_id: mid, score: "150" },
      { email: a.email, component_id: mid, score: "80" },
    ] as any });
    expect(res.error).toBeNull();
    const d = res.data as any;
    expect(d.ok).toBe(1);
    expect(d.errors.map((e: any) => e.code)).toEqual(["unknown_user", "not_enrolled", "invalid_number", "out_of_range", "duplicate"]);
    const job = (await inst.c.from("grade_jobs").select("*").eq("id", d.job_id).single()).data!;
    expect([job.status, job.total_rows, job.ok_rows, job.error_rows]).toEqual(["partial", 6, 1, 5]);
  });

  it("blocks submission while any enrollment is missing a score", async () => {
    await inst.c.rpc("gb_set_scores", { _run: runId, _rows: rows(mid, [[b, 70], [c, 30]]) as any });
    await inst.c.rpc("gb_set_scores", { _run: runId, _rows: rows(fin, [[a, 80], [b, 73.333]]) as any });
    const e = await inst.c.rpc("gb_transition", { _run: runId, _action: "submit", _reason: "" });
    expect(e.error?.message).toContain("missing_scores");
    await inst.c.rpc("gb_set_scores", { _run: runId, _rows: rows(fin, [[c, 45]]) as any });
  });

  it("absolute preview: total = Σ score/max × weight, A≥80 B+≥75 B≥70 … F<50", async () => {
    const p = (await inst.c.rpc("gb_preview", { _run: runId })).data as any;
    const by = Object.fromEntries(p.rows.map((r: any) => [r.user_id, r]));
    expect(by[a.id].total).toBe(84); expect(by[a.id].letter).toBe("A");
    expect(by[b.id].total).toBe(72); expect(by[b.id].letter).toBe("B");
    expect(by[c.id].total).toBe(39); expect(by[c.id].letter).toBe("F");
    expect(p.errors).toEqual([]);
  });

  it("curve: z=(total−mean)/sd; refuses below minimum sample", async () => {
    const save = (min: number) => inst.c.rpc("gb_save_settings", { _run: runId, _mode: "curve", _scale: "letter",
      _cutoffs: { A: 80, "B+": 75, B: 70, "C+": 65, C: 60, "D+": 55, D: 50 }, _curve: { A: 1, "B+": 0.5, B: 0, "C+": -0.5, C: -1, "D+": -1.5, D: -2 },
      _su_pass: 50, _curve_min_n: min, _appeal_days: 14 });
    const s10 = await save(10); if (s10.error) console.log("SAVE", s10.error);
    const pv = await inst.c.rpc("gb_preview", { _run: runId }); if (pv.error) console.log("PV", pv.error);
    expect((pv.data as any).errors).toContain("curve_insufficient");
    await save(3);
    const p = (await inst.c.rpc("gb_preview", { _run: runId })).data as any;
    const by = Object.fromEntries(p.rows.map((r: any) => [r.user_id, r.letter]));
    // totals 84/72/39 → mean 65, sd = √362 ≈ 19.03 → z: a 0.998 (B+, < 1), b 0.368 (B), c −1.366 (D+)
    expect([by[a.id], by[b.id], by[c.id]]).toEqual(["B+", "B", "D+"]);
    expect((await inst.c.rpc("gb_save_settings", { _run: runId, _mode: "absolute", _scale: "letter", _cutoffs: { A: 50, "B+": 75, B: 70, "C+": 65, C: 60, "D+": 55, D: 50 }, _curve: { A: 1, "B+": 0.5, B: 0, "C+": -0.5, C: -1, "D+": -1.5, D: -2 }, _su_pass: 50, _curve_min_n: 10, _appeal_days: 14 })).error?.message).toContain("invalid_cutoffs");
    await save(10);
    await inst.c.rpc("gb_save_settings", { _run: runId, _mode: "absolute", _scale: "letter", _cutoffs: { A: 80, "B+": 75, B: 70, "C+": 65, C: 60, "D+": 55, D: 50 }, _curve: { A: 1.5, "B+": 1, B: 0.5, "C+": 0, C: -0.5, "D+": -1, D: -1.5 }, _su_pass: 50, _curve_min_n: 10, _appeal_days: 14 });
  });

  it("certification workflow with separation of duties; learners see nothing until published", async () => {
    expect((await inst.c.rpc("gb_transition", { _run: runId, _action: "submit", _reason: "" })).data).toBe("submitted");
    expect((await inst.c.rpc("gb_set_scores", { _run: runId, _rows: rows(mid, [[a, 1]]) as any })).error?.message).toContain("gradebook_locked");
    expect((await inst.c.rpc("gb_transition", { _run: runId, _action: "certify", _reason: "" })).error?.message).toContain("not_authorized");
    expect((await bus.c.rpc("gb_transition", { _run: runId, _action: "certify", _reason: "" })).error?.message).toContain("not_authorized");
    expect((await fad.c.rpc("gb_transition", { _run: runId, _action: "return", _reason: "" })).error?.message).toContain("reason_required");
    expect((await fad.c.rpc("gb_transition", { _run: runId, _action: "return", _reason: "ตรวจคะแนนปลายภาคอีกครั้ง" })).data).toBe("returned");
    expect((await inst.c.rpc("gb_transition", { _run: runId, _action: "submit", _reason: "" })).data).toBe("submitted");
    expect((await fad.c.rpc("gb_transition", { _run: runId, _action: "publish", _reason: "" })).error?.message).toContain("invalid_transition");
    expect((await fad.c.rpc("gb_transition", { _run: runId, _action: "certify", _reason: "" })).data).toBe("certified");
    expect((await a.c.from("official_grades").select("*").eq("run_id", runId)).data).toHaveLength(0);
    expect((await a.c.from("grade_results").select("*").eq("run_id", runId)).data).toHaveLength(0);
    expect((await fad.c.rpc("gb_transition", { _run: runId, _action: "publish", _reason: "" })).data).toBe("published");
    const mine = (await a.c.from("official_grades").select("user_id, letter, version").eq("run_id", runId)).data!;
    expect(mine).toEqual([{ user_id: a.id, letter: "A", version: 1 }]);
    expect((await obs.c.rpc("gb_transition", { _run: runId, _action: "return", _reason: "xxxxxx" })).error).not.toBeNull();
  });

  it("post-publication change needs reason, a different approver, and creates a new version", async () => {
    expect((await inst.c.from("official_grades").update({ letter: "A" }).eq("user_id", c.id)).data).toBeNull();
    expect((await admin.from("official_grades").update({ letter: "A" }).eq("run_id", runId).eq("user_id", c.id)).error?.message).toContain("official_grades_immutable");
    expect((await inst.c.rpc("gb_request_change", { _run: runId, _user: c.id, _total: 52, _letter: "D", _reason: "", _appeal: null as any })).error?.message).toContain("reason_required");
    expect((await inst.c.rpc("gb_request_change", { _run: runId, _user: c.id, _total: 52, _letter: "Z", _reason: "บันทึกคะแนนผิด", _appeal: null as any })).error?.message).toContain("invalid_letter");
    const req = await fad.c.rpc("gb_request_change", { _run: runId, _user: c.id, _total: 52, _letter: "D", _reason: "บันทึกคะแนนผิด", _appeal: null as any });
    expect(req.error).toBeNull();
    expect((await fad.c.rpc("gb_decide_change", { _id: req.data as string, _approve: true, _note: "" })).error?.message).toContain("self_approval");
    await admin.from("grade_change_requests").update({ requested_by: inst.id }).eq("id", req.data as string);
    expect((await inst.c.rpc("gb_decide_change", { _id: req.data as string, _approve: true, _note: "" })).error?.message).toContain("not_authorized");
    expect((await fad.c.rpc("gb_decide_change", { _id: req.data as string, _approve: true, _note: "ok" })).error).toBeNull();
    const hist = (await c.c.from("official_grades").select("version, letter, is_current, reason, approved_by, actor_id").eq("run_id", runId).order("version")).data!;
    expect(hist.map((h) => [h.version, h.letter, h.is_current])).toEqual([[1, "F", false], [2, "D", true]]);
    expect(hist[1]).toMatchObject({ reason: "บันทึกคะแนนผิด", approved_by: fad.id, actor_id: inst.id });
  });

  it("appeals: learner submits, others cannot see, staff decides with a timeline", async () => {
    expect((await obs.c.rpc("gb_submit_appeal", { _run: runId, _reason: "ขอทบทวนคะแนนปลายภาค", _evidence: [] as any })).error).not.toBeNull();
    expect((await b.c.rpc("gb_submit_appeal", { _run: runId, _reason: "สั้น", _evidence: [] as any })).error?.message).toContain("reason_required");
    expect((await b.c.rpc("gb_submit_appeal", { _run: runId, _reason: "ขอทบทวนคะแนนปลายภาค", _evidence: [{ path: `${runId}/${a.id}/x.pdf` }] as any })).error?.message).toContain("invalid_file");
    const ap = await b.c.rpc("gb_submit_appeal", { _run: runId, _reason: "ขอทบทวนคะแนนปลายภาค", _evidence: [] as any });
    expect(ap.error).toBeNull();
    expect((await b.c.rpc("gb_submit_appeal", { _run: runId, _reason: "ขอทบทวนคะแนนปลายภาคอีก", _evidence: [] as any })).error?.message).toContain("appeal_open");
    expect((await a.c.from("grade_appeals").select("id").eq("id", ap.data as string)).data).toHaveLength(0);
    expect((await b.c.rpc("gb_review_appeal", { _id: ap.data as string, _action: "uphold", _note: "ให้ผ่าน" })).error?.message).toContain("not_authorized");
    await inst.c.rpc("gb_review_appeal", { _id: ap.data as string, _action: "start_review", _note: "" });
    expect((await inst.c.rpc("gb_review_appeal", { _id: ap.data as string, _action: "uphold", _note: "" })).error?.message).toContain("reason_required");
    expect((await inst.c.rpc("gb_review_appeal", { _id: ap.data as string, _action: "uphold", _note: "พบข้อ 5 ตรวจผิด" })).data).toBe("upheld");
    const ev = (await b.c.from("grade_appeal_events").select("kind").eq("appeal_id", ap.data as string).order("created_at")).data!;
    expect(ev.map((e) => e.kind)).toEqual(["submitted", "under_review", "upheld"]);
    expect((await inst.c.rpc("gb_request_change", { _run: runId, _user: b.id, _total: 76, _letter: "B+", _reason: "ผลอุทธรณ์", _appeal: ap.data as string })).error).toBeNull();
  });

  it("export records a job; registrar push jobs can only be closed by the server", async () => {
    expect((await a.c.rpc("gb_export", { _run: runId, _kind: "export", _target: "csv" })).error?.message).toContain("not_authorized");
    const ex = (await inst.c.rpc("gb_export", { _run: runId, _kind: "export", _target: "registrar-csv-v0" })).data as any;
    expect(ex.rows).toHaveLength(3);
    expect((await inst.c.from("grade_jobs").select("status, ok_rows").eq("id", ex.job_id).single()).data).toEqual({ status: "succeeded", ok_rows: 3 });
    const push = (await inst.c.rpc("gb_export", { _run: runId, _kind: "registrar_push", _target: "registrar" })).data as any;
    expect((await inst.c.rpc("gb_finish_job" as any, { _job: push.job_id, _status: "succeeded", _ok: 3, _errors: [] })).error).not.toBeNull();
    expect((await admin.rpc("gb_finish_job" as any, { _job: push.job_id, _status: "failed", _ok: 0, _errors: [{ code: "not_connected" }] })).error).toBeNull();
    expect((await inst.c.from("grade_jobs").select("status").eq("id", push.job_id).single()).data!.status).toBe("failed");
  });
});

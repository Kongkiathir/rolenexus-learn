// @vitest-environment node
/**
 * Live tests for module 8 (question bank, versioned quizzes, server-timed attempts, assignments).
 * Throw-away users (test-as-*@test.invalid) and a TEST course are removed afterwards.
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

describe.skipIf(!run)("assessments (live)", () => {
  const admin = run ? mk(SERVICE!) : (null as unknown as SupabaseClient);
  const tag = String(Date.now()).slice(-7);
  const pw = "Test-" + crypto.randomUUID();
  const made: string[] = [];
  let teacher: U, busTeacher: U, a: U, b: U, obs: U;
  let course = "", runId = "", cat = "", quiz = "";
  const qids = {} as Record<"mcq" | "tf" | "short" | "fill" | "match", string>;

  async function makeUser(name: string, roles: Array<Record<string, string>>): Promise<U> {
    const email = `test-as-${name}-${tag}@test.invalid`;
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

  beforeAll(async () => {
    teacher = await makeUser("teacher", [{ role: "faculty_admin", faculty_id: ENG }]);
    busTeacher = await makeUser("bus", [{ role: "faculty_admin", faculty_id: BUS }]);
    a = await makeUser("a", []);
    b = await makeUser("b", []);
    const c = await teacher.c.from("courses").insert({ faculty_id: ENG, code: `T${tag}Q`, title_th: "ทดสอบข้อสอบ", title_en: "Assess" }).select("id").single();
    if (c.error) throw c.error;
    course = c.data.id;
    obs = await makeUser("obs", [{ role: "observer", course_id: course }]);
    const r = await teacher.c.from("course_runs").insert({ course_id: course, term: "1/2702", starts_on: "2027-06-01", ends_on: "2027-09-30", status: "open", access: "free", price: 0 } as any).select("id").single();
    if (r.error) throw r.error;
    runId = r.data.id;
    for (const u of [a, b]) { const e = await u.c.rpc("enroll_in_run", { _run: runId }); if (e.error) throw e.error; }
    const cc = await teacher.c.from("question_categories").insert({ course_id: course, name: "หมวด A" }).select("id").single();
    if (cc.error) throw cc.error;
    cat = cc.data.id;
    const ins = async (k: keyof typeof qids, v: Record<string, unknown>) => {
      const { data, error } = await teacher.c.from("questions").insert({ course_id: course, category_id: cat, ...v } as any).select("id").single();
      if (error) throw error;
      qids[k] = data.id;
    };
    await ins("mcq", { kind: "mcq", difficulty: "easy", prompt: "2+2", content: { choices: [{ id: "a", text: "4" }, { id: "b", text: "5" }, { id: "c", text: "6" }] }, answer_key: { correct: ["a"] }, explanation: "เพราะ 4" });
    await ins("tf", { kind: "tf", difficulty: "easy", prompt: "ฟ้าสีฟ้า", answer_key: { value: true } });
    await ins("short", { kind: "short", difficulty: "hard", prompt: "เมืองหลวงไทย", answer_key: { accepted: ["กรุงเทพ", "Bangkok"] } });
    await ins("fill", { kind: "fill", difficulty: "hard", prompt: "[___] + [___] = 3", answer_key: { blanks: [["1"], ["2"]] }, points: 2 });
    await ins("match", { kind: "matching", difficulty: "hard", prompt: "จับคู่", content: { left: [{ id: "l1", text: "A" }, { id: "l2", text: "B" }], right: [{ id: "r1", text: "1" }, { id: "r2", text: "2" }] }, answer_key: { pairs: { l1: "r1", l2: "r2" } }, points: 2 });
    const qz = await teacher.c.from("quizzes").insert({ course_id: course, title: "Quiz", time_limit_minutes: 10, max_attempts: 2, score_release: "after_submit", key_release: "manual" }).select("id").single();
    if (qz.error) throw qz.error;
    quiz = qz.data.id;
  }, 180_000);

  afterAll(async () => {
    if (course) {
      await admin.from("quizzes").delete().eq("course_id", course);
      await admin.from("assignments").delete().eq("course_id", course);
      await admin.from("run_enrollments").delete().eq("run_id", runId);
      await admin.from("user_roles").delete().eq("course_id", course);
      await admin.from("course_runs").delete().eq("course_id", course);
      await admin.from("courses").delete().eq("id", course);
    }
    const { data: objs } = await admin.storage.from("assignment-files").list();
    void objs;
    for (const id of made) { await admin.from("notifications").delete().eq("user_id", id); await admin.from("notification_jobs").delete().eq("user_id", id); await admin.auth.admin.deleteUser(id); }
  }, 180_000);

  it("validates question structure and bumps revision on edit", async () => {
    const bad = await teacher.c.from("questions").insert({ course_id: course, kind: "mcq", prompt: "x", content: { choices: [{ id: "a", text: "1" }, { id: "b", text: "2" }] }, answer_key: { correct: ["z"] } } as any);
    expect(bad.error?.message).toContain("invalid_answer_key");
    const badFill = await teacher.c.from("questions").insert({ course_id: course, kind: "fill", prompt: "[___] x", answer_key: { blanks: [["1"], ["2"]] } } as any);
    expect(badFill.error?.message).toContain("invalid_blanks");
    await teacher.c.from("questions").update({ explanation: "ใหม่" }).eq("id", qids.tf);
    expect((await admin.from("questions").select("revision").eq("id", qids.tf).single()).data!.revision).toBe(1);
    await teacher.c.from("questions").update({ prompt: "ฟ้าเป็นสีฟ้า" }).eq("id", qids.tf);
    expect((await admin.from("questions").select("revision").eq("id", qids.tf).single()).data!.revision).toBe(2);
  });

  it("learners, observers and other faculties cannot read the bank or answer keys", async () => {
    for (const u of [a, obs, busTeacher]) expect((await u.c.from("questions").select("answer_key").eq("course_id", course)).data).toHaveLength(0);
    expect((await busTeacher.c.from("questions").insert({ course_id: course, kind: "tf", prompt: "x", answer_key: { value: true } } as any)).error).not.toBeNull();
  });

  it("rejects a blueprint the pool cannot satisfy and publishes a valid version", async () => {
    expect((await teacher.c.rpc("publish_quiz_version", { _quiz: quiz, _blueprint: [{ difficulty: "easy", count: 3 }] })).error?.message).toContain("pool_exhausted");
    expect((await a.c.rpc("publish_quiz_version", { _quiz: quiz, _blueprint: [{ difficulty: "easy", count: 1 }] })).error?.message).toContain("forbidden");
    const v = await teacher.c.rpc("publish_quiz_version", { _quiz: quiz, _blueprint: [{ difficulty: "easy", count: 2 }, { difficulty: "hard", count: 3 }] });
    expect(v.error).toBeNull();
    expect(v.data).toBe(1);
    expect((await teacher.c.from("quizzes").update({ status: "published" }).eq("id", quiz)).error).toBeNull();
  });

  let attempt = "";
  it("starts by proportion, stores snapshot/choice order/rule, hides keys, resumes the same attempt", async () => {
    expect((await obs.c.rpc("start_attempt", { _quiz: quiz })).error?.message).toContain("forbidden");
    const s = await a.c.rpc("start_attempt", { _quiz: quiz });
    expect(s.error).toBeNull();
    attempt = s.data as string;
    const { data: row } = await admin.from("quiz_attempts").select("snapshot, deadline_at, started_at, max_score").eq("id", attempt).single();
    const qs = (row!.snapshot as any).questions as any[];
    expect(qs.filter((q) => q.difficulty === "easy")).toHaveLength(2);
    expect(qs.filter((q) => q.difficulty === "hard")).toHaveLength(3);
    expect(qs.find((q) => q.kind === "mcq").choice_order).toHaveLength(3);
    expect(qs.find((q) => q.kind === "fill").rule).toBe("partial_per_part");
    expect(Number(row!.max_score)).toBe(7);
    const mins = (new Date(row!.deadline_at).getTime() - new Date(row!.started_at).getTime()) / 60000;
    expect(Math.round(mins)).toBe(10);
    const st = await a.c.rpc("attempt_state", { _attempt: attempt });
    const text = JSON.stringify(st.data);
    expect(text).not.toContain("answer_key");
    expect(text).not.toContain('"key"');
    expect(text).not.toContain("เพราะ 4");
    expect(text).not.toContain("Bangkok");
    expect((await a.c.rpc("start_attempt", { _quiz: quiz })).data).toBe(attempt);
    expect((await a.c.from("quiz_attempts").select("id").eq("id", attempt)).data).toHaveLength(0);
  });

  it("isolates attempts between users", async () => {
    expect((await b.c.rpc("attempt_state", { _attempt: attempt })).error?.message).toContain("not_found");
    expect((await b.c.rpc("save_answers", { _attempt: attempt, _answers: {} })).error?.message).toContain("not_found");
    expect((await b.c.rpc("log_attempt_event", { _attempt: attempt, _kind: "hidden", _client_at: new Date().toISOString(), _detail: "x" })).error?.message).toContain("not_found");
  });

  it("saves, logs visibility events, scores with partial credit and releases keys only when allowed", async () => {
    expect((await a.c.rpc("save_answers", { _attempt: attempt, _answers: { "00000000-0000-0000-0000-000000000000": {} } })).error?.message).toContain("invalid_answers");
    expect((await a.c.rpc("log_attempt_event", { _attempt: attempt, _kind: "hidden", _client_at: new Date().toISOString(), _detail: "tab" })).error).toBeNull();
    const answers = {
      [qids.mcq]: { choice: ["a"] }, [qids.tf]: { value: true }, [qids.short]: { text: "  bangkok " },
      [qids.fill]: { blanks: ["1", "9"] }, [qids.match]: { pairs: { l1: "r1", l2: "r1" } },
    };
    expect((await a.c.rpc("save_answers", { _attempt: attempt, _answers: answers })).error).toBeNull();
    const sub = await a.c.rpc("save_answers", { _attempt: attempt, _answers: answers, _final: true });
    expect(sub.error).toBeNull();
    const st = (await a.c.rpc("attempt_state", { _attempt: attempt })).data as any;
    expect(st.status).toBe("submitted");
    expect(Number(st.score)).toBe(5); // 1+1+1 + fill 1/2*2 + match 1/2*2
    expect(st.key_released).toBe(false);
    expect(JSON.stringify(st)).not.toContain("เพราะ 4");
    expect((await a.c.rpc("save_answers", { _attempt: attempt, _answers: {} })).error?.message).toContain("attempt_closed");
    await teacher.c.from("quizzes").update({ released_at: new Date(Date.now() - 1000).toISOString() }).eq("id", quiz);
    const st2 = (await a.c.rpc("attempt_state", { _attempt: attempt })).data as any;
    expect(st2.key_released).toBe(true);
    expect(JSON.stringify(st2)).toContain("เพราะ 4");
    const res = (await teacher.c.rpc("quiz_results", { _quiz: quiz })).data as any[];
    expect(res[0].hidden_count).toBe(1);
  });

  it("auto-submits after the server deadline, rejects late answers, enforces attempt limit", async () => {
    const s = await a.c.rpc("start_attempt", { _quiz: quiz });
    expect(s.error).toBeNull();
    const id = s.data as string;
    expect(id).not.toBe(attempt);
    await admin.from("quiz_attempts").update({ deadline_at: new Date(Date.now() - 120_000).toISOString() }).eq("id", id);
    const late = await a.c.rpc("save_answers", { _attempt: id, _answers: { [qids.tf]: { value: true } } });
    expect((late.data as any).status).toBe("auto_submitted");
    const { data: row } = await admin.from("quiz_attempts").select("status, answers, score").eq("id", id).single();
    expect(row!.status).toBe("auto_submitted");
    expect(row!.answers).toEqual({});
    expect(Number(row!.score)).toBe(0);
    expect((await a.c.rpc("start_attempt", { _quiz: quiz })).error?.message).toContain("attempt_limit");
  });

  it("enforces the exam window", async () => {
    await teacher.c.from("quizzes").update({ opens_at: new Date(Date.now() + 86_400_000).toISOString() }).eq("id", quiz);
    expect((await b.c.rpc("start_attempt", { _quiz: quiz })).error?.message).toContain("quiz_not_open");
    await teacher.c.from("quizzes").update({ opens_at: null }).eq("id", quiz);
  });

  it("item analysis reports insufficient data instead of inventing values", async () => {
    const r = (await teacher.c.rpc("item_analysis", { _quiz: quiz })).data as any;
    expect(r.formula.min_n_difficulty).toBe(10);
    expect(r.items.length).toBeGreaterThan(0);
    for (const it of r.items) {
      expect(it.n).toBe(1);
      expect(it.difficulty).toBeNull();
      expect(it.difficulty_status).toBe("insufficient");
      expect(it.discrimination).toBeNull();
    }
    expect((await a.c.rpc("item_analysis", { _quiz: quiz })).error?.message).toContain("forbidden");
  });

  it("assignments: deadline, upload ownership, rubric grading by course staff only", async () => {
    const past = new Date(Date.now() - 3_600_000).toISOString();
    const as1 = await teacher.c.from("assignments").insert({ course_id: course, title: "Late", due_at: past, status: "published", rubric: [{ id: "c1", criterion: "x", max_points: 5 }] } as any).select("id").single();
    expect(as1.error).toBeNull();
    expect((await a.c.rpc("submit_assignment", { _assignment: as1.data!.id, _body: "x", _files: [] })).error?.message).toContain("deadline_passed");
    expect((await teacher.c.from("assignments").insert({ course_id: course, title: "Bad", due_at: past, rubric: [{ id: "c1", criterion: "", max_points: 5 }] } as any)).error?.message).toContain("invalid_rubric");
    const as2 = await teacher.c.from("assignments").insert({ course_id: course, title: "Lab", due_at: new Date(Date.now() + 86_400_000).toISOString(), status: "published",
      rubric: [{ id: "c1", criterion: "ถูกต้อง", max_points: 6 }, { id: "c2", criterion: "นำเสนอ", max_points: 4 }] } as any).select("id").single();
    const asg = as2.data!.id;
    const own = `${asg}/${a.id}/report.txt`;
    expect((await a.c.storage.from("assignment-files").upload(own, new Blob(["hello"]), { contentType: "text/plain" })).error).toBeNull();
    expect((await b.c.storage.from("assignment-files").upload(`${asg}/${a.id}/evil.txt`, new Blob(["x"]))).error).not.toBeNull();
    expect((await obs.c.storage.from("assignment-files").upload(`${asg}/${obs.id}/x.txt`, new Blob(["x"]))).error).not.toBeNull();
    expect((await b.c.rpc("submit_assignment", { _assignment: asg, _body: "", _files: [{ path: own, name: "r" }] })).error?.message).toContain("invalid_file");
    expect((await obs.c.rpc("submit_assignment", { _assignment: asg, _body: "x", _files: [] })).error?.message).toContain("forbidden");
    const sub = await a.c.rpc("submit_assignment", { _assignment: asg, _body: "รายงาน", _files: [{ path: own, name: "report.txt" }] });
    expect(sub.error).toBeNull();
    expect((await b.c.storage.from("assignment-files").download(own)).error).not.toBeNull();
    expect((await teacher.c.storage.from("assignment-files").download(own)).error).toBeNull();
    expect((await a.c.rpc("grade_submission", { _submission: sub.data, _scores: { c1: 6, c2: 4 }, _feedback: "" })).error?.message).toContain("forbidden");
    expect((await busTeacher.c.rpc("grade_submission", { _submission: sub.data, _scores: { c1: 6, c2: 4 }, _feedback: "" })).error?.message).toContain("forbidden");
    expect((await teacher.c.rpc("grade_submission", { _submission: sub.data, _scores: { c1: 7, c2: 4 }, _feedback: "" })).error?.message).toContain("invalid_scores");
    const g = await teacher.c.rpc("grade_submission", { _submission: sub.data, _scores: { c1: 5, c2: 3.5 }, _feedback: "ดี" });
    expect(Number(g.data)).toBe(8.5);
    const mine = await a.c.from("assignment_submissions").select("score, status, feedback").eq("assignment_id", asg).single();
    expect(mine.data).toMatchObject({ status: "graded", feedback: "ดี" });
    expect((await b.c.from("assignment_submissions").select("id").eq("assignment_id", asg)).data).toHaveLength(0);
    expect((await a.c.rpc("submit_assignment", { _assignment: asg, _body: "ใหม่", _files: [] })).error?.message).toContain("already_graded");
    await admin.storage.from("assignment-files").remove([own]);
  }, 60_000);
});

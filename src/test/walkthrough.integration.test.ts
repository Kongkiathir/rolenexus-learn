// @vitest-environment node
// End-to-end walkthrough (live): sign-up → course request (returned once) → approval → provisioning →
// open enrolment → payment → waiting list → withdraw → refund → study → quiz → certify grades → appeal
// → certificate → revoke. Uses @test.invalid accounts and DEMO rows; everything is deleted afterwards.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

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

describe.skipIf(!run)("walkthrough (live)", () => {
  const admin = run ? mk(SERVICE!) : (null as unknown as SupabaseClient);
  const tag = String(Date.now()).slice(-7);
  const pw = "Test-" + crypto.randomUUID();
  const made: string[] = [];
  let inst: U, fad: U, central: U, a: U, b: U, c: U;
  let requestId = "", course = "", runId = "", lesson = "", quiz = "", qid = "", cert = "";

  async function makeUser(name: string, roles: Array<Record<string, string>>): Promise<U> {
    const email = `test-wt-${name}-${tag}@test.invalid`;
    const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
    if (error) throw error;
    made.push(data.user.id);
    await admin.from("profiles").update({ status: "active", is_demo: true, full_name: `ผู้ทดสอบ ${name}` }).eq("id", data.user.id);
    await admin.from("user_roles").delete().eq("user_id", data.user.id);
    if (roles.length) await admin.from("user_roles").insert(roles.map((r) => ({ user_id: data.user.id, ...r }) as any));
    const cl = mk(ANON!);
    const { error: se } = await cl.auth.signInWithPassword({ email, password: pw });
    if (se) throw se;
    return { id: data.user.id, c: cl };
  }
  const tr = (u: U, action: string, comment: string | null = null) => u.c.rpc("request_transition", { _id: requestId, _action: action, _comment: comment });
  async function buy(u: U, n: string) {
    const o = await u.c.rpc("create_order", { _run_ids: [runId], _coupon: null, _channel: "promptpay", _buyer: { name: "ผู้ซื้อทดสอบ" } });
    if (o.error) throw o.error;
    const d = o.data as any;
    const { data: ord } = await admin.from("orders").select("total").eq("id", d.order_id).single();
    const p = await admin.rpc("order_payment_confirm", {
      _gateway: "demo", _environment: "demo", _event_id: `${tag}-${n}`, _event_type: "charge.succeeded", _gateway_ref: `${tag}-r${n}`,
      _order_no: d.order_no, _amount: Number(ord!.total), _currency: "THB", _channel: "promptpay", _fee: 0, _raw: {},
    } as any);
    if (p.error) throw p.error;
    return d.order_id as string;
  }
  const status = async (u: U) => (await admin.from("run_enrollments").select("status").eq("run_id", runId).eq("user_id", u.id).maybeSingle()).data?.status;

  beforeAll(async () => {
    inst = await makeUser("inst", [{ role: "instructor", faculty_id: ENG }]);
    fad = await makeUser("fad", [{ role: "faculty_admin", faculty_id: ENG }]);
    central = await makeUser("central", [{ role: "admin" }]);
    a = await makeUser("a", []); b = await makeUser("b", []); c = await makeUser("c", []);
  }, 120_000);

  afterAll(async () => {
    if (cert) await admin.from("certificates").update({ superseded_by: null, replaces: null } as any).eq("id", cert);
    for (const id of made) { await admin.from("credential_collections").delete().eq("user_id", id); await admin.from("certificates").delete().eq("user_id", id); }
    await admin.from("certificate_templates").delete().like("name", `T${tag}%`);
    await admin.from("certificate_counters").delete().like("prefix", `W${tag.slice(-4)}%`);
    if (runId) {
      await admin.from("course_runs").update({ is_demo: true } as any).eq("id", runId);
      for (const t of ["grade_change_requests", "grade_appeals", "grade_jobs", "grade_results", "grade_components", "gradebooks"]) await admin.from(t as any).delete().eq("run_id", runId);
      await admin.from("official_grades").delete().eq("run_id", runId);
    }
    const oids = ((await admin.from("orders").select("id").in("user_id", made)).data ?? []).map((o) => o.id);
    if (oids.length) {
      await admin.from("ledger_entries").delete().in("order_id", oids);
      await admin.from("receipts").delete().in("order_id", oids);
      await admin.from("refund_requests").delete().in("order_id", oids);
    }
    if (runId) await admin.from("refund_jobs").delete().eq("run_id", runId);
    if (oids.length) {
      await admin.from("payments").delete().in("order_id", oids);
      await admin.from("order_items").delete().in("order_id", oids);
      await admin.from("orders").delete().in("id", oids);
    }
    await admin.from("payments").delete().like("gateway_ref", `${tag}-%`);
    await admin.from("payment_webhook_events").delete().like("event_id", `${tag}-%`);
    if (quiz) { await admin.from("quiz_attempts").delete().eq("quiz_id", quiz); await admin.from("quiz_versions").delete().eq("quiz_id", quiz); await admin.from("quizzes").delete().eq("id", quiz); }
    if (course) { await admin.from("questions").delete().eq("course_id", course); await admin.from("question_categories").delete().eq("course_id", course); }
    if (lesson) { await admin.from("lesson_completions").delete().eq("lesson_id", lesson); await admin.from("learning_events").delete().eq("lesson_id", lesson); await admin.from("lessons").delete().eq("id", lesson); }
    if (course) { await admin.from("learner_course_activity").delete().eq("course_id", course); await admin.from("course_chapters").delete().eq("course_id", course); }
    if (runId) {
      const { data: res } = await admin.from("seat_reservations").select("id").eq("run_id", runId);
      if (res?.length) await admin.from("payment_events").delete().in("reservation_id", res.map((x) => x.id));
      for (const t of ["run_enrollments", "seat_reservations", "notification_jobs"]) await admin.from(t as any).delete().eq("run_id", runId);
      await admin.from("course_runs").delete().eq("id", runId);
    }
    if (requestId) {
      await admin.from("course_requests").update({ is_demo: true }).eq("id", requestId);
      for (const t of ["notifications", "provisioning_jobs", "course_request_events", "course_request_revisions"]) await admin.from(t as any).delete().eq("request_id", requestId);
      await admin.from("course_requests").delete().eq("id", requestId);
      const { data: files } = await admin.storage.from("syllabi").list(requestId);
      if (files?.length) await admin.storage.from("syllabi").remove(files.map((f) => `${requestId}/${f.name}`));
    }
    if (course) { await admin.from("courses").update({ is_demo: true } as any).eq("id", course); await admin.from("courses").delete().eq("id", course); }
    for (const id of made) { await admin.from("notifications").delete().eq("user_id", id); await admin.from("notification_jobs").delete().eq("user_id", id); await admin.auth.admin.deleteUser(id); }
  }, 180_000);

  it("1. course request is returned with a reason, resubmitted, approved by faculty and central", async () => {
    const { data, error } = await inst.c.from("course_requests").insert({ faculty_id: ENG, requester_id: inst.id, draft: {} }).select("id").single();
    if (error) throw error;
    requestId = data.id;
    const path = `${requestId}/syl.pdf`;
    await inst.c.storage.from("syllabi").upload(path, new Blob(["%PDF-1.4 test"], { type: "application/pdf" }), { contentType: "application/pdf" });
    const draft = { code: `W${tag}`, title_th: "วิชาทดสอบ walkthrough", title_en: "Walkthrough", course_type: "credit", target_group: "ทดสอบ", hours: 30,
      lessons: ["บทที่ 1"], term: "1/2570", start_date: "2027-06-01", end_date: "2027-09-30", capacity: 1, syllabus_path: path };
    await inst.c.from("course_requests").update({ draft }).eq("id", requestId);
    expect((await tr(inst, "submit")).error).toBeNull();
    expect((await tr(fad, "return", "")).error?.message).toContain("reason_required");
    expect((await tr(fad, "return", "เพิ่มรายละเอียดชั่วโมงเรียน")).error).toBeNull();
    await inst.c.from("course_requests").update({ draft: { ...draft, hours: 45 } }).eq("id", requestId);
    expect((await tr(inst, "submit")).error).toBeNull();
    expect((await tr(fad, "start_review", "รับเรื่อง")).error).toBeNull();
    expect((await tr(fad, "faculty_approve", "ผ่านระดับคณะ")).error).toBeNull();
    expect((await tr(central, "central_approve", "อนุมัติ")).error).toBeNull();
    const { data: r } = await admin.from("course_requests").select("status, course_id").eq("id", requestId).single();
    expect(r!.status).toBe("approved");
    course = r!.course_id!;
    const { data: ev } = await admin.from("course_request_events").select("action").eq("request_id", requestId).order("created_at");
    expect(ev!.map((e) => e.action)).toEqual(["submit", "return", "submit", "start_review", "faculty_approve", "central_approve"]);
  }, 60_000);

  it("2. provisioning must succeed before the run opens for paid enrolment (quota 1)", async () => {
    const { data: job } = await admin.from("provisioning_jobs").select("id").eq("request_id", requestId).single();
    expect((await admin.rpc("provisioning_claim", { _job: job!.id })).error).toBeNull();
    expect((await admin.rpc("provisioning_finish", { _job: job!.id, _ok: true, _external: `course-v1:RUS+W${tag}+T1`, _error: "", _actor: central.id })).error).toBeNull();
    const { data: runs } = await admin.from("course_runs").select("id").eq("course_id", course);
    runId = runs![0]!.id;
    const up = await fad.c.from("course_runs").update({ status: "open", access: "paid", price: 500, capacity: 1, reservation_minutes: 30 } as any).eq("id", runId);
    expect(up.error).toBeNull();
    expect((await admin.from("course_runs").select("status").eq("id", runId).single()).data!.status).toBe("open");
  }, 60_000);

  it("3. payment confirms a seat; full run sends others to the waiting list; withdraw from the list", async () => {
    await buy(a, "a");
    expect(await status(a)).toBe("confirmed");
    const rb = (await b.c.rpc("enroll_in_run", { _run: runId })).data as any;
    expect(rb.status).toBe("waitlisted");
    const rc = (await c.c.rpc("enroll_in_run", { _run: runId })).data as any;
    expect(rc.status).toBe("waitlisted");
    expect((await c.c.rpc("withdraw_enrollment", { _run: runId, _reason: "เปลี่ยนแผนการเรียน" })).error).toBeNull();
    expect(await status(c)).toBe("withdrawn");
  }, 60_000);

  it("4. refund approved → seat released → waiting list promoted → second learner pays", async () => {
    const { data: item } = await admin.from("order_items").select("id").eq("run_id", runId).eq("net_amount", 500).limit(1).single();
    const req = await a.c.rpc("request_refund", { _item: item!.id, _reason: "ติดภารกิจ ไม่สามารถเรียนได้" });
    expect(req.error).toBeNull();
    const ok = await fad.c.rpc("review_refund", { _request: req.data as unknown as string, _approve: true, _note: "อนุมัติตามนโยบาย" });
    expect(ok.error).toBeNull();
    expect(await status(a)).toBe("withdrawn");
    const job = (ok.data as any).refund_job_id as string;
    const done = await admin.rpc("order_refund_result", { _gateway: "demo", _event_id: `${tag}-rf`, _job: job, _gateway_ref: `${tag}-rf`, _amount: 500, _status: "succeeded", _error: "" });
    expect(done.error).toBeNull();
    expect(await status(b)).not.toBe("waitlisted");
    await buy(b, "b");
    expect(await status(b)).toBe("confirmed");
  }, 60_000);

  it("5. learner studies a lesson and completion is recorded once", async () => {
    const ch = await inst.c.from("course_chapters").insert({ course_id: course, title_th: "บทที่ 1", position: 1, status: "published" } as any).select("id").single();
    if (ch.error) throw ch.error;
    const l = await inst.c.from("lessons").insert({ course_id: course, chapter_id: ch.data.id, body: "เนื้อหา", title_th: "บท 1", position: 1, status: "published" } as any).select("id").single();
    if (l.error) throw l.error;
    lesson = l.data.id;
    expect((await a.c.rpc("complete_lesson", { _lesson: lesson, _source: "manual" })).error).not.toBeNull(); // refunded learner lost access
    expect((await b.c.rpc("complete_lesson", { _lesson: lesson, _source: "manual" })).error).toBeNull();
    expect((await b.c.rpc("complete_lesson", { _lesson: lesson, _source: "manual" })).error).toBeNull();
    const { count } = await admin.from("lesson_completions").select("*", { count: "exact", head: true }).eq("lesson_id", lesson).eq("user_id", b.id);
    expect(count).toBe(1);
  }, 60_000);

  it("6. learner takes the quiz; answer key never reaches the browser", async () => {
    const cat = await inst.c.from("question_categories").insert({ course_id: course, name: "หมวด A" }).select("id").single();
    if (cat.error) throw cat.error;
    const q = await inst.c.from("questions").insert({ course_id: course, category_id: cat.data.id, kind: "mcq", difficulty: "easy", prompt: "2+2",
      content: { choices: [{ id: "a", text: "4" }, { id: "b", text: "5" }] }, answer_key: { correct: ["a"] } } as any).select("id").single();
    if (q.error) throw q.error;
    qid = q.data.id;
    const qz = await inst.c.from("quizzes").insert({ course_id: course, title: "Quiz", time_limit_minutes: 10, max_attempts: 1, score_release: "after_submit", key_release: "manual" } as any).select("id").single();
    if (qz.error) throw qz.error;
    quiz = qz.data.id;
    expect((await inst.c.rpc("publish_quiz_version", { _quiz: quiz, _blueprint: [{ difficulty: "easy", count: 1 }] })).error).toBeNull();
    await inst.c.from("quizzes").update({ status: "published" }).eq("id", quiz);
    expect((await b.c.from("questions").select("answer_key").eq("id", qid)).data ?? []).toEqual([]);
    const s = await b.c.rpc("start_attempt", { _quiz: quiz });
    expect(s.error).toBeNull();
    const st = await b.c.rpc("attempt_state", { _attempt: s.data as string });
    expect(JSON.stringify(st.data)).not.toContain("correct");
    expect((await b.c.rpc("save_answers", { _attempt: s.data as string, _answers: { [qid]: { choice: ["a"] } }, _final: true })).error).toBeNull();
  }, 60_000);

  it("7. grades: instructor submits, faculty admin certifies and publishes; learner appeals", async () => {
    await admin.from("user_roles").insert({ user_id: inst.id, role: "instructor", course_id: course } as any);
    const comp = await inst.c.rpc("gb_save_component", { _run: runId, _id: null, _name: "รวม", _weight: 100, _max: 100, _source: "manual", _source_id: null, _sort: 0 });
    expect(comp.error).toBeNull();
    expect((await inst.c.rpc("gb_set_scores", { _run: runId, _rows: [{ user_id: b.id, component_id: comp.data, score: 80 }] })).error).toBeNull();
    expect((await inst.c.rpc("gb_transition", { _run: runId, _action: "submit", _reason: "" })).data).toBe("submitted");
    expect((await inst.c.rpc("gb_transition", { _run: runId, _action: "certify", _reason: "" })).error).not.toBeNull(); // separation of duties
    expect((await fad.c.rpc("gb_transition", { _run: runId, _action: "certify", _reason: "" })).data).toBe("certified");
    expect((await fad.c.rpc("gb_transition", { _run: runId, _action: "publish", _reason: "" })).data).toBe("published");
    const ap = await b.c.rpc("gb_submit_appeal", { _run: runId, _reason: "ขอทบทวนคะแนนรวม", _evidence: [] });
    expect(ap.error).toBeNull();
    await inst.c.rpc("gb_review_appeal", { _id: ap.data as string, _action: "start_review", _note: "" });
    expect((await inst.c.rpc("gb_review_appeal", { _id: ap.data as string, _action: "reject", _note: "ตรวจซ้ำแล้วคะแนนถูกต้อง" })).data).toBe("rejected");
  }, 90_000);

  it("8. certificate is issued once from the published grade, then revoked with a reason", async () => {
    const tpl = await fad.c.from("certificate_templates").insert({ kind: "course_certificate", faculty_id: ENG, course_id: course, name: `T${tag} wt`, number_prefix: `W${tag.slice(-4)}`,
      signers: [{ name: "ผศ.ดร.ทดสอบ", position: "คณบดี", signature_path: null }] } as any);
    expect(tpl.error).toBeNull();
    expect((await a.c.rpc("issue_certificate", { _user: a.id, _kind: "course_certificate", _ref: course })).error).not.toBeNull(); // no grade
    const r1 = await b.c.rpc("issue_certificate", { _user: b.id, _kind: "course_certificate", _ref: course });
    expect(r1.error).toBeNull();
    cert = (r1.data as any).id;
    expect((r1.data as any).duplicate).toBe(false);
    const r2 = await b.c.rpc("issue_certificate", { _user: b.id, _kind: "course_certificate", _ref: course });
    expect(r2.data).toEqual({ id: cert, duplicate: true }); // never a second valid copy
    expect((await fad.c.rpc("revoke_certificate", { _id: cert, _reason: "" })).error).not.toBeNull();
    expect((await fad.c.rpc("revoke_certificate", { _id: cert, _reason: "ตรวจพบผลการเรียนผิดพลาด" })).error).toBeNull();
    const { data: row } = await admin.from("certificates").select("verify_code").eq("id", cert).single();
    const v = await mk(ANON!).rpc("verify_certificate", { _code: row!.verify_code });
    expect((v.data as any).status).toBe("revoked");
    expect(JSON.stringify(v.data)).not.toContain("@test.invalid");
  }, 60_000);
});

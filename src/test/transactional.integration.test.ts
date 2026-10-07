// @vitest-environment node
/**
 * Live tests for module 5 (transactional enrollment, waitlist, reservations, payments, overrides, transfers).
 * Throw-away users (test-tx-*@test.invalid) and TEST courses (code T<tag>…) are removed afterwards.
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

describe.skipIf(!run)("transactional enrollment (live)", () => {
  const admin = run ? mk(SERVICE!) : (null as unknown as SupabaseClient);
  const tag = String(Date.now()).slice(-7);
  const pw = "Test-" + crypto.randomUUID();
  const users: Array<{ id: string; email: string; c: SupabaseClient }> = [];
  let fadmin: { id: string; c: SupabaseClient }, busAdmin: { id: string; c: SupabaseClient };
  let course = "";
  let termN = 0;

  async function makeUser(name: string, roles: Array<{ role: string; faculty_id?: string }>) {
    const email = `test-tx-${name}-${tag}@test.invalid`;
    const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
    if (error) throw error;
    await admin.from("profiles").update({ status: "active", is_demo: true }).eq("id", data.user.id);
    await admin.from("user_roles").delete().eq("user_id", data.user.id);
    if (roles.length) await admin.from("user_roles").insert(roles.map((r) => ({ user_id: data.user.id, ...r }) as any));
    const c = mk(ANON!);
    const { error: se } = await c.auth.signInWithPassword({ email, password: pw });
    if (se) throw se;
    return { id: data.user.id, email, c };
  }
  async function newRun(extra: Record<string, unknown>) {
    termN += 1;
    const { data, error } = await fadmin.c.from("course_runs").insert({ course_id: course, term: `1/${2700 + termN}`, starts_on: "2027-06-01", ends_on: "2027-09-30", status: "open", access: "free", price: 0, ...extra } as any).select("id").single();
    if (error) throw error;
    return data.id as string;
  }
  const statusOf = async (runId: string, userId: string) =>
    (await admin.from("run_enrollments").select("status, status_reason").eq("run_id", runId).eq("user_id", userId).single()).data;

  beforeAll(async () => {
    fadmin = await makeUser("fadmin", [{ role: "faculty_admin", faculty_id: ENG }]);
    busAdmin = await makeUser("busadmin", [{ role: "faculty_admin", faculty_id: BUS }]);
    const made = await Promise.all(Array.from({ length: 12 }, (_, i) => makeUser(`u${i}`, [])));
    users.push(...made);
    const a = await fadmin.c.from("courses").insert({ faculty_id: ENG, code: `T${tag}X`, title_th: "ทดสอบ", title_en: "Tx" }).select("id").single();
    if (a.error) throw a.error;
    course = a.data.id;
  }, 180_000);

  afterAll(async () => {
    const { data: runs } = await admin.from("course_runs").select("id").eq("course_id", course);
    for (const r of runs ?? []) {
      await admin.from("enrollment_transfers").delete().or(`from_run_id.eq.${r.id},to_run_id.eq.${r.id}`);
      await admin.from("refund_jobs").delete().eq("run_id", r.id);
      const { data: res } = await admin.from("seat_reservations").select("id").eq("run_id", r.id);
      if (res?.length) await admin.from("payment_events").delete().in("reservation_id", res.map((x) => x.id));
      await admin.from("run_enrollments").delete().eq("run_id", r.id);
    }
    if (course) await admin.from("courses").delete().eq("id", course);
    for (const u of [...users, fadmin, busAdmin]) {
      if (!u) continue;
      await admin.from("notifications").delete().eq("user_id", u.id);
      await admin.from("notification_jobs").delete().eq("user_id", u.id);
      await admin.auth.admin.deleteUser(u.id);
    }
  }, 180_000);

  it("10 simultaneous requests for 1 seat: exactly 1 confirmed, 9 waitlisted in a strict order", async () => {
    const r = await newRun({ capacity: 1 });
    const results = await Promise.all(users.slice(0, 10).map((u) => u.c.rpc("enroll_in_run", { _run: r })));
    expect(results.every((x) => x.error === null)).toBe(true);
    const states = results.map((x) => x.data as any);
    expect(states.filter((s) => s.status === "confirmed")).toHaveLength(1);
    const wl = states.filter((s) => s.status === "waitlisted").map((s) => s.waitlist_position).sort((a, b) => a - b);
    expect(wl).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const { count } = await admin.from("run_enrollments").select("id", { count: "exact", head: true }).eq("run_id", r).eq("status", "confirmed");
    expect(count).toBe(1);

    // duplicate request does not create a second row
    const winner = users[states.findIndex((s) => s.status === "confirmed")]!;
    const dup = await winner.c.rpc("enroll_in_run", { _run: r });
    expect((dup.data as any).duplicate).toBe(true);
    const { count: rows } = await admin.from("run_enrollments").select("id", { count: "exact", head: true }).eq("run_id", r).eq("user_id", winner.id);
    expect(rows).toBe(1);

    // seat freed while a newcomer applies at the same moment: the queue head gets it, the newcomer queues
    const head = users[states.findIndex((s) => s.waitlist_position === 1)]!;
    const [w, nc] = await Promise.all([winner.c.rpc("withdraw_enrollment", { _run: r, _reason: "ติดธุระ" }), users[10]!.c.rpc("enroll_in_run", { _run: r })]);
    expect(w.error).toBeNull();
    expect((nc.data as any).status).toBe("waitlisted");
    expect((await statusOf(r, head.id))!.status).toBe("confirmed");
    const { count: c2 } = await admin.from("run_enrollments").select("id", { count: "exact", head: true }).eq("run_id", r).eq("status", "confirmed");
    expect(c2).toBe(1);
  }, 60_000);

  it("waitlist disabled: 10 simultaneous requests → 1 seat, 9 rejected as run_full", async () => {
    const r = await newRun({ capacity: 1, waitlist_enabled: false });
    const results = await Promise.all(users.slice(0, 10).map((u) => u.c.rpc("enroll_in_run", { _run: r })));
    expect(results.filter((x) => (x.data as any)?.status === "confirmed")).toHaveLength(1);
    expect(results.filter((x) => x.error?.message.includes("run_full"))).toHaveLength(9);
  }, 60_000);

  it("paid run: reservation expires, seat passes to waitlist, late payment is refunded; on-time payment confirms", async () => {
    const r = await newRun({ capacity: 1, access: "paid", price: 500 });
    const [a, b] = [users[0]!, users[1]!];
    const ra = (await a.c.rpc("enroll_in_run", { _run: r })).data as any;
    expect(ra.status).toBe("pending");
    expect(Number(ra.amount_due)).toBe(500);
    expect(((await b.c.rpc("enroll_in_run", { _run: r })).data as any).status).toBe("waitlisted");
    const { data: resA } = await admin.from("seat_reservations").select("id").eq("enrollment_id", ra.enrollment_id).single();
    await admin.from("seat_reservations").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", resA!.id);
    await admin.rpc("run_notification_tick");
    expect(await statusOf(r, a.id)).toEqual({ status: "cancelled", status_reason: "reservation_expired" });
    expect((await statusOf(r, b.id))!.status).toBe("pending");

    // A's payment arrives late; seat is held by B → refund
    expect((await admin.rpc("payment_confirm", { _reservation: resA!.id, _gateway_ref: `g-${tag}-a`, _amount: 500 })).data).toBe("late_refund");
    const { data: refund } = await admin.from("refund_jobs").select("amount, status").eq("run_id", r).eq("user_id", a.id).single();
    expect(refund).toEqual({ amount: 500, status: "pending" });
    // same webhook delivered twice → same outcome, no double processing
    expect((await admin.rpc("payment_confirm", { _reservation: resA!.id, _gateway_ref: `g-${tag}-a`, _amount: 500 })).data).toBe("late_refund");

    const { data: resB } = await admin.from("seat_reservations").select("id").eq("run_id", r).eq("user_id", b.id).eq("status", "active").single();
    expect((await admin.rpc("payment_confirm", { _reservation: resB!.id, _gateway_ref: `g-${tag}-b`, _amount: 500 })).data).toBe("confirmed");
    expect((await statusOf(r, b.id))!.status).toBe("confirmed");
  }, 60_000);

  it("late payment is honoured only when a seat is free and nobody is waiting; underpayment is refunded", async () => {
    const r = await newRun({ capacity: 2, access: "paid", price: 300 });
    const a = users[2]!, b = users[3]!;
    const ra = (await a.c.rpc("enroll_in_run", { _run: r })).data as any;
    const { data: res } = await admin.from("seat_reservations").select("id").eq("enrollment_id", ra.enrollment_id).single();
    await admin.from("seat_reservations").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", res!.id);
    expect((await admin.rpc("payment_confirm", { _reservation: res!.id, _gateway_ref: `g-${tag}-c`, _amount: 300 })).data).toBe("late_confirmed");
    const rb = (await b.c.rpc("enroll_in_run", { _run: r })).data as any;
    const { data: resB } = await admin.from("seat_reservations").select("id").eq("enrollment_id", rb.enrollment_id).single();
    expect((await admin.rpc("payment_confirm", { _reservation: resB!.id, _gateway_ref: `g-${tag}-d`, _amount: 100 })).data).toBe("amount_mismatch_refund");
    expect((await statusOf(r, b.id))!.status).toBe("pending");
  }, 60_000);

  it("special approval and over-quota need an authorised admin and a reason", async () => {
    const r = await newRun({ capacity: 1 });
    await users[4]!.c.rpc("enroll_in_run", { _run: r });
    const target = users[5]!;
    expect((await fadmin.c.rpc("staff_override_enroll", { _run: r, _email: target.email, _reason: "", _over_quota: true })).error?.message).toContain("reason_required");
    expect((await fadmin.c.rpc("staff_override_enroll", { _run: r, _email: target.email, _reason: "ทุนเรียนดี", _over_quota: false })).error?.message).toContain("run_full");
    expect((await busAdmin.c.rpc("staff_override_enroll", { _run: r, _email: target.email, _reason: "ข้ามคณะ", _over_quota: true })).error).not.toBeNull();
    expect((await users[6]!.c.rpc("staff_override_enroll", { _run: r, _email: users[6]!.email, _reason: "ขอเอง", _over_quota: true })).error).not.toBeNull();
    const ok = await fadmin.c.rpc("staff_override_enroll", { _run: r, _email: target.email, _reason: "ทุนเรียนดี", _over_quota: true });
    expect((ok.data as any).status).toBe("confirmed");
    const { data: row } = await admin.from("run_enrollments").select("over_quota, override_reason, override_by").eq("run_id", r).eq("user_id", target.id).single();
    expect(row).toEqual({ over_quota: true, override_reason: "ทุนเรียนดี", override_by: fadmin.id });
  }, 60_000);

  it("transfer records source, destination and credit policy; source waitlist is promoted", async () => {
    const src = await newRun({ capacity: 1 });
    const dst = await newRun({ capacity: 5 });
    const mover = users[7]!, waiting = users[8]!;
    const st = (await mover.c.rpc("enroll_in_run", { _run: src })).data as any;
    await waiting.c.rpc("enroll_in_run", { _run: src });
    await admin.from("run_enrollments").update({ progress_pct: 40 }).eq("id", st.enrollment_id);
    expect((await mover.c.rpc("transfer_enrollment", { _enrollment: st.enrollment_id, _to_run: dst, _policy: "carry_progress", _reason: "ย้ายเอง" })).error).not.toBeNull();
    const t = await fadmin.c.rpc("transfer_enrollment", { _enrollment: st.enrollment_id, _to_run: dst, _policy: "carry_progress", _reason: "ชนเวลาสอบ" });
    expect(t.error).toBeNull();
    const { data: rec } = await admin.from("enrollment_transfers").select("from_run_id, to_run_id, credit_policy, progress_before, progress_after, reason").eq("from_enrollment_id", st.enrollment_id).single();
    expect(rec).toEqual({ from_run_id: src, to_run_id: dst, credit_policy: "carry_progress", progress_before: 40, progress_after: 40, reason: "ชนเวลาสอบ" });
    expect(await statusOf(src, mover.id)).toEqual({ status: "cancelled", status_reason: "transferred_out" });
    expect((await statusOf(src, waiting.id))!.status).toBe("confirmed");
  }, 60_000);

  it("users cannot insert enrollments directly or confirm payments", async () => {
    const r = await newRun({});
    expect((await users[9]!.c.from("run_enrollments").insert({ run_id: r, user_id: users[9]!.id, status: "confirmed" } as any)).error).not.toBeNull();
    expect((await users[9]!.c.rpc("payment_confirm", { _reservation: crypto.randomUUID(), _gateway_ref: "x", _amount: 1 })).error).not.toBeNull();
    expect((await users[9]!.c.rpc("promote_waitlist", { _run: r })).error).not.toBeNull();
  });
});

// @vitest-environment node
/**
 * Live tests for module 6 (orders, pricing, verified payments, receipts, refunds, ledger, reports).
 * Payments use the DEMO environment so every ledger row is is_demo and can be cleaned up.
 * Throw-away users (test-pay-*@test.invalid) and TEST courses are removed afterwards.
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
const bkkToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

describe.skipIf(!run)("commerce (live)", () => {
  const admin = run ? mk(SERVICE!) : (null as unknown as SupabaseClient);
  const tag = String(Date.now()).slice(-7);
  const pw = "Test-" + crypto.randomUUID();
  const made: Array<{ id: string }> = [];
  let fadmin: { id: string; c: SupabaseClient }, busAdmin: { id: string; c: SupabaseClient };
  let buyer: { id: string; c: SupabaseClient }, other: { id: string; c: SupabaseClient };
  let course = "", runA = "", runB = "", bundleId = "", couponCode = "";
  let orderId = "", orderNo = "";
  const evt = (s: string) => `${tag}-${s}`;

  async function makeUser(name: string, roles: Array<{ role: string; faculty_id?: string }>) {
    const email = `test-pay-${name}-${tag}@test.invalid`;
    const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
    if (error) throw error;
    made.push({ id: data.user.id });
    await admin.from("profiles").update({ status: "active", is_demo: true, full_name: name }).eq("id", data.user.id);
    await admin.from("user_roles").delete().eq("user_id", data.user.id);
    if (roles.length) await admin.from("user_roles").insert(roles.map((r) => ({ user_id: data.user.id, ...r }) as any));
    const c = mk(ANON!);
    const { error: se } = await c.auth.signInWithPassword({ email, password: pw });
    if (se) throw se;
    return { id: data.user.id, c };
  }
  const confirm = (o: Record<string, unknown>) => admin.rpc("order_payment_confirm", {
    _gateway: "demo", _environment: "demo", _event_id: evt("e1"), _event_type: "charge.succeeded", _gateway_ref: evt("r1"),
    _order_no: orderNo, _amount: 1080, _currency: "THB", _channel: "promptpay", _fee: 17.82, _raw: {}, ...o,
  } as any);
  const ledgerOf = async (oid: string) => (await admin.from("ledger_entries").select("*").eq("order_id", oid)).data ?? [];

  beforeAll(async () => {
    fadmin = await makeUser("fadmin", [{ role: "faculty_admin", faculty_id: ENG }]);
    busAdmin = await makeUser("busadmin", [{ role: "faculty_admin", faculty_id: BUS }]);
    buyer = await makeUser("buyer", []);
    other = await makeUser("other", []);
    const c = await fadmin.c.from("courses").insert({ faculty_id: ENG, code: `T${tag}P`, title_th: "ทดสอบชำระเงิน", title_en: "Pay test" }).select("id").single();
    if (c.error) throw c.error;
    course = c.data.id;
    const mkRun = async (term: string, price: number) => {
      const { data, error } = await fadmin.c.from("course_runs").insert({ course_id: course, term, starts_on: "2027-06-01", ends_on: "2027-09-30", status: "open", access: "paid", price, reservation_minutes: 30 } as any).select("id").single();
      if (error) throw error;
      return data.id as string;
    };
    runA = await mkRun("1/2701", 1000);
    runB = await mkRun("2/2701", 500);
    const b = await admin.from("bundle_rules").insert({ name_th: `TEST ${tag}`, min_items: 2, discount_pct: 10, is_demo: true }).select("id").single();
    if (b.error) throw b.error;
    bundleId = b.data.id;
    couponCode = `T${tag}`;
    const cp = await fadmin.c.from("coupons").insert({ code: couponCode, kind: "percent", value: 20, max_uses: 1, faculty_id: ENG, is_demo: true });
    if (cp.error) throw cp.error;
    await admin.from("revenue_allocation_rules").upsert({ course_id: course, faculty_pct: 70 });
  }, 180_000);

  afterAll(async () => {
    const { data: orders } = await admin.from("orders").select("id").in("user_id", made.map((u) => u.id));
    const oids = (orders ?? []).map((o) => o.id);
    if (oids.length) {
      await admin.from("ledger_entries").delete().in("order_id", oids);
      await admin.from("receipts").delete().in("order_id", oids);
      await admin.from("refund_requests").delete().in("order_id", oids);
    }
    for (const r of [runA, runB].filter(Boolean)) await admin.from("refund_jobs").delete().eq("run_id", r);
    if (oids.length) {
      await admin.from("payments").delete().in("order_id", oids);
      await admin.from("order_items").delete().in("order_id", oids);
      await admin.from("orders").delete().in("id", oids);
    }
    await admin.from("payments").delete().like("gateway_ref", `${tag}-%`);
    await admin.from("payment_webhook_events").delete().like("event_id", `${tag}-%`);
    await admin.from("coupons").delete().eq("code", couponCode);
    if (bundleId) await admin.from("bundle_rules").delete().eq("id", bundleId);
    for (const r of [runA, runB].filter(Boolean)) {
      const { data: res } = await admin.from("seat_reservations").select("id").eq("run_id", r);
      if (res?.length) await admin.from("payment_events").delete().in("reservation_id", res.map((x) => x.id));
      await admin.from("run_enrollments").delete().eq("run_id", r);
    }
    if (course) { await admin.from("course_runs").delete().eq("course_id", course); await admin.from("courses").delete().eq("id", course); }
    for (const u of made) {
      await admin.from("notifications").delete().eq("user_id", u.id);
      await admin.from("notification_jobs").delete().eq("user_id", u.id);
      await admin.auth.admin.deleteUser(u.id);
    }
  }, 180_000);

  it("prices bundle + coupon + VAT on the server", async () => {
    const { data, error } = await buyer.c.rpc("preview_order", { _run_ids: [runA, runB], _coupon: couponCode, _channel: "promptpay" });
    expect(error).toBeNull();
    const p = data as any;
    expect(Number(p.subtotal)).toBe(1500);
    expect(Number(p.bundle_discount)).toBe(150);
    expect(Number(p.coupon_discount)).toBe(270);
    expect(Number(p.total)).toBe(1080);
    expect(Number(p.vat_amount)).toBe(70.65);
  });

  it("rejects invalid input", async () => {
    expect((await buyer.c.rpc("create_order", { _run_ids: [runA], _coupon: "", _channel: "bitcoin", _buyer: { name: "ผู้ซื้อ" } })).error?.message).toContain("invalid_channel");
    expect((await buyer.c.rpc("create_order", { _run_ids: [runA], _coupon: "", _channel: "card", _buyer: { name: "" } })).error?.message).toContain("buyer_name_required");
    expect((await buyer.c.rpc("create_order", { _run_ids: [runA], _coupon: "", _channel: "card", _buyer: { name: "ผู้ซื้อ", tax_id: "123" } })).error?.message).toContain("invalid_tax_id");
    const bad = await buyer.c.rpc("preview_order", { _run_ids: [runA], _coupon: "NOPE-" + tag, _channel: "card" });
    expect((bad.data as any).coupon_error).toContain("coupon_invalid");
  });

  it("creates an order that holds seats but is not revenue until paid", async () => {
    const { data, error } = await buyer.c.rpc("create_order", { _run_ids: [runA, runB], _coupon: couponCode, _channel: "promptpay", _buyer: { name: "ผู้ซื้อทดสอบ", tax_id: "0994000123456" } });
    expect(error).toBeNull();
    orderId = (data as any).order_id; orderNo = (data as any).order_no;
    const { data: o } = await admin.from("orders").select("status, total").eq("id", orderId).single();
    expect(o!.status).toBe("pending_payment");
    expect(Number(o!.total)).toBe(1080);
    const { data: res } = await admin.from("seat_reservations").select("amount_due").eq("run_id", runA).eq("user_id", buyer.id).eq("status", "active").single();
    expect(Number(res!.amount_due)).toBe(720);
    expect(await ledgerOf(orderId)).toHaveLength(0);
    // coupon has max_uses 1 and is reserved by the pending order
    const other1 = await other.c.rpc("create_order", { _run_ids: [runA], _coupon: couponCode, _channel: "card", _buyer: { name: "อื่น" } });
    expect(other1.error?.message).toContain("coupon_used_up");
  });

  it("blocks direct writes and service-only functions", async () => {
    expect((await buyer.c.from("orders").update({ status: "paid" }).eq("id", orderId).select()).data ?? []).toHaveLength(0);
    expect((await buyer.c.from("orders").insert({ order_no: "X", user_id: buyer.id, channel: "card", subtotal: 1, total: 1, expires_at: new Date().toISOString() } as any)).error).not.toBeNull();
    const call = await buyer.c.rpc("order_payment_confirm", { _gateway: "demo", _environment: "demo", _event_id: evt("hack"), _event_type: "charge.succeeded", _gateway_ref: evt("hack"), _order_no: orderNo, _amount: 1080, _currency: "THB", _channel: "card", _fee: 0, _raw: {} } as any);
    expect(call.error).not.toBeNull();
    expect((await other.c.from("orders").select("id").eq("id", orderId)).data).toHaveLength(0);
    expect((await buyer.c.rpc("revenue_report", { _from: bkkToday(), _to: bkkToday(), _grain: "day", _include_demo: true } as any)).error?.message).toContain("forbidden");
    expect((await fadmin.c.from("coupons").insert({ code: `X${tag}`, kind: "percent", value: 5, faculty_id: BUS })).error).not.toBeNull();
  });

  it("wrong amount goes to suspense, never revenue", async () => {
    const { data, error } = await confirm({ _event_id: evt("bad"), _gateway_ref: evt("bad"), _amount: 1 });
    expect(error).toBeNull();
    expect((data as any).outcome).toBe("amount_mismatch");
    expect((await admin.from("orders").select("status").eq("id", orderId).single()).data!.status).toBe("pending_payment");
    const l = await ledgerOf(orderId);
    expect(l.map((x) => x.account).sort()).toEqual(["gateway_clearing", "suspense"]);
  });

  it("verified payment confirms seats, ledger, allocation, receipt and notification", async () => {
    const { data, error } = await confirm({});
    expect(error).toBeNull();
    expect((data as any).outcome).toBe("succeeded");
    expect((await admin.from("orders").select("status").eq("id", orderId).single()).data!.status).toBe("paid");
    const { data: en } = await admin.from("run_enrollments").select("status").eq("user_id", buyer.id).in("run_id", [runA, runB]);
    expect(en!.every((e) => e.status === "confirmed")).toBe(true);
    const l = (await ledgerOf(orderId)).filter((x) => x.entry_type !== "suspense");
    const sum = (k: "debit" | "credit") => l.reduce((s, x) => s + Number(x[k]), 0);
    expect(sum("debit").toFixed(2)).toBe(sum("credit").toFixed(2));
    const itemA = (await admin.from("order_items").select("id").eq("order_id", orderId).eq("run_id", runA).single()).data!.id;
    const facA = l.find((x) => x.order_item_id === itemA && x.account === "revenue_faculty");
    const cenA = l.find((x) => x.order_item_id === itemA && x.account === "revenue_central");
    expect(Number(facA!.credit)).toBe(471.03); // (720 − 47.10 VAT) × 70%
    expect(Number(cenA!.credit)).toBe(201.87);
    const { data: rc } = await buyer.c.from("receipts").select("receipt_no, total, vat_amount").eq("order_id", orderId).single();
    expect(rc!.receipt_no).toMatch(/^DEMO\d{4}\/\d{6}$/);
    expect(Number(rc!.total)).toBe(1080);
    const { data: jobs } = await admin.from("notification_jobs").select("channel, status, deliver_by, created_at").eq("user_id", buyer.id).eq("kind", "receipt_issued");
    expect(jobs!.find((j) => j.channel === "in_app")!.status).toBe("sent");
    const em = jobs!.find((j) => j.channel === "email")!;
    expect(em.status).toBe("skipped");
    expect(new Date(em.deliver_by!).getTime() - new Date(em.created_at).getTime()).toBeLessThanOrEqual(5 * 60_000);
  });

  it("is idempotent for repeated webhooks and flags second charges", async () => {
    const before = (await ledgerOf(orderId)).length;
    const dup = await confirm({});
    expect((dup.data as any).duplicate).toBe(true);
    const sameRef = await confirm({ _event_id: evt("e1-retry") });
    expect((sameRef.data as any).outcome).toBe("already_recorded");
    expect((await ledgerOf(orderId)).length).toBe(before);
    const second = await confirm({ _event_id: evt("e2"), _gateway_ref: evt("r2") });
    expect((second.data as any).outcome).toBe("duplicate_charge");
  });

  it("revenue report counts paid money and respects faculty scope", async () => {
    const d = bkkToday();
    const eng = await fadmin.c.rpc("revenue_report", { _from: d, _to: d, _grain: "day", _faculty: ENG, _include_demo: true });
    expect(eng.error).toBeNull();
    const row = (eng.data as any).by_course.find((x: any) => x.course_id === course);
    expect(Number(row.revenue)).toBe(Number((1080 - 70.65).toFixed(2)));
    const bus = await busAdmin.c.rpc("revenue_report", { _from: d, _to: d, _grain: "month", _include_demo: true } as any);
    expect((bus.data as any).by_course.find((x: any) => x.course_id === course)).toBeUndefined();
    expect((await busAdmin.c.rpc("revenue_report", { _from: d, _to: d, _grain: "day", _faculty: ENG, _include_demo: true })).error?.message).toContain("forbidden");
    expect((await busAdmin.c.from("ledger_entries").select("id").eq("order_id", orderId)).data).toHaveLength(0);
  });

  it("refund: policy quote, owner-only request, scoped review, gateway-verified reversal", async () => {
    const itemB = (await admin.from("order_items").select("id").eq("order_id", orderId).eq("run_id", runB).single()).data!.id;
    const q = await buyer.c.rpc("refund_quote", { _item: itemB });
    expect(Number((q.data as any).pct)).toBe(100);
    expect(Number((q.data as any).amount)).toBe(360);
    expect((await other.c.rpc("request_refund", { _item: itemB, _reason: "ไม่ใช่ของฉัน" })).error?.message).toContain("forbidden");
    expect((await buyer.c.rpc("request_refund", { _item: itemB, _reason: "x" })).error?.message).toContain("reason_required");
    const req = await buyer.c.rpc("request_refund", { _item: itemB, _reason: "ติดภารกิจ ไม่สามารถเรียนได้" });
    expect(req.error).toBeNull();
    const rid = req.data as unknown as string;
    expect((await buyer.c.rpc("review_refund", { _request: rid, _approve: true, _note: "" })).error).not.toBeNull();
    expect((await busAdmin.c.rpc("review_refund", { _request: rid, _approve: true, _note: "" })).error?.message).toContain("forbidden");
    expect((await fadmin.c.rpc("review_refund", { _request: rid, _approve: false, _note: "" })).error?.message).toContain("reason_required");
    const ok = await fadmin.c.rpc("review_refund", { _request: rid, _approve: true, _note: "อนุมัติตามนโยบาย" });
    expect(ok.error).toBeNull();
    const job = (ok.data as any).refund_job_id as string;
    expect((await admin.from("run_enrollments").select("status").eq("run_id", runB).eq("user_id", buyer.id).single()).data!.status).toBe("withdrawn");
    // no money back until the gateway confirms; wrong amount is rejected
    expect((await admin.from("orders").select("refunded_amount").eq("id", orderId).single()).data!.refunded_amount).toBe(0);
    const wrong = await admin.rpc("order_refund_result", { _gateway: "demo", _event_id: evt("rf-bad"), _job: job, _gateway_ref: evt("rf-bad"), _amount: 1, _status: "succeeded", _error: "" });
    expect((wrong.data as any).outcome).toBe("amount_mismatch");
    const good = await admin.rpc("order_refund_result", { _gateway: "demo", _event_id: evt("rf-ok"), _job: job, _gateway_ref: evt("rf-ok"), _amount: 360, _status: "succeeded", _error: "" });
    expect((good.data as any).outcome).toBe("succeeded");
    const { data: o } = await admin.from("orders").select("status, refunded_amount").eq("id", orderId).single();
    expect(o!.status).toBe("partially_refunded");
    expect(Number(o!.refunded_amount)).toBe(360);
    expect((await admin.from("refund_requests").select("status").eq("id", rid).single()).data!.status).toBe("succeeded");
    const rev = (await ledgerOf(orderId)).filter((x) => x.order_item_id === itemB && ["revenue_faculty", "revenue_central"].includes(x.account))
      .reduce((s, x) => s + Number(x.credit) - Number(x.debit), 0);
    expect(Number(rev.toFixed(2))).toBe(0);
    expect((await admin.from("ledger_entries").update({ memo: "x" }).eq("order_id", orderId)).error?.message).toContain("ledger_immutable");
  }, 30_000);

  it("reconciliation compares gateway statement with recorded payments", async () => {
    const c = mk(ANON!);
    // only admins may reconcile
    expect((await fadmin.c.rpc("reconcile_day", { _gateway: "demo", _environment: "demo", _date: bkkToday(), _statement_total: 0, _statement_count: 0, _statement_fee: 0, _note: "" })).error?.message).toContain("forbidden");
    expect((await c.rpc("reconcile_day", { _gateway: "demo", _environment: "demo", _date: bkkToday(), _statement_total: 0, _statement_count: 0, _statement_fee: 0, _note: "" })).error).not.toBeNull();
  });
});

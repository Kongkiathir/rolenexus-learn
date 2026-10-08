import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Which gateways are usable right now. Never reports a real gateway as connected without credentials. */
export const getGatewayStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => ({
    demo: !!process.env["PAYMENT_DEMO_WEBHOOK_SECRET"],
    real: null as null | string, // no real gateway chosen yet
  }));

/**
 * DEMO payment simulator (admins only). It builds a gateway-style event, signs it with the
 * server-only demo secret and runs it through the SAME verification path as the public webhook.
 * Results are flagged DEMO and excluded from revenue reports by default.
 */
export const simulateDemoPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid(), amountOverride: z.number().positive().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("is_admin", { _uid: context.userId });
    if (!isAdmin) throw new Error("forbidden");
    const { data: order, error } = await context.supabase.from("orders").select("order_no, total, channel").eq("id", data.orderId).single();
    if (error || !order) throw new Error("not_found");
    const { signDemo, processGatewayWebhook } = await import("@/lib/payment-gateway.server");
    const ref = "demo_ch_" + crypto.randomUUID();
    const raw = JSON.stringify({
      id: "demo_evt_" + crypto.randomUUID(), type: "charge.succeeded",
      data: { order_no: order.order_no, gateway_ref: ref, amount: data.amountOverride ?? Number(order.total), currency: "THB", channel: order.channel },
    });
    const r = await processGatewayWebhook("demo", raw, signDemo(raw));
    if (r.status !== 200) throw new Error(String(r.body["error"] ?? "webhook_failed"));
    return r.body as { outcome: string };
  });

/**
 * Submit an approved refund to the gateway. Only refunds of DEMO payments can be simulated
 * (signed demo webhook). For anything else no gateway is connected, so the attempt is recorded
 * honestly as failed and stays retryable.
 */
export const submitOrderRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ jobId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("is_admin", { _uid: context.userId });
    if (!isAdmin) throw new Error("forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: job } = await supabaseAdmin.from("refund_jobs").select("id, amount, status, order_item_id, enrollment_id").eq("id", data.jobId).single();
    if (!job) throw new Error("not_found");
    if (job.status === "succeeded") throw new Error("already_refunded");
    let env: string | null = null;
    if (job.order_item_id) {
      const { data: item } = await supabaseAdmin.from("order_items").select("order_id").eq("id", job.order_item_id).single();
      if (item) {
        const { data: pay } = await supabaseAdmin.from("payments").select("environment").eq("order_id", item.order_id).eq("status", "succeeded").maybeSingle();
        env = pay?.environment ?? null;
      }
    }
    if (env === "demo") {
      const { signDemo, processGatewayWebhook } = await import("@/lib/payment-gateway.server");
      const raw = JSON.stringify({ id: "demo_evt_" + crypto.randomUUID(), type: "refund.succeeded",
        data: { refund_job_id: job.id, gateway_ref: "demo_rf_" + crypto.randomUUID(), amount: Number(job.amount) } });
      const r = await processGatewayWebhook("demo", raw, signDemo(raw));
      if (r.status !== 200) throw new Error(String(r.body["error"] ?? "webhook_failed"));
      return { status: String(r.body["outcome"]), demo: true };
    }
    const msg = "Payment gateway not connected — waiting for gateway sandbox credentials";
    const { error } = await supabaseAdmin.rpc("refund_record_attempt", { _job: job.id, _status: "failed", _ref: "", _error: msg, _actor: context.userId });
    if (error) throw new Error(error.message);
    return { status: "failed", demo: false, error: msg };
  });

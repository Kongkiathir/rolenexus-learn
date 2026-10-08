// Server-only payment gateway adapters. Payment results are accepted ONLY from a webhook whose
// signature verifies; amounts are re-checked inside the database (order_payment_confirm).
import { createHmac, timingSafeEqual } from "crypto";
import { z } from "zod";

export type GatewayEnv = "demo" | "sandbox" | "live";

const chargeData = z.object({
  order_no: z.string().min(5).max(40),
  gateway_ref: z.string().min(1).max(200),
  amount: z.number().positive().max(10_000_000),
  currency: z.string().length(3),
  channel: z.enum(["promptpay", "card", "mobile_banking"]).optional(),
  fee: z.number().min(0).max(1_000_000).optional(),
});
const refundData = z.object({
  refund_job_id: z.string().uuid(),
  gateway_ref: z.string().min(1).max(200),
  amount: z.number().positive().max(10_000_000),
  error: z.string().max(500).optional(),
});
export const eventSchema = z.discriminatedUnion("type", [
  z.object({ id: z.string().min(1).max(200), type: z.literal("charge.succeeded"), data: chargeData }),
  z.object({ id: z.string().min(1).max(200), type: z.literal("refund.succeeded"), data: refundData }),
  z.object({ id: z.string().min(1).max(200), type: z.literal("refund.failed"), data: refundData }),
]);
export type GatewayEvent = z.infer<typeof eventSchema>;

interface Adapter {
  key: string;
  environment: GatewayEnv;
  secretName: string;
  signatureHeader: string;
}

/**
 * Registered adapters. "demo" is an internal simulator (signed with a server-only secret,
 * results flagged DEMO and excluded from revenue by default). Real gateways are added here
 * once the university chooses a provider and supplies sandbox credentials.
 */
const ADAPTERS: Record<string, Adapter> = {
  demo: { key: "demo", environment: "demo", secretName: "PAYMENT_DEMO_WEBHOOK_SECRET", signatureHeader: "x-demo-signature" },
};

export function signDemo(raw: string): string {
  const secret = process.env["PAYMENT_DEMO_WEBHOOK_SECRET"];
  if (!secret) throw new Error("demo_gateway_not_configured");
  return createHmac("sha256", secret).update(raw).digest("hex");
}

export function verifySignature(secret: string, raw: string, signature: string): boolean {
  const exp = Buffer.from(createHmac("sha256", secret).update(raw).digest("hex"));
  const sig = Buffer.from(signature);
  return sig.length === exp.length && timingSafeEqual(sig, exp);
}

export type WebhookResult = { status: number; body: Record<string, unknown> };

export async function processGatewayWebhook(gateway: string, raw: string, signature: string | null): Promise<WebhookResult> {
  const a = ADAPTERS[gateway];
  if (!a) return { status: 404, body: { error: "unknown_gateway" } };
  const secret = process.env[a.secretName];
  if (!secret) return { status: 503, body: { error: "gateway_not_configured" } };
  if (!signature || !verifySignature(secret, raw, signature)) return { status: 401, body: { error: "invalid_signature" } };
  let ev: GatewayEvent;
  try { ev = eventSchema.parse(JSON.parse(raw)); } catch { return { status: 400, body: { error: "invalid_payload" } }; }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  if (ev.type === "charge.succeeded") {
    const d = ev.data;
    const { data, error } = await supabaseAdmin.rpc("order_payment_confirm", {
      _gateway: a.key, _environment: a.environment, _event_id: ev.id, _event_type: ev.type, _gateway_ref: d.gateway_ref,
      _order_no: d.order_no, _amount: d.amount, _currency: d.currency, _channel: d.channel ?? "", _fee: d.fee ?? (null as unknown as number),
      _raw: { id: ev.id, type: ev.type, order_no: d.order_no, amount: d.amount, currency: d.currency, channel: d.channel ?? null },
    });
    if (error) { console.error("order_payment_confirm failed", error.message); return { status: 500, body: { error: "processing_failed" } }; }
    return { status: 200, body: data as Record<string, unknown> };
  }
  const d = ev.data;
  const { data, error } = await supabaseAdmin.rpc("order_refund_result", {
    _gateway: a.key, _event_id: ev.id, _job: d.refund_job_id, _gateway_ref: d.gateway_ref, _amount: d.amount,
    _status: ev.type === "refund.succeeded" ? "succeeded" : "failed", _error: d.error ?? "",
  });
  if (error) { console.error("order_refund_result failed", error.message); return { status: 500, body: { error: "processing_failed" } }; }
  return { status: 200, body: data as Record<string, unknown> };
}

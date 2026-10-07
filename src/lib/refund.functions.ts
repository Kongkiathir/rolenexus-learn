import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Submit a refund job to the payment gateway. No gateway adapter is connected yet,
 * so the attempt is recorded honestly as failed and stays retryable. The final
 * "succeeded" state may only come from a verified gateway result, never from here.
 */
export const submitRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ jobId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("is_admin", { _uid: context.userId });
    if (!isAdmin) throw new Error("forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const configured = !!process.env["PAYMENT_SECRET_KEY"];
    const error = configured
      ? "Payment gateway adapter not implemented for the configured provider"
      : "Payment gateway not connected (DEMO) — waiting for gateway credentials";
    const { error: e } = await supabaseAdmin.rpc("refund_record_attempt", {
      _job: data.jobId, _status: "failed", _ref: "", _error: error, _actor: context.userId,
    });
    if (e) throw new Error(e.message);
    return { status: "failed" as const, error };
  });

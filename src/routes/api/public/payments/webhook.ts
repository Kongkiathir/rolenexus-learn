import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "crypto";
import { z } from "zod";

const bodySchema = z.object({
  reservation_id: z.string().uuid(),
  gateway_ref: z.string().min(1).max(200),
  amount: z.number().positive(),
  status: z.literal("paid"),
});

/**
 * Payment result callback. Disabled (503) until PAYMENT_WEBHOOK_SECRET is configured.
 * Late-payment policy is applied inside payment_confirm(); repeated deliveries are idempotent by gateway_ref.
 */
export const Route = createFileRoute("/api/public/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["PAYMENT_WEBHOOK_SECRET"];
        if (!secret) return new Response("Payment gateway not connected", { status: 503 });
        const raw = await request.text();
        const sig = Buffer.from(request.headers.get("x-signature") ?? "");
        const exp = Buffer.from(createHmac("sha256", secret).update(raw).digest("hex"));
        if (sig.length !== exp.length || !timingSafeEqual(sig, exp)) return new Response("Invalid signature", { status: 401 });
        let body: z.infer<typeof bodySchema>;
        try { body = bodySchema.parse(JSON.parse(raw)); } catch { return new Response("Invalid payload", { status: 400 }); }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await supabaseAdmin.rpc("payment_confirm", { _reservation: body.reservation_id, _gateway_ref: body.gateway_ref, _amount: body.amount });
        if (error) return new Response("Processing failed", { status: 500 });
        return Response.json({ outcome: data });
      },
    },
  },
});

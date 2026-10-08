import { createFileRoute } from "@tanstack/react-router";

/**
 * Gateway webhook for checkout orders. The only way an order becomes "paid":
 * signature verified here, amount + currency + idempotency checked in the database.
 * A browser redirect to a "success" page is never treated as proof of payment.
 */
export const Route = createFileRoute("/api/public/payments/orders/$gateway")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const raw = await request.text();
        if (raw.length > 64_000) return new Response("Payload too large", { status: 413 });
        const { processGatewayWebhook } = await import("@/lib/payment-gateway.server");
        const sig = request.headers.get("x-demo-signature") ?? request.headers.get("x-signature");
        const r = await processGatewayWebhook(params.gateway, raw, sig);
        return Response.json(r.body, { status: r.status });
      },
    },
  },
});

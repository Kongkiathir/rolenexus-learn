import { createFileRoute } from "@tanstack/react-router";
import { ingestSchema } from "@/lib/ops/ops-rules";
import { deliverAlerts, hashToken } from "@/lib/ops/ops.server";

/** Host agents push metrics, backup results and logs here with their own bearer token. */
export const Route = createFileRoute("/api/public/ops/ingest")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = request.headers.get("authorization") ?? "";
        const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
        if (!token.startsWith("rusops_") || token.length < 30) return Response.json({ error: "unauthorized" }, { status: 401 });
        const len = Number(request.headers.get("content-length") ?? 0);
        if (len > 1_000_000) return Response.json({ error: "too_large" }, { status: 413 });
        let body: unknown;
        try { body = await request.json(); } catch { return Response.json({ error: "invalid_json" }, { status: 400 }); }
        const parsed = ingestSchema.safeParse(body);
        if (!parsed.success) return Response.json({ error: "invalid_payload", issues: parsed.error.issues.slice(0, 5).map((i) => ({ path: i.path.join("."), message: i.message })) }, { status: 400 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: agent } = await supabaseAdmin.from("ops_agents").select("id").eq("token_hash", hashToken(token)).is("revoked_at", null).maybeSingle();
        if (!agent) return Response.json({ error: "unauthorized" }, { status: 401 });
        const { data, error } = await supabaseAdmin.rpc("ops_ingest", { _agent: agent.id, _p: parsed.data as never });
        if (error) return Response.json({ error: "ingest_failed" }, { status: 500 });
        const delivered = await deliverAlerts(supabaseAdmin).catch(() => ({ processed: 0 }));
        return Response.json({ ok: true, stored: data, alerts_processed: delivered.processed });
      },
    },
  },
});

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Push published official grades to the registrar API.
 * The job row is created by gb_export (authorises the caller); only this server code — with the
 * service role — may close it, and only with the real HTTP outcome. Without registrar credentials
 * the job is recorded as failed/not_connected: nothing is reported as sent.
 */
export const pushGradesToRegistrar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ runId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: exp, error } = await context.supabase.rpc("gb_export", { _run: data.runId, _kind: "registrar_push", _target: "registrar-api" });
    if (error) throw new Error(error.message);
    const { job_id, rows } = exp as { job_id: string; rows: unknown[] };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const finish = (status: "succeeded" | "failed" | "partial", ok: number, errors: unknown[]) =>
      supabaseAdmin.rpc("gb_finish_job" as never, { _job: job_id, _status: status, _ok: ok, _errors: errors } as never);

    const url = process.env["REGISTRAR_API_URL"];
    const key = process.env["REGISTRAR_API_KEY"];
    if (!url || !key) {
      await finish("failed", 0, [{ code: "not_connected", message: "REGISTRAR_API_URL / REGISTRAR_API_KEY not configured" }]);
      return { status: "failed" as const, reason: "not_connected" as const, jobId: job_id };
    }
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, "Idempotency-Key": job_id },
        body: JSON.stringify({ format: "rus-reg-v0", grades: rows }),
        signal: AbortSignal.timeout(20_000),
      });
      const text = (await res.text()).slice(0, 2000);
      if (!res.ok) {
        await finish("failed", 0, [{ code: "http_" + res.status, message: text }]);
        return { status: "failed" as const, reason: "http_" + res.status, jobId: job_id };
      }
      // Registrar response contract unknown: count accepted rows only if it reports them explicitly.
      let accepted: number | null = null;
      try { const j = JSON.parse(text); if (typeof j?.accepted === "number") accepted = j.accepted; } catch { /* non-JSON */ }
      const ok = accepted ?? rows.length;
      await finish(ok < rows.length ? "partial" : "succeeded", ok, accepted == null ? [{ code: "unverified_count", message: "registrar did not report accepted rows" }] : []);
      return { status: ok < rows.length ? ("partial" as const) : ("succeeded" as const), jobId: job_id, accepted: ok };
    } catch (e) {
      await finish("failed", 0, [{ code: "network", message: e instanceof Error ? e.message : String(e) }]);
      return { status: "failed" as const, reason: "network", jobId: job_id };
    }
  });

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { parseK6Summary } from "./ops-rules";

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("is_admin", { _uid: userId });
  if (error || !data) throw new Error("not_authorized");
}
async function admin() { return (await import("@/integrations/supabase/client.server")).supabaseAdmin; }

/** Create a host agent. The token is returned ONCE; only its hash is stored. */
export const createAgent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ name: z.string().trim().min(1).max(80), role: z.enum(["portal", "openedx", "database", "storage", "other"]) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { hashToken, newAgentToken } = await import("./ops.server");
    const token = newAgentToken();
    const db = await admin();
    const { data: row, error } = await db.from("ops_agents").insert({ name: data.name, role: data.role, token_hash: hashToken(token), token_hint: token.slice(-4), created_by: context.userId }).select("id").single();
    if (error) throw new Error("save_failed");
    await db.from("audit_logs").insert({ actor_id: context.userId, action: "INSERT", table_name: "ops_agents", record_id: row.id, new_data: { name: data.name, role: data.role } });
    return { id: row.id, token };
  });

export const revokeAgent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), reason: z.string().trim().min(3).max(500) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const db = await admin();
    const { error } = await db.from("ops_agents").update({ revoked_at: new Date().toISOString() }).eq("id", data.id).is("revoked_at", null);
    if (error) throw new Error("save_failed");
    await db.from("audit_logs").insert({ actor_id: context.userId, action: "UPDATE", table_name: "ops_agents", record_id: data.id, reason: data.reason, new_data: { revoked: true } });
    return { ok: true };
  });

/** Sends a real test alert through LINE (and email once a provider exists); status reflects the API answer. */
export const sendTestAlert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const db = await admin();
    const key = "test:" + Date.now();
    await db.from("ops_alerts").insert({ dedupe_key: key, kind: "test", severity: "warn", message: "ทดสอบการแจ้งเตือนจาก Operations Console" });
    await db.from("system_logs").insert({ source: "ops_console", level: "info", message: "Test alert requested", detail: { by: context.userId } });
    const { deliverAlerts } = await import("./ops.server");
    await deliverAlerts(db);
    const { data } = await db.from("ops_alerts").select("email_status, line_status, last_error").eq("dedupe_key", key).single();
    return data;
  });

export const retryAlerts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { deliverAlerts } = await import("./ops.server");
    return deliverAlerts(await admin());
  });

/** Store a REAL k6 run: numbers are parsed from the uploaded summary on the server; resources come from agent metrics in the run window. */
export const uploadLoadTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    summary: z.string().min(2).max(2_000_000),
    scenario: z.enum(["browse_catalog", "learn_lesson", "quiz_attempt", "mixed", "custom"]).optional(),
    target_users: z.number().int().min(1).max(100000).optional(),
    environment: z.string().trim().min(1).max(200),
    started_at: z.string().datetime({ offset: true }).optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    let raw: unknown;
    try { raw = JSON.parse(data.summary); } catch { throw new Error("invalid_summary"); }
    const p = parseK6Summary(raw);
    const scenario = p.scenario ?? data.scenario;
    const target = p.target_users ?? data.target_users;
    const started = p.started_at ?? data.started_at ?? null;
    if (!scenario || !target) throw new Error("invalid_input");
    const db = await admin();
    let cpu: number | null = null, mem: number | null = null;
    if (started && p.duration_s) {
      const end = new Date(Date.parse(started) + p.duration_s * 1000).toISOString();
      const { data: ms } = await db.from("ops_metrics").select("cpu_pct, mem_pct").gte("collected_at", started).lte("collected_at", end);
      if (ms?.length) {
        const c = ms.map((r: any) => r.cpu_pct).filter((x: any) => x != null), m = ms.map((r: any) => r.mem_pct).filter((x: any) => x != null);
        cpu = c.length ? Math.max(...c) : null; mem = m.length ? Math.max(...m) : null;
      }
    }
    const row = {
      scenario, target_users: target, environment: data.environment, tool: "k6", started_at: started,
      duration_s: p.duration_s, max_vus: p.max_vus, requests: p.requests, rps: p.rps, error_rate: p.error_rate,
      p50_ms: p.p50_ms, p95_ms: p.p95_ms, p99_ms: p.p99_ms, cpu_peak_pct: cpu, mem_peak_pct: mem,
      thresholds_passed: p.thresholds_passed, raw_summary: raw as never, uploaded_by: context.userId,
    };
    const { data: ins, error } = await db.from("load_test_runs").insert(row).select("id").single();
    if (error) throw new Error("save_failed");
    await db.from("audit_logs").insert({ actor_id: context.userId, action: "INSERT", table_name: "load_test_runs", record_id: ins.id, new_data: { scenario, target, requests: p.requests } });
    return { id: ins.id, resourcesFound: cpu != null || mem != null };
  });

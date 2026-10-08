// Pure rules for the operations console (unit tested). No telemetry is ever synthesised here.
import { z } from "zod";

export const TARGETS = { rtoMinutes: 240, rpoMinutes: 1440, backupRetentionDays: 30, logRetentionMinDays: 90 };
export const CONFIRMED_LOAD_TIERS = [100, 150, 300] as const;
export const PENDING_LOAD_TIER = 10000;

const pct = z.number().min(0).max(100).nullable().optional();
export const ingestSchema = z.object({
  agent_version: z.string().max(40).optional(),
  hostname: z.string().max(200).optional(),
  metrics: z.array(z.object({
    collected_at: z.string().datetime({ offset: true }),
    cpu_pct: pct, mem_pct: pct, disk_pct: pct,
    load1: z.number().min(0).max(10000).nullable().optional(),
    queue_depth: z.number().int().min(0).max(10_000_000).nullable().optional(),
    services: z.record(z.string().max(60), z.enum(["up", "down", "unknown"])).optional(),
  })).max(500).default([]),
  backups: z.array(z.object({
    id: z.string().min(1).max(120),
    target: z.enum(["portal_db", "openedx_mysql", "openedx_mongo", "media", "config", "other"]),
    status: z.enum(["running", "succeeded", "failed"]),
    started_at: z.string().datetime({ offset: true }),
    finished_at: z.string().datetime({ offset: true }).nullable().optional(),
    data_point_at: z.string().datetime({ offset: true }).nullable().optional(),
    size_bytes: z.number().int().min(0).nullable().optional(),
    checksum: z.string().max(200).nullable().optional(),
    location: z.string().max(500).nullable().optional(),
    error: z.string().max(2000).nullable().optional(),
  }).refine((b) => b.status !== "succeeded" || (!!b.finished_at && !!b.checksum && (b.size_bytes ?? 0) > 0), "succeeded backups need finished_at, checksum and size")).max(50).default([]),
  logs: z.array(z.object({
    id: z.string().max(120).optional(),
    at: z.string().datetime({ offset: true }).optional(),
    source: z.string().min(1).max(60).optional(),
    level: z.enum(["debug", "info", "warn", "error", "critical"]),
    message: z.string().min(1).max(4000),
    detail: z.record(z.string(), z.unknown()).optional(),
  })).max(500).default([]),
});
export type IngestPayload = z.infer<typeof ingestSchema>;

export type Health = "ok" | "warn" | "critical" | "unknown";
export interface MetricRow { collected_at: string; cpu_pct: number | null; mem_pct: number | null; disk_pct: number | null; queue_depth: number | null }
export interface Thresholds { cpu_alert_pct: number; mem_alert_pct: number; disk_alert_pct: number; queue_alert: number; stale_minutes: number }

/** Unknown when there is no recent sample — never guessed. */
export function agentHealth(latest: MetricRow | null, t: Thresholds, now = Date.now()): Health {
  if (!latest) return "unknown";
  if (now - Date.parse(latest.collected_at) > t.stale_minutes * 3 * 60_000) return "unknown";
  if ((latest.disk_pct ?? 0) >= t.disk_alert_pct) return "critical";
  if ((latest.cpu_pct ?? 0) >= t.cpu_alert_pct || (latest.mem_pct ?? 0) >= t.mem_alert_pct || (latest.queue_depth ?? 0) >= t.queue_alert) return "warn";
  if (latest.cpu_pct == null && latest.mem_pct == null && latest.disk_pct == null) return "unknown";
  return "ok";
}

export interface BackupRow { target: string; status: string; started_at: string; data_point_at: string | null; finished_at: string | null }
/** Per target: last successful backup and whether the RPO target is currently met. */
export function backupCompliance(rows: BackupRow[], rpoMinutes: number, now = Date.now()) {
  const out: Record<string, { lastSuccess: string | null; rpoMet: boolean | null; ageMinutes: number | null; failures24h: number }> = {};
  for (const r of rows) {
    const o = (out[r.target] ??= { lastSuccess: null, rpoMet: null, ageMinutes: null, failures24h: 0 });
    if (r.status === "failed" && now - Date.parse(r.started_at) < 86400_000) o.failures24h++;
    if (r.status !== "succeeded") continue;
    const p = r.data_point_at ?? r.started_at;
    if (!o.lastSuccess || p > o.lastSuccess) o.lastSuccess = p;
  }
  for (const o of Object.values(out)) {
    if (!o.lastSuccess) { o.rpoMet = false; continue; }
    o.ageMinutes = Math.round((now - Date.parse(o.lastSuccess)) / 60_000);
    o.rpoMet = o.ageMinutes <= rpoMinutes;
  }
  return out;
}

export function drillVerdict(d: { rto_minutes: number | null; rpo_minutes: number | null; result: string }, rto = TARGETS.rtoMinutes, rpo = TARGETS.rpoMinutes) {
  return {
    rtoMet: d.rto_minutes == null ? null : d.rto_minutes <= rto,
    rpoMet: d.rpo_minutes == null ? null : d.rpo_minutes <= rpo,
    ok: d.result === "passed" && d.rto_minutes != null && d.rto_minutes <= rto && d.rpo_minutes != null && d.rpo_minutes <= rpo,
  };
}

/** Parse a k6 summary (handleSummary JSON or --summary-export). Rejects anything without real request counts. */
export function parseK6Summary(raw: unknown) {
  const s = raw as any;
  const m = s?.metrics;
  if (!m || typeof m !== "object") throw new Error("invalid_summary");
  const v = (name: string) => m[name]?.values ?? m[name]; // handleSummary uses .values; summary-export is flat
  const dur = v("http_req_duration"), reqs = v("http_reqs"), failed = v("http_req_failed"), vus = v("vus_max");
  const count = Number(reqs?.count);
  if (!Number.isFinite(count) || count <= 0) throw new Error("invalid_summary");
  const num = (x: unknown) => (x == null || !Number.isFinite(Number(x)) ? null : Number(x));
  const thresholds = Object.values(m).flatMap((x: any) => Object.values(x?.thresholds ?? {})).map((t: any) => (typeof t === "boolean" ? !t : t?.ok));
  const meta = s.rusedx ?? {};
  return {
    requests: count,
    rps: num(reqs?.rate),
    error_rate: num(failed?.rate ?? failed?.value),
    p50_ms: num(dur?.med ?? dur?.["p(50)"]),
    p95_ms: num(dur?.["p(95)"]),
    p99_ms: num(dur?.["p(99)"]),
    max_vus: num(vus?.max ?? vus?.value),
    duration_s: num(s.state?.testRunDurationMs) != null ? Number(s.state.testRunDurationMs) / 1000 : num(meta.duration_s),
    thresholds_passed: thresholds.length ? thresholds.every((x) => x === true) : null,
    started_at: typeof meta.started_at === "string" ? meta.started_at : null,
    scenario: typeof meta.scenario === "string" ? meta.scenario : null,
    target_users: num(meta.target_users),
  };
}

export const loadTier = (users: number) => (users <= 300 ? "confirmed" : "pending_confirmation");

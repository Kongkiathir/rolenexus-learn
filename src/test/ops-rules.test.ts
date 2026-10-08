import { describe, expect, it } from "vitest";
import { agentHealth, backupCompliance, drillVerdict, ingestSchema, loadTier, parseK6Summary } from "@/lib/ops/ops-rules";

const T = { cpu_alert_pct: 90, mem_alert_pct: 90, disk_alert_pct: 85, queue_alert: 500, stale_minutes: 5 };
const now = Date.parse("2026-10-08T05:00:00Z");
const row = (o: object, ageMin = 1) => ({ collected_at: new Date(now - ageMin * 60_000).toISOString(), cpu_pct: 20, mem_pct: 30, disk_pct: 40, queue_depth: 0, ...o });

describe("ops rules", () => {
  it("no telemetry or stale telemetry is unknown, never ok", () => {
    expect(agentHealth(null, T, now)).toBe("unknown");
    expect(agentHealth(row({}, 16), T, now)).toBe("unknown");
    expect(agentHealth(row({ cpu_pct: null, mem_pct: null, disk_pct: null }), T, now)).toBe("unknown");
    expect(agentHealth(row({}), T, now)).toBe("ok");
  });
  it("thresholds: disk 85% critical, cpu 90% warn", () => {
    expect(agentHealth(row({ disk_pct: 85 }), T, now)).toBe("critical");
    expect(agentHealth(row({ cpu_pct: 90 }), T, now)).toBe("warn");
    expect(agentHealth(row({ queue_depth: 500 }), T, now)).toBe("warn");
  });
  it("RPO 24 h: last good backup 25 h ago fails, 23 h passes; failures don't count", () => {
    const b = (target: string, status: string, h: number) => ({ target, status, started_at: new Date(now - h * 3600_000).toISOString(), data_point_at: null, finished_at: null });
    const c = backupCompliance([b("db", "succeeded", 25), b("db", "failed", 1), b("media", "succeeded", 23), b("mongo", "failed", 2)], 1440, now);
    expect(c["db"]).toMatchObject({ rpoMet: false, failures24h: 1 });
    expect(c["media"]!.rpoMet).toBe(true);
    expect(c["mongo"]).toMatchObject({ rpoMet: false, lastSuccess: null });
  });
  it("restore drill passes only with RTO ≤ 240 and RPO ≤ 1440 minutes", () => {
    expect(drillVerdict({ rto_minutes: 240, rpo_minutes: 1440, result: "passed" }).ok).toBe(true);
    expect(drillVerdict({ rto_minutes: 241, rpo_minutes: 60, result: "passed" }).ok).toBe(false);
    expect(drillVerdict({ rto_minutes: 60, rpo_minutes: 1441, result: "passed" }).ok).toBe(false);
    expect(drillVerdict({ rto_minutes: 60, rpo_minutes: null, result: "passed" }).ok).toBe(false);
    expect(drillVerdict({ rto_minutes: 60, rpo_minutes: 60, result: "failed" }).ok).toBe(false);
  });
  it("load tiers: up to 300 confirmed, 10,000 pending confirmation", () => {
    for (const n of [100, 150, 300]) expect(loadTier(n)).toBe("confirmed");
    expect(loadTier(10000)).toBe("pending_confirmation");
  });
  it("parses real k6 summaries and rejects ones without requests", () => {
    const s = { state: { testRunDurationMs: 900000 }, rusedx: { scenario: "mixed", target_users: 150, started_at: "2026-10-08T01:00:00Z" },
      metrics: { http_reqs: { values: { count: 12000, rate: 13.3 } }, http_req_failed: { values: { rate: 0.004 } }, vus_max: { values: { max: 150 } },
        http_req_duration: { values: { med: 120, "p(95)": 480, "p(99)": 900 }, thresholds: { "p(95)<2000": { ok: true } } } } };
    expect(parseK6Summary(s)).toMatchObject({ requests: 12000, p95_ms: 480, p99_ms: 900, error_rate: 0.004, max_vus: 150, duration_s: 900, target_users: 150, thresholds_passed: true });
    expect(() => parseK6Summary({ metrics: { http_reqs: { values: { count: 0 } } } })).toThrow("invalid_summary");
    expect(() => parseK6Summary({})).toThrow("invalid_summary");
  });
  it("a succeeded backup must carry checksum, size and finish time", () => {
    const base = { id: "x", target: "portal_db", status: "succeeded", started_at: "2026-10-08T01:00:00Z" };
    expect(ingestSchema.safeParse({ backups: [base] }).success).toBe(false);
    expect(ingestSchema.safeParse({ backups: [{ ...base, finished_at: "2026-10-08T01:10:00Z", checksum: "sha256:ab", size_bytes: 10 }] }).success).toBe(true);
    expect(ingestSchema.safeParse({ metrics: [{ collected_at: "2026-10-08T01:00:00Z", cpu_pct: 120 }] }).success).toBe(false);
  });
});

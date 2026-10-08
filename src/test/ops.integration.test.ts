// @vitest-environment node
/** Live tests for module 14 against the database and the running ingest endpoint (dev server). Cleans up afterwards. */
import { createHash, randomBytes } from "crypto";
import { execFileSync } from "child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env["SUPABASE_URL"];
const ANON = process.env["SUPABASE_PUBLISHABLE_KEY"];
const SERVICE = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const APP = process.env["APP_URL"] ?? "http://localhost:8080";
const run = !!(URL && ANON && SERVICE);

function keyFetch(key: string): typeof fetch {
  return (input, init) => {
    const h = new Headers(init?.headers);
    if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
}
const mk = (key: string) => createClient(URL!, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: keyFetch(key) } });

describe.skipIf(!run)("operations console (live)", () => {
  const admin = run ? mk(SERVICE!) : (null as unknown as SupabaseClient);
  const tag = String(Date.now()).slice(-7);
  const pw = "Test-" + crypto.randomUUID();
  const users: string[] = [];
  let learner: SupabaseClient, sysadmin: SupabaseClient, sysadminId = "";
  const token = "rusops_" + randomBytes(32).toString("base64url");
  let agentId = "";
  const ingest = (body: unknown, tok = token) => fetch(`${APP}/api/public/ops/ingest`, { method: "POST", headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });

  async function user(name: string, isAdmin: boolean) {
    const email = `test-ops-${name}-${tag}@test.invalid`;
    const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
    if (error) throw error;
    users.push(data.user.id);
    await admin.from("profiles").update({ status: "active", is_demo: true }).eq("id", data.user.id);
    await admin.from("user_roles").delete().eq("user_id", data.user.id);
    if (isAdmin) await admin.from("user_roles").insert({ user_id: data.user.id, role: "admin" } as never);
    const c = mk(ANON!); const { error: se } = await c.auth.signInWithPassword({ email, password: pw }); if (se) throw se;
    return { c, id: data.user.id };
  }

  beforeAll(async () => {
    learner = (await user("l", false)).c;
    const a = await user("a", true); sysadmin = a.c; sysadminId = a.id;
    const { data, error } = await admin.from("ops_agents").insert({ name: `test-agent-${tag}`, role: "other", token_hash: createHash("sha256").update(token).digest("hex"), token_hint: token.slice(-4) }).select("id").single();
    if (error) throw error;
    agentId = data.id;
  }, 120_000);

  afterAll(async () => {
    await admin.from("restore_drills").delete().eq("performed_by", sysadminId);
    await admin.from("ops_alerts").delete().eq("agent_id", agentId);
    await admin.from("ops_alerts").delete().like("dedupe_key", "rpo:test_%");
    await admin.from("system_logs").delete().eq("agent_id", agentId);
    await admin.from("system_logs").delete().eq("source", "restore_drill").contains("detail", { by: sysadminId });
    await admin.from("backup_jobs").delete().eq("agent_id", agentId);
    await admin.from("ops_agents").delete().eq("id", agentId);
    const { data: objs } = await admin.storage.from("ops-evidence").list(`drills/${sysadminId}`);
    if (objs?.length) await admin.storage.from("ops-evidence").remove(objs.map((o) => `drills/${sysadminId}/${o.name}`));
    for (const id of users) await admin.auth.admin.deleteUser(id);
  }, 120_000);

  it("rejects missing, wrong and malformed requests", async () => {
    expect((await ingest({ metrics: [] }, "")).status).toBe(401);
    expect((await ingest({ metrics: [] }, "rusops_" + "x".repeat(40))).status).toBe(401);
    expect((await ingest({ metrics: [{ collected_at: "nope", cpu_pct: 500 }] })).status).toBe(400);
  });

  it("the real agent script reports this machine's CPU/RAM/disk", () => {
    const out = execFileSync("bash", ["public/ops/rusedx-agent.sh", "sample"], { env: { ...process.env, RUSEDX_URL: APP, RUSEDX_TOKEN: token }, encoding: "utf8", timeout: 30_000 });
    expect(JSON.parse(out).stored.metrics).toBe(1);
  }, 40_000);

  it("stores a sample once even if resent, and opens a disk alert at 85%", async () => {
    const t = new Date().toISOString();
    const body = { metrics: [{ collected_at: t, cpu_pct: 10, mem_pct: 20, disk_pct: 91, queue_depth: 3 }], logs: [{ id: "test:1", level: "warn", source: "test", message: "disk filling" }] };
    expect((await (await ingest(body)).json()).stored.metrics).toBe(1);
    expect((await (await ingest(body)).json()).stored.metrics).toBe(0);
    expect((await admin.from("ops_metrics").select("id").eq("agent_id", agentId).eq("collected_at", t)).data).toHaveLength(1);
    const al = (await admin.from("ops_alerts").select("kind, line_status, email_status").eq("dedupe_key", `disk:${agentId}`).single()).data!;
    expect(al.kind).toBe("disk");
    // no LINE token / email provider here → honestly "not_configured", never "sent"
    expect([al.line_status, al.email_status]).toEqual(["not_configured", "not_configured"]);
  });

  it("backups: success needs checksum; failure raises an alert; the agent script reports a real backup", async () => {
    const id = `test-${tag}`;
    expect((await ingest({ backups: [{ id, target: "other", status: "succeeded", started_at: new Date().toISOString() }] })).status).toBe(400);
    await ingest({ backups: [{ id: id + "f", target: "other", status: "failed", started_at: new Date().toISOString(), finished_at: new Date().toISOString(), error: "disk full" }] });
    expect((await admin.from("ops_alerts").select("kind").like("dedupe_key", "bfail:%").eq("agent_id", agentId)).data!.length).toBe(1);
    const file = `/tmp/rusedx-test-backup-${tag}.txt`;
    execFileSync("bash", ["public/ops/rusedx-agent.sh", "backup", "other", file, "--", "sh", "-c", `echo hello > ${file}`], { env: { ...process.env, RUSEDX_URL: APP, RUSEDX_TOKEN: token }, timeout: 60_000 });
    const ok = (await admin.from("backup_jobs").select("status, size_bytes, checksum").eq("agent_id", agentId).eq("status", "succeeded")).data!;
    expect(ok).toHaveLength(1);
    expect(ok[0]!.size_bytes).toBe(6);
    expect(ok[0]!.checksum).toMatch(/^sha256:[0-9a-f]{64}$/);
  }, 90_000);

  it("learners can't read ops data or record drills; admins can read", async () => {
    expect((await learner.from("ops_metrics").select("id").eq("agent_id", agentId)).data).toEqual([]);
    expect((await learner.from("system_logs").select("id").limit(1)).data).toEqual([]);
    expect((await learner.from("ops_agents").select("token_hash").limit(1)).data).toEqual([]);
    expect((await sysadmin.from("ops_metrics").select("id").eq("agent_id", agentId)).data!.length).toBeGreaterThan(0);
    const r = await learner.rpc("record_restore_drill", { _backup: null as never, _target: "x", _env: "e", _started: new Date().toISOString(), _finished: new Date().toISOString(), _incident: new Date().toISOString(), _result: "passed", _verification: "row counts match", _evidence: ["drills/x/y"] });
    expect(r.error?.message).toContain("not_authorized");
    expect((await learner.from("ops_settings").update({ log_retention_days: 100 }).eq("id", true).select()).data ?? []).toEqual([]);
  });

  it("restore drill needs evidence; RTO/RPO computed from times and the linked backup", async () => {
    const b = (await admin.from("backup_jobs").select("id").eq("agent_id", agentId).eq("status", "succeeded").single()).data!;
    const base = Date.now() - 86400_000; // drill rehearses a backup taken yesterday
    await admin.from("backup_jobs").update({ data_point_at: new Date(base).toISOString() }).eq("id", b.id);
    const args = { _backup: b.id, _target: "other", _env: "staging-restore", _incident: new Date(base + 60 * 60_000).toISOString(), _started: new Date(base + 70 * 60_000).toISOString(), _finished: new Date(base + 70 * 60_000 + 95 * 60_000).toISOString(), _result: "passed", _verification: "checked file content and size" };
    expect((await sysadmin.rpc("record_restore_drill", { ...args, _evidence: [] })).error?.message).toContain("evidence_required");
    expect((await sysadmin.rpc("record_restore_drill", { ...args, _evidence: ["drills/someone-else/x.png"] })).error?.message).toContain("not_authorized");
    const path = `drills/${sysadminId}/proof-${tag}.txt`;
    expect((await sysadmin.storage.from("ops-evidence").upload(path, new Blob(["restore log"]))).error).toBeNull();
    expect((await learner.storage.from("ops-evidence").download(path)).error).not.toBeNull();
    const ok = await sysadmin.rpc("record_restore_drill", { ...args, _evidence: [path] });
    expect(ok.error).toBeNull();
    const d = (await admin.from("restore_drills").select("rto_minutes, rpo_minutes").eq("id", ok.data as string).single()).data!;
    expect(d).toEqual({ rto_minutes: 95, rpo_minutes: 60 });
  });

  it("system logs cannot be edited or deleted within retention (180 days default, min 90)", async () => {
    const days = (await admin.from("ops_settings").select("log_retention_days").single()).data!.log_retention_days;
    const at = new Date(Date.now() - days * 86400_000 + 20_000).toISOString(); // 20 s inside the window
    const { data } = await admin.from("system_logs").insert({ source: "test", level: "info", message: "retention probe", created_at: at }).select("id").single();
    expect((await admin.from("system_logs").update({ message: "x" }).eq("id", data!.id)).error?.message).toContain("immutable");
    expect((await admin.from("system_logs").delete().eq("id", data!.id)).error?.message).toContain("retention_hold");
    expect((await admin.from("ops_settings").update({ log_retention_days: 30 }).eq("id", true)).error).not.toBeNull();
    await new Promise((r) => setTimeout(r, 25_000)); // now past the window -> deletable
    expect((await admin.from("system_logs").delete().eq("id", data!.id)).error).toBeNull();
  }, 60_000);

  it("revoked agents are refused", async () => {
    await admin.from("ops_agents").update({ revoked_at: new Date().toISOString() }).eq("id", agentId);
    expect((await ingest({ metrics: [] })).status).toBe(401);
  });
});

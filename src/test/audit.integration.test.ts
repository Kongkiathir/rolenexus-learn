// @vitest-environment node
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.SUPABASE_URL;
const anon = process.env.SUPABASE_PUBLISHABLE_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const run = !!(url && anon && service);
function client(key: string) {
  return createClient(url!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
      headers.set("apikey", key);
      return fetch(input, { ...init, headers });
    } },
  });
}

describe.skipIf(!run)("test-account audit (live)", () => {
  const db = run ? client(service!) : null as unknown as SupabaseClient;
  const users: string[] = [];
  let admin: SupabaseClient, learner: SupabaseClient;
  let adminId: string, learnerId: string;
  const tag = crypto.randomUUID();
  const password = `Audit!${crypto.randomUUID()}`;
  let mutationId: number;
  beforeAll(async () => {
    for (const role of ["admin", "learner"] as const) {
      const email = `test-audit-${role}-${tag}@test.invalid`;
      const created = await db.auth.admin.createUser({ email, password, email_confirm: true });
      if (created.error) throw created.error;
      const id = created.data.user.id;
      users.push(id);
      const profile = await db.from("profiles").update({ status: "active", is_demo: true, full_name: `Audit ${role} ${tag}` }).eq("id", id);
      if (profile.error) throw profile.error;
      await db.from("user_roles").delete().eq("user_id", id);
      if (role === "admin") {
        const granted = await db.from("user_roles").insert({ user_id: id, role: "admin" });
        if (granted.error) throw granted.error;
      }
      const c = client(anon!);
      const signed = await c.auth.signInWithPassword({ email, password });
      if (signed.error) throw signed.error;
      if (role === "admin") { admin = c; adminId = id; }
      else { learner = c; learnerId = id; }
    }
  }, 60_000);
  afterAll(async () => {
    for (const id of users) {
      const removed = await db.auth.admin.deleteUser(id);
      if (removed.error) throw removed.error;
    }
    // Append-only audit evidence is intentionally retained after fixture cleanup.
  }, 60_000);

  it("persists successful sign-in without a browser report and never stores session tokens", async () => {
    const logs = await admin.from("audit_logs").select("*").eq("actor_id", learnerId).eq("action", "SIGN_IN");
    expect(logs.error).toBeNull();
    expect(logs.data).toHaveLength(1);
    expect(logs.data![0].actor_is_test).toBe(true);
    expect(logs.data![0].source_event_id).toBe(`auth-session:${logs.data![0].record_id}`);
    expect(logs.data![0].new_data).toMatchObject({ method: "verified_auth_session" });
    expect(JSON.stringify(logs.data![0].new_data)).not.toMatch(/access_token|refresh_token|password/);
  });
  it("session import is idempotent and ordinary users cannot read or impersonate other actors", async () => {
    expect((await learner.rpc("capture_test_signins")).error).toBeNull();
    expect((await learner.rpc("capture_test_signins")).data).toBe(0);
    expect((await admin.rpc("capture_test_signins")).error).toBeNull();
    const rows = await admin.from("audit_logs").select("id").in("actor_id", users).eq("action", "SIGN_IN");
    expect(rows.data).toHaveLength(2);
    expect((await learner.from("audit_logs").select("id")).data).toEqual([]);
    expect((await client(anon!).rpc("capture_test_signins")).error).not.toBeNull();
    expect((await learner.from("audit_logs").insert({ actor_id: adminId, action: "SIGN_IN", table_name: "fake" })).error).not.toBeNull();
  });
  it("records one attributed before/after event for an existing audited table", async () => {
    const full_name = `Updated ${tag}`;
    const update = await learner.from("profiles").update({ full_name }).eq("id", learnerId);
    expect(update.error).toBeNull();
    const logs = await admin.from("audit_logs").select("*").eq("actor_id", learnerId).eq("table_name", "profiles").eq("action", "UPDATE");
    expect(logs.data).toHaveLength(1);
    const row = logs.data![0];
    mutationId = row.id;
    expect(row.actor_is_test).toBe(true);
    expect(row.actor_label).toBe(full_name);
    expect(row.old_data).toMatchObject({ full_name: `Audit learner ${tag}` });
    expect(row.new_data).toMatchObject({ full_name });
  });
  it("covers previously unaudited writes and recursively redacts secrets and answers", async () => {
    const safe = await db.rpc("audit_safe_data", { v: { password: "not-real", nested: [{ answer_key: "A", token_hash: "not-real", label: "visible" }] } });
    expect(safe.error).toBeNull();
    expect(safe.data).toEqual({ password: "[REDACTED]", nested: [{ answer_key: "[REDACTED]", token_hash: "[REDACTED]", label: "visible" }] });
    // profiles INSERT was not covered by the original UPDATE-only audit trigger;
    // user_roles UPDATE likewise now has a test-only trigger (coverage tested below).
    const role = await admin.from("user_roles").select("id").eq("user_id", adminId).single();
    expect(role.error).toBeNull();
    const update = await admin.from("user_roles").update({ role: "admin" }).eq("id", role.data!.id);
    expect(update.error).toBeNull();
    const logs = await admin.from("audit_logs").select("*").eq("actor_id", adminId).eq("table_name", "user_roles").eq("action", "UPDATE");
    expect(logs.data).toHaveLength(1);
    expect(logs.data![0].actor_is_test).toBe(true);
  });
  it("denies history editing/deletion even with service-role credentials", async () => {
    expect((await db.from("audit_logs").update({ action: "FORGED" }).eq("id", mutationId)).error).not.toBeNull();
    expect((await db.from("audit_logs").delete().eq("id", mutationId)).error).not.toBeNull();
    const log = await admin.from("audit_logs").select("action").eq("id", mutationId).single();
    expect(log.data?.action).toBe("UPDATE");
  });
});
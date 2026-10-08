// @vitest-environment node
/** Live tests for module 12 (certificates & badges). Throw-away users (test-ce-*@test.invalid) and TEST rows removed afterwards. */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env["SUPABASE_URL"];
const ANON = process.env["SUPABASE_PUBLISHABLE_KEY"];
const SERVICE = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const run = !!(URL && ANON && SERVICE);
const ENG = "11111111-0000-0000-0000-000000000001";
const BUS = "11111111-0000-0000-0000-000000000002";

function keyFetch(key: string): typeof fetch {
  return (input, init) => {
    const h = new Headers(init?.headers);
    if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
}
const mk = (key: string) => createClient(URL!, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: keyFetch(key) } });
type U = { id: string; c: SupabaseClient };

describe.skipIf(!run)("certificates & badges (live)", () => {
  const admin = run ? mk(SERVICE!) : (null as unknown as SupabaseClient);
  const anon = run ? mk(ANON!) : (null as unknown as SupabaseClient);
  const tag = String(Date.now()).slice(-7);
  const pw = "Test-" + crypto.randomUUID();
  const made: string[] = [];
  const runs: string[] = [];
  const courses: string[] = [];
  const programs: string[] = [];
  let fad: U, bus: U, a: U, b: U, out: U;
  let A = "", C = "", P = "", M = "";

  async function makeUser(name: string, roles: Array<Record<string, string>>, fullName = `ผู้ทดสอบ ${name}`): Promise<U> {
    const email = `test-ce-${name}-${tag}@test.invalid`;
    const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
    if (error) throw error;
    made.push(data.user.id);
    await admin.from("profiles").update({ status: "active", is_demo: true, full_name: fullName }).eq("id", data.user.id);
    await admin.from("user_roles").delete().eq("user_id", data.user.id);
    if (roles.length) await admin.from("user_roles").insert(roles.map((r) => ({ user_id: data.user.id, ...r }) as any));
    const cl = mk(ANON!);
    const { error: se } = await cl.auth.signInWithPassword({ email, password: pw });
    if (se) throw se;
    return { id: data.user.id, c: cl };
  }
  async function courseWithGrades(code: string, published: boolean, grades: Array<[string, string]>) {
    const c = await admin.from("courses").insert({ faculty_id: ENG, code, title_th: `วิชา ${code}`, title_en: `Course ${code}`, is_demo: true } as any).select("id").single();
    if (c.error) throw c.error;
    courses.push(c.data.id);
    const r = await admin.from("course_runs").insert({ course_id: c.data.id, term: "1/2704", starts_on: "2026-01-01", ends_on: "2026-06-30", status: "open", access: "free", price: 0, is_demo: true } as any).select("id").single();
    if (r.error) throw r.error;
    runs.push(r.data.id);
    const g = await admin.from("gradebooks").insert({ run_id: r.data.id, status: published ? "published" : "certified" } as any);
    if (g.error) throw g.error;
    for (const [uid, letter] of grades) {
      const e = await admin.from("official_grades").insert({ run_id: r.data.id, user_id: uid, version: 1, total: letter === "F" ? 30 : 75, letter } as any);
      if (e.error) throw e.error;
    }
    return c.data.id as string;
  }

  beforeAll(async () => {
    fad = await makeUser("fad", [{ role: "faculty_admin", faculty_id: ENG }]);
    bus = await makeUser("bus", [{ role: "faculty_admin", faculty_id: BUS }]);
    a = await makeUser("a", []); b = await makeUser("b", []); out = await makeUser("out", []);
    A = await courseWithGrades(`T${tag}CA`, true, [[a.id, "B+"], [b.id, "F"]]);
    C = await courseWithGrades(`T${tag}CC`, false, [[a.id, "A"]]);
    for (const [kind, code] of [["course_set", `T${tag}PS`], ["micro_module", `T${tag}PM`]] as const) {
      const p = await admin.from("programs").insert({ faculty_id: ENG, code, title_th: `ชุด ${code}`, kind, is_published: true, min_electives: 0, is_demo: true } as any).select("id").single();
      if (p.error) throw p.error;
      programs.push(p.data.id);
      await admin.from("program_courses").insert({ program_id: p.data.id, course_id: A, requirement: "required", position: 1 } as any);
    }
    [P, M] = programs as [string, string];
  }, 180_000);

  afterAll(async () => {
    for (const id of made) {
      await admin.from("credential_collections").delete().eq("user_id", id);
      const certs = (await admin.from("certificates").select("id").eq("user_id", id)).data ?? [];
      await admin.from("certificates").update({ superseded_by: null, replaces: null } as any).in("id", certs.map((c) => c.id));
      await admin.from("certificates").delete().eq("user_id", id);
    }
    await admin.from("certificate_templates").delete().like("name", `T${tag}%`);
    for (const p of programs) { await admin.from("program_courses").delete().eq("program_id", p); await admin.from("programs").delete().eq("id", p); }
    for (const r of runs) { await admin.from("official_grades").delete().eq("run_id", r); await admin.from("gradebooks").delete().eq("run_id", r); await admin.from("course_runs").delete().eq("id", r); }
    for (const c of courses) await admin.from("courses").delete().eq("id", c);
    await admin.from("certificate_counters").delete().like("prefix", `T${tag.slice(-4)}%`);
    for (const id of made) await admin.auth.admin.deleteUser(id);
  }, 180_000);

  const issue = (u: U, user: string, kind: string, ref: string) => u.c.rpc("issue_certificate", { _user: user, _kind: kind, _ref: ref });
  const prefix = () => `T${tag.slice(-4)}`;

  it("templates: no template blocks issuance; only the faculty's admins may create one", async () => {
    expect((await issue(a, a.id, "course_certificate", A)).error?.message).toContain("no_template");
    const tpl = { kind: "course_certificate", faculty_id: ENG, name: `T${tag} course`, number_prefix: prefix(), signers: [{ name: "ผศ.ดร.ทดสอบ", position: "คณบดี", signature_path: null }] };
    expect((await bus.c.from("certificate_templates").insert(tpl as any)).error).not.toBeNull();
    expect((await a.c.from("certificate_templates").insert(tpl as any)).error).not.toBeNull();
    expect((await fad.c.from("certificate_templates").insert({ ...tpl, course_id: A, program_id: P } as any)).error).not.toBeNull();
    expect((await fad.c.from("certificate_templates").insert({ ...tpl, signers: [{ name: "", position: "" }] } as any)).error?.message).toContain("invalid_signers");
    expect((await fad.c.from("certificate_templates").insert(tpl as any)).error).toBeNull();
    expect((await fad.c.from("certificate_templates").insert({ kind: "micro_badge", faculty_id: ENG, program_id: M, name: `T${tag} badge`, number_prefix: prefix() } as any)).error).toBeNull();
    expect((await fad.c.from("certificate_templates").insert({ kind: "program_certificate", faculty_id: ENG, program_id: M, name: `T${tag} wrong`, number_prefix: prefix() } as any)).error?.message).toContain("micro_module_needs_badge");
    expect((await fad.c.from("certificate_templates").insert({ kind: "program_certificate", faculty_id: ENG, name: `T${tag} program`, number_prefix: prefix() } as any)).error).toBeNull();
  });

  it("eligibility comes only from published passing grades; issuance is never duplicated", async () => {
    const r1 = await issue(a, a.id, "course_certificate", A);
    expect(r1.error).toBeNull();
    expect((r1.data as any).duplicate).toBe(false);
    const r2 = await issue(a, a.id, "course_certificate", A);
    expect(r2.data).toEqual({ id: (r1.data as any).id, duplicate: true });
    const staff = await issue(fad, a.id, "course_certificate", A);
    expect((staff.data as any).id).toBe((r1.data as any).id);
    expect((await issue(b, b.id, "course_certificate", A)).error?.message).toContain("not_eligible");
    expect((await issue(a, a.id, "course_certificate", C)).error?.message).toContain("not_eligible");
    expect((await issue(a, b.id, "course_certificate", A)).error?.message).toContain("not_authorized");
    expect((await issue(bus, a.id, "course_certificate", A)).error?.message).toContain("not_authorized");
    const cert = (await a.c.from("certificates").select("serial, recipient_name, status").eq("id", (r1.data as any).id).single()).data!;
    expect(cert.serial).toMatch(new RegExp(`^${prefix()}-DEMO-\\d{4}-\\d{6}$`));
    expect(cert.recipient_name).toBe("ผู้ทดสอบ a");
  });

  it("concurrent claims produce exactly one valid certificate", async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => issue(a, a.id, "program_certificate", P)));
    expect(results.every((r) => !r.error)).toBe(true);
    expect(new Set(results.map((r) => (r.data as any).id)).size).toBe(1);
    expect((await admin.from("certificates").select("id").eq("user_id", a.id).eq("ref_id", P).eq("status", "valid")).data).toHaveLength(1);
  });

  it("course certificate, program certificate and micro badge are separate kinds", async () => {
    expect((await issue(a, a.id, "program_certificate", M)).error?.message).toContain("micro_module_needs_badge");
    expect((await issue(a, a.id, "micro_badge", M)).error).toBeNull();
    const kinds = ((await a.c.from("certificates").select("kind").eq("user_id", a.id)).data ?? []).map((x) => x.kind).sort();
    expect(kinds).toEqual(["course_certificate", "micro_badge", "program_certificate"]);
  });

  it("certificates cannot be edited directly or read by others", async () => {
    const id = (await admin.from("certificates").select("id").eq("user_id", a.id).eq("ref_id", A).single()).data!.id;
    await a.c.from("certificates").update({ recipient_name: "แก้ชื่อ", status: "valid" } as any).eq("id", id);
    expect((await admin.from("certificates").select("recipient_name").eq("id", id).single()).data!.recipient_name).toBe("ผู้ทดสอบ a");
    expect((await out.c.from("certificates").select("id").eq("id", id)).data).toHaveLength(0);
    expect((await bus.c.from("certificates").select("id").eq("id", id)).data).toHaveLength(0);
  });

  it("public verification shows minimum data and no email or ids", async () => {
    const c = (await admin.from("certificates").select("verify_code, serial").eq("user_id", a.id).eq("ref_id", A).single()).data!;
    const v = (await anon.rpc("verify_certificate", { _code: c.verify_code })).data as Record<string, unknown>;
    expect(v).toMatchObject({ found: true, status: "valid", serial: c.serial, recipient: "ผู้ทดสอบ a", digital_signature: "not_supported" });
    const json = JSON.stringify(v);
    expect(json).not.toContain("@test.invalid");
    expect(json).not.toContain(a.id);
    expect(Object.keys(v)).not.toContain("user_id");
    expect((await anon.rpc("verify_certificate", { _code: "0".repeat(40) })).data).toEqual({ found: false });
    expect((await anon.rpc("verify_certificate", { _code: "' or 1=1 --" })).data).toEqual({ found: false });
  });

  it("reissue supersedes the old one; revoke needs a reason and the right faculty", async () => {
    const old = (await admin.from("certificates").select("id, verify_code").eq("user_id", a.id).eq("ref_id", A).eq("status", "valid").single()).data!;
    expect((await fad.c.rpc("reissue_certificate", { _id: old.id, _reason: "x" })).error?.message).toContain("reason_required");
    expect((await bus.c.rpc("reissue_certificate", { _id: old.id, _reason: "แก้ไขชื่อ" })).error?.message).toContain("not_authorized");
    expect((await a.c.rpc("revoke_certificate", { _id: old.id, _reason: "ขอยกเลิกเอง" })).error?.message).toContain("not_authorized");
    const n = await fad.c.rpc("reissue_certificate", { _id: old.id, _reason: "แก้ไขการสะกดชื่อ" });
    expect(n.error).toBeNull();
    const ov = (await anon.rpc("verify_certificate", { _code: old.verify_code })).data as any;
    const fresh = (await admin.from("certificates").select("verify_code, replaces, status").eq("id", n.data as string).single()).data!;
    expect(ov.status).toBe("superseded");
    expect(ov.superseded_by_code).toBe(fresh.verify_code);
    expect(fresh).toMatchObject({ replaces: old.id, status: "valid" });
    expect((await fad.c.rpc("revoke_certificate", { _id: n.data as string, _reason: "ตรวจพบผลการเรียนผิดพลาด" })).error).toBeNull();
    expect(((await anon.rpc("verify_certificate", { _code: fresh.verify_code })).data as any).status).toBe("revoked");
    expect((await fad.c.rpc("revoke_certificate", { _id: n.data as string, _reason: "ซ้ำอีกครั้ง" })).error?.message).toContain("not_valid");
    const audit = (await admin.from("certificates").select("status_reason, status_changed_by").eq("id", n.data as string).single()).data!;
    expect(audit).toEqual({ status_reason: "ตรวจพบผลการเรียนผิดพลาด", status_changed_by: fad.id });
  });

  it("collections: public link lists only valid credentials; owners only add their own", async () => {
    const col = await a.c.from("credential_collections").insert({ title: "ผลงานของฉัน" }).select("id, slug").single();
    expect(col.error).toBeNull();
    const mine = (await admin.from("certificates").select("id, status").eq("user_id", a.id)).data!;
    for (const c of mine) await a.c.from("collection_items").insert({ collection_id: col.data!.id, certificate_id: c.id });
    expect((await anon.rpc("public_collection", { _slug: col.data!.slug })).data).toEqual({ found: false });
    await a.c.from("credential_collections").update({ is_public: true }).eq("id", col.data!.id);
    const pub = (await anon.rpc("public_collection", { _slug: col.data!.slug })).data as any;
    expect(pub.found).toBe(true);
    expect(pub.items).toHaveLength(mine.filter((c) => c.status === "valid").length);
    expect(JSON.stringify(pub)).not.toContain("@test.invalid");
    const bc = await b.c.from("credential_collections").insert({ title: "ขโมย" }).select("id").single();
    expect((await b.c.from("collection_items").insert({ collection_id: bc.data!.id, certificate_id: mine[0]!.id })).error).not.toBeNull();
    expect((await b.c.from("collection_items").insert({ collection_id: col.data!.id, certificate_id: mine[0]!.id })).error).not.toBeNull();
  });
});

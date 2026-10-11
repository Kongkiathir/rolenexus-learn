// @vitest-environment node
/**
 * Live tests for module 2 (catalog) against the real backend API.
 * Throw-away users (test-*@test.invalid) and TEST-tagged rows are removed afterwards.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env["SUPABASE_URL"];
const ANON = process.env["SUPABASE_PUBLISHABLE_KEY"];
const SERVICE = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const run = !!(URL && ANON && SERVICE);

const ENG = "11111111-0000-0000-0000-000000000001";
const BUS = "11111111-0000-0000-0000-000000000002";
const ENG101 = "22222222-0000-0000-0000-000000000001";
const ENG202 = "22222222-0000-0000-0000-000000000002";
const RUN_ENG101_OPEN = "33333333-0000-0000-0000-000000000001";
const RUN_ENG101_DRAFT = "33333333-0000-0000-0000-000000000002";
const RUN_ENG202_RESTRICTED = "33333333-0000-0000-0000-000000000003";
const RUN_BUS101_PAID = "33333333-0000-0000-0000-000000000004";
const SET_ENG = "44444444-0000-0000-0000-000000000001";

function keyFetch(key: string): typeof fetch {
  return (input, init) => {
    const h = new Headers(init?.headers);
    if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
}
const mk = (key: string) => createClient(URL!, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: keyFetch(key) } });

describe.skipIf(!run)("catalog module (live)", () => {
  const admin = run ? mk(SERVICE!) : (null as unknown as SupabaseClient);
  const tag = String(Date.now()).slice(-8);
  const pw = "Test-" + crypto.randomUUID();
  type Name = "fadmin" | "inst" | "learner" | "obs";
  const ids = {} as Record<Name, string>;
  const c = {} as Record<Name, SupabaseClient>;
  const pathIds: string[] = [];

  async function makeUser(name: Name, roles: Array<{ role: string; faculty_id?: string; course_id?: string }>) {
    const email = `test-cat-${name}-${tag}@test.invalid`;
    const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
    if (error) throw error;
    ids[name] = data.user.id;
    await admin.from("profiles").update({ status: "active", is_demo: true }).eq("id", data.user.id);
    await admin.from("user_roles").delete().eq("user_id", data.user.id);
    if (roles.length) await admin.from("user_roles").insert(roles.map((r) => ({ user_id: data.user.id, ...r }) as any));
    const cl = mk(ANON!);
    const { error: se } = await cl.auth.signInWithPassword({ email, password: pw });
    if (se) throw se;
    c[name] = cl;
  }

  beforeAll(async () => {
    await makeUser("fadmin", [{ role: "faculty_admin", faculty_id: ENG }]);
    await makeUser("inst", [{ role: "instructor", course_id: ENG101 }]);
    await makeUser("learner", []);
    await makeUser("obs", [{ role: "observer", faculty_id: ENG }]);
  }, 60_000);

  afterAll(async () => {
    for (const id of pathIds) await admin.from("learning_paths").delete().eq("id", id);
    await admin.from("courses").delete().like("code", `T${tag}%`);
    for (const id of Object.values(ids)) {
      await admin.from("run_enrollments").delete().eq("user_id", id);
      await admin.auth.admin.deleteUser(id);
    }
  }, 60_000);

  // ---- faculty admin scope ----
  it("faculty admin creates a course in own faculty", async () => {
    const { error } = await c.fadmin.from("courses").insert({ faculty_id: ENG, code: `T${tag}A`, title_th: "วิชาทดสอบ", title_en: "Test course" });
    expect(error).toBeNull();
  });
  it('thumbnail persists in own faculty and rejects invalid URLs', async () => {
    const thumbnail_url = '/__l5e/assets-v1/6053d058-7c13-46d8-94a3-aebb208f1d05/assessment.jpg';
    const { data, error } = await c.fadmin.from('courses').insert({ faculty_id: ENG, code: `T${tag}COVER`, title_th: 'ภาพทดสอบ', title_en: 'Cover test', thumbnail_url, is_demo: true }).select('id, thumbnail_url').single();
    expect(error).toBeNull(); expect(data?.thumbnail_url).toBe(thumbnail_url);
    const learner = await c.learner.from('courses').update({ thumbnail_url: null }).eq('id', data!.id).select('id');
    expect(learner.data ?? []).toEqual([]);
    const invalid = await c.fadmin.from('courses').update({ thumbnail_url: 'javascript:alert(1)' }).eq('id', data!.id);
    expect(invalid.error).not.toBeNull();
    const read = await c.fadmin.from('courses').select('thumbnail_url').eq('id', data!.id).single();
    expect(read.data?.thumbnail_url).toBe(thumbnail_url);
  });
  it('thumbnail catalog respects signed-in visibility', async () => {
    const visible = await c.learner.rpc('catalog_course_thumbnails');
    expect(visible.error).toBeNull();
    expect(visible.data?.some((v: { id: string; thumbnail_url: string }) => v.id === ENG101 && !!v.thumbnail_url)).toBe(true);
    const catalog = await c.learner.rpc('catalog_courses');
    expect(visible.data?.map((v: { id: string }) => v.id).sort()).toEqual(catalog.data?.map((v: { id: string }) => v.id).sort());
    const anonymous = await mk(ANON!).rpc('catalog_course_thumbnails');
    expect(anonymous.error).not.toBeNull();
  });
  it('thumbnail storage blocks learner upload', async () => {
    const response = await c.learner.storage.from('course-thumbnails').upload(`${ids.learner}/${crypto.randomUUID()}.png`, new Uint8Array([1,2,3]), { contentType: 'image/png' });
    expect(response.error).not.toBeNull();
  });
  it("faculty admin cannot create a course in another faculty", async () => {
    const { error } = await c.fadmin.from("courses").insert({ faculty_id: BUS, code: `T${tag}B`, title_th: "ข้ามคณะ", title_en: "Cross" });
    expect(error).not.toBeNull();
  });
  it("faculty admin cannot change another faculty's branding", async () => {
    const { data } = await c.fadmin.from("faculties").update({ color: "#000000" }).eq("id", BUS).select("id");
    expect(data ?? []).toEqual([]);
  });
  it("invalid faculty color is rejected", async () => {
    const { error } = await c.fadmin.from("faculties").update({ color: "green" }).eq("id", ENG);
    expect(error).not.toBeNull();
  });
  it("paid course run with price 0 is rejected", async () => {
    const { error } = await c.fadmin.from("course_runs").insert({ course_id: ENG101, term: "3/2569", starts_on: "2027-04-01", ends_on: "2027-05-01", access: "paid", price: 0 });
    expect(error).not.toBeNull();
  });

  // ---- instructor sees program membership ----
  it("instructor sees which program their course belongs to", async () => {
    const { data } = await c.inst.from("program_courses").select("program_id, requirement").eq("course_id", ENG101);
    expect(data?.some((r) => r.program_id === SET_ENG && r.requirement === "required")).toBe(true);
  });

  // ---- learning path cycles ----
  it("learning path cycles (A→B→A and A→A) are rejected", async () => {
    const a = await c.fadmin.from("learning_paths").insert({ faculty_id: ENG, code: `T${tag}-LPA`, title_th: "เส้นทาง A" }).select("id").single();
    const b = await c.fadmin.from("learning_paths").insert({ faculty_id: ENG, code: `T${tag}-LPB`, title_th: "เส้นทาง B" }).select("id").single();
    expect(a.error).toBeNull();
    expect(b.error).toBeNull();
    pathIds.push(a.data!.id, b.data!.id);
    const ab = await c.fadmin.from("learning_path_items").insert({ path_id: a.data!.id, child_path_id: b.data!.id });
    expect(ab.error).toBeNull();
    const ba = await c.fadmin.from("learning_path_items").insert({ path_id: b.data!.id, child_path_id: a.data!.id });
    expect(ba.error?.message).toContain("learning_path_cycle");
    const aa = await c.fadmin.from("learning_path_items").insert({ path_id: a.data!.id, child_path_id: a.data!.id });
    expect(aa.error?.message).toContain("learning_path_cycle");
  });

  // ---- enrollment rules ----
  it("learner enrolls in a free open run", async () => {
    const { error } = await c.learner.rpc("enroll_in_run", { _run: RUN_ENG101_OPEN });
    expect(error).toBeNull();
  });
  it("draft run enrollment is rejected", async () => {
    const { error } = await c.learner.rpc("enroll_in_run", { _run: RUN_ENG101_DRAFT });
    expect(error?.message).toContain("run_not_open");
  });
  it("paid run gives a time-limited seat reservation, not a confirmed enrollment", async () => {
    const { data, error } = await c.learner.rpc("enroll_in_run", { _run: RUN_BUS101_PAID });
    expect(error).toBeNull();
    expect((data as any).status).toBe("pending");
    expect((data as any).reserved_until).toBeTruthy();
    await c.learner.rpc("withdraw_enrollment", { _run: RUN_BUS101_PAID });
  });
  it("restricted run rejects users outside the allowed faculty, accepts after faculty is set", async () => {
    const no = await c.learner.rpc("enroll_in_run", { _run: RUN_ENG202_RESTRICTED });
    expect((no.data as any).status).toBe("ineligible");
    expect((no.data as any).reason).toBe("restricted_group");
    await admin.from("profiles").update({ faculty_id: ENG }).eq("id", ids.learner);
    const yes = await c.learner.rpc("enroll_in_run", { _run: RUN_ENG202_RESTRICTED });
    expect((yes.data as any).status).toBe("confirmed");
  });
  it("learner cannot set own faculty to bypass restriction", async () => {
    const { error } = await c.learner.from("profiles").update({ faculty_id: BUS } as any).eq("id", ids.learner);
    expect(error).not.toBeNull();
  });
  it("observer-only account cannot enroll", async () => {
    const { error } = await c.obs.rpc("enroll_in_run", { _run: RUN_ENG101_OPEN });
    expect(error?.message).toContain("observer_cannot_enroll");
  });
  it("learner cannot mark own enrollment as passed", async () => {
    const { data } = await c.learner.from("run_enrollments").update({ passed: true, progress_pct: 100 }).eq("user_id", ids.learner).select("id");
    expect(data ?? []).toEqual([]);
  });
  it("observer cannot change enrollment progress", async () => {
    const { data } = await c.obs.from("run_enrollments").update({ passed: true }).eq("user_id", ids.learner).select("id");
    expect(data ?? []).toEqual([]);
  });

  // ---- pass rules & progress ----
  it("program progress: required passed but elective missing → 50% and not passed", async () => {
    const upd = await c.inst.from("run_enrollments").update({ passed: true, progress_pct: 100 }).eq("user_id", ids.learner).eq("run_id", RUN_ENG101_OPEN).select("id");
    expect(upd.data?.length).toBe(1);
    const { data, error } = await c.learner.rpc("program_progress", { _program: SET_ENG });
    expect(error).toBeNull();
    const p = data as any;
    expect(p.required_passed).toBe(1);
    expect(p.required_total).toBe(1);
    expect(p.elective_passed).toBe(0);
    expect(p.min_electives).toBe(1);
    expect(p.percent).toBe(50);
    expect(p.passed).toBe(false);
  });
  it("instructor of ENG101 cannot update progress in ENG202", async () => {
    const { data } = await c.inst.from("run_enrollments").update({ passed: true }).eq("user_id", ids.learner).eq("run_id", RUN_ENG202_RESTRICTED).select("id");
    expect(data ?? []).toEqual([]);
  });
  it("program passes once all required + required number of electives are passed", async () => {
    const upd = await c.fadmin.from("run_enrollments").update({ passed: true, progress_pct: 80 }).eq("user_id", ids.learner).eq("run_id", RUN_ENG202_RESTRICTED).select("id");
    expect(upd.data?.length).toBe(1);
    const { data } = await c.learner.rpc("program_progress", { _program: SET_ENG });
    const p = data as any;
    expect(p.elective_passed).toBe(1);
    expect(p.percent).toBe(100);
    expect(p.passed).toBe(true);
  });
  it("enrollment progress change is written to the audit log with the instructor as actor", async () => {
    const { data } = await admin.from("audit_logs").select("actor_id").eq("table_name", "run_enrollments").eq("actor_id", ids.inst).limit(1);
    expect(data?.length).toBe(1);
  });
});

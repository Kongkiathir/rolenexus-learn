import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { AccessBadge, FacultyMark, KindLabel, RequirementLabel } from "@/components/catalog-ui";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { RunAdminPanel } from "@/components/RunAdminPanel";
import { CourseThumbnail } from '@/components/CourseThumbnail';
import { CourseThumbnailInput } from '@/components/CourseThumbnailInput';
import { friendlyError, useI18n } from "@/lib/i18n";
import { courseDefSchema, courseRunSchema, facultySchema, learningPathSchema, programSchema } from "@/lib/validation";
import type { ZodError } from "zod";

export const Route = createFileRoute("/_authenticated/manage")({
  head: () => ({
    meta: [
      { title: "จัดการโครงสร้างหลักสูตร — RUS-EdX" },
      { name: "description", content: "จัดการคณะ รายวิชา รอบการสอน ชุดวิชา และ Learning Path" },
      { property: "og:title", content: "จัดการโครงสร้างหลักสูตร — RUS-EdX" },
      { property: "og:description", content: "จัดการคณะ รายวิชา ชุดวิชา และ Learning Path" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ManagePage,
});

const sel = "h-9 w-full rounded-md border bg-background px-3 text-sm";

function zodMsg(e: ZodError, locale: "th" | "en") {
  const i = e.issues[0];
  const map: Record<string, [string, string]> = {
    code_format: ["รหัสใช้ A-Z ตัวเลข และ - เท่านั้น", "Code: A-Z, digits and - only"],
    color_format: ["สีต้องเป็นรูปแบบ #RRGGBB", "Color must be #RRGGBB"],
    term_format: ["ภาคการศึกษาต้องเป็นรูปแบบ 1/2569", "Term must look like 1/2569"],
    dates_order: ["วันสิ้นสุดต้องไม่ก่อนวันเริ่ม", "End date must be after start"],
    price_required: ["หลักสูตรเสียเงินต้องระบุราคามากกว่า 0", "Paid needs a price > 0"],
    price_must_be_zero: ["ฟรีหรือจำกัดกลุ่มต้องมีราคา 0", "Free/restricted must have price 0"],
    restricted_group_required: ["จำกัดกลุ่มต้องเลือกคณะที่อนุญาต", "Restricted needs an allowed faculty"],
  };
  const m = map[i?.message ?? ""];
  return m ? m[locale === "th" ? 0 : 1] : `${i?.path.join(".")}: ${i?.message}`;
}

function useManageData() {
  return useQuery({
    queryKey: ["manage"],
    queryFn: async () => {
      const [f, c, r, p, pc, lp, li] = await Promise.all([
        supabase.from("faculties").select("*").order("code"),
        supabase.from("courses").select("*").order("code"),
        supabase.from("course_runs").select("*").order("term"),
        supabase.from("programs").select("*").order("code"),
        supabase.from("program_courses").select("*").order("position"),
        supabase.from("learning_paths").select("*").order("code"),
        supabase.from("learning_path_items").select("*").order("position"),
      ]);
      const err = [f, c, r, p, pc, lp, li].find((x) => x.error)?.error;
      if (err) throw err;
      return { faculties: f.data!, courses: c.data!, runs: r.data!, programs: p.data!, links: pc.data!, paths: lp.data!, items: li.data! };
    },
  });
}
type Data = NonNullable<ReturnType<typeof useManageData>["data"]>;

function ManagePage() {
  const { locale } = useI18n();
  const acc = useAccount();
  const q = useManageData();
  if (acc.isLoading || q.isLoading) return <LoadingState />;
  if (!acc.data?.canManage) return <div className="mx-auto max-w-xl p-8"><ErrorState message={friendlyError(new Error("forbidden"), locale)} /></div>;
  if (q.isError) return <div className="mx-auto max-w-xl p-8"><ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} /></div>;
  const manageable = acc.data.isAdmin
    ? q.data!.faculties
    : q.data!.faculties.filter((f) => acc.data!.roles.some((r) => r.role === "faculty_admin" && r.faculty_id === f.id));
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="mb-6 text-3xl font-bold text-brand-ink">{locale === "th" ? "จัดการโครงสร้างหลักสูตร" : "Manage catalog"}</h1>
      <Tabs defaultValue="faculties">
        <TabsList className="flex w-full flex-wrap justify-start">
          <TabsTrigger value="faculties">{locale === "th" ? "คณะ/หน่วยงาน" : "Faculties"}</TabsTrigger>
          <TabsTrigger value="courses">{locale === "th" ? "รายวิชา & รอบสอน" : "Courses & runs"}</TabsTrigger>
          <TabsTrigger value="programs">{locale === "th" ? "หลักสูตร/ชุดวิชา" : "Programs"}</TabsTrigger>
          <TabsTrigger value="paths">Learning Path</TabsTrigger>
          <TabsTrigger value="enrollment">{locale === "th" ? "รับสมัคร & สถานะรอบ" : "Enrollment & status"}</TabsTrigger>
        </TabsList>
        <TabsContent value="faculties"><FacultiesTab data={q.data!} manageable={manageable.map((f) => f.id)} isAdmin={acc.data.isAdmin} /></TabsContent>
        <TabsContent value="courses"><CoursesTab data={q.data!} faculties={manageable} /></TabsContent>
        <TabsContent value="programs"><ProgramsTab data={q.data!} faculties={manageable} /></TabsContent>
        <TabsContent value="paths"><PathsTab data={q.data!} faculties={manageable} /></TabsContent>
        <TabsContent value="enrollment"><RunAdminPanel /></TabsContent>
      </Tabs>
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return <section className="rounded-xl border bg-card p-5 shadow-card"><h3 className="mb-4 font-semibold">{title}</h3>{children}</section>;
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}

function useSave(fn: () => Promise<void>, reset?: () => void) {
  const { locale } = useI18n();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => { toast.success(locale === "th" ? "บันทึกแล้ว" : "Saved"); reset?.(); qc.invalidateQueries(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
}

// ---------------- Faculties ----------------
function FacultiesTab({ data, manageable, isAdmin }: { data: Data; manageable: string[]; isAdmin: boolean }) {
  const { locale, pick } = useI18n();
  const empty = { code: "", name_th: "", name_en: "", unit_type: "faculty" as const, color: "#D4A017", theme: "light" as const };
  const [form, setForm] = useState<typeof empty | (Omit<typeof empty, "unit_type" | "theme"> & { unit_type: "faculty" | "unit"; theme: "light" | "dark" })>(empty);
  const [editId, setEditId] = useState<string | null>(null);
  const save = useSave(async () => {
    const p = facultySchema.safeParse(form);
    if (!p.success) throw new Error(zodMsg(p.error, locale));
    const { error } = editId
      ? await supabase.from("faculties").update(p.data).eq("id", editId)
      : await supabase.from("faculties").insert(p.data);
    if (error) throw error;
  }, () => { setForm(empty); setEditId(null); });

  async function uploadLogo(facultyId: string, file: File) {
    if (!["image/png", "image/jpeg", "image/svg+xml", "image/webp"].includes(file.type) || file.size > 2_000_000) {
      { toast.error(locale === "th" ? "โลโก้ต้องเป็นรูปภาพไม่เกิน 2MB" : "Logo must be an image ≤ 2MB"); return; }
    }
    const path = `${facultyId}/logo-${Date.now()}.${file.name.split(".").pop()}`;
    const up = await supabase.storage.from("faculty-logos").upload(path, file, { upsert: true });
    if (up.error) { toast.error(friendlyError(up.error, locale)); return; }
    const url = supabase.storage.from("faculty-logos").getPublicUrl(path).data.publicUrl;
    const { error } = await supabase.from("faculties").update({ logo_url: url }).eq("id", facultyId);
    if (error) { toast.error(friendlyError(error, locale)); return; }
    toast.success(locale === "th" ? "อัปโหลดโลโก้แล้ว" : "Logo uploaded");
    save.reset();
  }

  return (
    <div className="mt-4 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-3">
        {data.faculties.map((f) => {
          const can = manageable.includes(f.id);
          return (
            <div key={f.id} className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
              <FacultyMark color={f.color} logo={f.logo_url} name={f.name_th} />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{pick(f.name_th, f.name_en)} {f.is_demo && <DemoBadge className="ml-1" />}</p>
                <p className="text-xs text-muted-foreground">{f.code} · {f.unit_type === "faculty" ? (locale === "th" ? "คณะ" : "Faculty") : locale === "th" ? "หน่วยงาน" : "Unit"} · {f.color} · {f.theme}</p>
              </div>
              {can && (
                <>
                  <label className="cursor-pointer text-xs text-brand-ink underline">
                    {locale === "th" ? "อัปโหลดโลโก้" : "Upload logo"}
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadLogo(f.id, e.target.files[0])} />
                  </label>
                  <Button size="sm" variant="outline" onClick={() => { setEditId(f.id); setForm({ code: f.code, name_th: f.name_th, name_en: f.name_en, unit_type: f.unit_type as "faculty", color: f.color, theme: f.theme as "light" }); }}>
                    {locale === "th" ? "แก้ไข" : "Edit"}
                  </Button>
                </>
              )}
            </div>
          );
        })}
        <p className="text-xs text-muted-foreground">{locale === "th" ? "กำหนดผู้ดูแลคณะได้ที่ ผู้ดูแลระบบ → ผู้ใช้ → กำหนดบทบาท (faculty_admin)" : "Assign faculty admins in Admin → Users → Assign role (faculty_admin)"}</p>
      </div>
      {(isAdmin || editId) && (
        <Card title={editId ? (locale === "th" ? "แก้ไขคณะ/หน่วยงาน" : "Edit faculty") : locale === "th" ? "เพิ่มคณะ/หน่วยงาน" : "New faculty"}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <Field label={locale === "th" ? "รหัส" : "Code"}><Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} /></Field>
            <Field label="ชื่อ (ไทย)"><Input value={form.name_th} onChange={(e) => setForm({ ...form, name_th: e.target.value })} /></Field>
            <Field label="Name (English)"><Input value={form.name_en} onChange={(e) => setForm({ ...form, name_en: e.target.value })} /></Field>
            <Field label={locale === "th" ? "ประเภท" : "Type"}>
              <select className={sel} value={form.unit_type} onChange={(e) => setForm({ ...form, unit_type: e.target.value as "faculty" | "unit" })}>
                <option value="faculty">{locale === "th" ? "คณะ" : "Faculty"}</option><option value="unit">{locale === "th" ? "หน่วยงาน" : "Unit"}</option>
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={locale === "th" ? "สีประจำคณะ" : "Color"}><Input type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} /></Field>
              <Field label={locale === "th" ? "ธีม" : "Theme"}>
                <select className={sel} value={form.theme} onChange={(e) => setForm({ ...form, theme: e.target.value as "light" | "dark" })}><option value="light">light</option><option value="dark">dark</option></select>
              </Field>
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={save.isPending}>{locale === "th" ? "บันทึก" : "Save"}</Button>
              {editId && <Button type="button" variant="outline" onClick={() => { setEditId(null); setForm(empty); }}>{locale === "th" ? "ยกเลิก" : "Cancel"}</Button>}
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}

// ---------------- Courses & runs ----------------
function CoursesTab({ data, faculties }: { data: Data; faculties: Data["faculties"] }) {
  const { locale, pick } = useI18n();
  const emptyC = { faculty_id: faculties[0]?.id ?? "", code: "", title_th: "", title_en: "", description: "", credits: "3", thumbnail_url: null as string | null, thumbnail_focus: 'center', thumbnail_alt: '' };
  const [c, setC] = useState(emptyC);
  const [editCourseId, setEditCourseId] = useState<string | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const emptyR = { course_id: "", term: "", starts_on: "", ends_on: "", status: "draft", access: "free", price: "0", restricted_faculty_id: "", capacity: "" };
  const [r, setR] = useState(emptyR);
  const facIds = new Set(faculties.map((f) => f.id));
  const myCourses = data.courses.filter((x) => facIds.has(x.faculty_id));

  const saveCourse = useSave(async () => {
    const p = courseDefSchema.safeParse({ ...c, credits: Number(c.credits) });
    if (!p.success) throw new Error(zodMsg(p.error, locale));
    if (coverBusy) throw new Error(locale === 'th' ? 'กรุณารออัปโหลดภาพ' : 'Wait for the image upload');
    const payload = { ...p.data, thumbnail_url: p.data.thumbnail_url ?? null };
    const { error } = editCourseId
      ? await supabase.from('courses').update(payload).eq('id', editCourseId)
      : await supabase.from("courses").insert(payload);
    if (error) throw error;
  }, () => { setC(emptyC); setEditCourseId(null); });
  const saveRun = useSave(async () => {
    const p = courseRunSchema.safeParse({
      ...r, price: Number(r.price), capacity: r.capacity ? Number(r.capacity) : null,
      restricted_faculty_id: r.restricted_faculty_id || null,
    });
    if (!p.success) throw new Error(zodMsg(p.error, locale));
    const { error } = await supabase.from("course_runs").insert(p.data);
    if (error) throw error;
  }, () => setR(emptyR));
  const setStatus = useSave(async () => {}, undefined);

  async function changeRunStatus(id: string, status: "draft" | "open" | "closed") {
    const { error } = await supabase.from("course_runs").update({ status }).eq("id", id);
    if (error) toast.error(friendlyError(error, locale)); else setStatus.mutate();
  }

  return (
    <div className="mt-4 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-3">
        {!myCourses.length && <EmptyState message={locale === "th" ? "ยังไม่มีรายวิชา" : "No courses"} />}
        {myCourses.map((x) => (
          <div key={x.id} className="rounded-xl border bg-card p-4">
            <CourseThumbnail alt={x.thumbnail_alt} url={x.thumbnail_url} focus={x.thumbnail_focus} title={pick(x.title_th, x.title_en)} className="mb-3 rounded-lg" />
            <p className="font-medium">{x.code} · {pick(x.title_th, x.title_en)} {x.is_demo && <DemoBadge className="ml-1" />}</p>
            <Button size="sm" variant="outline" className="mt-2" disabled={coverBusy || saveCourse.isPending} onClick={() => { setEditCourseId(x.id); setC({ faculty_id: x.faculty_id, code: x.code, title_th: x.title_th, title_en: x.title_en, description: x.description ?? '', credits: String(x.credits), thumbnail_url: x.thumbnail_url, thumbnail_focus: x.thumbnail_focus, thumbnail_alt: x.thumbnail_alt }); }}>{locale === 'th' ? 'แก้ไขรายวิชา / ภาพหน้าปก' : 'Edit course / thumbnail'}</Button>
            <p className="text-xs text-muted-foreground">{x.credits} {locale === "th" ? "หน่วยกิต" : "credits"} · Course Definition</p>
            <ul className="mt-2 space-y-1">
              {data.runs.filter((run) => run.course_id === x.id).map((run) => (
                <li key={run.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <b>{run.term}</b><AccessBadge access={run.access} price={Number(run.price)} />
                  <select aria-label="status" className="h-7 rounded border bg-background px-2 text-xs" value={run.status} onChange={(e) => changeRunStatus(run.id, e.target.value as "open")}>
                    <option value="draft">draft</option><option value="open">open</option><option value="closed">closed</option>
                  </select>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="space-y-6">
        <Card title={editCourseId ? (locale === 'th' ? 'แก้ไขรายวิชา' : 'Edit course') : locale === "th" ? "เพิ่มรายวิชา (Course Definition)" : "New course definition"}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveCourse.mutate(); }}>
            <Field label={locale === "th" ? "คณะ" : "Faculty"}>
              <select className={sel} value={c.faculty_id} onChange={(e) => setC({ ...c, faculty_id: e.target.value })}>
                {faculties.map((f) => <option key={f.id} value={f.id}>{f.code}</option>)}
              </select>
            </Field>
            <Field label={locale === "th" ? "รหัสวิชา" : "Code"}><Input value={c.code} onChange={(e) => setC({ ...c, code: e.target.value.toUpperCase() })} /></Field>
            <Field label="ชื่อวิชา (ไทย)"><Input value={c.title_th} onChange={(e) => setC({ ...c, title_th: e.target.value })} /></Field>
            <Field label="Title (English)"><Input value={c.title_en} onChange={(e) => setC({ ...c, title_en: e.target.value })} /></Field>
            <Field label={locale === "th" ? "หน่วยกิต" : "Credits"}><Input type="number" step="0.5" value={c.credits} onChange={(e) => setC({ ...c, credits: e.target.value })} /></Field>
            <Field label={locale === "th" ? "คำอธิบาย" : "Description"}><Textarea value={c.description} onChange={(e) => setC({ ...c, description: e.target.value })} /></Field>
            <CourseThumbnailInput alt={c.thumbnail_alt} onAltChange={alt => setC(v => ({ ...v, thumbnail_alt: alt }))} value={c.thumbnail_url} focus={c.thumbnail_focus} onFocusChange={focus => setC(v => ({ ...v, thumbnail_focus: focus }))} onChange={url => setC(v => ({ ...v, thumbnail_url: url }))} onBusy={setCoverBusy} disabled={saveCourse.isPending} />
            <Button type="submit" disabled={saveCourse.isPending || coverBusy}>{locale === "th" ? "บันทึก" : "Save"}</Button>
            {editCourseId && <Button type="button" variant="outline" className="ml-2" disabled={coverBusy || saveCourse.isPending} onClick={() => { setC(emptyC); setEditCourseId(null); }}>{locale === 'th' ? 'ยกเลิก' : 'Cancel'}</Button>}
          </form>
        </Card>
        <Card title={locale === "th" ? "เปิดรอบการสอน (Course Run)" : "New course run"}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveRun.mutate(); }}>
            <Field label={locale === "th" ? "รายวิชา" : "Course"}>
              <select className={sel} value={r.course_id} onChange={(e) => setR({ ...r, course_id: e.target.value })}>
                <option value="">—</option>
                {myCourses.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}
              </select>
            </Field>
            <Field label={locale === "th" ? "ภาคการศึกษา (เช่น 1/2569)" : "Term (e.g. 1/2569)"}><Input value={r.term} onChange={(e) => setR({ ...r, term: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={locale === "th" ? "เริ่ม" : "Start"}><Input type="date" value={r.starts_on} onChange={(e) => setR({ ...r, starts_on: e.target.value })} /></Field>
              <Field label={locale === "th" ? "สิ้นสุด" : "End"}><Input type="date" value={r.ends_on} onChange={(e) => setR({ ...r, ends_on: e.target.value })} /></Field>
            </div>
            <AccessFields value={r} onChange={(v) => setR({ ...r, ...v })} faculties={data.faculties} />
            <Field label={locale === "th" ? "จำนวนรับ (เว้นว่าง = ไม่จำกัด)" : "Capacity (blank = unlimited)"}><Input type="number" value={r.capacity} onChange={(e) => setR({ ...r, capacity: e.target.value })} /></Field>
            <Button type="submit" disabled={saveRun.isPending}>{locale === "th" ? "บันทึก" : "Save"}</Button>
          </form>
        </Card>
      </div>
    </div>
  );
}

function AccessFields({ value, onChange, faculties }: { value: { access: string; price: string; restricted_faculty_id: string }; onChange: (v: Partial<{ access: string; price: string; restricted_faculty_id: string }>) => void; faculties: Data["faculties"] }) {
  const { locale } = useI18n();
  return (
    <>
      <Field label={locale === "th" ? "การเข้าถึง" : "Access"}>
        <select className={sel} value={value.access} onChange={(e) => onChange({ access: e.target.value, price: e.target.value === "paid" ? value.price : "0", restricted_faculty_id: e.target.value === "restricted" ? value.restricted_faculty_id : "" })}>
          <option value="free">{locale === "th" ? "ฟรี" : "Free"}</option>
          <option value="paid">{locale === "th" ? "เสียเงิน" : "Paid"}</option>
          <option value="restricted">{locale === "th" ? "จำกัดกลุ่ม (ตามคณะ)" : "Restricted (by faculty)"}</option>
        </select>
      </Field>
      {value.access === "paid" && <Field label={locale === "th" ? "ราคา (บาท)" : "Price (THB)"}><Input type="number" value={value.price} onChange={(e) => onChange({ price: e.target.value })} /></Field>}
      {value.access === "restricted" && (
        <Field label={locale === "th" ? "อนุญาตเฉพาะคณะ" : "Allowed faculty"}>
          <select className={sel} value={value.restricted_faculty_id} onChange={(e) => onChange({ restricted_faculty_id: e.target.value })}>
            <option value="">—</option>
            {faculties.map((f) => <option key={f.id} value={f.id}>{f.code}</option>)}
          </select>
        </Field>
      )}
    </>
  );
}

// ---------------- Programs ----------------
function ProgramsTab({ data, faculties }: { data: Data; faculties: Data["faculties"] }) {
  const { locale, pick } = useI18n();
  const empty = { faculty_id: faculties[0]?.id ?? "", kind: "course_set", code: "", title_th: "", title_en: "", min_electives: "0", is_published: false, access: "free", price: "0", restricted_faculty_id: "" };
  const [f, setF] = useState(empty);
  const [link, setLink] = useState<{ program_id: string; course_id: string; requirement: "required" | "elective" }>({ program_id: "", course_id: "", requirement: "required" });
  const facIds = new Set(faculties.map((x) => x.id));
  const mine = data.programs.filter((p) => facIds.has(p.faculty_id));
  const courseName = (id: string) => data.courses.find((c) => c.id === id)?.code ?? id.slice(0, 8);

  const save = useSave(async () => {
    const p = programSchema.safeParse({ ...f, min_electives: Number(f.min_electives), price: Number(f.price), restricted_faculty_id: f.restricted_faculty_id || null });
    if (!p.success) throw new Error(zodMsg(p.error, locale));
    const { error } = await supabase.from("programs").insert(p.data);
    if (error) throw error;
  }, () => setF(empty));
  const addLink = useSave(async () => {
    if (!link.program_id || !link.course_id) throw new Error(locale === "th" ? "เลือกชุดวิชาและรายวิชา" : "Choose program and course");
    const pos = data.links.filter((l) => l.program_id === link.program_id).length + 1;
    const { error } = await supabase.from("program_courses").insert({ ...link, position: pos });
    if (error) throw error;
  });
  const removeLink = useMutation({
    mutationFn: async (v: { program_id: string; course_id: string }) => {
      const { error } = await supabase.from("program_courses").delete().eq("program_id", v.program_id).eq("course_id", v.course_id);
      if (error) throw error;
    },
    onSuccess: () => addLink.reset(),
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const qc = useQueryClient();

  return (
    <div className="mt-4 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-3">
        {!mine.length && <EmptyState message={locale === "th" ? "ยังไม่มีหลักสูตร/ชุดวิชา" : "No programs"} />}
        {mine.map((p) => {
          const links = data.links.filter((l) => l.program_id === p.id);
          const electives = links.filter((l) => l.requirement === "elective").length;
          return (
            <div key={p.id} className="rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-center gap-2"><KindLabel kind={p.kind} /><AccessBadge access={p.access} price={Number(p.price)} />{!p.is_published && <span className="text-xs text-muted-foreground">draft</span>}{p.is_demo && <DemoBadge />}</div>
              <p className="mt-1 font-medium">{p.code} · {pick(p.title_th, p.title_en)}</p>
              <p className="text-xs text-muted-foreground">{locale === "th" ? `ผ่านวิชาบังคับทั้งหมด + วิชาเลือก ${p.min_electives} จาก ${electives} วิชา` : `All required + ${p.min_electives} of ${electives} electives`}</p>
              {p.min_electives > electives && <p role="alert" className="mt-1 text-xs text-destructive">{locale === "th" ? "จำนวนวิชาเลือกที่กำหนดมากกว่าที่มีในชุด" : "Requires more electives than exist"}</p>}
              <ul className="mt-2 space-y-1 text-sm">
                {links.map((l) => (
                  <li key={l.course_id} className="flex items-center gap-2"><RequirementLabel r={l.requirement} />{courseName(l.course_id)}
                    <button className="ml-auto text-xs text-destructive" onClick={() => removeLink.mutate({ program_id: p.id, course_id: l.course_id }, { onSuccess: () => qc.invalidateQueries() })}>×</button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <div className="space-y-6">
        <Card title={locale === "th" ? "เพิ่มหลักสูตร / ชุดวิชา / Micro Module" : "New program"}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <Field label={locale === "th" ? "คณะ" : "Faculty"}>
              <select className={sel} value={f.faculty_id} onChange={(e) => setF({ ...f, faculty_id: e.target.value })}>{faculties.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select>
            </Field>
            <Field label={locale === "th" ? "ประเภท" : "Kind"}>
              <select className={sel} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
                <option value="curriculum">{locale === "th" ? "หลักสูตร" : "Curriculum"}</option>
                <option value="course_set">{locale === "th" ? "ชุดวิชา" : "Course set"}</option>
                <option value="micro_module">Micro Module</option>
              </select>
            </Field>
            <Field label={locale === "th" ? "รหัส" : "Code"}><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>
            <Field label="ชื่อ (ไทย)"><Input value={f.title_th} onChange={(e) => setF({ ...f, title_th: e.target.value })} /></Field>
            <Field label="Title (English)"><Input value={f.title_en} onChange={(e) => setF({ ...f, title_en: e.target.value })} /></Field>
            <Field label={locale === "th" ? "จำนวนวิชาเลือกที่ต้องผ่าน" : "Electives required"}><Input type="number" min={0} value={f.min_electives} onChange={(e) => setF({ ...f, min_electives: e.target.value })} /></Field>
            <AccessFields value={f} onChange={(v) => setF({ ...f, ...v })} faculties={data.faculties} />
            <label className="flex items-center gap-2 text-sm"><Switch checked={f.is_published} onCheckedChange={(v) => setF({ ...f, is_published: v })} />{locale === "th" ? "เผยแพร่" : "Published"}</label>
            <Button type="submit" disabled={save.isPending}>{locale === "th" ? "บันทึก" : "Save"}</Button>
          </form>
        </Card>
        <Card title={locale === "th" ? "เพิ่มรายวิชาเข้าชุดวิชา" : "Add course to program"}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); addLink.mutate(); }}>
            <select className={sel} value={link.program_id} onChange={(e) => setLink({ ...link, program_id: e.target.value })}>
              <option value="">{locale === "th" ? "ชุดวิชา" : "Program"}</option>{mine.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}
            </select>
            <select className={sel} value={link.course_id} onChange={(e) => setLink({ ...link, course_id: e.target.value })}>
              <option value="">{locale === "th" ? "รายวิชา" : "Course"}</option>{data.courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
            </select>
            <select className={sel} value={link.requirement} onChange={(e) => setLink({ ...link, requirement: e.target.value as "required" })}>
              <option value="required">{locale === "th" ? "บังคับ" : "Required"}</option><option value="elective">{locale === "th" ? "เลือก" : "Elective"}</option>
            </select>
            <Button type="submit" disabled={addLink.isPending}>{locale === "th" ? "เพิ่ม" : "Add"}</Button>
          </form>
        </Card>
      </div>
    </div>
  );
}

// ---------------- Learning paths ----------------
function PathsTab({ data, faculties }: { data: Data; faculties: Data["faculties"] }) {
  const { locale, pick } = useI18n();
  const empty = { faculty_id: faculties[0]?.id ?? "", code: "", title_th: "", title_en: "", is_published: false };
  const [f, setF] = useState(empty);
  const [item, setItem] = useState({ path_id: "", type: "course", target: "" });
  const facIds = new Set(faculties.map((x) => x.id));
  const mine = data.paths.filter((p) => facIds.has(p.faculty_id));

  const save = useSave(async () => {
    const p = learningPathSchema.safeParse(f);
    if (!p.success) throw new Error(zodMsg(p.error, locale));
    const { error } = await supabase.from("learning_paths").insert(p.data);
    if (error) throw error;
  }, () => setF(empty));
  const addItem = useSave(async () => {
    if (!item.path_id || !item.target) throw new Error(locale === "th" ? "เลือก Learning Path และรายการ" : "Choose path and item");
    const pos = data.items.filter((i) => i.path_id === item.path_id).length + 1;
    const row = {
      path_id: item.path_id, position: pos,
      course_id: item.type === "course" ? item.target : null,
      program_id: item.type === "program" ? item.target : null,
      child_path_id: item.type === "path" ? item.target : null,
    };
    const { error } = await supabase.from("learning_path_items").insert(row);
    if (error) throw error;
  }, () => setItem({ ...item, target: "" }));
  const qc = useQueryClient();
  const remove = async (id: string) => {
    const { error } = await supabase.from("learning_path_items").delete().eq("id", id);
    if (error) toast.error(friendlyError(error, locale)); else qc.invalidateQueries();
  };

  const label = (i: Data["items"][number]) =>
    i.course_id ? data.courses.find((c) => c.id === i.course_id)?.code
    : i.program_id ? data.programs.find((p) => p.id === i.program_id)?.code
    : `↳ ${data.paths.find((p) => p.id === i.child_path_id)?.code}`;

  return (
    <div className="mt-4 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-3">
        {!mine.length && <EmptyState message={locale === "th" ? "ยังไม่มี Learning Path" : "No learning paths"} />}
        {mine.map((p) => (
          <div key={p.id} className="rounded-xl border bg-card p-4">
            <p className="font-medium">{p.code} · {pick(p.title_th, p.title_en)} {!p.is_published && <span className="text-xs text-muted-foreground">draft</span>} {p.is_demo && <DemoBadge className="ml-1" />}</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
              {data.items.filter((i) => i.path_id === p.id).map((i) => (
                <li key={i.id}>{label(i)} <button className="ml-2 text-xs text-destructive" onClick={() => remove(i.id)}>×</button></li>
              ))}
            </ol>
          </div>
        ))}
      </div>
      <div className="space-y-6">
        <Card title={locale === "th" ? "เพิ่ม Learning Path" : "New learning path"}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <select className={sel} value={f.faculty_id} onChange={(e) => setF({ ...f, faculty_id: e.target.value })}>{faculties.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select>
            <Field label={locale === "th" ? "รหัส" : "Code"}><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>
            <Field label="ชื่อ (ไทย)"><Input value={f.title_th} onChange={(e) => setF({ ...f, title_th: e.target.value })} /></Field>
            <Field label="Title (English)"><Input value={f.title_en} onChange={(e) => setF({ ...f, title_en: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><Switch checked={f.is_published} onCheckedChange={(v) => setF({ ...f, is_published: v })} />{locale === "th" ? "เผยแพร่" : "Published"}</label>
            <Button type="submit" disabled={save.isPending}>{locale === "th" ? "บันทึก" : "Save"}</Button>
          </form>
        </Card>
        <Card title={locale === "th" ? "เพิ่มรายการใน Learning Path" : "Add path item"}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); addItem.mutate(); }}>
            <select className={sel} value={item.path_id} onChange={(e) => setItem({ ...item, path_id: e.target.value })}>
              <option value="">Learning Path</option>{mine.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}
            </select>
            <select className={sel} value={item.type} onChange={(e) => setItem({ ...item, type: e.target.value, target: "" })}>
              <option value="course">{locale === "th" ? "รายวิชา" : "Course"}</option>
              <option value="program">{locale === "th" ? "ชุดวิชา" : "Program"}</option>
              <option value="path">Learning Path</option>
            </select>
            <select className={sel} value={item.target} onChange={(e) => setItem({ ...item, target: e.target.value })}>
              <option value="">—</option>
              {(item.type === "course" ? data.courses : item.type === "program" ? data.programs : data.paths).map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}
            </select>
            <Button type="submit" disabled={addItem.isPending}>{locale === "th" ? "เพิ่ม" : "Add"}</Button>
          </form>
        </Card>
      </div>
    </div>
  );
}

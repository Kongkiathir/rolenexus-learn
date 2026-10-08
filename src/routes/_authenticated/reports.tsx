import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";
import { download, reportCsv, reportPrint, reportXlsx, type ReportData } from "@/lib/report-export";

export const Route = createFileRoute("/_authenticated/reports")({
  head: () => ({
    meta: [
      { title: "รายงานตามกำหนดเวลา — RUS-EdX" },
      { name: "description", content: "ตั้งรายงานรายวัน/สัปดาห์/เดือน ดาวน์โหลด CSV XLSX PDF และติดตามสถานะการสร้างรายงานจริง" },
      { property: "og:title", content: "รายงานตามกำหนดเวลา — RUS-EdX" },
      { property: "og:description", content: "Scheduled report jobs" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReportsPage,
});

const sel = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
const TYPES: Record<string, { th: string; en: string; needs: "run" | "faculty" }> = {
  teacher_run: { th: "สรุปรายวิชา (ผู้สอน)", en: "Course summary", needs: "run" },
  inactive: { th: "ผู้ไม่เข้าเรียนเกิน N วัน", en: "Inactive learners", needs: "run" },
  exec_summary: { th: "สรุปผู้บริหาร", en: "Executive summary", needs: "faculty" },
  cohort: { th: "Cohort Analysis", en: "Cohort analysis", needs: "faculty" },
};

function ReportsPage() {
  const { locale } = useI18n();
  const th = locale === "th";
  const q = useQuery({
    queryKey: ["reports"],
    queryFn: async () => {
      const [s, r, runs, fac] = await Promise.all([
        supabase.from("report_schedules").select("*").order("created_at", { ascending: false }),
        supabase.from("report_runs").select("id, report_type, status, row_count, error, started_at, finished_at, formats, schedule_id").order("started_at", { ascending: false }).limit(50),
        supabase.from("course_runs").select("id, term, courses(code)").order("starts_on", { ascending: false }).limit(300),
        supabase.from("faculties").select("id, name_th"),
      ]);
      if (s.error) throw s.error;
      if (r.error) throw r.error;
      return { schedules: s.data, runs: r.data, courseRuns: runs.data ?? [], faculties: fac.data ?? [] };
    },
  });
  const [f, setF] = useState({ name: "", type: "teacher_run", run: "", faculty: "", days: "7", cadence: "weekly", hour: "7", formats: ["csv"] as string[] });
  const params = () => TYPES[f.type]!.needs === "run" ? { run_id: f.run, days: Number(f.days) } : { faculty_id: f.faculty || null, days: Number(f.days) };
  const validate = () => {
    if (TYPES[f.type]!.needs === "run" && !f.run) throw new Error(th ? "กรุณาเลือกรอบการสอน" : "Pick a run");
    if (!(Number(f.days) >= 1 && Number(f.days) <= 365)) throw new Error(th ? "จำนวนวัน 1–365" : "Days 1–365");
    if (!f.formats.length) throw new Error(th ? "เลือกอย่างน้อย 1 รูปแบบ" : "Pick a format");
  };
  const now = useMutation({
    mutationFn: async () => { validate(); const { data, error } = await supabase.rpc("run_report_now", { _type: f.type, _params: params(), _formats: f.formats }); if (error) throw error; return data as string; },
    onSuccess: async (id) => {
      const r = (await supabase.from("report_runs").select("status, error").eq("id", id).single()).data;
      if (r?.status === "succeeded") toast.success(th ? "สร้างรายงานสำเร็จ" : "Report ready"); else toast.error((th ? "สร้างรายงานไม่สำเร็จ: " : "Failed: ") + friendlyError(r?.error ?? "", locale));
      q.refetch();
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const save = useMutation({
    mutationFn: async () => { validate(); if (!f.name.trim()) throw new Error(th ? "กรุณาตั้งชื่อ" : "Name required");
      const { error } = await supabase.rpc("save_report_schedule", { _name: f.name, _type: f.type, _params: params(), _cadence: f.cadence, _hour: Number(f.hour), _formats: f.formats }); if (error) throw error; },
    onSuccess: () => { toast.success(th ? "ตั้งรายงานแล้ว" : "Scheduled"); q.refetch(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("report_schedules").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => q.refetch(),
  });
  const fetchData = async (id: string) => (await supabase.from("report_runs").select("data").eq("id", id).single()).data?.data as ReportData;
  const get = async (id: string, fmt: string) => {
    const d = await fetchData(id);
    if (!d) return;
    const name = `report-${id.slice(0, 8)}`;
    if (fmt === "csv") download(name + ".csv", reportCsv(d), "text/csv;charset=utf-8");
    else if (fmt === "xlsx") await reportXlsx(d, name);
    else if (!reportPrint(d)) toast.error(th ? "เบราว์เซอร์บล็อกหน้าต่างพิมพ์" : "Popup blocked");
  };

  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const d = q.data!;
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <h1 className="text-3xl font-bold text-brand-ink">{th ? "รายงานตามกำหนดเวลา" : "Scheduled reports"}</h1>
      <section className="grid gap-3 rounded-xl border bg-card p-5 sm:grid-cols-2">
        <div><Label>{th ? "ชื่อรายงาน" : "Name"}</Label><Input value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div><Label>{th ? "ประเภท" : "Type"}</Label><select className={sel} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{th ? v.th : v.en}</option>)}</select></div>
        {TYPES[f.type]!.needs === "run" ? (
          <div><Label>{th ? "รอบการสอน" : "Run"}</Label><select className={sel} value={f.run} onChange={(e) => setF({ ...f, run: e.target.value })}><option value="">—</option>{d.courseRuns.map((r) => <option key={r.id} value={r.id}>{(r.courses as { code: string } | null)?.code} ({r.term})</option>)}</select></div>
        ) : (
          <div><Label>{th ? "คณะ" : "Faculty"}</Label><select className={sel} value={f.faculty} onChange={(e) => setF({ ...f, faculty: e.target.value })}><option value="">{th ? "ทั้งมหาวิทยาลัย (เฉพาะผู้ดูแลกลาง)" : "Whole university (admin)"}</option>{d.faculties.map((x) => <option key={x.id} value={x.id}>{x.name_th}</option>)}</select></div>
        )}
        <div><Label>{th ? "จำนวนวันย้อนหลัง" : "Days"}</Label><Input type="number" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} /></div>
        <div><Label>{th ? "ความถี่" : "Cadence"}</Label><select className={sel} value={f.cadence} onChange={(e) => setF({ ...f, cadence: e.target.value })}><option value="daily">{th ? "รายวัน" : "Daily"}</option><option value="weekly">{th ? "รายสัปดาห์ (จันทร์)" : "Weekly (Mon)"}</option><option value="monthly">{th ? "รายเดือน (วันที่ 1)" : "Monthly (1st)"}</option></select></div>
        <div><Label>{th ? "เวลา (Asia/Bangkok)" : "Hour (Bangkok)"}</Label><select className={sel} value={f.hour} onChange={(e) => setF({ ...f, hour: e.target.value })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}</select></div>
        <div className="flex items-center gap-4 sm:col-span-2">
          {["csv", "xlsx", "pdf"].map((x) => <label key={x} className="flex items-center gap-1 text-sm"><input type="checkbox" checked={f.formats.includes(x)} onChange={(e) => setF({ ...f, formats: e.target.checked ? [...f.formats, x] : f.formats.filter((y) => y !== x) })} />{x.toUpperCase()}</label>)}
        </div>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button onClick={() => now.mutate()} disabled={now.isPending}>{th ? "สร้างตอนนี้" : "Run now"}</Button>
          <Button variant="outline" onClick={() => save.mutate()} disabled={save.isPending}>{th ? "ตั้งเวลาอัตโนมัติ" : "Schedule"}</Button>
        </div>
        <p className="text-xs text-muted-foreground sm:col-span-2">{th ? "รายงานอัตโนมัติสร้างโดยรอบตรวจรายชั่วโมง (ล่าช้าได้ไม่เกิน 1 ชั่วโมง) ด้วยสิทธิ์ของผู้ตั้ง และแจ้งในระบบเมื่อพร้อม ยังไม่ส่งทางอีเมลจนกว่าจะเชื่อมผู้ให้บริการอีเมล · PDF ใช้การพิมพ์ของเบราว์เซอร์ (บันทึกเป็น PDF)" : "Runs hourly as the owner; in-app notice when ready; email not connected; PDF via browser print."}</p>
      </section>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-2 font-semibold">{th ? "กำหนดการ" : "Schedules"}</h2>
        {!d.schedules.length ? <EmptyState message={th ? "ยังไม่มีกำหนดการ" : "No schedules"} /> : (
          <ul className="divide-y text-sm">{d.schedules.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 py-2"><span className="font-medium">{s.name}</span><Badge variant="outline">{TYPES[s.report_type]?.[locale]}</Badge><span className="text-muted-foreground">{s.cadence} · {String(s.hour_local).padStart(2, "0")}:00 · {s.formats.join("/").toUpperCase()}</span>
              <span className="text-xs text-muted-foreground">{th ? "ครั้งถัดไป" : "next"} {fmtBangkok(s.next_run_at, locale)}</span>
              <Button size="icon" variant="ghost" className="ml-auto" aria-label={th ? "ลบ" : "Delete"} onClick={() => del.mutate(s.id)}><Trash2 className="h-4 w-4" /></Button></li>
          ))}</ul>
        )}
      </section>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-2 font-semibold">{th ? "ประวัติการสร้างรายงาน" : "Report runs"}</h2>
        {!d.runs.length ? <EmptyState message={th ? "ยังไม่มีรายงาน" : "No runs"} /> : (
          <ul className="divide-y text-sm">{d.runs.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 py-2">
              <span>{fmtBangkok(r.started_at, locale)}</span><Badge variant="outline">{TYPES[r.report_type]?.[locale] ?? r.report_type}</Badge>
              <Badge variant={r.status === "succeeded" ? "default" : r.status === "failed" ? "destructive" : "secondary"}>{r.status}</Badge>
              {r.schedule_id && <span className="text-xs text-muted-foreground">{th ? "อัตโนมัติ" : "scheduled"}</span>}
              {r.status === "succeeded" && <span className="text-muted-foreground">{r.row_count} {th ? "แถว" : "rows"}</span>}
              {r.error && <span className="text-xs text-destructive">{friendlyError(r.error, locale)}</span>}
              {r.status === "succeeded" && <span className="ml-auto flex gap-1">{r.formats.map((x) => <Button key={x} size="sm" variant="outline" onClick={() => get(r.id, x)}>{x.toUpperCase()}</Button>)}</span>}
            </li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}

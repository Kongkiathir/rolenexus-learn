import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Download, FileBarChart } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { KpiCard, type Kpi } from "@/components/analytics/KpiCard";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { friendlyError, useI18n, type Locale } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";
import { download, reportCsv } from "@/lib/report-export";

export const Route = createFileRoute("/_authenticated/analytics")({
  head: () => ({
    meta: [
      { title: "Learning Analytics และ Dashboard — RUS-EdX" },
      { name: "description", content: "Completion Rate เวลาเรียนจริง ผู้ไม่เข้าเรียน รายได้ หลักสูตรยอดนิยม Cohort และภูมิภาค พร้อมสูตรและตัวหาร" },
      { property: "og:title", content: "Learning Analytics — RUS-EdX" },
      { property: "og:description", content: "Dashboard ผู้สอนและผู้บริหาร" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AnalyticsPage,
});

const sel = "h-9 rounded-md border border-input bg-background px-2 text-sm";

function AnalyticsPage() {
  const { locale } = useI18n();
  const th = locale === "th";
  const { data: account, isLoading } = useAccount();
  if (isLoading) return <LoadingState />;
  const roles = account?.roles ?? [];
  const isTeacher = roles.some((r) => ["admin", "faculty_admin", "instructor"].includes(r.role));
  const isExec = roles.some((r) => r.role === "admin" || r.role === "faculty_admin");
  if (!isTeacher) return <div className="mx-auto max-w-3xl p-6"><EmptyState message={th ? "เฉพาะผู้สอนและผู้บริหาร" : "Staff only"} /></div>;
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold text-brand-ink">{th ? "Learning Analytics" : "Learning analytics"}</h1>
        <Button asChild variant="outline" size="sm" className="ml-auto"><Link to="/reports"><FileBarChart className="mr-1 h-4 w-4" />{th ? "รายงานตามกำหนดเวลา" : "Scheduled reports"}</Link></Button>
      </div>
      <p className="text-sm text-muted-foreground">{th ? "เวลาเรียนนับเฉพาะช่วงที่แท็บเปิดอยู่ด้านหน้าและมีการใช้งาน (heartbeat ทุก 30 วินาที, idle เกิน 5 นาทีไม่นับ) — การเปิดหน้าทิ้งไว้ไม่นับเป็นเวลาเรียน" : "Only visible, active time counts (30 s heartbeat, 5 min idle timeout)."}</p>
      <Tabs defaultValue="teacher">
        <TabsList>
          <TabsTrigger value="teacher">{th ? "ผู้สอน" : "Instructor"}</TabsTrigger>
          {isExec && <TabsTrigger value="exec">{th ? "ผู้บริหาร" : "Executive"}</TabsTrigger>}
          {isExec && <TabsTrigger value="cohort">Cohort</TabsTrigger>}
        </TabsList>
        <TabsContent value="teacher" className="mt-4"><TeacherTab roles={roles} isAdmin={!!account?.isAdmin} locale={locale} /></TabsContent>
        {isExec && <TabsContent value="exec" className="mt-4"><ExecTab roles={roles} isAdmin={!!account?.isAdmin} locale={locale} /></TabsContent>}
        {isExec && <TabsContent value="cohort" className="mt-4"><CohortTab roles={roles} isAdmin={!!account?.isAdmin} locale={locale} /></TabsContent>}
      </Tabs>
    </div>
  );
}

type Role = { role: string; faculty_id: string | null; course_id: string | null };

function TeacherTab({ roles, isAdmin, locale }: { roles: Role[]; isAdmin: boolean; locale: Locale }) {
  const th = locale === "th";
  const runs = useQuery({
    queryKey: ["an-runs"],
    queryFn: async () => {
      const { data, error } = await supabase.from("course_runs").select("id, term, is_demo, course_id, courses(code, title_th, faculty_id)").order("starts_on", { ascending: false }).limit(500);
      if (error) throw error;
      const fac = new Set(roles.filter((r) => r.role === "faculty_admin").map((r) => r.faculty_id));
      const crs = new Set(roles.filter((r) => ["instructor", "faculty_admin"].includes(r.role)).map((r) => r.course_id));
      return data.filter((r) => isAdmin || crs.has(r.course_id) || fac.has((r.courses as { faculty_id: string } | null)?.faculty_id ?? ""));
    },
  });
  const [run, setRun] = useState("");
  const d = useQuery({
    queryKey: ["an-teacher", run],
    enabled: !!run,
    queryFn: async () => {
      const [a, b] = await Promise.all([supabase.rpc("teacher_dashboard", { _run: run }), supabase.rpc("inactive_learners", { _run: run, _days: 7 })]);
      if (a.error) throw a.error;
      if (b.error) throw b.error;
      return { dash: a.data as Record<string, any>, inactive: b.data };
    },
  });
  if (runs.isLoading) return <LoadingState />;
  if (runs.error) return <ErrorState message={friendlyError(runs.error, locale)} onRetry={() => runs.refetch()} />;
  return (
    <div className="space-y-4">
      <select className={sel} value={run} onChange={(e) => setRun(e.target.value)} aria-label={th ? "เลือกรอบการสอน" : "Pick run"}>
        <option value="">{th ? "— เลือกรอบการสอน —" : "— pick a run —"}</option>
        {runs.data!.map((r) => { const c = r.courses as { code: string; title_th: string } | null; return <option key={r.id} value={r.id}>{c?.code} {c?.title_th} ({r.term}){r.is_demo ? " · DEMO" : ""}</option>; })}
      </select>
      {!run ? <EmptyState message={th ? "เลือกรอบการสอนเพื่อดูข้อมูล" : "Pick a run"} /> : d.isLoading ? <LoadingState /> : d.error ? <ErrorState message={friendlyError(d.error, locale)} onRetry={() => d.refetch()} /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard label={th ? "ผู้ลงทะเบียน" : "Enrolled"} kpi={d.data!.dash['enrolled'] as Kpi} locale={locale} />
            <KpiCard label="Completion Rate" kpi={d.data!.dash['completion_rate'] as Kpi} unit="%" locale={locale} />
            <KpiCard label={th ? "ความก้าวหน้าเฉลี่ย" : "Avg progress"} kpi={d.data!.dash['avg_progress'] as Kpi} unit="%" locale={locale} />
            <KpiCard label={th ? "ผู้เรียน active 7 วัน" : "Active 7d"} kpi={d.data!.dash['active_7d'] as Kpi} unit="%" locale={locale} />
            <KpiCard label={th ? "เวลาเรียนจริง 7 วัน (นาที)" : "Active minutes 7d"} kpi={d.data!.dash['active_minutes_7d'] as Kpi} locale={locale} />
            <KpiCard label={th ? "เฉลี่ยต่อผู้เรียน active (นาที)" : "Avg min / active learner"} kpi={d.data!.dash['avg_active_minutes_7d'] as Kpi} locale={locale} />
            <KpiCard label={th ? "ไม่เข้าเรียนเกิน 7 วัน" : "Inactive > 7 days"} kpi={d.data!.dash['inactive_7d'] as Kpi} locale={locale} />
          </div>
          <section className="rounded-xl border bg-card p-4">
            <h2 className="mb-2 font-semibold">{th ? "อัตราผ่านรายบทเรียน" : "Per-lesson completion"}</h2>
            {!(d.data!.dash['lessons'] as any[]).length ? <EmptyState message={th ? "ยังไม่มีบทเรียนที่เผยแพร่" : "No published lessons"} /> : (
              <ul className="space-y-1 text-sm">{(d.data!.dash['lessons'] as Array<{ lesson_id: string; title: string; kind: string; completed: number }>).map((l) => {
                const n = Number((d.data!.dash['enrolled'] as Kpi).value ?? 0); const pct = n ? Math.round((100 * l.completed) / n) : 0;
                return <li key={l.lesson_id} className="flex items-center gap-2"><span className="w-56 truncate">{l.title}</span><div className="h-2 flex-1 rounded bg-muted"><div className="h-2 rounded bg-primary" style={{ width: `${pct}%` }} /></div><span className="w-20 text-right">{l.completed}/{n}</span></li>;
              })}</ul>
            )}
          </section>
          <section className="rounded-xl border bg-card p-4">
            <div className="mb-2 flex items-center gap-2"><h2 className="font-semibold">{th ? "รายชื่อผู้ไม่เข้าเรียนเกิน 7 วัน" : "Inactive > 7 days"}</h2>
              <Button size="sm" variant="outline" className="ml-auto" disabled={!d.data!.inactive.length} onClick={() => download("inactive.csv", reportCsv({ columns: ["email", "full_name", "last_activity", "days_inactive", "never_active"], rows: d.data!.inactive as any }), "text/csv;charset=utf-8")}><Download className="mr-1 h-4 w-4" />CSV</Button></div>
            {!d.data!.inactive.length ? <EmptyState message={th ? "ไม่มีผู้ไม่เข้าเรียนเกิน 7 วัน" : "None"} /> : (
              <table className="w-full text-sm"><thead><tr className="text-left text-muted-foreground"><th className="p-1">{th ? "ผู้เรียน" : "Learner"}</th><th className="p-1">{th ? "กิจกรรมล่าสุด" : "Last activity"}</th><th className="p-1 text-right">{th ? "วัน" : "Days"}</th></tr></thead>
                <tbody>{d.data!.inactive.map((x) => <tr key={x.user_id} className="border-t"><td className="p-1">{x.full_name ?? "—"}<div className="text-xs text-muted-foreground">{x.email}</div></td><td className="p-1">{x.never_active ? <Badge variant="outline">{th ? "ไม่เคยเข้าเรียน" : "Never active"}</Badge> : fmtBangkok(x.last_activity!, locale)}</td><td className="p-1 text-right">{x.days_inactive}</td></tr>)}</tbody></table>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function useScope(roles: Role[], isAdmin: boolean) {
  const fq = useQuery({ queryKey: ["faculties-list"], queryFn: async () => (await supabase.from("faculties").select("id, name_th").order("name_th")).data ?? [] });
  const mine = new Set(roles.filter((r) => r.role === "faculty_admin").map((r) => r.faculty_id));
  const options = (fq.data ?? []).filter((f) => isAdmin || mine.has(f.id));
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const [faculty, setFaculty] = useState<string>(isAdmin ? "" : [...mine][0] ?? "");
  const [from, setFrom] = useState(iso(new Date(Date.now() - 90 * 86400_000)));
  const [to, setTo] = useState(iso(new Date()));
  return { options, faculty, setFaculty, from, setFrom, to, setTo };
}

function ScopeBar({ s, isAdmin, th }: { s: ReturnType<typeof useScope>; isAdmin: boolean; th: boolean }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div><Label>{th ? "ขอบเขต" : "Scope"}</Label>
        <select className={sel + " block"} value={s.faculty} onChange={(e) => s.setFaculty(e.target.value)}>
          {isAdmin && <option value="">{th ? "ทั้งมหาวิทยาลัย" : "Whole university"}</option>}
          {s.options.map((f) => <option key={f.id} value={f.id}>{f.name_th}</option>)}
        </select></div>
      <div><Label>{th ? "ตั้งแต่" : "From"}</Label><Input type="date" value={s.from} onChange={(e) => s.setFrom(e.target.value)} /></div>
      <div><Label>{th ? "ถึง" : "To"}</Label><Input type="date" value={s.to} onChange={(e) => s.setTo(e.target.value)} /></div>
    </div>
  );
}

const REGION: Record<string, { th: string; en: string; area: string }> = {
  north: { th: "เหนือ", en: "North", area: "n" }, northeast: { th: "ตะวันออกเฉียงเหนือ", en: "Northeast", area: "ne" },
  west: { th: "ตะวันตก", en: "West", area: "w" }, central: { th: "กลาง", en: "Central", area: "c" },
  east: { th: "ตะวันออก", en: "East", area: "e" }, south: { th: "ใต้", en: "South", area: "s" },
};

function RegionMap({ regions, unknown, note, locale }: { regions: Array<{ region: string; learners: number | null; suppressed: boolean }>; unknown: number; note: string; locale: Locale }) {
  const th = locale === "th";
  const max = Math.max(1, ...regions.map((r) => r.learners ?? 0));
  const by = Object.fromEntries(regions.map((r) => [r.region, r]));
  return (
    <section className="rounded-xl border bg-card p-4">
      <h2 className="mb-1 font-semibold">{th ? "ผู้เรียนตามภูมิภาค" : "Learners by region"}</h2>
      <p className="mb-3 text-xs text-muted-foreground">{note} · {th ? "แผนภาพภูมิภาคแบบย่อ ไม่ใช่แผนที่มาตราส่วน" : "Schematic region map"} · {th ? "ไม่ระบุจังหวัด" : "No province"}: {unknown}</p>
      <div className="mx-auto grid max-w-sm gap-1.5 text-center text-xs" style={{ gridTemplateAreas: '". n ne" "w c ne" "w c e" ". s ."', gridTemplateColumns: "1fr 1fr 1fr" }}>
        {Object.entries(REGION).map(([k, v]) => {
          const r = by[k];
          const val = r?.learners ?? 0;
          return (
            <div key={k} style={{ gridArea: v.area, opacity: r ? 0.35 + (0.65 * val) / max : 1 }} className={`flex min-h-16 flex-col items-center justify-center rounded-md p-2 ${r && !r.suppressed ? "bg-primary text-primary-foreground" : "border bg-muted text-muted-foreground"}`}>
              <span className="font-medium">{th ? v.th : v.en}</span>
              <span>{!r ? (th ? "ไม่มีข้อมูล" : "no data") : r.suppressed ? "< 5" : r.learners}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ExecTab({ roles, isAdmin, locale }: { roles: Role[]; isAdmin: boolean; locale: Locale }) {
  const th = locale === "th";
  const s = useScope(roles, isAdmin);
  const q = useQuery({
    queryKey: ["an-exec", s.faculty, s.from, s.to],
    enabled: isAdmin || !!s.faculty,
    queryFn: async () => { const { data, error } = await supabase.rpc("exec_dashboard", { _faculty: (s.faculty || null) as string, _from: s.from, _to: s.to }); if (error) throw error; return data as Record<string, any>; },
  });
  const rev = q.data?.['revenue'] as { series?: Array<{ period: string; revenue: number; refunds: number }> } | null | undefined;
  const revTotal = useMemo(() => (rev?.series ?? []).reduce((a, x) => a + Number(x['revenue'] ?? 0), 0), [rev]);
  return (
    <div className="space-y-4">
      <ScopeBar s={s} isAdmin={isAdmin} th={th} />
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} /> : !q.data ? null : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard label={th ? "การลงทะเบียน" : "Enrollments"} kpi={q.data['enrollments']} locale={locale} />
            <KpiCard label="Completion Rate" kpi={q.data['completion_rate']} unit="%" locale={locale} />
            <KpiCard label={th ? "ผู้เรียน active" : "Active learners"} kpi={q.data['active_learners']} locale={locale} />
            <div className="rounded-xl border bg-card p-4">
              <div className="text-sm text-muted-foreground">{th ? "รายได้ (รับรู้แล้ว)" : "Recognised revenue"}</div>
              <div className="mt-1 text-3xl font-bold text-brand-ink">{rev ? revTotal.toLocaleString("th-TH", { maximumFractionDigits: 2 }) + " ฿" : "—"}</div>
              <p className="mt-2 text-xs text-muted-foreground">{th ? "สูตร: ผลรวมรายได้จากบัญชีแยกประเภท (ledger) ที่ยืนยันการรับเงินแล้ว ไม่รวมยอดค้างชำระและ DEMO · " : "Ledger revenue only · "}{q.data['period']}</p>
              {(rev?.series ?? []).map((x) => <div key={x['period']} className="text-xs">{x['period']}: {Number(x['revenue']).toLocaleString("th-TH")} ฿</div>)}
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-xl border bg-card p-4">
              <h2 className="mb-2 font-semibold">{th ? "หลักสูตรยอดนิยม (ตามจำนวนลงทะเบียน)" : "Popular courses"}</h2>
              {!q.data['popular'].length ? <EmptyState message={th ? "ไม่มีการลงทะเบียนในช่วงนี้" : "No enrollments"} /> : (
                <ol className="space-y-1 text-sm">{(q.data['popular'] as Array<{ course_id: string; code: string; title: string; enrollments: number; completion_rate: number }>).map((c, i) => (
                  <li key={c.course_id} className="flex gap-2"><span className="w-5 text-muted-foreground">{i + 1}.</span><span className="flex-1">{c.code} {c.title}</span><span>{c.enrollments}</span><Badge variant="outline">{c.completion_rate}%</Badge></li>
                ))}</ol>
              )}
            </section>
            <RegionMap regions={q.data['regions']} unknown={q.data['region_unknown']} note={q.data['region_note']} locale={locale} />
          </div>
          {isAdmin && !s.faculty && (
            <section className="rounded-xl border bg-card p-4">
              <h2 className="mb-2 font-semibold">{th ? "แยกตามคณะ" : "By faculty"}</h2>
              <ul className="text-sm">{(q.data['faculties'] as Array<{ faculty_id: string; name: string; enrollments: number; completion_rate: number | null }>).map((f) => <li key={f.faculty_id} className="flex gap-2 border-t py-1"><span className="flex-1">{f.name}</span><span>{f.enrollments}</span><Badge variant="outline">{f.completion_rate ?? "—"}%</Badge></li>)}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function CohortTab({ roles, isAdmin, locale }: { roles: Role[]; isAdmin: boolean; locale: Locale }) {
  const th = locale === "th";
  const s = useScope(roles, isAdmin);
  const q = useQuery({
    queryKey: ["an-cohort", s.faculty, s.from, s.to],
    enabled: isAdmin || !!s.faculty,
    queryFn: async () => { const { data, error } = await supabase.rpc("cohort_analysis", { _faculty: (s.faculty || null) as string, _from: s.from, _to: s.to }); if (error) throw error; return data as { cohorts: Array<{ cohort: string; size: number; weeks: Array<number | null> }>; formula: string; period: string; computed_at: string }; },
  });
  return (
    <div className="space-y-4">
      <ScopeBar s={s} isAdmin={isAdmin} th={th} />
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} /> : !q.data ? null : (
        <section className="overflow-x-auto rounded-xl border bg-card p-4">
          <p className="mb-2 text-xs text-muted-foreground">{q.data.formula} · {q.data['period']} · {th ? "ปรับปรุงเมื่อ" : "updated"} {fmtBangkok(q.data.computed_at, locale)} · {th ? "สัปดาห์ที่ยังไม่ครบแสดง —" : "incomplete weeks shown as —"}</p>
          {!q.data.cohorts.length ? <EmptyState message={th ? "ไม่มี cohort ในช่วงนี้" : "No cohorts"} /> : (
            <table className="w-full text-sm">
              <thead><tr className="text-muted-foreground"><th className="p-1 text-left">Cohort</th><th className="p-1">n</th>{Array.from({ length: 8 }, (_, i) => <th key={i} className="p-1">W{i + 1}</th>)}</tr></thead>
              <tbody>{q.data.cohorts.map((c) => (
                <tr key={c.cohort} className="border-t"><td className="p-1">{c.cohort}</td><td className="p-1 text-center">{c.size}</td>
                  {c.weeks.map((w, i) => <td key={i} className="p-1 text-center" style={w == null ? undefined : { background: `color-mix(in oklab, var(--primary) ${Math.round(w)}%, transparent)` }}>{w == null ? "—" : `${w}%`}</td>)}</tr>
              ))}</tbody>
            </table>
          )}
        </section>
      )}
    </div>
  );
}

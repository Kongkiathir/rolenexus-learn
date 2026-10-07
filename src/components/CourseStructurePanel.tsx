import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { AccessBadge, KindLabel, ProgressBar, RequirementLabel } from "@/components/catalog-ui";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { progressSchema } from "@/lib/validation";

/** Programs containing this course, its runs, and enrollment progress. */
export function CourseStructurePanel({ courseId, canTeach, uid }: { courseId: string; canTeach: boolean; uid: string }) {
  const { pick, locale } = useI18n();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["course-structure", courseId],
    queryFn: async () => {
      const [links, runs] = await Promise.all([
        supabase.from("program_courses").select("requirement, programs(id, code, title_th, title_en, kind, is_demo)").eq("course_id", courseId),
        supabase.from("course_runs").select("*").eq("course_id", courseId).order("term"),
      ]);
      if (links.error || runs.error) throw links.error ?? runs.error;
      const runIds = (runs.data ?? []).map((r) => r.id);
      const enr = runIds.length
        ? await supabase.from("run_enrollments").select("*").in("run_id", runIds).order("created_at")
        : { data: [], error: null };
      if (enr.error) throw enr.error;
      return { links: links.data ?? [], runs: runs.data ?? [], enrollments: enr.data ?? [] };
    },
  });

  if (q.isLoading) return <LoadingState />;
  if (q.isError) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const d = q.data!;
  const mine = d.enrollments.filter((e) => e.user_id === uid);

  return (
    <div className="mt-8 space-y-6">
      <section>
        <h2 className="mb-3 text-xl font-semibold">{locale === "th" ? "อยู่ในชุดวิชา / หลักสูตร" : "Part of programs"}</h2>
        {!d.links.length ? <EmptyState message={locale === "th" ? "รายวิชานี้ยังไม่อยู่ในชุดวิชาใด" : "Not in any program yet"} /> : (
          <ul className="flex flex-wrap gap-2">
            {d.links.map((l) => l.programs && (
              <li key={l.programs.id}>
                <Link to="/programs/$programId" params={{ programId: l.programs.id }} className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm hover:border-primary">
                  <KindLabel kind={l.programs.kind} /> {pick(l.programs.title_th, l.programs.title_en)} <RequirementLabel r={l.requirement} />
                  {l.programs.is_demo && <DemoBadge />}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {mine.length > 0 && (
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 font-semibold">{locale === "th" ? "ความก้าวหน้าของฉัน" : "My progress"}</h2>
          {mine.map((e) => (
            <div key={e.id} className="mb-2">
              <ProgressBar value={e.progress_pct} label={`${d.runs.find((r) => r.id === e.run_id)?.term ?? ""} ${e.passed ? (locale === "th" ? "· ผ่านแล้ว" : "· passed") : ""}`} />
            </div>
          ))}
        </section>
      )}

      <section>
        <h2 className="mb-3 text-xl font-semibold">{locale === "th" ? "รอบการสอน (Course Run)" : "Course runs"}</h2>
        {!d.runs.length ? <EmptyState message={locale === "th" ? "ยังไม่มีรอบการสอน" : "No runs yet"} /> : (
          <div className="space-y-3">
            {d.runs.map((r) => (
              <div key={r.id} className="rounded-xl border bg-card p-4">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <b>{r.term}</b><span className="text-muted-foreground">{r.starts_on} → {r.ends_on}</span>
                  <span className="rounded bg-muted px-2 py-0.5 text-xs">{r.status}</span>
                  <AccessBadge access={r.access} price={Number(r.price)} />
                  {r.is_demo && <DemoBadge />}
                </div>
                {canTeach && <EnrollmentTable rows={d.enrollments.filter((e) => e.run_id === r.id)} onSaved={() => qc.invalidateQueries({ queryKey: ["course-structure", courseId] })} />}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function EnrollmentTable({ rows, onSaved }: { rows: { id: string; user_id: string; progress_pct: number; passed: boolean }[]; onSaved: () => void }) {
  const { locale } = useI18n();
  if (!rows.length) return <p className="mt-2 text-sm text-muted-foreground">{locale === "th" ? "ยังไม่มีผู้ลงทะเบียน" : "No enrollments"}</p>;
  return (
    <ul className="mt-3 divide-y">
      {rows.map((r) => <EnrollmentRow key={r.id} row={r} onSaved={onSaved} />)}
    </ul>
  );
}

function EnrollmentRow({ row, onSaved }: { row: { id: string; user_id: string; progress_pct: number; passed: boolean }; onSaved: () => void }) {
  const { locale } = useI18n();
  const [pct, setPct] = useState(String(row.progress_pct));
  const [passed, setPassed] = useState(row.passed);
  const save = useMutation({
    mutationFn: async () => {
      const p = progressSchema.safeParse({ progress_pct: Number(pct), passed });
      if (!p.success) throw new Error(locale === "th" ? "ความก้าวหน้าต้องเป็นจำนวนเต็ม 0–100" : "Progress must be 0–100");
      const { error } = await supabase.from("run_enrollments").update({ ...p.data, completed_at: p.data.passed ? new Date().toISOString() : null }).eq("id", row.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success(locale === "th" ? "บันทึกแล้ว" : "Saved"); onSaved(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  return (
    <li className="flex flex-wrap items-center gap-3 py-2 text-sm">
      <span className="font-mono text-xs text-muted-foreground">{row.user_id.slice(0, 8)}</span>
      <Input className="h-8 w-20" type="number" min={0} max={100} value={pct} onChange={(e) => setPct(e.target.value)} aria-label="progress" />
      <label className="flex items-center gap-1"><Switch checked={passed} onCheckedChange={setPassed} />{locale === "th" ? "ผ่าน" : "Passed"}</label>
      <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => save.mutate()}>{locale === "th" ? "บันทึก" : "Save"}</Button>
    </li>
  );
}

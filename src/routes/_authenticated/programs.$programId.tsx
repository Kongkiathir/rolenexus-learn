import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Circle } from "lucide-react";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { AccessBadge, KindLabel, ProgressBar, RequirementLabel } from "@/components/catalog-ui";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/programs/$programId")({
  head: () => ({
    meta: [
      { title: "ชุดวิชา — RUS-EdX" },
      { name: "description", content: "รายละเอียดชุดวิชาและความก้าวหน้าของคุณ" },
      { property: "og:title", content: "ชุดวิชา — RUS-EdX" },
      { property: "og:description", content: "รายละเอียดชุดวิชาและความก้าวหน้า" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProgramPage,
});

interface ProgressJson {
  courses: { course_id: string; requirement: "required" | "elective"; progress: number; passed: boolean }[];
  required_total: number;
  required_passed: number;
  elective_total: number;
  elective_passed: number;
  min_electives: number;
  misconfigured: boolean;
  percent: number;
  passed: boolean;
}

function ProgramPage() {
  const { programId } = Route.useParams();
  const { pick, locale } = useI18n();
  const q = useQuery({
    queryKey: ["program", programId],
    queryFn: async () => {
      const [p, prog, courses] = await Promise.all([
        supabase.from("programs").select("*").eq("id", programId).maybeSingle(),
        supabase.rpc("program_progress", { _program: programId }),
        supabase.rpc("catalog_courses"),
      ]);
      if (p.error) throw p.error;
      if (!p.data) return null;
      if (prog.error) throw prog.error;
      return { program: p.data, progress: prog.data as unknown as ProgressJson, courses: courses.data ?? [] };
    },
  });

  if (q.isLoading) return <LoadingState />;
  if (q.isError) return <div className="mx-auto max-w-3xl p-6"><ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} /></div>;
  if (!q.data) return <div className="mx-auto max-w-3xl p-6"><EmptyState message={locale === "th" ? "ไม่พบชุดวิชา" : "Program not found"} /></div>;
  const { program, progress, courses } = q.data;
  const name = (id: string) => {
    const c = courses.find((x) => x.id === id);
    return c ? `${c.code} ${pick(c.title_th, c.title_en)}` : id.slice(0, 8);
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <div className="flex flex-wrap items-center gap-2">
        <KindLabel kind={program.kind} />
        <AccessBadge access={program.access} price={Number(program.price)} />
        {program.is_demo && <DemoBadge />}
      </div>
      <h1 className="mt-2 text-3xl font-bold text-brand-ink">{pick(program.title_th, program.title_en)}</h1>

      <section className="mt-6 rounded-xl border bg-card p-5 shadow-card">
        <ProgressBar value={progress.percent} label={locale === "th" ? "ความก้าวหน้ารวมของชุดวิชา" : "Overall progress"} />
        <div className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
          <p>{locale === "th" ? "วิชาบังคับ" : "Required"}: <b>{progress.required_passed}/{progress.required_total}</b></p>
          <p>{locale === "th" ? "วิชาเลือก" : "Electives"}: <b>{Math.min(progress.elective_passed, progress.min_electives)}/{progress.min_electives}</b></p>
          <p className={progress.passed ? "font-semibold text-success" : "text-muted-foreground"}>
            {progress.passed ? (locale === "th" ? "ผ่านชุดวิชาแล้ว" : "Completed") : locale === "th" ? "ยังไม่ผ่าน" : "In progress"}
          </p>
        </div>
        {progress.misconfigured && (
          <p role="alert" className="mt-3 rounded-md bg-warning/20 p-2 text-sm">
            {locale === "th" ? "ชุดวิชานี้กำหนดจำนวนวิชาเลือกมากกว่าวิชาเลือกที่มี กรุณาแจ้งผู้ดูแลคณะ" : "This program requires more electives than it contains."}
          </p>
        )}
      </section>

      <section className="mt-6 space-y-3">
        {progress.courses.length === 0 && <EmptyState message={locale === "th" ? "ยังไม่มีรายวิชาในชุดนี้" : "No courses yet"} />}
        {progress.courses.map((c) => (
          <div key={c.course_id} className="rounded-xl border bg-card p-4">
            <div className="mb-2 flex items-center gap-2">
              {c.passed ? <CheckCircle2 className="h-5 w-5 text-success" /> : <Circle className="h-5 w-5 text-muted-foreground" />}
              <RequirementLabel r={c.requirement} />
              <span className="font-medium">{name(c.course_id)}</span>
            </div>
            <ProgressBar value={c.progress} label={locale === "th" ? "ความก้าวหน้ารายวิชา" : "Course progress"} />
          </div>
        ))}
      </section>
    </div>
  );
}

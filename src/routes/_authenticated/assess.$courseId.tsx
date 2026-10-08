import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { QuestionBank } from "@/components/assess/QuestionBank";
import { QuizManager } from "@/components/assess/QuizManager";
import { AssignmentManager } from "@/components/assess/AssignmentManager";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { GbStatusBadge } from "@/components/grades/gb-shared";

export const Route = createFileRoute("/_authenticated/assess/$courseId")({
  head: () => ({
    meta: [
      { title: "คลังข้อสอบและงานมอบหมาย — RUS-EdX" },
      { name: "description", content: "จัดการคลังข้อสอบ แบบทดสอบแบบสุ่มตามสัดส่วน ผลสอบ วิเคราะห์ข้อสอบ และตรวจงานตาม rubric" },
      { property: "og:title", content: "คลังข้อสอบและงานมอบหมาย — RUS-EdX" },
      { property: "og:description", content: "เครื่องมือประเมินผลสำหรับผู้สอน" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AssessPage,
});

function AssessPage() {
  const { courseId } = Route.useParams();
  const { locale } = useI18n();
  const th = locale === "th";
  const q = useQuery({
    queryKey: ["assess-course", courseId],
    queryFn: async () => {
      const uid = (await supabase.auth.getUser()).data.user!.id;
      const [c, t] = await Promise.all([
        supabase.from("courses").select("id, code, title_th, title_en").eq("id", courseId).maybeSingle(),
        supabase.rpc("can_teach_course", { _uid: uid, _course: courseId }),
      ]);
      if (c.error) throw c.error;
      return { course: c.data, canTeach: !!t.data };
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  if (!q.data?.course || !q.data.canTeach) return <div className="mx-auto max-w-3xl p-6"><EmptyState message={th ? "เฉพาะผู้สอน/ผู้ดูแลของรายวิชานี้" : "Course staff only"} /></div>;
  const c = q.data.course;
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-8">
      <Link to="/courses/$courseId" params={{ courseId }} className="text-sm text-muted-foreground hover:underline">← {c.code}</Link>
      <h1 className="text-3xl font-bold text-brand-ink">{th ? "การประเมินผล" : "Assessment"} · {th ? c.title_th : c.title_en || c.title_th}</h1>
      <Tabs defaultValue="bank">
        <TabsList className="flex-wrap">
          <TabsTrigger value="bank">{th ? "คลังข้อสอบ" : "Question bank"}</TabsTrigger>
          <TabsTrigger value="quizzes">{th ? "แบบทดสอบ" : "Quizzes"}</TabsTrigger>
          <TabsTrigger value="assignments">{th ? "งานมอบหมาย" : "Assignments"}</TabsTrigger>
          <TabsTrigger value="gradebook">{th ? "สมุดคะแนน" : "Gradebook"}</TabsTrigger>
        </TabsList>
        <TabsContent value="bank" className="mt-4"><QuestionBank courseId={courseId} /></TabsContent>
        <TabsContent value="quizzes" className="mt-4"><QuizManager courseId={courseId} /></TabsContent>
        <TabsContent value="assignments" className="mt-4"><AssignmentManager courseId={courseId} /></TabsContent>
        <TabsContent value="gradebook" className="mt-4"><RunGradebooks courseId={courseId} th={th} /></TabsContent>
      </Tabs>
    </div>
  );
}

function RunGradebooks({ courseId, th }: { courseId: string; th: boolean }) {
  const q = useQuery({
    queryKey: ["run-gradebooks", courseId],
    queryFn: async () => {
      const r = await supabase.from("course_runs").select("id, term, status, is_demo, gradebooks(status)").eq("course_id", courseId).order("starts_on", { ascending: false });
      if (r.error) throw r.error;
      return r.data;
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={q.error.message} onRetry={() => q.refetch()} />;
  if (!q.data?.length) return <EmptyState message={th ? "ยังไม่มีรอบการสอน" : "No course runs"} />;
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {q.data.map((r) => {
        const gb = Array.isArray(r.gradebooks) ? r.gradebooks[0] : r.gradebooks;
        return (
          <li key={r.id} className="flex flex-wrap items-center gap-3 p-4">
            <span className="font-medium">{r.term}</span>
            <GbStatusBadge status={gb?.status ?? "draft"} th={th} />
            <Link to="/grades/$runId" params={{ runId: r.id }} className="ml-auto text-sm text-brand-ink hover:underline">{th ? "เปิดสมุดคะแนน →" : "Open gradebook →"}</Link>
          </li>
        );
      })}
    </ul>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { GbStatusBadge, WorkflowSteps } from "@/components/grades/gb-shared";
import { ComponentsPanel } from "@/components/grades/ComponentsPanel";
import { ScoresPanel } from "@/components/grades/ScoresPanel";
import { PreviewPanel } from "@/components/grades/PreviewPanel";
import { OfficialPanel } from "@/components/grades/OfficialPanel";
import { AppealsPanel } from "@/components/grades/AppealsPanel";
import { JobsPanel } from "@/components/grades/JobsPanel";
import type { GbCtx } from "@/components/grades/types";

export const Route = createFileRoute("/_authenticated/grades/$runId")({
  head: () => ({
    meta: [
      { title: "สมุดคะแนนและการรับรองผลการเรียน — RUS-EdX" },
      { name: "description", content: "องค์ประกอบคะแนน ตัดเกรด Absolute/Curve นำเข้า Excel ส่งรับรอง ประกาศผล แก้ไขหลังประกาศ และอุทธรณ์" },
      { property: "og:title", content: "สมุดคะแนน — RUS-EdX" },
      { property: "og:description", content: "Gradebook และ workflow รับรองผลการเรียน" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: GradebookPage,
});

function GradebookPage() {
  const { runId } = Route.useParams();
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["gb", runId],
    queryFn: async () => {
      const uid = (await supabase.auth.getUser()).data.user!.id;
      const [r, g, staff, cert] = await Promise.all([
        supabase.from("course_runs").select("id, term, course_id, is_demo, courses(code, title_th, title_en)").eq("id", runId).maybeSingle(),
        supabase.from("gradebooks").select("*").eq("run_id", runId).maybeSingle(),
        supabase.rpc("gb_is_staff", { _uid: uid, _run: runId }),
        supabase.rpc("gb_is_certifier", { _uid: uid, _run: runId }),
      ]);
      if (r.error) throw r.error;
      if (g.error) throw g.error;
      return { run: r.data, gb: g.data, isStaff: !!staff.data, isCertifier: !!cert.data, uid };
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const d = q.data!;
  if (!d.run) return <div className="mx-auto max-w-3xl p-6"><EmptyState message={th ? "ไม่พบรอบการสอน หรือคุณไม่มีสิทธิ์" : "Run not found or no access"} /></div>;
  // observers may have read access via RLS; gb row null + not staff = no access
  if (!d.isStaff && !d.gb) return <div className="mx-auto max-w-3xl p-6"><EmptyState message={th ? "เฉพาะผู้สอน/ผู้ดูแลของรายวิชานี้" : "Course staff only"} /></div>;
  const status = d.gb?.status ?? "draft";
  const course = d.run.courses as { code: string; title_th: string; title_en: string | null } | null;
  const ctx: GbCtx = {
    runId, courseId: d.run.course_id, gb: d.gb, status, uid: d.uid, isStaff: d.isStaff, isCertifier: d.isCertifier,
    editable: d.isStaff && (status === "draft" || status === "returned"), th, locale,
    refresh: () => qc.invalidateQueries({ queryKey: ["gb", runId] }).then(() => qc.invalidateQueries({ queryKey: ["gbx", runId] })),
  };
  return (
    <div className="mx-auto min-w-0 max-w-6xl space-y-4 px-4 py-8 [overflow-wrap:anywhere]">
      <Link to="/assess/$courseId" params={{ courseId: d.run.course_id }} className="text-sm text-muted-foreground hover:underline">← {course?.code}</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold text-brand-ink">{th ? "สมุดคะแนน" : "Gradebook"} · {course?.code} ({d.run.term})</h1>
        <GbStatusBadge status={status} th={th} />
        {d.run.is_demo && <DemoBadge />}
        {!d.isStaff && <span className="text-sm text-muted-foreground">{th ? "อ่านอย่างเดียว" : "Read-only"}</span>}
      </div>
      <WorkflowSteps status={status} th={th} />
      {status === "returned" && d.gb?.return_reason && (
        <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">{th ? "เหตุผลที่ส่งกลับ: " : "Returned: "}{d.gb.return_reason}</p>
      )}
      <Tabs defaultValue="components">
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="components">{th ? "องค์ประกอบและเกณฑ์" : "Components & scale"}</TabsTrigger>
          <TabsTrigger value="scores">{th ? "คะแนน / นำเข้า Excel" : "Scores / Excel import"}</TabsTrigger>
          <TabsTrigger value="preview">{th ? "Preview และรับรอง" : "Preview & certify"}</TabsTrigger>
          <TabsTrigger value="official">{th ? "ผลทางการ / แก้ไข" : "Official / changes"}</TabsTrigger>
          <TabsTrigger value="appeals">{th ? "อุทธรณ์" : "Appeals"}</TabsTrigger>
          <TabsTrigger value="jobs">{th ? "ส่งออก / ทะเบียน" : "Export / registrar"}</TabsTrigger>
        </TabsList>
        <TabsContent value="components" className="mt-4"><ComponentsPanel ctx={ctx} /></TabsContent>
        <TabsContent value="scores" className="mt-4"><ScoresPanel ctx={ctx} /></TabsContent>
        <TabsContent value="preview" className="mt-4"><PreviewPanel ctx={ctx} /></TabsContent>
        <TabsContent value="official" className="mt-4"><OfficialPanel ctx={ctx} /></TabsContent>
        <TabsContent value="appeals" className="mt-4"><AppealsPanel ctx={ctx} /></TabsContent>
        <TabsContent value="jobs" className="mt-4"><JobsPanel ctx={ctx} /></TabsContent>
      </Tabs>
    </div>
  );
}

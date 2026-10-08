import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ClipboardCheck, FileText, Settings2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";

/** Quizzes and assignments visible to the current user (RLS decides visibility). */
export function CourseAssessments({ courseId, canTeach }: { courseId: string; canTeach: boolean }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const q = useQuery({
    queryKey: ["course-assessments", courseId],
    queryFn: async () => {
      const [qz, as] = await Promise.all([
        supabase.from("quizzes").select("id, title, status, time_limit_minutes, max_attempts, opens_at, closes_at, is_demo").eq("course_id", courseId).order("created_at"),
        supabase.from("assignments").select("id, title, status, due_at, is_demo").eq("course_id", courseId).order("due_at"),
      ]);
      if (qz.error) throw qz.error;
      if (as.error) throw as.error;
      return { quizzes: qz.data, assignments: as.data };
    },
  });
  return (
    <section className="mt-8 rounded-xl border bg-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">{th ? "แบบทดสอบและงานมอบหมาย" : "Quizzes & assignments"}</h2>
        {canTeach && (
          <Button asChild variant="outline" size="sm">
            <Link to="/assess/$courseId" params={{ courseId }}><Settings2 className="mr-1 h-4 w-4" />{th ? "จัดการคลังข้อสอบและงาน" : "Manage assessments"}</Link>
          </Button>
        )}
      </div>
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} /> :
        !q.data!.quizzes.length && !q.data!.assignments.length ? <EmptyState message={th ? "ยังไม่มีแบบทดสอบหรืองาน" : "No quizzes or assignments yet"} /> : (
        <ul className="divide-y">
          {q.data!.quizzes.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-3 py-3">
              <ClipboardCheck className="h-5 w-5 text-brand-ink" />
              <Link to="/quiz/$quizId" params={{ quizId: x.id }} className="font-medium hover:underline">{x.title}</Link>
              {x.is_demo && <DemoBadge />}
              {x.status !== "published" && <Badge variant="outline">{x.status}</Badge>}
              <span className="text-xs text-muted-foreground">
                {x.time_limit_minutes} {th ? "นาที" : "min"} · {th ? "สอบได้" : "attempts"} {x.max_attempts}
                {x.closes_at ? ` · ${th ? "ปิด" : "closes"} ${fmtBangkok(x.closes_at, locale)}` : ""}
              </span>
            </li>
          ))}
          {q.data!.assignments.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-3 py-3">
              <FileText className="h-5 w-5 text-accent-foreground" />
              <Link to="/assignment/$assignmentId" params={{ assignmentId: x.id }} className="font-medium hover:underline">{x.title}</Link>
              {x.is_demo && <DemoBadge />}
              {x.status !== "published" && <Badge variant="outline">{x.status}</Badge>}
              <span className="text-xs text-muted-foreground">{th ? "กำหนดส่ง" : "Due"} {fmtBangkok(x.due_at, locale)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

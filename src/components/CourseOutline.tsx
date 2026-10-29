import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Lock, Play } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";
import { KIND_LABEL, LOCK_LABEL } from "@/lib/content-rules";

export type OutlineRow = { lesson_id: string; chapter: string | null; t_th: string; t_en: string; sort_order: number; lesson_kind: string; lesson_status: string;
  release_time: string | null; prereq: string | null; block: string | null; origin: string; lock_reason: string | null; completed: boolean };

export function CourseOutline({ courseId, canTeach, contentSource, isDemo }: { courseId: string; canTeach: boolean; contentSource: string; isDemo: boolean }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const q = useQuery({
    queryKey: ["outline", courseId],
    queryFn: async () => {
      const [o, ch, acc] = await Promise.all([
        supabase.rpc("course_outline", { _course: courseId }),
        supabase.from("course_chapters").select("id, title_th, title_en, position, status").eq("course_id", courseId).order("position"),
        supabase.rpc("my_course_access", { _course: courseId }),
      ]);
      if (o.error) throw o.error;
      const rows = (o.data ?? []) as OutlineRow[];
      const ids = rows.filter((r) => r.lesson_kind === "video" && !r.lock_reason).map((r) => r.lesson_id);
      const progress = ids.length ? await supabase.from("video_lesson_progress").select("lesson_id, duration_seconds, watched_ranges").in("lesson_id", ids) : null;
      if (progress?.error) throw progress.error;
      const percentages = new Map<string, number>();
      for (const p of progress?.data ?? []) {
        const ranges = String(p.watched_ranges).matchAll(/\[(\d+),(\d+)\)/g);
        let watched = 0;
        for (const match of ranges) watched += Number(match[2]) - Number(match[1]);
        percentages.set(p.lesson_id, p.duration_seconds >= 1 ? Math.min(100, Math.round(watched * 1000 / Math.floor(p.duration_seconds)) / 10) : 0);
      }
      return { rows, percentages, chapters: ch.data ?? [], access: acc.data as { active: boolean; expires_at: string | null } | null };
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const { rows, chapters, access, percentages } = q.data!;
  const groups = [...chapters.map((c) => ({ id: c.id as string | null, title: th ? c.title_th : c.title_en || c.title_th, status: c.status })), { id: null, title: th ? "บทเรียนอื่น" : "Other lessons", status: "published" }]
    .map((g) => ({ ...g, rows: rows.filter((r) => r.chapter === g.id) })).filter((g) => g.rows.length);
  return (
    <section className="mt-8 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">{th ? "บทเรียน" : "Lessons"}</h2>
        <div className="flex items-center gap-2 text-sm">
          {isDemo && <DemoBadge />}
          <Badge variant="outline">{contentSource === "openedx" ? (th ? "ซิงก์จากระบบจัดการเนื้อหา" : "Synced from content system") : (th ? "บทเรียนในระบบ" : "Portal lessons")}</Badge>
          {canTeach && <Button asChild size="sm" variant="outline"><Link to="/workspace/$courseId" params={{ courseId }}>{th ? "Course Workspace" : "Course Workspace"}</Link></Button>}
        </div>
      </div>
      {access?.expires_at && <p className={`text-sm ${access.active ? "text-muted-foreground" : "text-destructive"}`}>{access.active ? (th ? `สิทธิ์เข้าเรียนถึง ${fmtBangkok(access.expires_at, locale)}` : `Access until ${fmtBangkok(access.expires_at, locale)}`) : (th ? "สิทธิ์เข้าเรียนหมดอายุแล้ว" : "Your access has expired")}</p>}
      {groups.length === 0 ? <EmptyState message={th ? "ยังไม่มีบทเรียนที่เผยแพร่" : "No published lessons yet"} /> : groups.map((g) => (
        <div key={g.id ?? "none"} className="rounded-xl border bg-card">
          <h3 className="border-b px-4 py-2 font-semibold">{g.title} {g.status !== "published" && <Badge variant="secondary">{th ? "ฉบับร่าง" : "Draft"}</Badge>}</h3>
          <ul className="divide-y">{g.rows.map((r) => (
            <li key={r.lesson_id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <span className="flex flex-wrap items-center gap-2">
                {r.completed ? <CheckCircle2 className="h-4 w-4 text-brand-ink" /> : r.lock_reason ? <Lock className="h-4 w-4 text-muted-foreground" /> : <span className="h-4 w-4" />}
                {r.lock_reason ? <span className="text-muted-foreground">{th ? r.t_th : r.t_en || r.t_th}</span>
                  : <Link to="/learn/$lessonId" params={{ lessonId: r.lesson_id }} className="font-medium hover:text-brand-ink">{th ? r.t_th : r.t_en || r.t_th}</Link>}
                <Badge variant="outline">{KIND_LABEL[r.lesson_kind]?.[locale] ?? r.lesson_kind}</Badge>
                {r.lesson_status === "draft" && <Badge variant="secondary">{th ? "ฉบับร่าง" : "Draft"}</Badge>}
              </span>
              <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {r.lesson_kind === "video" && !r.lock_reason && (
                  <Button asChild size="sm" aria-label={th ? `เปิดวิดีโอ: ${r.t_th}` : `Watch video: ${r.t_en || r.t_th}`}>
                    <Link to="/learn/$lessonId" params={{ lessonId: r.lesson_id }}>
                      <Play className="h-4 w-4" aria-hidden="true" />{th ? "เปิดวิดีโอ" : "Watch video"}
                    </Link>
                  </Button>
                )}
                {!r.lock_reason && percentages.has(r.lesson_id) && <span>{th ? "ดูแล้ว" : "Watched"} {percentages.get(r.lesson_id)?.toFixed(1)}%{!r.lesson_kind.startsWith("video") ? " · " : ""}</span>}
                {r.lock_reason && (LOCK_LABEL[r.lock_reason]?.[locale] ?? r.lock_reason)}
                {r.lock_reason === "not_released" && r.release_time ? ` · ${fmtBangkok(r.release_time, locale)}` : ""}
                {!r.lock_reason && r.release_time ? `${th ? "ปล่อย" : "Released"} ${fmtBangkok(r.release_time, locale)}` : ""}
              </span>
            </li>
          ))}</ul>
        </div>
      ))}
    </section>
  );
}

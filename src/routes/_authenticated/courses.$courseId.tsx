import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { lessonSchema, submissionSchema } from "@/lib/validation";
import { CourseStructurePanel } from "@/components/CourseStructurePanel";
import { CourseOutline } from "@/components/CourseOutline";
import { CourseAssessments } from "@/components/CourseAssessments";
import { CourseAiPanel } from "@/components/ai/CourseAiPanel";
import { CourseAiManage } from "@/components/ai/CourseAiManage";
import { CourseThumbnail } from '@/components/CourseThumbnail';
import { CourseThumbnailInput } from '@/components/CourseThumbnailInput';
import { thumbnailFocusSchema, thumbnailAltSchema } from '@/lib/course-thumbnail-rules';

export const Route = createFileRoute("/_authenticated/courses/$courseId")({
  head: () => ({
    meta: [
      { title: "รายวิชา — RUS-EdX" },
      { name: "description", content: "บทเรียนและงานของรายวิชา" },
      { property: "og:title", content: "รายวิชา — RUS-EdX" },
      { property: "og:description", content: "บทเรียนและงานของรายวิชา" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CoursePage,
});

function CoursePage() {
  const { courseId } = Route.useParams();
  const { t, pick, locale } = useI18n();
  const qc = useQueryClient();

  const q = useQuery({
    queryKey: ["course", courseId],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user!.id;
      const [course, teach, submit] = await Promise.all([
        supabase.from("courses").select("id, code, title_th, title_en, description, thumbnail_url, thumbnail_focus, thumbnail_alt, is_demo, is_public_preview, content_source").eq("id", courseId).maybeSingle(),
                supabase.rpc("can_teach_course", { _uid: uid, _course: courseId }),
        supabase.rpc("can_submit_course", { _uid: uid, _course: courseId }),
      ]);
      if (course.error) throw course.error;
      return { uid, course: course.data, canTeach: !!teach.data, canSubmit: !!submit.data };
    },
  });
  const subs = useQuery({
    queryKey: ["subs", courseId],
    enabled: !!q.data?.course,
    queryFn: async () => {
      const { data, error } = await supabase.from("submissions").select("id, user_id, content, created_at").eq("course_id", courseId).order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const [content, setContent] = useState("");
  const [formErr, setFormErr] = useState<string | null>(null);
  const cover = useMutation({
    mutationFn: async ({ url, focus, alt }: { url: string | null; focus: string; alt: string }) => {
      const thumbnail_focus = thumbnailFocusSchema.parse(focus);
      const { error } = await supabase.from('courses').update({ thumbnail_url: url, thumbnail_focus, thumbnail_alt: thumbnailAltSchema.parse(alt) }).eq('id', courseId);
      if (error) throw error;
    },
    onSuccess: () => { toast.success(t('saved')); qc.invalidateQueries({ queryKey: ['course', courseId] }); qc.invalidateQueries({ queryKey: ['my-courses'] }); qc.invalidateQueries({ queryKey: ['run-catalog'] }); },
    onError: (e) => setFormErr(e.message),
  });

  const submitWork = useMutation({
    mutationFn: async () => {
      const parsed = submissionSchema.safeParse({ content });
      if (!parsed.success) throw new Error(locale === "th" ? "กรุณากรอกงาน 1–5000 ตัวอักษร" : "Enter 1–5000 characters");
      const { error } = await supabase.from("submissions").insert({ course_id: courseId, user_id: q.data!.uid, content: parsed.data.content });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { toast.success(t("saved")); setContent(""); setFormErr(null); qc.invalidateQueries({ queryKey: ["subs", courseId] }); },
    onError: (e) => setFormErr(e.message),
  });

  if (q.isLoading) return <LoadingState />;
  if (q.isError) return <div className="p-6"><ErrorState onRetry={() => q.refetch()} /></div>;
  if (!q.data?.course) return <div className="mx-auto max-w-3xl p-6"><EmptyState message={locale === "th" ? "ไม่พบรายวิชา หรือคุณไม่มีสิทธิ์เข้าถึง" : "Course not found or access denied"} /></div>;
  const { course, canTeach, canSubmit } = q.data;
  const readOnly = !canTeach && !canSubmit;

  return (
    <div className="mx-auto min-w-0 max-w-5xl px-4 py-10 [overflow-wrap:anywhere]">
      <CourseThumbnail alt={course.thumbnail_alt} url={course.thumbnail_url} focus={course.thumbnail_focus} title={pick(course.title_th, course.title_en)} className="mb-6 rounded-xl" />
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-mono text-sm text-muted-foreground">{course.code}</span>
        {course.is_demo && <DemoBadge />}
      </div>
      <h1 className="mt-1 text-3xl font-bold text-brand-ink">{pick(course.title_th, course.title_en)}</h1>
      {course.description && <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{course.description}</p>}
      <a href={`/community/${courseId}`} className="mt-2 inline-block text-sm font-medium text-brand-ink underline">ประกาศ · ถาม-ตอบ · แชต</a>
      {readOnly && <p className="mt-4 rounded-md border border-info/40 bg-info/10 p-3 text-sm">{t("observer_note")}</p>}
      {formErr && <p role="alert" className="mt-4 rounded-md bg-destructive/10 p-3 text-sm text-destructive">{formErr}</p>}
      {canTeach && <details className="mt-4 rounded-lg border bg-card p-4"><summary className="cursor-pointer text-sm font-medium">{locale === 'th' ? 'แก้ไขภาพหน้าปกรายวิชา' : 'Edit course thumbnail'}</summary><div className="mt-3 max-w-md"><CourseThumbnailInput alt={course.thumbnail_alt} onAltSave={alt => cover.mutate({ url: course.thumbnail_url, focus: course.thumbnail_focus, alt })} value={course.thumbnail_url} focus={course.thumbnail_focus} onFocusChange={focus => cover.mutate({ url: course.thumbnail_url, focus, alt: course.thumbnail_alt })} onChange={url => cover.mutate({ url, focus: course.thumbnail_focus, alt: course.thumbnail_alt })} disabled={cover.isPending} /></div></details>}

      <CourseStructurePanel courseId={courseId} canTeach={canTeach} uid={q.data.uid} />

      <CourseOutline courseId={courseId} canTeach={canTeach} contentSource={course.content_source} isDemo={course.is_demo} />

      <CourseAssessments courseId={courseId} canTeach={canTeach} />

      {canTeach && <CourseAiManage courseId={courseId} />}
      <CourseAiPanel courseId={courseId} />

      {canSubmit && (
        <section className="mt-8 rounded-xl border bg-card p-5">
          <h3 className="mb-4 font-semibold">{t("submit_work")}</h3>
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); submitWork.mutate(); }}>
            <Textarea rows={4} value={content} onChange={(e) => setContent(e.target.value)} maxLength={5000} />
            <Button type="submit" disabled={submitWork.isPending} className="justify-self-start">{submitWork.isPending ? t("loading") : t("submit_work")}</Button>
          </form>
        </section>
      )}

      <section className="mt-8">
        <h2 className="mb-3 text-xl font-semibold">{t("submissions")}</h2>
        {subs.isLoading ? <LoadingState /> : subs.isError ? <ErrorState onRetry={() => subs.refetch()} /> : !subs.data?.length ? <EmptyState message={t("no_submissions")} /> : (
          <ul className="space-y-2">
            {subs.data.map((s) => (
              <li key={s.id} className="rounded-lg border bg-card p-3 text-sm">
                <p className="whitespace-pre-wrap">{s.content}</p>
                <p className="mt-1 text-xs text-muted-foreground">{new Date(s.created_at).toLocaleString(locale === "th" ? "th-TH" : "en-US")}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

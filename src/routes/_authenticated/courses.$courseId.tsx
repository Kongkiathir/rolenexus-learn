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
      const [course, lessons, teach, submit] = await Promise.all([
        supabase.from("courses").select("id, code, title_th, title_en, is_demo, is_public_preview").eq("id", courseId).maybeSingle(),
        supabase.from("lessons").select("*").eq("course_id", courseId).order("position"),
        supabase.rpc("can_teach_course", { _uid: uid, _course: courseId }),
        supabase.rpc("can_submit_course", { _uid: uid, _course: courseId }),
      ]);
      if (course.error || lessons.error) throw course.error ?? lessons.error;
      return { uid, course: course.data, lessons: lessons.data ?? [], canTeach: !!teach.data, canSubmit: !!submit.data };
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

  const [lessonForm, setLessonForm] = useState({ title_th: "", title_en: "", body: "", is_public: false });
  const [content, setContent] = useState("");
  const [formErr, setFormErr] = useState<string | null>(null);

  const addLesson = useMutation({
    mutationFn: async () => {
      const parsed = lessonSchema.safeParse(lessonForm);
      if (!parsed.success) throw new Error(locale === "th" ? "ชื่อบทเรียนต้องมี 2–200 ตัวอักษร" : "Title must be 2–200 chars");
      const { error } = await supabase.from("lessons").insert({ ...parsed.data, course_id: courseId, position: (q.data?.lessons.length ?? 0) + 1 });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { toast.success(t("saved")); setLessonForm({ title_th: "", title_en: "", body: "", is_public: false }); setFormErr(null); qc.invalidateQueries({ queryKey: ["course", courseId] }); },
    onError: (e) => setFormErr(e.message),
  });
  const togglePublic = useMutation({
    mutationFn: async ({ id, value }: { id: string; value: boolean }) => {
      const { error } = await supabase.from("lessons").update({ is_public: value }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["course", courseId] }),
    onError: () => toast.error(t("error_generic")),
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
  const { course, lessons, canTeach, canSubmit } = q.data;
  const readOnly = !canTeach && !canSubmit;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-mono text-sm text-muted-foreground">{course.code}</span>
        {course.is_demo && <DemoBadge />}
      </div>
      <h1 className="mt-1 text-3xl font-bold text-primary">{pick(course.title_th, course.title_en)}</h1>
      {readOnly && <p className="mt-4 rounded-md border border-info/40 bg-info/10 p-3 text-sm">{t("observer_note")}</p>}
      {formErr && <p role="alert" className="mt-4 rounded-md bg-destructive/10 p-3 text-sm text-destructive">{formErr}</p>}

      <CourseStructurePanel courseId={courseId} canTeach={canTeach} uid={q.data.uid} />

      <section className="mt-8">
        <h2 className="mb-3 text-xl font-semibold">{t("lessons")}</h2>
        {!lessons.length ? <EmptyState message={t("no_lessons")} /> : (
          <ul className="divide-y rounded-xl border bg-card">
            {lessons.map((l) => (
              <li key={l.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="font-medium">{pick(l.title_th, l.title_en)} {l.is_demo && <DemoBadge className="ml-2" />}</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{l.body}</p>
                </div>
                {canTeach ? (
                  <label className="flex shrink-0 items-center gap-2 text-sm">
                    <Switch checked={l.is_public} onCheckedChange={(v) => togglePublic.mutate({ id: l.id, value: v })} />
                    {t("public_lesson")}
                  </label>
                ) : l.is_public ? <Eye className="h-4 w-4 text-muted-foreground" /> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {canTeach && (
        <section className="mt-8 rounded-xl border bg-card p-5">
          <h3 className="mb-4 font-semibold">{t("add_lesson")}</h3>
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); addLesson.mutate(); }}>
            <Label htmlFor="lt">ชื่อบทเรียน (ไทย)</Label>
            <Input id="lt" value={lessonForm.title_th} onChange={(e) => setLessonForm({ ...lessonForm, title_th: e.target.value })} />
            <Label htmlFor="le">Title (English)</Label>
            <Input id="le" value={lessonForm.title_en} onChange={(e) => setLessonForm({ ...lessonForm, title_en: e.target.value })} />
            <Label htmlFor="lb">เนื้อหา / Content</Label>
            <Textarea id="lb" rows={4} value={lessonForm.body} onChange={(e) => setLessonForm({ ...lessonForm, body: e.target.value })} />
            <label className="flex items-center gap-2 text-sm"><Switch checked={lessonForm.is_public} onCheckedChange={(v) => setLessonForm({ ...lessonForm, is_public: v })} />{t("public_lesson")}</label>
            <Button type="submit" disabled={addLesson.isPending} className="justify-self-start">{addLesson.isPending ? t("loading") : t("save")}</Button>
          </form>
        </section>
      )}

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

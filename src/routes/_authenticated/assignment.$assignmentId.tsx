import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Paperclip, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";
import { rubricTotal, type RubricRow } from "@/lib/assessment-rules";

export const Route = createFileRoute("/_authenticated/assignment/$assignmentId")({
  head: () => ({
    meta: [
      { title: "งานมอบหมาย — RUS-EdX" },
      { name: "description", content: "ส่งงานมอบหมาย แนบไฟล์ และดูคะแนนตามเกณฑ์ rubric" },
      { property: "og:title", content: "งานมอบหมาย — RUS-EdX" },
      { property: "og:description", content: "ส่งงานและดูผลการตรวจจากผู้สอน" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AssignmentPage,
});

type FileRef = { path: string; name: string; size?: number };

function AssignmentPage() {
  const { assignmentId } = Route.useParams();
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const [body, setBody] = useState<string | null>(null);
  const [files, setFiles] = useState<FileRef[] | null>(null);
  const [uploading, setUploading] = useState(false);
  const q = useQuery({
    queryKey: ["assignment", assignmentId],
    queryFn: async () => {
      const uid = (await supabase.auth.getUser()).data.user!.id;
      const a = await supabase.from("assignments").select("*").eq("id", assignmentId).maybeSingle();
      if (a.error) throw a.error;
      if (!a.data) return { uid, a: null, sub: null, canTake: false };
      const [sub, take] = await Promise.all([
        supabase.from("assignment_submissions").select("*").eq("assignment_id", assignmentId).eq("user_id", uid).maybeSingle(),
        supabase.rpc("can_take_course", { _uid: uid, _course: a.data.course_id }),
      ]);
      if (sub.error) throw sub.error;
      return { uid, a: a.data, sub: sub.data, canTake: !!take.data };
    },
  });
  const submit = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("submit_assignment", { _assignment: assignmentId, _body: body ?? q.data?.sub?.body ?? "", _files: (files ?? (q.data?.sub?.files as FileRef[]) ?? []) as any });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "ส่งงานแล้ว" : "Submitted"); setBody(null); setFiles(null); qc.invalidateQueries({ queryKey: ["assignment", assignmentId] }); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const { a, sub, canTake, uid } = q.data!;
  if (!a) return <div className="mx-auto max-w-3xl p-6"><EmptyState message={th ? "ไม่พบงาน" : "Assignment not found"} /></div>;
  const rubric = (a.rubric as RubricRow[]) ?? [];
  const curFiles = files ?? ((sub?.files as FileRef[]) ?? []);
  const now = Date.now();
  const late = now > new Date(a.due_at).getTime();
  const lateOk = a.allow_late && (!a.late_until || now <= new Date(a.late_until).getTime());
  const open = a.status === "published" && (!a.opens_at || now >= new Date(a.opens_at).getTime()) && (!late || lateOk);
  const graded = sub?.status === "graded";

  const upload = async (list: FileList | null) => {
    if (!list?.length) return;
    if (curFiles.length + list.length > a.max_files) { toast.error(friendlyError("too_many_files", locale)); return; }
    setUploading(true);
    try {
      const added: FileRef[] = [];
      for (const f of Array.from(list)) {
        if (f.size > 20 * 1024 * 1024) { toast.error(th ? `${f.name} ใหญ่เกิน 20MB` : `${f.name} exceeds 20MB`); continue; }
        const safe = f.name.replace(/[^\w.\-ก-๙]+/g, "_").slice(-100);
        const path = `${assignmentId}/${uid}/${crypto.randomUUID()}-${safe}`;
        const { error } = await supabase.storage.from("assignment-files").upload(path, f, { contentType: f.type || "application/octet-stream" });
        if (error) throw error;
        added.push({ path, name: f.name, size: f.size });
      }
      setFiles([...curFiles, ...added]);
    } catch (e) { toast.error(friendlyError(e, locale)); } finally { setUploading(false); }
  };
  const openFile = async (path: string) => {
    const { data, error } = await supabase.storage.from("assignment-files").createSignedUrl(path, 300);
    if (error) { toast.error(friendlyError(error, locale)); return; }
    window.open(data.signedUrl, "_blank", "noopener");
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <Link to="/courses/$courseId" params={{ courseId: a.course_id }} className="text-sm text-muted-foreground hover:underline">← {th ? "กลับไปรายวิชา" : "Back to course"}</Link>
      <div className="flex flex-wrap items-center gap-2"><h1 className="text-3xl font-bold text-brand-ink">{a.title}</h1>{a.is_demo && <DemoBadge />}</div>
      <p className="text-sm">{th ? "กำหนดส่ง" : "Due"} <b>{fmtBangkok(a.due_at, locale)}</b>
        {a.allow_late && <> · {th ? "รับงานช้า" : "Late accepted"}{a.late_until ? ` ${th ? "ถึง" : "until"} ${fmtBangkok(a.late_until, locale)}` : ""} ({th ? "ระบุว่าส่งช้า" : "marked late"})</>}</p>
      {a.instructions && <p className="whitespace-pre-wrap rounded-xl border bg-card p-4">{a.instructions}</p>}
      {rubric.length > 0 && (
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 font-semibold">{th ? "เกณฑ์การให้คะแนน" : "Rubric"} ({rubricTotal(rubric)} {th ? "คะแนน" : "pts"})</h2>
          <ul className="space-y-1 text-sm">
            {rubric.map((r) => (
              <li key={r.id} className="flex justify-between gap-3">
                <span><b>{r.criterion}</b>{r.description ? ` — ${r.description}` : ""}</span>
                <span className="shrink-0">{graded ? `${(sub!.rubric_scores as Record<string, number>)?.[r.id] ?? 0} / ` : ""}{r.max_points}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {sub && (
        <section className="rounded-xl border bg-card p-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{graded ? (th ? "ตรวจแล้ว" : "Graded") : (th ? "ส่งแล้ว รอตรวจ" : "Submitted")}</Badge>
            {sub.is_late && <Badge variant="destructive">{th ? "ส่งช้า" : "Late"}</Badge>}
            <span className="text-muted-foreground">{fmtBangkok(sub.submitted_at, locale)}</span>
            {graded && <span className="ml-auto text-lg font-bold">{Number(sub.score)} / {rubricTotal(rubric)}</span>}
          </div>
          {graded && sub.feedback && <p className="mt-2 whitespace-pre-wrap"><b>{th ? "ความเห็นผู้สอน:" : "Feedback:"}</b> {sub.feedback}</p>}
        </section>
      )}
      {!canTake ? <p className="rounded-md bg-muted p-3 text-sm">{th ? "บัญชีนี้ส่งงานไม่ได้ (เฉพาะผู้เรียนที่มีสิทธิ์; Observer ดูได้อย่างเดียว)" : "This account cannot submit (learners only; observers are read-only)."}</p>
        : graded ? null : !open ? <p className="text-sm text-muted-foreground">{th ? "ไม่อยู่ในช่วงเวลาส่งงาน" : "Submissions are not open"}</p> : (
        <form className="space-y-3 rounded-xl border bg-card p-4" onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
          <h2 className="font-semibold">{sub ? (th ? "ส่งใหม่ (แทนที่ฉบับเดิม)" : "Resubmit (replaces previous)") : (th ? "ส่งงาน" : "Submit work")}</h2>
          {late && <p className="text-sm text-destructive">{th ? "เลยกำหนดแล้ว งานจะถูกระบุว่าส่งช้า" : "Past due — will be marked late"}</p>}
          <Textarea rows={6} maxLength={20000} value={body ?? sub?.body ?? ""} onChange={(e) => setBody(e.target.value)} placeholder={th ? "คำตอบหรือหมายเหตุ" : "Answer or notes"} />
          {a.max_files > 0 && (
            <div className="space-y-2">
              <ul className="space-y-1 text-sm">
                {curFiles.map((f) => (
                  <li key={f.path} className="flex items-center gap-2">
                    <Paperclip className="h-4 w-4" />
                    <button type="button" className="hover:underline" onClick={() => openFile(f.path)}>{f.name}</button>
                    <Button type="button" variant="ghost" size="icon" aria-label={th ? "เอาออก" : "Remove"} onClick={() => setFiles(curFiles.filter((x) => x.path !== f.path))}><Trash2 className="h-4 w-4" /></Button>
                  </li>
                ))}
              </ul>
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-brand-ink">
                <input type="file" multiple className="sr-only" disabled={uploading} onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} />
                <Paperclip className="h-4 w-4" />{uploading ? "…" : th ? `แนบไฟล์ (ไม่เกิน ${a.max_files} ไฟล์, ไฟล์ละ 20MB)` : `Attach files (max ${a.max_files}, 20MB each)`}
              </label>
            </div>
          )}
          <Button type="submit" disabled={submit.isPending || uploading}>{submit.isPending ? "…" : th ? "ส่งงาน" : "Submit"}</Button>
        </form>
      )}
    </div>
  );
}

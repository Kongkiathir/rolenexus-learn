import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DemoBadge, EmptyState, ErrorState, IntegrationBadge, LoadingState } from "@/components/states";
import { VideoPlayer } from "@/components/VideoPlayer";
import { PdfViewer } from "@/components/PdfViewer";
import { ScormPlayer } from "@/components/ScormPlayer";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";
import { LOCK_LABEL, MEDIA_STATUS_LABEL } from "@/lib/content-rules";
import { recordXapi } from "@/lib/content.functions";
import { TRACKING, useLearningTracker } from "@/lib/learning-tracker";
import { OfflineSave } from "@/components/offline/OfflineSave";

export const Route = createFileRoute("/_authenticated/learn/$lessonId")({
  head: () => ({
    meta: [
      { title: "บทเรียน — RUS-EdX" },
      { name: "description", content: "เรียนบทเรียน วิดีโอ PDF และ SCORM พร้อม bookmark โน้ต และ annotation" },
      { property: "og:title", content: "บทเรียน — RUS-EdX" },
      { property: "og:description", content: "ห้องเรียนออนไลน์ RUS-EdX" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LearnPage,
});

function LearnPage() {
  const { lessonId } = Route.useParams();
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const { data: account } = useAccount();
  const xapi = useServerFn(recordXapi);

  const q = useQuery({
    queryKey: ["learn", lessonId],
    queryFn: async () => {
      const uid = (await supabase.auth.getUser()).data.user!.id;
      const [lesson, lock, obs] = await Promise.all([
        supabase.from("lessons").select("*, courses(id, code, title_th, title_en, content_source, is_demo)").eq("id", lessonId).maybeSingle(),
        supabase.rpc("lesson_lock_reason", { _uid: uid, _lesson: lessonId }),
        supabase.rpc("is_observer_only", { _uid: uid }),
      ]);
      if (lesson.error) throw lesson.error;
      const l = lesson.data;
      let asset: { kind: string; status: string; storage_path: string; stream_path: string | null; error: string | null } | null = null;
      let pdfUrl: string | null = null;
      let live: Array<{ id: string; title: string; provider: string; starts_at: string; join_url: string | null; recording_status: string }> = [];
      if (l?.asset_id) {
        const { data } = await supabase.from("media_assets").select("kind, status, storage_path, stream_path, error").eq("id", l.asset_id).maybeSingle();
        asset = data;
        if (data?.kind === "pdf") pdfUrl = (await supabase.storage.from("course-media").createSignedUrl(data.storage_path, 3600)).data?.signedUrl ?? null;
      }
      if (l?.kind === "live") live = (await supabase.from("live_sessions").select("id, title, provider, starts_at, join_url, recording_status").eq("course_id", l.course_id).order("starts_at")).data ?? [];
      const done = (await supabase.from("lesson_completions").select("lesson_id").eq("lesson_id", lessonId).eq("user_id", uid).maybeSingle()).data;
      return { uid, lesson: l, lock: lock.data as string | null, observer: !!obs.data, asset, pdfUrl, live, completed: !!done };
    },
  });

  const complete = useMutation({
    mutationFn: async (source: "manual" | "video") => {
      const { error } = await supabase.rpc("complete_lesson", { _lesson: lessonId, _source: source });
      if (error) throw error;
      tracker.track("lesson_complete", { source }, "complete"); await tracker.flush();
      try { return (await xapi({ data: { lessonId, verb: "completed", result: { completion: true } } })).status; } catch { return "failed"; }
    },
    onSuccess: (lrs) => {
      toast.success(th ? `บันทึกว่าเรียนจบแล้ว · xAPI: ${lrs === "sent" ? "ส่งไป LRS แล้ว" : lrs === "skipped" ? "ยังไม่เชื่อม LRS (DEMO)" : "ส่งไม่สำเร็จ"}` : `Marked complete · xAPI: ${lrs}`);
      qc.invalidateQueries({ queryKey: ["learn", lessonId] }); qc.invalidateQueries({ queryKey: ["outline"] });
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });

  const tracker = useLearningTracker(lessonId, !!q.data?.lesson && !q.data.observer && q.data.lesson.status === "published");

  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const { lesson: l, lock, observer, asset, pdfUrl, live, completed } = q.data!;
  if (!l) return <div className="mx-auto max-w-3xl px-4 py-10"><EmptyState message={LOCK_LABEL[lock ?? "no_access"]?.[locale] ?? (th ? "เปิดบทเรียนไม่ได้" : "Lesson unavailable")} /></div>;
  const c = l.courses as unknown as { id: string; code: string; title_th: string; title_en: string; content_source: string; is_demo: boolean };
  const readOnly = observer;
  const learner = { id: q.data!.uid, name: account?.profile?.full_name ?? "" };

  return (
    <div className="mx-auto min-w-0 max-w-6xl space-y-4 px-4 py-8 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Link to="/courses/$courseId" params={{ courseId: c.id }} className="hover:text-brand-ink">{c.code} {th ? c.title_th : c.title_en}</Link>
         {c.is_demo && <DemoBadge />}
         <Badge variant="outline">{th ? "ระบบการเรียนรู้" : "Learning platform"}</Badge>
        {l.block_id && <span className="min-w-0 font-mono text-xs">{l.block_id}</span>}
      </div>
      <h1 className="font-display text-2xl font-bold text-brand-ink">{th ? l.title_th : l.title_en || l.title_th}</h1>
      <OfflineSave lessonId={l.id} courseId={c.id} kind={l.kind} allowOffline={!!l.allow_offline} uid={q.data!.uid} onChanged={() => q.refetch()} />
      {l.status === "draft" && <Badge variant="secondary">{th ? "ฉบับร่าง (เห็นเฉพาะผู้สอน)" : "Draft (staff only)"}</Badge>}

      {l.kind === "video" && (
        l.video_url ? <VideoPlayer key={l.id} lessonId={l.id} src={l.video_url} isHls={/\.m3u8(\?|$)/.test(l.video_url)} readOnly={readOnly} onEnded={() => !readOnly && !completed && complete.mutate("video")}
          onPlaying={tracker.setPlaying} onProgress={(pct) => { for (const m of [25, 50, 75, TRACKING.videoCompletePct]) if (pct >= m) tracker.track("video_progress", { pct: m }, "v" + m); }} />
        : asset?.status === "ready" && asset.stream_path ? <VideoPlayer key={l.id} lessonId={l.id} src={asset.stream_path} isHls readOnly={readOnly} onEnded={() => !readOnly && !completed && complete.mutate("video")}
          onPlaying={tracker.setPlaying} onProgress={(pct) => { for (const m of [25, 50, 75, TRACKING.videoCompletePct]) if (pct >= m) tracker.track("video_progress", { pct: m }, "v" + m); }} />
        : <div className="rounded-lg border bg-muted p-6 text-sm">{th ? "วิดีโอยังไม่พร้อมสำหรับการสตรีม" : "Video is not ready for streaming"} — <Badge variant="secondary">{MEDIA_STATUS_LABEL[asset?.status ?? "queued"]?.[locale]}</Badge>{asset?.error && <p className="mt-2 text-destructive">{asset.error}</p>}</div>
      )}
      {l.kind === "pdf" && (pdfUrl ? <PdfViewer lessonId={l.id} url={pdfUrl} readOnly={readOnly} onPageView={(page, pages) => tracker.track("pdf_page", { page, pages }, "p" + page)} /> : <EmptyState message={th ? "ยังไม่ได้แนบไฟล์ PDF" : "No PDF attached"} />)}
      {l.kind === "scorm" && (asset?.status === "ready" ? <ScormPlayer lessonId={l.id} learner={learner} readOnly={readOnly} /> : <EmptyState message={th ? "แพ็กเกจ SCORM ยังไม่พร้อม" : "SCORM package not ready"} />)}
      {l.kind === "live" && (
        <div className="space-y-2">{live.length === 0 ? <EmptyState message={th ? "ยังไม่มีนัดสอนสด" : "No live sessions"} /> : live.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3 text-sm">
            <div><div className="font-medium">{s.title} · {s.provider === "zoom" ? "Zoom" : "Google Meet"}</div><div className="text-muted-foreground">{fmtBangkok(s.starts_at, locale)}</div>
              <div className="text-xs">{th ? "สิทธิ์ดู recording" : "Recording access"}: {s.recording_status === "adapter_not_connected" ? (th ? `ยังไม่เชื่อม ${s.provider === "zoom" ? "Zoom" : "Google Meet"}` : "adapter not connected") : s.recording_status} <IntegrationBadge status="demo" /></div></div>
            {s.join_url && <Button asChild size="sm"><a href={s.join_url} target="_blank" rel="noreferrer">{th ? "เข้าห้อง" : "Join"}</a></Button>}
          </div>
        ))}</div>
      )}
      {l.body && <div className="min-w-0 whitespace-pre-wrap rounded-lg border bg-card p-4 text-sm">{l.body}</div>}

      <div className="flex items-center gap-2">
        {completed ? <Badge>{th ? "เรียนจบบทนี้แล้ว" : "Completed"}</Badge>
          : !readOnly && l.kind !== "scorm" && <Button onClick={() => complete.mutate("manual")} disabled={complete.isPending}>{th ? "ทำเครื่องหมายว่าเรียนจบ" : "Mark complete"}</Button>}
        {readOnly && <span className="text-sm text-muted-foreground">{th ? "Observer: อ่านได้อย่างเดียว" : "Observer: read-only"}</span>}
      </div>
    </div>
  );
}

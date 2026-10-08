import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CloudOff, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, LoadingState } from "@/components/states";
import { getActiveUser, getLesson, listLessons, removeLesson, type OfflineLesson } from "@/lib/offline/store";
import { useOnline } from "@/lib/offline/sync";
import { WatchCoverage, TRACKING, trackEvent } from "@/lib/learning-tracker";
import { fmtBangkok } from "@/lib/run-rules";

export const Route = createFileRoute("/offline")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>) => ({ lesson: typeof s["lesson"] === "string" ? (s["lesson"] as string) : undefined }),
  head: () => ({
    meta: [
      { title: "บทเรียนออฟไลน์ — RUS-EdX" },
      { name: "description", content: "เรียนบทเรียนที่บันทึกไว้ในเครื่องได้แม้ไม่มีอินเทอร์เน็ต ความก้าวหน้าจะส่งเมื่อกลับมาออนไลน์" },
      { property: "og:title", content: "บทเรียนออฟไลน์ — RUS-EdX" },
      { property: "og:description", content: "เรียนต่อได้แม้ออฟไลน์" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OfflinePage,
});

function OfflinePage() {
  const { lesson } = Route.useSearch();
  const online = useOnline();
  const uid = useMemo(() => getActiveUser(), []);
  const [items, setItems] = useState<OfflineLesson[] | null>(null);
  const reload = () => { if (uid) void listLessons(uid).then(setItems); else setItems([]); };
  useEffect(reload, [uid]);
  if (!uid) return <div className="mx-auto max-w-2xl p-8"><EmptyState message="ยังไม่มีบทเรียนที่บันทึกไว้ในเครื่องนี้ (ต้องเข้าสู่ระบบและบันทึกขณะออนไลน์ก่อน)" /></div>;
  if (lesson) return <OfflineLessonView uid={uid} id={lesson} />;
  return (
    <div className="mx-auto max-w-4xl space-y-4 px-4 py-8">
      <div className="flex flex-wrap items-center gap-2"><h1 className="text-3xl font-bold text-brand-ink">บทเรียนออฟไลน์</h1>{!online && <Badge variant="destructive"><CloudOff className="mr-1 h-3 w-3" />ออฟไลน์</Badge>}</div>
      <p className="text-sm text-muted-foreground">เก็บเฉพาะบทเรียนที่ผู้สอนอนุญาต สำเนาจะหมดอายุภายใน 7 วันหรือเมื่อสิทธิ์เรียนหมด · การชำระเงิน การสอบ การเปลี่ยนสิทธิ์ และการออกใบรับรอง ต้องออนไลน์เท่านั้น</p>
      {items === null ? <LoadingState /> : !items.length ? <EmptyState message="ยังไม่มีบทเรียนที่บันทึกไว้" /> : (
        <ul className="divide-y rounded-xl border bg-card">{items.map((l) => (
          <li key={l.lesson_id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
            <Badge variant="outline">{l.kind}</Badge>
            <Link to="/offline" search={{ lesson: l.lesson_id }} className="font-medium hover:underline">{l.title}</Link>
            <span className="text-xs text-muted-foreground">{l.course_title} · หมดอายุ {fmtBangkok(l.offline_until, "th")}{l.media_size ? ` · ${(l.media_size / 1048576).toFixed(1)} MB` : ""}</span>
            <Button size="sm" variant="ghost" className="ml-auto" aria-label="ลบออกจากเครื่อง" onClick={async () => { await removeLesson(uid, l.lesson_id); toast.success("ลบออกจากเครื่องแล้ว"); reload(); }}><Trash2 className="h-4 w-4" /></Button>
          </li>
        ))}</ul>
      )}
      {online && <Link to="/dashboard" className="text-sm text-brand-ink underline">กลับหน้าหลัก</Link>}
    </div>
  );
}

function OfflineLessonView({ uid, id }: { uid: string; id: string }) {
  const [d, setD] = useState<Awaited<ReturnType<typeof getLesson>> | undefined>(undefined);
  const [done, setDone] = useState(false);
  useEffect(() => { void getLesson(uid, id).then(setD); }, [uid, id]);
  const url = useMemo(() => (d?.media ? URL.createObjectURL(d.media) : null), [d]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const opened = useRef(false);
  useEffect(() => { if (d && !opened.current) { opened.current = true; void trackEvent(uid, id, "lesson_open", { offline: true }); } }, [d, uid, id]);
  if (d === undefined) return <LoadingState />;
  if (!d) return <div className="mx-auto max-w-2xl p-8"><EmptyState message="ไม่พบบทเรียนนี้ในเครื่อง หรือสำเนาหมดอายุแล้ว" /></div>;
  const l = d.lesson;
  const complete = async (type: "lesson_complete" | "pdf_page" | "video_complete", detail: Record<string, unknown> = {}) => {
    if (done) return;
    setDone(true);
    await trackEvent(uid, id, type, { ...detail, offline: true });
    toast.success("บันทึกความก้าวหน้าไว้ในเครื่องแล้ว จะส่งเมื่อออนไลน์");
  };
  return (
    <div className="mx-auto max-w-4xl space-y-4 px-4 py-6">
      <Link to="/offline" search={{ lesson: undefined }} className="text-sm text-muted-foreground hover:underline">← บทเรียนออฟไลน์</Link>
      <h1 className="text-2xl font-bold text-brand-ink">{l.title}</h1>
      <p className="text-xs text-muted-foreground">{l.course_title} · โหมดออฟไลน์</p>
      {l.kind === "text" && <><div className="whitespace-pre-wrap rounded-xl border bg-card p-4 text-sm">{l.body}</div><Button onClick={() => complete("lesson_complete")} disabled={done}>{done ? "บันทึกแล้ว" : "เรียนจบบทนี้"}</Button></>}
      {l.kind === "video" && url && <OfflineVideo url={url} onComplete={(pct) => complete("video_complete", { pct })} />}
      {l.kind === "pdf" && url && <OfflinePdf url={url} onLast={(pages) => complete("pdf_page", { page: pages, pages })} />}
    </div>
  );
}

function OfflineVideo({ url, onComplete }: { url: string; onComplete: (pct: number) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const cov = useRef(new WatchCoverage());
  const [rate, setRate] = useState(1);
  useEffect(() => { if (ref.current) ref.current.playbackRate = rate; }, [rate]);
  return (
    <div className="space-y-2">
      <video ref={ref} src={url} controls playsInline className="w-full rounded-xl bg-foreground/90"
        onSeeking={() => cov.current.reset()}
        onTimeUpdate={(e) => { const v = e.currentTarget; cov.current.update(v.currentTime); if (cov.current.pct(v.duration) >= TRACKING.videoCompletePct) onComplete(cov.current.pct(v.duration)); }} />
      <div className="flex flex-wrap gap-1 text-xs">{[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => <Button key={r} size="sm" variant={r === rate ? "default" : "outline"} onClick={() => setRate(r)}>{r}x</Button>)}</div>
    </div>
  );
}

function OfflinePdf({ url, onLast }: { url: string; onLast: (pages: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [doc, setDoc] = useState<any>(null);
  const [page, setPage] = useState(1);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { void (async () => {
    try {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
      setDoc(await pdfjs.getDocument({ url }).promise);
    } catch { setErr("เปิดไฟล์ไม่ได้"); }
  })(); }, [url]);
  useEffect(() => {
    if (!doc || !canvas.current) return;
    let task: { cancel: () => void } | null = null;
    void doc.getPage(page).then((p: any) => { const vp = p.getViewport({ scale: 1.3 }); const c = canvas.current!; c.width = vp.width; c.height = vp.height; task = p.render({ canvasContext: c.getContext("2d")!, viewport: vp }); });
    if (page === doc.numPages) onLast(doc.numPages);
    return () => task?.cancel();
  }, [doc, page]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <p className="text-destructive">{err}</p>;
  if (!doc) return <LoadingState />;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹</Button><span className="text-sm">{page} / {doc.numPages}</span><Button size="sm" variant="outline" disabled={page >= doc.numPages} onClick={() => setPage(page + 1)}>›</Button></div>
      <canvas ref={canvas} className="max-w-full rounded border" />
    </div>
  );
}

import { WatchCoverage } from "@/lib/learning-tracker";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Bookmark, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtTimestamp, PLAYBACK_RATES } from "@/lib/content-rules";
import { useVideoProgress } from "@/hooks/use-video-progress";

export function VideoPlayer({ lessonId, src, isHls, readOnly, onEnded, onProgress, onPlaying }: { lessonId: string; src: string; isHls: boolean; readOnly: boolean; onEnded: () => void; onProgress?: (pct: number) => void; onPlaying?: (p: boolean) => void }) {
  const coverage = useRef(new WatchCoverage());
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const ref = useRef<HTMLVideoElement>(null);
  const [rate, setRate] = useState(1);
  const [label, setLabel] = useState("");
  const [note, setNote] = useState("");
  const [playbackError, setPlaybackError] = useState(false);
  const progress = useVideoProgress(lessonId, readOnly, ref, coverage);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    setPlaybackError(false);
    let hls: { destroy: () => void } | null = null;
    let disposed = false;
    if (isHls && !v.canPlayType("application/vnd.apple.mpegurl")) {
      void import("hls.js").then(({ default: Hls }) => {
        if (disposed) return;
        if (!Hls.isSupported()) { setPlaybackError(true); return; }
        const h = new Hls();
        h.on(Hls.Events.ERROR, (_event, data) => { if (data.fatal && !disposed) setPlaybackError(true); });
        h.loadSource(src); h.attachMedia(v); hls = h;
      }).catch(() => { if (!disposed) setPlaybackError(true); });
    } else v.src = src;
    return () => { disposed = true; hls?.destroy(); };
  }, [src, isHls]);
  useEffect(() => { if (ref.current) ref.current.playbackRate = rate; }, [rate]);

  const data = useQuery({
    queryKey: ["video-personal", lessonId],
    queryFn: async () => {
      const [b, n] = await Promise.all([
        supabase.from("video_bookmarks").select("id, t_seconds, label").eq("lesson_id", lessonId).order("t_seconds"),
        supabase.from("lesson_notes").select("id, t_seconds, body, created_at").eq("lesson_id", lessonId).order("t_seconds", { nullsFirst: true }),
      ]);
      if (b.error || n.error) throw b.error ?? n.error;
      return { bookmarks: b.data, notes: n.data };
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["video-personal", lessonId] });
  const now = () => Math.round((ref.current?.currentTime ?? 0) * 100) / 100;
  const addBm = useMutation({
    mutationFn: async () => { const { error } = await supabase.from("video_bookmarks").insert({ lesson_id: lessonId, t_seconds: now(), label: label.trim().slice(0, 200) }); if (error) throw error; },
    onSuccess: () => { setLabel(""); refresh(); }, onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const addNote = useMutation({
    mutationFn: async () => { if (!note.trim()) throw new Error(th ? "กรุณาพิมพ์โน้ต" : "Write a note"); const { error } = await supabase.from("lesson_notes").insert({ lesson_id: lessonId, t_seconds: now(), body: note.trim().slice(0, 5000) }); if (error) throw error; },
    onSuccess: () => { setNote(""); refresh(); }, onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const del = useMutation({
    mutationFn: async (v: { table: "video_bookmarks" | "lesson_notes"; id: string }) => { const { error } = await supabase.from(v.table).delete().eq("id", v.id); if (error) throw error; },
    onSuccess: refresh,
  });
  const seek = (t: number) => { if (ref.current) { ref.current.currentTime = t; void ref.current.play(); } };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <div className="space-y-2">
        <video ref={ref} controls={readOnly || progress.ready} playsInline className="aspect-video w-full rounded-lg bg-foreground" onError={() => setPlaybackError(true)} onLoadedMetadata={progress.resume} onDurationChange={progress.resume}
          onEnded={() => { onPlaying?.(false); void progress.flush(); onEnded(); }}
          onPlay={() => onPlaying?.(true)} onPause={(e) => { onPlaying?.(false); coverage.current.reset(); progress.update(e.currentTarget); void progress.flush(); }}
          onSeeking={() => coverage.current.reset()} onSeeked={(e) => { progress.update(e.currentTarget); void progress.flush(); }}
          onTimeUpdate={(e) => { const v = e.currentTarget; if (v.paused) return; coverage.current.update(v.currentTime); progress.update(v); onProgress?.(coverage.current.pct(v.duration)); }} />
        {playbackError && <p role="alert" className="text-sm text-destructive">{th ? "เล่นวิดีโอไม่ได้ กรุณาลอง Chrome, Edge หรือ Safari รุ่นล่าสุด และตรวจการเชื่อมต่ออินเทอร์เน็ต" : "Video playback failed. Try the latest Chrome, Edge or Safari and check your internet connection."}</p>}
        {!readOnly && <div className="space-y-1 text-sm">
          {progress.loading ? <p role="status" className="text-muted-foreground">{th ? "กำลังโหลดตำแหน่งที่ดูค้างไว้…" : "Loading saved position…"}</p>
            : progress.error ? <div role="alert" className="flex flex-wrap items-center gap-2 text-destructive"><span>{th ? "โหลดความคืบหน้าไม่สำเร็จ" : "Could not load progress"}</span><Button size="sm" variant="outline" onClick={progress.retry}>{th ? "ลองอีกครั้ง" : "Retry"}</Button></div>
            : <><div className="flex flex-wrap justify-between gap-2"><span>{th ? "ดูแล้ว" : "Watched"} {progress.percent.toFixed(1)}%</span><span className="text-muted-foreground">{fmtTimestamp(progress.position)} · {progress.status === "saving" ? (th ? "กำลังบันทึก…" : "Saving…") : progress.status === "saved" ? (th ? "บันทึกแล้ว" : "Saved") : progress.status === "error" ? (th ? "บันทึกไม่สำเร็จ" : "Save failed") : (th ? "ยังไม่เริ่มดู" : "Not started")}</span></div>
            <progress aria-label={th ? "ความคืบหน้าวิดีโอ" : "Video progress"} value={progress.percent} max={100} className="h-2 w-full accent-primary" />
            {progress.status === "error" && <Button size="sm" variant="outline" onClick={() => void progress.flush()}>{th ? "บันทึกอีกครั้ง" : "Retry save"}</Button>}</>}
        </div>}
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label={th ? "ความเร็ว" : "Speed"}>
          {PLAYBACK_RATES.map((r) => <Button key={r} size="sm" variant={rate === r ? "default" : "outline"} onClick={() => setRate(r)}>{r}x</Button>)}
        </div>
      </div>
      <aside className="space-y-4">
        {!readOnly && (
          <div className="flex gap-2"><Input placeholder={th ? "ชื่อ bookmark" : "Bookmark label"} value={label} maxLength={200} onChange={(e) => setLabel(e.target.value)} />
            <Button size="icon" variant="outline" aria-label="bookmark" onClick={() => addBm.mutate()}><Bookmark className="h-4 w-4" /></Button></div>
        )}
        <ul className="space-y-1 text-sm">{data.data?.bookmarks.map((b) => (
          <li key={b.id} className="flex items-center justify-between"><button className="text-left hover:text-brand-ink" onClick={() => seek(Number(b.t_seconds))}>🔖 {fmtTimestamp(Number(b.t_seconds))} {b.label}</button>
            <button aria-label="delete" onClick={() => del.mutate({ table: "video_bookmarks", id: b.id })}><Trash2 className="h-3 w-3 text-muted-foreground" /></button></li>
        ))}</ul>
        {!readOnly && (<div className="space-y-2"><Textarea placeholder={th ? "โน้ต ณ เวลาปัจจุบัน" : "Note at current time"} value={note} maxLength={5000} onChange={(e) => setNote(e.target.value)} />
          <Button size="sm" onClick={() => addNote.mutate()} disabled={addNote.isPending}>{th ? "บันทึกโน้ต" : "Save note"}</Button></div>)}
        <ul className="space-y-2 text-sm">{data.data?.notes.map((n) => (
          <li key={n.id} className="rounded border p-2"><div className="flex justify-between">
            {n.t_seconds !== null ? <button className="font-mono text-xs text-brand-ink" onClick={() => seek(Number(n.t_seconds))}>{fmtTimestamp(Number(n.t_seconds))}</button> : <span />}
            <button aria-label="delete" onClick={() => del.mutate({ table: "lesson_notes", id: n.id })}><Trash2 className="h-3 w-3 text-muted-foreground" /></button></div>
            <p className="whitespace-pre-wrap">{n.body}</p></li>
        ))}</ul>
      </aside>
    </div>
  );
}

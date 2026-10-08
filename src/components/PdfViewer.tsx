import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";

const COLORS = { yellow: "bg-yellow-300", green: "bg-green-400", red: "bg-red-400", blue: "bg-blue-400" } as const;
type Color = keyof typeof COLORS;

/** PDF rendered with pdf.js; click the page to pin an annotation (saved per user). */
export function PdfViewer({ lessonId, url, readOnly, onPageView }: { lessonId: string; url: string; readOnly: boolean; onPageView?: (page: number, pages: number) => void }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [doc, setDoc] = useState<any>(null);
  const [page, setPage] = useState(1);
  const pages = doc?.numPages ?? 0;
  useEffect(() => { if (pages) onPageView?.(page, pages); }, [page, pages]); // eslint-disable-line react-hooks/exhaustive-deps
  const [draft, setDraft] = useState<{ x: number; y: number } | null>(null);
  const [text, setText] = useState("");
  const [color, setColor] = useState<Color>("yellow");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
        pdfjs.GlobalWorkerOptions.workerSrc = worker;
        const d = await pdfjs.getDocument({ url }).promise;
        if (!cancelled) setDoc(d);
      } catch (e) { if (!cancelled) setErr(e instanceof Error ? e.message : "pdf_error"); }
    })();
    return () => { cancelled = true; };
  }, [url]);
  useEffect(() => {
    if (!doc || !canvas.current) return;
    let task: { cancel: () => void } | null = null;
    void doc.getPage(page).then((p: any) => {
      const vp = p.getViewport({ scale: 1.4 });
      const c = canvas.current!; c.width = vp.width; c.height = vp.height;
      task = p.render({ canvasContext: c.getContext("2d")!, viewport: vp });
    });
    return () => task?.cancel();
  }, [doc, page]);

  const notes = useQuery({
    queryKey: ["pdf-notes", lessonId],
    queryFn: async () => { const { data, error } = await supabase.from("pdf_annotations").select("*").eq("lesson_id", lessonId).order("created_at"); if (error) throw error; return data; },
  });
  const save = useMutation({
    mutationFn: async () => {
      if (!draft || !text.trim()) throw new Error(th ? "พิมพ์ข้อความ annotation" : "Write the annotation");
      const { error } = await supabase.from("pdf_annotations").insert({ lesson_id: lessonId, page, x: draft.x, y: draft.y, color, body: text.trim().slice(0, 2000) });
      if (error) throw error;
    },
    onSuccess: () => { setDraft(null); setText(""); qc.invalidateQueries({ queryKey: ["pdf-notes", lessonId] }); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("pdf_annotations").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pdf-notes", lessonId] }),
  });

  if (err) return <p className="text-sm text-destructive">{th ? "เปิด PDF ไม่ได้" : "Could not open PDF"}: {err}</p>;
  if (!doc) return <LoadingState />;
  const onPage = (notes.data ?? []).filter((n) => n.page === page);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-sm">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹</Button>
          <span>{page} / {doc.numPages}</span>
          <Button size="sm" variant="outline" disabled={page >= doc.numPages} onClick={() => setPage(page + 1)}>›</Button>
          {!readOnly && <span className="text-xs text-muted-foreground">{th ? "คลิกบนหน้าเพื่อเพิ่ม annotation" : "Click the page to annotate"}</span>}
        </div>
        <div className="relative inline-block max-w-full overflow-auto rounded border">
          <canvas ref={canvas} className="block max-w-full" onClick={(e) => {
            if (readOnly) return;
            const r = e.currentTarget.getBoundingClientRect();
            setDraft({ x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) });
          }} />
          {onPage.map((n) => <span key={n.id} title={n.body} className={`absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background ${COLORS[n.color as Color]}`} style={{ left: `${Number(n.x) * 100}%`, top: `${Number(n.y) * 100}%` }} />)}
          {draft && <span className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 animate-pulse rounded-full bg-primary" style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%` }} />}
        </div>
      </div>
      <aside className="space-y-3">
        {draft && (
          <div className="space-y-2 rounded border p-2">
            <div className="flex gap-1">{(Object.keys(COLORS) as Color[]).map((c) => <button key={c} aria-label={c} onClick={() => setColor(c)} className={`h-5 w-5 rounded-full ${COLORS[c]} ${color === c ? "ring-2 ring-primary" : ""}`} />)}</div>
            <Textarea value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} placeholder={th ? `annotation หน้า ${page}` : `Annotation on page ${page}`} />
            <div className="flex gap-2"><Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>{th ? "บันทึก" : "Save"}</Button><Button size="sm" variant="ghost" onClick={() => setDraft(null)}>{th ? "ยกเลิก" : "Cancel"}</Button></div>
          </div>
        )}
        <ul className="space-y-2 text-sm">{(notes.data ?? []).map((n) => (
          <li key={n.id} className="rounded border p-2"><div className="flex justify-between text-xs">
            <button className="text-brand-ink" onClick={() => setPage(n.page)}>{th ? "หน้า" : "p."} {n.page}</button>
            <button onClick={() => del.mutate(n.id)} className="text-muted-foreground">{th ? "ลบ" : "Delete"}</button></div>
            <p className="whitespace-pre-wrap">{n.body}</p></li>
        ))}</ul>
      </aside>
    </div>
  );
}

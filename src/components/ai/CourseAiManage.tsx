import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { buildFaqReport, generateDraft, ingestSource } from "@/lib/ai/course-ai.functions";
import type { Citation } from "@/lib/ai/course-ai-rules";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";

const sel = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
const STATUS: Record<string, { th: string; v: "default" | "secondary" | "destructive" | "outline" }> = {
  queued: { th: "รอประมวลผล", v: "outline" }, processing: { th: "กำลังประมวลผล", v: "secondary" }, ready: { th: "พร้อมใช้", v: "default" },
  failed: { th: "ล้มเหลว", v: "destructive" }, withdrawn: { th: "ถอนแล้ว", v: "outline" },
};

async function pdfPages(storagePath: string): Promise<Array<{ page: number; text: string }>> {
  const { data, error } = await supabase.storage.from("course-media").createSignedUrl(storagePath, 600);
  if (error) throw error;
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const doc = await pdfjs.getDocument({ url: data.signedUrl }).promise;
  const out: Array<{ page: number; text: string }> = [];
  for (let i = 1; i <= Math.min(doc.numPages, 1000); i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    out.push({ page: i, text: (tc.items as Array<{ str?: string }>).map((x) => x.str ?? "").join(" ").slice(0, 50000) });
  }
  return out;
}

export function CourseAiManage({ courseId }: { courseId: string }) {
  const { locale } = useI18n();
  const th = locale === "th";
  return (
    <section className="mt-8 rounded-xl border bg-card p-5">
      <h2 className="text-xl font-semibold">{th ? "จัดการ AI รายวิชา (RAG)" : "Course AI (RAG)"}</h2>
      <p className="mt-1 text-xs text-muted-foreground">{th ? "AI ตอบจากเนื้อหาที่คุณอนุมัติในรายการนี้เท่านั้น (ค้นคืนข้อมูลก่อนตอบ ไม่ใช่การฝึกโมเดล) คลังข้อสอบและเฉลยไม่ถูกนำเข้า" : "AI answers only from sources approved here. Question bank and answer keys are never ingested."}</p>
      <Tabs defaultValue="src" className="mt-3">
        <TabsList className="flex-wrap"><TabsTrigger value="src">{th ? "แหล่งความรู้" : "Sources"}</TabsTrigger><TabsTrigger value="faq">{th ? "คำถามพบบ่อย" : "FAQ"}</TabsTrigger><TabsTrigger value="drafts">{th ? "ร่างโดย AI" : "Drafts"}</TabsTrigger><TabsTrigger value="cfg">{th ? "งบ/ขีดจำกัด" : "Budget"}</TabsTrigger></TabsList>
        <TabsContent value="src" className="mt-4"><Sources courseId={courseId} /></TabsContent>
        <TabsContent value="faq" className="mt-4"><Faq courseId={courseId} /></TabsContent>
        <TabsContent value="drafts" className="mt-4"><Drafts courseId={courseId} /></TabsContent>
        <TabsContent value="cfg" className="mt-4"><Settings courseId={courseId} /></TabsContent>
      </Tabs>
      <p className="mt-3 text-xs text-muted-foreground">{th ? "Fine-tuning: เตรียม adapter แยกไว้แต่ปิดอยู่ จนกว่าผู้ว่าจ้างยืนยันว่าต้อง Fine-tune จริง" : "Fine-tuning adapter exists separately and is off until the client confirms."}</p>
    </section>
  );
}

function Sources({ courseId }: { courseId: string }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const ingest = useServerFn(ingestSource);
  const [f, setF] = useState({ kind: "lesson", lesson: "", asset: "", title: "", body: "" });
  const [edit, setEdit] = useState<{ id: string; title: string; body: string } | null>(null);
  const q = useQuery({
    queryKey: ["ai-sources", courseId],
    refetchInterval: (qq) => ((qq.state.data?.sources ?? []).some((s) => s.status === "processing") ? 3000 : false),
    queryFn: async () => {
      const [s, l, a] = await Promise.all([
        supabase.from("ai_sources").select("*").eq("course_id", courseId).order("created_at", { ascending: false }),
        supabase.from("lessons").select("id, title_th, kind").eq("course_id", courseId).order("position"),
        supabase.from("media_assets").select("id, original_name, storage_path").eq("course_id", courseId).eq("kind", "pdf"),
      ]);
      if (s.error) throw s.error;
      return { sources: s.data, lessons: l.data ?? [], assets: a.data ?? [] };
    },
  });
  const run = async (src: { id: string; kind: string; lesson_id: string | null; asset_id: string | null }) => {
    let pages: Array<{ page: number; text: string }> | undefined;
    const lessonPdf = src.kind === "lesson" ? q.data?.lessons.find((l) => l.id === src.lesson_id)?.kind === "pdf" : false;
    if (src.kind === "pdf" || lessonPdf) {
      let path = q.data?.assets.find((a) => a.id === src.asset_id)?.storage_path;
      if (lessonPdf) {
        const { data } = await supabase.from("lessons").select("asset_id").eq("id", src.lesson_id!).single();
        path = q.data?.assets.find((a) => a.id === data?.asset_id)?.storage_path;
      }
      if (!path) throw new Error("pdf_text_required");
      pages = await pdfPages(path);
    }
    const r = await ingest({ data: { sourceId: src.id, pages } });
    if (r.status === "failed") toast.error(friendlyError(new Error(r.error), locale));
    else toast.success(th ? `นำเข้าแล้ว ${r.chunks} ส่วน` : `Ingested ${r.chunks} chunks`);
  };
  const add = useMutation({
    mutationFn: async () => {
      const uid = (await supabase.auth.getUser()).data.user!.id;
      const lesson = q.data!.lessons.find((l) => l.id === f.lesson);
      const asset = q.data!.assets.find((a) => a.id === f.asset);
      const title = f.kind === "lesson" ? lesson?.title_th : f.kind === "pdf" ? asset?.original_name : f.title.trim();
      if (!title) throw new Error(th ? "กรุณาเลือก/กรอกข้อมูลให้ครบ" : "Complete the form");
      if (f.kind === "text" && f.body.trim().length < 20) throw new Error(th ? "เนื้อหาอย่างน้อย 20 ตัวอักษร" : "Body ≥ 20 chars");
      const { data, error } = await supabase.from("ai_sources").insert({
        course_id: courseId, kind: f.kind, title, approved_by: uid,
        lesson_id: f.kind === "lesson" ? f.lesson : null, asset_id: f.kind === "pdf" ? f.asset : null, body: f.kind === "text" ? f.body : null,
      }).select("id, kind, lesson_id, asset_id").single();
      if (error) throw error;
      await q.refetch();
      await run(data);
    },
    onSuccess: () => { setF({ kind: f.kind, lesson: "", asset: "", title: "", body: "" }); q.refetch(); },
    onError: (e) => { toast.error(friendlyError(e, locale)); q.refetch(); },
  });
  const act = useMutation({
    mutationFn: async (v: { op: "reingest" | "withdraw" | "delete" | "save"; s: any }) => {
      if (v.op === "withdraw") { const { error } = await supabase.from("ai_sources").update({ status: "withdrawn" }).eq("id", v.s.id); if (error) throw error; return; }
      if (v.op === "delete") { const { error } = await supabase.from("ai_sources").delete().eq("id", v.s.id); if (error) throw error; return; }
      if (v.op === "save") {
        const { error } = await supabase.from("ai_sources").update({ title: edit!.title, body: v.s.kind === "text" ? edit!.body : v.s.body, status: "queued" }).eq("id", v.s.id);
        if (error) throw error; setEdit(null);
      } else if (v.s.status !== "queued") {
        const { error } = await supabase.from("ai_sources").update({ status: "queued" }).eq("id", v.s.id); if (error) throw error;
      }
      await run(v.s);
    },
    onSettled: () => q.refetch(),
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const d = q.data!;
  return (
    <div className="space-y-4">
      <form className="grid gap-3 rounded-lg border p-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <div><Label>{th ? "ชนิด" : "Type"}</Label><select className={sel} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
          <option value="lesson">{th ? "บทเรียน" : "Lesson"}</option><option value="pdf">{th ? "เอกสาร PDF" : "PDF"}</option><option value="text">{th ? "ข้อความ" : "Text"}</option></select></div>
        {f.kind === "lesson" && <div className="sm:col-span-2"><Label>{th ? "บทเรียน" : "Lesson"}</Label><select className={sel} value={f.lesson} onChange={(e) => setF({ ...f, lesson: e.target.value })}><option value="">—</option>{d.lessons.map((l) => <option key={l.id} value={l.id}>{l.title_th} ({l.kind})</option>)}</select></div>}
        {f.kind === "pdf" && <div className="sm:col-span-2"><Label>PDF</Label><select className={sel} value={f.asset} onChange={(e) => setF({ ...f, asset: e.target.value })}><option value="">—</option>{d.assets.map((a) => <option key={a.id} value={a.id}>{a.original_name}</option>)}</select></div>}
        {f.kind === "text" && <><div className="sm:col-span-2"><Label>{th ? "ชื่อ" : "Title"}</Label><Input value={f.title} maxLength={300} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          <div className="sm:col-span-3"><Label>{th ? "เนื้อหา" : "Body"}</Label><Textarea rows={5} value={f.body} maxLength={200000} onChange={(e) => setF({ ...f, body: e.target.value })} /></div></>}
        <div className="sm:col-span-3"><Button type="submit" disabled={add.isPending}>{add.isPending ? (th ? "กำลังนำเข้า…" : "Ingesting…") : (th ? "อนุมัติและนำเข้า" : "Approve & ingest")}</Button></div>
      </form>
      {!d.sources.length ? <EmptyState message={th ? "ยังไม่มีแหล่งความรู้ AI จะปฏิเสธทุกคำถามจนกว่าจะเพิ่ม" : "No sources yet"} /> : (
        <ul className="divide-y rounded-lg border">{d.sources.map((s) => (
          <li key={s.id} className="space-y-2 p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{s.title}</span><Badge variant="outline">{s.kind}</Badge>
              <Badge variant={STATUS[s.status]?.v}>{th ? STATUS[s.status]?.th : s.status}</Badge>{s.is_demo && <DemoBadge />}
              <span className="text-xs text-muted-foreground">{s.chunk_count} {th ? "ส่วน" : "chunks"}{s.page_count ? ` · ${s.page_count} ${th ? "หน้า" : "pages"}` : ""}{s.ingested_at ? ` · ${fmtBangkok(s.ingested_at, locale)}` : ""}</span>
              {s.error && <span className="text-xs text-destructive">{friendlyError(new Error(s.error), locale)}</span>}
              <span className="ml-auto flex gap-1">
                {s.status !== "withdrawn" && s.status !== "processing" && <Button size="sm" variant="outline" onClick={() => act.mutate({ op: "reingest", s })}>{th ? "นำเข้าใหม่" : "Re-ingest"}</Button>}
                {s.status !== "withdrawn" && <Button size="sm" variant="ghost" onClick={() => setEdit({ id: s.id, title: s.title, body: s.body ?? "" })}>{th ? "แก้ไข" : "Edit"}</Button>}
                {s.status !== "withdrawn" && <Button size="sm" variant="ghost" onClick={() => act.mutate({ op: "withdraw", s })}>{th ? "ถอน" : "Withdraw"}</Button>}
                <Button size="sm" variant="ghost" onClick={() => { if (confirm(th ? "ลบแหล่งความรู้และ chunk ทั้งหมด?" : "Delete source and chunks?")) act.mutate({ op: "delete", s }); }}>{th ? "ลบ" : "Delete"}</Button>
              </span>
            </div>
            {edit?.id === s.id && (
              <div className="space-y-2 rounded-md bg-muted/40 p-2">
                <Input value={edit.title} maxLength={300} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
                {s.kind === "text" && <Textarea rows={5} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} />}
                <div className="flex gap-2"><Button size="sm" onClick={() => act.mutate({ op: "save", s })}>{th ? "บันทึก อนุมัติ และนำเข้าใหม่" : "Save & re-ingest"}</Button><Button size="sm" variant="ghost" onClick={() => setEdit(null)}>{th ? "ยกเลิก" : "Cancel"}</Button></div>
              </div>
            )}
          </li>
        ))}</ul>
      )}
    </div>
  );
}

type FaqGroup = { topic: string; summary: string; count: number; unanswered: number; examples: string[] };
function Faq({ courseId }: { courseId: string }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const build = useServerFn(buildFaqReport);
  const [days, setDays] = useState(30);
  const q = useQuery({
    queryKey: ["ai-faq", courseId],
    queryFn: async () => { const { data, error } = await supabase.from("ai_faq_reports").select("*").eq("course_id", courseId).order("created_at", { ascending: false }).limit(1).maybeSingle(); if (error) throw error; return data; },
  });
  const m = useMutation({ mutationFn: () => build({ data: { courseId, days } }), onSuccess: () => q.refetch(), onError: (e) => toast.error(friendlyError(e, locale)) });
  const r = q.data?.data as { insufficient?: boolean; min_sample?: number; faq?: FaqGroup[]; improve?: Array<{ topic: string; unanswered: number; suggestion: string }>; unanswered_total?: number } | undefined;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2"><div><Label>{th ? "ย้อนหลัง (วัน)" : "Days"}</Label><Input type="number" min={1} max={365} value={days} onChange={(e) => setDays(Number(e.target.value) || 30)} className="w-24" /></div>
        <Button onClick={() => m.mutate()} disabled={m.isPending}>{m.isPending ? (th ? "กำลังสรุป…" : "Summarising…") : (th ? "สรุปคำถาม" : "Summarise")}</Button></div>
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} /> : !q.data ? <EmptyState message={th ? "ยังไม่มีรายงาน" : "No report yet"} /> : (
        <div className="space-y-3 text-sm">
          <p className="text-xs text-muted-foreground">{th ? "จำนวนคำถามที่ใช้" : "Sample"}: {q.data.sample_size} · {q.data.period_days} {th ? "วัน" : "days"} · {fmtBangkok(q.data.created_at, locale)} · {th ? "จำนวนนับจากคำถามจริงที่ AI จัดกลุ่ม" : "counts computed from actual questions"}</p>
          {r?.insufficient ? <p className="rounded-md border p-3">{th ? `ข้อมูลไม่เพียงพอ (ต้องมีอย่างน้อย ${r.min_sample} คำถาม)` : `Insufficient data (need ≥ ${r.min_sample})`}</p> : <>
            <h3 className="font-semibold">{th ? "คำถามพบบ่อย" : "Frequent questions"}</h3>
            <ul className="space-y-2">{r?.faq?.map((g) => <li key={g.topic} className="rounded-md border p-2"><b>{g.topic}</b> <Badge variant="outline">{g.count}</Badge><p className="text-muted-foreground">{g.summary}</p></li>)}</ul>
            <h3 className="font-semibold">{th ? "เนื้อหาที่ควรปรับปรุง" : "Content to improve"} ({th ? "ตอบไม่ได้" : "unanswered"} {r?.unanswered_total ?? 0})</h3>
            {!r?.improve?.length ? <p className="text-muted-foreground">{th ? "ไม่มีหัวข้อที่ AI ตอบไม่ได้" : "None"}</p> :
              <ul className="space-y-1">{r.improve.map((g) => <li key={g.topic}>• <b>{g.topic}</b> — {g.unanswered} {th ? "คำถามที่ไม่มีข้อมูลรองรับ" : "unanswered"}: {g.suggestion}</li>)}</ul>}
          </>}
        </div>
      )}
    </div>
  );
}

function Drafts({ courseId }: { courseId: string }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const gen = useServerFn(generateDraft);
  const [f, setF] = useState({ kind: "question" as "question" | "explanation", topic: "", count: 3 });
  const q = useQuery({
    queryKey: ["ai-drafts", courseId],
    queryFn: async () => { const { data, error } = await supabase.from("ai_drafts").select("*").eq("course_id", courseId).order("created_at", { ascending: false }).limit(50); if (error) throw error; return data; },
  });
  const g = useMutation({ mutationFn: () => gen({ data: { courseId, ...f } }), onSuccess: (r) => { toast.success(th ? `สร้างร่าง ${r.draftIds.length} รายการ รอคุณอนุมัติ` : "Drafts created"); q.refetch(); }, onError: (e) => toast.error(friendlyError(e, locale)) });
  const decide = useMutation({
    mutationFn: async (v: { id: string; approve: boolean }) => { const { error } = await supabase.rpc("ai_decide_draft", { _draft: v.id, _approve: v.approve, _note: "" }); if (error) throw error; },
    onSuccess: (_d, v) => { toast.success(v.approve ? (th ? "อนุมัติแล้ว (ข้อสอบเข้าคลัง / คำอธิบายเป็นบทเรียนฉบับร่าง ยังไม่เผยแพร่)" : "Approved") : (th ? "ปฏิเสธแล้ว" : "Rejected")); q.refetch(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  return (
    <div className="space-y-3">
      <form className="grid gap-2 rounded-lg border p-3 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); g.mutate(); }}>
        <select className={sel} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as typeof f.kind })}><option value="question">{th ? "ข้อสอบปรนัย" : "MCQ"}</option><option value="explanation">{th ? "คำอธิบาย" : "Explanation"}</option></select>
        <Input className="sm:col-span-2" placeholder={th ? "หัวข้อ" : "Topic"} value={f.topic} maxLength={300} onChange={(e) => setF({ ...f, topic: e.target.value })} />
        {f.kind === "question" ? <Input type="number" min={1} max={5} value={f.count} onChange={(e) => setF({ ...f, count: Math.min(5, Math.max(1, Number(e.target.value) || 1)) })} /> : <span />}
        <Button type="submit" className="sm:col-span-4" disabled={g.isPending || f.topic.trim().length < 3}>{g.isPending ? (th ? "กำลังร่าง…" : "Drafting…") : (th ? "ให้ AI ร่าง (ต้องอนุมัติก่อนใช้)" : "Draft with AI")}</Button>
      </form>
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState message={th ? "ยังไม่มีร่าง" : "No drafts"} /> : (
        <ul className="space-y-2">{q.data!.map((d) => {
          const p = d.payload as any; const cites = d.citations as unknown as Citation[];
          return (
            <li key={d.id} className="rounded-lg border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{d.kind === "question" ? (th ? "ข้อสอบ" : "Question") : (th ? "คำอธิบาย" : "Explanation")}</Badge>
                <Badge variant={d.status === "draft" ? "secondary" : d.status === "approved" ? "default" : "outline"}>{d.status === "draft" ? (th ? "ร่าง รออนุมัติ" : "Draft") : d.status === "approved" ? (th ? "อนุมัติแล้ว" : "Approved") : (th ? "ปฏิเสธ" : "Rejected")}</Badge>
                <span className="text-xs text-muted-foreground">{d.topic} · {fmtBangkok(d.created_at, locale)}</span></div>
              {d.kind === "question" ? (<div className="mt-2"><p className="font-medium">{p.prompt}</p>
                <ul className="ml-4 list-disc">{(p.choices ?? []).map((c: { id: string; text: string }) => <li key={c.id} className={p.correct?.includes(c.id) ? "font-semibold text-brand-ink" : ""}>{c.text}{p.correct?.includes(c.id) ? " ✓" : ""}</li>)}</ul>
                <p className="text-xs text-muted-foreground">{p.explanation}</p></div>)
                : (<div className="mt-2"><p className="font-medium">{p.title}</p><p className="line-clamp-6 whitespace-pre-wrap text-muted-foreground">{p.body}</p></div>)}
              <p className="mt-1 text-xs text-muted-foreground">{th ? "อ้างอิง" : "Sources"}: {cites.map((c) => `${c.lesson_title ?? c.source_title}${c.page != null ? ` p.${c.page}` : ""}`).join(", ")}</p>
              {d.status === "draft" && <div className="mt-2 flex gap-2"><Button size="sm" onClick={() => decide.mutate({ id: d.id, approve: true })}>{th ? "อนุมัติ" : "Approve"}</Button><Button size="sm" variant="outline" onClick={() => decide.mutate({ id: d.id, approve: false })}>{th ? "ปฏิเสธ" : "Reject"}</Button></div>}
            </li>
          );
        })}</ul>
      )}
    </div>
  );
}

function Settings({ courseId }: { courseId: string }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const def = { enabled: true, monthly_token_budget: 500000, user_hourly_limit: 20, retention_days: 180, min_similarity: 0.55, price_in_per_m: "" as string | number, price_out_per_m: "" as string | number };
  const [f, setF] = useState(def);
  const q = useQuery({
    queryKey: ["ai-settings", courseId],
    queryFn: async () => {
      const [s, u] = await Promise.all([
        supabase.from("ai_course_settings").select("*").eq("course_id", courseId).maybeSingle(),
        supabase.rpc("ai_usage_summary", { _course: courseId }),
      ]);
      if (u.error) throw u.error;
      return { s: s.data, u: u.data as any };
    },
  });
  useEffect(() => { if (q.data?.s) setF({ ...def, ...q.data.s, price_in_per_m: q.data.s.price_in_per_m ?? "", price_out_per_m: q.data.s.price_out_per_m ?? "" }); }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useMutation({
    mutationFn: async () => {
      const row = { course_id: courseId, enabled: f.enabled, monthly_token_budget: Number(f.monthly_token_budget), user_hourly_limit: Number(f.user_hourly_limit), retention_days: Number(f.retention_days), min_similarity: Number(f.min_similarity),
        price_in_per_m: f.price_in_per_m === "" ? null : Number(f.price_in_per_m), price_out_per_m: f.price_out_per_m === "" ? null : Number(f.price_out_per_m) };
      const { error } = await supabase.from("ai_course_settings").upsert(row);
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "บันทึกแล้ว" : "Saved"); q.refetch(); }, onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const u = q.data!.u;
  const used = Number(u.tokens_in) + Number(u.tokens_out);
  const num = (k: keyof typeof f, label: string, step = "1") => (
    <div><Label>{label}</Label><Input type="number" step={step} value={f[k] as number | string} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>
  );
  return (
    <div className="space-y-4 text-sm">
      <div className="rounded-lg border p-3">
        <p className="font-medium">{th ? "การใช้งานเดือนนี้" : "This month"} ({fmtBangkok(u.month_start, locale)} – {th ? "คำนวณ" : "as of"} {fmtBangkok(u.computed_at, locale)})</p>
        <p>{th ? "โทเคน" : "Tokens"}: {used.toLocaleString()} / {Number(u.budget).toLocaleString()} ({u.budget ? Math.round((100 * used) / u.budget) : 0}%) · {th ? "คำถาม" : "Questions"}: {u.requests}</p>
        <p>{th ? "ต้นทุนโดยประมาณ" : "Estimated cost"}: {u.cost == null ? (th ? "ยังไม่ได้กำหนดราคาต่อโทเคน" : "price not set") : `${u.cost} ${th ? "บาท" : "THB"}`} <span className="text-xs text-muted-foreground">({u.cost_formula})</span></p>
      </div>
      <form className="grid gap-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <label className="flex items-center gap-2 sm:col-span-3"><input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} />{th ? "เปิดใช้ AI ในรายวิชานี้" : "Enable AI"}</label>
        {num("monthly_token_budget", th ? "งบโทเคนต่อเดือน" : "Monthly token budget")}
        {num("user_hourly_limit", th ? "คำถามต่อผู้ใช้ต่อชั่วโมง" : "Questions / user / hour")}
        {num("retention_days", th ? "เก็บประวัติสนทนา (วัน)" : "Retention (days)")}
        {num("min_similarity", th ? "ความเกี่ยวข้องขั้นต่ำ (0–1)" : "Min similarity", "0.01")}
        {num("price_in_per_m", th ? "ราคา input ต่อ 1M โทเคน (บาท)" : "Input price / 1M", "0.0001")}
        {num("price_out_per_m", th ? "ราคา output ต่อ 1M โทเคน (บาท)" : "Output price / 1M", "0.0001")}
        <div className="sm:col-span-3"><Button type="submit" disabled={save.isPending}>{th ? "บันทึก" : "Save"}</Button></div>
      </form>
    </div>
  );
}

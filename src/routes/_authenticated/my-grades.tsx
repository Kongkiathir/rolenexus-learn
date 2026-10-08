import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";
import { APPEAL_STATUS } from "@/components/grades/gb-shared";
import { AppealTimeline, openEvidence } from "@/components/grades/AppealsPanel";

export const Route = createFileRoute("/_authenticated/my-grades")({
  head: () => ({
    meta: [
      { title: "ผลการเรียนของฉัน — RUS-EdX" },
      { name: "description", content: "ผลการเรียนอย่างเป็นทางการที่ประกาศแล้ว ประวัติการแก้ไข และยื่นอุทธรณ์พร้อมหลักฐาน" },
      { property: "og:title", content: "ผลการเรียนของฉัน — RUS-EdX" },
      { property: "og:description", content: "ดูผลการเรียนทางการและติดตามคำอุทธรณ์" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MyGrades,
});

function MyGrades() {
  const { locale } = useI18n();
  const th = locale === "th";
  const q = useQuery({
    queryKey: ["my-grades"],
    queryFn: async () => {
      const uid = (await supabase.auth.getUser()).data.user!.id;
      const [o, a] = await Promise.all([
        supabase.from("official_grades").select("*, course_runs(term, is_demo, courses(code, title_th, title_en))").eq("user_id", uid).order("version"),
        supabase.from("grade_appeals").select("*, grade_appeal_events(id, kind, note, created_at)").eq("user_id", uid).order("created_at", { ascending: false }),
      ]);
      if (o.error) throw o.error;
      if (a.error) throw a.error;
      const runIds = [...new Set(o.data.map((x) => x.run_id))];
      // learners cannot read gradebooks; appeal window is enforced server-side
      return { uid, official: o.data, appeals: a.data, runIds };
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const { official, appeals, runIds, uid } = q.data!;
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <h1 className="text-3xl font-bold text-brand-ink">{th ? "ผลการเรียนของฉัน" : "My grades"}</h1>
      <p className="text-sm text-muted-foreground">{th ? "แสดงเฉพาะผลที่ประกาศอย่างเป็นทางการแล้ว" : "Only officially published results are shown"}</p>
      {!runIds.length ? <EmptyState message={th ? "ยังไม่มีผลการเรียนที่ประกาศ" : "No published grades yet"} /> : runIds.map((rid) => {
        const hist = official.filter((x) => x.run_id === rid);
        const cur = hist.find((x) => x.is_current)!;
        const run = cur.course_runs as { term: string; is_demo: boolean; courses: { code: string; title_th: string; title_en: string | null } | null } | null;
        const myAppeals = appeals.filter((x) => x.run_id === rid);
        const open = myAppeals.some((x) => x.status === "submitted" || x.status === "under_review");
        return (
          <section key={rid} className="space-y-3 rounded-xl border bg-card p-5">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-semibold">{run?.courses?.code} · {th ? run?.courses?.title_th : run?.courses?.title_en || run?.courses?.title_th} ({run?.term})</h2>
              {run?.is_demo && <DemoBadge />}
              <span className="ml-auto text-3xl font-bold text-brand-ink">{cur.letter}</span>
            </div>
            <p className="text-sm">{th ? "คะแนนรวม" : "Total"} {Number(cur.total).toFixed(2)} · {th ? "เวอร์ชัน" : "version"} {cur.version}</p>
            {hist.length > 1 && (
              <ol className="ml-2 border-l pl-3 text-xs text-muted-foreground">
                {hist.map((h) => <li key={h.id}>v{h.version}: {h.letter} · {fmtBangkok(h.created_at, locale)}{h.version > 1 ? ` · ${h.reason}` : ""}</li>)}
              </ol>
            )}
            {myAppeals.map((a) => (
              <div key={a.id} className="space-y-1 rounded-md border p-3 text-sm">
                <div className="flex items-center gap-2"><b>{th ? "คำอุทธรณ์" : "Appeal"}</b><Badge variant="outline">{APPEAL_STATUS[a.status]?.[locale]}</Badge></div>
                <p className="whitespace-pre-wrap">{a.reason}</p>
                {(a.evidence as Array<{ path: string; name?: string }>).map((f) => <button key={f.path} type="button" className="mr-3 inline-flex items-center text-brand-ink hover:underline" onClick={() => openEvidence(f.path)}><Paperclip className="mr-1 h-3 w-3" />{f.name ?? "file"}</button>)}
                <AppealTimeline events={[...(a.grade_appeal_events ?? [])].sort((x, y) => x.created_at.localeCompare(y.created_at))} locale={locale} />
                {a.decision && <p><b>{th ? "ผลพิจารณา" : "Decision"}:</b> {a.decision}</p>}
              </div>
            ))}
            {!open && <AppealForm runId={rid} uid={uid} onDone={() => q.refetch()} />}
          </section>
        );
      })}
    </div>
  );
}

function AppealForm({ runId, uid, onDone }: { runId: string; uid: string; onDone: () => void }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const [show, setShow] = useState(false);
  const [reason, setReason] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const m = useMutation({
    mutationFn: async () => {
      if (reason.trim().length < 10) throw new Error(th ? "กรุณาระบุเหตุผลอย่างน้อย 10 ตัวอักษร" : "At least 10 characters");
      if (files.length > 5) throw new Error("too_many_files");
      const evidence: Array<{ path: string; name: string }> = [];
      for (const f of files) {
        if (!["application/pdf", "image/png", "image/jpeg"].includes(f.type) || f.size > 10 * 1024 * 1024) throw new Error(th ? "รองรับ PDF/PNG/JPG ไม่เกิน 10MB" : "PDF/PNG/JPG up to 10MB");
        const path = `${runId}/${uid}/${crypto.randomUUID()}-${f.name.replace(/[^\w.\-]/g, "_").slice(-80)}`;
        const { error } = await supabase.storage.from("appeal-evidence").upload(path, f, { contentType: f.type });
        if (error) throw error;
        evidence.push({ path, name: f.name });
      }
      const { error } = await supabase.rpc("gb_submit_appeal", { _run: runId, _reason: reason, _evidence: evidence });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "ยื่นอุทธรณ์แล้ว" : "Appeal submitted"); setShow(false); setReason(""); setFiles([]); onDone(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (!show) return <Button variant="outline" size="sm" onClick={() => setShow(true)}>{th ? "ยื่นอุทธรณ์ผลการเรียน" : "Appeal this grade"}</Button>;
  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <Textarea value={reason} maxLength={4000} onChange={(e) => setReason(e.target.value)} placeholder={th ? "เหตุผลการอุทธรณ์ (อย่างน้อย 10 ตัวอักษร)" : "Reason (min 10 chars)"} />
      <input type="file" multiple accept="application/pdf,image/png,image/jpeg" onChange={(e) => setFiles(Array.from(e.target.files ?? []))} className="text-sm" />
      <p className="text-xs text-muted-foreground">{th ? "แนบหลักฐานได้สูงสุด 5 ไฟล์ (PDF/PNG/JPG ≤10MB) ยื่นได้ภายในระยะเวลาที่รายวิชากำหนดหลังประกาศผล" : "Up to 5 files; within the course's appeal window"}</p>
      <div className="flex gap-2"><Button type="submit" disabled={m.isPending}>{th ? "ส่งคำอุทธรณ์" : "Submit appeal"}</Button><Button type="button" variant="ghost" onClick={() => setShow(false)}>{th ? "ยกเลิก" : "Cancel"}</Button></div>
    </form>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Clock, Flag, WifiOff, XCircle } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";
import { AUTOSAVE_MS, crossedWarnings, fmtClock, isAnswered, remainingSeconds, splitBlanks, countBlanks, type Answer, type QuestionKind } from "@/lib/assessment-rules";

export const Route = createFileRoute("/_authenticated/attempt/$attemptId")({
  head: () => ({
    meta: [
      { title: "ทำแบบทดสอบ — RUS-EdX" },
      { name: "description", content: "ทำแบบทดสอบพร้อมจับเวลาที่เซิร์ฟเวอร์และบันทึกคำตอบอัตโนมัติ" },
      { property: "og:title", content: "ทำแบบทดสอบ — RUS-EdX" },
      { property: "og:description", content: "หน้าทำแบบทดสอบ RUS-EdX" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AttemptPage,
});

type Q = {
  qid: string; kind: QuestionKind; prompt: string; points: number;
  content: { choices?: { id: string; text: string }[]; left?: { id: string; text: string }[]; right?: { id: string; text: string }[] };
  earned?: number; key?: any; explanation?: string;
};
type State = {
  id: string; quiz_id: string; title: string; status: "in_progress" | "submitted" | "auto_submitted"; attempt_no: number;
  started_at: string; deadline_at: string; submitted_at: string | null; server_now: string; last_saved_at: string | null;
  answers: Record<string, Answer>; questions: Q[]; score: number | null; max_score: number; score_released: boolean; key_released: boolean;
};

async function fetchState(id: string) {
  const t0 = Date.now();
  const { data, error } = await supabase.rpc("attempt_state", { _attempt: id });
  if (error) throw error;
  const s = data as unknown as State;
  const rtt = Date.now() - t0;
  return { s, offset: new Date(s.server_now).getTime() - (t0 + rtt / 2) };
}

function AttemptPage() {
  const { attemptId } = Route.useParams();
  const { locale } = useI18n();
  const q = useQuery({ queryKey: ["attempt", attemptId], queryFn: () => fetchState(attemptId), refetchOnWindowFocus: false });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const { s, offset } = q.data!;
  return s.status === "in_progress" ? <TakeExam key={s.id} state={s} offset={offset} /> : <Results s={s} />;
}

function TakeExam({ state, offset }: { state: State; offset: number }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const [answers, setAnswers] = useState<Record<string, Answer>>(state.answers ?? {});
  const [current, setCurrent] = useState(0);
  const [flags, setFlags] = useState<Set<string>>(new Set());
  const [left, setLeft] = useState(() => remainingSeconds(state.deadline_at, offset));
  const [savedAt, setSavedAt] = useState<string | null>(state.last_saved_at);
  const [saveError, setSaveError] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [awayCount, setAwayCount] = useState(0);
  const dirty = useRef(false);
  const answersRef = useRef(answers);
  const done = useRef(false);
  answersRef.current = answers;

  const log = useCallback((kind: string, detail = "") => {
    void supabase.rpc("log_attempt_event", { _attempt: state.id, _kind: kind, _client_at: new Date().toISOString(), _detail: detail });
  }, [state.id]);

  const finish = useCallback(async (final: boolean) => {
    const { data, error } = await supabase.rpc("save_answers", { _attempt: state.id, _answers: answersRef.current as any, _final: final });
    if (error) {
      if (String(error.message).includes("attempt_closed")) { done.current = true; await qc.invalidateQueries({ queryKey: ["attempt", state.id] }); return true; }
      throw error;
    }
    dirty.current = false;
    setSaveError(false);
    const r = data as { status: string; saved_at?: string };
    if (r.saved_at) setSavedAt(r.saved_at);
    if (r.status !== "in_progress") { done.current = true; await qc.invalidateQueries({ queryKey: ["attempt", state.id] }); }
    return true;
  }, [state.id, qc]);

  const save = useCallback(async () => {
    if (!dirty.current || done.current) return;
    try { await finish(false); } catch { setSaveError(true); log("autosave_failed"); }
  }, [finish, log]);

  // Autosave every 30 s.
  useEffect(() => { const t = setInterval(save, AUTOSAVE_MS); return () => clearInterval(t); }, [save]);

  // Timer from the server deadline; warnings at 5 and 1 minutes; auto-submit at zero.
  useEffect(() => {
    let prev = remainingSeconds(state.deadline_at, offset);
    const t = setInterval(() => {
      const now = remainingSeconds(state.deadline_at, offset);
      for (const w of crossedWarnings(prev, now)) {
        toast.warning(w === 300 ? (th ? "เหลือเวลา 5 นาที" : "5 minutes left") : (th ? "เหลือเวลา 1 นาที" : "1 minute left"), { duration: 8000 });
        log(w === 300 ? "warning_5" : "warning_1");
      }
      prev = now;
      setLeft(now);
      if (now <= 0 && !done.current) {
        done.current = true;
        clearInterval(t);
        toast.info(th ? "หมดเวลา กำลังส่งคำตอบ" : "Time is up, submitting");
        finish(true).catch(() => qc.invalidateQueries({ queryKey: ["attempt", state.id] }));
      }
    }, 1000);
    return () => clearInterval(t);
  }, [state.deadline_at, state.id, offset, th, finish, log, qc]);

  // Visibility + reconnect.
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "hidden") { log("hidden", "visibilitychange"); void save(); }
      else { log("visible"); setAwayCount((n) => n + 1); }
    };
    const onOnline = () => { log("reconnect"); dirty.current = true; void save(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", onOnline);
    return () => { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("online", onOnline); };
  }, [log, save]);

  const setA = (qid: string, a: Answer) => { dirty.current = true; setAnswers((p) => ({ ...p, [qid]: a })); };
  const qs = state.questions;
  const answered = (x: Q) => isAnswered(x.kind, answers[x.qid], countBlanks(x.prompt), x.content.left?.length ?? 0);
  const unanswered = qs.filter((x) => !answered(x)).length;
  const cur = qs[current];

  return (
    <div className="mx-auto min-w-0 max-w-6xl px-4 py-6 [overflow-wrap:anywhere]">
      <div className="sticky top-0 z-10 -mx-4 mb-4 flex flex-wrap items-center gap-3 border-b bg-background/95 px-4 py-3 backdrop-blur">
        <h1 className="text-lg font-semibold">{state.title} <span className="text-sm text-muted-foreground">#{state.attempt_no}</span></h1>
        <span className={`ml-auto inline-flex items-center gap-1 rounded-md px-3 py-1 font-mono text-lg ${left <= 60 ? "bg-destructive text-destructive-foreground" : left <= 300 ? "bg-warning/30" : "bg-muted"}`} aria-live="polite">
          <Clock className="h-4 w-4" />{fmtClock(left)}
        </span>
        <span className="text-xs text-muted-foreground">
          {saveError ? <span className="inline-flex items-center gap-1 text-destructive"><WifiOff className="h-3 w-3" />{th ? "บันทึกไม่สำเร็จ จะลองใหม่" : "Save failed, retrying"}</span>
            : savedAt ? `${th ? "บันทึกล่าสุด" : "Saved"} ${fmtBangkok(savedAt, locale)}` : th ? "ยังไม่ได้บันทึก" : "Not saved yet"}
        </span>
        <Button variant="outline" size="sm" onClick={() => { dirty.current = true; void save(); }}>{th ? "บันทึก" : "Save"}</Button>
        <Button size="sm" onClick={() => setConfirm(true)}>{th ? "ส่งคำตอบ" : "Submit"}</Button>
      </div>
      {awayCount > 0 && <p className="mb-4 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">{th ? `ระบบบันทึกว่าคุณออกจากหน้าสอบ ${awayCount} ครั้ง ผู้สอนจะเห็นข้อมูลนี้` : `You left the exam page ${awayCount} time(s); this is recorded for the instructor.`}</p>}
      <div className="grid gap-6 lg:grid-cols-[1fr_240px]">
        <div className="min-w-0 rounded-xl border bg-card p-5">
          {cur && (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>{th ? "ข้อ" : "Question"} {current + 1} / {qs.length}</span>
                <span>· {Number(cur.points)} {th ? "คะแนน" : "pt"}</span>
                <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setFlags((f) => { const n = new Set(f); n.has(cur.qid) ? n.delete(cur.qid) : n.add(cur.qid); return n; })}>
                  <Flag className={`mr-1 h-4 w-4 ${flags.has(cur.qid) ? "fill-current text-warning" : ""}`} />{th ? "ทำเครื่องหมาย" : "Flag"}
                </Button>
              </div>
              <QuestionInput q={cur} a={answers[cur.qid]} onChange={(a) => setA(cur.qid, a)} th={th} />
              <div className="mt-6 flex justify-between">
                <Button variant="outline" disabled={current === 0} onClick={() => { void save(); setCurrent((c) => c - 1); }}>{th ? "ก่อนหน้า" : "Previous"}</Button>
                <Button variant="outline" disabled={current === qs.length - 1} onClick={() => { void save(); setCurrent((c) => c + 1); }}>{th ? "ถัดไป" : "Next"}</Button>
              </div>
            </>
          )}
        </div>
        <aside className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold">{th ? "แผนผังข้อสอบ" : "Question map"}</h2>
          <div className="grid grid-cols-5 gap-2">
            {qs.map((x, i) => (
              <button key={x.qid} type="button" onClick={() => setCurrent(i)} aria-label={`${th ? "ข้อ" : "Question"} ${i + 1}`}
                className={`relative h-9 rounded-md border text-sm ${i === current ? "ring-2 ring-primary" : ""} ${answered(x) ? "bg-primary text-primary-foreground" : "bg-background"}`}>
                {i + 1}
                {flags.has(x.qid) && <Flag className="absolute -right-1 -top-1 h-3 w-3 fill-current text-warning" />}
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{th ? `ตอบแล้ว ${qs.length - unanswered} / ${qs.length}` : `${qs.length - unanswered} of ${qs.length} answered`}</p>
        </aside>
      </div>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{th ? "ยืนยันการส่งคำตอบ" : "Submit your answers?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {unanswered > 0 ? (th ? `ยังไม่ได้ตอบ ${unanswered} ข้อ ` : `${unanswered} question(s) unanswered. `) : ""}
              {flags.size > 0 ? (th ? `มี ${flags.size} ข้อที่ทำเครื่องหมายไว้ ` : `${flags.size} flagged. `) : ""}
              {th ? "ส่งแล้วแก้ไขไม่ได้" : "You cannot change answers after submitting."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{th ? "กลับไปทำต่อ" : "Keep working"}</AlertDialogCancel>
            <AlertDialogAction disabled={submitting} onClick={async (e) => {
              e.preventDefault();
              setSubmitting(true);
              try { await finish(true); done.current = true; } catch (err) { toast.error(friendlyError(err, locale)); } finally { setSubmitting(false); setConfirm(false); }
            }}>{submitting ? "…" : th ? "ส่งคำตอบ" : "Submit"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function QuestionInput({ q, a, onChange, th, readOnly }: { q: Q; a?: Answer | undefined; onChange?: ((a: Answer) => void) | undefined; th: boolean; readOnly?: boolean | undefined }) {
  const set = (v: Answer) => onChange?.(v);
  if (q.kind === "fill") {
    const parts = splitBlanks(q.prompt);
    const vals = a?.blanks ?? [];
    return (
      <p className="leading-loose">
        {parts.map((p, i) => (
          <span key={i}>
            <span className="whitespace-pre-wrap">{p}</span>
            {i < parts.length - 1 && (
              <Input aria-label={`${th ? "ช่องที่" : "Blank"} ${i + 1}`} disabled={readOnly} className="mx-1 inline-block h-8 w-32 align-middle" value={vals[i] ?? ""} maxLength={200}
                onChange={(e) => { const n = [...vals]; while (n.length < parts.length - 1) n.push(""); n[i] = e.target.value; set({ blanks: n }); }} />
            )}
          </span>
        ))}
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <p className="whitespace-pre-wrap text-lg">{q.prompt}</p>
      {q.kind === "mcq" && (
        <div className="space-y-2">
          {q.content.choices?.map((c) => {
            const on = a?.choice?.includes(c.id) ?? false;
            return (
              <label key={c.id} className={`flex cursor-pointer items-center gap-3 rounded-md border p-3 ${on ? "border-primary bg-primary/5" : ""}`}>
                <Checkbox checked={on} disabled={readOnly} onCheckedChange={(v) => {
                  const cur = new Set(a?.choice ?? []);
                  v ? cur.add(c.id) : cur.delete(c.id);
                  set({ choice: [...cur] });
                }} />
                <span>{c.text}</span>
              </label>
            );
          })}
          <p className="text-xs text-muted-foreground">{th ? "เลือกได้มากกว่า 1 ข้อหากคำถามมีหลายคำตอบที่ถูก (ต้องเลือกครบและถูกทั้งหมดจึงได้คะแนน)" : "Select all that apply; full credit only for the exact set."}</p>
        </div>
      )}
      {q.kind === "tf" && (
        <div className="flex gap-3">
          {[true, false].map((v) => (
            <Button key={String(v)} type="button" disabled={readOnly} variant={a?.value === v ? "default" : "outline"} onClick={() => set({ value: v })}>{v ? (th ? "ถูก" : "True") : (th ? "ผิด" : "False")}</Button>
          ))}
        </div>
      )}
      {q.kind === "short" && <Input disabled={readOnly} value={a?.text ?? ""} maxLength={500} onChange={(e) => set({ text: e.target.value })} placeholder={th ? "พิมพ์คำตอบ" : "Your answer"} />}
      {q.kind === "matching" && (
        <div className="space-y-2">
          {q.content.left?.map((l) => (
            <div key={l.id} className="grid items-center gap-2 sm:grid-cols-2">
              <span className="rounded-md bg-muted p-2">{l.text}</span>
               <select aria-label={l.text} disabled={readOnly} className="h-10 w-full min-w-0 rounded-md border bg-background px-2 text-sm" value={a?.pairs?.[l.id] ?? ""}
                onChange={(e) => set({ pairs: { ...(a?.pairs ?? {}), [l.id]: e.target.value } })}>
                <option value="">{th ? "— เลือก —" : "— choose —"}</option>
                {q.content.right?.map((r) => <option key={r.id} value={r.id}>{r.text}</option>)}
              </select>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function keyText(q: Q, th: boolean): string {
  const k = q.key;
  if (!k) return "";
  switch (q.kind) {
    case "mcq": return (k.correct as string[]).map((id) => q.content.choices?.find((c) => c.id === id)?.text ?? id).join(", ");
    case "tf": return k.value ? (th ? "ถูก" : "True") : (th ? "ผิด" : "False");
    case "short": return (k.accepted as string[]).join(" / ");
    case "fill": return (k.blanks as string[][]).map((b, i) => `${i + 1}) ${b.join(" / ")}`).join("  ");
    case "matching": return Object.entries(k.pairs as Record<string, string>).map(([l, r]) => `${q.content.left?.find((x) => x.id === l)?.text} → ${q.content.right?.find((x) => x.id === r)?.text}`).join(", ");
  }
}

function Results({ s }: { s: State }) {
  const { locale } = useI18n();
  const th = locale === "th";
  return (
    <div className="mx-auto min-w-0 max-w-3xl space-y-6 px-4 py-8 [overflow-wrap:anywhere]">
      <Link to="/quiz/$quizId" params={{ quizId: s.quiz_id }} className="text-sm text-muted-foreground hover:underline">← {s.title}</Link>
      <div className="rounded-xl border bg-card p-6">
        <h1 className="text-2xl font-bold">{th ? "ผลการสอบ" : "Result"} #{s.attempt_no}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {s.status === "auto_submitted" ? (th ? "ส่งอัตโนมัติเมื่อหมดเวลา" : "Auto-submitted at time-up") : (th ? "ส่งแล้ว" : "Submitted")} · {fmtBangkok(s.submitted_at, locale)}
        </p>
        <p className="mt-4 text-3xl font-bold text-brand-ink">
          {s.score_released ? `${Number(s.score)} / ${Number(s.max_score)}` : (th ? "คะแนนยังไม่เปิดเผย" : "Score not released yet")}
        </p>
        {!s.key_released && <p className="mt-2 text-sm text-muted-foreground">{th ? "เฉลยจะแสดงตามเวลาที่ผู้สอนกำหนด" : "The answer key appears when the instructor allows it."}</p>}
      </div>
      {s.questions.map((q, i) => (
        <div key={q.qid} className="rounded-xl border bg-card p-5">
          <div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground">
            <span>{th ? "ข้อ" : "Q"} {i + 1}</span>
            {q.earned != null && (
              <Badge variant={Number(q.earned) >= Number(q.points) ? "default" : "secondary"} className="gap-1">
                {Number(q.earned) >= Number(q.points) ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                {Number(q.earned)} / {Number(q.points)}
              </Badge>
            )}
          </div>
          <QuestionInput q={q} a={s.answers[q.qid]} th={th} readOnly />
          {q.key && <p className="mt-3 rounded-md bg-success/10 p-2 text-sm"><b>{th ? "เฉลย:" : "Key:"}</b> {keyText(q, th)}</p>}
          {q.explanation && <p className="mt-2 text-sm text-muted-foreground">{q.explanation}</p>}
        </div>
      ))}
    </div>
  );
}

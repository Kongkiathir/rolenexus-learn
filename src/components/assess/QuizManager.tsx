import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { bangkokLocalToIso, fmtBangkok, isoToBangkokLocal } from "@/lib/run-rules";
import { DIFFICULTY_LABEL } from "@/lib/assessment-rules";
import { sel, useBankMeta } from "./QuestionBank";

type Rule = { category_id: string; difficulty: string; outcome_id: string; count: number };

export function QuizManager({ courseId }: { courseId: string }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const list = useQuery({
    queryKey: ["quizzes-admin", courseId],
    queryFn: async () => {
      const { data, error } = await supabase.from("quizzes").select("*").eq("course_id", courseId).order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const create = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.from("quizzes").insert({ course_id: courseId, title: title.trim() }).select("id").single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: (id) => { setTitle(""); setSelected(id); qc.invalidateQueries({ queryKey: ["quizzes-admin", courseId] }); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (list.isLoading) return <LoadingState />;
  if (list.error) return <ErrorState message={friendlyError(list.error, locale)} onRetry={() => list.refetch()} />;
  const quiz = list.data!.find((x) => x.id === selected);
  return (
    <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
      <div className="space-y-3">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (title.trim()) create.mutate(); }}>
          <Input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder={th ? "ชื่อแบบทดสอบใหม่" : "New quiz title"} />
          <Button type="submit" disabled={create.isPending} aria-label={th ? "สร้าง" : "Create"}><Plus className="h-4 w-4" /></Button>
        </form>
        {!list.data!.length ? <EmptyState message={th ? "ยังไม่มีแบบทดสอบ" : "No quizzes"} /> : (
          <ul className="space-y-1">
            {list.data!.map((x) => (
              <li key={x.id}>
                <button type="button" onClick={() => setSelected(x.id)} className={`w-full rounded-md border p-2 text-left text-sm ${x.id === selected ? "border-primary bg-primary/5" : "bg-card"}`}>
                  <span className="font-medium">{x.title}</span> {x.is_demo && <DemoBadge />}
                  <span className="block text-xs text-muted-foreground">{x.status} · v{x.current_version ?? "—"}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {quiz ? <QuizDetail key={quiz.id} quiz={quiz} courseId={courseId} /> : <EmptyState message={th ? "เลือกแบบทดสอบทางซ้าย" : "Select a quiz"} />}
    </div>
  );
}

function QuizDetail({ quiz, courseId }: { quiz: any; courseId: string }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const meta = useBankMeta(courseId);
  const [f, setF] = useState({ ...quiz, opens_local: isoToBangkokLocal(quiz.opens_at), closes_local: isoToBangkokLocal(quiz.closes_at) });
  const [rules, setRules] = useState<Rule[]>([{ category_id: "", difficulty: "", outcome_id: "", count: 5 }]);
  const versions = useQuery({
    queryKey: ["quiz-versions", quiz.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("quiz_versions").select("*").eq("quiz_id", quiz.id).order("version", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  useEffect(() => {
    const cur = versions.data?.[0];
    if (cur) setRules((cur.blueprint as any[]).map((r) => ({ category_id: r.category_id ?? "", difficulty: r.difficulty ?? "", outcome_id: r.outcome_id ?? "", count: r.count })));
  }, [versions.data]);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["quizzes-admin", courseId] }); qc.invalidateQueries({ queryKey: ["quiz-versions", quiz.id] }); };
  const saveSettings = useMutation({
    mutationFn: async (extra: Record<string, unknown> = {}) => {
      const opens = f.opens_local ? bangkokLocalToIso(f.opens_local) : null;
      const closes = f.closes_local ? bangkokLocalToIso(f.closes_local) : null;
      if (opens && closes && closes <= opens) throw new Error(th ? "เวลาปิดต้องหลังเวลาเปิด" : "Close must be after open");
      const { error } = await supabase.from("quizzes").update({
        title: f.title, description: f.description, time_limit_minutes: Number(f.time_limit_minutes), max_attempts: Number(f.max_attempts),
        opens_at: opens, closes_at: closes, score_release: f.score_release, key_release: f.key_release,
        shuffle_questions: f.shuffle_questions, shuffle_choices: f.shuffle_choices, ...extra,
      }).eq("id", quiz.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "บันทึกแล้ว" : "Saved"); refresh(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const publishVersion = useMutation({
    mutationFn: async () => {
      const bp = rules.map((r) => ({ category_id: r.category_id || null, difficulty: r.difficulty || null, outcome_id: r.outcome_id || null, count: Number(r.count) }));
      const { data, error } = await supabase.rpc("publish_quiz_version", { _quiz: quiz.id, _blueprint: bp as any });
      if (error) throw error;
      return data;
    },
    onSuccess: (v) => { toast.success(th ? `สร้างเวอร์ชัน ${v} แล้ว` : `Version ${v} created`); refresh(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const pool = (r: Rule) => (meta.data?.pool ?? []).filter((q) => q.is_active && (!r.category_id || q.category_id === r.category_id) && (!r.difficulty || q.difficulty === r.difficulty) && (!r.outcome_id || q.outcome_id === r.outcome_id)).length;
  const total = rules.reduce((s, r) => s + (Number(r.count) || 0), 0);
  const REL = [["after_submit", th ? "ทันทีหลังส่ง" : "After submit"], ["after_close", th ? "หลังปิดสอบ" : "After close"], ["manual", th ? "ผู้สอนประกาศเอง" : "Manual"]] as const;

  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">{th ? "ตั้งค่า" : "Settings"}</h3>
          <Badge variant="outline">{quiz.status}</Badge>
          <div className="ml-auto flex gap-2">
            {quiz.status !== "published" && <Button size="sm" onClick={() => saveSettings.mutate({ status: "published" })} disabled={!quiz.current_version}>{th ? "เผยแพร่" : "Publish"}</Button>}
            {quiz.status === "published" && <Button size="sm" variant="outline" onClick={() => saveSettings.mutate({ status: "closed" })}>{th ? "ปิดสอบ" : "Close"}</Button>}
            {(quiz.score_release === "manual" || quiz.key_release === "manual") && (
              <Button size="sm" variant="secondary" onClick={() => saveSettings.mutate({ released_at: quiz.released_at ? null : new Date().toISOString() })}>
                {quiz.released_at ? (th ? "ยกเลิกประกาศผล" : "Unrelease") : (th ? "ประกาศคะแนน/เฉลย" : "Release results")}
              </Button>
            )}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><Label>{th ? "ชื่อ" : "Title"}</Label><Input value={f.title} maxLength={200} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          <div className="sm:col-span-2"><Label>{th ? "คำอธิบาย" : "Description"}</Label><Textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
          <div><Label>{th ? "เวลาสอบ (นาที)" : "Time limit (min)"}</Label><Input type="number" min={1} max={600} value={f.time_limit_minutes} onChange={(e) => setF({ ...f, time_limit_minutes: e.target.value })} /></div>
          <div><Label>{th ? "จำนวนครั้งที่สอบได้" : "Max attempts"}</Label><Input type="number" min={1} max={20} value={f.max_attempts} onChange={(e) => setF({ ...f, max_attempts: e.target.value })} /></div>
          <div><Label>{th ? "เปิดสอบ (เวลาไทย)" : "Opens (Bangkok)"}</Label><Input type="datetime-local" value={f.opens_local} onChange={(e) => setF({ ...f, opens_local: e.target.value })} /></div>
          <div><Label>{th ? "ปิดสอบ (เวลาไทย)" : "Closes (Bangkok)"}</Label><Input type="datetime-local" value={f.closes_local} onChange={(e) => setF({ ...f, closes_local: e.target.value })} /></div>
          <div><Label>{th ? "เปิดเผยคะแนน" : "Score release"}</Label>
            <select className={sel} value={f.score_release} onChange={(e) => setF({ ...f, score_release: e.target.value })}>{REL.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          <div><Label>{th ? "เปิดเผยเฉลย" : "Answer key release"}</Label>
            <select className={sel} value={f.key_release} onChange={(e) => setF({ ...f, key_release: e.target.value })}>
              <option value="never">{th ? "ไม่เปิดเผย" : "Never"}</option>{REL.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.shuffle_questions} onCheckedChange={(v) => setF({ ...f, shuffle_questions: !!v })} />{th ? "สลับลำดับข้อ" : "Shuffle questions"}</label>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.shuffle_choices} onCheckedChange={(v) => setF({ ...f, shuffle_choices: !!v })} />{th ? "สลับตัวเลือก" : "Shuffle choices"}</label>
        </div>
        {f.score_release === "after_close" && !f.closes_local && <p className="text-xs text-destructive">{th ? "ยังไม่ตั้งเวลาปิดสอบ คะแนนจะไม่ถูกเปิดเผยจนกว่าจะตั้ง" : "No close time set — scores stay hidden until one is set."}</p>}
        <Button onClick={() => saveSettings.mutate({})} disabled={saveSettings.isPending}>{th ? "บันทึกการตั้งค่า" : "Save settings"}</Button>
      </section>

      <section className="space-y-3 rounded-xl border bg-card p-4">
        <h3 className="font-semibold">{th ? "แผนการสุ่มข้อสอบ (Blueprint)" : "Blueprint"}</h3>
        <p className="text-xs text-muted-foreground">{th ? "แต่ละแถวสุ่มตามจำนวนจากข้อที่ตรงเงื่อนไข ไม่ซ้ำกัน แถวที่ระบุเงื่อนไขมากกว่าจะถูกสุ่มก่อน ผู้สอบแต่ละคนได้ชุดข้อสอบที่สุ่มแยกกัน" : "Each row draws N distinct questions matching its filters; more specific rows draw first. Each learner gets an individual draw."}</p>
        {rules.map((r, i) => (
          <div key={i} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_90px_auto]">
            <select aria-label={th ? "หมวด" : "Category"} className={sel} value={r.category_id} onChange={(e) => setRules(rules.map((x, j) => j === i ? { ...x, category_id: e.target.value } : x))}>
              <option value="">{th ? "ทุกหมวด" : "Any category"}</option>{meta.data?.cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <select aria-label={th ? "ความยาก" : "Difficulty"} className={sel} value={r.difficulty} onChange={(e) => setRules(rules.map((x, j) => j === i ? { ...x, difficulty: e.target.value } : x))}>
              <option value="">{th ? "ทุกระดับ" : "Any level"}</option>{Object.entries(DIFFICULTY_LABEL).map(([k, v]) => <option key={k} value={k}>{v[locale]}</option>)}</select>
            <select aria-label="Learning outcome" className={sel} value={r.outcome_id} onChange={(e) => setRules(rules.map((x, j) => j === i ? { ...x, outcome_id: e.target.value } : x))}>
              <option value="">{th ? "ทุก LO" : "Any LO"}</option>{meta.data?.outcomes.map((o) => <option key={o.id} value={o.id}>{o.code}</option>)}</select>
            <div><Label className="text-xs">{th ? `จำนวน (มี ${pool(r)})` : `Count (${pool(r)} avail.)`}</Label>
              <Input type="number" min={1} value={r.count} onChange={(e) => setRules(rules.map((x, j) => j === i ? { ...x, count: Number(e.target.value) } : x))} /></div>
            <Button variant="ghost" size="icon" aria-label={th ? "ลบ" : "Remove"} disabled={rules.length <= 1} onClick={() => setRules(rules.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setRules([...rules, { category_id: "", difficulty: "", outcome_id: "", count: 1 }])}>{th ? "เพิ่มแถว" : "Add row"}</Button>
          <span className="text-sm text-muted-foreground">{th ? `รวม ${total} ข้อ` : `${total} questions total`}</span>
          <Button className="ml-auto" onClick={() => publishVersion.mutate()} disabled={publishVersion.isPending}>{th ? "บันทึกเป็นเวอร์ชันใหม่" : "Save as new version"}</Button>
        </div>
        {!!versions.data?.length && (
          <ul className="text-xs text-muted-foreground">
            {versions.data.map((v) => <li key={v.id}>v{v.version} · {v.total_questions} {th ? "ข้อ" : "q"} · {fmtBangkok(v.created_at, locale)}{v.version === quiz.current_version ? (th ? " (ใช้อยู่)" : " (current)") : ""}</li>)}
          </ul>
        )}
      </section>

      <QuizResults quizId={quiz.id} />
      <ItemAnalysis quizId={quiz.id} />
    </div>
  );
}

const EVENT_LABEL: Record<string, { th: string; en: string }> = {
  hidden: { th: "ออกจากหน้าสอบ/สลับแท็บ", en: "Left page / switched tab" }, visible: { th: "กลับมาหน้าสอบ", en: "Returned" },
  reconnect: { th: "เชื่อมต่อใหม่", en: "Reconnected" }, warning_5: { th: "เตือน 5 นาที", en: "5-min warning" }, warning_1: { th: "เตือน 1 นาที", en: "1-min warning" },
  autosave_failed: { th: "บันทึกอัตโนมัติไม่สำเร็จ", en: "Autosave failed" }, blur: { th: "blur", en: "blur" }, focus: { th: "focus", en: "focus" },
};

function QuizResults({ quizId }: { quizId: string }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["quiz-results", quizId],
    queryFn: async () => { const { data, error } = await supabase.rpc("quiz_results", { _quiz: quizId }); if (error) throw error; return data as any[]; },
  });
  const ev = useQuery({
    queryKey: ["attempt-events", open], enabled: !!open,
    queryFn: async () => { const { data, error } = await supabase.from("attempt_events").select("*").eq("attempt_id", open!).order("occurred_at"); if (error) throw error; return data; },
  });
  return (
    <section className="space-y-2 rounded-xl border bg-card p-4">
      <h3 className="font-semibold">{th ? "ผลสอบของผู้เรียน" : "Learner attempts"}</h3>
      <p className="text-xs text-muted-foreground">{th ? "จำนวนครั้งที่ออกจากหน้าสอบเป็นข้อมูลประกอบเท่านั้น ไม่ใช่หลักฐานการทุจริต และไม่สามารถตรวจจับการโกงได้ทุกวิธี" : "Leave-page counts are context only, not proof of misconduct, and cannot detect every form of cheating."}</p>
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState message={th ? "ยังไม่มีผู้สอบ" : "No attempts"} /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground"><tr><th className="p-2">{th ? "ผู้เรียน" : "Learner"}</th><th>#</th><th>{th ? "สถานะ" : "Status"}</th><th>{th ? "คะแนน" : "Score"}</th><th>v</th><th>{th ? "ออกจากหน้า" : "Left page"}</th><th /></tr></thead>
            <tbody>
              {q.data!.map((a) => (
                <tr key={a.id} className="border-t">
                  <td className="p-2">{a.full_name || a.email}</td><td>{a.attempt_no}</td><td>{a.status}</td>
                  <td>{a.score != null ? `${Number(a.score)} / ${Number(a.max_score)}` : "—"}</td><td>{a.version}</td>
                  <td>{a.hidden_count > 0 ? <Badge variant="outline">{a.hidden_count}</Badge> : 0}</td>
                  <td><Button variant="ghost" size="sm" onClick={() => setOpen(open === a.id ? null : a.id)}>{th ? "เหตุการณ์" : "Events"} ({a.event_count})</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {open && (ev.isLoading ? <LoadingState /> : (
            <ul className="mt-2 space-y-1 rounded-md bg-muted p-3 text-xs">
              {!ev.data?.length && <li>—</li>}
              {ev.data?.map((e) => <li key={e.id}>{fmtBangkok(e.occurred_at, locale)} · {EVENT_LABEL[e.kind]?.[locale] ?? e.kind}</li>)}
            </ul>
          ))}
        </div>
      )}
    </section>
  );
}

function ItemAnalysis({ quizId }: { quizId: string }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const q = useQuery({
    queryKey: ["item-analysis", quizId],
    queryFn: async () => { const { data, error } = await supabase.rpc("item_analysis", { _quiz: quizId }); if (error) throw error; return data as any; },
  });
  return (
    <section className="space-y-2 rounded-xl border bg-card p-4">
      <h3 className="font-semibold">{th ? "วิเคราะห์ข้อสอบ" : "Item analysis"}</h3>
      <div className="rounded-md bg-muted p-3 text-xs leading-relaxed">
        <p><b>{th ? "ค่าความยาก" : "Difficulty"}</b> p = Σ(คะแนนที่ได้ / คะแนนเต็มของข้อ) / n — {th ? "ต้องมีผู้ตอบอย่างน้อย 10 คน" : "needs n ≥ 10"}</p>
        <p><b>{th ? "อำนาจจำแนก" : "Discrimination"}</b> D = p<sub>กลุ่มสูง</sub> − p<sub>กลุ่มต่ำ</sub> ({th ? "กลุ่มละ 27% ตามคะแนนรวม" : "top/bottom 27% by total score"}) — {th ? "ต้องมีผู้ตอบอย่างน้อย 20 คน" : "needs n ≥ 20"}</p>
        <p>{th ? "ใช้เฉพาะการสอบครั้งแรกที่ส่งแล้วของผู้เรียนแต่ละคน และแยกตาม revision ของข้อ เนื่องจากสุ่มข้อสอบ แต่ละข้ออาจมีจำนวนผู้ตอบ (n) ไม่เท่ากัน" : "Uses each learner's first finalized attempt, per question revision. With random draws, n differs per item."}</p>
      </div>
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} /> : !q.data.items.length ? <EmptyState message={th ? "ยังไม่มีข้อมูลการสอบ" : "No attempt data yet"} /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground"><tr><th className="p-2">{th ? "ข้อ" : "Item"}</th><th>rev</th><th>n</th><th>p</th><th>D</th></tr></thead>
            <tbody>
              {q.data.items.map((it: any) => (
                <tr key={`${it.qid}-${it.revision}`} className="border-t">
                  <td className="max-w-xs truncate p-2">{it.prompt}</td><td>{it.revision}</td><td>{it.n}</td>
                  <td>{it.difficulty != null ? it.difficulty : <span className="text-muted-foreground">{th ? "ข้อมูลไม่เพียงพอ" : "Insufficient"}</span>}</td>
                  <td>{it.discrimination != null ? `${it.discrimination} (${th ? "กลุ่มละ" : "g="} ${it.group_size})` : <span className="text-muted-foreground">{th ? "ข้อมูลไม่เพียงพอ" : "Insufficient"}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

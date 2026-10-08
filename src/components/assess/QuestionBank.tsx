import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { BLANK, buildQuestion, DIFFICULTY_LABEL, KIND_LABEL, KINDS, type Choice, type QuestionDraft, type QuestionKind } from "@/lib/assessment-rules";

export const sel = "h-10 w-full rounded-md border bg-background px-2 text-sm";
const nid = () => crypto.randomUUID().slice(0, 8);

export function useBankMeta(courseId: string) {
  return useQuery({
    queryKey: ["bank-meta", courseId],
    queryFn: async () => {
      const [c, o, q] = await Promise.all([
        supabase.from("question_categories").select("id, name").eq("course_id", courseId).order("name"),
        supabase.from("learning_outcomes").select("id, code, description").eq("course_id", courseId).order("code"),
        supabase.from("questions").select("id, category_id, outcome_id, difficulty, kind, is_active").eq("course_id", courseId),
      ]);
      for (const r of [c, o, q]) if (r.error) throw r.error;
      return { cats: c.data!, outcomes: o.data!, pool: q.data! };
    },
  });
}

const emptyDraft = (): QuestionDraft => ({
  kind: "mcq", prompt: "", choices: [{ id: nid(), text: "" }, { id: nid(), text: "" }], correct: [], tf: true, accepted: "", blanks: "",
  left: [{ id: nid(), text: "" }, { id: nid(), text: "" }], right: [{ id: nid(), text: "" }, { id: nid(), text: "" }], pairs: {},
});

export function QuestionBank({ courseId }: { courseId: string }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const meta = useBankMeta(courseId);
  const [filter, setFilter] = useState({ kind: "", difficulty: "", category: "" });
  const [editing, setEditing] = useState<{ id?: string; draft: QuestionDraft; meta: { difficulty: string; category_id: string; outcome_id: string; points: string; explanation: string; partial: boolean } } | null>(null);
  const [catName, setCatName] = useState("");
  const [lo, setLo] = useState({ code: "", description: "" });
  const list = useQuery({
    queryKey: ["questions", courseId],
    queryFn: async () => {
      const { data, error } = await supabase.from("questions").select("*").eq("course_id", courseId).order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["questions", courseId] }); qc.invalidateQueries({ queryKey: ["bank-meta", courseId] }); };
  const addCat = useMutation({
    mutationFn: async () => { const { error } = await supabase.from("question_categories").insert({ course_id: courseId, name: catName.trim() }); if (error) throw error; },
    onSuccess: () => { setCatName(""); refresh(); }, onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const addLo = useMutation({
    mutationFn: async () => { const { error } = await supabase.from("learning_outcomes").insert({ course_id: courseId, code: lo.code.trim(), description: lo.description.trim() }); if (error) throw error; },
    onSuccess: () => { setLo({ code: "", description: "" }); refresh(); }, onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const save = useMutation({
    mutationFn: async () => {
      const e = editing!;
      const built = buildQuestion(e.draft);
      if ("error" in built) throw new Error(built.error === "prompt_required" ? (th ? "กรุณากรอกคำถาม" : "Question text is required") : built.error);
      const points = Number(e.meta.points);
      if (!(points > 0 && points <= 100)) throw new Error(th ? "คะแนนต้องอยู่ระหว่าง 0–100" : "Points must be 0–100");
      const row = {
        course_id: courseId, kind: e.draft.kind, prompt: e.draft.prompt.trim(), content: built.content as any, answer_key: built.answer_key as any,
        difficulty: e.meta.difficulty, category_id: e.meta.category_id || null, outcome_id: e.meta.outcome_id || null, points, explanation: e.meta.explanation, partial_credit: e.meta.partial,
      };
      const r = e.id ? await supabase.from("questions").update(row).eq("id", e.id) : await supabase.from("questions").insert(row);
      if (r.error) throw r.error;
    },
    onSuccess: () => { toast.success(th ? "บันทึกแล้ว" : "Saved"); setEditing(null); refresh(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const toggle = useMutation({
    mutationFn: async ({ id, v }: { id: string; v: boolean }) => { const { error } = await supabase.from("questions").update({ is_active: v }).eq("id", id); if (error) throw error; },
    onSuccess: refresh, onError: (e) => toast.error(friendlyError(e, locale)),
  });

  const openEdit = (q?: any) => {
    if (!q) return setEditing({ draft: emptyDraft(), meta: { difficulty: "medium", category_id: "", outcome_id: "", points: "1", explanation: "", partial: true } });
    const d = emptyDraft();
    d.kind = q.kind; d.prompt = q.prompt;
    if (q.kind === "mcq") { d.choices = q.content.choices; d.correct = q.answer_key.correct; }
    if (q.kind === "tf") d.tf = q.answer_key.value;
    if (q.kind === "short") d.accepted = q.answer_key.accepted.join("\n");
    if (q.kind === "fill") d.blanks = q.answer_key.blanks.map((b: string[]) => b.join(" | ")).join("\n");
    if (q.kind === "matching") { d.left = q.content.left; d.right = q.content.right; d.pairs = q.answer_key.pairs; }
    setEditing({ id: q.id, draft: d, meta: { difficulty: q.difficulty, category_id: q.category_id ?? "", outcome_id: q.outcome_id ?? "", points: String(q.points), explanation: q.explanation, partial: q.partial_credit } });
  };

  if (meta.isLoading || list.isLoading) return <LoadingState />;
  if (meta.error || list.error) return <ErrorState message={friendlyError(meta.error ?? list.error, locale)} onRetry={() => { meta.refetch(); list.refetch(); }} />;
  const { cats, outcomes } = meta.data!;
  const rows = list.data!.filter((q) => (!filter.kind || q.kind === filter.kind) && (!filter.difficulty || q.difficulty === filter.difficulty) && (!filter.category || q.category_id === filter.category));
  const d = editing?.draft;
  const setD = (p: Partial<QuestionDraft>) => setEditing((e) => e && { ...e, draft: { ...e.draft, ...p } });
  const setM = (p: Partial<NonNullable<typeof editing>["meta"]>) => setEditing((e) => e && { ...e, meta: { ...e.meta, ...p } });

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <form className="space-y-2 rounded-xl border bg-card p-4" onSubmit={(e) => { e.preventDefault(); if (catName.trim()) addCat.mutate(); }}>
          <h3 className="font-semibold">{th ? "หมวดหมู่" : "Categories"}</h3>
          <div className="flex flex-wrap gap-1">{cats.map((c) => <Badge key={c.id} variant="secondary">{c.name}</Badge>)}{!cats.length && <span className="text-sm text-muted-foreground">—</span>}</div>
          <div className="flex gap-2"><Input value={catName} maxLength={120} onChange={(e) => setCatName(e.target.value)} placeholder={th ? "ชื่อหมวด" : "Category name"} /><Button type="submit" disabled={addCat.isPending}><Plus className="h-4 w-4" /></Button></div>
        </form>
        <form className="space-y-2 rounded-xl border bg-card p-4" onSubmit={(e) => { e.preventDefault(); if (lo.code.trim() && lo.description.trim()) addLo.mutate(); }}>
          <h3 className="font-semibold">Learning Outcomes</h3>
          <ul className="text-sm">{outcomes.map((o) => <li key={o.id}><b>{o.code}</b> {o.description}</li>)}</ul>
          <div className="flex gap-2">
            <Input className="w-24" value={lo.code} maxLength={30} onChange={(e) => setLo({ ...lo, code: e.target.value })} placeholder="LO1" />
            <Input value={lo.description} maxLength={500} onChange={(e) => setLo({ ...lo, description: e.target.value })} placeholder={th ? "คำอธิบาย" : "Description"} />
            <Button type="submit" disabled={addLo.isPending}><Plus className="h-4 w-4" /></Button>
          </div>
        </form>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <select aria-label={th ? "ประเภท" : "Type"} className={`${sel} w-auto`} value={filter.kind} onChange={(e) => setFilter({ ...filter, kind: e.target.value })}>
          <option value="">{th ? "ทุกประเภท" : "All types"}</option>{KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k][locale]}</option>)}
        </select>
        <select aria-label={th ? "ความยาก" : "Difficulty"} className={`${sel} w-auto`} value={filter.difficulty} onChange={(e) => setFilter({ ...filter, difficulty: e.target.value })}>
          <option value="">{th ? "ทุกระดับ" : "All levels"}</option>{Object.entries(DIFFICULTY_LABEL).map(([k, v]) => <option key={k} value={k}>{v[locale]}</option>)}
        </select>
        <select aria-label={th ? "หมวด" : "Category"} className={`${sel} w-auto`} value={filter.category} onChange={(e) => setFilter({ ...filter, category: e.target.value })}>
          <option value="">{th ? "ทุกหมวด" : "All categories"}</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <Button className="ml-auto" onClick={() => openEdit()}><Plus className="mr-1 h-4 w-4" />{th ? "เพิ่มข้อสอบ" : "Add question"}</Button>
      </div>

      {!rows.length ? <EmptyState message={th ? "ยังไม่มีข้อสอบ" : "No questions"} /> : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((q) => (
            <li key={q.id} className={`flex flex-wrap items-center gap-2 p-3 text-sm ${q.is_active ? "" : "opacity-50"}`}>
              <Badge variant="outline">{KIND_LABEL[q.kind as QuestionKind][locale]}</Badge>
              <Badge variant="secondary">{DIFFICULTY_LABEL[q.difficulty as keyof typeof DIFFICULTY_LABEL][locale]}</Badge>
              {q.is_demo && <DemoBadge />}
              <button type="button" className="min-w-0 flex-1 truncate text-left hover:underline" onClick={() => openEdit(q)}>{q.prompt}</button>
              <span className="text-xs text-muted-foreground">{cats.find((c) => c.id === q.category_id)?.name ?? "—"} · {outcomes.find((o) => o.id === q.outcome_id)?.code ?? "—"} · {Number(q.points)} pt · rev {q.revision}</span>
              <Button variant="ghost" size="sm" onClick={() => toggle.mutate({ id: q.id, v: !q.is_active })}>{q.is_active ? (th ? "ปิดใช้" : "Retire") : (th ? "เปิดใช้" : "Activate")}</Button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">{th ? "การแก้คำถาม/เฉลยจะเพิ่มเลข revision; ผู้ที่สอบไปแล้วยังใช้ฉบับที่บันทึกไว้ตอนเริ่มสอบ" : "Editing a question bumps its revision; past attempts keep the snapshot taken at start."}</p>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>{editing?.id ? (th ? "แก้ไขข้อสอบ" : "Edit question") : (th ? "เพิ่มข้อสอบ" : "New question")}</DialogTitle></DialogHeader>
          {d && editing && (
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
              <div className="grid gap-3 sm:grid-cols-3">
                <div><Label>{th ? "ประเภท" : "Type"}</Label>
                  <select className={sel} value={d.kind} disabled={!!editing.id} onChange={(e) => setD({ kind: e.target.value as QuestionKind })}>{KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k][locale]}</option>)}</select></div>
                <div><Label>{th ? "ความยาก" : "Difficulty"}</Label>
                  <select className={sel} value={editing.meta.difficulty} onChange={(e) => setM({ difficulty: e.target.value })}>{Object.entries(DIFFICULTY_LABEL).map(([k, v]) => <option key={k} value={k}>{v[locale]}</option>)}</select></div>
                <div><Label>{th ? "คะแนน" : "Points"}</Label><Input type="number" min="0.5" max="100" step="0.5" value={editing.meta.points} onChange={(e) => setM({ points: e.target.value })} /></div>
                <div><Label>{th ? "หมวด" : "Category"}</Label>
                  <select className={sel} value={editing.meta.category_id} onChange={(e) => setM({ category_id: e.target.value })}><option value="">—</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
                <div className="sm:col-span-2"><Label>Learning Outcome</Label>
                  <select className={sel} value={editing.meta.outcome_id} onChange={(e) => setM({ outcome_id: e.target.value })}><option value="">—</option>{outcomes.map((o) => <option key={o.id} value={o.id}>{o.code} {o.description}</option>)}</select></div>
              </div>
              <div><Label>{th ? "คำถาม" : "Question"}{d.kind === "fill" && <span className="ml-1 text-xs text-muted-foreground">{th ? `ใช้ ${BLANK} แทนช่องว่าง` : `use ${BLANK} for each blank`}</span>}</Label>
                <Textarea rows={3} maxLength={5000} value={d.prompt} onChange={(e) => setD({ prompt: e.target.value })} /></div>
              {d.kind === "mcq" && (
                <div className="space-y-2">
                  <Label>{th ? "ตัวเลือก (ติ๊กข้อที่ถูก)" : "Choices (tick correct)"}</Label>
                  {d.choices.map((c, i) => (
                    <div key={c.id} className="flex items-center gap-2">
                      <Checkbox aria-label={th ? "ข้อถูก" : "Correct"} checked={d.correct.includes(c.id)} onCheckedChange={(v) => setD({ correct: v ? [...d.correct, c.id] : d.correct.filter((x) => x !== c.id) })} />
                      <Input value={c.text} maxLength={500} onChange={(e) => setD({ choices: d.choices.map((x, j) => j === i ? { ...x, text: e.target.value } : x) })} />
                      <Button type="button" variant="ghost" size="icon" aria-label={th ? "ลบ" : "Remove"} disabled={d.choices.length <= 2} onClick={() => setD({ choices: d.choices.filter((_, j) => j !== i), correct: d.correct.filter((x) => x !== c.id) })}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  ))}
                  {d.choices.length < 10 && <Button type="button" variant="outline" size="sm" onClick={() => setD({ choices: [...d.choices, { id: nid(), text: "" }] })}>{th ? "เพิ่มตัวเลือก" : "Add choice"}</Button>}
                </div>
              )}
              {d.kind === "tf" && (
                <div className="flex gap-2">{[true, false].map((v) => <Button key={String(v)} type="button" variant={d.tf === v ? "default" : "outline"} onClick={() => setD({ tf: v })}>{v ? (th ? "ถูก" : "True") : (th ? "ผิด" : "False")}</Button>)}</div>
              )}
              {d.kind === "short" && <div><Label>{th ? "คำตอบที่ยอมรับ (บรรทัดละ 1 คำตอบ ไม่สนตัวพิมพ์เล็กใหญ่/ช่องว่าง)" : "Accepted answers (one per line, case/space-insensitive)"}</Label><Textarea rows={3} value={d.accepted} onChange={(e) => setD({ accepted: e.target.value })} /></div>}
              {d.kind === "fill" && <div><Label>{th ? "เฉลยแต่ละช่อง (บรรทัดละช่อง คั่นคำตอบที่ยอมรับด้วย | )" : "Answers per blank (one line per blank, separate alternatives with | )"}</Label><Textarea rows={3} value={d.blanks} onChange={(e) => setD({ blanks: e.target.value })} /></div>}
              {d.kind === "matching" && <MatchingEditor d={d} setD={setD} th={th} />}
              {(d.kind === "fill" || d.kind === "matching") && (
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={editing.meta.partial} onCheckedChange={(v) => setM({ partial: !!v })} />{th ? "ให้คะแนนบางส่วนตามจำนวนที่ถูก" : "Partial credit per correct part"}</label>
              )}
              <div><Label>{th ? "คำอธิบายเฉลย (แสดงเมื่อเปิดเผยเฉลย)" : "Explanation (shown when key is released)"}</Label><Textarea rows={2} maxLength={5000} value={editing.meta.explanation} onChange={(e) => setM({ explanation: e.target.value })} /></div>
              <Button type="submit" disabled={save.isPending}>{save.isPending ? "…" : th ? "บันทึก" : "Save"}</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MatchingEditor({ d, setD, th }: { d: QuestionDraft; setD: (p: Partial<QuestionDraft>) => void; th: boolean }) {
  const edit = (side: "left" | "right", i: number, text: string) => setD({ [side]: d[side].map((x: Choice, j: number) => j === i ? { ...x, text } : x) } as Partial<QuestionDraft>);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-2">
        <Label>{th ? "ฝั่งซ้าย → คู่ที่ถูก" : "Left → correct match"}</Label>
        {d.left.map((l, i) => (
          <div key={l.id} className="flex gap-1">
            <Input value={l.text} maxLength={300} onChange={(e) => edit("left", i, e.target.value)} />
            <select aria-label={th ? "คู่ที่ถูก" : "Correct match"} className={`${sel} w-28`} value={d.pairs[l.id] ?? ""} onChange={(e) => setD({ pairs: { ...d.pairs, [l.id]: e.target.value } })}>
              <option value="">—</option>{d.right.map((r, j) => <option key={r.id} value={r.id}>{r.text || `#${j + 1}`}</option>)}
            </select>
          </div>
        ))}
        {d.left.length < 10 && <Button type="button" variant="outline" size="sm" onClick={() => setD({ left: [...d.left, { id: nid(), text: "" }] })}>{th ? "เพิ่ม" : "Add"}</Button>}
      </div>
      <div className="space-y-2">
        <Label>{th ? "ฝั่งขวา (ใส่ตัวลวงเพิ่มได้)" : "Right (distractors allowed)"}</Label>
        {d.right.map((r, i) => <Input key={r.id} value={r.text} maxLength={300} onChange={(e) => edit("right", i, e.target.value)} />)}
        <Button type="button" variant="outline" size="sm" onClick={() => setD({ right: [...d.right, { id: nid(), text: "" }] })}>{th ? "เพิ่ม" : "Add"}</Button>
      </div>
    </div>
  );
}

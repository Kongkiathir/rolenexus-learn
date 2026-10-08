import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/i18n";
import { DEFAULT_ABSOLUTE, DEFAULT_CURVE, FORMULAS, LETTERS, validCutoffs, weightTotal, type Cutoffs } from "@/lib/grade-rules";
import { selectCls } from "./gb-shared";
import type { GbCtx } from "./types";

type Comp = { id: string; name: string; weight: number; max_score: number; source: string; source_id: string | null; sort_order: number };
const blank = { id: null as string | null, name: "", weight: "", max: "100", source: "manual", source_id: "" };

export function ComponentsPanel({ ctx }: { ctx: GbCtx }) {
  const { th, locale, runId, courseId, editable } = ctx;
  const q = useQuery({
    queryKey: ["gbx", runId, "components"],
    queryFn: async () => {
      const [c, qz, as] = await Promise.all([
        supabase.from("grade_components").select("*").eq("run_id", runId).order("sort_order"),
        supabase.from("quizzes").select("id, title").eq("course_id", courseId),
        supabase.from("assignments").select("id, title").eq("course_id", courseId),
      ]);
      if (c.error) throw c.error;
      return { comps: c.data as Comp[], quizzes: qz.data ?? [], assignments: as.data ?? [] };
    },
  });
  const [f, setF] = useState(blank);
  const save = useMutation({
    mutationFn: async () => {
      const w = Number(f.weight), m = Number(f.max);
      if (!f.name.trim()) throw new Error(th ? "กรุณาระบุชื่อองค์ประกอบ" : "Name required");
      if (!(w > 0 && w <= 100)) throw new Error(th ? "น้ำหนักต้องมากกว่า 0 และไม่เกิน 100" : "Weight must be 0–100");
      if (!(m > 0)) throw new Error(th ? "คะแนนเต็มต้องมากกว่า 0" : "Max must be > 0");
      if (f.source !== "manual" && !f.source_id) throw new Error(th ? "กรุณาเลือกแบบทดสอบ/งาน" : "Pick a source");
      const { error } = await supabase.rpc("gb_save_component", {
        _run: runId, _id: f.id as string, _name: f.name, _weight: w, _max: m, _source: f.source,
        _source_id: (f.source === "manual" ? null : f.source_id) as string, _sort: f.id ? q.data!.comps.find((c) => c.id === f.id)!.sort_order : q.data!.comps.length,
      });
      if (error) throw error;
    },
    onSuccess: () => { setF(blank); toast.success(th ? "บันทึกแล้ว" : "Saved"); q.refetch(); ctx.refresh(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.rpc("gb_delete_component", { _id: id }); if (error) throw error; },
    onSuccess: () => { q.refetch(); toast.success(th ? "ลบแล้ว" : "Deleted"); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });

  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const { comps, quizzes, assignments } = q.data!;
  const total = weightTotal(comps);
  const srcName = (c: Comp) => c.source === "quiz" ? quizzes.find((x) => x.id === c.source_id)?.title : c.source === "assignment" ? assignments.find((x) => x.id === c.source_id)?.title : null;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-xl border bg-card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{th ? "องค์ประกอบคะแนน" : "Score components"}</h2>
          <Badge variant={total === 100 ? "default" : "destructive"}>{th ? "น้ำหนักรวม" : "Total"} {total}%</Badge>
        </div>
        {!comps.length ? <EmptyState message={th ? "ยังไม่มีองค์ประกอบ เพิ่มให้น้ำหนักรวมเท่ากับ 100%" : "No components yet — add up to 100%"} /> : (
          <ul className="divide-y">
            {comps.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="font-medium">{c.name}</span>
                <Badge variant="outline">{c.weight}%</Badge>
                <span className="text-muted-foreground">{th ? "เต็ม" : "max"} {c.max_score}</span>
                {c.source !== "manual" && <Badge variant="secondary">{c.source === "quiz" ? (th ? "แบบทดสอบ" : "Quiz") : (th ? "งาน" : "Assignment")}: {srcName(c) ?? "—"}</Badge>}
                {editable && (
                  <span className="ml-auto flex gap-1">
                    <Button size="icon" variant="ghost" aria-label={th ? "แก้ไข" : "Edit"} onClick={() => setF({ id: c.id, name: c.name, weight: String(c.weight), max: String(c.max_score), source: c.source, source_id: c.source_id ?? "" })}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label={th ? "ลบ" : "Delete"} onClick={() => del.mutate(c.id)}><Trash2 className="h-4 w-4" /></Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        {editable ? (
          <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <div className="sm:col-span-2"><Label>{th ? "ชื่อองค์ประกอบ" : "Name"}</Label><Input value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={th ? "เช่น สอบกลางภาค" : "e.g. Midterm"} /></div>
            <div><Label>{th ? "น้ำหนัก (%)" : "Weight (%)"}</Label><Input type="number" step="0.01" value={f.weight} onChange={(e) => setF({ ...f, weight: e.target.value })} /></div>
            <div><Label>{th ? "คะแนนเต็ม" : "Max score"}</Label><Input type="number" step="0.01" value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} /></div>
            <div><Label>{th ? "แหล่งคะแนน" : "Source"}</Label>
              <select className={selectCls + " w-full"} value={f.source} onChange={(e) => setF({ ...f, source: e.target.value, source_id: "" })}>
                <option value="manual">{th ? "กรอก/นำเข้าเอง" : "Manual / import"}</option>
                <option value="quiz">{th ? "แบบทดสอบ (คะแนนดีที่สุด)" : "Quiz (best attempt)"}</option>
                <option value="assignment">{th ? "งานมอบหมาย (ตรวจแล้ว)" : "Assignment (graded)"}</option>
              </select>
            </div>
            {f.source !== "manual" && (
              <div><Label>{th ? "เลือก" : "Pick"}</Label>
                <select className={selectCls + " w-full"} value={f.source_id} onChange={(e) => setF({ ...f, source_id: e.target.value })}>
                  <option value="">—</option>
                  {(f.source === "quiz" ? quizzes : assignments).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
                </select>
              </div>
            )}
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" disabled={save.isPending}><Plus className="mr-1 h-4 w-4" />{f.id ? (th ? "บันทึกการแก้ไข" : "Save") : (th ? "เพิ่มองค์ประกอบ" : "Add component")}</Button>
              {f.id && <Button type="button" variant="ghost" onClick={() => setF(blank)}>{th ? "ยกเลิก" : "Cancel"}</Button>}
            </div>
          </form>
        ) : <p className="mt-4 text-sm text-muted-foreground">{th ? "แก้ไขได้เฉพาะสถานะร่างหรือถูกส่งกลับ โดยผู้สอน/ผู้ดูแลรายวิชา" : "Editable only in Draft/Returned by course staff"}</p>}
      </section>
      <SettingsForm ctx={ctx} />
    </div>
  );
}

function CutoffInputs({ value, onChange, step, disabled }: { value: Cutoffs; onChange: (c: Cutoffs) => void; step: string; disabled: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
      {LETTERS.map((k) => (
        <div key={k}><Label className="text-xs">{k} ≥</Label>
          <Input type="number" step={step} disabled={disabled} value={String(value[k])} onChange={(e) => onChange({ ...value, [k]: e.target.value === "" ? NaN : Number(e.target.value) })} /></div>
      ))}
    </div>
  );
}

function SettingsForm({ ctx }: { ctx: GbCtx }) {
  const { th, locale, gb, editable, runId } = ctx;
  const init = () => ({
    mode: gb?.mode ?? "absolute", scale: gb?.scale_type ?? "letter",
    cut: (gb?.cutoffs as Cutoffs) ?? DEFAULT_ABSOLUTE, curve: (gb?.curve_cutoffs as Cutoffs) ?? DEFAULT_CURVE,
    su: String(gb?.su_pass ?? 50), minN: String(gb?.curve_min_n ?? 10), appeal: String(gb?.appeal_days ?? 14),
  });
  const [s, setS] = useState(init);
  useEffect(() => setS(init()), [gb?.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useMutation({
    mutationFn: async () => {
      if (!validCutoffs(s.cut, [0, 100]) || !validCutoffs(s.curve)) throw new Error("invalid_cutoffs");
      const su = Number(s.su), n = Number(s.minN), ad = Number(s.appeal);
      if (!(su >= 0 && su <= 100) || !(n >= 2) || !(ad >= 0 && ad <= 365)) throw new Error(th ? "ค่าตั้งไม่ถูกต้อง" : "Invalid settings");
      const { error } = await supabase.rpc("gb_save_settings", { _run: runId, _mode: s.mode, _scale: s.scale, _cutoffs: s.cut, _curve: s.curve, _su_pass: su, _curve_min_n: Math.floor(n), _appeal_days: Math.floor(ad) });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "บันทึกเกณฑ์แล้ว" : "Scale saved"); ctx.refresh(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const dis = !editable;
  return (
    <section className="space-y-4 rounded-xl border bg-card p-5">
      <h2 className="text-lg font-semibold">{th ? "ระบบเกรดและวิธีตัดเกรด" : "Grade scale & method"}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label>{th ? "ระบบเกรด" : "Scale"}</Label>
          <select className={selectCls + " w-full"} disabled={dis} value={s.scale} onChange={(e) => setS({ ...s, scale: e.target.value })}>
            <option value="letter">A, B+, B, C+, C, D+, D, F</option>
            <option value="su">S / U</option>
          </select></div>
        {s.scale === "letter" && (
          <div><Label>{th ? "วิธีตัดเกรด" : "Method"}</Label>
            <select className={selectCls + " w-full"} disabled={dis} value={s.mode} onChange={(e) => setS({ ...s, mode: e.target.value })}>
              <option value="absolute">Absolute ({th ? "อิงเกณฑ์" : "criterion"})</option>
              <option value="curve">Curve ({th ? "อิงกลุ่ม z-score" : "z-score"})</option>
            </select></div>
        )}
      </div>
      <div className="rounded-md bg-muted/50 p-3 text-xs leading-relaxed">
        <p>{FORMULAS.total}</p>
        <p>{s.scale === "su" ? FORMULAS.su : s.mode === "curve" ? FORMULAS.curve : FORMULAS.absolute}</p>
        {s.scale === "letter" && s.mode === "curve" && <p>{th ? `ต้องมีผู้เรียนอย่างน้อย ${s.minN} คนและคะแนนมีการกระจาย (SD > 0) มิฉะนั้นระบบไม่ตัดเกรดให้` : `Requires ≥ ${s.minN} learners and SD > 0`}</p>}
      </div>
      {s.scale === "su" ? (
        <div className="max-w-xs"><Label>{th ? "เกณฑ์ผ่าน S (คะแนนรวม ≥)" : "S when total ≥"}</Label><Input type="number" disabled={dis} value={s.su} onChange={(e) => setS({ ...s, su: e.target.value })} /></div>
      ) : s.mode === "absolute" ? (
        <div><Label>{th ? "เกณฑ์คะแนนรวม (ต่ำกว่า D = F)" : "Total cutoffs (below D = F)"}</Label><CutoffInputs value={s.cut} step="0.01" disabled={dis} onChange={(cut) => setS({ ...s, cut })} /></div>
      ) : (
        <>
          <div><Label>{th ? "เกณฑ์ z-score (ต่ำกว่า D = F)" : "z cutoffs (below D = F)"}</Label><CutoffInputs value={s.curve} step="0.1" disabled={dis} onChange={(curve) => setS({ ...s, curve })} /></div>
          <div className="max-w-xs"><Label>{th ? "จำนวนผู้เรียนขั้นต่ำสำหรับ Curve" : "Minimum learners for curve"}</Label><Input type="number" disabled={dis} value={s.minN} onChange={(e) => setS({ ...s, minN: e.target.value })} /></div>
        </>
      )}
      <div className="max-w-xs"><Label>{th ? "ระยะเวลายื่นอุทธรณ์หลังประกาศ (วัน)" : "Appeal window after publication (days)"}</Label><Input type="number" disabled={dis} value={s.appeal} onChange={(e) => setS({ ...s, appeal: e.target.value })} /></div>
      <p className="text-xs text-muted-foreground">{th ? "ค่าเริ่มต้นเป็นค่าชั่วคราว รอยืนยันตามระเบียบมหาวิทยาลัย" : "Defaults are provisional pending university regulations"}</p>
      {editable && <Button onClick={() => save.mutate()} disabled={save.isPending}>{th ? "บันทึกเกณฑ์" : "Save scale"}</Button>}
    </section>
  );
}

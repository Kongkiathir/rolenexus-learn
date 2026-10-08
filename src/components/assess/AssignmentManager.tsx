import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Paperclip, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { bangkokLocalToIso, fmtBangkok } from "@/lib/run-rules";
import { rubricTotal, type RubricRow } from "@/lib/assessment-rules";

const nid = () => crypto.randomUUID().slice(0, 8);

export function AssignmentManager({ courseId }: { courseId: string }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [f, setF] = useState({ title: "", instructions: "", opens: "", due: "", allow_late: false, late_until: "", max_files: 3 });
  const [rubric, setRubric] = useState<RubricRow[]>([{ id: nid(), criterion: "", description: "", max_points: 10 }]);
  const list = useQuery({
    queryKey: ["assignments-admin", courseId],
    queryFn: async () => { const { data, error } = await supabase.from("assignments").select("*").eq("course_id", courseId).order("due_at", { ascending: false }); if (error) throw error; return data; },
  });
  const create = useMutation({
    mutationFn: async () => {
      if (!f.title.trim() || !f.due) throw new Error(th ? "กรุณากรอกชื่อและกำหนดส่ง" : "Title and due date are required");
      const rows = rubric.map((r) => ({ ...r, criterion: r.criterion.trim(), max_points: Number(r.max_points) }));
      if (rows.some((r) => !r.criterion || !(r.max_points > 0))) throw new Error(friendlyError("invalid_rubric", locale));
      const { error } = await supabase.from("assignments").insert({
        course_id: courseId, title: f.title.trim(), instructions: f.instructions, opens_at: f.opens ? bangkokLocalToIso(f.opens) : null, due_at: bangkokLocalToIso(f.due)!,
        allow_late: f.allow_late, late_until: f.allow_late && f.late_until ? bangkokLocalToIso(f.late_until) : null, max_files: Number(f.max_files), rubric: rows as any,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "สร้างงานแล้ว (ฉบับร่าง)" : "Created (draft)"); setF({ title: "", instructions: "", opens: "", due: "", allow_late: false, late_until: "", max_files: 3 }); qc.invalidateQueries({ queryKey: ["assignments-admin", courseId] }); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => { const { error } = await supabase.from("assignments").update({ status }).eq("id", id); if (error) throw error; },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["assignments-admin", courseId] }), onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (list.isLoading) return <LoadingState />;
  if (list.error) return <ErrorState message={friendlyError(list.error, locale)} onRetry={() => list.refetch()} />;
  const sel = list.data!.find((a) => a.id === selected);
  return (
    <div className="space-y-6">
      <form className="space-y-3 rounded-xl border bg-card p-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
        <h3 className="font-semibold">{th ? "สร้างงานมอบหมาย" : "New assignment"}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><Label>{th ? "ชื่องาน" : "Title"}</Label><Input value={f.title} maxLength={200} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          <div className="sm:col-span-2"><Label>{th ? "คำชี้แจง" : "Instructions"}</Label><Textarea rows={3} value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} /></div>
          <div><Label>{th ? "เปิดรับ (เวลาไทย)" : "Opens (Bangkok)"}</Label><Input type="datetime-local" value={f.opens} onChange={(e) => setF({ ...f, opens: e.target.value })} /></div>
          <div><Label>{th ? "กำหนดส่ง (เวลาไทย)" : "Due (Bangkok)"}</Label><Input type="datetime-local" required value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></div>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.allow_late} onCheckedChange={(v) => setF({ ...f, allow_late: !!v })} />{th ? "รับงานส่งช้า (ระบุว่าช้า)" : "Accept late (marked late)"}</label>
          {f.allow_late && <div><Label>{th ? "รับช้าถึง" : "Late until"}</Label><Input type="datetime-local" value={f.late_until} onChange={(e) => setF({ ...f, late_until: e.target.value })} /></div>}
          <div><Label>{th ? "จำนวนไฟล์สูงสุด" : "Max files"}</Label><Input type="number" min={0} max={10} value={f.max_files} onChange={(e) => setF({ ...f, max_files: Number(e.target.value) })} /></div>
        </div>
        <Label>Rubric ({rubricTotal(rubric)} {th ? "คะแนน" : "pts"})</Label>
        {rubric.map((r, i) => (
          <div key={r.id} className="grid gap-2 sm:grid-cols-[1fr_1fr_100px_auto]">
            <Input placeholder={th ? "เกณฑ์" : "Criterion"} value={r.criterion} onChange={(e) => setRubric(rubric.map((x, j) => j === i ? { ...x, criterion: e.target.value } : x))} />
            <Input placeholder={th ? "คำอธิบาย" : "Description"} value={r.description} onChange={(e) => setRubric(rubric.map((x, j) => j === i ? { ...x, description: e.target.value } : x))} />
            <Input type="number" min={0.5} step={0.5} aria-label={th ? "คะแนนเต็ม" : "Max points"} value={r.max_points} onChange={(e) => setRubric(rubric.map((x, j) => j === i ? { ...x, max_points: Number(e.target.value) } : x))} />
            <Button type="button" variant="ghost" size="icon" aria-label={th ? "ลบ" : "Remove"} disabled={rubric.length <= 1} onClick={() => setRubric(rubric.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
          </div>
        ))}
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setRubric([...rubric, { id: nid(), criterion: "", description: "", max_points: 5 }])}><Plus className="mr-1 h-4 w-4" />{th ? "เพิ่มเกณฑ์" : "Add criterion"}</Button>
          <Button type="submit" className="ml-auto" disabled={create.isPending}>{th ? "สร้าง" : "Create"}</Button>
        </div>
      </form>

      {!list.data!.length ? <EmptyState message={th ? "ยังไม่มีงาน" : "No assignments"} /> : (
        <ul className="divide-y rounded-xl border bg-card">
          {list.data!.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
              <button type="button" className="font-medium hover:underline" onClick={() => setSelected(a.id === selected ? null : a.id)}>{a.title}</button>
              {a.is_demo && <DemoBadge />}<Badge variant="outline">{a.status}</Badge>
              <span className="text-xs text-muted-foreground">{th ? "ส่ง" : "Due"} {fmtBangkok(a.due_at, locale)}</span>
              <div className="ml-auto flex gap-1">
                {a.status !== "published" && <Button size="sm" variant="outline" onClick={() => setStatus.mutate({ id: a.id, status: "published" })}>{th ? "เผยแพร่" : "Publish"}</Button>}
                {a.status === "published" && <Button size="sm" variant="outline" onClick={() => setStatus.mutate({ id: a.id, status: "closed" })}>{th ? "ปิดรับ" : "Close"}</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {sel && <Submissions assignment={sel} />}
    </div>
  );
}

function Submissions({ assignment }: { assignment: any }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const rubric = (assignment.rubric as RubricRow[]) ?? [];
  const [grading, setGrading] = useState<{ id: string; scores: Record<string, string>; feedback: string } | null>(null);
  const q = useQuery({
    queryKey: ["submissions", assignment.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("assignment_submissions").select("*").eq("assignment_id", assignment.id).order("submitted_at");
      if (error) throw error;
      const ids = data.map((s) => s.user_id);
      const { data: profs } = ids.length ? await supabase.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] as any[] };
      return data.map((s) => ({ ...s, who: profs?.find((p: any) => p.id === s.user_id) }));
    },
  });
  const grade = useMutation({
    mutationFn: async () => {
      const scores: Record<string, number> = {};
      for (const r of rubric) scores[r.id] = Number(grading!.scores[r.id]);
      const { error } = await supabase.rpc("grade_submission", { _submission: grading!.id, _scores: scores as any, _feedback: grading!.feedback });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "บันทึกคะแนนแล้ว" : "Graded"); setGrading(null); qc.invalidateQueries({ queryKey: ["submissions", assignment.id] }); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const openFile = async (path: string) => {
    const { data, error } = await supabase.storage.from("assignment-files").createSignedUrl(path, 300);
    if (error) { toast.error(friendlyError(error, locale)); return; }
    window.open(data.signedUrl, "_blank", "noopener");
  };
  return (
    <section className="space-y-2 rounded-xl border bg-card p-4">
      <h3 className="font-semibold">{th ? "งานที่ส่ง" : "Submissions"} — {assignment.title}</h3>
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState message={th ? "ยังไม่มีผู้ส่ง" : "No submissions"} /> : (
        <ul className="space-y-3">
          {q.data!.map((s) => (
            <li key={s.id} className="rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <b>{s.who?.full_name || s.who?.email || s.user_id.slice(0, 8)}</b>
                <span className="text-muted-foreground">{fmtBangkok(s.submitted_at, locale)}</span>
                {s.is_late && <Badge variant="destructive">{th ? "ส่งช้า" : "Late"}</Badge>}
                <Badge variant="secondary">{s.status === "graded" ? `${Number(s.score)} / ${rubricTotal(rubric)}` : (th ? "รอตรวจ" : "To grade")}</Badge>
                {s.status !== "graded" && <Button size="sm" className="ml-auto" onClick={() => setGrading({ id: s.id, scores: {}, feedback: "" })}>{th ? "ตรวจ" : "Grade"}</Button>}
              </div>
              {s.body && <p className="mt-2 whitespace-pre-wrap">{s.body}</p>}
              {(s.files as any[]).map((f) => <button key={f.path} type="button" className="mr-3 inline-flex items-center gap-1 text-brand-ink hover:underline" onClick={() => openFile(f.path)}><Paperclip className="h-3 w-3" />{f.name}</button>)}
              {grading?.id === s.id && (
                <form className="mt-3 space-y-2 rounded-md bg-muted p-3" onSubmit={(e) => { e.preventDefault(); grade.mutate(); }}>
                  {rubric.map((r) => (
                    <div key={r.id} className="flex items-center gap-2">
                      <span className="flex-1">{r.criterion} <span className="text-xs text-muted-foreground">/ {r.max_points}</span></span>
                      <Input type="number" min={0} max={r.max_points} step={0.5} required className="w-24" aria-label={r.criterion} value={grading.scores[r.id] ?? ""}
                        onChange={(e) => setGrading({ ...grading, scores: { ...grading.scores, [r.id]: e.target.value } })} />
                    </div>
                  ))}
                  <Textarea rows={2} placeholder={th ? "ความเห็นถึงผู้เรียน" : "Feedback"} value={grading.feedback} onChange={(e) => setGrading({ ...grading, feedback: e.target.value })} />
                  <div className="flex gap-2"><Button type="submit" disabled={grade.isPending}>{th ? "บันทึกคะแนน" : "Save grade"}</Button><Button type="button" variant="ghost" onClick={() => setGrading(null)}>{th ? "ยกเลิก" : "Cancel"}</Button></div>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

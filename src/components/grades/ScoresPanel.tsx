import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, RefreshCw, Save, Upload } from "lucide-react";
import { readSheet } from "read-excel-file/browser";
import writeXlsxFile from "write-excel-file/browser";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/i18n";
import { computeTotal, parseScoreSheet, type ParsedImport, type SheetCell } from "@/lib/grade-rules";
import { ISSUE_TEXT } from "./gb-shared";
import type { GbCtx, Preview } from "./types";

type Comp = { id: string; name: string; weight: number; max_score: number; source: string };

export function ScoresPanel({ ctx }: { ctx: GbCtx }) {
  const { th, locale, runId, editable } = ctx;
  const q = useQuery({
    queryKey: ["gbx", runId, "scores"],
    queryFn: async () => {
      const [c, p] = await Promise.all([
        supabase.from("grade_components").select("id, name, weight, max_score, source").eq("run_id", runId).order("sort_order"),
        supabase.rpc("gb_preview", { _run: runId }),
      ]);
      if (c.error) throw c.error;
      if (p.error) throw p.error;
      const comps = c.data as Comp[];
      const s = comps.length ? await supabase.from("grade_scores").select("component_id, user_id, score").in("component_id", comps.map((x) => x.id)) : { data: [], error: null };
      if (s.error) throw s.error;
      const scores: Record<string, Record<string, number>> = {};
      for (const r of s.data ?? []) (scores[r.user_id] ??= {})[r.component_id] = Number(r.score);
      return { comps, roster: (p.data as unknown as Preview).rows, scores };
    },
  });
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [parsed, setParsed] = useState<(ParsedImport & { file: string }) | null>(null);

  const saveGrid = useMutation({
    mutationFn: async () => {
      const rows = Object.entries(edits).filter(([, v]) => v.trim() !== "").map(([k, v]) => { const [user_id, component_id] = k.split(":"); return { user_id, component_id, score: v }; });
      if (!rows.length) throw new Error(th ? "ไม่มีการเปลี่ยนแปลง" : "Nothing to save");
      const { error } = await supabase.rpc("gb_set_scores", { _run: runId, _rows: rows });
      if (error) throw error;
      return rows.length;
    },
    onSuccess: (n) => { setEdits({}); toast.success(th ? `บันทึก ${n} ช่องแล้ว` : `Saved ${n} cells`); q.refetch(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const sync = useMutation({
    mutationFn: async () => { const { data, error } = await supabase.rpc("gb_sync_sources", { _run: runId }); if (error) throw error; return data as number; },
    onSuccess: (n) => { toast.success(th ? `ดึงคะแนน ${n} รายการจากแบบทดสอบ/งาน` : `Pulled ${n} scores`); q.refetch(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const doImport = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("gb_import_scores", { _run: runId, _file: parsed!.file, _rows: parsed!.rows });
      if (error) throw error;
      return data as { ok: number; total: number; errors: unknown[] };
    },
    onSuccess: (d) => {
      setParsed(null); q.refetch(); ctx.refresh();
      (d.errors.length ? toast.warning : toast.success)(th ? `นำเข้าสำเร็จ ${d.ok}/${d.total} แถว${d.errors.length ? ` ผิดพลาด ${d.errors.length}` : ""} (บันทึกใน job แล้ว)` : `Imported ${d.ok}/${d.total}; ${d.errors.length} errors (job recorded)`);
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });

  const totals = useMemo(() => {
    if (!q.data) return {};
    const o: Record<string, number> = {};
    for (const r of q.data.roster) {
      const sc: Record<string, number | undefined> = { ...q.data.scores[r.user_id] };
      for (const c of q.data.comps) { const e = edits[`${r.user_id}:${c.id}`]; if (e != null && e !== "" && Number.isFinite(Number(e))) sc[c.id] = Number(e); }
      o[r.user_id] = computeTotal(q.data.comps, sc);
    }
    return o;
  }, [q.data, edits]);

  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const { comps, roster, scores } = q.data!;
  if (!comps.length) return <EmptyState message={th ? "เพิ่มองค์ประกอบคะแนนก่อน" : "Add components first"} />;

  const template = async () => {
    const header = ["email", "name", ...comps.map((c) => c.name)].map((v) => ({ value: v, fontWeight: "bold" as const }));
    const rows = roster.map((r) => [r.email ?? "", r.name ?? "", ...comps.map((c) => scores[r.user_id]?.[c.id] ?? null)]);
    await writeXlsxFile([header, ...rows]).toFile(`gradebook-template-${runId.slice(0, 8)}.xlsx`);
  };
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name) || file.size > 5 * 1024 * 1024) { toast.error(th ? "รองรับไฟล์ .xlsx ไม่เกิน 5MB" : ".xlsx up to 5MB only"); return; }
    try {
      const sheet = (await readSheet(file)) as SheetCell[][];
      setParsed({ ...parseScoreSheet(sheet, comps, roster.map((r) => r.email ?? "").filter(Boolean)), file: file.name });
    } catch (e) { toast.error(th ? "อ่านไฟล์ไม่ได้: " + String(e) : "Cannot read file: " + String(e)); }
  };

  return (
    <div className="space-y-4">
      {editable && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => saveGrid.mutate()} disabled={saveGrid.isPending || !Object.keys(edits).length}><Save className="mr-1 h-4 w-4" />{th ? "บันทึกคะแนน" : "Save scores"}</Button>
          {comps.some((c) => c.source !== "manual") && <Button variant="outline" onClick={() => sync.mutate()} disabled={sync.isPending}><RefreshCw className="mr-1 h-4 w-4" />{th ? "ดึงคะแนนจากแบบทดสอบ/งาน" : "Pull quiz/assignment scores"}</Button>}
          <Button variant="outline" onClick={template}><Download className="mr-1 h-4 w-4" />{th ? "ดาวน์โหลดแม่แบบ Excel" : "Excel template"}</Button>
          <label className="inline-flex cursor-pointer items-center rounded-md border px-3 text-sm hover:bg-muted">
            <Upload className="mr-1 h-4 w-4" />{th ? "นำเข้า Excel" : "Import Excel"}
            <input type="file" accept=".xlsx" className="sr-only" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </div>
      )}
      {parsed && (
        <section className="rounded-xl border bg-card p-4">
          <h3 className="font-semibold">{th ? "ตรวจข้อมูลก่อนนำเข้า" : "Validate before import"}: {parsed.file}</h3>
          <p className="text-sm text-muted-foreground">{th ? `คอลัมน์ที่จับคู่: ${parsed.matched.join(", ") || "—"} · พร้อมนำเข้า ${parsed.rows.length} ช่อง · พบปัญหา ${parsed.issues.length}` : `Matched: ${parsed.matched.join(", ") || "—"} · ${parsed.rows.length} cells ready · ${parsed.issues.length} issues`}</p>
          {parsed.issues.length > 0 && (
            <ul className="mt-2 max-h-48 overflow-auto text-sm">
              {parsed.issues.map((i, k) => <li key={k} className="text-destructive">{th ? "แถว" : "Row"} {i.row}: {ISSUE_TEXT[i.code]?.[locale] ?? i.code}{i.detail ? ` — ${i.detail}` : ""}</li>)}
            </ul>
          )}
          <p className="mt-2 text-xs text-muted-foreground">{th ? "ช่องว่างจะไม่ทับคะแนนเดิม ระบบตรวจซ้ำทุกแถวฝั่งเซิร์ฟเวอร์และบันทึกผลใน job" : "Blank cells never overwrite; the server re-validates and logs a job"}</p>
          <div className="mt-3 flex gap-2">
            <Button onClick={() => doImport.mutate()} disabled={doImport.isPending || !parsed.rows.length}>{th ? "ยืนยันนำเข้า" : "Confirm import"}</Button>
            <Button variant="ghost" onClick={() => setParsed(null)}>{th ? "ยกเลิก" : "Cancel"}</Button>
          </div>
        </section>
      )}
      {!roster.length ? <EmptyState message={th ? "ยังไม่มีผู้ลงทะเบียนที่ยืนยันแล้ว" : "No confirmed enrollments"} /> : (
        <div className="overflow-x-auto rounded-xl border">
           <table className="w-full min-w-[420px] text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-2 text-left">{th ? "ผู้เรียน" : "Learner"}</th>
                {comps.map((c) => <th key={c.id} className="p-2 text-left">{c.name}<div className="text-xs font-normal text-muted-foreground">{c.weight}% · /{c.max_score}</div></th>)}
                 <th className="whitespace-nowrap p-2 text-right">{th ? "รวม" : "Total"}</th>
              </tr>
            </thead>
            <tbody>
              {roster.map((r) => (
                <tr key={r.user_id} className="border-t">
                   <td className="p-2"><div className="font-medium">{r.name ?? "—"}</div><div className="text-xs text-muted-foreground [overflow-wrap:normal]">{r.email}</div></td>
                  {comps.map((c) => {
                    const k = `${r.user_id}:${c.id}`;
                    const cur = scores[r.user_id]?.[c.id];
                    const v = edits[k] ?? (cur != null ? String(cur) : "");
                    const bad = edits[k] != null && edits[k] !== "" && !(Number(edits[k]) >= 0 && Number(edits[k]) <= c.max_score);
                    return (
                      <td key={c.id} className="p-1">
                        {editable ? <Input aria-label={`${r.email} ${c.name}`} type="number" step="0.01" min={0} max={c.max_score} value={v} className={`h-8 w-24 ${bad ? "border-destructive" : ""} ${cur == null && edits[k] == null ? "bg-destructive/5" : ""}`} onChange={(e) => setEdits({ ...edits, [k]: e.target.value })} />
                          : <span className={cur == null ? "text-destructive" : ""}>{cur ?? (th ? "ขาด" : "missing")}</span>}
                      </td>
                    );
                  })}
                   <td className="whitespace-nowrap p-2 text-right font-semibold">{totals[r.user_id]?.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground"><Badge variant="outline" className="mr-1">!</Badge>{th ? "ช่องพื้นแดงคือยังไม่มีคะแนน ต้องกรอกให้ครบ (ใส่ 0 ได้) ก่อนส่งรับรอง" : "Red cells are missing; fill all (0 allowed) before submitting"}</p>
    </div>
  );
}

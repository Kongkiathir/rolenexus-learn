import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { FileSpreadsheet, FileText, Send } from "lucide-react";
import writeXlsxFile from "write-excel-file/browser";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, IntegrationBadge, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";
import { REGISTRAR_COLUMNS, REGISTRAR_FORMAT, registrarCsv, type RegistrarRow } from "@/lib/grade-rules";
import { pushGradesToRegistrar } from "@/lib/grades.functions";
import type { IntegrationStatus } from "@/lib/integrations";
import { JOB_STATUS } from "./gb-shared";
import type { GbCtx } from "./types";

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function JobsPanel({ ctx }: { ctx: GbCtx }) {
  const { th, locale, runId, status, isStaff } = ctx;
  const push = useServerFn(pushGradesToRegistrar);
  const q = useQuery({
    queryKey: ["gbx", runId, "jobs"],
    queryFn: async () => {
      const [j, a] = await Promise.all([
        supabase.from("grade_jobs").select("*").eq("run_id", runId).order("started_at", { ascending: false }).limit(50),
        supabase.from("integration_adapters").select("status").eq("key", "registrar").maybeSingle(),
      ]);
      if (j.error) throw j.error;
      return { jobs: j.data, registrar: (a.data?.status ?? "demo") as IntegrationStatus };
    },
  });
  const exp = useMutation({
    mutationFn: async (fmt: "csv" | "xlsx") => {
      const { data, error } = await supabase.rpc("gb_export", { _run: runId, _kind: "export", _target: `registrar-${fmt}-v0` });
      if (error) throw error;
      const rows = (data as { rows: RegistrarRow[] }).rows;
      const name = `grades-${runId.slice(0, 8)}`;
      if (fmt === "csv") download(name + ".csv", registrarCsv(rows), "text/csv;charset=utf-8");
      else await writeXlsxFile([REGISTRAR_COLUMNS.map((c) => ({ value: c, fontWeight: "bold" as const })), ...rows.map((r) => REGISTRAR_COLUMNS.map((c) => r[c] ?? null))]).toFile(name + ".xlsx");
      return rows.length;
    },
    onSuccess: (n) => { toast.success(th ? `ส่งออก ${n} รายการ (บันทึก job แล้ว)` : `Exported ${n} rows (job recorded)`); q.refetch(); },
    onError: (e) => { toast.error(friendlyError(e, locale)); q.refetch(); },
  });
  const send = useMutation({
    mutationFn: () => push({ data: { runId } }),
    onSuccess: (r) => {
      q.refetch();
      if (r.status === "failed") toast.error(r.reason === "not_connected" ? (th ? "ยังไม่ได้เชื่อมระบบทะเบียน — บันทึก job เป็นล้มเหลว ไม่มีข้อมูลถูกส่ง" : "Registrar not connected — job recorded as failed") : (th ? "ส่งไม่สำเร็จ: " : "Failed: ") + r.reason);
      else toast.success(th ? "ระบบทะเบียนตอบรับแล้ว" : "Registrar accepted");
    },
    onError: (e) => { toast.error(friendlyError(e, locale)); q.refetch(); },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const { jobs, registrar } = q.data!;
  const can = isStaff && status === "published";
  const kindName = (k: string) => k === "import" ? (th ? "นำเข้า Excel" : "Excel import") : k === "export" ? (th ? "ส่งออกไฟล์" : "File export") : (th ? "ส่งระบบทะเบียน" : "Registrar push");
  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">{th ? "ส่งออกตามรูปแบบทะเบียน" : "Registrar export"}</h2><IntegrationBadge status={registrar} /></div>
        <p className="text-sm text-muted-foreground">{th ? "รูปแบบ" : "Format"}: {REGISTRAR_FORMAT} — {REGISTRAR_COLUMNS.join(", ")}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!can || exp.isPending} onClick={() => exp.mutate("csv")}><FileText className="mr-1 h-4 w-4" />CSV</Button>
          <Button variant="outline" disabled={!can || exp.isPending} onClick={() => exp.mutate("xlsx")}><FileSpreadsheet className="mr-1 h-4 w-4" />Excel</Button>
          <Button disabled={!can || send.isPending} onClick={() => send.mutate()}><Send className="mr-1 h-4 w-4" />{th ? "ส่งผ่าน API ทะเบียน" : "Push via registrar API"}</Button>
        </div>
        {!can && <p className="text-xs text-muted-foreground">{th ? "ส่งออกได้หลังประกาศผลแล้ว โดยผู้สอน/ผู้ดูแล" : "Available after publication for course staff"}</p>}
        <p className="text-xs text-muted-foreground">{th ? "API ทะเบียนยังไม่ได้เชื่อม (ไม่มี URL/คีย์) การกดส่งจะบันทึก job เป็น “ล้มเหลว: not_connected” ตามจริง" : "Registrar API not connected; pushes are recorded as failed: not_connected"}</p>
      </section>
      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-2 text-lg font-semibold">{th ? "ประวัติงานนำเข้า/ส่งออก" : "Import/export jobs"}</h2>
        {!jobs.length ? <EmptyState message={th ? "ยังไม่มีงาน" : "No jobs yet"} /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-muted-foreground"><th className="p-2">{th ? "เวลา" : "Time"}</th><th className="p-2">{th ? "ประเภท" : "Kind"}</th><th className="p-2">{th ? "สถานะ" : "Status"}</th><th className="p-2">{th ? "สำเร็จ/ทั้งหมด" : "OK/total"}</th><th className="p-2">{th ? "รายละเอียด" : "Detail"}</th></tr></thead>
              <tbody>{jobs.map((j) => (
                <tr key={j.id} className="border-t align-top">
                  <td className="p-2 whitespace-nowrap">{fmtBangkok(j.started_at, locale)}</td>
                  <td className="p-2">{kindName(j.kind)}{j.file_name ? <div className="text-xs text-muted-foreground">{j.file_name}</div> : null}</td>
                  <td className="p-2"><Badge variant={JOB_STATUS[j.status]?.variant}>{JOB_STATUS[j.status]?.[locale] ?? j.status}</Badge></td>
                  <td className="p-2">{j.ok_rows}/{j.total_rows}</td>
                  <td className="p-2 text-xs text-muted-foreground">{(j.errors as Array<{ code: string; row?: number; message?: string }>).slice(0, 5).map((e, i) => <div key={i}>{e.row ? `#${e.row} ` : ""}{e.code}{e.message ? `: ${e.message}` : ""}</div>)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

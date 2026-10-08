import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, ChevronLeft, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { useI18n } from "@/lib/i18n";
import { platformLabel } from "@/lib/presentation-labels";

export function AuditLog() {
  const { locale } = useI18n();
  const th = locale === "th";
  const [testOnly, setTestOnly] = useState(true);
  const [kind, setKind] = useState("all");
  const [actor, setActor] = useState("");
  const [page, setPage] = useState(0);
  const q = useQuery({
    queryKey: ["audit", testOnly, kind, actor, page],
    queryFn: async () => {
      const capture = await supabase.rpc("capture_test_signins");
      if (capture.error) throw capture.error;
      let query = supabase.from("audit_logs").select("*", { count: "exact" });
      if (testOnly) query = query.eq("actor_is_test", true);
      if (kind === "signin") query = query.eq("action", "SIGN_IN");
      if (kind === "changes") query = query.neq("action", "SIGN_IN");
      if (actor.trim()) query = query.ilike("actor_label", `%${actor.trim()}%`);
      const result = await query.order("created_at", { ascending: false }).order("id", { ascending: false }).range(page * 50, page * 50 + 49);
      if (result.error) throw result.error;
      return { rows: result.data, count: result.count ?? 0 };
    },
  });
  return <div className="mt-4 space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={testOnly} onChange={e => { setTestOnly(e.target.checked); setPage(0); }} />{th ? "เฉพาะบัญชีทดสอบ" : "Test accounts only"}</label>
      <select aria-label={th ? "ประเภทเหตุการณ์" : "Event type"} value={kind} onChange={e => { setKind(e.target.value); setPage(0); }} className="h-9 rounded-md border bg-background px-3 text-sm">
        <option value="all">{th ? "ทุกเหตุการณ์" : "All events"}</option><option value="signin">{th ? "เข้าสู่ระบบ" : "Sign-ins"}</option><option value="changes">{th ? "เปลี่ยนแปลงข้อมูล" : "Data changes"}</option>
      </select>
      <Input className="w-64" aria-label={th ? "ค้นหาผู้กระทำ" : "Search actor"} placeholder={th ? "ค้นหาผู้กระทำ" : "Search actor"} value={actor} onChange={e => { setActor(e.target.value); setPage(0); }} />
      <Button variant="outline" size="icon" aria-label={th ? "รีเฟรชประวัติ" : "Refresh audit"} title={th ? "รีเฟรชประวัติ" : "Refresh audit"} onClick={() => q.refetch()}><RefreshCw className="size-4" /></Button>
    </div>
    {q.isLoading ? <LoadingState /> : q.isError ? <ErrorState onRetry={() => q.refetch()} /> : !q.data?.rows.length ? <EmptyState message={th ? "ไม่พบประวัติในเงื่อนไขนี้" : "No matching events"} /> : <>
      <div className="overflow-x-auto border">
        <table className="w-full text-sm"><thead className="bg-muted text-left"><tr>{(th ? ["เวลา (กรุงเทพฯ)", "ผู้กระทำ", "เหตุการณ์", "ข้อมูล", "รายละเอียด"] : ["Time (Bangkok)", "Actor", "Event", "Record", "Details"]).map(h => <th key={h} scope="col" className="p-3">{h}</th>)}</tr></thead>
          <tbody>{q.data.rows.map(r => <tr key={r.id} className="border-t align-top">
            <td className="whitespace-nowrap p-3">{new Date(r.created_at).toLocaleString(th ? "th-TH" : "en-GB", { timeZone: "Asia/Bangkok" })}</td>
            <td className="min-w-48 p-3"><p>{r.actor_label ?? (th ? "ระบบ" : "System")}</p>{r.actor_is_test && <DemoBadge />}<p className="mt-1 break-all text-xs text-muted-foreground">{r.actor_id}</p></td>
            <td className="p-3">{r.action === "SIGN_IN" ? (th ? "เข้าสู่ระบบ" : "Sign-in") : r.action}</td>
            <td className="max-w-64 break-all p-3"><p>{platformLabel(r.table_name, locale)}</p><p className="text-xs text-muted-foreground">{r.record_id}</p></td>
            <td className="min-w-48 p-3"><p>{platformLabel(r.reason ?? "", locale)}</p><details><summary className="cursor-pointer">{th ? "ข้อมูลก่อน / หลัง" : "Before / after"}</summary><pre className="mt-2 max-w-xl whitespace-pre-wrap break-all text-xs">{platformLabel(JSON.stringify({ before: r.old_data, after: r.new_data }, null, 2), locale)}</pre></details></td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="flex items-center justify-end gap-3 text-sm"><span>{q.data.count} {th ? "รายการ" : "events"} · {page + 1}</span><Button size="icon" variant="outline" aria-label={th ? "หน้าก่อน" : "Previous page"} disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft className="size-4" /></Button><Button size="icon" variant="outline" aria-label={th ? "หน้าถัดไป" : "Next page"} disabled={(page + 1) * 50 >= q.data.count} onClick={() => setPage(page + 1)}><ChevronRight className="size-4" /></Button></div>
    </>}
  </div>;
}
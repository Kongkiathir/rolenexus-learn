import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { ENROLLMENT_STATUS_LABEL, CREDIT_POLICY_LABEL, type CreditPolicy, type EnrollmentStatus } from "@/lib/enrollment-rules";
import { fmtBangkok } from "@/lib/run-rules";

const sel = "h-9 rounded-md border bg-background px-2 text-sm";

export function EnrollmentRoster({ runId, runs, cname }: { runId: string; runs: Array<{ id: string; course_id: string; term: string; status: string }>; cname: (id: string) => string }) {
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const [ov, setOv] = useState({ email: "", reason: "", overQuota: false });
  const [act, setAct] = useState<{ id: string; kind: "cancel" | "transfer"; reason: string; to: string; policy: CreditPolicy } | null>(null);

  const q = useQuery({
    queryKey: ["roster", runId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("run_roster", { _run: runId });
      if (error) throw error;
      return data ?? [];
    },
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["roster", runId] }); qc.invalidateQueries({ queryKey: ["admin-run", runId] }); };
  const onErr = (e: unknown) => toast.error(friendlyError(e, locale));

  const override = useMutation({
    mutationFn: async () => {
      if (!/^\S+@\S+\.\S+$/.test(ov.email.trim())) throw new Error(th ? "อีเมลไม่ถูกต้อง" : "Invalid email");
      if (ov.reason.trim().length < 5) throw new Error("reason_required");
      const { error } = await supabase.rpc("staff_override_enroll", { _run: runId, _email: ov.email.trim(), _reason: ov.reason, _over_quota: ov.overQuota });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "อนุมัติพิเศษแล้ว" : "Approved"); setOv({ email: "", reason: "", overQuota: false }); refresh(); },
    onError: onErr,
  });
  const run = useMutation({
    mutationFn: async () => {
      if (!act) return;
      if (act.reason.trim().length < 5) throw new Error("reason_required");
      const { error } = act.kind === "cancel"
        ? await supabase.rpc("staff_cancel_enrollment", { _enrollment: act.id, _reason: act.reason })
        : await supabase.rpc("transfer_enrollment", { _enrollment: act.id, _to_run: act.to, _policy: act.policy, _reason: act.reason });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "ดำเนินการแล้ว" : "Done"); setAct(null); refresh(); qc.invalidateQueries({ queryKey: ["roster"] }); },
    onError: onErr,
  });

  return (
    <section className="space-y-4 rounded-xl border bg-card p-5">
      <h3 className="font-semibold">{th ? "รายชื่อผู้ลงทะเบียน" : "Roster"}</h3>
      <div className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_1fr_auto_auto]">
        <Input placeholder={th ? "อีเมลผู้เรียน" : "Learner email"} value={ov.email} onChange={(e) => setOv({ ...ov, email: e.target.value })} maxLength={200} />
        <Input placeholder={th ? "เหตุผลการอนุมัติพิเศษ (จำเป็น)" : "Reason (required)"} value={ov.reason} onChange={(e) => setOv({ ...ov, reason: e.target.value })} maxLength={500} />
        <label className="flex items-center gap-2 text-sm"><Switch checked={ov.overQuota} onCheckedChange={(v) => setOv({ ...ov, overQuota: v })} />{th ? "เกินโควตา" : "Over quota"}</label>
        <Button onClick={() => override.mutate()} disabled={override.isPending}>{th ? "อนุมัติพิเศษ" : "Approve"}</Button>
        <p className="text-xs text-muted-foreground sm:col-span-4">{th ? "ข้ามเงื่อนไข prerequisite/ช่วงสมัครได้เฉพาะผู้ดูแลคณะหรือผู้ดูแลกลาง ระบบบันทึกผู้อนุมัติและเหตุผล" : "Faculty/central admins only; approver and reason are recorded"}</p>
      </div>
      {q.isLoading ? <LoadingState /> : q.isError ? <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState message={th ? "ยังไม่มีผู้ลงทะเบียน" : "No enrollments yet"} /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-1">{th ? "ผู้เรียน" : "Learner"}</th><th>{th ? "สถานะ" : "Status"}</th><th>{th ? "หมายเหตุ" : "Note"}</th><th /></tr></thead>
            <tbody>
              {q.data!.map((r) => (
                <tr key={r.enrollment_id} className="border-t align-top">
                  <td className="py-2">{r.full_name || "—"}<div className="text-xs text-muted-foreground">{r.email}</div></td>
                  <td className="py-2">
                    <Badge variant="outline">{ENROLLMENT_STATUS_LABEL[r.status as EnrollmentStatus][locale]}{r.waitlist_position ? ` #${r.waitlist_position}` : ""}</Badge>
                    {r.over_quota && <Badge variant="destructive" className="ml-1">{th ? "เกินโควตา" : "Over quota"}</Badge>}
                  </td>
                  <td className="py-2 text-xs text-muted-foreground">
                    {r.reason}{r.override_reason && ` · ${th ? "อนุมัติพิเศษ" : "override"}: ${r.override_reason}`}
                    {r.reserved_until && ` · ${th ? "กันที่ถึง" : "held until"} ${fmtBangkok(r.reserved_until, locale)}`}
                  </td>
                  <td className="py-2 text-right">
                    {(r.status === "confirmed" || r.status === "pending" || r.status === "waitlisted") && (
                      <div className="flex justify-end gap-1">
                        {r.status === "confirmed" && <Button size="sm" variant="outline" onClick={() => setAct({ id: r.enrollment_id, kind: "transfer", reason: "", to: "", policy: "carry_progress" })}>{th ? "ย้าย" : "Transfer"}</Button>}
                        <Button size="sm" variant="ghost" onClick={() => setAct({ id: r.enrollment_id, kind: "cancel", reason: "", to: "", policy: "carry_progress" })}>{th ? "ยกเลิก" : "Cancel"}</Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {act && (
        <div className="space-y-2 rounded-lg border border-primary/40 p-3">
          <p className="text-sm font-medium">{act.kind === "cancel" ? (th ? "ยกเลิกการลงทะเบียน" : "Cancel enrollment") : (th ? "ย้ายรายวิชา" : "Transfer")}</p>
          {act.kind === "transfer" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <select className={sel} value={act.to} onChange={(e) => setAct({ ...act, to: e.target.value })}>
                <option value="">{th ? "— รอบปลายทาง —" : "— destination run —"}</option>
                {runs.filter((x) => x.id !== runId && x.status === "open").map((x) => <option key={x.id} value={x.id}>{cname(x.course_id)} · {x.term}</option>)}
              </select>
              <select className={sel} value={act.policy} onChange={(e) => setAct({ ...act, policy: e.target.value as CreditPolicy })}>
                {(Object.keys(CREDIT_POLICY_LABEL) as CreditPolicy[]).map((p) => <option key={p} value={p}>{CREDIT_POLICY_LABEL[p][locale]}</option>)}
              </select>
            </div>
          )}
          <Input placeholder={th ? "เหตุผล (จำเป็น)" : "Reason (required)"} value={act.reason} onChange={(e) => setAct({ ...act, reason: e.target.value })} maxLength={500} />
          <div className="flex gap-2">
            <Button variant={act.kind === "cancel" ? "destructive" : "default"} disabled={run.isPending || (act.kind === "transfer" && !act.to)} onClick={() => run.mutate()}>{th ? "ยืนยัน" : "Confirm"}</Button>
            <Button variant="ghost" onClick={() => setAct(null)}>{th ? "ปิด" : "Close"}</Button>
          </div>
        </div>
      )}
    </section>
  );
}

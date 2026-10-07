import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { ProgressBar } from "@/components/catalog-ui";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { friendlyError, useI18n } from "@/lib/i18n";
import {
  LEVELS, LEVEL_LABEL, bangkokLocalToIso, enrollmentPhase, fmtBangkok, isoToBangkokLocal, overQuotaAlert,
  quotaPct, runSettingsSchema, statusChangeSchema,
} from "@/lib/run-rules";
import { submitRefund } from "@/lib/refund.functions";
import { EnrollmentRoster } from "@/components/EnrollmentRoster";

const sel = "h-9 w-full rounded-md border bg-background px-3 text-sm";
const num = (v: string) => (v.trim() === "" ? null : Number(v));

const MSG: Record<string, [string, string]> = {
  window_order: ["วันปิดรับต้องหลังวันเปิดรับ", "Close must be after open"],
  min_gt_cap: ["ผู้สมัครขั้นต่ำต้องไม่เกินโควตา", "Minimum cannot exceed capacity"],
  early_bird_pair: ["Early Bird ต้องระบุทั้งราคาและวันสิ้นสุด", "Early Bird needs price and end date"],
  early_bird_price: ["ราคา Early Bird ต้องต่ำกว่าราคาปกติ และใช้กับรอบที่มีค่าใช้จ่าย", "Early Bird must be below price, paid runs only"],
  video_url: ["รองรับลิงก์ https จาก YouTube หรือ Vimeo เท่านั้น", "Only https YouTube/Vimeo links"],
  reason_required: ["กรุณาระบุเหตุผลอย่างน้อย 5 ตัวอักษร", "Reason (5+ chars) required"],
};

export function RunAdminPanel() {
  const { pick, locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const acc = useAccount();
  const refund = useServerFn(submitRefund);
  const [runId, setRunId] = useState("");

  const list = useQuery({
    queryKey: ["admin-runs"],
    queryFn: async () => {
      const [runs, courses] = await Promise.all([
        supabase.from("course_runs").select("*").order("starts_on", { ascending: false }),
        supabase.from("courses").select("id, code, title_th, title_en, faculty_id").order("code"),
      ]);
      if (runs.error || courses.error) throw runs.error ?? courses.error;
      return { runs: runs.data, courses: courses.data };
    },
  });

  const detail = useQuery({
    queryKey: ["admin-run", runId],
    enabled: !!runId,
    queryFn: async () => {
      const run = list.data!.runs.find((r) => r.id === runId)!;
      const [stats, prereqs, refunds] = await Promise.all([
        supabase.rpc("run_stats", { _run: runId }),
        supabase.from("course_prerequisites").select("prereq_course_id").eq("course_id", run.course_id),
        supabase.from("refund_jobs").select("*").eq("run_id", runId).order("created_at"),
      ]);
      const err = stats.error ?? prereqs.error ?? refunds.error;
      if (err) throw err;
      return { stats: stats.data as any, prereqs: (prereqs.data ?? []).map((p) => p.prereq_course_id), refunds: refunds.data ?? [] };
    },
  });

  const run = list.data?.runs.find((r) => r.id === runId);
  type FormKey = "category" | "level" | "opens" | "closes" | "capacity" | "min" | "eb" | "ebUntil" | "video";
  const [form, setForm] = useState<Partial<Record<FormKey, string>>>({});
  const [st, setSt] = useState({ status: "suspended", reason: "", reopen: "" });
  const [newPre, setNewPre] = useState("");
  useEffect(() => {
    if (!run) return;
    setForm({
      category: run.category, level: run.level,
      opens: isoToBangkokLocal(run.enroll_opens_at), closes: isoToBangkokLocal(run.enroll_closes_at),
      capacity: run.capacity?.toString() ?? "", min: run.min_enrollment?.toString() ?? "",
      eb: run.early_bird_price?.toString() ?? "", ebUntil: isoToBangkokLocal(run.early_bird_until),
      video: run.preview_video_url ?? "",
    });
  }, [run?.id, run?.status_changed_at]);

  const refresh = () => { qc.invalidateQueries({ queryKey: ["admin-runs"] }); qc.invalidateQueries({ queryKey: ["admin-run", runId] }); qc.invalidateQueries({ queryKey: ["run-catalog"] }); };
  const err = (m: string) => toast.error(MSG[m] ? MSG[m][th ? 0 : 1] : m);

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        category: form.category ?? "", level: (form.level ?? "all") as any,
        enroll_opens_at: form.opens ? bangkokLocalToIso(form.opens) : null,
        enroll_closes_at: form.closes ? bangkokLocalToIso(form.closes) : null,
        capacity: num(form.capacity ?? ""), min_enrollment: num(form.min ?? ""),
        early_bird_price: num(form.eb ?? ""), early_bird_until: form.ebUntil ? bangkokLocalToIso(form.ebUntil) : null,
        preview_video_url: form.video?.trim() || null,
        price: Number(run!.price), access: run!.access,
      };
      const p = runSettingsSchema.safeParse(payload);
      if (!p.success) throw new Error(p.error.issues[0]!.message);
      const { price: _p, access: _a, ...upd } = p.data;
      const { error } = await supabase.from("course_runs").update(upd).eq("id", runId);
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "บันทึกแล้ว" : "Saved"); refresh(); },
    onError: (e) => (MSG[(e as Error).message] ? err((e as Error).message) : toast.error(friendlyError(e, locale))),
  });

  const changeStatus = useMutation({
    mutationFn: async () => {
      const p = statusChangeSchema.safeParse({ status: st.status, reason: st.reason, expected_reopen_on: st.reopen || null });
      if (!p.success) throw new Error(p.error.issues[0]!.message);
      const { error } = await supabase.from("course_runs").update({
        status: p.data.status, status_reason: p.data.reason || null,
        expected_reopen_on: p.data.status === "suspended" ? p.data.expected_reopen_on : null,
      }).eq("id", runId);
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "เปลี่ยนสถานะและแจ้งผู้ลงทะเบียนแล้ว" : "Status changed; enrollees notified"); setSt({ status: "suspended", reason: "", reopen: "" }); refresh(); },
    onError: (e) => (MSG[(e as Error).message] ? err((e as Error).message) : toast.error(friendlyError(e, locale))),
  });

  const prereq = useMutation({
    mutationFn: async ({ id, add }: { id: string; add: boolean }) => {
      const res = add
        ? await supabase.from("course_prerequisites").insert({ course_id: run!.course_id, prereq_course_id: id })
        : await supabase.from("course_prerequisites").delete().eq("course_id", run!.course_id).eq("prereq_course_id", id);
      if (res.error) throw res.error;
    },
    onSuccess: () => { setNewPre(""); refresh(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });

  const doRefund = useMutation({
    mutationFn: async (jobId: string) => refund({ data: { jobId } }),
    onSuccess: (r) => { toast.error(r.error); refresh(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });

  if (list.isLoading || acc.isLoading) return <LoadingState />;
  if (list.isError) return <ErrorState message={friendlyError(list.error, locale)} onRetry={() => list.refetch()} />;
  const { runs, courses } = list.data!;
  const cname = (id: string) => { const c = courses.find((x) => x.id === id); return c ? `${c.code} ${pick(c.title_th, c.title_en)}` : "—"; };
  if (!runs.length) return <EmptyState message={th ? "ยังไม่มีรอบสอนในขอบเขตของคุณ" : "No runs in your scope"} />;
  const field = (label: string, el: React.ReactNode) => <div className="space-y-1"><Label>{label}</Label>{el}</div>;
  const set = (k: FormKey) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });
  const s = detail.data?.stats;
  const pct = s ? quotaPct(s.enrolled, s.capacity) : null;
  const maxDay = s ? Math.max(1, ...s.trend.map((t: any) => t.count)) : 1;

  return (
    <div className="mt-4 space-y-4">
      <select className={sel} value={runId} onChange={(e) => setRunId(e.target.value)} aria-label={th ? "เลือกรอบสอน" : "Choose run"}>
        <option value="">{th ? "— เลือกรอบสอน —" : "— choose a run —"}</option>
        {runs.map((r) => <option key={r.id} value={r.id}>{cname(r.course_id)} · {r.term} · {r.status}</option>)}
      </select>
      {run && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="space-y-3 rounded-xl border bg-card p-5">
            <div className="flex items-center gap-2"><h3 className="font-semibold">{th ? "การรับสมัคร" : "Enrollment settings"}</h3>{run.is_demo && <DemoBadge />}<Badge variant="outline">{enrollmentPhase(run)}</Badge></div>
            <p className="text-xs text-muted-foreground">{th ? "กรอกเวลาเป็นเวลาประเทศไทย ระบบตรวจช่วงสมัครด้วยเวลา server" : "Enter Bangkok time; the server enforces the window"}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {field(th ? "หมวดหมู่" : "Category", <Input value={form.category ?? ""} onChange={set("category")} maxLength={60} />)}
              {field(th ? "ระดับ" : "Level", <select className={sel} value={form.level ?? "all"} onChange={set("level")}>{LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l][locale]}</option>)}</select>)}
              {field(th ? "เปิดรับสมัคร" : "Opens", <Input type="datetime-local" value={form.opens ?? ""} onChange={set("opens")} />)}
              {field(th ? "ปิดรับสมัคร" : "Closes", <Input type="datetime-local" value={form.closes ?? ""} onChange={set("closes")} />)}
              {field(th ? "โควตา" : "Capacity", <Input type="number" min={1} value={form.capacity ?? ""} onChange={set("capacity")} />)}
              {field(th ? "ผู้สมัครขั้นต่ำ" : "Minimum", <Input type="number" min={1} value={form.min ?? ""} onChange={set("min")} />)}
              {run.access === "paid" && <>
                {field(`Early Bird (฿, ${th ? "ปกติ" : "regular"} ฿${Number(run.price)})`, <Input type="number" min={1} value={form.eb ?? ""} onChange={set("eb")} />)}
                {field(th ? "Early Bird ถึง" : "Early Bird until", <Input type="datetime-local" value={form.ebUntil ?? ""} onChange={set("ebUntil")} />)}
              </>}
              <div className="sm:col-span-2">{field("Preview Video (YouTube/Vimeo)", <Input value={form.video ?? ""} onChange={set("video")} placeholder="https://www.youtube.com/watch?v=..." />)}</div>
            </div>
            <Button onClick={() => save.mutate()} disabled={save.isPending || run.status === "cancelled"}>{th ? "บันทึก" : "Save"}</Button>

            <div className="border-t pt-3">
              <Label>{th ? "รายวิชาที่ต้องผ่านก่อน" : "Prerequisites"}</Label>
              <ul className="mt-1 space-y-1 text-sm">
                {(detail.data?.prereqs ?? []).map((id) => (
                  <li key={id} className="flex items-center justify-between">{cname(id)}<Button size="sm" variant="ghost" onClick={() => prereq.mutate({ id, add: false })}>{th ? "ลบ" : "Remove"}</Button></li>
                ))}
              </ul>
              <div className="mt-2 flex gap-2">
                <select className={sel} value={newPre} onChange={(e) => setNewPre(e.target.value)}>
                  <option value="">—</option>
                  {courses.filter((c) => c.id !== run.course_id && !(detail.data?.prereqs ?? []).includes(c.id)).map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
                </select>
                <Button variant="outline" disabled={!newPre} onClick={() => prereq.mutate({ id: newPre, add: true })}>{th ? "เพิ่ม" : "Add"}</Button>
              </div>
            </div>
          </section>

          <section className="space-y-4">
            <div className="space-y-2 rounded-xl border bg-card p-5">
              <h3 className="font-semibold">{th ? "สถิติการสมัคร (ข้อมูลจริง)" : "Enrollment (live data)"}</h3>
              {detail.isLoading ? <LoadingState /> : detail.isError ? <ErrorState message={friendlyError(detail.error, locale)} /> : s && (
                <>
                  <p className="text-sm">{th ? "ลงทะเบียน" : "Enrolled"} {s.enrolled}{s.capacity ? ` / ${s.capacity}` : ""} · {th ? "สนใจ" : "Interested"} {s.interested}</p>
                  {pct != null && <ProgressBar value={Math.min(100, pct)} label={`${pct}%`} />}
                  {overQuotaAlert(s.enrolled, s.capacity) && <p className="flex items-center gap-1 text-sm text-destructive"><AlertTriangle className="h-4 w-4" />{th ? "เกิน 80% ของโควตา — แจ้งผู้ดูแลแล้ว" : "Over 80% of capacity — staff notified"}</p>}
                  {s.min_enrollment && s.enrolled < s.min_enrollment && <p className="text-sm text-warning-foreground">{th ? `ยังไม่ถึงขั้นต่ำ ${s.min_enrollment} คน` : `Below minimum of ${s.min_enrollment}`}</p>}
                  {s.trend.length === 0 ? <p className="text-sm text-muted-foreground">{th ? "ยังไม่มีผู้สมัคร" : "No enrollments yet"}</p> : (
                    <div className="flex h-28 items-end gap-1" aria-label="trend">
                      {s.trend.map((t: any) => (
                        <div key={t.day} className="flex flex-1 flex-col items-center gap-1" title={`${t.day}: +${t.count} (${t.cumulative})`}>
                          <div className="w-full rounded-t bg-primary" style={{ height: `${(t.count / maxDay) * 90}px` }} />
                          <span className="text-[9px] text-muted-foreground">{t.day.slice(5)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">{th ? "การแจ้งเตือน" : "Notifications"}: {Object.entries(s.notifications ?? {}).map(([k, v]) => `${k} ${v}`).join(" · ") || "—"}</p>
                </>
              )}
            </div>

            <div className="space-y-2 rounded-xl border bg-card p-5">
              <h3 className="font-semibold">{th ? "พัก / ยกเลิก / เปิดใหม่" : "Suspend / cancel / reopen"}</h3>
              {run.status_reason && <p className="text-sm text-muted-foreground">{th ? "เหตุผลล่าสุด" : "Last reason"}: {run.status_reason}{run.expected_reopen_on && ` · ${fmtBangkok(run.expected_reopen_on, locale, false)}`}</p>}
              {run.status === "cancelled" ? <p className="text-sm text-destructive">{th ? "รอบนี้ถูกยกเลิกแล้ว (เปลี่ยนสถานะไม่ได้)" : "Cancelled (final)"}</p> : (
                <>
                  <select className={sel} value={st.status} onChange={(e) => setSt({ ...st, status: e.target.value })}>
                    <option value="suspended">{th ? "พักการสอน" : "Suspend"}</option>
                    <option value="cancelled">{th ? "ยกเลิกรายวิชา" : "Cancel"}</option>
                    {run.status === "suspended" && <option value="open">{th ? "เปิดใหม่" : "Reopen"}</option>}
                  </select>
                  <Textarea rows={2} value={st.reason} onChange={(e) => setSt({ ...st, reason: e.target.value })} placeholder={th ? "เหตุผล (จำเป็น)" : "Reason (required)"} maxLength={500} />
                  {st.status === "suspended" && field(th ? "วันที่คาดว่าจะเปิดใหม่" : "Expected reopen date", <Input type="date" value={st.reopen} onChange={(e) => setSt({ ...st, reopen: e.target.value })} />)}
                  <Button variant={st.status === "cancelled" ? "destructive" : "default"} disabled={changeStatus.isPending} onClick={() => changeStatus.mutate()}>{th ? "ยืนยัน" : "Confirm"}</Button>
                  <p className="text-xs text-muted-foreground">{th ? "ผู้ลงทะเบียนและผู้สนใจจะได้รับแจ้งในระบบทันที (กำหนดภายใน 1 ชั่วโมง) อีเมลยังเป็น DEMO" : "Enrollees are notified in-app immediately (1-hour SLA); email is DEMO"}</p>
                </>
              )}
            </div>

            {(detail.data?.refunds.length ?? 0) > 0 && (
              <div className="space-y-2 rounded-xl border bg-card p-5">
                <h3 className="font-semibold">{th ? "งานคืนเงิน" : "Refund jobs"}</h3>
                <ul className="space-y-2 text-sm">
                  {detail.data!.refunds.map((j) => (
                    <li key={j.id} className="flex flex-wrap items-center gap-2">
                      ฿{Number(j.amount).toLocaleString()} <Badge variant="outline">{j.status}</Badge>
                      {j.last_error && <span className="text-xs text-destructive">{j.last_error}</span>}
                      {acc.data?.isAdmin && j.status !== "succeeded" && j.status !== "submitted" && <Button size="sm" variant="outline" disabled={doRefund.isPending} onClick={() => doRefund.mutate(j.id)}>{th ? "ส่งคำขอคืนเงิน" : "Submit refund"}</Button>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
          <div className="lg:col-span-2"><EnrollmentRoster runId={run.id} runs={runs} cname={cname} /></div>
        </div>
      )}
    </div>
  );
}

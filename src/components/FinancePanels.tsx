import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";
import { fmtTHB, REFUND_STATUS_LABEL } from "@/lib/commerce-rules";
import { submitOrderRefund } from "@/lib/commerce.functions";

type Fac = { id: string; name_th: string; name_en: string };
const sel = "h-10 w-full rounded-md border bg-background px-2";

function useT() { const { locale } = useI18n(); return { locale, th: locale === "th" }; }

// ---------- refunds ----------
export function RefundsPanel({ isAdmin }: { isAdmin: boolean }) {
  const { locale, th } = useT();
  const qc = useQueryClient();
  const submit = useServerFn(submitOrderRefund);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const q = useQuery({
    queryKey: ["fin-refunds"],
    queryFn: async () => {
      const [rr, jobs] = await Promise.all([
        supabase.from("refund_requests").select("id, amount, reason, status, review_note, created_at, user_id, order_items(courses(code), course_runs(term)), orders(order_no, is_demo)").order("created_at", { ascending: false }).limit(200),
        supabase.from("refund_jobs").select("id, amount, status, attempts, last_error, gateway_ref, created_at, order_item_id").order("created_at", { ascending: false }).limit(200),
      ]);
      if (rr.error) throw rr.error;
      if (jobs.error) throw jobs.error;
      return { requests: rr.data, jobs: jobs.data };
    },
  });
  const review = useMutation({
    mutationFn: async (v: { id: string; approve: boolean }) => {
      const { error } = await supabase.rpc("review_refund", { _request: v.id, _approve: v.approve, _note: notes[v.id] ?? "" });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "บันทึกผลพิจารณาแล้ว" : "Saved"); qc.invalidateQueries({ queryKey: ["fin-refunds"] }); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const send = useMutation({
    mutationFn: (jobId: string) => submit({ data: { jobId } }),
    onSuccess: (r) => { r.status === "succeeded" ? toast.success("DEMO: refund succeeded") : toast.error(r.error ?? r.status); qc.invalidateQueries({ queryKey: ["fin-refunds"] }); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const { requests, jobs } = q.data!;
  return (
    <div className="space-y-6">
      <section>
        <h3 className="mb-2 font-semibold">{th ? "คำขอคืนเงิน" : "Refund requests"}</h3>
        {requests.length === 0 ? <EmptyState message={th ? "ไม่มีคำขอคืนเงิน" : "No refund requests"} /> : (
          <ul className="space-y-2">{requests.map((r) => {
            const it = r.order_items as unknown as { courses: { code: string }; course_runs: { term: string } };
            const o = r.orders as unknown as { order_no: string; is_demo: boolean };
            return (
              <li key={r.id} className="rounded-lg border bg-card p-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2"><span className="font-medium">{o.order_no} · {it.courses.code} ({it.course_runs.term}) {o.is_demo && <DemoBadge />}</span>
                  <span>{fmtTHB(r.amount, locale)} · <Badge variant="secondary">{REFUND_STATUS_LABEL[r.status]?.[locale] ?? r.status}</Badge></span></div>
                <div className="text-muted-foreground">{r.reason} · {fmtBangkok(r.created_at, locale)}</div>
                {r.review_note && <div className="text-xs">{th ? "ความเห็น" : "Note"}: {r.review_note}</div>}
                {r.status === "requested" && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Input className="max-w-sm" placeholder={th ? "ความเห็น (จำเป็นเมื่อไม่อนุมัติ)" : "Note (required to reject)"} value={notes[r.id] ?? ""} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} />
                    <Button size="sm" disabled={review.isPending} onClick={() => review.mutate({ id: r.id, approve: true })}>{th ? "อนุมัติ" : "Approve"}</Button>
                    <Button size="sm" variant="outline" disabled={review.isPending} onClick={() => review.mutate({ id: r.id, approve: false })}>{th ? "ไม่อนุมัติ" : "Reject"}</Button>
                  </div>
                )}
              </li>
            );
          })}</ul>
        )}
      </section>
      <section>
        <h3 className="mb-2 font-semibold">{th ? "รายการคืนเงินที่ส่ง Gateway" : "Gateway refund jobs"}</h3>
        {jobs.length === 0 ? <EmptyState message={th ? "ไม่มีรายการ" : "None"} /> : (
          <ul className="space-y-2">{jobs.map((j) => (
            <li key={j.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3 text-sm">
              <div><div>{fmtTHB(j.amount, locale)} · <Badge variant={j.status === "succeeded" ? "default" : "secondary"}>{j.status}</Badge> · {th ? "ครั้งที่ส่ง" : "attempts"} {j.attempts}</div>
                {j.last_error && <div className="text-xs text-destructive">{j.last_error}</div>}{j.gateway_ref && <div className="text-xs text-muted-foreground">{j.gateway_ref}</div>}</div>
              {isAdmin && j.status !== "succeeded" && <Button size="sm" variant="outline" disabled={send.isPending} onClick={() => send.mutate(j.id)}>{th ? "ส่งไป Gateway" : "Submit to gateway"}</Button>}
            </li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}

// ---------- coupons ----------
export function CouponsPanel({ faculties, isAdmin }: { faculties: Fac[]; isAdmin: boolean }) {
  const { locale, th } = useT();
  const qc = useQueryClient();
  const blank = { code: "", kind: "percent", value: "", max_uses: "", per_user_limit: "1", min_subtotal: "0", faculty_id: isAdmin ? "" : faculties[0]?.id ?? "", valid_until: "" };
  const [f, setF] = useState(blank);
  const q = useQuery({
    queryKey: ["fin-coupons"],
    queryFn: async () => { const { data, error } = await supabase.from("coupons").select("*").order("created_at", { ascending: false }); if (error) throw error; return data; },
  });
  const save = useMutation({
    mutationFn: async () => {
      const value = Number(f.value);
      if (!/^[A-Za-z0-9_-]{3,32}$/.test(f.code.trim())) throw new Error(th ? "รหัสคูปอง 3–32 ตัว (A-Z 0-9 _ -)" : "Code: 3–32 chars A-Z 0-9 _ -");
      if (!(value > 0) || (f.kind === "percent" && value > 100)) throw new Error(th ? "มูลค่าส่วนลดไม่ถูกต้อง" : "Invalid discount value");
      const { error } = await supabase.from("coupons").insert({
        code: f.code.trim().toUpperCase(), kind: f.kind, value, max_uses: f.max_uses ? Number(f.max_uses) : null,
        per_user_limit: Number(f.per_user_limit) || 1, min_subtotal: Number(f.min_subtotal) || 0, faculty_id: f.faculty_id || null,
        valid_until: f.valid_until ? new Date(f.valid_until + "T23:59:59+07:00").toISOString() : null,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "สร้างคูปองแล้ว" : "Coupon created"); setF(blank); qc.invalidateQueries({ queryKey: ["fin-coupons"] }); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const toggle = useMutation({
    mutationFn: async (c: { id: string; is_active: boolean }) => { const { error } = await supabase.from("coupons").update({ is_active: !c.is_active }).eq("id", c.id); if (error) throw error; },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fin-coupons"] }),
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  return (
    <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
      <form className="space-y-2 rounded-lg border bg-card p-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <h3 className="font-semibold">{th ? "สร้างคูปอง" : "New coupon"}</h3>
        <div><Label htmlFor="cc">{th ? "รหัส" : "Code"}</Label><Input id="cc" value={f.code} maxLength={32} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></div>
        <div className="grid grid-cols-2 gap-2">
          <div><Label htmlFor="ck">{th ? "ประเภท" : "Type"}</Label><select id="ck" className={sel} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="percent">%</option><option value="fixed">{th ? "บาท" : "THB"}</option></select></div>
          <div><Label htmlFor="cv">{th ? "มูลค่า" : "Value"}</Label><Input id="cv" type="number" min="0" step="0.01" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} /></div>
          <div><Label htmlFor="cm">{th ? "ใช้ได้ทั้งหมด" : "Max uses"}</Label><Input id="cm" type="number" min="1" value={f.max_uses} onChange={(e) => setF({ ...f, max_uses: e.target.value })} /></div>
          <div><Label htmlFor="cp">{th ? "ต่อคน" : "Per user"}</Label><Input id="cp" type="number" min="1" value={f.per_user_limit} onChange={(e) => setF({ ...f, per_user_limit: e.target.value })} /></div>
          <div><Label htmlFor="cs">{th ? "ยอดขั้นต่ำ" : "Min subtotal"}</Label><Input id="cs" type="number" min="0" value={f.min_subtotal} onChange={(e) => setF({ ...f, min_subtotal: e.target.value })} /></div>
          <div><Label htmlFor="cu">{th ? "ใช้ได้ถึง" : "Valid until"}</Label><Input id="cu" type="date" value={f.valid_until} onChange={(e) => setF({ ...f, valid_until: e.target.value })} /></div>
        </div>
        <div><Label htmlFor="cf">{th ? "ใช้กับคณะ" : "Faculty scope"}</Label>
          <select id="cf" className={sel} value={f.faculty_id} onChange={(e) => setF({ ...f, faculty_id: e.target.value })}>
            {isAdmin && <option value="">{th ? "ทุกคณะ" : "All faculties"}</option>}
            {faculties.map((x) => <option key={x.id} value={x.id}>{th ? x.name_th : x.name_en}</option>)}
          </select></div>
        <Button type="submit" disabled={save.isPending} className="w-full">{th ? "บันทึก" : "Save"}</Button>
      </form>
      <div>{q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={friendlyError(q.error, locale)} /> : (q.data ?? []).length === 0 ? <EmptyState message={th ? "ยังไม่มีคูปอง" : "No coupons"} /> : (
        <ul className="space-y-2">{q.data!.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3 text-sm">
            <div><span className="font-mono font-semibold">{c.code}</span> · {c.kind === "percent" ? `${c.value}%` : fmtTHB(c.value, locale)}
              <span className="text-muted-foreground"> · {th ? "ต่อคน" : "per user"} {c.per_user_limit}{c.max_uses ? ` · ${th ? "สูงสุด" : "max"} ${c.max_uses}` : ""}{c.valid_until ? ` · ${th ? "ถึง" : "until"} ${fmtBangkok(c.valid_until, locale, false)}` : ""}</span>
              {c.is_demo && <DemoBadge className="ml-1" />}</div>
            <Button size="sm" variant="outline" onClick={() => toggle.mutate(c)}>{c.is_active ? (th ? "ปิดใช้งาน" : "Disable") : (th ? "เปิดใช้งาน" : "Enable")}</Button>
          </li>
        ))}</ul>
      )}</div>
    </div>
  );
}

// ---------- bundles (admin) ----------
export function BundlesPanel() {
  const { locale, th } = useT();
  const qc = useQueryClient();
  const [f, setF] = useState({ name_th: "", min_items: "2", discount_pct: "" });
  const q = useQuery({ queryKey: ["fin-bundles"], queryFn: async () => { const { data, error } = await supabase.from("bundle_rules").select("*").order("min_items"); if (error) throw error; return data; } });
  const save = useMutation({
    mutationFn: async () => {
      const pct = Number(f.discount_pct), n = Number(f.min_items);
      if (f.name_th.trim().length < 2 || !(n >= 2) || !(pct > 0 && pct <= 50)) throw new Error(th ? "ข้อมูลไม่ถูกต้อง (ส่วนลด 0–50%, อย่างน้อย 2 วิชา)" : "Invalid (0–50%, min 2 items)");
      const { error } = await supabase.from("bundle_rules").insert({ name_th: f.name_th.trim(), min_items: n, discount_pct: pct });
      if (error) throw error;
    },
    onSuccess: () => { setF({ name_th: "", min_items: "2", discount_pct: "" }); qc.invalidateQueries({ queryKey: ["fin-bundles"] }); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const toggle = useMutation({
    mutationFn: async (b: { id: string; is_active: boolean }) => { const { error } = await supabase.from("bundle_rules").update({ is_active: !b.is_active }).eq("id", b.id); if (error) throw error; },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fin-bundles"] }),
  });
  return (
    <div className="space-y-4">
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div><Label htmlFor="bn">{th ? "ชื่อโปรโมชัน" : "Name"}</Label><Input id="bn" value={f.name_th} onChange={(e) => setF({ ...f, name_th: e.target.value })} /></div>
        <div><Label htmlFor="bm">{th ? "จำนวนวิชาขั้นต่ำ" : "Min items"}</Label><Input id="bm" type="number" min="2" value={f.min_items} onChange={(e) => setF({ ...f, min_items: e.target.value })} /></div>
        <div><Label htmlFor="bp">{th ? "ส่วนลด %" : "Discount %"}</Label><Input id="bp" type="number" min="0" max="50" value={f.discount_pct} onChange={(e) => setF({ ...f, discount_pct: e.target.value })} /></div>
        <Button type="submit" disabled={save.isPending}>{th ? "เพิ่ม" : "Add"}</Button>
      </form>
      {q.isLoading ? <LoadingState /> : (q.data ?? []).length === 0 ? <EmptyState message={th ? "ยังไม่มีโปรโมชัน Bundle" : "No bundle rules"} /> : (
        <ul className="space-y-2">{q.data!.map((b) => (
          <li key={b.id} className="flex items-center justify-between rounded-lg border bg-card p-3 text-sm">
            <span>{b.name_th} · {th ? `ตั้งแต่ ${b.min_items} วิชา ลด ${b.discount_pct}%` : `${b.min_items}+ courses: ${b.discount_pct}% off`} {!b.is_active && <Badge variant="secondary">{th ? "ปิด" : "off"}</Badge>}</span>
            <Button size="sm" variant="outline" onClick={() => toggle.mutate(b)}>{b.is_active ? (th ? "ปิด" : "Disable") : (th ? "เปิด" : "Enable")}</Button>
          </li>
        ))}</ul>
      )}
      <p className="text-xs text-muted-foreground">{th ? "ใช้โปรโมชันที่ให้ส่วนลดสูงสุดเพียงรายการเดียว คำนวณฝั่ง Server" : "Only the single best matching rule applies, computed on the server."}</p>
    </div>
  );
}

// ---------- revenue allocation (admin edits, faculty admins read) ----------
export function AllocationPanel({ isAdmin }: { isAdmin: boolean }) {
  const { locale, th } = useT();
  const qc = useQueryClient();
  const [edit, setEdit] = useState<Record<string, string>>({});
  const q = useQuery({
    queryKey: ["fin-alloc"],
    queryFn: async () => {
      const [c, r] = await Promise.all([
        supabase.from("courses").select("id, code, title_th, title_en, faculty_id").order("code"),
        supabase.from("revenue_allocation_rules").select("course_id, faculty_pct, updated_at"),
      ]);
      if (c.error || r.error) throw c.error ?? r.error;
      return { courses: c.data, rules: new Map(r.data.map((x) => [x.course_id, x])) };
    },
  });
  const save = useMutation({
    mutationFn: async (courseId: string) => {
      const pct = Number(edit[courseId]);
      if (!(pct >= 0 && pct <= 100)) throw new Error(th ? "สัดส่วนต้องอยู่ระหว่าง 0–100" : "Must be 0–100");
      const { error } = await supabase.from("revenue_allocation_rules").upsert({ course_id: courseId, faculty_pct: pct });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "บันทึกแล้ว (มีผลกับการชำระเงินถัดไป)" : "Saved (applies to future payments)"); qc.invalidateQueries({ queryKey: ["fin-alloc"] }); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} />;
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">{th ? "สัดส่วนรายรับ (ไม่รวม VAT) ที่เข้าคณะ ส่วนที่เหลือเข้าส่วนกลาง · ถ้ายังไม่กำหนด ใช้ค่าเริ่มต้น คณะ 100%" : "Share of revenue (ex VAT) to the faculty; the rest goes to central. Default when unset: faculty 100%."}</p>
      <ul className="divide-y rounded-lg border bg-card">{q.data!.courses.map((c) => {
        const r = q.data!.rules.get(c.id);
        return (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
            <span><span className="font-medium">{c.code}</span> {th ? c.title_th : c.title_en}</span>
            <span className="flex items-center gap-2">
              {isAdmin ? (<>
                <Input className="w-24" type="number" min="0" max="100" placeholder={r ? String(r.faculty_pct) : "100"} value={edit[c.id] ?? ""} onChange={(e) => setEdit({ ...edit, [c.id]: e.target.value })} aria-label={`${c.code} faculty %`} />
                <span>% {th ? "คณะ" : "faculty"}</span>
                <Button size="sm" variant="outline" disabled={!edit[c.id] || save.isPending} onClick={() => save.mutate(c.id)}>{th ? "บันทึก" : "Save"}</Button>
              </>) : <span>{r ? `${r.faculty_pct}%` : (th ? "ค่าเริ่มต้น 100%" : "default 100%")} {th ? "คณะ" : "faculty"}</span>}
              {!r && isAdmin && <Badge variant="secondary">{th ? "ค่าเริ่มต้น" : "default"}</Badge>}
            </span>
          </li>
        );
      })}</ul>
    </div>
  );
}

// ---------- reconciliation + ledger (admin) ----------
export function ReconciliationPanel() {
  const { locale, th } = useT();
  const qc = useQueryClient();
  const [f, setF] = useState({ gateway: "demo", environment: "demo", date: new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10), total: "", count: "", fee: "", note: "" });
  const q = useQuery({
    queryKey: ["fin-recon"],
    queryFn: async () => {
      const [r, l] = await Promise.all([
        supabase.from("reconciliation_runs").select("*").order("created_at", { ascending: false }).limit(50),
        supabase.from("ledger_entries").select("id, entry_group, entry_type, account, debit, credit, channel, gateway, is_demo, memo, occurred_at").order("id", { ascending: false }).limit(60),
      ]);
      if (r.error || l.error) throw r.error ?? l.error;
      return { runs: r.data, ledger: l.data };
    },
  });
  const run = useMutation({
    mutationFn: async () => {
      if (f.total === "" || f.count === "") throw new Error(th ? "กรอกยอดและจำนวนรายการจาก Settlement report" : "Enter statement total and count");
      const { data, error } = await supabase.rpc("reconcile_day", { _gateway: f.gateway, _environment: f.environment, _date: f.date,
        _statement_total: Number(f.total), _statement_count: Number(f.count), _statement_fee: Number(f.fee || 0), _note: f.note });
      if (error) throw error;
      return data as unknown as { status: string; difference: number };
    },
    onSuccess: (d) => { d.status === "matched" ? toast.success(th ? "ยอดตรงกัน" : "Matched") : toast.error(th ? `ยอดไม่ตรง ต่าง ${d.difference}` : `Mismatch: ${d.difference}`); qc.invalidateQueries({ queryKey: ["fin-recon"] }); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  return (
    <div className="space-y-6">
      <form className="grid gap-2 rounded-lg border bg-card p-4 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); run.mutate(); }}>
        <h3 className="font-semibold sm:col-span-4">{th ? "กระทบยอดกับ Settlement report ของ Gateway" : "Reconcile with gateway settlement report"}</h3>
        <div><Label htmlFor="rg">Gateway</Label><select id="rg" className={sel} value={f.gateway} onChange={(e) => setF({ ...f, gateway: e.target.value })}><option value="demo">DEMO</option></select></div>
        <div><Label htmlFor="re">{th ? "สภาพแวดล้อม" : "Environment"}</Label><select id="re" className={sel} value={f.environment} onChange={(e) => setF({ ...f, environment: e.target.value })}><option value="demo">DEMO</option><option value="sandbox">SANDBOX</option><option value="live">LIVE</option></select></div>
        <div><Label htmlFor="rd">{th ? "วันที่ (เวลาไทย)" : "Date (ICT)"}</Label><Input id="rd" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
        <div><Label htmlFor="rt">{th ? "ยอดรวมตาม report" : "Statement total"}</Label><Input id="rt" type="number" step="0.01" min="0" value={f.total} onChange={(e) => setF({ ...f, total: e.target.value })} /></div>
        <div><Label htmlFor="rc">{th ? "จำนวนรายการ" : "Count"}</Label><Input id="rc" type="number" min="0" value={f.count} onChange={(e) => setF({ ...f, count: e.target.value })} /></div>
        <div><Label htmlFor="rf">{th ? "ค่าธรรมเนียม" : "Fees"}</Label><Input id="rf" type="number" step="0.01" min="0" value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} /></div>
        <div className="sm:col-span-2"><Label htmlFor="rn">{th ? "หมายเหตุ" : "Note"}</Label><Input id="rn" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
        <Button type="submit" disabled={run.isPending} className="sm:col-span-4">{th ? "กระทบยอด" : "Reconcile"}</Button>
      </form>
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={friendlyError(q.error, locale)} /> : (
        <>
          <section>
            <h3 className="mb-2 font-semibold">{th ? "ผลกระทบยอด" : "Reconciliation runs"}</h3>
            {q.data!.runs.length === 0 ? <EmptyState message={th ? "ยังไม่มีการกระทบยอด" : "No runs yet"} /> : (
              <ul className="space-y-1 text-sm">{q.data!.runs.map((r) => (
                <li key={r.id} className="flex flex-wrap justify-between gap-2 rounded border bg-card p-2">
                  <span>{r.settle_date} · {r.gateway}/{r.environment}</span>
                  <span>{th ? "report" : "stmt"} {fmtTHB(r.statement_total, locale)} ({r.statement_count}) · {th ? "ระบบ" : "ledger"} {fmtTHB(r.ledger_total, locale)} ({r.ledger_count}) · <Badge variant={r.status === "matched" ? "default" : "destructive"}>{r.status === "matched" ? (th ? "ตรงกัน" : "matched") : `${th ? "ต่าง" : "diff"} ${r.difference}`}</Badge></span>
                </li>
              ))}</ul>
            )}
          </section>
          <section>
            <h3 className="mb-2 font-semibold">{th ? "สมุดบัญชี (Ledger) ล่าสุด — แก้ไข/ลบไม่ได้" : "Latest ledger entries — append-only"}</h3>
            {q.data!.ledger.length === 0 ? <EmptyState message={th ? "ยังไม่มีรายการบัญชี" : "No entries"} /> : (
              <div className="overflow-x-auto"><table className="w-full text-xs">
                <thead><tr className="text-left text-muted-foreground"><th>#</th><th>{th ? "เวลา" : "Time"}</th><th>{th ? "ประเภท" : "Type"}</th><th>{th ? "บัญชี" : "Account"}</th><th className="text-right">Dr</th><th className="text-right">Cr</th><th /></tr></thead>
                <tbody>{q.data!.ledger.map((l) => (
                  <tr key={l.id} className="border-t"><td>{l.id}</td><td>{fmtBangkok(l.occurred_at, locale)}</td><td>{l.entry_type}</td><td>{l.account}</td>
                    <td className="text-right">{Number(l.debit) ? fmtTHB(l.debit, locale) : ""}</td><td className="text-right">{Number(l.credit) ? fmtTHB(l.credit, locale) : ""}</td><td>{l.is_demo && <DemoBadge />}</td></tr>
                ))}</tbody>
              </table></div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

// ---------- financial settings (admin) ----------
const SETTING_KEYS = ["seller_info", "tax_settings", "payment_fees", "refund_policy"] as const;
export function FinanceSettingsPanel() {
  const { locale, th } = useT();
  const qc = useQueryClient();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const q = useQuery({
    queryKey: ["fin-settings"],
    queryFn: async () => { const { data, error } = await supabase.from("app_settings").select("key, value").in("key", [...SETTING_KEYS]); if (error) throw error; return data; },
  });
  const save = useMutation({
    mutationFn: async (key: string) => {
      let value: unknown;
      try { value = JSON.parse(drafts[key] ?? ""); } catch { throw new Error(th ? "รูปแบบ JSON ไม่ถูกต้อง" : "Invalid JSON"); }
      if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(th ? "ต้องเป็น object" : "Must be an object");
      const { error } = await supabase.from("app_settings").update({ value: value as never }).eq("key", key);
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "บันทึกแล้ว" : "Saved"); qc.invalidateQueries({ queryKey: ["fin-settings"] }); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const labels: Record<string, string> = th
    ? { seller_info: "ข้อมูลผู้ขายบนใบกำกับภาษี (ต้องใส่เลขผู้เสียภาษีจริง)", tax_settings: "ภาษีมูลค่าเพิ่ม (vat_rate, ราคารวม VAT หรือไม่)", payment_fees: "ค่าธรรมเนียม Gateway ต่อช่องทาง (ประมาณการจนกว่าจะมีสัญญา)", refund_policy: "นโยบายคืนเงิน (วันก่อนเริ่มเรียน)" }
    : { seller_info: "Seller details on tax invoices (real tax ID required)", tax_settings: "VAT settings", payment_fees: "Gateway fee per channel (estimate until contract)", refund_policy: "Refund policy (days before start)" };
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} />;
  return (
    <div className="space-y-4">{SETTING_KEYS.map((k) => {
      const cur = q.data!.find((x) => x.key === k)?.value;
      const text = drafts[k] ?? JSON.stringify(cur ?? {}, null, 2);
      return (
        <div key={k} className="space-y-2 rounded-lg border bg-card p-4">
          <Label htmlFor={`s-${k}`} className="font-semibold">{labels[k]}</Label>
          <Textarea id={`s-${k}`} className="font-mono text-xs" rows={6} value={text} onChange={(e) => setDrafts({ ...drafts, [k]: e.target.value })} />
          <Button size="sm" disabled={drafts[k] === undefined || save.isPending} onClick={() => save.mutate(k)}>{th ? "บันทึก" : "Save"}</Button>
        </div>
      );
    })}</div>
  );
}

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";
import { LETTER_SCALE, SU_SCALE } from "@/lib/grade-rules";
import { selectCls } from "./gb-shared";
import type { GbCtx, Preview } from "./types";

export function OfficialPanel({ ctx }: { ctx: GbCtx }) {
  const { th, locale, runId, status, isStaff, isCertifier, gb, uid } = ctx;
  const q = useQuery({
    queryKey: ["gbx", runId, "official"],
    enabled: status === "published",
    queryFn: async () => {
      const [o, c, p, ap] = await Promise.all([
        supabase.from("official_grades").select("*").eq("run_id", runId).order("version"),
        supabase.from("grade_change_requests").select("*").eq("run_id", runId).order("created_at", { ascending: false }),
        supabase.rpc("gb_preview", { _run: runId }),
        supabase.from("grade_appeals").select("id, user_id, status").eq("run_id", runId).eq("status", "upheld"),
      ]);
      if (o.error) throw o.error;
      if (c.error) throw c.error;
      const who = Object.fromEntries(((p.data as unknown as Preview)?.rows ?? []).map((r) => [r.user_id, r.name ?? r.email ?? r.user_id]));
      return { official: o.data, changes: c.data, who, upheld: ap.data ?? [] };
    },
  });
  const [f, setF] = useState({ user: "", total: "", letter: "", reason: "", appeal: "" });
  const [notes, setNotes] = useState<Record<string, string>>({});
  const req = useMutation({
    mutationFn: async () => {
      const t = Number(f.total);
      if (!f.user || !f.letter || !(t >= 0 && t <= 100)) throw new Error(th ? "กรอกผู้เรียน คะแนนรวม 0–100 และเกรด" : "Learner, total 0–100 and grade required");
      if (f.reason.trim().length < 5) throw new Error("reason_required");
      const { error } = await supabase.rpc("gb_request_change", { _run: runId, _user: f.user, _total: t, _letter: f.letter, _reason: f.reason, _appeal: (f.appeal || null) as string });
      if (error) throw error;
    },
    onSuccess: () => { setF({ user: "", total: "", letter: "", reason: "", appeal: "" }); toast.success(th ? "ส่งคำขอแก้ไขแล้ว รอผู้อนุมัติ" : "Change requested"); q.refetch(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const decide = useMutation({
    mutationFn: async ({ id, approve }: { id: string; approve: boolean }) => {
      const { error } = await supabase.rpc("gb_decide_change", { _id: id, _approve: approve, _note: notes[id] ?? "" });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "บันทึกผลพิจารณาแล้ว" : "Decision saved"); q.refetch(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });

  if (status !== "published") return <EmptyState message={th ? "ยังไม่ประกาศผล ผลทางการจะมีหลังประกาศเท่านั้น" : "Official grades exist only after publication"} />;
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const { official, changes, who, upheld } = q.data!;
  const current = official.filter((o) => o.is_current);
  const scale = gb?.scale_type === "su" ? SU_SCALE : LETTER_SCALE;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-2 text-lg font-semibold">{th ? "ผลการเรียนอย่างเป็นทางการ" : "Official grades"}</h2>
        <p className="mb-2 text-xs text-muted-foreground">{th ? "ประกาศเมื่อ" : "Published"} {gb?.published_at ? fmtBangkok(gb.published_at, locale) : "—"}</p>
        <ul className="divide-y text-sm">
          {current.map((o) => {
            const hist = official.filter((h) => h.user_id === o.user_id);
            return (
              <li key={o.id} className="py-2">
                <div className="flex items-center gap-2"><span className="flex-1">{who[o.user_id] ?? o.user_id.slice(0, 8)}</span><span>{Number(o.total).toFixed(2)}</span><Badge>{o.letter}</Badge><span className="text-xs text-muted-foreground">v{o.version}</span></div>
                {hist.length > 1 && (
                  <ol className="ml-3 mt-1 border-l pl-3 text-xs text-muted-foreground">
                    {hist.map((h) => <li key={h.id}>v{h.version}: {h.letter} ({Number(h.total).toFixed(2)}) · {fmtBangkok(h.created_at, locale)} · {h.reason}{h.approved_by ? ` · ${th ? "ผู้อนุมัติ" : "approver"} ${who[h.approved_by] ?? h.approved_by.slice(0, 8)}` : ""}</li>)}
                  </ol>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      <section className="space-y-4">
        {isStaff && (
          <form className="space-y-3 rounded-xl border bg-card p-4" onSubmit={(e) => { e.preventDefault(); req.mutate(); }}>
            <h2 className="text-lg font-semibold">{th ? "ขอแก้ไขผลหลังประกาศ" : "Request post-publication change"}</h2>
            <div><Label>{th ? "ผู้เรียน" : "Learner"}</Label>
              <select className={selectCls + " w-full"} value={f.user} onChange={(e) => setF({ ...f, user: e.target.value, appeal: "" })}>
                <option value="">—</option>{current.map((o) => <option key={o.user_id} value={o.user_id}>{who[o.user_id] ?? o.user_id} ({o.letter})</option>)}
              </select></div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>{th ? "คะแนนรวมใหม่" : "New total"}</Label><Input type="number" step="0.01" value={f.total} onChange={(e) => setF({ ...f, total: e.target.value })} /></div>
              <div><Label>{th ? "เกรดใหม่" : "New grade"}</Label>
                <select className={selectCls + " w-full"} value={f.letter} onChange={(e) => setF({ ...f, letter: e.target.value })}><option value="">—</option>{scale.map((l) => <option key={l}>{l}</option>)}</select></div>
            </div>
            {upheld.some((a) => a.user_id === f.user) && (
              <div><Label>{th ? "อ้างอิงคำอุทธรณ์ที่รับแล้ว" : "Upheld appeal"}</Label>
                <select className={selectCls + " w-full"} value={f.appeal} onChange={(e) => setF({ ...f, appeal: e.target.value })}><option value="">—</option>{upheld.filter((a) => a.user_id === f.user).map((a) => <option key={a.id} value={a.id}>{a.id.slice(0, 8)}</option>)}</select></div>
            )}
            <div><Label>{th ? "เหตุผล (จำเป็น)" : "Reason (required)"}</Label><Textarea value={f.reason} maxLength={2000} onChange={(e) => setF({ ...f, reason: e.target.value })} /></div>
            <Button type="submit" disabled={req.isPending}>{th ? "ส่งคำขอ" : "Submit request"}</Button>
            <p className="text-xs text-muted-foreground">{th ? "ต้องได้รับอนุมัติจากผู้ดูแลคณะที่ไม่ใช่ผู้ขอ จึงจะสร้างเวอร์ชันใหม่" : "A faculty admin other than the requester must approve"}</p>
          </form>
        )}
        <div className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 text-lg font-semibold">{th ? "คำขอแก้ไข" : "Change requests"}</h2>
          {!changes.length ? <EmptyState message={th ? "ยังไม่มีคำขอ" : "No requests"} /> : (
            <ul className="divide-y text-sm">
              {changes.map((c) => (
                <li key={c.id} className="space-y-1 py-2">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{who[c.user_id] ?? c.user_id.slice(0, 8)}</span><span>→ {c.new_letter} ({Number(c.new_total).toFixed(2)})</span>
                    <Badge variant={c.status === "approved" ? "default" : c.status === "rejected" ? "destructive" : "outline"}>{c.status}</Badge>
                    <span className="text-xs text-muted-foreground">{fmtBangkok(c.created_at, locale)}</span></div>
                  <p className="text-muted-foreground">{c.reason} · {th ? "ผู้ขอ" : "by"} {who[c.requested_by] ?? c.requested_by.slice(0, 8)}{c.appeal_id ? ` · ${th ? "จากอุทธรณ์" : "from appeal"}` : ""}</p>
                  {c.decision_note && <p className="text-xs">{th ? "ผลพิจารณา" : "Decision"}: {c.decision_note}</p>}
                  {c.status === "pending" && isCertifier && c.requested_by !== uid && (
                    <div className="flex flex-wrap gap-2">
                      <Input className="h-8 flex-1" placeholder={th ? "หมายเหตุ (จำเป็นเมื่อไม่อนุมัติ)" : "Note (required to reject)"} value={notes[c.id] ?? ""} onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })} />
                      <Button size="sm" onClick={() => decide.mutate({ id: c.id, approve: true })}>{th ? "อนุมัติ" : "Approve"}</Button>
                      <Button size="sm" variant="outline" onClick={() => decide.mutate({ id: c.id, approve: false })}>{th ? "ไม่อนุมัติ" : "Reject"}</Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

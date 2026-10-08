import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/i18n";
import { LETTER_SCALE, SU_SCALE } from "@/lib/grade-rules";
import type { GbCtx, Preview } from "./types";

const ERR: Record<string, { th: string; en: string }> = {
  weights_not_100: { th: "น้ำหนักรวมไม่เท่ากับ 100%", en: "Weights do not total 100%" },
  no_components: { th: "ยังไม่มีองค์ประกอบคะแนน", en: "No components" },
  missing_scores: { th: "มีผู้เรียนคะแนนไม่ครบ", en: "Some scores missing" },
  no_enrollments: { th: "ไม่มีผู้ลงทะเบียนที่ต้องมีผลเรียน", en: "No graded enrollments" },
  curve_insufficient: { th: "ข้อมูลไม่พอสำหรับ Curve (จำนวนผู้เรียนน้อยกว่าขั้นต่ำหรือ SD = 0)", en: "Insufficient data for curve" },
};

function Confirm({ label, title, desc, onOk, disabled, variant }: { label: string; title: string; desc: string; onOk: () => void; disabled?: boolean; variant?: "default" | "outline" }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild><Button disabled={disabled} variant={variant}>{label}</Button></AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{desc}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={onOk}>{label}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function PreviewPanel({ ctx }: { ctx: GbCtx }) {
  const { th, locale, runId, status, isStaff, isCertifier, gb, uid } = ctx;
  const q = useQuery({
    queryKey: ["gbx", runId, "preview"],
    queryFn: async () => { const { data, error } = await supabase.rpc("gb_preview", { _run: runId }); if (error) throw error; return data as unknown as Preview; },
  });
  const [reason, setReason] = useState("");
  const act = useMutation({
    mutationFn: async (action: string) => {
      const { data, error } = await supabase.rpc("gb_transition", { _run: runId, _action: action, _reason: reason });
      if (error) throw error;
      return data as string;
    },
    onSuccess: () => { setReason(""); toast.success(th ? "ดำเนินการแล้ว" : "Done"); ctx.refresh(); q.refetch(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const p = q.data!;
  const scale = p.scale_type === "su" ? SU_SCALE : LETTER_SCALE;
  const frozen = status !== "draft" && status !== "returned";
  const selfSubmitted = gb?.submitted_by === uid;

  return (
    <div className="space-y-4">
      <section className="rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Badge variant="outline">{p.scale_type === "su" ? "S/U" : p.mode === "curve" ? "Curve" : "Absolute"}</Badge>
          <span>n = {p.stats.n}</span>
          <span>{th ? "ค่าเฉลี่ย" : "mean"} = {p.stats.mean ?? "—"}</span>
          <span>SD = {p.stats.sd ?? "—"}</span>
          <span>{th ? "น้ำหนักรวม" : "weights"} = {p.weight_total}%</span>
          {frozen && <span className="text-muted-foreground">{th ? "(ผลที่ส่งรับรองถูกบันทึกไว้แล้ว ด้านล่างคำนวณจากคะแนนปัจจุบัน)" : "(submitted results are frozen; below is live)"}</span>}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {scale.map((l) => <div key={l} className="min-w-14 rounded-md border px-2 py-1 text-center text-sm"><div className="font-bold">{l}</div><div className="text-muted-foreground">{p.distribution[l] ?? 0}</div></div>)}
        </div>
        {p.errors.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm text-destructive">{p.errors.map((e) => <li key={e}>• {ERR[e]?.[locale] ?? e}</li>)}</ul>
        )}
      </section>

      <section className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4">
        {isStaff && (status === "draft" || status === "returned") && (
          <Confirm label={th ? "ส่งรับรองผล" : "Submit for certification"} disabled={p.errors.length > 0 || act.isPending}
            title={th ? "ยืนยันส่งผลการเรียนเพื่อรับรอง?" : "Submit grades for certification?"}
            desc={th ? `จะบันทึกผล ${p.rows.length} คนตาม Preview นี้ และล็อกการแก้คะแนนจนกว่าจะถูกส่งกลับ` : `Freezes ${p.rows.length} results and locks editing until returned`}
            onOk={() => act.mutate("submit")} />
        )}
        {isCertifier && status === "submitted" && (
          <>
            <div className="min-w-64 flex-1"><Textarea placeholder={th ? "เหตุผลการส่งกลับ (อย่างน้อย 5 ตัวอักษร)" : "Return reason (min 5 chars)"} value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} /></div>
            <Button variant="outline" disabled={act.isPending || selfSubmitted} onClick={() => act.mutate("return")}>{th ? "ส่งกลับแก้ไข" : "Return"}</Button>
            <Confirm label={th ? "รับรองผล" : "Certify"} disabled={act.isPending || selfSubmitted} title={th ? "ยืนยันรับรองผลการเรียน?" : "Certify grades?"}
              desc={th ? "ระบบตรวจซ้ำว่าผู้ลงทะเบียนที่ต้องมีผลเรียนมีผลครบทุกคน" : "Completeness is re-verified"} onOk={() => act.mutate("certify")} />
            {selfSubmitted && <p className="w-full text-xs text-muted-foreground">{th ? "คุณเป็นผู้ส่งผลนี้ จึงรับรองหรือส่งกลับเองไม่ได้" : "You submitted these grades and cannot certify them"}</p>}
          </>
        )}
        {isCertifier && status === "certified" && (
          <Confirm label={th ? "ประกาศผลอย่างเป็นทางการ" : "Publish official grades"} disabled={act.isPending} title={th ? "ยืนยันประกาศผล?" : "Publish?"}
            desc={th ? "ผู้เรียนจะเห็นผลทันที การแก้ไขหลังจากนี้ต้องมีเหตุผลและผู้อนุมัติ" : "Learners see results now; later changes need reason and approver"} onOk={() => act.mutate("publish")} />
        )}
        {status === "submitted" && !isCertifier && <p className="text-sm text-muted-foreground">{th ? "รอผู้ดูแลคณะรับรอง" : "Awaiting faculty certification"}</p>}
        {status === "published" && <p className="text-sm text-muted-foreground">{th ? "ประกาศผลแล้ว — แก้ไขผ่านแท็บผลทางการ" : "Published — amend via Official tab"}</p>}
      </section>

      {!p.rows.length ? <EmptyState message={th ? "ยังไม่มีผู้ลงทะเบียนที่ต้องมีผลเรียน" : "No graded enrollments"} /> : (
        <div className="overflow-x-auto rounded-xl border">
           <table className="w-full min-w-[420px] text-sm">
            <thead className="bg-muted/50"><tr>
              <th className="p-2 text-left">{th ? "ผู้เรียน" : "Learner"}</th><th className="p-2 text-right">{th ? "รวม" : "Total"}</th>
              {p.mode === "curve" && <th className="p-2 text-right">z</th>}<th className="p-2">{th ? "เกรด" : "Grade"}</th><th className="p-2 text-left">{th ? "ขาด" : "Missing"}</th>
            </tr></thead>
            <tbody>{p.rows.map((r) => (
              <tr key={r.user_id} className="border-t">
                <td className="p-2">{r.name ?? "—"}<div className="text-xs text-muted-foreground">{r.email}</div></td>
                 <td className="whitespace-nowrap p-2 text-right">{Number(r.total).toFixed(2)}</td>
                {p.mode === "curve" && <td className="p-2 text-right">{r.z ?? "—"}</td>}
                <td className="p-2 text-center font-bold">{r.letter ?? "—"}</td>
                <td className="p-2 text-destructive">{r.missing.join(", ")}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

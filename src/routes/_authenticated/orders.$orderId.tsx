import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { DemoBadge, ErrorState, IntegrationBadge, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";
import { CHANNEL_LABEL, effectiveOrderStatus, fmtTHB, ORDER_STATUS_LABEL, REFUND_STATUS_LABEL } from "@/lib/commerce-rules";
import { simulateDemoPayment } from "@/lib/commerce.functions";

export const Route = createFileRoute("/_authenticated/orders/$orderId")({
  head: () => ({
    meta: [
      { title: "รายละเอียดคำสั่งซื้อ — RUS-EdX" },
      { name: "description", content: "สถานะการชำระเงิน ใบเสร็จ และคำขอคืนเงินของคำสั่งซื้อ" },
      { property: "og:title", content: "รายละเอียดคำสั่งซื้อ — RUS-EdX" },
      { property: "og:description", content: "ติดตามการชำระเงินที่ยืนยันจาก Payment Gateway" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OrderPage,
});

type Quote = { amount: number; pct: number; reason: string | null; days_before_start: number };

function OrderPage() {
  const { orderId } = Route.useParams();
  const { locale } = useI18n();
  const th = locale === "th";
  const qc = useQueryClient();
  const { data: account } = useAccount();
  const simulate = useServerFn(simulateDemoPayment);
  const [refundFor, setRefundFor] = useState<{ id: string; quote: Quote } | null>(null);
  const [reason, setReason] = useState("");

  const q = useQuery({
    queryKey: ["order", orderId],
    queryFn: async () => {
      const [o, items, rec, rr] = await Promise.all([
        supabase.from("orders").select("*").eq("id", orderId).single(),
        supabase.from("order_items").select("*, courses(code, title_th, title_en), course_runs(term, starts_on)").eq("order_id", orderId),
        supabase.from("receipts").select("id, receipt_no").eq("order_id", orderId).maybeSingle(),
        supabase.from("refund_requests").select("id, order_item_id, amount, status, review_note, created_at").eq("order_id", orderId).order("created_at"),
      ]);
      if (o.error) throw o.error;
      if (items.error) throw items.error;
      return { order: o.data, items: items.data, receipt: rec.data, refunds: rr.data ?? [] };
    },
    refetchInterval: (query) => (query.state.data?.order.status === "pending_payment" ? 5000 : false),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["order", orderId] });
  const cancel = useMutation({
    mutationFn: async () => { const { error } = await supabase.rpc("cancel_order", { _order: orderId }); if (error) throw error; },
    onSuccess: () => { toast.success(th ? "ยกเลิกคำสั่งซื้อแล้ว" : "Order cancelled"); refresh(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const sim = useMutation({
    mutationFn: () => simulate({ data: { orderId } }),
    onSuccess: (r) => { toast.success(`DEMO: ${r.outcome}`); refresh(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const quote = useMutation({
    mutationFn: async (itemId: string) => {
      const { data, error } = await supabase.rpc("refund_quote", { _item: itemId });
      if (error) throw error;
      return { id: itemId, quote: data as unknown as Quote };
    },
    onSuccess: (r) => { setRefundFor(r); setReason(""); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  const requestRefund = useMutation({
    mutationFn: async () => {
      if (reason.trim().length < 5) throw new Error("reason_required");
      const { error } = await supabase.rpc("request_refund", { _item: refundFor!.id, _reason: reason.trim() });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(th ? "ส่งคำขอคืนเงินแล้ว" : "Refund requested"); setRefundFor(null); refresh(); },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });

  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  const { order: o, items, receipt, refunds } = q.data!;
  const st = effectiveOrderStatus(o);
  const isOwner = account?.user.id === o.user_id;
  const paid = st === "paid" || st === "partially_refunded";

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-2xl font-bold text-brand-ink">{th ? "คำสั่งซื้อ" : "Order"} {o.order_no} {o.is_demo && <DemoBadge />}</h1>
        <Badge variant={paid ? "default" : "secondary"}>{ORDER_STATUS_LABEL[st][locale]}</Badge>
      </div>

      <section className="rounded-lg border bg-card p-4">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-muted-foreground"><th className="py-1">{th ? "รายวิชา" : "Course"}</th><th className="text-right">{th ? "ราคา" : "Price"}</th><th className="text-right">{th ? "ส่วนลด" : "Discount"}</th><th className="text-right">{th ? "สุทธิ" : "Net"}</th><th /></tr></thead>
          <tbody>
            {items.map((it) => {
              const c = it.courses as unknown as { code: string; title_th: string; title_en: string };
              const r = it.course_runs as unknown as { term: string; starts_on: string };
              const rq = refunds.filter((x) => x.order_item_id === it.id).at(-1);
              return (
                <tr key={it.id} className="border-t align-top">
                  <td className="py-2"><div className="font-medium">{c.code} · {r.term}</div><div className="text-xs text-muted-foreground">{th ? c.title_th : c.title_en}</div>
                    {rq && <div className="mt-1 text-xs">{th ? "คืนเงิน" : "Refund"} {fmtTHB(rq.amount, locale)}: {REFUND_STATUS_LABEL[rq.status]?.[locale] ?? rq.status}{rq.review_note ? ` — ${rq.review_note}` : ""}</div>}
                    {it.outcome === "late_refund" && <div className="mt-1 text-xs text-destructive">{th ? "ชำระหลังหมดเวลากันที่นั่ง — ระบบสร้างรายการคืนเงินอัตโนมัติ" : "Paid after the seat hold expired — automatic refund created"}</div>}
                  </td>
                  <td className="text-right">{fmtTHB(it.unit_price, locale)}</td>
                  <td className="text-right">{fmtTHB(Number(it.bundle_discount) + Number(it.coupon_discount), locale)}</td>
                  <td className="text-right">{fmtTHB(it.net_amount, locale)}</td>
                  <td className="pl-2 text-right">{isOwner && paid && Number(it.refunded_amount) === 0 && !rq?.status?.match(/requested|approved|processing|succeeded/) && it.outcome !== "late_refund" && (
                    <Button size="sm" variant="ghost" disabled={quote.isPending} onClick={() => quote.mutate(it.id)}>{th ? "ขอคืนเงิน" : "Refund"}</Button>)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="mt-3 space-y-1 border-t pt-3 text-sm">
          <div className="flex justify-between"><span>{th ? "รวม" : "Subtotal"}</span><span>{fmtTHB(o.subtotal, locale)}</span></div>
          {Number(o.bundle_discount) > 0 && <div className="flex justify-between"><span>Bundle</span><span>−{fmtTHB(o.bundle_discount, locale)}</span></div>}
          {Number(o.coupon_discount) > 0 && <div className="flex justify-between"><span>{th ? "คูปอง" : "Coupon"}</span><span>−{fmtTHB(o.coupon_discount, locale)}</span></div>}
          <div className="flex justify-between font-bold"><span>{th ? "ยอดชำระ" : "Total"}</span><span>{fmtTHB(o.total, locale)}</span></div>
          <div className="flex justify-between text-xs text-muted-foreground"><span>VAT</span><span>{fmtTHB(o.vat_amount, locale)}</span></div>
          {Number(o.refunded_amount) > 0 && <div className="flex justify-between text-destructive"><span>{th ? "คืนเงินแล้ว" : "Refunded"}</span><span>{fmtTHB(o.refunded_amount, locale)}</span></div>}
        </div>
      </section>

      {refundFor && (
        <section className="space-y-2 rounded-lg border bg-card p-4">
          <h2 className="font-semibold">{th ? "คำขอคืนเงินตามนโยบาย" : "Refund per policy"}</h2>
          {refundFor.quote.amount > 0 ? (
            <>
              <p className="text-sm">{th ? `ก่อนเริ่มเรียน ${refundFor.quote.days_before_start} วัน · คืนได้ ${refundFor.quote.pct}% = ${fmtTHB(refundFor.quote.amount, locale)}` : `${refundFor.quote.days_before_start} days before start · ${refundFor.quote.pct}% = ${fmtTHB(refundFor.quote.amount, locale)}`}</p>
              <p className="text-xs text-muted-foreground">{th ? "เมื่ออนุมัติ การลงทะเบียนวิชานี้จะถูกถอน และเงินจะคืนเมื่อ Payment Gateway ยืนยันเท่านั้น" : "On approval the enrollment is withdrawn; money is returned only when the gateway confirms."}</p>
              <Textarea placeholder={th ? "เหตุผล (อย่างน้อย 5 ตัวอักษร)" : "Reason (min 5 chars)"} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
              <div className="flex gap-2"><Button disabled={requestRefund.isPending} onClick={() => requestRefund.mutate()}>{th ? "ส่งคำขอ" : "Submit"}</Button><Button variant="ghost" onClick={() => setRefundFor(null)}>{th ? "ยกเลิก" : "Cancel"}</Button></div>
            </>
          ) : <p className="text-sm text-destructive">{friendlyError("refund_not_eligible", locale)} ({refundFor.quote.reason})</p>}
        </section>
      )}

      <section className="space-y-3 rounded-lg border bg-card p-4">
        <div className="flex items-center justify-between"><h2 className="font-semibold">{th ? "การชำระเงิน" : "Payment"}</h2><IntegrationBadge status="demo" /></div>
        <p className="text-sm">{th ? "ช่องทาง" : "Channel"}: {CHANNEL_LABEL[o.channel]?.[locale] ?? o.channel}</p>
        {st === "pending_payment" && (
          <>
            <p className="text-sm">{th ? `ชำระภายใน ${fmtBangkok(o.expires_at, locale)} น.` : `Pay before ${fmtBangkok(o.expires_at, locale)} ICT`}</p>
            <div className="rounded-md bg-muted p-3 text-sm">{th
              ? "ยังไม่ได้เชื่อมต่อ Payment Gateway จริง จึงยังไม่สามารถแสดง QR พร้อมเพย์หรือรับชำระบัตรได้ สถานะจะเปลี่ยนเป็น “ชำระแล้ว” ก็ต่อเมื่อได้รับแจ้งจาก Gateway ที่ตรวจลายเซ็นและยอดเงินถูกต้องเท่านั้น"
              : "No real payment gateway is connected, so no PromptPay QR or card form can be shown. The order becomes “Paid” only when a signature- and amount-verified gateway notification arrives."}</div>
            <div className="flex flex-wrap gap-2">
              {account?.isAdmin && <Button variant="outline" disabled={sim.isPending} onClick={() => sim.mutate()}>{th ? "จำลองการชำระ (DEMO · ผู้ดูแลระบบ)" : "Simulate payment (DEMO · admin)"}</Button>}
              {isOwner && <Button variant="ghost" className="text-destructive" disabled={cancel.isPending} onClick={() => cancel.mutate()}>{th ? "ยกเลิกคำสั่งซื้อ" : "Cancel order"}</Button>}
            </div>
          </>
        )}
        {o.paid_at && <p className="text-sm">{th ? "ยืนยันรับเงินเมื่อ" : "Payment confirmed"}: {fmtBangkok(o.paid_at, locale)}</p>}
        {receipt && <Button asChild variant="outline"><Link to="/receipts/$receiptId" params={{ receiptId: receipt.id }}>{th ? `ใบกำกับภาษี/ใบเสร็จ ${receipt.receipt_no}` : `Tax invoice/receipt ${receipt.receipt_no}`}</Link></Button>}
        {receipt && <p className="text-xs text-muted-foreground">{th ? "อีเมลใบเสร็จ: ยังไม่ได้เชื่อมระบบอีเมล (DEMO) — แจ้งเตือนในระบบแล้ว" : "Receipt email: email not connected (DEMO) — in-app notification sent"}</p>}
      </section>
    </div>
  );
}

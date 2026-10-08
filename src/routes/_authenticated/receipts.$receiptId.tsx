import { BRAND } from "@/lib/brand";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoBadge, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";
import { CHANNEL_LABEL, fmtTHB } from "@/lib/commerce-rules";

export const Route = createFileRoute("/_authenticated/receipts/$receiptId")({
  head: () => ({
    meta: [
      { title: "ใบกำกับภาษี/ใบเสร็จรับเงิน — RUS-EdX" },
      { name: "description", content: "ใบกำกับภาษี/ใบเสร็จรับเงินที่ออกหลังยืนยันการรับเงินจาก Payment Gateway" },
      { property: "og:title", content: "ใบกำกับภาษี/ใบเสร็จรับเงิน — RUS-EdX" },
      { property: "og:description", content: "เอกสารรับเงิน RUS-EdX" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReceiptPage,
});

type Line = { code: string; title_th: string; title_en: string; term: string; unit_price: number; discount: number; net: number; vat: number };
type Party = { name?: string; name_th?: string; tax_id?: string | null; address?: string | null; branch?: string; email?: string };

function ReceiptPage() {
  const { receiptId } = Route.useParams();
  const { locale } = useI18n();
  const th = locale === "th";
  const q = useQuery({
    queryKey: ["receipt", receiptId],
    queryFn: async () => {
      const { data, error } = await supabase.from("receipts").select("*").eq("id", receiptId).single();
      if (error) throw error;
      return data;
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} />;
  const r = q.data!;
  const seller = r.seller as Party;
  const buyer = r.buyer as Party;
  const lines = r.lines as unknown as Line[];
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-4 flex justify-end print:hidden"><Button variant="outline" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />{th ? "พิมพ์ / บันทึก PDF" : "Print / save PDF"}</Button></div>
      <article className="space-y-4 rounded-lg border bg-card p-6 text-sm">
        <header className="flex flex-wrap justify-between gap-4">
          <div className="flex gap-3">
            <img src={BRAND.emblemUrl} alt={BRAND.emblemAlt} width={34} height={60} className="h-16 w-auto shrink-0 object-contain" />
            <div>
            <div className="font-display text-lg font-bold">{seller.name_th}</div>
            <div>{seller.address || <span className="text-destructive">{th ? "(ยังไม่ได้ตั้งค่าที่อยู่ผู้ขาย)" : "(seller address not set)"}</span>}</div>
            <div>{th ? "เลขประจำตัวผู้เสียภาษี" : "Tax ID"}: {seller.tax_id || <span className="text-destructive">{th ? "ยังไม่ได้ตั้งค่า" : "not set"}</span>} · {seller.branch}</div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-lg font-bold">{th ? "ใบกำกับภาษี/ใบเสร็จรับเงิน" : "Tax invoice / Receipt"} {r.is_demo && <DemoBadge />}</div>
            <div>{th ? "เลขที่" : "No."} {r.receipt_no}</div>
            <div>{th ? "วันที่" : "Date"} {fmtBangkok(r.issued_at, locale)}</div>
          </div>
        </header>
        <div className="rounded-md bg-muted p-3">
          <div className="font-semibold">{th ? "ผู้ซื้อ" : "Buyer"}: {buyer.name}</div>
          {buyer.tax_id && <div>{th ? "เลขประจำตัวผู้เสียภาษี" : "Tax ID"}: {buyer.tax_id}</div>}
          {buyer.address && <div>{buyer.address}</div>}
          {buyer.email && <div>{buyer.email}</div>}
        </div>
        <table className="w-full">
          <thead><tr className="border-b text-left"><th className="py-1">{th ? "รายการ" : "Item"}</th><th className="text-right">{th ? "ราคา" : "Price"}</th><th className="text-right">{th ? "ส่วนลด" : "Discount"}</th><th className="text-right">{th ? "จำนวนเงิน" : "Amount"}</th></tr></thead>
          <tbody>{lines.map((l, i) => (
            <tr key={i} className="border-b"><td className="py-1">{l.code} {th ? l.title_th : l.title_en} ({l.term})</td><td className="text-right">{fmtTHB(l.unit_price, locale)}</td><td className="text-right">{fmtTHB(l.discount, locale)}</td><td className="text-right">{fmtTHB(l.net, locale)}</td></tr>
          ))}</tbody>
        </table>
        <div className="ml-auto w-64 space-y-1">
          <div className="flex justify-between"><span>{th ? "มูลค่าก่อนภาษี" : "Before VAT"}</span><span>{fmtTHB(r.amount_before_vat, locale)}</span></div>
          <div className="flex justify-between"><span>VAT {(Number(r.vat_rate) * 100).toFixed(0)}%</span><span>{fmtTHB(r.vat_amount, locale)}</span></div>
          <div className="flex justify-between border-t pt-1 font-bold"><span>{th ? "รวมทั้งสิ้น" : "Total"}</span><span>{fmtTHB(r.total, locale)}</span></div>
        </div>
        <p className="text-xs text-muted-foreground">{th ? "ชำระผ่าน" : "Paid via"} {CHANNEL_LABEL[r.channel ?? "unknown"]?.[locale]} · {th ? "ออกหลังได้รับการยืนยันจาก Payment Gateway" : "Issued after payment-gateway confirmation"}</p>
      </article>
    </div>
  );
}

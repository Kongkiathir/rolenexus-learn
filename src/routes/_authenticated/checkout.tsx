import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { friendlyError, useI18n } from "@/lib/i18n";
import { CHANNEL_LABEL, fmtTHB, isValidTaxId, type Channel } from "@/lib/commerce-rules";

export const Route = createFileRoute("/_authenticated/checkout")({
  validateSearch: (s) => z.object({ runs: z.string().optional() }).parse(s),
  head: () => ({
    meta: [
      { title: "ชำระเงินค่าลงทะเบียน — RUS-EdX" },
      { name: "description", content: "สรุปราคา ส่วนลด Bundle คูปอง และสร้างคำสั่งซื้อรายวิชาแบบเสียค่าใช้จ่าย" },
      { property: "og:title", content: "ชำระเงินค่าลงทะเบียน — RUS-EdX" },
      { property: "og:description", content: "คำนวณราคาและส่วนลดฝั่ง Server ก่อนสร้างคำสั่งซื้อ" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CheckoutPage,
});

type Pricing = {
  items: Array<{ run_id: string; unit_price: number; bundle_discount: number; coupon_discount: number; net_amount: number; vat_amount: number }>;
  subtotal: number; bundle_discount: number; bundle_name: string | null; coupon_discount: number; total: number;
  vat_rate: number; vat_amount: number; fee_estimate: number; coupon_error?: string;
};

function CheckoutPage() {
  const { locale } = useI18n();
  const th = locale === "th";
  const navigate = useNavigate();
  const search = Route.useSearch();
  const { data: account } = useAccount();
  const [selected, setSelected] = useState<string[]>(() => (search.runs ?? "").split(",").filter((x) => /^[0-9a-f-]{36}$/.test(x)));
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState("");
  const [channel, setChannel] = useState<Channel>("promptpay");
  const [buyer, setBuyer] = useState({ name: "", tax_id: "", address: "" });

  useEffect(() => {
    if (account?.profile?.full_name && !buyer.name) setBuyer((b) => ({ ...b, name: account.profile!.full_name }));
  }, [account, buyer.name]);

  const runs = useQuery({
    queryKey: ["checkout-runs"],
    queryFn: async () => {
      const { data, error } = await supabase.from("course_runs")
        .select("id, term, price, early_bird_price, early_bird_until, starts_on, is_demo, courses(code, title_th, title_en)")
        .eq("access", "paid").eq("status", "open").order("starts_on");
      if (error) throw error;
      return data;
    },
  });

  const pricing = useQuery({
    queryKey: ["pricing", selected.slice().sort().join(","), coupon, channel],
    enabled: selected.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("preview_order", { _run_ids: selected, _coupon: coupon, _channel: channel });
      if (error) throw error;
      return data as unknown as Pricing;
    },
  });

  const create = useMutation({
    mutationFn: async () => {
      if (buyer.name.trim().length < 2) throw new Error("buyer_name_required");
      if (!isValidTaxId(buyer.tax_id.trim())) throw new Error("invalid_tax_id");
      const { data, error } = await supabase.rpc("create_order", {
        _run_ids: selected, _coupon: pricing.data?.coupon_error ? "" : coupon, _channel: channel,
        _buyer: { name: buyer.name.trim(), tax_id: buyer.tax_id.trim(), address: buyer.address.trim() },
      });
      if (error) throw error;
      return data as unknown as { order_id: string };
    },
    onSuccess: (d) => navigate({ to: "/orders/$orderId", params: { orderId: d.order_id } }),
    onError: (e) => toast.error(friendlyError(e, locale)),
  });

  if (runs.isLoading) return <LoadingState />;
  if (runs.error) return <ErrorState message={friendlyError(runs.error, locale)} onRetry={() => runs.refetch()} />;
  const list = runs.data ?? [];
  const byId = new Map(list.map((r) => [r.id, r]));
  const p = pricing.data;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <h1 className="font-display text-3xl font-bold text-brand-ink">{th ? "ชำระเงินค่าลงทะเบียน" : "Checkout"}</h1>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <section className="space-y-4">
          <div className="rounded-lg border bg-card p-4">
            <h2 className="mb-2 font-semibold">{th ? "เลือกรายวิชา (เลือกหลายวิชาเพื่อรับส่วนลด Bundle)" : "Choose courses (several for a bundle discount)"}</h2>
            {list.length === 0 ? <EmptyState message={th ? "ยังไม่มีรอบเรียนแบบเสียเงินที่เปิดรับ" : "No open paid runs"} /> : (
              <ul className="divide-y">
                {list.map((r) => {
                  const c = r.courses as unknown as { code: string; title_th: string; title_en: string } | null;
                  const on = selected.includes(r.id);
                  return (
                    <li key={r.id} className="flex items-center gap-3 py-2">
                      <input type="checkbox" id={`r-${r.id}`} checked={on} className="h-4 w-4"
                        onChange={() => setSelected((s) => (on ? s.filter((x) => x !== r.id) : [...s, r.id]))} />
                      <label htmlFor={`r-${r.id}`} className="flex-1 text-sm">
                        <span className="font-medium">{c?.code}</span> {th ? c?.title_th : c?.title_en} · {r.term}
                        {r.is_demo && <DemoBadge className="ml-2" />}
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="rounded-lg border bg-card p-4 space-y-3">
            <h2 className="font-semibold">{th ? "ช่องทางชำระเงิน" : "Payment channel"}</h2>
            <div className="grid gap-2 sm:grid-cols-3">
              {(["promptpay", "card", "mobile_banking"] as Channel[]).map((ch) => (
                <Button key={ch} type="button" variant={channel === ch ? "default" : "outline"} onClick={() => setChannel(ch)}>{CHANNEL_LABEL[ch]?.[locale]}</Button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{th ? "Payment Gateway จริงยังไม่ได้เชื่อมต่อ (DEMO) — คำสั่งซื้อจะถูกสร้างและกันที่นั่งไว้ แต่ยังรับเงินจริงไม่ได้" : "No real payment gateway is connected yet (DEMO) — the order holds your seat but real money cannot be taken."}</p>
          </div>

          <div className="rounded-lg border bg-card p-4 space-y-3">
            <h2 className="font-semibold">{th ? "ข้อมูลสำหรับใบกำกับภาษี/ใบเสร็จ" : "Tax invoice / receipt details"}</h2>
            <div><Label htmlFor="bn">{th ? "ชื่อผู้ซื้อ/หน่วยงาน *" : "Buyer name *"}</Label><Input id="bn" maxLength={200} value={buyer.name} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} /></div>
            <div><Label htmlFor="bt">{th ? "เลขประจำตัวผู้เสียภาษี (13 หลัก ถ้ามี)" : "Tax ID (13 digits, optional)"}</Label><Input id="bt" inputMode="numeric" maxLength={13} value={buyer.tax_id} onChange={(e) => setBuyer({ ...buyer, tax_id: e.target.value.replace(/\D/g, "") })} /></div>
            <div><Label htmlFor="ba">{th ? "ที่อยู่" : "Address"}</Label><Textarea id="ba" maxLength={500} value={buyer.address} onChange={(e) => setBuyer({ ...buyer, address: e.target.value })} /></div>
          </div>
        </section>

        <aside className="h-fit space-y-3 rounded-lg border bg-card p-4">
          <h2 className="font-semibold">{th ? "สรุปราคา (คำนวณโดย Server)" : "Summary (server-calculated)"}</h2>
          <div className="flex gap-2">
            <Input placeholder={th ? "รหัสคูปอง" : "Coupon code"} value={couponInput} maxLength={32} onChange={(e) => setCouponInput(e.target.value.toUpperCase())} />
            <Button variant="outline" onClick={() => setCoupon(couponInput.trim())}>{th ? "ใช้" : "Apply"}</Button>
          </div>
          {selected.length === 0 ? <p className="text-sm text-muted-foreground">{th ? "เลือกรายวิชาก่อน" : "Choose a course"}</p>
            : pricing.isLoading ? <LoadingState />
            : pricing.error ? <p className="text-sm text-destructive">{friendlyError(pricing.error, locale)}</p>
            : p && (
              <div className="space-y-1 text-sm">
                {p.items.map((it) => {
                  const c = byId.get(it.run_id)?.courses as unknown as { code: string } | undefined;
                  return <div key={it.run_id} className="flex justify-between"><span>{c?.code ?? "—"}</span><span>{fmtTHB(it.unit_price, locale)}</span></div>;
                })}
                <div className="flex justify-between border-t pt-1"><span>{th ? "รวม" : "Subtotal"}</span><span>{fmtTHB(p.subtotal, locale)}</span></div>
                {p.bundle_discount > 0 && <div className="flex justify-between text-brand-ink"><span>Bundle {p.bundle_name ? `(${p.bundle_name})` : ""}</span><span>−{fmtTHB(p.bundle_discount, locale)}</span></div>}
                {p.coupon_discount > 0 && <div className="flex justify-between text-brand-ink"><span>{th ? "คูปอง" : "Coupon"} {coupon}</span><span>−{fmtTHB(p.coupon_discount, locale)}</span></div>}
                {p.coupon_error && <p className="text-xs text-destructive">{friendlyError(p.coupon_error, locale)}</p>}
                <div className="flex justify-between border-t pt-1 text-base font-bold"><span>{th ? "ยอดชำระ" : "Total"}</span><span>{fmtTHB(p.total, locale)}</span></div>
                <div className="flex justify-between text-xs text-muted-foreground"><span>{th ? `รวม VAT ${(p.vat_rate * 100).toFixed(0)}%` : `incl. VAT ${(p.vat_rate * 100).toFixed(0)}%`}</span><span>{fmtTHB(p.vat_amount, locale)}</span></div>
              </div>
            )}
          <Button className="w-full" disabled={!p || create.isPending || selected.length === 0} onClick={() => create.mutate()}>
            {create.isPending ? (th ? "กำลังสร้าง…" : "Creating…") : (th ? "สร้างคำสั่งซื้อและกันที่นั่ง" : "Create order & hold seats")}
          </Button>
          <p className="text-xs text-muted-foreground">{th ? "ที่นั่งถูกกันไว้ตามเวลาที่รอบเรียนกำหนด หากไม่ชำระภายในเวลา คำสั่งซื้อจะหมดอายุ" : "Seats are held for the run's reservation time; unpaid orders expire."}</p>
        </aside>
      </div>
    </div>
  );
}

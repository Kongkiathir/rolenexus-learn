import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { DemoBadge, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { friendlyError, useI18n } from "@/lib/i18n";
import { fmtBangkok } from "@/lib/run-rules";
import { effectiveOrderStatus, fmtTHB, ORDER_STATUS_LABEL } from "@/lib/commerce-rules";

export const Route = createFileRoute("/_authenticated/orders/")({
  head: () => ({
    meta: [
      { title: "คำสั่งซื้อของฉัน — RUS-EdX" },
      { name: "description", content: "ติดตามคำสั่งซื้อ การชำระเงิน ใบเสร็จ และคำขอคืนเงิน" },
      { property: "og:title", content: "คำสั่งซื้อของฉัน — RUS-EdX" },
      { property: "og:description", content: "ประวัติคำสั่งซื้อและใบเสร็จ RUS-EdX" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OrdersPage,
});

function OrdersPage() {
  const { locale } = useI18n();
  const th = locale === "th";
  const { data: account } = useAccount();
  const q = useQuery({
    queryKey: ["my-orders", account?.user.id],
    enabled: !!account,
    queryFn: async () => {
      const { data, error } = await supabase.from("orders").select("id, order_no, status, total, created_at, expires_at, is_demo")
        .eq("user_id", account!.user.id).order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={friendlyError(q.error, locale)} onRetry={() => q.refetch()} />;
  return (
    <div className="mx-auto max-w-4xl space-y-4 px-4 py-8">
      <h1 className="font-display text-3xl font-bold text-brand-ink">{th ? "คำสั่งซื้อของฉัน" : "My orders"}</h1>
      {(q.data ?? []).length === 0 ? <EmptyState message={th ? "ยังไม่มีคำสั่งซื้อ" : "No orders yet"} /> : (
        <ul className="divide-y rounded-lg border bg-card">
          {q.data!.map((o) => {
            const st = effectiveOrderStatus(o);
            return (
              <li key={o.id}>
                <Link to="/orders/$orderId" params={{ orderId: o.id }} className="flex flex-wrap items-center justify-between gap-2 p-4 hover:bg-muted/50">
                  <div><div className="font-medium">{o.order_no} {o.is_demo && <DemoBadge />}</div><div className="text-xs text-muted-foreground">{fmtBangkok(o.created_at, locale)}</div></div>
                  <div className="flex items-center gap-3"><Badge variant={st === "paid" ? "default" : "secondary"}>{ORDER_STATUS_LABEL[st][locale]}</Badge><span className="font-semibold">{fmtTHB(o.total, locale)}</span></div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

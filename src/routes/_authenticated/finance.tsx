import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, ErrorState, IntegrationBadge, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { friendlyError, useI18n } from "@/lib/i18n";
import { FinanceRevenue } from "@/components/FinanceRevenue";
import { AllocationPanel, BundlesPanel, CouponsPanel, FinanceSettingsPanel, ReconciliationPanel, RefundsPanel } from "@/components/FinancePanels";

export const Route = createFileRoute("/_authenticated/finance")({
  head: () => ({
    meta: [
      { title: "การเงินและรายรับ — RUS-EdX" },
      { name: "description", content: "Dashboard รายรับรายวัน/เดือน/ปี แยกคณะ รายวิชา ช่องทาง พร้อมคืนเงิน คูปอง และกระทบยอด" },
      { property: "og:title", content: "การเงินและรายรับ — RUS-EdX" },
      { property: "og:description", content: "รายรับจาก financial ledger ที่ยืนยันการชำระแล้วเท่านั้น" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FinancePage,
});

function FinancePage() {
  const { locale } = useI18n();
  const th = locale === "th";
  const { data: account, isLoading } = useAccount();
  const fac = useQuery({
    queryKey: ["finance-faculties", account?.user.id],
    enabled: !!account?.canManage,
    queryFn: async () => {
      const { data, error } = await supabase.from("faculties").select("id, name_th, name_en").order("code");
      if (error) throw error;
      const mine = new Set(account!.roles.filter((r) => r.role === "faculty_admin").map((r) => r.faculty_id));
      return account!.isAdmin ? data : data.filter((f) => mine.has(f.id));
    },
  });
  if (isLoading || fac.isLoading) return <LoadingState />;
  if (!account?.canManage) return <div className="mx-auto max-w-3xl px-4 py-8"><EmptyState message={th ? "หน้านี้สำหรับผู้ดูแลระบบและผู้ดูแลคณะ" : "For administrators and faculty admins only"} /></div>;
  if (fac.error) return <ErrorState message={friendlyError(fac.error, locale)} onRetry={() => fac.refetch()} />;
  const faculties = fac.data ?? [];
  const admin = account.isAdmin;
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-3xl font-bold text-brand-ink">{th ? "การเงินและรายรับ" : "Finance & revenue"}</h1>
        <span className="flex items-center gap-2 text-sm">Payment Gateway <IntegrationBadge status="demo" /></span>
      </div>
      <Tabs defaultValue="revenue">
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="revenue">{th ? "รายรับ" : "Revenue"}</TabsTrigger>
          <TabsTrigger value="refunds">{th ? "คืนเงิน" : "Refunds"}</TabsTrigger>
          <TabsTrigger value="coupons">{th ? "คูปอง" : "Coupons"}</TabsTrigger>
          <TabsTrigger value="alloc">{th ? "สัดส่วนรายได้" : "Allocation"}</TabsTrigger>
          {admin && <TabsTrigger value="bundles">Bundle</TabsTrigger>}
          {admin && <TabsTrigger value="recon">{th ? "กระทบยอด/Ledger" : "Reconcile/Ledger"}</TabsTrigger>}
          {admin && <TabsTrigger value="settings">{th ? "ตั้งค่า" : "Settings"}</TabsTrigger>}
        </TabsList>
        <TabsContent value="revenue"><FinanceRevenue faculties={faculties} /></TabsContent>
        <TabsContent value="refunds"><RefundsPanel isAdmin={admin} /></TabsContent>
        <TabsContent value="coupons"><CouponsPanel faculties={faculties} isAdmin={admin} /></TabsContent>
        <TabsContent value="alloc"><AllocationPanel isAdmin={admin} /></TabsContent>
        {admin && <TabsContent value="bundles"><BundlesPanel /></TabsContent>}
        {admin && <TabsContent value="recon"><ReconciliationPanel /></TabsContent>}
        {admin && <TabsContent value="settings"><FinanceSettingsPanel /></TabsContent>}
      </Tabs>
    </div>
  );
}

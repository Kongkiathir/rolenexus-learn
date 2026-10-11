import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Menu } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { useI18n } from "@/lib/i18n";
import { NotificationBell } from "@/components/request-ui";
import { SyncStatus } from "@/components/offline/SyncStatus";
import { clearUserData } from "@/lib/offline/store";

export function AppHeader() {
  const { t, locale, setLocale } = useI18n();
  const { data: account } = useAccount();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    // delete this account's offline lessons, media and queue from the device
    const uid = (await supabase.auth.getSession()).data.session?.user.id;
    if (uid) await clearUserData(uid).catch(() => undefined);
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const links = account ? (
    <>
      <Link to="/dashboard" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink" activeProps={{ className: "rounded-full border border-transparent bg-soft-gold px-2.5 py-1 font-semibold text-brand-ink" }}>{t("dashboard")}</Link>
      <Link to="/catalog" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink" activeProps={{ className: "rounded-full border border-transparent bg-soft-gold px-2.5 py-1 font-semibold text-brand-ink" }}>{locale === "th" ? "แคตตาล็อก" : "Catalog"}</Link>
      {account.canManage && (
        <Link to="/manage" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink" activeProps={{ className: "rounded-full border border-transparent bg-soft-gold px-2.5 py-1 font-semibold text-brand-ink" }}>{locale === "th" ? "จัดการหลักสูตร" : "Manage"}</Link>
      )}
      <Link to="/requests" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink" activeProps={{ className: "rounded-full border border-transparent bg-soft-gold px-2.5 py-1 font-semibold text-brand-ink" }}>{locale === "th" ? "คำขอเปิดวิชา" : "Requests"}</Link>
      <Link to="/my-grades" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink" activeProps={{ className: "rounded-full border border-transparent bg-soft-gold px-2.5 py-1 font-semibold text-brand-ink" }}>{locale === "th" ? "ผลการเรียน" : "Grades"}</Link>
      <Link to="/orders" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink" activeProps={{ className: "rounded-full border border-transparent bg-soft-gold px-2.5 py-1 font-semibold text-brand-ink" }}>{locale === "th" ? "คำสั่งซื้อ" : "Orders"}</Link>
      {account.canManage && (
        <Link to="/finance" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink" activeProps={{ className: "rounded-full border border-transparent bg-soft-gold px-2.5 py-1 font-semibold text-brand-ink" }}>{locale === "th" ? "การเงิน" : "Finance"}</Link>
      )}
      <Link to="/announcements" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink" activeProps={{ className: "rounded-full border border-transparent bg-soft-gold px-2.5 py-1 font-semibold text-brand-ink" }}>{locale === "th" ? "ประกาศ" : "News"}</Link>
      <Link to="/analytics" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink" activeProps={{ className: "rounded-full border border-transparent bg-soft-gold px-2.5 py-1 font-semibold text-brand-ink" }}>{locale === "th" ? "วิเคราะห์" : "Analytics"}</Link>
      <Link to="/reports" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink" activeProps={{ className: "rounded-full border border-transparent bg-soft-gold px-2.5 py-1 font-semibold text-brand-ink" }}>{locale === "th" ? "รายงาน" : "Reports"}</Link>
      <Link to="/certificates" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink" activeProps={{ className: "rounded-full border border-transparent bg-soft-gold px-2.5 py-1 font-semibold text-brand-ink" }}>{locale === "th" ? "ใบรับรอง" : "Certificates"}</Link>
      <Link to="/profile" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink" activeProps={{ className: "rounded-full border border-transparent bg-soft-gold px-2.5 py-1 font-semibold text-brand-ink" }}>{t("profile")}</Link>
      <Link to="/help" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink" activeProps={{ className: "rounded-full border border-transparent bg-soft-gold px-2.5 py-1 font-semibold text-brand-ink" }}>{locale === "th" ? "ช่วยเหลือ" : "Help"}</Link>
      <Link to="/og-check" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink" activeProps={{ className: "rounded-full border border-transparent bg-soft-gold px-2.5 py-1 font-semibold text-brand-ink" }}>{locale === "th" ? "ตรวจ OG" : "OG check"}</Link>
      {account.isAdmin && (
        <>
          <Link to="/admin" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink" activeProps={{ className: "rounded-full border border-transparent bg-soft-gold px-2.5 py-1 font-semibold text-brand-ink" }}>{t("admin")}</Link>
          <Link to="/ops" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink" activeProps={{ className: "rounded-full border border-transparent bg-soft-gold px-2.5 py-1 font-semibold text-brand-ink" }}>Ops</Link>
          <Link to="/training" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink" activeProps={{ className: "rounded-full border border-transparent bg-soft-gold px-2.5 py-1 font-semibold text-brand-ink" }}>{locale === "th" ? "อบรม/TOR" : "Training/TOR"}</Link>
        </>
      )}
    </>
  ) : (
    <>
      <Link to="/preview" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink">{t("try_preview")}</Link>
      <Link to="/help" className="rounded-full border border-transparent px-2.5 py-1 text-foreground/80 transition-colors hover:bg-accent hover:text-brand-ink">{locale === "th" ? "ช่วยเหลือ" : "Help"}</Link>
    </>
  );

  return (
    <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur">
      <div className="mx-auto flex min-h-16 py-2 max-w-[1800px] items-center justify-between gap-4 px-4">
        <Link to="/" className="flex min-w-0 items-center gap-2.5" title={`${BRAND.nameTh} — ${BRAND.system}`}>
          <img src={BRAND.emblemUrl} alt={BRAND.emblemAlt} width={28} height={50} className="h-11 w-auto shrink-0 object-contain" />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-bold text-brand-ink sm:text-base"><span className="sm:hidden">{BRAND.shortTh}</span><span className="hidden sm:inline">{BRAND.nameTh}</span></span>
            <span className="hidden truncate text-[11px] text-muted-foreground md:block">{BRAND.nameEn}</span>
            <span className="block w-fit rounded bg-soft-gold px-1.5 text-xs font-semibold text-brand-ink">{BRAND.system}</span>
          </span>
        </Link>
        <nav className="hidden items-center gap-1.5 whitespace-nowrap text-sm 2xl:flex">{links}</nav>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => setLocale(locale === "th" ? "en" : "th")} aria-label={t("language")}>
            {locale === "th" ? "EN" : "ไทย"}
          </Button>
          {account && <SyncStatus />}
          {account && <NotificationBell />}
          {account ? (
            <Button variant="outline" size="sm" onClick={signOut} className="hidden sm:inline-flex">{t("sign_out")}</Button>
          ) : (
            <Button asChild size="sm"><Link to="/auth">{t("sign_in")}</Link></Button>
          )}
          <Button variant="ghost" size="icon" className="2xl:hidden" onClick={() => setOpen((o) => !o)} aria-label="menu">
            <Menu className="h-5 w-5" />
          </Button>
        </div>
      </div>
      {open && (
        <nav className="grid grid-cols-1 gap-3 border-t px-4 py-3 text-sm sm:grid-cols-3 2xl:hidden" onClick={() => setOpen(false)}>
          {links}
          {account && <button className="text-left text-destructive" onClick={signOut}>{t("sign_out")}</button>}
        </nav>
      )}
    </header>
  );
}

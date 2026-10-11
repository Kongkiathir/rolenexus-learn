import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { BRAND } from "@/lib/brand";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { useI18n } from "@/lib/i18n";
import { NotificationBell } from "@/components/request-ui";
import { SyncStatus } from "@/components/offline/SyncStatus";
import { clearUserData } from "@/lib/offline/store";
import { Button } from "@/components/ui/button";

const pill =
  "inline-flex min-h-11 shrink-0 items-center rounded-full border border-transparent px-3.5 text-foreground/80 transition-colors outline-none hover:bg-accent hover:text-brand-ink focus-visible:border-brand-ink/40 focus-visible:bg-accent focus-visible:text-brand-ink focus-visible:ring-2 focus-visible:ring-brand-ink/40 focus-visible:ring-offset-1 focus-visible:ring-offset-background 2xl:min-h-9 2xl:px-2.5";
const pillActive =
  "inline-flex min-h-11 shrink-0 items-center rounded-full border border-transparent bg-soft-gold px-3.5 font-semibold text-brand-ink outline-none focus-visible:border-brand-ink/40 focus-visible:ring-2 focus-visible:ring-brand-ink/40 focus-visible:ring-offset-1 focus-visible:ring-offset-background 2xl:min-h-9 2xl:px-2.5";
const activeProps = { className: pillActive };

export function AppHeader() {
  const { t, locale, setLocale } = useI18n();
  const { data: account } = useAccount();
  const qc = useQueryClient();
  const navigate = useNavigate();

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
      <Link to="/dashboard" className={pill} activeProps={activeProps}>{t("dashboard")}</Link>
      <Link to="/catalog" className={pill} activeProps={activeProps}>{locale === "th" ? "แคตตาล็อก" : "Catalog"}</Link>
      {account.canManage && (
        <Link to="/manage" className={pill} activeProps={activeProps}>{locale === "th" ? "จัดการหลักสูตร" : "Manage"}</Link>
      )}
      <Link to="/requests" className={pill} activeProps={activeProps}>{locale === "th" ? "คำขอเปิดวิชา" : "Requests"}</Link>
      <Link to="/my-grades" className={pill} activeProps={activeProps}>{locale === "th" ? "ผลการเรียน" : "Grades"}</Link>
      <Link to="/orders" className={pill} activeProps={activeProps}>{locale === "th" ? "คำสั่งซื้อ" : "Orders"}</Link>
      {account.canManage && (
        <Link to="/finance" className={pill} activeProps={activeProps}>{locale === "th" ? "การเงิน" : "Finance"}</Link>
      )}
      <Link to="/announcements" className={pill} activeProps={activeProps}>{locale === "th" ? "ประกาศ" : "News"}</Link>
      <Link to="/analytics" className={pill} activeProps={activeProps}>{locale === "th" ? "วิเคราะห์" : "Analytics"}</Link>
      <Link to="/reports" className={pill} activeProps={activeProps}>{locale === "th" ? "รายงาน" : "Reports"}</Link>
      <Link to="/certificates" className={pill} activeProps={activeProps}>{locale === "th" ? "ใบรับรอง" : "Certificates"}</Link>
      <Link to="/profile" className={pill} activeProps={activeProps}>{t("profile")}</Link>
      <Link to="/help" className={pill} activeProps={activeProps}>{locale === "th" ? "ช่วยเหลือ" : "Help"}</Link>
      <Link to="/og-check" className={pill} activeProps={activeProps}>{locale === "th" ? "ตรวจ OG" : "OG check"}</Link>
      {account.isAdmin && (
        <>
          <Link to="/admin" className={pill} activeProps={activeProps}>{t("admin")}</Link>
          <Link to="/ops" className={pill} activeProps={activeProps}>Ops</Link>
          <Link to="/training" className={pill} activeProps={activeProps}>{locale === "th" ? "อบรม/TOR" : "Training/TOR"}</Link>
        </>
      )}
      <button
        onClick={signOut}
        className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-transparent px-3.5 text-destructive outline-none hover:bg-accent focus-visible:border-destructive/50 focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-destructive/40 focus-visible:ring-offset-1 focus-visible:ring-offset-background sm:hidden 2xl:min-h-9 2xl:px-2.5"
      >
        {t("sign_out")}
      </button>
    </>
  ) : (
    <>
      <Link to="/preview" className={pill}>{t("try_preview")}</Link>
      <Link to="/help" className={pill}>{locale === "th" ? "ช่วยเหลือ" : "Help"}</Link>
    </>
  );

  return (
    <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1800px] flex-col gap-1.5 px-4 py-2">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <Link to="/" className="flex min-w-0 items-center gap-2.5" title={`${BRAND.nameTh} — ${BRAND.system}`}>
            <img src={BRAND.emblemUrl} alt={BRAND.emblemAlt} width={28} height={50} className="h-11 w-auto shrink-0 object-contain" />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-bold text-brand-ink sm:text-base"><span className="sm:hidden">{BRAND.shortTh}</span><span className="hidden sm:inline">{BRAND.nameTh}</span></span>
              <span className="hidden truncate text-[11px] text-muted-foreground md:block">{BRAND.nameEn}</span>
              <span className="block w-fit rounded bg-soft-gold px-1.5 text-xs font-semibold text-brand-ink">{BRAND.system}</span>
            </span>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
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
          </div>
        </div>
        <nav
          className="-mx-4 flex min-w-0 items-center gap-1.5 overflow-x-auto px-4 pb-1 text-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-label={locale === "th" ? "เมนูหลัก" : "Main menu"}
        >
          {links}
        </nav>
      </div>
    </header>
  );
}

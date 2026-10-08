import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorState, LoadingState } from "@/components/states";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { useI18n } from "@/lib/i18n";
import { profileSchema } from "@/lib/validation";
import { NotificationPrefs } from "@/components/comms/NotificationPrefs";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({
    meta: [
      { title: "โปรไฟล์ — RUS-EdX" },
      { name: "description", content: "จัดการโปรไฟล์และการยืนยันตัวตนสองขั้นตอน" },
      { property: "og:title", content: "โปรไฟล์ — RUS-EdX" },
      { property: "og:description", content: "จัดการโปรไฟล์และ MFA" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProfilePage,
});

function ProfilePage() {
  const { t, locale, setLocale } = useI18n();
  const acc = useAccount();
  const qc = useQueryClient();
  const [form, setForm] = useState({ full_name: "", locale: "th" as "th" | "en" });
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (acc.data?.profile) setForm({ full_name: acc.data.profile.full_name, locale: acc.data.profile.locale as "th" | "en" });
  }, [acc.data?.profile]);

  const save = useMutation({
    mutationFn: async () => {
      const parsed = profileSchema.safeParse(form);
      if (!parsed.success) throw new Error(locale === "th" ? "ชื่อต้องมี 2–120 ตัวอักษร" : "Name must be 2–120 chars");
      const { error } = await supabase.from("profiles").update(parsed.data).eq("id", acc.data!.user.id);
      if (error) throw new Error(error.message);
      return parsed.data;
    },
    onSuccess: (d) => { setErr(null); setLocale(d.locale); toast.success(t("saved")); qc.invalidateQueries({ queryKey: ["account"] }); },
    onError: (e) => setErr(e.message),
  });

  if (acc.isLoading) return <LoadingState />;
  if (acc.isError || !acc.data) return <div className="p-6"><ErrorState onRetry={() => acc.refetch()} /></div>;

  return (
    <div className="mx-auto max-w-2xl space-y-8 px-4 py-10">
      <h1 className="text-3xl font-bold text-brand-ink">{t("profile")}</h1>
      <form className="space-y-4 rounded-xl border bg-card p-6 shadow-card" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
        <div className="space-y-1.5">
          <Label>{t("email")}</Label>
          <Input value={acc.data.user.email ?? ""} disabled />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fn">{t("full_name")}</Label>
          <Input id="fn" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="loc">{t("language")}</Label>
          <select id="loc" className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={form.locale} onChange={(e) => setForm({ ...form, locale: e.target.value as "th" | "en" })}>
            <option value="th">ไทย</option>
            <option value="en">English</option>
          </select>
        </div>
        <p className="text-sm text-muted-foreground">{t("status")}: {acc.data.profile?.status}</p>
        <Button type="submit" disabled={save.isPending}>{save.isPending ? t("loading") : t("save")}</Button>
      </form>
      <MfaCard />
    </div>
  );
}

function MfaCard() {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const factors = useQuery({
    queryKey: ["mfa"],
    queryFn: async () => {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) throw error;
      return data.totp;
    },
  });
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);

  async function start() {
    setErr(null);
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `RUS-EdX ${Date.now()}` });
    if (error) return setErr(error.message);
    setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }
  async function verify() {
    if (!/^\d{6}$/.test(code)) return setErr(locale === "th" ? "รหัสต้องเป็นตัวเลข 6 หลัก" : "Code must be 6 digits");
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enroll!.id, code });
    if (error) return setErr(locale === "th" ? "รหัสไม่ถูกต้อง" : "Invalid code");
    setEnroll(null); setCode(""); toast.success(t("mfa_enabled"));
    qc.invalidateQueries({ queryKey: ["mfa"] });
  }
  async function remove(id: string) {
    const { error } = await supabase.auth.mfa.unenroll({ factorId: id });
    if (error) return setErr(error.message);
    qc.invalidateQueries({ queryKey: ["mfa"] });
  }

  const verified = factors.data?.filter((f) => f.status === "verified") ?? [];
  return (
    <section className="space-y-4 rounded-xl border bg-card p-6 shadow-card">
      <h2 className="text-xl font-semibold">MFA</h2>
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
      {factors.isLoading ? <LoadingState /> : factors.isError ? <ErrorState onRetry={() => factors.refetch()} /> : verified.length ? (
        verified.map((f) => (
          <div key={f.id} className="flex items-center justify-between">
            <span className="text-success">{t("mfa_enabled")}</span>
            <Button variant="outline" size="sm" onClick={() => remove(f.id)}>{t("mfa_remove")}</Button>
          </div>
        ))
      ) : enroll ? (
        <div className="space-y-3">
          <p className="text-sm">{t("scan_qr")}</p>
          <img src={enroll.qr} alt="MFA QR" className="h-44 w-44 rounded bg-card" />
          <p className="break-all font-mono text-xs text-muted-foreground">{enroll.secret}</p>
          <Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" />
          <Button onClick={verify}>{t("verify")}</Button>
        </div>
      ) : (
        <Button onClick={start}>{t("mfa_enroll")}</Button>
      )}
    </section>
  );
}

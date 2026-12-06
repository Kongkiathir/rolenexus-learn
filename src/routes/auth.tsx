import { BRAND } from "@/lib/brand";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { friendlyError, useI18n } from "@/lib/i18n";
import { emailSchema, signUpSchema } from "@/lib/validation";
import { registerAccount, getThaidAvailability } from "@/lib/admin.functions";
import { claimGuestHistory } from "@/lib/guest.functions";
import { IntegrationBadge } from "@/components/states";

export const Route = createFileRoute("/auth")({
  validateSearch: (s) => z.object({ mode: z.enum(["signin", "signup", "forgot"]).optional() }).parse(s),
  head: () => ({
    meta: [
      { title: "เข้าสู่ระบบ — RUS-EdX" },
      { name: "description", content: "เข้าสู่ระบบหรือสมัครสมาชิก RUS-EdX" },
      { property: "og:title", content: "เข้าสู่ระบบ — RUS-EdX" },
      { property: "og:description", content: "เข้าสู่ระบบหรือสมัครสมาชิก RUS-EdX" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { t, locale } = useI18n();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const register = useServerFn(registerAccount);
  const claim = useServerFn(claimGuestHistory);
  const thaidFn = useServerFn(getThaidAvailability);
  const thaid = useQuery({ queryKey: ["thaid"], queryFn: () => thaidFn() });
  const [tab, setTab] = useState(search.mode ?? "signin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [mfaFactor, setMfaFactor] = useState<string | null>(null);
  const [form, setForm] = useState({ fullName: "", email: "", password: "", code: "" });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function finishSignIn() {
    try {
      const r = await claim();
      if (r.claimed > 0) toast.success(locale === "th" ? `ย้ายประวัติ Guest ${r.claimed} บทเรียนเข้าบัญชีแล้ว` : `Moved ${r.claimed} guest lessons into your account`);
    } catch {
      /* no guest history */
    }
    navigate({ to: "/dashboard" });
  }

  // Returning from native Supabase Google OAuth: the client picks the session up from the URL.
  useEffect(() => {
    if (import.meta.env["VITE_AUTH_BROKER"] === "lovable") return;
    const u = window.location;
    if (!/[#&?](access_token|code)=/.test(u.hash + u.search)) return;
    let done = false;
    const go = () => { if (!done) { done = true; void finishSignIn(); } };
    const { data } = supabase.auth.onAuthStateChange((ev, session) => { if (session && (ev === "SIGNED_IN" || ev === "INITIAL_SESSION")) go(); });
    void supabase.auth.getSession().then(({ data: d }) => { if (d.session) go(); });
    return () => data.subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = z.object({ email: emailSchema, password: z.string().min(1) }).safeParse(form);
    if (!parsed.success) return setError(locale === "th" ? "กรุณากรอกอีเมลและรหัสผ่านให้ถูกต้อง" : "Enter a valid email and password");
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: form.email, password: form.password });
    if (error) {
      setBusy(false);
      return setError(error.message.includes("Email not confirmed") ? (locale === "th" ? "กรุณายืนยันอีเมลก่อน" : "Please confirm your email first") : locale === "th" ? "อีเมลหรือรหัสผ่านไม่ถูกต้อง หรือบัญชีถูกระงับ" : "Invalid credentials or account suspended");
    }
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
      const { data: f } = await supabase.auth.mfa.listFactors();
      const totp = f?.totp?.[0];
      setBusy(false);
      if (totp) return setMfaFactor(totp.id);
    }
    setBusy(false);
    await finishSignIn();
  }

  async function onMfa(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(form.code)) return setError(locale === "th" ? "รหัสต้องเป็นตัวเลข 6 หลัก" : "Code must be 6 digits");
    setBusy(true);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: mfaFactor!, code: form.code });
    setBusy(false);
    if (error) return setError(locale === "th" ? "รหัสไม่ถูกต้อง" : "Invalid code");
    await finishSignIn();
  }

  async function onSignUp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const payload = { fullName: form.fullName, email: form.email, password: form.password, redirectTo: window.location.origin + "/auth" };
    const parsed = signUpSchema.safeParse(payload);
    if (!parsed.success) {
      return setError(locale === "th" ? "กรุณากรอกชื่อ (2 ตัวอักษรขึ้นไป) อีเมลที่ถูกต้อง และรหัสผ่านอย่างน้อย 8 ตัวที่มีทั้งตัวอักษรและตัวเลข" : "Name ≥2 chars, valid email, password ≥8 chars with letters and digits");
    }
    setBusy(true);
    try {
      await register({ data: parsed.data });
      setInfo(t("check_email"));
    } catch (err) {
      setError(friendlyError(err, locale));
    } finally {
      setBusy(false);
    }
  }

  async function onForgot(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!emailSchema.safeParse(form.email).success) return setError(locale === "th" ? "อีเมลไม่ถูกต้อง" : "Invalid email");
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(form.email, { redirectTo: `${window.location.origin}/reset-password` });
    setBusy(false);
    if (error) return setError(error.message);
    setInfo(t("reset_sent"));
  }

  async function onGoogle() {
    // Self-hosted Supabase: native Google OAuth (enable the Google provider in Supabase Auth).
    // Set VITE_AUTH_BROKER=lovable only when running on Lovable Cloud's managed OAuth.
    if (import.meta.env["VITE_AUTH_BROKER"] !== "lovable") {
      const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin + "/auth" } });
      if (error) setError(friendlyError(error, locale));
      return;
    }
    const r = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin + "/auth" });
    if (r.error) return setError(friendlyError(r.error, locale));
    if (r.redirected) return;
    await finishSignIn();
  }

  return (
    <div className="mx-auto flex max-w-md flex-col px-4 py-12">
      <div className="rounded-2xl border bg-card p-6 shadow-card sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <img src={BRAND.emblemUrl} alt={BRAND.emblemAlt} width={50} height={90} className="mb-3 h-24 w-auto object-contain" />
          <p className="font-bold leading-snug">{BRAND.nameTh}</p>
          <p className="text-xs text-muted-foreground">{BRAND.nameEn}</p>
          <h1 className="mt-2 text-xl font-bold text-gold-hover">{BRAND.system}</h1>
        </div>
        {error && <p role="alert" className="mb-4 rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        {info && <p role="status" className="mb-4 rounded-md bg-success/10 p-3 text-sm text-success">{info}</p>}

        {mfaFactor ? (
          <form onSubmit={onMfa} className="space-y-4">
            <h2 className="text-lg font-semibold">{t("mfa_title")}</h2>
            <Label htmlFor="code">{t("mfa_code")}</Label>
            <Input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={form.code} onChange={set("code")} />
            <Button type="submit" className="w-full" disabled={busy}>{busy ? t("loading") : t("verify")}</Button>
          </form>
        ) : (
          <Tabs value={tab} onValueChange={(v) => { setTab(v as typeof tab); setError(null); setInfo(null); }}>
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="signin">{t("sign_in")}</TabsTrigger>
              <TabsTrigger value="signup">{t("sign_up")}</TabsTrigger>
              <TabsTrigger value="forgot">{t("forgot")}</TabsTrigger>
            </TabsList>
            <TabsContent value="signin">
              <form onSubmit={onSignIn} className="mt-4 space-y-4">
                <Field id="email" label={t("email")} type="email" value={form.email} onChange={set("email")} autoComplete="email" />
                <Field id="password" label={t("password")} type="password" value={form.password} onChange={set("password")} autoComplete="current-password" />
                <Button type="submit" className="w-full" disabled={busy}>{busy ? t("loading") : t("sign_in")}</Button>
              </form>
            </TabsContent>
            <TabsContent value="signup">
              <form onSubmit={onSignUp} className="mt-4 space-y-4">
                <Field id="fullName" label={t("full_name")} value={form.fullName} onChange={set("fullName")} autoComplete="name" />
                <Field id="email2" label={t("email")} type="email" value={form.email} onChange={set("email")} autoComplete="email" />
                <Field id="password2" label={t("password")} type="password" value={form.password} onChange={set("password")} autoComplete="new-password" />
                <Button type="submit" className="w-full" disabled={busy}>{busy ? t("loading") : t("sign_up")}</Button>
              </form>
            </TabsContent>
            <TabsContent value="forgot">
              <form onSubmit={onForgot} className="mt-4 space-y-4">
                <Field id="email3" label={t("email")} type="email" value={form.email} onChange={set("email")} autoComplete="email" />
                <Button type="submit" className="w-full" disabled={busy}>{busy ? t("loading") : t("send_reset")}</Button>
              </form>
            </TabsContent>
          </Tabs>
        )}

        {!mfaFactor && (
          <div className="mt-6 space-y-3 border-t pt-6">
            <Button variant="outline" className="w-full" onClick={onGoogle}>{t("google")}</Button>
            <div className="flex items-center justify-between gap-2 rounded-md border border-dashed p-3 text-sm">
              <div>
                <p className="font-medium">{t("thaid")}</p>
                {!thaid.data?.available && <p className="text-xs text-muted-foreground">{t("thaid_pending")}</p>}
              </div>
              {thaid.data && <IntegrationBadge status={thaid.data.status} />}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Field(props: { id: string; label: string; type?: string; value: string; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void; autoComplete?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={props.id}>{props.label}</Label>
      <Input id={props.id} type={props.type ?? "text"} value={props.value} onChange={props.onChange} autoComplete={props.autoComplete} />
    </div>
  );
}

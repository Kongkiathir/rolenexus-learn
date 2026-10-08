import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { passwordSchema } from "@/lib/validation";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "ตั้งรหัสผ่านใหม่ — RUS-EdX" },
      { name: "description", content: "ตั้งรหัสผ่านใหม่สำหรับบัญชี RUS-EdX" },
      { property: "og:title", content: "ตั้งรหัสผ่านใหม่ — RUS-EdX" },
      { property: "og:description", content: "ตั้งรหัสผ่านใหม่สำหรับบัญชี RUS-EdX" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!passwordSchema.safeParse(pw).success) {
      return setError(locale === "th" ? "รหัสผ่านอย่างน้อย 8 ตัว มีทั้งตัวอักษรและตัวเลข" : "At least 8 chars with letters and digits");
    }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setError(error.message);
    toast.success(t("saved"));
    navigate({ to: "/dashboard" });
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <form onSubmit={submit} className="space-y-4 rounded-2xl border bg-card p-6 shadow-card">
        <h1 className="text-2xl font-bold text-brand-ink">{t("new_password")}</h1>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Label htmlFor="pw">{t("new_password")}</Label>
        <Input id="pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        <Button type="submit" className="w-full" disabled={busy}>{busy ? t("loading") : t("save")}</Button>
      </form>
    </div>
  );
}

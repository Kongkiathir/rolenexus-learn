import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accountActionSchema, actionToStatus, signUpSchema } from "./validation";
import { ADAPTERS, checkStatusChange, effectiveStatus, type AdapterKey, type IntegrationStatus } from "./integrations";

function secretsPresent(key: AdapterKey) {
  return ADAPTERS[key].requiredSecrets.every((n) => !!process.env[n]);
}

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("is_admin", { _uid: userId });
  if (error || !data) throw new Error("forbidden");
}

/** Suspend / restore / approve / delete an account. DB function enforces admin + reason + audit. */
export const setAccountStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => accountActionSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const status = actionToStatus(data.action);
    const { error } = await context.supabase.rpc("admin_set_account_status", {
      _target: data.userId,
      _status: status,
      _reason: data.reason,
    });
    if (error) throw new Error(error.message);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Block sign-in at the auth layer too, not only via data policies.
    await supabaseAdmin.auth.admin.updateUserById(data.userId, {
      ban_duration: status === "active" ? "none" : "876000h",
    });
    return { ok: true, status };
  });

export const listIntegrations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("integration_adapters")
      .select("key, name_th, name_en, status, notes, updated_at")
      .order("key");
    if (error) throw new Error("load_failed");
    return (data ?? []).map((r) => {
      const key = r.key as AdapterKey;
      const present = ADAPTERS[key] ? secretsPresent(key) : false;
      return {
        ...r,
        effective: effectiveStatus(r.status as IntegrationStatus, present),
        secretsPresent: present,
        requiredSecrets: ADAPTERS[key]?.requiredSecrets ?? [],
        requiresApproval: !!ADAPTERS[key]?.requiresApproval,
      };
    });
  });

export const updateIntegrationStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        key: z.enum(Object.keys(ADAPTERS) as [AdapterKey, ...AdapterKey[]]),
        status: z.enum(["demo", "sandbox", "connected", "verified"]),
        notes: z.string().trim().max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const check = checkStatusChange({
      key: data.key,
      requested: data.status,
      secretsPresent: secretsPresent(data.key),
      approvalRecorded: false,
    });
    if (!check.ok) throw new Error(check.error);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: before } = await supabaseAdmin.from("integration_adapters").select("*").eq("key", data.key).single();
    const patch: { status: IntegrationStatus; updated_at: string; notes?: string } = {
      status: data.status,
      updated_at: new Date().toISOString(),
    };
    if (data.notes !== undefined) patch.notes = data.notes;
    const { error } = await supabaseAdmin.from("integration_adapters").update(patch).eq("key", data.key);
    if (error) throw new Error("update_failed");
    await supabaseAdmin.from("audit_logs").insert({
      actor_id: context.userId,
      action: "UPDATE",
      table_name: "integration_adapters",
      record_id: data.key,
      old_data: before,
      new_data: patch,
    });
    return { ok: true };
  });

/** ThaID adapter: refuses to start unless approved, configured and set CONNECTED. */
export const getThaidAvailability = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("integration_adapters").select("status").eq("key", "thaid").maybeSingle();
  const present = secretsPresent("thaid");
  const status = effectiveStatus((data?.status ?? "demo") as IntegrationStatus, present);
  return { status, available: status === "connected" || status === "verified" };
});

/** Registration through the server so input and CAPTCHA can be checked before the account is created. */
export const registerAccount = createServerFn({ method: "POST" })
  .inputValidator((d) => signUpSchema.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: cap } = await supabaseAdmin.from("app_settings").select("value").eq("key", "captcha").maybeSingle();
    const captchaRequired = !!(cap?.value as { required?: boolean } | null)?.required;
    if (captchaRequired) {
      const secret = process.env["TURNSTILE_SECRET_KEY"];
      if (!secret) throw new Error("captcha_not_configured");
      if (!data.captchaToken) throw new Error("captcha_required");
      const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        body: new URLSearchParams({ secret, response: data.captchaToken }),
      });
      const out = (await res.json()) as { success?: boolean };
      if (!out.success) throw new Error("captcha_failed");
    }
    const { createClient } = await import("@supabase/supabase-js");
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
    const anon = createClient(process.env["SUPABASE_URL"]!, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const h = new Headers(init?.headers);
          if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });
    const { error } = await anon.auth.signUp({
      email: data.email,
      password: data.password,
      options: { emailRedirectTo: data.redirectTo, data: { full_name: data.fullName } },
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

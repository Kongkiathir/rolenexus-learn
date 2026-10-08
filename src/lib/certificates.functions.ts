import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Data needed to render a certificate PDF. Readable only by the recipient or faculty staff (RLS on certificates). */
export const getCertificateRender = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: c, error } = await context.supabase.from("certificates").select("*").eq("id", data.id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!c) throw new Error("not_authorized");
    const { data: base } = await context.supabase.from("app_settings").select("value").eq("key", "certificate_verify_base").maybeSingle();
    const tpl = (c.snapshot as any).template as { logo_path: string | null; signers: Array<{ name: string; position: string; signature_path?: string | null }> };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const sign = async (p?: string | null) => {
      if (!p) return null;
      const r = await supabaseAdmin.storage.from("certificate-assets").createSignedUrl(p, 300);
      return r.data?.signedUrl ?? null;
    };
    return {
      cert: c,
      verifyUrl: `${String((base?.value as string) ?? "https://rus-edx.site").replace(/\/+$/, "")}/verify/${c.verify_code}`,
      logoUrl: await sign(tpl.logo_path),
      signatureUrls: await Promise.all((tpl.signers ?? []).map((s) => sign(s.signature_path))),
    };
  });

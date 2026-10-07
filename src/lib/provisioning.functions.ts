import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Run (or retry) an Open edX provisioning job. Central admins only. */
export const runProvisioning = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ jobId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("is_admin", { _uid: context.userId });
    if (!isAdmin) throw new Error("forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { provisionOpenEdx, readOpenEdxConfig } = await import("./provisioning.server");

    const { data: claim, error: ce } = await supabaseAdmin.rpc("provisioning_claim", { _job: data.jobId });
    if (ce) throw new Error(ce.message);
    const payload = (claim as { data: any }).data;
    const result = await provisionOpenEdx(readOpenEdxConfig(), payload);
    const { error: fe } = await supabaseAdmin.rpc("provisioning_finish", {
      _job: data.jobId,
      _ok: result.ok,
      _external: result.ok ? result.externalId : "",
      _error: result.ok ? "" : result.error,
      _actor: context.userId,
    });
    if (fe) throw new Error(fe.message);
    return result.ok ? { status: "succeeded" as const, externalId: result.externalId } : { status: "provisioning_failed" as const, error: result.error };
  });

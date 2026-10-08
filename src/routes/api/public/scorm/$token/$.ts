import { createFileRoute } from "@tanstack/react-router";

/**
 * Serves extracted SCORM package files same-origin (so the SCO can reach window.parent.API).
 * Access requires a short-lived HMAC launch token minted only after the lesson access check.
 */
export const Route = createFileRoute("/api/public/scorm/$token/$")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const { readScormToken } = await import("@/lib/content.server");
        const { safePath, contentType } = await import("@/lib/scorm-manifest");
        const t = readScormToken(params.token);
        if (!t) return new Response("Forbidden", { status: 403 });
        let p: string;
        try { p = safePath(params._splat ?? ""); } catch { return new Response("Bad path", { status: 400 }); }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await supabaseAdmin.storage.from("scorm-content").download(`${t.pkgId}/${p}`);
        if (error || !data) return new Response("Not found", { status: 404 });
        return new Response(data, { headers: { "Content-Type": contentType(p), "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" } });
      },
    },
  },
});

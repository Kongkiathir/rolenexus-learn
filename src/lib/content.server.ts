// Server-only adapters for course content: Open edX (Studio-published structure), transcoder, xAPI LRS, SCORM launch tokens.
import { createHmac, timingSafeEqual } from "crypto";

// ---------- SCORM launch tokens (path-embedded so relative asset URLs keep working) ----------
const b64u = (s: string) => Buffer.from(s).toString("base64url");
export function makeScormToken(pkgId: string, uid: string, ttlSec = 2 * 3600): string {
  const secret = process.env["SCORM_LAUNCH_SECRET"];
  if (!secret) throw new Error("scorm_not_configured");
  const body = b64u(`${pkgId}.${uid}.${Math.floor(Date.now() / 1000) + ttlSec}`);
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}
export function readScormToken(token: string): { pkgId: string; uid: string } | null {
  const secret = process.env["SCORM_LAUNCH_SECRET"];
  if (!secret) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const exp = Buffer.from(createHmac("sha256", secret).update(body).digest("base64url"));
  const got = Buffer.from(sig);
  if (exp.length !== got.length || !timingSafeEqual(exp, got)) return null;
  const [pkgId, uid, until] = Buffer.from(body, "base64url").toString().split(".");
  if (!pkgId || !uid || !until || Number(until) < Date.now() / 1000) return null;
  return { pkgId, uid };
}

// ---------- Open edX ----------
export function openedxConfig() {
  const base = process.env["OPENEDX_BASE_URL"], id = process.env["OPENEDX_CLIENT_ID"], secret = process.env["OPENEDX_CLIENT_SECRET"];
  return base && id && secret ? { base: base.replace(/\/$/, ""), id, secret } : null;
}

export interface StudioBlock { id: string; type: string; display_name: string; children?: string[] }

/**
 * Reads the published course structure (authored in Studio) through the LMS Course Blocks API with
 * an OAuth client-credentials token. Studio remains the owner; the portal only mirrors it.
 */
export async function fetchStudioOutline(courseKey: string): Promise<{ chapters: Array<{ block: string; title: string; lessons: Array<{ block: string; title: string }> }> }> {
  const cfg = openedxConfig();
  if (!cfg) throw new Error("openedx_not_connected");
  const tok = await fetch(`${cfg.base}/oauth2/access_token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: cfg.id, client_secret: cfg.secret, token_type: "jwt" }),
  });
  if (!tok.ok) throw new Error(`openedx_auth_failed_${tok.status}`);
  const { access_token } = (await tok.json()) as { access_token: string };
  const url = `${cfg.base}/api/courses/v2/blocks/?course_id=${encodeURIComponent(courseKey)}&all_blocks=true&depth=all&requested_fields=children,display_name,type`;
  const r = await fetch(url, { headers: { Authorization: `JWT ${access_token}` } });
  if (!r.ok) throw new Error(`openedx_blocks_failed_${r.status}`);
  const data = (await r.json()) as { root: string; blocks: Record<string, StudioBlock> };
  const root = data.blocks[data.root];
  if (!root) throw new Error("openedx_empty_course");
  return {
    chapters: (root.children ?? []).map((cid) => data.blocks[cid]).filter((b): b is StudioBlock => !!b && b.type === "chapter").map((ch) => ({
      block: ch.id, title: ch.display_name || ch.id,
      lessons: (ch.children ?? []).map((sid) => data.blocks[sid]).filter((b): b is StudioBlock => !!b && b.type === "sequential").map((s) => ({ block: s.id, title: s.display_name || s.id })),
    })),
  };
}

// ---------- transcoder ----------
export function transcoderConfigured(): boolean {
  return !!(process.env["TRANSCODER_API_URL"] && process.env["TRANSCODER_API_KEY"]);
}

// ---------- xAPI LRS ----------
export async function sendToLrs(statement: unknown): Promise<{ status: "sent" | "failed" | "skipped"; error?: string; endpoint?: string }> {
  const endpoint = process.env["XAPI_LRS_ENDPOINT"], key = process.env["XAPI_LRS_KEY"], secret = process.env["XAPI_LRS_SECRET"];
  if (!endpoint || !key || !secret) return { status: "skipped", error: "LRS not connected (DEMO) — waiting for LRS endpoint and credentials" };
  const url = endpoint.replace(/\/$/, "") + "/statements";
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Experience-API-Version": "1.0.3", Authorization: "Basic " + Buffer.from(`${key}:${secret}`).toString("base64") },
      body: JSON.stringify(statement),
    });
    if (r.ok) return { status: "sent", endpoint: url };
    return { status: "failed", error: `LRS responded ${r.status}`, endpoint: url };
  } catch (e) {
    return { status: "failed", error: e instanceof Error ? e.message.slice(0, 300) : "network_error", endpoint: url };
  }
}

// Server-only: agent token hashing and alert delivery (LINE Messaging API; email when a provider exists).
import { createHash, randomBytes } from "crypto";

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
export const newAgentToken = () => "rusops_" + randomBytes(32).toString("base64url");

type Admin = any;

/** Try to deliver pending alerts. Statuses come only from real API responses or missing configuration. */
export async function deliverAlerts(db: Admin, limit = 20) {
  const { data: alerts } = await db.from("ops_alerts").select("id, severity, message, created_at, email_status, line_status, attempts")
    .or("email_status.eq.pending,line_status.eq.pending").lt("attempts", 5).order("created_at").limit(limit);
  if (!alerts?.length) return { processed: 0 };
  const { data: s } = await db.from("ops_settings").select("line_target").single();
  const lineToken = process.env["LINE_CHANNEL_ACCESS_TOKEN"];
  const emailKey = process.env["EMAIL_API_KEY"];
  for (const a of alerts) {
    const patch: Record<string, unknown> = { attempts: a.attempts + 1 };
    if (a.email_status === "pending") patch["email_status"] = emailKey ? "pending" : "not_configured"; // no email provider wired yet
    if (a.line_status === "pending") {
      if (!lineToken || !s?.line_target) patch["line_status"] = "not_configured";
      else {
        try {
          const r = await fetch("https://api.line.me/v2/bot/message/push", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${lineToken}`, "X-Line-Retry-Key": a.id },
            body: JSON.stringify({ to: s.line_target, messages: [{ type: "text", text: `[RUS-EdX ${a.severity.toUpperCase()}] ${a.message}`.slice(0, 4900) }] }),
          });
          if (r.ok || r.status === 409) patch["line_status"] = "sent"; // 409 = same retry key already accepted
          else { patch["last_error"] = `LINE ${r.status}: ${(await r.text()).slice(0, 300)}`; if (a.attempts + 1 >= 5) patch["line_status"] = "failed"; }
        } catch (e) { patch["last_error"] = `LINE: ${e instanceof Error ? e.message : "network"}`; if (a.attempts + 1 >= 5) patch["line_status"] = "failed"; }
      }
    }
    await db.from("ops_alerts").update(patch).eq("id", a.id);
  }
  return { processed: alerts.length };
}

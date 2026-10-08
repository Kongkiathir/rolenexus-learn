// Integration adapter registry. Pure module: safe for client and server.
// Secrets are only ever read on the server; this file lists their NAMES only.

export type IntegrationStatus = "demo" | "sandbox" | "connected" | "verified";

export type AdapterKey =
  | "openedx"
  | "registrar"
  | "payment"
  | "email"
  | "line"
  | "ai"
  | "thaid"
  | "captcha"
  | "transcoder"
  | "xapi_lrs"
  | "zoom"
  | "gmeet"
  | "fine_tune"
  | "pdf_signing";

export interface AdapterSpec {
  key: AdapterKey;
  requiredSecrets: string[];
  /** Needs an external approval (e.g. government) before it may leave DEMO. */
  requiresApproval?: boolean;
  /** A real health check exists in code; without it VERIFIED is never allowed. */
  hasHealthCheck: boolean;
}

export const ADAPTERS: Record<AdapterKey, AdapterSpec> = {
  openedx: { key: "openedx", requiredSecrets: ["OPENEDX_BASE_URL", "OPENEDX_STUDIO_URL", "OPENEDX_ORG", "OPENEDX_CLIENT_ID", "OPENEDX_CLIENT_SECRET"], hasHealthCheck: false },
  registrar: { key: "registrar", requiredSecrets: ["REGISTRAR_API_URL", "REGISTRAR_API_KEY"], hasHealthCheck: false },
  payment: { key: "payment", requiredSecrets: ["PAYMENT_SECRET_KEY"], hasHealthCheck: false },
  email: { key: "email", requiredSecrets: ["EMAIL_API_KEY"], hasHealthCheck: false },
  line: { key: "line", requiredSecrets: ["LINE_CHANNEL_ACCESS_TOKEN"], hasHealthCheck: false },
  ai: { key: "ai", requiredSecrets: ["LOVABLE_API_KEY"], hasHealthCheck: false },
  thaid: { key: "thaid", requiredSecrets: ["THAID_CLIENT_ID", "THAID_CLIENT_SECRET", "THAID_REDIRECT_URI"], requiresApproval: true, hasHealthCheck: false },
  captcha: { key: "captcha", requiredSecrets: ["TURNSTILE_SITE_KEY", "TURNSTILE_SECRET_KEY"], hasHealthCheck: false },
  transcoder: { key: "transcoder", requiredSecrets: ["TRANSCODER_API_URL", "TRANSCODER_API_KEY"], hasHealthCheck: false },
  xapi_lrs: { key: "xapi_lrs", requiredSecrets: ["XAPI_LRS_ENDPOINT", "XAPI_LRS_KEY", "XAPI_LRS_SECRET"], hasHealthCheck: false },
  zoom: { key: "zoom", requiredSecrets: ["ZOOM_ACCOUNT_ID", "ZOOM_CLIENT_ID", "ZOOM_CLIENT_SECRET"], hasHealthCheck: false },
  gmeet: { key: "gmeet", requiredSecrets: ["GOOGLE_MEET_CLIENT_ID", "GOOGLE_MEET_CLIENT_SECRET"], hasHealthCheck: false },
  // Separate from the RAG assistant. Stays off until the client confirms fine-tuning is required (recorded approval).
  fine_tune: { key: "fine_tune", requiredSecrets: ["FINE_TUNE_PROVIDER_URL", "FINE_TUNE_API_KEY"], requiresApproval: true, hasHealthCheck: false },
  // Cryptographic PDF signing (PAdES) — not supported yet; certificates carry signature IMAGES only.
  pdf_signing: { key: "pdf_signing", requiredSecrets: ["SIGNING_CERT_P12", "SIGNING_CERT_PASSWORD"], requiresApproval: true, hasHealthCheck: false },
};

export interface StatusCheckInput {
  key: AdapterKey;
  requested: IntegrationStatus;
  secretsPresent: boolean;
  approvalRecorded: boolean;
}

/** Decide whether an admin may set this status. Never allows a claim the system can't back up. */
export function checkStatusChange(i: StatusCheckInput): { ok: true } | { ok: false; error: string } {
  const spec = ADAPTERS[i.key];
  if (!spec) return { ok: false, error: "unknown_adapter" };
  if (i.requested === "demo") return { ok: true };
  if (!i.secretsPresent) return { ok: false, error: "missing_secrets" };
  if (spec.requiresApproval && !i.approvalRecorded) return { ok: false, error: "approval_required" };
  if (i.requested === "verified" && !spec.hasHealthCheck) return { ok: false, error: "no_health_check" };
  return { ok: true };
}

/** What the UI should show: a stored status is downgraded to DEMO if its secrets disappeared. */
export function effectiveStatus(stored: IntegrationStatus, secretsPresent: boolean): IntegrationStatus {
  if (stored !== "demo" && !secretsPresent) return "demo";
  return stored;
}

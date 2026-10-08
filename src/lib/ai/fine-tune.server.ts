// Fine-tuning adapter — SEPARATE from the course assistant, which is RAG (retrieval at question time; no training).
// Disabled until the client confirms fine-tuning is genuinely required, a provider is chosen, a dataset policy is
// approved and credentials are stored server-side. It never reports a model as trained without a real provider result.

export type FineTuneStatus = "not_enabled" | "queued" | "running" | "succeeded" | "failed";

export interface FineTuneConfig { providerUrl: string; apiKey: string; clientApproved: boolean }

export function readFineTuneConfig(clientApproved: boolean): FineTuneConfig | null {
  const providerUrl = process.env["FINE_TUNE_PROVIDER_URL"];
  const apiKey = process.env["FINE_TUNE_API_KEY"];
  if (!clientApproved || !providerUrl || !apiKey) return null;
  return { providerUrl, apiKey, clientApproved };
}

export async function startFineTune(cfg: FineTuneConfig | null, _datasetPath: string): Promise<{ status: FineTuneStatus; error?: string }> {
  if (!cfg) return { status: "not_enabled", error: "fine_tune_not_approved_or_not_configured" };
  // Provider-specific job submission goes here once a provider is selected. Until then: honest not-implemented.
  return { status: "failed", error: "provider_not_implemented" };
}

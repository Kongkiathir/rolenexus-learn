import { createOpenAI } from "@ai-sdk/openai";
import { NoObjectGeneratedError, Output, streamText, type ModelMessage } from "ai";
import { z } from "zod/v4";
import { createLovableAiGatewayRunIdFetch } from "./run-id.server";
import { AI_CHAT_MODEL, AI_EMBED_MODEL } from "./course-ai-rules";

// Default: Lovable AI Gateway (LOVABLE_API_KEY). Outside Lovable, point these at any OpenAI-compatible
// provider: AI_BASE_URL/AI_API_KEY/AI_CHAT_MODEL for chat (Responses API) and
// AI_EMBED_BASE_URL/AI_EMBED_API_KEY/AI_EMBED_MODEL for embeddings (must return EMBED_DIMS-sized vectors).
const LOVABLE_GATEWAY = "https://ai.gateway.lovable.dev/v1";
const env = (n: string) => process.env[n]?.trim() || undefined;
const chatBase = () => (env("AI_BASE_URL") ?? LOVABLE_GATEWAY).replace(/\/+$/, "");
const embedBase = () => (env("AI_EMBED_BASE_URL") ?? env("AI_BASE_URL") ?? LOVABLE_GATEWAY).replace(/\/+$/, "");
const chatModel = () => env("AI_CHAT_MODEL") ?? AI_CHAT_MODEL;
const embedModel = () => env("AI_EMBED_MODEL") ?? AI_EMBED_MODEL;

export class AiGatewayError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function apiKey() {
  const k = env("AI_API_KEY") ?? env("LOVABLE_API_KEY");
  if (!k) throw new AiGatewayError(401, "ai_not_configured");
  return k;
}

/** Embed texts in bounded batches; vectors are re-ordered by returned index. */
export async function embedTexts(texts: string[]): Promise<{ vectors: number[][]; tokens: number }> {
  const key = env("AI_EMBED_API_KEY") ?? apiKey();
  const vectors: number[][] = [];
  let tokens = 0;
  for (let i = 0; i < texts.length; i += 32) {
    const batch = texts.slice(i, i + 32);
    const res = await fetch(`${embedBase()}/embeddings`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: embedModel(), input: batch }),
    });
    if (!res.ok) throw new AiGatewayError(res.status, (await res.text()).slice(0, 300));
    const j = (await res.json()) as { data: { index: number; embedding: number[] }[]; usage?: { prompt_tokens?: number; total_tokens?: number } };
    const ordered: number[][] = new Array(batch.length);
    for (const d of j.data) {
      if (!Number.isInteger(d.index) || d.index < 0 || d.index >= batch.length || ordered[d.index] || !d.embedding?.length) throw new Error("invalid_embedding_response");
      ordered[d.index] = d.embedding;
    }
    for (const v of ordered) { if (!v) throw new Error("missing_embedding"); vectors.push(v); }
    tokens += j.usage?.total_tokens ?? j.usage?.prompt_tokens ?? 0;
  }
  return { vectors, tokens };
}

export const toPgVector = (v: number[]) => `[${v.join(",")}]`;

/** Streamed structured call (consumed server-side). Returns parsed object + token usage. */
export async function structuredCall<T extends z.ZodType>(schema: T, instructions: string, messages: ModelMessage[]): Promise<{ output: z.infer<T>; tokensIn: number; tokensOut: number }> {
  const key = apiKey();
  const runId = createLovableAiGatewayRunIdFetch();
  const base = chatBase();
  const isLovable = base === LOVABLE_GATEWAY;
  const provider = createOpenAI({ baseURL: base, apiKey: key, ...(isLovable ? { headers: { "Lovable-API-Key": key, "X-Lovable-AIG-SDK": "vercel-ai-sdk" }, fetch: runId.fetch } : {}) });
  let failure: unknown = null;
  const result = streamText({
    model: provider.responses(chatModel()),
    instructions,
    messages,
    output: Output.object({ schema }),
    maxRetries: 0,
    onError: ({ error }) => { failure = error; },
    providerOptions: { openai: { forceReasoning: true, reasoningEffort: "low", reasoningSummary: "auto", store: false, include: ["reasoning.encrypted_content"] } },
  });
  try {
    const output = (await result.output) as z.infer<T>;
    const usage = await result.usage;
    return { output, tokensIn: usage.inputTokens ?? 0, tokensOut: usage.outputTokens ?? 0 };
  } catch (e) {
    const f = failure ?? e;
    const status = (f as { statusCode?: number })?.statusCode;
    if (status) throw new AiGatewayError(status, String((f as Error).message ?? "ai_error").slice(0, 300));
    if (NoObjectGeneratedError.isInstance(e)) throw new Error("ai_invalid_output");
    throw f;
  }
}

/** Map gateway failures to stable app error codes shown in the UI. */
export function aiErrorCode(e: unknown): string {
  if (e instanceof AiGatewayError) {
    if (e.status === 429) return "ai_gateway_busy";
    if (e.status === 402) return "ai_credits_exhausted";
    if (e.status === 403) return "ai_access_denied";
    if (e.status === 401) return "ai_not_configured";
    return "ai_unavailable";
  }
  return e instanceof Error ? e.message : "ai_unavailable";
}

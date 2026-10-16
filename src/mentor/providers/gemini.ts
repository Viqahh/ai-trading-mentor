import { GoogleGenAI } from "@google/genai";
import { toProviderSchema } from "../contracts/turn";

export type ErrorClass =
  | "TRANSIENT_UNAVAILABLE"
  | "TRANSIENT_RATE"
  | "TRANSIENT_NETWORK"
  | "PROVIDER_DEADLINE"
  | "QUOTA_OR_BILLING"
  | "AUTH"
  | "INVALID_REQUEST"
  | "POLICY_BLOCK"
  | "INCOMPLETE" // interaction ended without a full answer (e.g. max_output_tokens incl. thinking); never repaired/continued
  | "MODEL_MISMATCH" // provider reported a different model than requested (only when ModelConfig.requireResolvedModel); never repaired/fallen back
  | "UNKNOWN";

export const FALLBACK_ELIGIBLE: ReadonlySet<ErrorClass> = new Set([
  "TRANSIENT_UNAVAILABLE",
  "TRANSIENT_RATE",
  "TRANSIENT_NETWORK",
  "PROVIDER_DEADLINE",
]);

/**
 * Diagnostics kept for success and failure. null = not reported by the provider (never assumed 0).
 * Never contains prompt, key, headers, thought content/signatures or the continuation token value.
 */
export type ProviderDiag = {
  model: string | null;
  interaction_status: string | null;
  http_status: number | null;
  error_codes: string[] | null;
  input_tokens: number | null;
  output_tokens: number | null;
  thought_tokens: number | null;
  output_present: boolean | null;
  continuation_token_present: boolean | null;
  /** D-68: input tokens served from the provider's prompt cache (OpenAI usage.input_tokens_details.cached_tokens); absent = not reported */
  cached_input_tokens?: number | null;
  /** D-68 review F2: the provider's reason for an incomplete response (OpenAI incomplete_details.reason); absent = not reported */
  incomplete_reason?: string | null;
};
const UNKNOWN_DIAG: ProviderDiag = {
  model: null,
  interaction_status: null,
  http_status: null,
  error_codes: null,
  input_tokens: null,
  output_tokens: null,
  thought_tokens: null,
  output_present: null,
  continuation_token_present: null,
};

export class ProviderError extends Error {
  constructor(
    public cls: ErrorClass,
    message: string,
    public httpStatus: number | null = null,
    public diag: ProviderDiag = { ...UNKNOWN_DIAG, http_status: httpStatus },
  ) {
    super(message);
  }
}

export type ProviderRequest = {
  model: string;
  system: string;
  input: string;
  jsonSchema: unknown;
  maxOutputTokens: number;
  timeoutMs: number;
  /** TA3 observer only: base64 image sent inline next to the text input. Never logged or stored with call records. */
  image?: { mime: string; data: string };
};
export type ProviderResult = {
  text: string;
  inputTokens: number | null;
  outputTokens: number | null;
  thoughtTokens?: number | null;
  diag?: ProviderDiag;
};
export type Provider = (req: ProviderRequest) => Promise<ProviderResult>;

// Explicit thinking level per model (default would be "medium"); max_output_tokens covers thinking + answer.
// gemini-3.5-flash is routed to gemini-3.6-flash by the provider (docs/models/gemini-3.5-flash); 3.6 supports "low".
const THINKING_LEVEL: Record<string, "low"> = { "gemini-3.5-flash": "low", "gemini-3.6-flash": "low", "gemini-3.8-flash": "low" };
export const thinkingLevelFor = (model: string) => THINKING_LEVEL[model] ?? null;

/** Fail-closed: anything not clearly transient is not eligible for fallback. */
export function classifyHttp(status: number, message: string): ErrorClass {
  if (status === 401) return "AUTH";
  if (status === 402) return "QUOTA_OR_BILLING";
  if (status === 403) return /billing|quota|spend/i.test(message) ? "QUOTA_OR_BILLING" : "AUTH";
  if (status === 429)
    // daily caps ("per day") are quota, not a transient rate limit (observed: free tier 20 requests/day)
    return /quota|billing|spend|budget|exhausted|per day|daily/i.test(message) || !/rate|per minute|overload|capacity|try again/i.test(message)
      ? "QUOTA_OR_BILLING"
      : "TRANSIENT_RATE";
  if (status === 408 || status === 504) return "PROVIDER_DEADLINE";
  if (status >= 500 && status <= 503) return "TRANSIENT_UNAVAILABLE";
  if (status >= 400 && status < 500) return "INVALID_REQUEST";
  return "UNKNOWN";
}

/**
 * The structured part of an SDK HTTP error body ({error:{status, details:[{fieldViolations}]}}): the status code
 * string and the violated request fields with their descriptions. Nothing else (no headers, no request echo).
 */
function errorBody(err: unknown): { code: string | null; fields: string[] } {
  const body = (err as { error?: { error?: unknown } })?.error?.error;
  if (!body || typeof body !== "object") return { code: null, fields: [] };
  const b = body as { status?: unknown; details?: unknown };
  const fields = (Array.isArray(b.details) ? b.details : []).flatMap((d) => {
    const v = (d as { fieldViolations?: unknown })?.fieldViolations;
    return Array.isArray(v) ? v.map((x) => `${String((x as { field?: unknown }).field ?? "?")}: ${String((x as { description?: unknown }).description ?? "")}`) : [];
  });
  return { code: typeof b.status === "string" ? b.status : null, fields };
}

function toProviderError(e: unknown, timedOut: boolean): ProviderError {
  if (e instanceof ProviderError) return e;
  const err = e as { status?: unknown; statusCode?: unknown; name?: string; message?: string; cause?: unknown };
  const msg = String(err?.message ?? e);
  const status = typeof err?.status === "number" ? err.status : typeof err?.statusCode === "number" ? err.statusCode : null;
  if (status !== null) {
    const { code, fields } = errorBody(e);
    return new ProviderError(classifyHttp(status, msg), fields.length ? `${msg} | fields: ${fields.join("; ")}` : msg, status,
      { ...UNKNOWN_DIAG, http_status: status, error_codes: code ? [code] : null });
  }
  if (timedOut || /timeout|timed out|abort/i.test(`${err?.name} ${msg}`)) return new ProviderError("PROVIDER_DEADLINE", msg);
  if (/fetch failed|ECONNRESET|ENOTFOUND|ECONNREFUSED|network|connection/i.test(`${err?.name} ${msg} ${String(err?.cause ?? "")}`))
    return new ProviderError("TRANSIENT_NETWORK", msg);
  return new ProviderError("UNKNOWN", msg);
}

// Non-streaming interaction (the overload union also contains a Stream type without `status`).
type Interaction = Extract<Awaited<ReturnType<GoogleGenAI["interactions"]["create"]>>, { status: unknown }>;
type CreateOptions = NonNullable<Parameters<GoogleGenAI["interactions"]["create"]>[1]>;
type CreateInput = Parameters<GoogleGenAI["interactions"]["create"]>[0]["input"];

const num = (v: unknown) => (typeof v === "number" ? v : null);

export function diagnose(it: Interaction): ProviderDiag {
  const i = it as Interaction & { errors?: { code?: string }[]; continuation_token?: string; output_text?: string };
  const u = i.usage;
  return {
    model: typeof i.model === "string" ? i.model : null,
    interaction_status: typeof i.status === "string" ? i.status : null,
    http_status: 200,
    error_codes: Array.isArray(i.errors) ? i.errors.map((x) => String(x.code ?? "unknown")) : null,
    input_tokens: num(u?.total_input_tokens),
    output_tokens: num(u?.total_output_tokens),
    thought_tokens: num(u?.total_thought_tokens),
    output_present: typeof i.output_text === "string" && i.output_text.length > 0,
    continuation_token_present: typeof i.continuation_token === "string" ? true : i.continuation_token === undefined ? false : null,
  };
}

export function geminiProvider(apiKey: string): Provider {
  const client = new GoogleGenAI({ apiKey });
  return async ({ model, system, input, jsonSchema, maxOutputTokens, timeoutMs, image }) => {
    const content: CreateInput = image ? [{ type: "text", text: input }, { type: "image", data: image.data, mime_type: image.mime }] : input;
    const signal = AbortSignal.timeout(timeoutMs);
    const thinking = thinkingLevelFor(model);
    // One call = one HTTP request: SDK retries off; timeout + abort signal bound the call.
    const options: CreateOptions = { retries: { strategy: "none" }, timeout_ms: timeoutMs, fetch_options: { signal } };
    let it: Interaction;
    try {
      it = await client.interactions.create(
        {
          model,
          system_instruction: system,
          input: content,
          response_format: { type: "text", mime_type: "application/json", schema: toProviderSchema(jsonSchema) as Record<string, unknown> },
          store: false,
          generation_config: { max_output_tokens: maxOutputTokens, ...(thinking ? { thinking_level: thinking } : {}) },
        },
        options,
      );
    } catch (e) {
      throw toProviderError(e, signal.aborted);
    }
    const diag = diagnose(it);
    const text = (it as { output_text?: string }).output_text;
    if (diag.interaction_status === "completed" && text) {
      return { text, inputTokens: diag.input_tokens, outputTokens: diag.output_tokens, thoughtTokens: diag.thought_tokens, diag };
    }
    // Fail-closed: no partial output, no continuation, no repair/fallback for incomplete.
    const cls: ErrorClass =
      diag.interaction_status === "incomplete" || diag.interaction_status === "budget_exceeded" ? "INCOMPLETE" : "UNKNOWN";
    throw new ProviderError(cls, `interaction status ${diag.interaction_status ?? "unknown"}${text ? "" : ", tanpa output"}`, 200, diag);
  };
}

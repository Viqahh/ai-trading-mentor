import { GoogleGenAI } from "@google/genai";

export type ErrorClass =
  | "TRANSIENT_UNAVAILABLE"
  | "TRANSIENT_RATE"
  | "TRANSIENT_NETWORK"
  | "PROVIDER_DEADLINE"
  | "QUOTA_OR_BILLING"
  | "AUTH"
  | "INVALID_REQUEST"
  | "POLICY_BLOCK"
  | "UNKNOWN";

export const FALLBACK_ELIGIBLE: ReadonlySet<ErrorClass> = new Set([
  "TRANSIENT_UNAVAILABLE",
  "TRANSIENT_RATE",
  "TRANSIENT_NETWORK",
  "PROVIDER_DEADLINE",
]);

export class ProviderError extends Error {
  constructor(
    public cls: ErrorClass,
    message: string,
    public httpStatus: number | null = null,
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
};
export type ProviderResult = { text: string; inputTokens: number | null; outputTokens: number | null };
export type Provider = (req: ProviderRequest) => Promise<ProviderResult>;

/** Fail-closed: anything not clearly transient is not eligible for fallback. */
export function classifyHttp(status: number, message: string): ErrorClass {
  if (status === 401) return "AUTH";
  if (status === 402) return "QUOTA_OR_BILLING";
  if (status === 403) return /billing|quota|spend/i.test(message) ? "QUOTA_OR_BILLING" : "AUTH";
  if (status === 429)
    return /quota|billing|spend|budget|exhausted/i.test(message) || !/rate|per minute|overload|capacity|try again/i.test(message)
      ? "QUOTA_OR_BILLING"
      : "TRANSIENT_RATE";
  if (status === 408 || status === 504) return "PROVIDER_DEADLINE";
  if (status >= 500 && status <= 503) return "TRANSIENT_UNAVAILABLE";
  if (status >= 400 && status < 500) return "INVALID_REQUEST";
  return "UNKNOWN";
}

function toProviderError(e: unknown, timedOut: boolean): ProviderError {
  if (e instanceof ProviderError) return e;
  const err = e as { status?: unknown; statusCode?: unknown; name?: string; message?: string; cause?: unknown };
  const msg = String(err?.message ?? e);
  const status = typeof err?.status === "number" ? err.status : typeof err?.statusCode === "number" ? err.statusCode : null;
  if (status !== null) return new ProviderError(classifyHttp(status, msg), msg, status);
  if (timedOut || /timeout|timed out|abort/i.test(`${err?.name} ${msg}`)) return new ProviderError("PROVIDER_DEADLINE", msg);
  if (/fetch failed|ECONNRESET|ENOTFOUND|ECONNREFUSED|network|connection/i.test(`${err?.name} ${msg} ${String(err?.cause ?? "")}`))
    return new ProviderError("TRANSIENT_NETWORK", msg);
  return new ProviderError("UNKNOWN", msg);
}

export function geminiProvider(apiKey: string): Provider {
  // SDK retries are on by default (retryOptions.attempts defaults to 5); one call must be one HTTP request.
  const client = new GoogleGenAI({ apiKey, httpOptions: { retryOptions: { attempts: 1 } } });
  return async ({ model, system, input, jsonSchema, maxOutputTokens, timeoutMs }) => {
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      const it = await client.interactions.create(
        {
          model,
          system_instruction: system,
          input,
          response_format: { type: "text", mime_type: "application/json", schema: jsonSchema },
          store: false,
          generation_config: { max_output_tokens: maxOutputTokens },
        } as never,
        {
          maxRetries: 0,
          retries: { strategy: "none" },
          retryOptions: { attempts: 1 },
          timeout: timeoutMs,
          timeout_ms: timeoutMs,
          fetch_options: { signal },
        } as never,
      );
      const res = it as { status?: string; output_text?: string; usage?: { total_input_tokens?: number; total_output_tokens?: number } };
      if (res.status === "budget_exceeded") throw new ProviderError("QUOTA_OR_BILLING", "budget_exceeded");
      if (res.status !== "completed" || !res.output_text)
        // ponytail: blocked/incomplete responses are not distinguished yet; fail-closed (no fallback).
        throw new ProviderError("UNKNOWN", `interaction status ${res.status}`);
      return {
        text: res.output_text,
        inputTokens: res.usage?.total_input_tokens ?? null,
        outputTokens: res.usage?.total_output_tokens ?? null,
      };
    } catch (e) {
      throw toProviderError(e, signal.aborted);
    }
  };
}

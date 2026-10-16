// OpenAI Responses adapter (D-61). Same Provider contract as the Gemini adapter: one call = one HTTP request,
// fail-closed on anything but a completed, non-refused output. Shared types/classification live in ./gemini.
// ponytail: shared provider types stay in gemini.ts; move them to a neutral module if the Gemini adapter is removed.
import OpenAI, { APIConnectionTimeoutError, APIError, APIUserAbortError } from "openai";
import { classifyHttp, ProviderError, type ErrorClass, type Provider, type ProviderDiag, type ProviderRequest } from "./gemini";

export const OPENAI_MODEL = "gpt-6-luna";
/** Explicit (model default is medium); max_output_tokens covers reasoning + visible output. */
export const REASONING_EFFORT = "low";
export const IMAGE_DETAIL = "auto";
export const SCHEMA_NAME = "mentor_output";

// Documented strict Structured Outputs subset (developers.openai.com/api/docs/guides/structured-outputs, "Supported
// schemas"). minLength/maxLength and $schema are not in it: dropped here, still enforced by the backend zod validator.
const STRICT_KEYWORDS = new Set(["type", "properties", "required", "additionalProperties", "enum", "items", "anyOf",
  "minItems", "maxItems", "pattern", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "description"]);

/**
 * zod JSON Schema → strict schema. Nullable stays zod's `anyOf [X, {type:"null"}]` (documented). Fails loudly instead of
 * weakening: every object must be closed (additionalProperties false) with all properties required; root object, no anyOf.
 */
export function toStrictSchema(node: unknown, path = "$"): unknown {
  if (Array.isArray(node)) return node.map((x, i) => toStrictSchema(x, `${path}[${i}]`));
  if (!node || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node)) {
    if (!STRICT_KEYWORDS.has(k)) continue;
    out[k] = k === "properties"
      ? Object.fromEntries(Object.entries(v as object).map(([p, s]) => [p, toStrictSchema(s, `${path}.${p}`)]))
      : k === "enum" || k === "required" ? v : toStrictSchema(v, `${path}.${k}`);
  }
  if (out.type === "object") {
    const keys = Object.keys((out.properties as object) ?? {});
    const req = (out.required as string[] | undefined) ?? [];
    if (out.additionalProperties !== false || keys.some((p) => !req.includes(p)))
      throw new Error(`schema ${path} tidak kompatibel dengan strict: object harus additionalProperties:false dan semua field required`);
  }
  if (path === "$" && (out.type !== "object" || "anyOf" in out)) throw new Error("schema root harus object tanpa anyOf");
  return out;
}

const UNKNOWN: ProviderDiag = { model: null, interaction_status: null, http_status: null, error_codes: null, input_tokens: null,
  output_tokens: null, thought_tokens: null, output_present: null, continuation_token_present: null };
const num = (v: unknown) => (typeof v === "number" ? v : null);

type Response = OpenAI.Responses.Response;
/** output_tokens is the billed total and already includes reasoning; thought_tokens is that reasoning subset (never added again). */
export function diagnose(r: Response): ProviderDiag {
  return {
    model: typeof r.model === "string" ? r.model : null,
    interaction_status: typeof r.status === "string" ? r.status : null,
    http_status: 200,
    error_codes: r.error?.code ? [String(r.error.code)] : null,
    input_tokens: num(r.usage?.input_tokens),
    output_tokens: num(r.usage?.output_tokens),
    thought_tokens: num(r.usage?.output_tokens_details?.reasoning_tokens),
    cached_input_tokens: num(r.usage?.input_tokens_details?.cached_tokens),
    incomplete_reason: typeof r.incomplete_details?.reason === "string" ? r.incomplete_details.reason : null,
    output_present: typeof r.output_text === "string" && r.output_text.length > 0,
    continuation_token_present: null, // not applicable to foreground Responses
  };
}

function toProviderError(e: unknown, timedOut: boolean): ProviderError {
  if (e instanceof ProviderError) return e;
  if (e instanceof APIConnectionTimeoutError || (e instanceof APIUserAbortError && timedOut) || timedOut)
    return new ProviderError("PROVIDER_DEADLINE", e instanceof Error ? e.message : String(e));
  if (e instanceof APIError && typeof e.status === "number") {
    // Body fields only (message/code/type/param); headers and request id are never kept.
    const code = e.code ?? e.type ?? null;
    const msg = `${e.message}${e.param ? ` | param: ${e.param}` : ""}`;
    return new ProviderError(classifyHttp(e.status, msg), msg, e.status, { ...UNKNOWN, http_status: e.status, error_codes: code ? [String(code)] : null });
  }
  const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  if (/fetch failed|ECONNRESET|ENOTFOUND|ECONNREFUSED|network|connection/i.test(msg)) return new ProviderError("TRANSIENT_NETWORK", msg);
  return new ProviderError("UNKNOWN", msg);
}

type Req = Pick<ProviderRequest, "model" | "system" | "input" | "jsonSchema" | "image">;
/**
 * The input part of a Responses request (model, instructions, input text/image/detail, strict text.format, reasoning).
 * Generation and the official input-token count both send exactly this, so the counted input is the generated input.
 */
type InputPayload = Pick<OpenAI.Responses.ResponseCreateParamsNonStreaming, "model" | "instructions" | "input" | "text" | "reasoning">;
export function inputPayload({ model, system, input, jsonSchema, image }: Req): InputPayload {
  return {
    model,
    instructions: system,
    input: [{ role: "user", content: [
      { type: "input_text", text: input },
      ...(image ? [{ type: "input_image" as const, image_url: `data:${image.mime};base64,${image.data}`, detail: IMAGE_DETAIL } as const] : []),
    ] }],
    text: { format: { type: "json_schema", name: SCHEMA_NAME, schema: toStrictSchema(jsonSchema) as Record<string, unknown>, strict: true } },
    reasoning: { effort: REASONING_EFFORT },
  };
}

export function openaiProvider(apiKey: string): Provider {
  const client = new OpenAI({ apiKey, maxRetries: 0 }); // server-only key; SDK retries off: one call = one HTTP request
  return async (req) => {
    const signal = AbortSignal.timeout(req.timeoutMs);
    let r: Response;
    try {
      r = await client.responses.create({ ...inputPayload(req), max_output_tokens: req.maxOutputTokens, store: false },
        { signal, timeout: req.timeoutMs, maxRetries: 0 });
    } catch (e) {
      throw toProviderError(e, signal.aborted);
    }
    const diag = diagnose(r);
    const refusal = r.output?.some((o) => o.type === "message" && o.content.some((c) => c.type === "refusal"));
    if (diag.interaction_status === "completed" && !refusal && diag.output_present)
      return { text: r.output_text, inputTokens: diag.input_tokens, outputTokens: diag.output_tokens, thoughtTokens: diag.thought_tokens, diag };
    // Fail-closed: refusal, incomplete or anything else is never partial output, never repaired.
    const cls: ErrorClass = refusal ? "POLICY_BLOCK" : diag.interaction_status === "incomplete" ? "INCOMPLETE" : "UNKNOWN";
    const reason = r.incomplete_details?.reason ? ` (${r.incomplete_details.reason})` : "";
    throw new ProviderError(cls, refusal ? "model menolak (refusal)" : `response status ${diag.interaction_status ?? "unknown"}${reason}${diag.output_present ? "" : ", tanpa output"}`, 200, diag);
  };
}

/** Exact input tokens of a request, from the official count endpoint; anything else throws (never an estimate). */
export type InputCounter = (req: Req, timeoutMs: number) => Promise<number>;
/** POST /v1/responses/input_tokens (developers.openai.com/api/docs/guides/token-counting), one HTTP request, no SDK retry. */
export function openaiInputCounter(apiKey: string): InputCounter {
  const client = new OpenAI({ apiKey, maxRetries: 0 });
  return async (req, timeoutMs) => {
    const signal = AbortSignal.timeout(timeoutMs);
    let r: { input_tokens?: unknown; object?: unknown };
    try {
      r = await client.responses.inputTokens.count(inputPayload(req), { signal, timeout: timeoutMs, maxRetries: 0 });
    } catch (e) {
      throw toProviderError(e, signal.aborted);
    }
    if (r?.object !== "response.input_tokens" || !Number.isInteger(r.input_tokens) || (r.input_tokens as number) <= 0)
      throw new ProviderError("UNKNOWN", "hitungan input token tidak valid", 200);
    return r.input_tokens as number;
  };
}

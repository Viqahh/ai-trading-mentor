// OpenAI Responses adapter (D-61). Same Provider contract as the Gemini adapter: one call = one HTTP request,
// fail-closed on anything but a completed, non-refused output. Shared types/classification live in ./gemini.
// ponytail: shared provider types stay in gemini.ts; move them to a neutral module if the Gemini adapter is removed.
import OpenAI, { APIConnectionTimeoutError, APIError, APIUserAbortError } from "openai";
import { classifyHttp, ProviderError, type ErrorClass, type Provider, type ProviderDiag } from "./gemini";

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

// ---------------------------------------------------------------- input token upper bound (D-61 audit finding 2)
// Text: byte-level BPE tokens are ≥ 1 UTF-8 byte each, so tokens ≤ bytes of instructions + input + the strict schema
// actually sent, plus a fixed allowance for message/structured-output framing that is not in our bytes.
// Image (`detail: auto`): gpt-6-luna is not in the official sizing table. For gpt-6-astra and gpt-5.6-* the docs state auto
// = original (dimensions preserved, no downscale); patches = ceil(w/32)·ceil(h/32) and > 30,000 patches is rejected by the
// API. The bound takes that undownscaled patch count times the largest documented multiplier (2.46), which also covers
// models where auto = high (≤ 2,500 patches). ponytail: loose by design (bytes ≈ 3–4× tokens); tighten only with an
// official tokenizer/sizing statement for gpt-6-luna.
export const FRAMING_TOKENS = 1_000;
export const PATCH_PX = 32;
export const MAX_PATCHES = 30_000;
export const MAX_IMAGE_MULTIPLIER = 2.46;
/** null when the request is not covered (image without known dimensions, or over the API patch limit). */
export function inputTokenBound(req: { system: string; input: string; jsonSchema: unknown }, image: { width: number; height: number } | null | "none"): number | null {
  const text = Buffer.byteLength(req.system) + Buffer.byteLength(req.input) + Buffer.byteLength(JSON.stringify(toStrictSchema(req.jsonSchema))) + FRAMING_TOKENS;
  if (image === "none") return text;
  if (!image || !(image.width > 0) || !(image.height > 0)) return null;
  const patches = Math.ceil(image.width / PATCH_PX) * Math.ceil(image.height / PATCH_PX);
  return patches > MAX_PATCHES ? null : text + Math.ceil(patches * MAX_IMAGE_MULTIPLIER);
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

export function openaiProvider(apiKey: string): Provider {
  const client = new OpenAI({ apiKey, maxRetries: 0 }); // server-only key; SDK retries off: one call = one HTTP request
  return async ({ model, system, input, jsonSchema, maxOutputTokens, timeoutMs, image }) => {
    const signal = AbortSignal.timeout(timeoutMs);
    let r: Response;
    try {
      r = await client.responses.create(
        {
          model,
          instructions: system,
          input: [{ role: "user", content: [
            { type: "input_text", text: input },
            ...(image ? [{ type: "input_image" as const, image_url: `data:${image.mime};base64,${image.data}`, detail: IMAGE_DETAIL } as const] : []),
          ] }],
          text: { format: { type: "json_schema", name: SCHEMA_NAME, schema: toStrictSchema(jsonSchema) as Record<string, unknown>, strict: true } },
          reasoning: { effort: REASONING_EFFORT },
          max_output_tokens: maxOutputTokens,
          store: false,
        },
        { signal, timeout: timeoutMs, maxRetries: 0 },
      );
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

import type { ErrorCode } from "../contracts/errors";
import { FALLBACK_ELIGIBLE, ProviderError, type ErrorClass, type Provider, type ProviderDiag } from "../providers/gemini";

export type ModelConfig = {
  primaryModel: string;
  fallbackModel: string | null;
  fallbackEnabled: boolean;
  attemptDeadlineMs: number; // whole attempt, all calls
  primaryTimeoutMs: number; // < deadline so a second call still fits
  minSecondCallMs: number; // no repair/fallback with less time left
  maxOutputTokens: number;
  /** Eval only: a response whose provider-reported model differs from the request ends the attempt (null model is not a mismatch). */
  requireResolvedModel?: boolean;
  /**
   * Synthetic evals only, opt-in (runner flag EVAL_CAPTURE_INVALID=1; loadConfig never sets it): keep the INVALID output,
   * sanitized and bounded, for diagnosis. Production and tester turns never store it; never shown in errors.
   */
  captureInvalidOutput?: boolean;
};

export type CallRecord = {
  purpose: "PRIMARY" | "REPAIR" | "FALLBACK";
  stage?: "OBSERVER" | "TUTOR"; // image turns only
  model: string;
  outcome: "OK" | "INVALID" | "ERROR";
  error_class: ErrorClass | null;
  latency_ms: number;
  input_tokens: number | null; // null = unknown, never assumed 0
  output_tokens: number | null;
  thought_tokens: number | null;
  diag: ProviderDiag | null;
  /** Failed calls only: the provider's reason, sanitized and bounded (see safeErrorDetail). Never shown to users. */
  error_detail: string | null;
  /** INVALID calls only: semantic validator errors, sanitized and bounded (never the raw output). Internal; never shown to users. */
  validation_errors: string[] | null;
  /** INVALID calls only, and only with captureInvalidOutput: the output, sanitized and ≤ INVALID_OUTPUT_MAX chars. */
  invalid_output?: string;
};

const DETAIL_MAX = 400;
/**
 * Provider error text that is safe to keep for diagnosis: keys/tokens/credentials and long opaque blobs
 * (base64 image data, tokens) are redacted, whitespace collapsed, length bounded.
 */
/** At most 10 validator errors of ≤ 200 chars each, through the same sanitizer as provider errors. */
export const boundValidationErrors = (errors: string[]) => errors.slice(0, 10).map((e) => safeErrorDetail(e).slice(0, 200));

export const INVALID_OUTPUT_MAX = 4_000;
export const boundInvalidOutput = (text: string) => redact(text).slice(0, INVALID_OUTPUT_MAX);

export function safeErrorDetail(message: string): string {
  return redact(message).slice(0, DETAIL_MAX);
}
function redact(message: string): string {
  return message
    .replace(/AIza[0-9A-Za-z_-]{8,}/g, "[redacted-key]")
    .replace(/\bsk-[A-Za-z0-9_-]{8,}/g, "[redacted-key]") // OpenAI keys (sk-, sk-proj-)
    .replace(/\bbearer\s+[^\s,;&"']+/gi, "Bearer [redacted]")
    .replace(/\b(x-goog-api-key|api[_-]?key|key|token|access_token|authorization|bearer)(\s*[=:]\s*|\s+)("?)[^\s,;&"']+/gi, "$1=[redacted]")
    .replace(/[A-Za-z0-9+/_-]{40,}={0,2}/g, "[redacted-data]")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Shared per-attempt budget for image turns (TA3 §5.2): one absolute deadline and one call count for observer
 * and tutor together, at most one repair. Mutated by each generate() call. Text/TA2 turns pass none and keep
 * their own 30 s / 2-call attempt.
 */
export type Budget = { deadline: number; callsLeft: number; repairsLeft: number; started: boolean };
export const newImageBudget = (now: number, ms = 60_000): Budget => ({ deadline: now + ms, callsLeft: 3, repairsLeft: 1, started: false });

type Check<T> = (text: string) => { ok: true; outcome: T } | { ok: false; errors: string[] };

export type GenerateResult<T> =
  | { ok: true; outcome: T; calls: CallRecord[]; modelUsed: string; modelResolved: string | null; fallbackReason: ErrorClass | null }
  | { ok: false; code: ErrorCode; retryable: boolean; message: string; calls: CallRecord[]; modelUsed: string | null; modelResolved: string | null; fallbackReason: ErrorClass | null };

export const MAX_CALLS = 2;

function errorFor(cls: ErrorClass): { code: ErrorCode; retryable: boolean } {
  if (cls === "PROVIDER_DEADLINE") return { code: "PROVIDER_TIMEOUT", retryable: true };
  if (FALLBACK_ELIGIBLE.has(cls)) return { code: "PROVIDER_UNAVAILABLE", retryable: true };
  if (cls === "POLICY_BLOCK" || cls === "INCOMPLETE") return { code: "OUTPUT_INVALID", retryable: false };
  return { code: "PROVIDER_UNAVAILABLE", retryable: false }; // AUTH, QUOTA_OR_BILLING, INVALID_REQUEST, UNKNOWN
}

/**
 * At most two provider calls per attempt: primary + (repair XOR fallback).
 * Same frozen input/schema/validator for fallback; repair appends the validation errors.
 */
export async function generate<T>(
  provider: Provider,
  cfg: ModelConfig,
  req: { system: string; input: string; jsonSchema: unknown; image?: { mime: string; data: string }; budget?: Budget },
  check: Check<T>,
  now: () => number = Date.now,
): Promise<GenerateResult<T>> {
  const b = req.budget;
  const deadline = b?.deadline ?? now() + cfg.attemptDeadlineMs;
  const calls: CallRecord[] = [];
  let fallbackReason: ErrorClass | null = null;

  const call = async (purpose: CallRecord["purpose"], model: string, input: string, timeoutMs: number) => {
    const t0 = now();
    try {
      const r = await provider({ model, system: req.system, input, jsonSchema: req.jsonSchema, maxOutputTokens: cfg.maxOutputTokens, timeoutMs, ...(req.image ? { image: req.image } : {}) });
      const actual = r.diag?.model ?? null;
      const mismatch = cfg.requireResolvedModel && actual !== null && actual !== model;
      const rec: CallRecord = {
        purpose,
        model,
        outcome: mismatch ? "ERROR" : "OK",
        error_class: mismatch ? "MODEL_MISMATCH" : null,
        latency_ms: now() - t0,
        input_tokens: r.inputTokens,
        output_tokens: r.outputTokens,
        thought_tokens: r.thoughtTokens ?? r.diag?.thought_tokens ?? null,
        diag: r.diag ?? null,
        error_detail: mismatch ? `model diminta ${model}, provider melaporkan ${actual}` : null,
        validation_errors: null,
      };
      calls.push(rec);
      // Checked per response, before any repair/fallback is allowed; diagnostics and usage stay on the record.
      if (mismatch) return { ok: false as const, cls: "MODEL_MISMATCH" as const, message: `model diminta ${model}, provider melaporkan ${actual}` };
      return { ok: true as const, text: r.text, rec };
    } catch (e) {
      const cls = e instanceof ProviderError ? e.cls : "UNKNOWN";
      const diag = e instanceof ProviderError ? e.diag : null;
      // usage on failure is kept when the provider reported it (e.g. incomplete), else unknown (null)
      calls.push({
        purpose,
        model,
        outcome: "ERROR",
        error_class: cls,
        latency_ms: now() - t0,
        input_tokens: diag?.input_tokens ?? null,
        output_tokens: diag?.output_tokens ?? null,
        thought_tokens: diag?.thought_tokens ?? null,
        diag,
        error_detail: safeErrorDetail(e instanceof Error ? e.message : String(e)),
        validation_errors: null,
      });
      return { ok: false as const, cls, message: safeErrorDetail(e instanceof Error ? e.message : String(e)) }; // reports/logs only ever see the sanitized text
    }
  };
  const remaining = () => deadline - now();
  /** With a shared budget: a call needs calls left, a repair needs the repair left, and any call after the attempt's first needs ≥ minSecondCallMs. */
  const take = (repair: boolean) => {
    if (!b) return true;
    if (b.callsLeft <= 0 || (repair && b.repairsLeft <= 0) || remaining() <= 0 || (b.started && remaining() < cfg.minSecondCallMs)) return false;
    b.callsLeft--;
    if (repair) b.repairsLeft--;
    b.started = true;
    return true;
  };
  const timeout = () => (b ? Math.min(cfg.primaryTimeoutMs, remaining()) : remaining()); // per-call cap only with a budget
  // modelUsed = model requested; modelResolved = model the provider reported for the last output (null = unknown/no output).
  const resolved = () => {
    const last = calls.at(-1);
    return last && (last.outcome !== "ERROR" || last.error_class === "MODEL_MISMATCH") ? (last.diag?.model ?? null) : null;
  };
  const fail = (code: ErrorCode, retryable: boolean, message: string, modelUsed: string | null) =>
    ({ ok: false as const, code, retryable, message, calls, modelUsed, modelResolved: resolved(), fallbackReason });

  if (!take(false)) return fail("PROVIDER_TIMEOUT", true, "Sisa waktu/call attempt tidak cukup; provider tidak dipanggil.", null);
  const first = await call("PRIMARY", cfg.primaryModel, req.input, Math.min(cfg.primaryTimeoutMs, remaining()));
  if (!first.ok) {
    const canFallback =
      cfg.fallbackEnabled && cfg.fallbackModel && FALLBACK_ELIGIBLE.has(first.cls) && remaining() >= cfg.minSecondCallMs && take(true);
    if (!canFallback) {
      const { code, retryable } = errorFor(first.cls);
      return fail(code, retryable, first.message, null);
    }
    fallbackReason = first.cls;
    const second = await call("FALLBACK", cfg.fallbackModel!, req.input, timeout());
    if (!second.ok) {
      const { code, retryable } = errorFor(second.cls);
      return fail(code, retryable, second.message, null);
    }
    const c = check(second.text);
    if (c.ok) return { ok: true, outcome: c.outcome, calls, modelUsed: cfg.fallbackModel!, modelResolved: resolved(), fallbackReason };
    second.rec.outcome = "INVALID";
    second.rec.validation_errors = boundValidationErrors(c.errors);
    if (cfg.captureInvalidOutput) second.rec.invalid_output = boundInvalidOutput(second.text);
    return fail("OUTPUT_INVALID", true, c.errors.join("; "), cfg.fallbackModel); // budget used: no repair after fallback
  }

  const c1 = check(first.text);
  if (c1.ok) return { ok: true, outcome: c1.outcome, calls, modelUsed: cfg.primaryModel, modelResolved: resolved(), fallbackReason };
  first.rec.outcome = "INVALID";
  first.rec.validation_errors = boundValidationErrors(c1.errors);
  if (cfg.captureInvalidOutput) first.rec.invalid_output = boundInvalidOutput(first.text);
  if (remaining() < cfg.minSecondCallMs || !take(true)) return fail("OUTPUT_INVALID", true, c1.errors.join("; "), cfg.primaryModel);

  const repairInput = `${req.input}\n\nOUTPUT SEBELUMNYA TIDAK VALID. Perbaiki dan kembalikan JSON lengkap. Kesalahan:\n- ${c1.errors.join("\n- ")}`;
  const second = await call("REPAIR", cfg.primaryModel, repairInput, timeout());
  if (!second.ok) {
    const { code, retryable } = errorFor(second.cls);
    return fail(code, retryable, second.message, cfg.primaryModel);
  }
  const c2 = check(second.text);
  if (c2.ok) return { ok: true, outcome: c2.outcome, calls, modelUsed: cfg.primaryModel, modelResolved: resolved(), fallbackReason };
  second.rec.outcome = "INVALID";
  second.rec.validation_errors = boundValidationErrors(c2.errors);
  if (cfg.captureInvalidOutput) second.rec.invalid_output = boundInvalidOutput(second.text);
  return fail("OUTPUT_INVALID", true, c2.errors.join("; "), cfg.primaryModel);
}

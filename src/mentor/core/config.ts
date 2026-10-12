import { MentorError } from "../contracts/errors";
import type { Provider } from "../providers/gemini";
import { openaiProvider, REASONING_EFFORT } from "../providers/openai";
import { testDoubleProvider } from "../providers/test-double";
import type { ModelConfig } from "./generate";

export type MentorConfig = ModelConfig & { observerModel: string; apiKey: string | null; useTestProvider: boolean; dailyTurnLimit: number; imageEnabled: boolean; dailyImageLimit: number };

export function loadConfig(env: Record<string, string | undefined> = process.env): MentorConfig {
  const primaryModel = env.MENTOR_PRIMARY_MODEL || "gpt-6-luna"; // D-61: OpenAI Responses for every role
  // Image-reading role (TA3 observer); tutor and text keep primaryModel. Same OpenAI adapter for both (D-61).
  const observerModel = env.MENTOR_OBSERVER_MODEL || primaryModel;
  const fallbackModel = env.MENTOR_FALLBACK_MODEL || null;
  // Enable only after the fallback model passed capability check + critical evals (TA1 §5.6).
  const fallbackEnabled = env.MENTOR_FALLBACK_ENABLED === "true";
  if (fallbackEnabled && !fallbackModel)
    throw new MentorError("PROVIDER_UNCONFIGURED", "MENTOR_FALLBACK_ENABLED=true tetapi MENTOR_FALLBACK_MODEL kosong.");
  // max_output_tokens includes reasoning tokens. Default 2400 = text/tutor candidate cap (D-61), not yet verified on OpenAI.
  const maxOutputTokens = env.MENTOR_MAX_OUTPUT_TOKENS ? Number(env.MENTOR_MAX_OUTPUT_TOKENS) : 2_400;
  if (!Number.isInteger(maxOutputTokens) || maxOutputTokens < 256 || maxOutputTokens > 8_192)
    throw new MentorError("PROVIDER_UNCONFIGURED", "MENTOR_MAX_OUTPUT_TOKENS harus bilangan bulat 256–8192.");
  // Fail closed instead of sending a Gemini model name to OpenAI (e.g. a stale MENTOR_PRIMARY_MODEL in .env.local).
  if (!(env.MENTOR_TEST_PROVIDER === "1" && env.NODE_ENV !== "production") && [primaryModel, observerModel, fallbackModel].some((m) => m?.startsWith("gemini-")))
    throw new MentorError("PROVIDER_UNCONFIGURED", "Model Gemini tidak berlaku untuk provider OpenAI (D-61); set MENTOR_PRIMARY_MODEL=gpt-6-luna.");
  if (fallbackEnabled && fallbackModel === primaryModel)
    throw new MentorError("PROVIDER_UNCONFIGURED", "MENTOR_FALLBACK_MODEL tidak boleh sama dengan primary model.");
  return {
    apiKey: env.OPENAI_API_KEY || null, // server-only; never NEXT_PUBLIC_*
    // Deterministic double for automated tests only; never in production builds.
    useTestProvider: env.MENTOR_TEST_PROVIDER === "1" && env.NODE_ENV !== "production",
    dailyTurnLimit: Number(env.MENTOR_DAILY_TURN_LIMIT) || 30,
    imageEnabled: env.MENTOR_IMAGE_ENABLED === "true", // TA3; default off
    dailyImageLimit: Number(env.MENTOR_DAILY_IMAGE_LIMIT) || 10, // candidate (TA3 §3.1)
    primaryModel,
    observerModel,
    fallbackModel,
    fallbackEnabled,
    attemptDeadlineMs: 30_000,
    primaryTimeoutMs: 20_000,
    minSecondCallMs: 8_000,
    maxOutputTokens,
  };
}

/** null = no provider configured → PROVIDER_UNCONFIGURED, never a fake answer. */
export function getProvider(cfg: MentorConfig): Provider | null {
  if (cfg.useTestProvider) return testDoubleProvider;
  return cfg.apiKey ? openaiProvider(cfg.apiKey) : null;
}

/**
 * What a turn's output depends on besides prompt/knowledge/schema versions. Bound to the turn at claim; a retry under
 * another provider/model/config is refused (VERSION_CHANGED), so an old Gemini turn is never re-run on OpenAI.
 */
export const providerIdentity = (cfg: MentorConfig) => ({
  provider: cfg.useTestProvider ? "test-double" : "openai",
  model: cfg.primaryModel,
  reasoning_effort: REASONING_EFFORT,
  max_output_tokens: cfg.maxOutputTokens,
  fallback_model: cfg.fallbackEnabled ? cfg.fallbackModel : null,
});

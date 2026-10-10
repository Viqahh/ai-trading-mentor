import { MentorError } from "../contracts/errors";
import { geminiProvider, type Provider } from "../providers/gemini";
import { testDoubleProvider } from "../providers/test-double";
import type { ModelConfig } from "./generate";

export type MentorConfig = ModelConfig & { apiKey: string | null; useTestProvider: boolean; dailyTurnLimit: number; imageEnabled: boolean; dailyImageLimit: number };

export function loadConfig(env: Record<string, string | undefined> = process.env): MentorConfig {
  const primaryModel = env.MENTOR_PRIMARY_MODEL || "gemini-3.8-flash";
  const fallbackModel = env.MENTOR_FALLBACK_MODEL || null;
  // Enable only after the fallback model passed capability check + critical evals (TA1 §5.6).
  const fallbackEnabled = env.MENTOR_FALLBACK_ENABLED === "true";
  if (fallbackEnabled && !fallbackModel)
    throw new MentorError("PROVIDER_UNCONFIGURED", "MENTOR_FALLBACK_ENABLED=true tetapi MENTOR_FALLBACK_MODEL kosong.");
  // max_output_tokens includes thinking tokens. Default 1200; 2400 is an eval candidate (D-36), not yet verified.
  const maxOutputTokens = env.MENTOR_MAX_OUTPUT_TOKENS ? Number(env.MENTOR_MAX_OUTPUT_TOKENS) : 1_200;
  if (!Number.isInteger(maxOutputTokens) || maxOutputTokens < 256 || maxOutputTokens > 8_192)
    throw new MentorError("PROVIDER_UNCONFIGURED", "MENTOR_MAX_OUTPUT_TOKENS harus bilangan bulat 256–8192.");
  if (fallbackEnabled && fallbackModel === primaryModel)
    throw new MentorError("PROVIDER_UNCONFIGURED", "MENTOR_FALLBACK_MODEL tidak boleh sama dengan primary model.");
  return {
    apiKey: env.GEMINI_API_KEY || null,
    // Deterministic double for automated tests only; never in production builds.
    useTestProvider: env.MENTOR_TEST_PROVIDER === "1" && env.NODE_ENV !== "production",
    dailyTurnLimit: Number(env.MENTOR_DAILY_TURN_LIMIT) || 30,
    imageEnabled: env.MENTOR_IMAGE_ENABLED === "true", // TA3; default off
    dailyImageLimit: Number(env.MENTOR_DAILY_IMAGE_LIMIT) || 10, // candidate (TA3 §3.1)
    primaryModel,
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
  return cfg.apiKey ? geminiProvider(cfg.apiKey) : null;
}

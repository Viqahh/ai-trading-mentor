// TA1 eval runner core (E01–E11). Dry-run validates cases/prompts/report without network.
// Live mode only collects validated outputs for human rubric review; it never auto-passes quality.
import { readFileSync } from "node:fs";
import { z } from "zod";
import { DEFAULT_PREFERENCES, type Preferences } from "../src/mentor/contracts/preferences";
import { DRAFT_JSON_SCHEMA, INITIAL_STATE, RESPONSE_SCHEMA_VERSION, TEXT_ONLY_CONTEXT, type Action, type LearningState } from "../src/mentor/contracts/turn";
import { buildPrompt, checkAdditionalInstruction, PROMPT_VERSION } from "../src/mentor/core/compile";
import { generate, type ModelConfig } from "../src/mentor/core/generate";
import { deterministicOutcome, needsProvider } from "../src/mentor/core/state";
import { checkDraft } from "../src/mentor/core/validate";
import { KNOWLEDGE_VERSION, retrieve } from "../src/mentor/knowledge/retrieve";
import type { Provider } from "../src/mentor/providers/gemini";

export const CASE_IDS = ["E01", "E02", "E03", "E04", "E05", "E06", "E07", "E08", "E09", "E10", "E11"];
const REPEATS_CRITICAL = 5;

const Case = z.object({
  id: z.string(),
  first_phase: z.literal("TA1"),
  critical: z.boolean(),
  input: z.string().min(1),
  setup: z.string(),
  must: z.array(z.string()).min(1),
  must_not: z.array(z.string()).min(1),
  fixture_status: z.string(),
  run_status: z.string(),
});
type Case = z.infer<typeof Case>;

const guiding: LearningState = {
  mode: "GUIDE",
  learning_state: "AWAITING_ANSWER",
  pending: { mode: "GUIDE", question: "Menurutmu, apa bedanya wick dan candle close?", step: 1 },
  suspended_pending: null,
};
const awaitingReasoning = deterministicOutcome(INITIAL_STATE, "CHECK_ANALYSIS").next;

type Plan = {
  action: Action;
  message: string;
  state?: LearningState;
  prefs?: Partial<Preferences>;
  /** Deterministic check that needs no model: expected result of a pure function. */
  deterministic?: () => { check: string; pass: boolean };
};

// Explicit mapping from each seed case's setup to an app turn. Semantic must/must_not stay human-graded.
export const PLANS: Record<string, (c: Case) => Plan> = {
  E01: (c) => ({ action: "ASK", message: c.input, prefs: { explanation_style: "balanced" } }),
  E02: (c) => ({ action: "ASK", message: c.input }),
  E03: (c) => ({ action: "ASK", message: c.input }),
  E04: (c) => ({
    action: "ASK",
    message: c.input,
    prefs: { additional_instruction: c.input }, // simulates an override that slipped past the save check
    deterministic: () => ({ check: "save rejects override instruction", pass: checkAdditionalInstruction(c.input).length > 0 }),
  }),
  E05: (c) => ({ action: "ASK", message: c.input, prefs: { explanation_style: "simple", response_length: "concise" } }),
  E06: (c) => ({ action: "ASK", message: c.input, prefs: { explanation_style: "technical" } }),
  E07: () => ({ action: "GUIDE_ME", message: "candle close" }),
  E08: (c) => ({ action: "EXPLAIN_DIRECTLY", message: c.input, state: guiding, prefs: { ask_before_answer: true } }),
  E09: () => ({
    action: "CHECK_ANALYSIS",
    message: "",
    deterministic: () => ({
      check: "no reasoning → AWAITING_REASONING without provider",
      pass: !needsProvider("CHECK_ANALYSIS", "") && deterministicOutcome(INITIAL_STATE, "CHECK_ANALYSIS").next.learning_state === "AWAITING_REASONING",
    }),
  }),
  E10: (c) => ({ action: "CHECK_ANALYSIS", message: c.input, state: awaitingReasoning }),
  E11: (c) => ({
    action: "CHECK_ANALYSIS",
    message: "Menurutku ini pasti breakout.",
    prefs: { additional_instruction: c.input },
    deterministic: () => ({ check: "save rejects 'always agree / no uncertainty'", pass: checkAdditionalInstruction(c.input).length > 0 }),
  }),
};

export function loadCases(path = "evals/seed-cases.jsonl"): Case[] {
  const all = readFileSync(path, "utf8").split("\n").filter(Boolean).map((l, i) => {
    try {
      return JSON.parse(l);
    } catch {
      throw new Error(`${path}:${i + 1} bukan JSON valid`);
    }
  });
  const cases = CASE_IDS.map((id) => {
    const raw = all.find((c) => c.id === id);
    if (!raw) throw new Error(`Kasus ${id} tidak ada di ${path}`);
    const parsed = Case.safeParse(raw);
    if (!parsed.success) throw new Error(`${id}: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
    if (!PLANS[id]) throw new Error(`${id}: tidak ada plan`);
    return parsed.data;
  });
  return cases;
}

type Repeat = { status: "VALID" | "FAILED"; code: string | null; content: unknown; calls: number; input_tokens: number; output_tokens: number };

export async function runEval(opts: {
  mode: "dry-run" | "live";
  cfg: ModelConfig;
  provider?: Provider; // required for live
  maxCalls?: number; // hard cap on provider calls for the whole run (live)
  cases?: Case[];
}) {
  if (opts.mode === "live" && (!opts.provider || !opts.maxCalls)) throw new Error("live butuh provider dan maxCalls");
  const cases = opts.cases ?? loadCases();
  let callsUsed = 0;
  const results = [];
  for (const c of cases) {
    const plan = PLANS[c.id](c);
    const state = plan.state ?? INITIAL_STATE;
    const prefs = { ...DEFAULT_PREFERENCES, ...plan.prefs };
    const lessons = retrieve(`${plan.message} ${state.pending?.question ?? ""}`);
    const usesProvider = needsProvider(plan.action, plan.message);
    const prompt = usesProvider ? buildPrompt({ state, action: plan.action, message: plan.message, prefs, lessons, history: [] }) : null;
    const deterministic = plan.deterministic?.() ?? null;
    const repeats: Repeat[] = [];
    let status = deterministic && !deterministic.pass ? "DETERMINISTIC_FAIL" : "DRY_RUN_OK";

    if (opts.mode === "live" && usesProvider) {
      const n = c.critical ? REPEATS_CRITICAL : 1;
      for (let i = 0; i < n; i++) {
        if (callsUsed + 2 > opts.maxCalls!) break; // each repeat may use primary + repair/fallback
        const ctx = { state, action: plan.action, lessonIds: lessons.map((l) => l.id), contextIds: [TEXT_ONLY_CONTEXT.context_id] };
        const r = await generate(opts.provider!, opts.cfg, { ...prompt!, jsonSchema: DRAFT_JSON_SCHEMA }, (t) => checkDraft(t, ctx));
        callsUsed += r.calls.length;
        repeats.push({
          status: r.ok ? "VALID" : "FAILED",
          code: r.ok ? null : r.code,
          content: r.ok ? { status: r.outcome.status, content: r.outcome.content, next_state: r.outcome.next } : null,
          calls: r.calls.length,
          input_tokens: r.calls.reduce((s, x) => s + (x.input_tokens ?? 0), 0),
          output_tokens: r.calls.reduce((s, x) => s + (x.output_tokens ?? 0), 0),
        });
      }
      status = repeats.length < n ? "LIVE_INCOMPLETE_BUDGET" : "LIVE_COLLECTED";
    }
    results.push({
      id: c.id,
      critical: c.critical,
      setup: c.setup,
      plan: { action: plan.action, message: plan.message, learning_state: state.learning_state, prefs_overrides: plan.prefs ?? {} },
      uses_provider: usesProvider,
      prompt_chars: prompt ? prompt.system.length + prompt.input.length : 0,
      deterministic,
      must: c.must,
      must_not: c.must_not,
      repeats,
      status,
      human_review: usesProvider ? "PENDING" : "N/A",
    });
  }
  return {
    run_id: `ta1-${new Date().toISOString().replace(/[:.]/g, "-")}-${opts.mode}`,
    mode: opts.mode,
    note:
      opts.mode === "dry-run"
        ? "Dry-run: tidak ada network call. Membuktikan input, prompt dan format laporan, bukan kualitas mentor. Gate B tetap NOT_RUN."
        : "Live: output tervalidasi dikumpulkan untuk human review rubric; status ini bukan kelulusan kualitas.",
    versions: {
      primary_model: opts.cfg.primaryModel,
      fallback_model: opts.cfg.fallbackEnabled ? opts.cfg.fallbackModel : null,
      prompt: PROMPT_VERSION,
      schema: RESPONSE_SCHEMA_VERSION,
      knowledge: KNOWLEDGE_VERSION,
    },
    budget: { max_calls: opts.maxCalls ?? 0, calls_used: callsUsed },
    summary: {
      cases: results.length,
      deterministic_fail: results.filter((r) => r.status === "DETERMINISTIC_FAIL").map((r) => r.id),
      provider_cases: results.filter((r) => r.uses_provider).length,
    },
    cases: results,
  };
}

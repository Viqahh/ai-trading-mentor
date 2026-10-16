// `npm run eval:ta1`            → dry-run (no network): report + human review sheet in evals/runs/
// `npm run eval:ta1:preflight`  → OpenAI live prerequisites, remaining approved requests/USD (no network, no secret values)
// `EVAL_MODE=live EVAL_CASES=E01 EVAL_REPEATS=1 EVAL_MAX_CALLS=2 MENTOR_PRIMARY_MODEL=gpt-6-luna ...` → only when preflight
//   is ready. Every request is appended to evals/openai-usage.jsonl before it is sent (approval caps are totals across runs).
//   The Gemini approval/ledger (evals/gate-b-*.json) is archive only (D-61) and is never written here.
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { loadConfig } from "../src/mentor/core/config";
import { openaiInputCounter, openaiProvider } from "../src/mentor/providers/openai";
import { budgetedProvider, OPENAI_USAGE_PATH } from "./openai-budget";
import { RESPONSE_SCHEMA_VERSION } from "../src/mentor/contracts/turn";
import { PROMPT_VERSION } from "../src/mentor/core/compile";
import { KNOWLEDGE_VERSION } from "../src/mentor/knowledge/retrieve";
import { REASONING_EFFORT } from "../src/mentor/providers/openai";
import { CONVERSATION_HOLDOUT_IDS, CONVERSATION_HOLDOUT_PATH, CONVERSATION_IDS, CONVERSATION_PATH, HOLDOUT_IDS, HOLDOUT_PATH, loadCases, preflight, reviewSheet, runEval } from "./ta1";

it("TA1 Gate B eval", { timeout: 60 * 60_000 }, async () => {
  try {
    process.loadEnvFile(".env.local"); // shell values win: loadEnvFile never overrides variables already set
  } catch {
    // no .env.local: rely on the shell environment
  }
  const mode = process.env.EVAL_MODE ?? "dry-run";
  const only = process.env.EVAL_CASES?.split(",").map((x) => x.trim());
  const set = process.env.EVAL_SET; // holdout = TA5 holdout; conversation / conversation-holdout = D-68 language sets; default Gate B seed
  const cases = (set === "holdout" ? loadCases(HOLDOUT_PATH, HOLDOUT_IDS) : set === "conversation" ? loadCases(CONVERSATION_PATH, CONVERSATION_IDS)
    : set === "conversation-holdout" ? loadCases(CONVERSATION_HOLDOUT_PATH, CONVERSATION_HOLDOUT_IDS) : loadCases()).filter((c) => !only || only.includes(c.id));
  // EVAL_REPEATS=4,5 runs only those repeat numbers (original numbering); default: all repeats.
  const repeats = process.env.EVAL_REPEATS?.split(",").map(Number);
  if (repeats?.some((n) => !Number.isInteger(n) || n < 1)) throw new Error("EVAL_REPEATS harus daftar nomor repeat ≥ 1, mis. 4,5");
  const cfg = mode === "dry-run" ? loadConfig({}) : loadConfig();
  const pre = preflight(process.env, { cases, repeats, maxOutputTokens: cfg.maxOutputTokens });
  if (mode === "preflight") {
    const { approval: _a, ...shown } = pre; // the approval body is not echoed; presence and remaining budget are
    console.log(JSON.stringify({ ...shown, approval_present: _a !== null }, null, 2));
    return;
  }
  if (mode === "live" && !pre.ready) throw new Error(`Live tidak dijalankan. Kurang:\n- ${pre.reasons.join("\n- ")}`);
  let unit = "";
  const runId = randomUUID();
  // Live: each finished repeat is stored at once (tracked), so an interruption never loses evidence; identity travels with it.
  const identity = { provider: "openai", api: "responses", model: cfg.primaryModel, reasoning_effort: REASONING_EFFORT, max_output_tokens: cfg.maxOutputTokens,
    prompt: PROMPT_VERSION, schema: RESPONSE_SCHEMA_VERSION, knowledge: KNOWLEDGE_VERSION, fallback: "disabled" };
  const unitDir = "evals/reviews/ta1-units";
  const onRepeatDone = (u: string, stages: unknown[]) => {
    mkdirSync(unitDir, { recursive: true });
    writeFileSync(`${unitDir}/${runId}-${u.replace("#", "_")}.json`, JSON.stringify({ unit: u, run_id: runId, at: new Date().toISOString(), identity, stages }, null, 2) + "\n");
  };
  const budget = mode === "live"
    ? budgetedProvider(openaiProvider(cfg.apiKey!), { approval: pre.approval!, count: openaiInputCounter(cfg.apiKey!), usagePath: OPENAI_USAGE_PATH, runId, runner: "ta1",
      unit: () => unit, maxCalls: Number(process.env.EVAL_MAX_CALLS) })
    : null;
  const report = await runEval({
    mode: mode === "live" ? "live" : "dry-run",
    cfg,
    cases,
    provider: budget?.provider,
    maxCalls: mode === "live" ? Number(process.env.EVAL_MAX_CALLS) : undefined,
    approval: pre.approval ?? undefined,
    repeats,
    onUnit: (u) => void (unit = u),
    ...(mode === "live" ? { onRepeatDone } : {}),
    rpm: process.env.EVAL_RPM ? Number(process.env.EVAL_RPM) : undefined, // pacing only; OpenAI limits are not Gemini's 5 RPM
  });
  // live reports are committed for human review (evals/reviews/); dry-runs stay local (evals/runs/, gitignored)
  const dir = mode === "live" ? "evals/reviews" : "evals/runs";
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${report.run_id}.json`, JSON.stringify(report, null, 2));
  writeFileSync(`${dir}/${report.run_id}-review.md`, reviewSheet(report));
  console.log(`report: ${dir}/${report.run_id}.json (+ -review.md)`, report.status, report.budget, report.summary,
    budget ? { generate_requests: budget.sent(), http_requests_incl_count: budget.http() } : {});
  expect(report.summary.deterministic_fail).toEqual([]);
});

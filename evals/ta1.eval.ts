// `npm run eval:ta1`            → dry-run (no network): report + human review sheet in evals/runs/
// `EVAL_MODE=preflight ...`     → lists missing live prerequisites (no values printed), no run
// `EVAL_MODE=live EVAL_MAX_CALLS=86 ...` → only when preflight is ready (key, written approval, budget)
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { loadConfig } from "../src/mentor/core/config";
import { geminiProvider } from "../src/mentor/providers/gemini";
import { FREE_TIER_RPM, preflight, reviewSheet, runEval, stageGapMs } from "./ta1";

it("TA1 Gate B eval", { timeout: 60 * 60_000 }, async () => {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // no .env.local: rely on the shell environment
  }
  const mode = process.env.EVAL_MODE ?? "dry-run";
  const pre = preflight(process.env);
  if (mode === "preflight") {
    console.log(JSON.stringify({ ready: pre.ready, key_present: pre.key_present, approval_present: pre.approval_present, planned_max_calls: pre.planned_max_calls, missing: pre.missing }, null, 2));
    return;
  }
  if (mode === "live" && !pre.ready) throw new Error(`Live tidak dijalankan. Kurang:\n- ${pre.missing.join("\n- ")}`);
  const cfg = loadConfig();
  const report = await runEval({
    mode: mode === "live" ? "live" : "dry-run",
    cfg,
    provider: mode === "live" ? geminiProvider(cfg.apiKey!) : undefined,
    maxCalls: mode === "live" ? Number(process.env.EVAL_MAX_CALLS) : undefined,
    approval: pre.approval ?? undefined,
    // free tier: pace stage starts to stay under the RPM limit (pacing, not retry)
    minStageGapMs: mode === "live" && (process.env.EVAL_RPM || pre.approval?.account_tier === "free") ? stageGapMs(Number(process.env.EVAL_RPM) || FREE_TIER_RPM) : 0,
  });
  mkdirSync("evals/runs", { recursive: true });
  writeFileSync(`evals/runs/${report.run_id}.json`, JSON.stringify(report, null, 2));
  writeFileSync(`evals/runs/${report.run_id}-review.md`, reviewSheet(report));
  console.log(`report: evals/runs/${report.run_id}.json (+ -review.md)`, report.status, report.summary);
  expect(report.summary.deterministic_fail).toEqual([]);
});

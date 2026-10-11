// `npm run eval:ta3`            → dry-run (default, no network); report in evals/runs/ (local).
// `npm run eval:ta3:preflight`  → live prerequisites and remaining approved image calls (no network, no secret values).
// `EVAL_MODE=mock`              → same pipeline with the test double (harness check only, not evidence).
// `EVAL_MODE=live EVAL_BATCH=<n> EVAL_MAX_CALLS=<worst of batch>` (or EVAL_UNITS=E23#4,E23#5 / EVAL_CASES=E24) →
//   refused unless evals/ta3-image-approval.json and preflight pass; report in evals/reviews/ta3/ (tracked);
//   every sent request is appended to evals/ta3-image-usage.jsonl before it is sent; each unit's result is stored in
//   evals/reviews/ta3/units/ before its ledger line; a rerun reuses only DONE evidence with the same identity.
import { expect, it } from "vitest";
import { testDoubleProvider } from "../src/mentor/providers/test-double";
import { planUnits, preflightTa3, runTa3, unitKey, usedImageCalls, writeReport } from "./ta3";

it("TA3 image eval", { timeout: 60 * 60_000 }, async () => {
  try {
    process.loadEnvFile(".env.local"); // shell values win: loadEnvFile never overrides variables already set
  } catch {
    // no .env.local: rely on the shell environment
  }
  const env = process.env;
  const mode = env.EVAL_MODE ?? "dry-run";
  const sel = {
    units: env.EVAL_UNITS?.split(",").map((x) => x.trim()).filter(Boolean),
    batch: env.EVAL_BATCH ? Number(env.EVAL_BATCH) : undefined,
    caseIds: env.EVAL_CASES?.split(",").map((x) => x.trim()).filter(Boolean),
  };
  if (mode === "preflight") {
    // Same remaining-unit computation as the live run: identity-matching evidence is reused, nothing else.
    const plan = planUnits({ ...sel, mode: "live", env });
    const p = preflightTa3(env, { worst: plan.todo.reduce((n, u) => n + u.max, 0) });
    console.log(JSON.stringify({ ready: p.ready, reasons: p.reasons, units: plan.todo.map(unitKey), reused: plan.reused.map(({ unit, evidence }) => ({ unit, evidence })),
      worst_case_calls: p.worst_case_calls,
      key_present: Boolean(env.GEMINI_API_KEY), approval_present: Boolean(p.approval), image_calls_used: usedImageCalls() }, null, 2));
    return;
  }
  const report = await runTa3({ mode, env, ...sel, ...(mode === "mock" ? { provider: testDoubleProvider } : {}) });
  const stem = writeReport(report);
  console.log(JSON.stringify({ status: report.status, gate: report.gate, quality_evidence: report.quality_evidence, provider_calls: report.provider_calls,
    call_records: report.call_records, config: report.config, coverage: { selected: report.coverage.selected.length, done_this_run: report.coverage.done_this_run,
      incomplete: report.coverage.incomplete, halted: report.coverage.halted, not_run: report.coverage.not_run, reused: report.coverage.reused,
      done_after_run: report.coverage.done_after_run.length,
      target: report.coverage.target_units }, plan: { min: report.plan.min_total, worst: report.plan.worst_total, batches: report.plan.batches.length },
    preflight: report.preflight, report: stem }));
  expect(report.gate).toBe("NOT_PASSED");
});

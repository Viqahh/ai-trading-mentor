// `npm run eval:ta3` → dry-run (default, no network). `EVAL_MODE=mock` → same pipeline with the test double (harness
// check only). `EVAL_MODE=live` is refused unless evals/ta3-image-approval.json exists and preflight passes.
import { mkdirSync } from "node:fs";
import { expect, it } from "vitest";
import { testDoubleProvider } from "../src/mentor/providers/test-double";
import { runTa3, writeReport } from "./ta3";

it("TA3 image eval", { timeout: 600_000 }, async () => {
  const mode = process.env.EVAL_MODE ?? "dry-run";
  const report = await runTa3({ mode, env: process.env, caseIds: process.env.EVAL_CASES?.split(",").filter(Boolean),
    ...(mode === "mock" ? { provider: testDoubleProvider } : {}) });
  mkdirSync("evals/runs", { recursive: true });
  const stem = writeReport(report);
  console.log(JSON.stringify({ status: report.status, gate: report.gate, quality_evidence: report.quality_evidence, provider_calls: report.provider_calls,
    plan: { min: report.plan.min_total, worst: report.plan.worst_total, batches: report.plan.batches.length }, preflight: report.preflight, report: stem }));
  expect(report.gate).toBe("NOT_PASSED");
});

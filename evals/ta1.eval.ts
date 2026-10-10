// `npm run eval:ta1`            → dry-run (no network): report + human review sheet in evals/runs/
// `npm run eval:ta1:preflight`  → lists missing live prerequisites and remaining approved calls (no secret values)
// `EVAL_MODE=live EVAL_MAX_CALLS=<n> [EVAL_CASES=E01] ...` → only when preflight is ready; n ≤ remaining approved calls.
// Every live run is appended to evals/gate-b-usage.json (the approval is a total budget across runs).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { loadConfig } from "../src/mentor/core/config";
import { geminiProvider } from "../src/mentor/providers/gemini";
import { FREE_TIER_RPM, loadCases, preflight, reviewSheet, runEval, USAGE_PATH } from "./ta1";

it("TA1 Gate B eval", { timeout: 60 * 60_000 }, async () => {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // no .env.local: rely on the shell environment
  }
  const mode = process.env.EVAL_MODE ?? "dry-run";
  const only = process.env.EVAL_CASES?.split(",").map((x) => x.trim());
  const cases = loadCases().filter((c) => !only || only.includes(c.id));
  // EVAL_REPEATS=4,5 runs only those repeat numbers (original numbering); default: all repeats.
  const repeats = process.env.EVAL_REPEATS?.split(",").map(Number);
  if (repeats?.some((n) => !Number.isInteger(n) || n < 1)) throw new Error("EVAL_REPEATS harus daftar nomor repeat ≥ 1, mis. 4,5");
  const pre = preflight(process.env);
  if (mode === "preflight") {
    const { ready, key_present, approval_present, planned_max_calls, calls_used_before, calls_remaining, missing } = pre;
    console.log(JSON.stringify({ ready, key_present, approval_present, planned_max_calls, calls_used_before, calls_remaining, missing }, null, 2));
    return;
  }
  if (mode === "live" && !pre.ready) throw new Error(`Live tidak dijalankan. Kurang:\n- ${pre.missing.join("\n- ")}`);
  const cfg = loadConfig();
  const report = await runEval({
    mode: mode === "live" ? "live" : "dry-run",
    cfg,
    cases,
    provider: mode === "live" ? geminiProvider(cfg.apiKey!) : undefined,
    maxCalls: mode === "live" ? Number(process.env.EVAL_MAX_CALLS) : undefined,
    approval: pre.approval ?? undefined,
    repeats,
    // request-level pacing on free tier (5 RPM observed); EVAL_RPM overrides
    rpm: mode === "live" && (process.env.EVAL_RPM || pre.approval?.account_tier === "free") ? Number(process.env.EVAL_RPM) || FREE_TIER_RPM : undefined,
  });
  // live reports are committed for human review (evals/reviews/); dry-runs stay local (evals/runs/, gitignored)
  const dir = mode === "live" ? "evals/reviews" : "evals/runs";
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${report.run_id}.json`, JSON.stringify(report, null, 2));
  writeFileSync(`${dir}/${report.run_id}-review.md`, reviewSheet(report));
  if (mode === "live") {
    const ledger = existsSync(USAGE_PATH) ? JSON.parse(readFileSync(USAGE_PATH, "utf8")) : { runs: [] };
    ledger.runs.push({ run_id: report.run_id, at: report.created_at, cases: cases.map((c) => c.id), ...(repeats ? { repeats } : {}), calls: report.budget.calls_used, status: report.status, stopped_by: report.budget.stopped_by, models_resolved: report.model.resolved });
    writeFileSync(USAGE_PATH, JSON.stringify(ledger, null, 2) + "\n");
  }
  console.log(`report: ${dir}/${report.run_id}.json (+ -review.md)`, report.status, report.budget, report.summary);
  expect(report.summary.deterministic_fail).toEqual([]);
});

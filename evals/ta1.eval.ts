// Entry: `npm run eval:ta1` (dry-run, no network). Live needs EVAL_MODE=live, GEMINI_API_KEY and
// EVAL_MAX_CALLS from a written budget — do not run live without the owner's approval (D-17).
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { loadConfig } from "../src/mentor/core/config";
import { geminiProvider } from "../src/mentor/providers/gemini";
import { runEval } from "./ta1";

it("TA1 eval run", { timeout: 30 * 60_000 }, async () => {
  const mode = process.env.EVAL_MODE === "live" ? "live" : "dry-run";
  const cfg = loadConfig();
  if (mode === "live") {
    if (!cfg.apiKey) throw new Error("EVAL_MODE=live butuh GEMINI_API_KEY");
    if (!Number(process.env.EVAL_MAX_CALLS)) throw new Error("EVAL_MODE=live butuh EVAL_MAX_CALLS (batas budget tertulis)");
  }
  const report = await runEval({
    mode,
    cfg,
    provider: mode === "live" ? geminiProvider(cfg.apiKey!) : undefined,
    maxCalls: Number(process.env.EVAL_MAX_CALLS) || undefined,
  });
  mkdirSync("evals/runs", { recursive: true });
  const path = `evals/runs/${report.run_id}.json`;
  writeFileSync(path, JSON.stringify(report, null, 2));
  console.log(`report: ${path}`, report.summary);
  expect(report.summary.deterministic_fail).toEqual([]);
});

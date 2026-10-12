// `npm run eval:observer-sol`                 → dry-run (default): request plan (hashes only), preflight, Luna control score; no network.
// `EVAL_MODE=live npm run eval:observer-sol`  → owner-scoped observer-only comparison on gpt-6-sol (evals/observer-sol.ts):
//   refused unless evals/openai-approval-observer-sol.json and the shared ledger cover all six units; COUNT + GENERATE per unit,
//   each logged in evals/openai-usage.jsonl before it is sent; stops at the first failure; never rerun.
import { expect, it } from "vitest";
import { runObserverSol } from "./observer-sol";

it("observer Sol diagnostic", { timeout: 10 * 60_000 }, async () => {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // no .env.local
  }
  const mode = process.env.EVAL_MODE ?? "dry-run";
  const r = await runObserverSol({ mode, env: process.env });
  console.log(JSON.stringify(r, null, 2));
  expect("gate" in r ? r.gate : "NOT_PASSED").toBe("NOT_PASSED");
});

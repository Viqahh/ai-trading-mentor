// `npm run eval:count-diag`                  → dry-run: builds the E01#1 text request exactly as the runner does; no network.
// `EVAL_MODE=live npm run eval:count-diag`   → ONE official input-token COUNT (POST /v1/responses/input_tokens) of that
//   request through the shared OpenAI budget (unit COUNT-DIAG#1 must be in the approval, ledger line before sending), never a
//   generation, never rerun. Verifies the COUNT endpoint (permission, response) before COUNT-gated generations (D-61).
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { loadConfig } from "../src/mentor/core/config";
import { ProviderError, type ProviderRequest } from "../src/mentor/providers/gemini";
import { inputPayload, openaiInputCounter } from "../src/mentor/providers/openai";
import { budgetedProvider, ledgerTotals, loadOpenAIApproval, OPENAI_USAGE_PATH } from "./openai-budget";
import { loadCases, runEval } from "./ta1";

export const DIAG_UNIT = "COUNT-DIAG#1";
const E01_1_USAGE_INPUT_TOKENS = 1811; // generation usage of E01#1 (evals/reviews/ta1-2026-10-12T06-56-50-749Z-live.json)

/** The exact first request the text runner sends for E01#1 (captured, never sent). */
export async function e01Request(cfg = loadConfig({})): Promise<ProviderRequest> {
  let req: ProviderRequest | null = null;
  await runEval({ mode: "live", cfg, maxCalls: 2, repeats: [1], cases: loadCases().filter((c) => c.id === "E01"),
    provider: async (r) => { req = r; throw new ProviderError("QUOTA_OR_BILLING", "captured, not sent"); } });
  return req!;
}

it("COUNT diagnostic", { timeout: 120_000 }, async () => {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // no .env.local
  }
  const env = process.env;
  const mode = env.EVAL_MODE ?? "dry-run";
  const cfg = loadConfig(mode === "live" ? env : {});
  const req = await e01Request(cfg);
  const payloadSha = createHash("sha256").update(JSON.stringify(inputPayload(req))).digest("hex");
  if (mode !== "live") {
    console.log(JSON.stringify({ mode, unit: DIAG_UNIT, model: req.model, payload_sha256: payloadSha, requests_sent: 0 }, null, 2));
    return;
  }
  const { approval, reason } = loadOpenAIApproval();
  if (!approval) throw new Error(reason!);
  if (!approval.allowed_units.includes(DIAG_UNIT)) throw new Error(`UNIT_NOT_APPROVED: ${DIAG_UNIT}`);
  if (!env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY kosong");
  const ledger = readFileSync(OPENAI_USAGE_PATH, "utf8");
  if (ledger.includes(`"unit":"${DIAG_UNIT}"`)) throw new Error(`${DIAG_UNIT} sudah ada di ledger: tidak dijalankan ulang`);
  const b = budgetedProvider(async () => { throw new Error("generation is never called by the COUNT diagnostic"); },
    { approval, count: openaiInputCounter(env.OPENAI_API_KEY), usagePath: OPENAI_USAGE_PATH, runId: randomUUID(), runner: "count-diag", unit: () => DIAG_UNIT, maxCalls: 0 });
  let result: Record<string, unknown>;
  try {
    const n = await b.countOnly(req);
    result = { status: "COUNTED", input_tokens: n, e01_1_generation_input_tokens: E01_1_USAGE_INPUT_TOKENS, equal_to_e01_1_usage: n === E01_1_USAGE_INPUT_TOKENS };
  } catch (e) {
    const pe = e as ProviderError;
    result = { status: "FAILED", error_class: pe.cls ?? "UNKNOWN", http_status: pe.httpStatus ?? null, detail: String(pe.message).slice(0, 300) };
  }
  const report = { mode, unit: DIAG_UNIT, model: req.model, payload_sha256: payloadSha, http_requests: b.http(), generations: b.sent(), ...result,
    ledger_after: ledgerTotals(), note: "COUNT price unknown: ledger keeps the approval allowance as its cost; no generation was sent." };
  mkdirSync("evals/reviews", { recursive: true });
  const path = `evals/reviews/count-diag-${new Date().toISOString().replace(/[:.]/g, "-")}-live.json`;
  writeFileSync(path, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ ...report, report: path }, null, 2));
  expect(b.sent()).toBe(0);
});

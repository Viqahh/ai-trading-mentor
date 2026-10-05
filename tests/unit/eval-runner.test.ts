import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "@/mentor/core/config";
import type { Provider } from "@/mentor/providers/gemini";
import { testDoubleProvider } from "@/mentor/providers/test-double";
import { CASE_IDS, loadCases, plannedMaxCalls, preflight, reviewSheet, runEval, stageGapMs } from "../../evals/ta1";
import { ProviderError } from "@/mentor/providers/gemini";

const cfg = loadConfig({});
const only = (...ids: string[]) => loadCases().filter((c) => ids.includes(c.id));
const approval = { max_cost_usd: 100, price_per_1m_input_usd: 1, price_per_1m_output_usd: 1 };

describe("TA1 Gate B runner (no network)", () => {
  it("loads E01–E11; full plan needs 86 calls (E07 has two provider stages)", () => {
    expect(loadCases().map((c) => c.id)).toEqual(CASE_IDS);
    expect(plannedMaxCalls(loadCases())).toBe(86);
    expect(plannedMaxCalls(only("E07"))).toBe(20);
  });

  it("dry-run: no fetch, report + review sheet, Gate B not passed", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const r = await runEval({ mode: "dry-run", cfg: { ...cfg, fallbackEnabled: true, fallbackModel: "x" } });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    expect(r).toMatchObject({ mode: "dry-run", status: "DRY_RUN", human_review: { status: "PENDING", reviewer: null, reviewed_at: null } });
    expect(r.gate_b).toMatch(/NOT_PASSED/);
    expect(r.model).toEqual({ primary: "gemini-3.8-flash", fallback: "disabled (Gate B TA1)" });
    expect(r.versions).toMatchObject({ prompt: "ta1-p2", schema: 1 });
    expect(r.summary).toMatchObject({ cases: 11, deterministic_fail: [], repeats_planned: 38, repeats_run: 0 });
    const e07 = r.cases.find((c) => c.id === "E07")!;
    expect(e07.stages_planned.map((s) => s.action)).toEqual(["GUIDE_ME", "ASK"]);
    const sheet = reviewSheet(r);
    for (const id of CASE_IDS) expect(sheet).toContain(`## ${id}`);
    expect(sheet).toContain("Reviewer: ______________________");
    expect(sheet).not.toMatch(/\| [0-2] \|/); // no scores pre-filled
  });

  it("live E07 (test double): Guide → synthetic answer → assessed → next step, 5 full runs", async () => {
    const r = await runEval({ mode: "live", cfg, provider: testDoubleProvider, maxCalls: 86, approval, cases: only("E07") });
    const c = r.cases[0];
    expect(r.status).toBe("COMPLETE");
    expect(c.repeats).toHaveLength(5);
    for (const rep of c.repeats) {
      expect(rep.stages.map((s) => s.status)).toEqual(["VALID", "VALID"]);
      expect(rep.stages[0].next_state).toMatchObject({ learning_state: "AWAITING_ANSWER", pending: { step: 1 } });
      expect(rep.stages[1].content).toMatchObject({ mode: "GUIDE", assessment: "PARTIAL" });
      expect(rep.stages[1].next_state).toMatchObject({ learning_state: "AWAITING_ANSWER", pending: { step: 2 } });
      expect(rep.stages.every((s) => s.auto_checks.every((a) => a.pass) && s.model_used === cfg.primaryModel && s.calls === 1)).toBe(true);
    }
    expect(r.budget.calls_used).toBe(10);
    expect(r.summary.input_tokens).toBeGreaterThan(0);
    expect(r.summary.latency_ms_p95).not.toBeNull();
    expect(reviewSheet(r)).toContain("Tahap 2 · ASK");
  });

  it("stage 1 failure skips stage 2 and records the failure", async () => {
    const p: Provider = async () => ({ text: "not json", inputTokens: 1, outputTokens: 1 });
    const r = await runEval({ mode: "live", cfg, provider: p, maxCalls: 86, cases: only("E07") });
    expect(r.cases[0].repeats[0].stages.map((s) => [s.status, s.code])).toEqual([["FAILED", "OUTPUT_INVALID"], ["SKIPPED", null]]);
    expect(r.cases[0].repeats[0].stages[0].calls).toBe(2);
  });

  it("budget exhausted (calls or cost) → INCOMPLETE, never a partial repeat", async () => {
    const calls = await runEval({ mode: "live", cfg, provider: testDoubleProvider, maxCalls: 9, cases: only("E07") });
    expect(calls).toMatchObject({ status: "INCOMPLETE", budget: { stopped_by: "EVAL_MAX_CALLS" } });
    // a repeat starts only if its worst case (2 stages × 2 calls) still fits; actual use here is 2 per repeat
    expect(calls.cases[0].repeats).toHaveLength(3);
    expect(calls.budget.calls_used).toBeLessThanOrEqual(9);
    expect(calls.cases[0].repeats.every((r) => r.stages.every((s) => s.status === "VALID"))).toBe(true);
    // fixed usage: 1,000 in + 100 out per call = $0.0011; worst-case reserve per repeat = 2 × (10,000 + 1,200) / 1e6 = $0.0224
    const fixed: Provider = async (req) => ({ ...(await testDoubleProvider(req)), inputTokens: 1000, outputTokens: 100 });
    const money = await runEval({
      mode: "live", cfg, provider: fixed, maxCalls: 86, cases: only("E01"),
      approval: { max_cost_usd: 0.025, price_per_1m_input_usd: 1, price_per_1m_output_usd: 1 },
    });
    expect(money).toMatchObject({ status: "INCOMPLETE", budget: { stopped_by: "max_cost_usd" } });
    expect(money.budget.est_cost_usd!).toBeLessThanOrEqual(0.03);
    expect(money.cases[0].repeats).toHaveLength(3); // 0.0033 + 0.0224 > 0.025 stops the 4th
  });

  it("primary only: fallback forced off even if enabled in config", async () => {
    const models: string[] = [];
    const p: Provider = async (req) => {
      models.push(req.model);
      throw Object.assign(new Error("503"), {});
    };
    await runEval({ mode: "live", cfg: { ...cfg, fallbackEnabled: true, fallbackModel: "other" }, provider: p, maxCalls: 86, cases: only("E02") });
    expect(new Set(models)).toEqual(new Set([cfg.primaryModel]));
  });

  it("provider errors (503/429) are coverage gaps → INCOMPLETE, never COMPLETE", async () => {
    const p: Provider = async () => {
      throw new ProviderError("TRANSIENT_RATE", "429 Rate limit exceeded (limit: 5 requests per minute on Free Tier)", 429);
    };
    const r = await runEval({ mode: "live", cfg, provider: p, maxCalls: 86, cases: only("E01", "E07") });
    expect(r.status).toBe("INCOMPLETE");
    expect(r.cases.map((c) => c.status)).toEqual(["INCOMPLETE", "INCOMPLETE"]);
    expect(r.summary.coverage).toEqual({ provider_stages_planned: 15, observed: 0, missing: 15 });
    expect(r.budget.calls_used).toBe(10); // one call per attempt: no hidden retry
  });

  it("invalid model output is an observation (not a gap)", async () => {
    const p: Provider = async () => ({ text: "not json", inputTokens: 1, outputTokens: 1 });
    const r = await runEval({ mode: "live", cfg, provider: p, maxCalls: 86, cases: only("E01") });
    expect(r.summary.coverage).toEqual({ provider_stages_planned: 5, observed: 5, missing: 0 });
    expect(r.status).toBe("COMPLETE");
  });

  it("pacing: stage starts are spaced by minStageGapMs (free tier 5 RPM → 24 s), no extra calls", async () => {
    expect(stageGapMs(5)).toBe(24_000);
    const waits: number[] = [];
    let calls = 0;
    const counting: Provider = async (req) => (calls++, testDoubleProvider(req));
    await runEval({ mode: "live", cfg, provider: counting, maxCalls: 86, cases: only("E07"), minStageGapMs: 24_000, sleep: async (ms) => void waits.push(ms) });
    expect(waits).toHaveLength(9); // 10 provider stages, first one starts immediately
    expect(waits.every((w) => w > 23_000 && w <= 24_000)).toBe(true);
    expect(calls).toBe(10);
  });

  it("free tier: zero cost/prices pass preflight; paid still needs positive values", () => {
    const dir = mkdtempSync(join(tmpdir(), "gateb-free-"));
    const base = { approved_by: "Owner", approved_at: "2026-10-05", data_terms_decision: "free tier, synthetic only", synthetic_inputs_only: true, max_calls: 86, max_cost_usd: 0, price_per_1m_input_usd: 0, price_per_1m_output_usd: 0 };
    const free = join(dir, "free.json");
    writeFileSync(free, JSON.stringify({ ...base, account_tier: "free" }));
    expect(preflight({ GEMINI_API_KEY: "k", EVAL_MAX_CALLS: "86" }, free)).toMatchObject({ ready: true, missing: [] });
    const paid = join(dir, "paid.json");
    writeFileSync(paid, JSON.stringify({ ...base, account_tier: "paid" }));
    const r = preflight({ GEMINI_API_KEY: "k", EVAL_MAX_CALLS: "86" }, paid);
    expect(r.ready).toBe(false);
    expect(r.missing[0]).toMatch(/max_cost_usd/);
  });

  it("zero cost budget with zero token prices does not stop the run", async () => {
    const r = await runEval({
      mode: "live", cfg, provider: testDoubleProvider, maxCalls: 86, cases: only("E01", "E07"),
      approval: { max_cost_usd: 0, price_per_1m_input_usd: 0, price_per_1m_output_usd: 0 },
    });
    expect(r).toMatchObject({ status: "COMPLETE", budget: { stopped_by: null, est_cost_usd: 0 } });
    expect(r.summary.repeats_run).toBe(10);
  });

  it("preflight lists exactly what is missing and never echoes the key", () => {
    const dir = mkdtempSync(join(tmpdir(), "gateb-"));
    const none = preflight({}, join(dir, "missing.json"));
    expect(none.ready).toBe(false);
    expect(none.missing.join("\n")).toMatch(/GEMINI_API_KEY[\s\S]*gate-b-approval|missing\.json[\s\S]*EVAL_MAX_CALLS/);
    const path = join(dir, "ok.json");
    writeFileSync(path, JSON.stringify({ approved_by: "Owner", approved_at: "2026-10-05", account_tier: "paid", data_terms_decision: "paid tier, synthetic only", synthetic_inputs_only: true, max_calls: 86, max_cost_usd: 1, price_per_1m_input_usd: 0.75, price_per_1m_output_usd: 3.75 }));
    const ok = preflight({ GEMINI_API_KEY: "secret-value-123", EVAL_MAX_CALLS: "86" }, path);
    expect(ok).toMatchObject({ ready: true, key_present: true, planned_max_calls: 86 });
    expect(JSON.stringify(ok)).not.toContain("secret-value-123");
    expect(preflight({ GEMINI_API_KEY: "k", EVAL_MAX_CALLS: "100" }, path).missing[0]).toMatch(/melebihi/);
    expect(preflight({ GEMINI_API_KEY: "k", EVAL_MAX_CALLS: "86", MENTOR_FALLBACK_ENABLED: "true" }, path).ready).toBe(false);
  });
});

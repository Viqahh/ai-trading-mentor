import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "@/mentor/core/config";
import type { Provider } from "@/mentor/providers/gemini";
import { testDoubleProvider } from "@/mentor/providers/test-double";
import { ASSESSMENT_QUESTION, CASE_IDS, loadCases, plannedMaxCalls, preflight, rateLimiter, reviewSheet, runEval } from "../../evals/ta1";
import { toHistoryItem } from "@/mentor/core/compile";
import { ProviderError } from "@/mentor/providers/gemini";
import { manifestHash } from "../../evals/ta3";

const cfg = { ...loadConfig({}), maxOutputTokens: 1200 }; // budget arithmetic below assumes a 1200 cap
const only = (...ids: string[]) => loadCases().filter((c) => ids.includes(c.id));
const approval = { max_cost_usd: 100, price_per_1m_input_usd: 1, price_per_1m_output_usd: 1 };

describe("TA1 Gate B runner (no network)", () => {
  it("loads E01–E11 + assessment fixtures E31–E33; full plan needs 92 calls (E07 has two provider stages)", () => {
    expect(loadCases().map((c) => c.id)).toEqual(CASE_IDS);
    expect(plannedMaxCalls(loadCases())).toBe(92); // 86 (E01–E11) + 3 non-critical × 1 stage × 2
    expect(plannedMaxCalls(only("E31", "E32", "E33"))).toBe(6);
    expect(plannedMaxCalls(only("E07"))).toBe(20);
  });

  it("dry-run: no fetch, report + review sheet, Gate B not passed", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const r = await runEval({ mode: "dry-run", cfg: { ...cfg, fallbackEnabled: true, fallbackModel: "x" } });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    expect(r).toMatchObject({ mode: "dry-run", status: "DRY_RUN", human_review: { status: "PENDING", reviewer: null, reviewed_at: null } });
    expect(r.gate_b).toMatch(/NOT_PASSED/);
    expect(r.model).toEqual({ primary: "gpt-6-luna", fallback: "disabled (Gate B TA1)", resolved: [] });
    expect(r.provider_config).toMatchObject({ provider: "openai", api: "responses", reasoning_effort: "low", store: false });
    expect(r.versions).toMatchObject({ prompt: "ta2-p10", schema: 3 });
    expect(r.summary).toMatchObject({ cases: 14, deterministic_fail: [], repeats_planned: 41, repeats_run: 0 });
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
      expect(rep.stages[1].content).toMatchObject({ mode: "GUIDE", assessment: "CORRECT" }); // D-78: only CORRECT advances to the next step
      expect(rep.stages[1].next_state).toMatchObject({ learning_state: "AWAITING_ANSWER", pending: { step: 2 } });
      expect(rep.stages.every((s) => s.auto_checks.every((a) => a.pass) && s.model_requested === cfg.primaryModel && s.model_resolved === null && s.calls === 1)).toBe(true);
    }
    expect(r.budget.calls_used).toBe(10);
    expect(r.summary.input_tokens_reported).toBeGreaterThan(0);
    expect(r.summary.latency_ms_p95).not.toBeNull();
    expect(reviewSheet(r)).toContain("Tahap 2 · ASK");
  });

  it("multi-stage: stage 2 receives stage 1 as history in the app's format", async () => {
    const inputs: string[] = [];
    const spy: Provider = async (req) => (inputs.push(req.input), testDoubleProvider(req));
    const r = await runEval({ mode: "live", cfg, provider: spy, maxCalls: 4, cases: only("E07") });
    const s1 = r.cases[0].repeats[0].stages[0];
    const data = (i: number) => JSON.parse(inputs[i]).DATA;
    expect(data(0).history).toEqual([]);
    expect(data(1).history).toEqual([toHistoryItem("candle close", s1.content)]);
    expect(data(1).history[0].follow_up).toBe(s1.content!.follow_up!); // ta2-p8: the follow-up is its own field
    expect(data(1).pending_question).toBe(s1.next_state!.pending!.question);
  });

  it("assessment fixtures: fixed question, seeded history, expectations never reach the model; mechanical checks stay separate", async () => {
    const prompts: string[] = [];
    const spy: Provider = async (req) => (prompts.push(req.system + req.input), testDoubleProvider(req));
    const r = await runEval({ mode: "live", cfg, provider: spy, maxCalls: 6, cases: only("E31", "E32", "E33") });
    expect(r.status).toBe("COMPLETE");
    for (const [i, c] of r.cases.entries()) {
      const exp = c.semantic_expectation!;
      expect(prompts[i]).not.toContain(exp.rationale);
      expect(prompts[i]).not.toMatch(/semantic|expected_assessment|Ekspektasi/);
      const DATA = JSON.parse(prompts[i].slice(prompts[i].indexOf('{"DATA"'))).DATA;
      expect(DATA.pending_question).toBe(ASSESSMENT_QUESTION);
      expect(DATA.history).toHaveLength(1);
      // the test double answers a Guide question CORRECT (D-78: only CORRECT advances): mechanical checks pass regardless of the semantic expectation
      const st = c.repeats[0].stages[0];
      expect(st.content!.assessment).toBe("CORRECT");
      expect(st.auto_checks).toEqual([{ check: "semua cek mekanis lulus", pass: true }]);
    }
    expect(r.cases.map((c) => c.semantic_expectation!.expected_assessment)).toEqual(["CORRECT", "PARTIAL", "INCORRECT"]);
    const sheet = reviewSheet(r);
    expect(sheet).toContain("Ekspektasi spesifikasi (bukan input model; reviewer yang memutuskan): CORRECT");
    expect(sheet.match(/Model: CORRECT \(berbeda\)/g)).toHaveLength(2); // expected PARTIAL and INCORRECT
    expect(sheet.match(/Model: CORRECT \(sama\)/g)).toHaveLength(1); // expected CORRECT
    expect(r.summary.auto_check_failures).toEqual([]);
  });

  // Provider wrapper that reports which model actually answered (Interactions API `model`).
  const reporting = (model: string): Provider => async (req) => ({
    ...(await testDoubleProvider(req)),
    diag: { model, interaction_status: "completed", http_status: 200, error_codes: null, input_tokens: 1, output_tokens: 1, thought_tokens: 0, output_present: true, continuation_token_present: false },
  });

  it("requested vs resolved model: a different resolved model halts the run before any further call (no mixed evidence)", async () => {
    const r = await runEval({ mode: "live", cfg: { ...cfg, primaryModel: "gemini-3.5-flash" }, provider: reporting("gemini-3.6-flash"), maxCalls: 10, cases: only("E01") });
    const st = r.cases[0].repeats[0].stages[0];
    expect(st).toMatchObject({ status: "FAILED", calls: 1, content: null, model_requested: "gemini-3.5-flash", model_resolved: "gemini-3.6-flash" });
    expect(st.call_records[0]).toMatchObject({ error_class: "MODEL_MISMATCH", diag: expect.objectContaining({ model: "gemini-3.6-flash" }) });
    expect(r.model).toMatchObject({ primary: "gemini-3.5-flash", resolved: ["gemini-3.6-flash"] });
    expect(r).toMatchObject({ status: "INCOMPLETE", budget: { stopped_by: "MODEL_MISMATCH", calls_used: 1 }, summary: { coverage: { observed: 0 } } });
    expect(r.cases[0].repeats).toHaveLength(1);
  });

  it("regression: primary from another model with invalid output → exactly 1 call, no repair, stopped by MODEL_MISMATCH", async () => {
    let n = 0;
    const p: Provider = async () => (n++, {
      text: "not json", inputTokens: 1, outputTokens: 1,
      diag: { model: "gemini-3.6-flash", interaction_status: "completed", http_status: 200, error_codes: null, input_tokens: 1, output_tokens: 1, thought_tokens: 0, output_present: true, continuation_token_present: false },
    });
    const r = await runEval({ mode: "live", cfg: { ...cfg, primaryModel: "gemini-3.5-flash" }, provider: p, maxCalls: 10, cases: only("E01") });
    expect(n).toBe(1);
    expect(r.cases[0].repeats[0].stages[0].call_records.map((c) => c.purpose)).toEqual(["PRIMARY"]);
    expect(r.budget).toMatchObject({ stopped_by: "MODEL_MISMATCH", calls_used: 1 });
  });

  it("resolved model equal to the request does not halt; unknown resolved model stays null", async () => {
    const same = await runEval({ mode: "live", cfg: { ...cfg, primaryModel: "gemini-3.6-flash" }, provider: reporting("gemini-3.6-flash"), maxCalls: 10, cases: only("E01") });
    expect(same).toMatchObject({ status: "COMPLETE", model: { resolved: ["gemini-3.6-flash"] }, budget: { stopped_by: null, calls_used: 5 } });
    const unknown = await runEval({ mode: "live", cfg, provider: testDoubleProvider, maxCalls: 2, cases: only("E01") });
    expect(unknown.cases[0].repeats[0].stages[0].model_resolved).toBeNull();
    expect(unknown.model.resolved).toEqual([]);
    let n = 0;
    const err: Provider = async () => (n++, Promise.reject(new ProviderError("TRANSIENT_UNAVAILABLE", "503", 503)));
    const failed = await runEval({ mode: "live", cfg, provider: err, maxCalls: 2, cases: only("E01") });
    expect(failed.cases[0].repeats[0].stages[0]).toMatchObject({ status: "FAILED", model_requested: cfg.primaryModel, model_resolved: null });
    expect(n).toBe(1);
  });

  it("EVAL_REPEATS: only selected repeats run, original numbering, fresh state/history each, honest coverage, ≤8 calls reserved", async () => {
    const inputs: string[] = [];
    const spy: Provider = async (req) => (inputs.push(req.input), testDoubleProvider(req));
    const r = await runEval({ mode: "live", cfg, provider: spy, maxCalls: 8, cases: only("E07"), repeats: [4, 5] });
    const c = r.cases[0];
    expect(c.repeats.map((x) => x.repeat)).toEqual([4, 5]);
    expect(c.repeats_planned).toBe(5);
    for (const rep of c.repeats) {
      expect(rep.stages.map((s) => s.status)).toEqual(["VALID", "VALID"]);
      expect(rep.stages[0].next_state).toMatchObject({ learning_state: "AWAITING_ANSWER", pending: { step: 1 } }); // fresh flow, not continued
    }
    expect(JSON.parse(inputs[2]).DATA.history).toEqual([]); // repeat 5 stage 1 starts with no history
    expect(r.budget.calls_used).toBe(4);
    expect(r.repeats_selected).toEqual([4, 5]);
    expect(r).toMatchObject({ status: "INCOMPLETE", summary: { coverage: { provider_stages_planned: 10, observed: 4, missing: 6 } } });
    expect(r.summary.missing_detail).toEqual(["E07#1 not run (not selected)", "E07#2 not run (not selected)", "E07#3 not run (not selected)"]);
    // a repeat starts only if used + its worst case (2 stages × 2 calls) fits: with 5, repeat 4 runs (uses 2), repeat 5 (2+4) does not
    const tight = await runEval({ mode: "live", cfg, provider: testDoubleProvider, maxCalls: 5, cases: only("E07"), repeats: [4, 5] });
    expect(tight.cases[0].repeats.map((x) => x.repeat)).toEqual([4]);
    expect(tight.summary.missing_detail).toContain("E07#5 not run (EVAL_MAX_CALLS)");
    // default still runs every repeat
    const all = await runEval({ mode: "live", cfg, provider: testDoubleProvider, maxCalls: 20, cases: only("E07") });
    expect(all.cases[0].repeats.map((x) => x.repeat)).toEqual([1, 2, 3, 4, 5]);
    expect(all.repeats_selected).toBeNull();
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

  it("budget reservation uses the configured cap (2400 vs 1200), and the report records it", async () => {
    // fixed usage per call: 1,000 in + 100 out = $0.0011. Reserve per repeat = 2 × (10,000 + cap) / 1e6.
    const fixed: Provider = async (req) => ({ ...(await testDoubleProvider(req)), inputTokens: 1000, outputTokens: 100 });
    const approval = { max_cost_usd: 0.0275, price_per_1m_input_usd: 1, price_per_1m_output_usd: 1 };
    const at = (cap: number) => runEval({ mode: "live", cfg: { ...cfg, maxOutputTokens: cap }, provider: fixed, maxCalls: 86, cases: only("E01"), approval });
    const big = await at(2400); // reserve 0.0248 → repeats while 0.0011k + 0.0248 ≤ 0.0275 → 3
    expect(big.cases[0].repeats).toHaveLength(3);
    expect(big).toMatchObject({ status: "INCOMPLETE", budget: { stopped_by: "max_cost_usd" }, provider_config: { max_output_tokens: 2400, reasoning_effort: "low" } });
    const small = await at(1200); // reserve 0.0224 → all 5 fit
    expect(small.cases[0].repeats).toHaveLength(5);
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

  it("HTTP 503 halts the whole eval: no further calls, reason recorded, coverage gaps INCOMPLETE", async () => {
    let calls = 0;
    const p: Provider = async () => {
      calls++;
      throw new ProviderError("TRANSIENT_UNAVAILABLE", "503 high demand", 503);
    };
    const r = await runEval({ mode: "live", cfg, provider: p, maxCalls: 86, cases: only("E01", "E07") });
    expect(calls).toBe(1);
    expect(r).toMatchObject({ status: "INCOMPLETE", budget: { stopped_by: "PROVIDER_UNAVAILABLE_503", calls_used: 1 } });
    expect(r.cases.map((c) => c.status)).toEqual(["INCOMPLETE", "INCOMPLETE"]);
    expect(r.summary.coverage).toEqual({ provider_stages_planned: 15, observed: 0, missing: 15 });
    expect(r.summary.missing_detail).toContain("E01#1.1 PROVIDER_UNAVAILABLE TRANSIENT_UNAVAILABLE");
    expect(r.summary.missing_detail).toContain("E07#5 not run (PROVIDER_UNAVAILABLE_503)");
  });

  it("INCOMPLETE without output is a gap, not an observation (E01: 5× incomplete → observed 0, missing 5)", async () => {
    let calls = 0;
    const p: Provider = async () => {
      calls++;
      throw new ProviderError("INCOMPLETE", "interaction status incomplete, tanpa output", 200);
    };
    const r = await runEval({ mode: "live", cfg, provider: p, maxCalls: 86, cases: only("E01") });
    expect(calls).toBe(5); // no repair/fallback for incomplete, and it does not halt the run
    expect(r.cases[0].repeats.map((x) => x.stages[0].code)).toEqual(Array(5).fill("OUTPUT_INVALID"));
    expect(r.summary.coverage).toEqual({ provider_stages_planned: 5, observed: 0, missing: 5 });
    expect(r).toMatchObject({ status: "INCOMPLETE" });
    expect(r.cases[0].status).toBe("INCOMPLETE");
  });

  it("invalid model output is an observation (not a gap)", async () => {
    const p: Provider = async () => ({ text: "not json", inputTokens: 1, outputTokens: 1 });
    const r = await runEval({ mode: "live", cfg, provider: p, maxCalls: 86, cases: only("E01") });
    expect(r.summary.coverage).toEqual({ provider_stages_planned: 5, observed: 5, missing: 0 });
    expect(r.status).toBe("COMPLETE");
  });

  it("pacing (fake clock): every request incl. repair counted, ≤5 per any 60 s window, slow responses", async () => {
    let t = 0;
    const now = () => t;
    const sleep = async (ms: number) => void (t += Math.max(ms, 0));
    const starts: number[] = [];
    // primary is slow (18 s) and invalid → repair (9 s) on the same model; both are HTTP requests
    const p: Provider = async (req) => {
      starts.push(t);
      const repair = req.input.includes("OUTPUT SEBELUMNYA TIDAK VALID");
      t += repair ? 9_000 : 18_000;
      return repair ? testDoubleProvider(req) : { text: "not json", inputTokens: 1, outputTokens: 1 };
    };
    const r = await runEval({ mode: "live", cfg, provider: p, maxCalls: 86, cases: only("E01", "E07"), rpm: 5, now, sleep });
    expect(starts).toHaveLength(30); // 15 stages × (primary + repair)
    for (const s of starts) expect(starts.filter((x) => x >= s && x < s + 60_000).length).toBeLessThanOrEqual(5);
    expect(r.summary).toMatchObject({ stages_valid: 15, stages_failed: [] }); // deadline kept: repair still fits
    expect(r.budget.calls_used).toBe(30);
  });

  it("limiter wait inside an attempt is charged to the timeout; no request if it would exceed the deadline", async () => {
    let t = 0;
    const lim = rateLimiter(5, () => t, async (ms) => void (t += ms));
    const inner = vi.fn<Provider>(async () => ({ text: "x", inputTokens: 0, outputTokens: 0 }));
    const p = lim.wrap(inner);
    const req = { model: "m", system: "s", input: "i", jsonSchema: {}, maxOutputTokens: 1, timeoutMs: 20_000 };
    for (let i = 0; i < 5; i++) await p(req);
    t = 50_000; // window frees at 60 s: 10 s wait charged to the timeout
    await p(req);
    expect(t).toBe(60_000);
    expect(inner.mock.calls.at(-1)![0].timeoutMs).toBe(10_000);
    for (let i = 0; i < 4; i++) await p(req); // 5 requests at t = 60 s
    t = 115_000; // next slot at 120 s → 5 s wait, but only 3 s of deadline left
    await expect(p({ ...req, timeoutMs: 3_000 })).rejects.toMatchObject({ cls: "PROVIDER_DEADLINE" });
    expect(inner).toHaveBeenCalledTimes(10); // the rejected call never reached the provider
  });

  it("429/quota stops the whole run immediately (no further calls, INCOMPLETE)", async () => {
    let calls = 0;
    const p: Provider = async () => {
      calls++;
      throw new ProviderError("TRANSIENT_RATE", "429 Rate limit exceeded (limit: 5 requests per minute on Free Tier)", 429);
    };
    const r = await runEval({ mode: "live", cfg, provider: p, maxCalls: 48, cases: only("E01", "E02", "E07") });
    expect(calls).toBe(1);
    expect(r).toMatchObject({ status: "INCOMPLETE", budget: { stopped_by: "RATE_LIMITED", calls_used: 1 } });
    expect(r.cases.map((c) => c.repeats.length)).toEqual([1, 0, 0]);
  });

  it("zero cost budget with zero token prices does not stop the run", async () => {
    const r = await runEval({
      mode: "live", cfg, provider: testDoubleProvider, maxCalls: 86, cases: only("E01", "E07"),
      approval: { max_cost_usd: 0, price_per_1m_input_usd: 0, price_per_1m_output_usd: 0 },
    });
    expect(r).toMatchObject({ status: "COMPLETE", budget: { stopped_by: null, est_cost_usd: 0 } });
    expect(r.summary.repeats_run).toBe(10);
  });

  it("onRepeatDone: each finished repeat is reported before the next repeat starts (interruption keeps finished units)", async () => {
    const events: string[] = [];
    const p: Provider = async (req) => { events.push("call"); return testDoubleProvider(req); };
    await runEval({ mode: "live", cfg, provider: p, maxCalls: 20, cases: only("E01", "E07"), repeats: [1, 2],
      onUnit: (u) => events.push(`start ${u}`), onRepeatDone: (u, stages) => events.push(`done ${u} ${stages.length}`) });
    expect(events).toEqual(["start E01#1", "call", "done E01#1 1", "start E01#2", "call", "done E01#2 1",
      "start E07#1", "call", "call", "done E07#1 2", "start E07#2", "call", "call", "done E07#2 2"]);
  });

  it("D-61 cost: reasoning tokens are inside output_tokens and are not added again", async () => {
    const p: Provider = async (req) => ({ ...(await testDoubleProvider(req)), inputTokens: 1000, outputTokens: 500, thoughtTokens: 400 });
    const r = await runEval({ mode: "live", cfg, provider: p, maxCalls: 2, cases: only("E01"), repeats: [1],
      approval: { max_cost_usd: 1, price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5 } });
    expect(r.budget).toMatchObject({ calls_used: 1, est_cost_usd: (1000 * 0.1 + 500 * 0.5) / 1e6 });
  });

  it("D-61 preflight: OpenAI approval/ledger only; worst case per selected unit; Gemini approval refused; key never echoed", () => {
    const dir = mkdtempSync(join(tmpdir(), "gateb-oa-"));
    const approvalPath = join(dir, "openai.json");
    writeFileSync(approvalPath, JSON.stringify({ scope: "OPENAI_SMOKE", provider: "openai", approved_by: "Owner", approved_at: "2026-10-12", account_tier: "paid",
      synthetic_inputs_only: true, data_terms_decision: "paid tier, synthetic only (test)", model: "gpt-6-luna", reasoning_effort: "low",
      fixtures_manifest_sha256: manifestHash(), allowed_units: ["E01#1", "E31#1", "E32#1", "E33#1", "E04#1"], max_requests: 13, max_cost_usd: 1,
      price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5, worst_input_tokens_per_request: 12000, input_token_count_usd_per_request: 0.0001 }));
    const env = { OPENAI_API_KEY: "sk-secret-value-123", MENTOR_PRIMARY_MODEL: "gpt-6-luna" };
    const at = (cases: string[], max: string, o: Record<string, unknown> = {}) =>
      preflight({ ...env, EVAL_MAX_CALLS: max }, { cases: only(...cases), repeats: [1], maxOutputTokens: 2400, approvalPath, usagePath: join(dir, "u.jsonl"), ...o });
    expect(at(["E01"], "2")).toMatchObject({ ready: true, units: ["E01#1"], worst_case_calls: 2, requests_remaining: 13 });
    expect(at(["E31", "E32", "E33"], "6")).toMatchObject({ ready: true, worst_case_calls: 6 });
    expect(at(["E04"], "2")).toMatchObject({ ready: true, units: ["E04#1"], worst_case_calls: 2 });
    expect(at(["E03"], "2").reasons.join()).toMatch(/UNIT_NOT_APPROVED: E03#1/);
    expect(at(["E01"], "2", { repeats: [1, 2] }).reasons.join()).toMatch(/UNIT_NOT_APPROVED: E01#2/);
    expect(at(["E01"], "1").reasons.join()).toMatch(/worst-case 2/);
    expect(JSON.stringify(at(["E01"], "2"))).not.toContain("sk-secret-value-123");
    expect(at(["E01"], "2", { approvalPath: "evals/gate-b-approval.json" }).reasons.join()).toMatch(/bukan approval OpenAI/);
    expect(preflight({ ...env, EVAL_MAX_CALLS: "2", MENTOR_FALLBACK_ENABLED: "true" }, { cases: only("E01"), repeats: [1], maxOutputTokens: 2400, approvalPath, usagePath: join(dir, "u.jsonl") }).ready).toBe(false);
  });
});

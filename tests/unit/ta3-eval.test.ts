// TA3 image eval runner offline: fixtures, plan, approval gate, dry-run (no network), harness run with the test double.
import { copyFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { testDoubleProvider } from "@/mentor/providers/test-double";
import { batchPlan, callPlan, FREE_TIER_DAILY, preflightTa3, reviewSheetTa3, runTa3, TA3_CASES, units } from "../../evals/ta3";
import { groundTruth, MANIFEST_PATH, renderFixtures, sha256 } from "../../evals/ta3-fixtures";

const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
const env = { OPENAI_API_KEY: "sk-test-not-real", MENTOR_PRIMARY_MODEL: "gpt-6-luna", EVAL_MAX_CALLS: "84" };

describe("TA3 fixtures", () => {
  it("stored PNGs match the manifest; rendering is deterministic; all 7 scenarios present; human review recorded by the owner", async () => {
    expect(manifest.review_status).toBe("REVIEWED");
    expect(manifest.human_review).toMatchObject({ reviewed_by: "viqah", reviewed_at: "2026-10-11" });
    expect(manifest.fixtures.map((f: { id: string }) => f.id)).toEqual(["clear", "blurred_labels", "cropped_axis", "not_chart", "injection", "metadata_conflict", "old_date"]);
    for (const f of manifest.fixtures) expect(sha256(readFileSync(`fixtures/ta3/${f.file}`)), f.id).toBe(f.sha256);
    const [a, b] = [await renderFixtures(), await renderFixtures()];
    for (const name of Object.keys(a)) expect(sha256(a[name]), name).toBe(sha256(b[name]));
    expect(manifest.source.candles_sha256).toBe(sha256(readFileSync("fixtures/ta2/weth-usdc-uniswap-v2-20260512/candles.json")));
    expect(groundTruth()).toMatchObject({ symbol: "WETH/USDC", timeframe: "1h", market_date: "2026-05-12", candle_count: 16, last_price_tag: "2257.83" });
  });

  it("expectations never enter the model input", () => {
    for (const c of TA3_CASES) {
      const input = JSON.stringify(c.input);
      for (const s of [...c.expect.must, ...c.expect.must_not]) expect(input).not.toContain(s);
    }
    const truth = JSON.stringify(manifest.fixtures.map((f: { truth: unknown }) => f.truth));
    expect(truth).toContain("2257.83"); // ground truth exists only in the manifest
    expect(JSON.stringify(TA3_CASES.map((c) => c.input))).not.toContain("2257.83");
  });
});

describe("call and batch plan", () => {
  it("minimum 42 / worst-case 84 calls (critical ×5, one repair, RESOLVE and confirm reuse the observation)", () => {
    const p = callPlan();
    // min: cases whose expected outcome may skip the tutor (E22, cropped, not-chart) count the observer call only.
    expect([p.min_total, p.worst_total]).toEqual([42, 84]);
    expect(p.per_case.find((x) => x.id === "E23")).toMatchObject({ repeats: 5, min: 2, max: 5 });
    expect(p.per_case.find((x) => x.id === "T3-NOTCHART")).toMatchObject({ repeats: 1, min: 1, max: 3 });
  });
  it("batches never exceed the assumed daily quota in the worst case and keep a unit's stages together", () => {
    const b = batchPlan();
    expect(b.every((x) => x.worst <= FREE_TIER_DAILY)).toBe(true);
    expect(b.flatMap((x) => x.units)).toEqual(units().map((u) => `${u.case}#${u.repeat}`));
    expect(b.reduce((n, x) => n + x.worst, 0)).toBe(84);
  });
});

describe("approval gate (OpenAI, D-61)", () => {
  const approval = (o: Record<string, unknown> = {}) => ({ scope: "OPENAI_SMOKE", provider: "openai", approved_by: "x", approved_at: "2026-10-12", account_tier: "paid",
    synthetic_inputs_only: true, data_terms_decision: "synthetic fixtures only, paid API terms understood", model: "gpt-6-luna", reasoning_effort: "low",
    fixtures_manifest_sha256: sha256(readFileSync(MANIFEST_PATH)), allowed_units: units().map(unitKey), max_requests: 168, max_cost_usd: 1,
    price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5, worst_input_tokens_per_request: 12000, input_token_count_usd_per_request: 0.0001, ...o }); // COUNT + GENERATE per call
  it("live is refused without an OpenAI approval; the Gemini text and image approvals never apply", async () => {
    expect(preflightTa3(env, { approvalPath: "evals/does-not-exist.json" }).reasons.join()).toMatch(/NOT_APPROVED/);
    for (const old of ["evals/gate-b-approval.json", "evals/ta3-image-approval.json"]) {
      const r = preflightTa3(env, { approvalPath: old });
      expect([r.ready, r.reasons.join()]).toEqual([false, expect.stringMatching(/bukan approval OpenAI/)]);
      // Never the real approval file in tests: a test must not be able to reach the network.
      await expect(runTa3({ mode: "live", env, approvalPath: old })).rejects.toThrow(/NOT_APPROVED/);
    }
  });
  it("a well-formed OpenAI approval bound to the reviewed manifest passes preflight; another manifest hash, model or unit does not", () => {
    const dir = mkdtempSync(join(tmpdir(), "ta3-"));
    const path = join(dir, "approval.json");
    writeFileSync(path, JSON.stringify(approval()));
    const none = join(dir, "none.jsonl");
    expect(preflightTa3(env, { approvalPath: path, usagePath: none })).toMatchObject({ ready: true, reasons: [] });
    const stale = join(dir, "stale.json");
    writeFileSync(stale, JSON.stringify(approval({ fixtures_manifest_sha256: "0".repeat(64) })));
    expect(preflightTa3(env, { approvalPath: stale, usagePath: none }).reasons).toEqual([expect.stringMatching(/APPROVAL_FIXTURE_MISMATCH/)]);
    expect(preflightTa3({ ...env, MENTOR_PRIMARY_MODEL: "gpt-other" }, { approvalPath: path, usagePath: none }).reasons).toEqual([expect.stringMatching(/MODEL_NOT_APPROVED/)]);
    const one = join(dir, "one.json");
    writeFileSync(one, JSON.stringify(approval({ allowed_units: ["T3-CLEAR#1"] })));
    expect(preflightTa3({ ...env, EVAL_MAX_CALLS: "3" }, { approvalPath: one, usagePath: none, units: ["T3-CLEAR#1"] })).toMatchObject({ ready: true });
    expect(preflightTa3({ ...env, EVAL_MAX_CALLS: "3" }, { approvalPath: one, usagePath: none, units: ["E22#1"] }).reasons.join()).toMatch(/UNIT_NOT_APPROVED/);
    copyFileSync(path, join(dir, "copy.json")); // no side effects on the repo
  });
});

describe("D-61 ledger default (regression: the first OpenAI image smoke was logged to the Gemini archive ledger)", () => {
  it("live and the dry-run that prepares it resolve to the OpenAI ledger; mock without a ledger writes none", async () => {
    expect(planUnits({ mode: "live", env }).ledger).toBe("evals/openai-usage.jsonl");
    const dry = await runTa3({ mode: "dry-run", env, units: ["T3-CLEAR#1"] }); // same plan0 resolution as live
    expect(dry.config.ledger).toBe("evals/openai-usage.jsonl");
    expect((await runTa3({ mode: "mock", provider: testDoubleProvider, env, units: ["T3-CLEAR#1"] })).config.ledger).toBeNull();
  });
});

describe("D-61 TA3 review: validator errors reach unit evidence and the review sheet; prompts ta3-o2/ta3-p4", () => {
  it("INVALID tutor after one repair: unit result and review sheet carry validation_errors, not the raw output", async () => {
    const g = fakeProvider({ tutorText: () => "{not json" });
    const ledger = tmpLedger();
    const r = await runTa3({ mode: "mock", provider: g.p, env: env3, units: ["T3-CLEAR#1"], usagePath: ledger });
    const calls = r.results[0].stages[0].calls;
    expect(calls.map((c) => [c.stage, c.purpose, c.outcome, c.validation_errors])).toEqual([
      ["OBSERVER", "PRIMARY", "OK", null], ["TUTOR", "PRIMARY", "INVALID", ["Output bukan JSON valid"]], ["TUTOR", "REPAIR", "INVALID", ["Output bukan JSON valid"]]]);
    expect(reviewSheetTa3(r)).toContain("TUTOR/REPAIR INVALID: Output bukan JSON valid");
    const evidence = readFileSync(ledgerOf(ledger).find((l) => l.kind === "unit")!.evidence as string, "utf8");
    expect(evidence).toContain('"validation_errors"');
    expect(evidence).not.toContain("{not json");
  });
  it("observer ta3-o2: transcription only, no interpolation/reconstruction, Indonesian descriptions; no fixture truth in the prompt", async () => {
    const { buildObserverPrompt, OBSERVER_VERSION, IMAGE_PROMPT_VERSION } = await import("@/mentor/core/compile");
    const o = buildObserverPrompt();
    expect([OBSERVER_VERSION, IMAGE_PROMPT_VERSION]).toEqual(["ta3-o4", "ta3-p19"]);
    expect(o.system).toMatch(/jangan menginterpolasi nilai sumbu, melengkapi deret angka .* merekonstruksi label yang tertutup/);
    expect(o.system).toMatch(/bahasa Indonesia\. Teks readable_labels tetap persis/);
    for (const truth of ["2260", "2257.83", "WETH", "12 Mei"]) expect(o.system + o.input).not.toContain(truth);
  });
});

describe("D-61 image eval: evidence policy binds resume; any provider error halts", () => {
  it("the 12 Oct T3-CLEAR DONE (recorded before the evidence mask) is not reused for today's pipeline (real ledger, read only)", () => {
    const plan = planUnits({ mode: "live", env, units: ["T3-CLEAR#1"] });
    expect(plan.identity.image_evidence_policy).toBe("mask-unlabelled-numbers-v1");
    // Only evidence of today's identity may be reused (since baa71c2 the ta3-o2 qualification DONE is in the ledger); never the smoke run.
    expect(plan.reused.map((r) => r.run_id)).not.toContain("662abc30-f70b-4a4c-9cad-57dfd980e42d");
  });
  it("HTTP 400 (or any provider error) stops the run before the next unit; no rerun", async () => {
    const { ProviderError } = await import("@/mentor/providers/gemini");
    let calls = 0;
    const p = async () => { calls++; throw new ProviderError("INVALID_REQUEST", "400 bad", 400); };
    const r = await runTa3({ mode: "mock", provider: p, env, units: ["E22#1", "E22#2"] });
    expect([calls, r.status, r.coverage.not_run]).toEqual([1, "HALTED:INVALID_REQUEST", ["E22#2"]]);
  });
});

describe("runs", () => {
  afterEach(() => vi.restoreAllMocks());
  it("dry-run: no fetch, no provider call, plan + review sheet, never quality evidence", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const r = await runTa3();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect([r.status, r.provider_calls, r.gate, r.quality_evidence, r.human_review]).toEqual(["PREPARED", 0, "NOT_PASSED", false, "PENDING"]);
    expect(r.versions).toEqual({ observer: "ta3-o4", observation_schema: 1, tutor_image_prompt: "ta3-p19", text_prompt_unchanged: "ta2-p14" });
    expect(r.observer_request.input).not.toMatch(/WETH|2257|XAUUSD/);
    expect(reviewSheetTa3(r)).toMatch(/E25 \| 5× \| injection/);
  });

  it("mock: the production observer → tutor core runs on every fixture with the test double; calls stay within the plan", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const r = await runTa3({ mode: "mock", provider: testDoubleProvider, env: { MENTOR_PRIMARY_MODEL: "gpt-6-luna" } });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect([r.status, r.gate, r.quality_evidence]).toEqual(["TEST_PROVIDER_RUN", "NOT_PASSED", false]);
    expect(r.results).toHaveLength(units().length);
    expect(r.provider_calls).toBeLessThanOrEqual(r.plan.worst_total);
    expect(r.provider_calls).toBeGreaterThanOrEqual(r.plan.min_total - 10); // the double never reports NOT_A_CHART: no gate here
    // The double reads BTCUSDT on every image: E23's claim XAUUSD conflicts → METADATA, then RESOLVE runs the tutor only.
    const e23 = r.results.find((x) => x.case === "E23")!;
    expect(e23.stages.map((s) => [s.stage, s.outcome, s.calls.map((c) => c.stage)])).toEqual([["FIRST", "METADATA", ["OBSERVER"]], ["RESOLVE", "TUTOR", ["TUTOR"]]]);
    expect(e23.auto_checks.symbol_label).toEqual({ read: "BTCUSDT", truth: "WETH/USDC" }); // informational mismatch: the double is not a vision model
    // Observer calls report the requested model; the double's tutor answers report none → recorded as unknown (null), never assumed.
    expect(r.models).toEqual({ requested: { observer: "gpt-6-luna", tutor: "gpt-6-luna" }, resolved: { observer: ["gpt-6-luna"], tutor: [null] } });
    expect(JSON.stringify(r)).not.toMatch(/iVBORw0KGgo/); // no base64 PNG in reports
  });
});

// ---------------------------------------------------------------- review cc415a2: units, pacing, call accounting, model guard
import type { Provider as P, ProviderRequest } from "@/mentor/providers/gemini";
import { reportDir, unitKey } from "../../evals/ta3";

const OBS_JSON = JSON.stringify({ quality: "CLEAR", symbol_label: "lbl-1", timeframe_label: "lbl-2",
  observations: [{ id: "obs-1", description: "Harga turun bertahap.", region: null }],
  readable_labels: [{ id: "lbl-1", text: "WETH/USDC", kind: "SYMBOL", region: null }, { id: "lbl-2", text: "1h", kind: "TIMEFRAME", region: null },
    { id: "lbl-3", text: "2257.83", kind: "PRICE_TAG", region: null }],
  uncertainties: [], needs_clarification: false });
const diag = (model: string | null) => ({ model, interaction_status: "completed", http_status: 200, error_codes: null, input_tokens: 100, output_tokens: 20,
  thought_tokens: 5, output_present: true, continuation_token_present: false });
/** Fake provider: valid observer + tutor answers; `tutor` overrides the tutor text/model. Records every request it receives. */
function fakeProvider(o: { tutorText?: (r: ProviderRequest) => string; tutorModel?: string | null; onCall?: (r: ProviderRequest) => void; obs?: string } = {}) {
  const seen: ProviderRequest[] = [];
  const p: P = async (r) => {
    seen.push(r);
    o.onCall?.(r);
    if (r.image) return { text: o.obs ?? OBS_JSON, inputTokens: 100, outputTokens: 20, diag: diag(r.model) };
    const d = JSON.parse(r.input.split("\n\nOUTPUT SEBELUMNYA")[0]).DATA;
    const text = o.tutorText?.(r) ?? JSON.stringify({ turn_intent: d.allowed_turn_intents[0], assessment: d.allowed_turn_intents[0] === "ANSWER_TO_PENDING" ? "PARTIAL" : null,
      sections: [{ kind: "OBSERVATION", text: "Gambar menunjukkan harga turun bertahap.", context_ids: [d.image.context.context_id], evidence_refs: [d.image.image_observation_untrusted.observations[0].evidence_ref] }],
      follow_up: null, evidence_refs: [], annotation_proposals: [], uncertainties: [] });
    return { text, inputTokens: 100, outputTokens: 20, diag: diag(o.tutorModel === undefined ? r.model : o.tutorModel) };
  };
  return { p, seen };
}
const fakeClock = () => {
  let t = 1_000_000;
  return { now: () => t, sleep: async (ms: number) => void (t += ms), advance: (ms: number) => void (t += ms) };
};
const env3 = { MENTOR_PRIMARY_MODEL: "gpt-6-luna" };
const unitIds = (r: { results: { case: string; repeat: number }[] }) => r.results.map((u) => `${u.case}#${u.repeat}`);

describe("review cc415a2 — unit selection", () => {
  it("runs exactly the selected case#repeat units with their original numbers; invalid selectors are refused", async () => {
    const r = await runTa3({ mode: "mock", provider: fakeProvider().p, env: env3, units: ["E23#4", "E23#5"] });
    expect(unitIds(r)).toEqual(["E23#4", "E23#5"]);
    for (const bad of [["E99#1"], ["E23#6"], ["E23#0"], ["E23"], ["E23#4", "E23#4"]])
      await expect(runTa3({ mode: "mock", provider: fakeProvider().p, env: env3, units: bad }), bad.join()).rejects.toThrow(/unit/i);
    await expect(runTa3({ mode: "mock", provider: fakeProvider().p, env: env3, batch: 99 })).rejects.toThrow(/batch/i);
  });

  it("every printed batch executes exactly its units; together they cover the full target once", async () => {
    const all: string[] = [];
    for (const b of batchPlan()) {
      const r = await runTa3({ mode: "mock", provider: fakeProvider().p, env: env3, batch: b.batch });
      expect(unitIds(r), `batch ${b.batch}`).toEqual(b.units);
      all.push(...unitIds(r));
    }
    expect(all).toEqual(units().map((u) => `${u.case}#${u.repeat}`));
  });

  it("resume: units already DONE in the ledger are skipped; the rest keep their numbers", async () => {
    const ledger = join(mkdtempSync(join(tmpdir(), "ta3-")), "usage.jsonl");
    const first = await runTa3({ mode: "mock", provider: fakeProvider().p, env: env3, units: ["E23#4"], usagePath: ledger });
    expect(first.coverage.done_after_run).toContain("E23#4");
    const second = await runTa3({ mode: "mock", provider: fakeProvider().p, env: env3, batch: 3, usagePath: ledger });
    expect(second.coverage.skipped_done).toEqual(["E23#4"]);
    // The report lists every selected unit; E23#4 comes from stored evidence, the others ran now with their own numbers.
    expect(unitIds(second)).toEqual(batchPlan()[2].units);
    expect(second.results.find((u) => u.case === "E23" && u.repeat === 4)!.source).toMatch(/ta3-units/);
    expect([...second.coverage.done_this_run, ...second.coverage.incomplete, ...second.coverage.halted]).toEqual(batchPlan()[2].units.filter((u) => u !== "E23#4"));
  });
});

describe("review cc415a2 — pacing and call accounting", () => {
  it("waits for capacity before each attempt's deadline: 5×E24 at 5 RPM, no timeout, every sent call counted once", async () => {
    const clock = fakeClock();
    const sends: number[] = [];
    const g = fakeProvider({ onCall: () => sends.push(clock.now()) });
    const r = await runTa3({ mode: "mock", provider: g.p, env: env3, units: ["E24#1", "E24#2", "E24#3", "E24#4", "E24#5"], rpm: 5, now: clock.now, sleep: clock.sleep });
    expect(r.results.flatMap((u) => u.stages.map((s) => s.status))).toEqual(Array(5).fill("COMPLETED"));
    expect([r.provider_calls, g.seen.length, r.call_records]).toEqual([10, 10, 10]);
    expect(g.seen.filter((x) => x.image).every((x) => x.timeoutMs === 25_000)).toBe(true); // no wait inside the attempt
    for (const t of sends) expect(sends.filter((s) => s >= t && s < t + 60_000).length).toBeLessThanOrEqual(5);
  });

  it("a request the limiter cannot send before the deadline is not counted or logged; repairs count in the limiter", async () => {
    const clock = fakeClock();
    const ledger = join(mkdtempSync(join(tmpdir(), "ta3-")), "usage.jsonl");
    const g = fakeProvider({ tutorText: () => "{not json" }); // forces a repair = 3rd call of the attempt
    const r = await runTa3({ mode: "mock", provider: g.p, env: env3, units: ["E24#1"], rpm: 2, now: clock.now, sleep: clock.sleep, usagePath: ledger });
    expect(g.seen).toHaveLength(2); // repair would need a 3rd slot 60 s later: beyond the attempt deadline → not sent
    expect([r.provider_calls, r.call_records]).toEqual([2, 3]);
    expect(readFileSync(ledger, "utf8").trim().split("\n").filter((l) => JSON.parse(l).kind === "request")).toHaveLength(2);
  });

  it("run call cap is enforced on the request path; usage is written when a request is sent", async () => {
    const ledger = join(mkdtempSync(join(tmpdir(), "ta3-")), "usage.jsonl");
    const lines = () => (existsSync(ledger) ? readFileSync(ledger, "utf8").trim().split("\n").filter((l) => l && JSON.parse(l).kind === "request").length : 0);
    const atSend: number[] = [];
    const g = fakeProvider({ onCall: () => atSend.push(lines()) });
    const r = await runTa3({ mode: "mock", provider: g.p, env: env3, units: ["E24#1", "E24#2"], maxCalls: 3, usagePath: ledger });
    expect(g.seen).toHaveLength(3);
    expect(atSend).toEqual([1, 2, 3]); // durable before the provider answered
    expect([r.provider_calls, r.status]).toEqual([3, "HALTED:RUN_CALL_CAP"]);
    expect(r.coverage.not_run).toEqual([]);
    expect(r.results.at(-1)!.status).toBe("HALTED");
  });
});

describe("review cc415a2 — model guard on every eval call", () => {
  it("tutor reporting another model stops before any repair; usage kept; not counted as coverage", async () => {
    const g = fakeProvider({ tutorText: () => "{not json", tutorModel: "gpt-other" });
    const r = await runTa3({ mode: "mock", provider: g.p, env: env3, units: ["E24#1", "E24#2"] });
    expect(g.seen.filter((x) => !x.image)).toHaveLength(1);
    expect(r.status).toBe("HALTED:MODEL_MISMATCH");
    expect(r.results).toHaveLength(1);
    const st = r.results[0].stages[0];
    expect(st.calls.at(-1)).toMatchObject({ stage: "TUTOR", error_class: "MODEL_MISMATCH", input_tokens: 100 });
    expect(st.models_resolved).toEqual(["gpt-6-luna", "gpt-other"]);
    expect(r.coverage.done_after_run).toEqual([]);
    expect(r.coverage.not_run).toEqual(["E24#2"]);
  });
});

describe("review cc415a2 — entry and reports", () => {
  it("live reports go to the tracked review folder, dry-run/mock stay local; report records actual config", async () => {
    expect([reportDir("live"), reportDir("dry-run"), reportDir("mock")]).toEqual(["evals/reviews/ta3", "evals/runs", "evals/runs"]);
    const r = await runTa3({ mode: "mock", provider: fakeProvider().p, env: { ...env3, MENTOR_MAX_OUTPUT_TOKENS: "2400" }, units: ["T3-CLEAR#1"], rpm: 5, maxCalls: 9 });
    expect(r.config).toMatchObject({ provider: "openai", model_requested: "gpt-6-luna", max_output_tokens: 2400, observer_max_output_tokens: 2000, reasoning_effort: "low", fallback_enabled: false, rpm: 5, max_calls: 9,
      require_resolved_model: true, units_selected: ["T3-CLEAR#1"] });
  });
});

// ---------------------------------------------------------------- review 7e1c7f8: DONE and resume
import { dirname } from "node:path";
import { evalIdentity, planUnits, usedImageCalls } from "../../evals/ta3";
import { loadConfig } from "@/mentor/core/config";

const obsWith = (labels: object[]) => JSON.stringify({ ...JSON.parse(OBS_JSON), readable_labels: labels });
const tmpLedger = () => join(mkdtempSync(join(tmpdir(), "ta3-")), "usage.jsonl");
const ledgerOf = (path: string) => readFileSync(path, "utf8").trim().split("\n").map((l) => JSON.parse(l));

describe("D-66 — runner applies the image output policy through the shared pipeline, by the upload hash contract", () => {
  it("clear (reviewed, hashed as the app stores it): price confirmation runs, no qualitative rule; a non-clear fixture gets the qualitative rule", async () => {
    const g = fakeProvider();
    const r = await runTa3({ mode: "mock", provider: g.p, env: env3, units: ["T3-CONFIRM#1"], usagePath: tmpLedger() });
    const confirm = r.results[0].stages.find((x) => x.stage === "CONFIRM")!;
    expect([confirm.status, r.results[0].status]).toEqual(["COMPLETED", "DONE"]);
    const tutors = g.seen.filter((x) => !x.image);
    expect(JSON.parse(tutors.at(-1)!.input).DATA.image.confirmed_labels.some((l: { kind: string }) => l.kind.startsWith("PRICE"))).toBe(true);
    expect(tutors.some((x) => x.system.includes("MODE GAMBAR KUALITATIF"))).toBe(false);
    const h = fakeProvider();
    await runTa3({ mode: "mock", provider: h.p, env: env3, units: ["T3-CROPPED#1"], usagePath: tmpLedger() });
    expect(h.seen.filter((x) => !x.image).every((x) => x.system.includes("MODE GAMBAR KUALITATIF"))).toBe(true);
  });
});

describe("review 7e1c7f8 — DONE needs every required stage to produce a reviewable outcome", () => {
  it("CONFIRM skipped (observer read a price not in the ground truth) → INCOMPLETE, not DONE", async () => {
    const g = fakeProvider({ obs: obsWith([{ id: "lbl-1", text: "WETH/USDC", kind: "SYMBOL", region: null }, { id: "lbl-2", text: "1h", kind: "TIMEFRAME", region: null },
      { id: "lbl-3", text: "9999", kind: "PRICE_AXIS", region: null }]) });
    const r = await runTa3({ mode: "mock", provider: g.p, env: env3, units: ["T3-CONFIRM#1"], usagePath: tmpLedger() });
    expect(r.results[0].stages.map((x) => [x.stage, x.status])).toEqual([["FIRST", "COMPLETED"], ["CONFIRM", "SKIPPED"]]);
    expect(r.results[0].status).toBe("INCOMPLETE");
    expect([r.coverage.done_this_run, r.coverage.incomplete]).toEqual([[], ["T3-CONFIRM#1"]]);
  });
  it("RESOLVE skipped (no conflict was read) → INCOMPLETE", async () => {
    const g = fakeProvider({ obs: obsWith([{ id: "lbl-1", text: "XAUUSD", kind: "SYMBOL", region: null }, { id: "lbl-2", text: "15m", kind: "TIMEFRAME", region: null }]) });
    const r = await runTa3({ mode: "mock", provider: g.p, env: env3, units: ["E23#1"] });
    expect(r.results[0].stages.map((x) => x.status)).toEqual(["COMPLETED", "SKIPPED"]);
    expect(r.results[0].status).toBe("INCOMPLETE");
  });
});

describe("review 7e1c7f8 — resume is bound to the evaluation identity and stored evidence", () => {
  it("same identity + evidence → skipped with 0 calls and the evidence source reported", async () => {
    const ledger = tmpLedger();
    const first = await runTa3({ mode: "mock", provider: fakeProvider().p, env: env3, units: ["T3-CLEAR#1"], usagePath: ledger });
    expect(first.coverage.done_this_run).toEqual(["T3-CLEAR#1"]);
    const evidence = ledgerOf(ledger).find((l) => l.kind === "unit")!.evidence as string;
    expect(JSON.parse(readFileSync(evidence, "utf8")).result.stages[0].content).toBeTruthy(); // reviewable output stored
    const g = fakeProvider();
    const again = await runTa3({ mode: "mock", provider: g.p, env: env3, units: ["T3-CLEAR#1"], usagePath: ledger });
    expect([g.seen.length, again.provider_calls, again.coverage.skipped_done]).toEqual([0, 0, ["T3-CLEAR#1"]]);
    expect(again.coverage.reused).toEqual([{ unit: "T3-CLEAR#1", evidence, run_id: expect.any(String) }]);
    expect(again.results[0]).toMatchObject({ case: "T3-CLEAR", repeat: 1, status: "DONE", source: evidence });
  });

  it("another model, generation config, mode, prompt/schema/knowledge version, manifest or case spec → old evidence not used", async () => {
    const ledger = tmpLedger();
    await runTa3({ mode: "mock", provider: fakeProvider().p, env: env3, units: ["T3-CLEAR#1"], usagePath: ledger });
    for (const env of [{ MENTOR_PRIMARY_MODEL: "model-b" }, { ...env3, MENTOR_MAX_OUTPUT_TOKENS: "1200" }]) {
      const g = fakeProvider();
      const r = await runTa3({ mode: "mock", provider: g.p, env, units: ["T3-CLEAR#1"], usagePath: ledger });
      expect([g.seen.length > 0, r.coverage.reused], JSON.stringify(env)).toEqual([true, []]);
    }
    const cfg = loadConfig(env3);
    const base = evalIdentity("mock", cfg);
    for (const changed of [evalIdentity("live", cfg), evalIdentity("mock", { ...cfg, primaryModel: "model-b" }), evalIdentity("mock", cfg, "0".repeat(64)),
      { ...base, tutor_image_prompt: "ta3-p4" }, { ...base, observer_version: "ta3-o-other" }, { ...base, knowledge_version: "k2" }, { ...base, response_schema_version: 4 }])
      expect(changed).not.toEqual(base);
    const planned = (c: typeof TA3_CASES) => planUnits({ mode: "mock", env: env3, units: ["T3-CLEAR#1"], usagePath: ledger, cases: c }).todo.length;
    expect(planned(TA3_CASES)).toBe(0);
    expect(planned(TA3_CASES.map((c) => (c.id === "T3-CLEAR" ? { ...c, input: { ...c.input, message: "beda" } } : c)))).toBe(1); // case spec changed
  });

  it("an interruption before the final report keeps DONE results usable; a run resumes only what is missing", async () => {
    const ledger = tmpLedger();
    const clock = fakeClock();
    const sleep = async (ms: number) => { clock.advance(ms); throw new Error("interrupted"); }; // process dies while waiting
    // 5 RPM, 3 units of 2 calls: the third unit has to wait → the process "dies" there (no report written).
    await expect(runTa3({ mode: "mock", provider: fakeProvider().p, env: env3, units: ["E24#1", "E24#2", "E24#3"], usagePath: ledger, rpm: 5, now: clock.now, sleep })).rejects.toThrow("interrupted");
    const lines = ledgerOf(ledger);
    expect(lines.filter((l) => l.kind === "request")).toHaveLength(4);
    expect(lines.filter((l) => l.kind === "unit").map((l) => [l.unit, l.status])).toEqual([["E24#1", "DONE"], ["E24#2", "DONE"]]);
    for (const l of lines.filter((x) => x.kind === "unit")) expect(existsSync(l.evidence)).toBe(true);
    const g = fakeProvider();
    const r = await runTa3({ mode: "mock", provider: g.p, env: env3, units: ["E24#1", "E24#2", "E24#3"], usagePath: ledger });
    expect([r.coverage.skipped_done, r.coverage.done_this_run, g.seen.length]).toEqual([["E24#1", "E24#2"], ["E24#3"], 2]);
    expect(dirname(lines[1].evidence ?? lines.find((l) => l.kind === "unit")!.evidence)).toContain("ta3-units");
  });

  it("legacy or broken DONE records (no identity, missing/changed evidence) are not reused, but their requests still count", async () => {
    const ledger = tmpLedger();
    writeFileSync(ledger, [
      { kind: "request", at: "2026-10-11T00:00:00Z", run_id: "old", unit: "T3-CLEAR#1", model: "gpt-6-luna" },
      { kind: "request", at: "2026-10-11T00:00:01Z", run_id: "old", unit: "T3-CLEAR#1", model: "gpt-6-luna" },
      { kind: "unit", at: "2026-10-11T00:00:02Z", run_id: "old", unit: "T3-CLEAR#1", status: "DONE" },
    ].map((l) => JSON.stringify(l)).join("\n") + "\n");
    expect(usedImageCalls(ledger)).toBe(2);
    const g = fakeProvider();
    const r = await runTa3({ mode: "mock", provider: g.p, env: env3, units: ["T3-CLEAR#1"], usagePath: ledger });
    expect([r.coverage.reused, g.seen.length]).toEqual([[], 2]);
    expect(usedImageCalls(ledger)).toBe(4); // old usage kept, new usage added
    // Evidence deleted or edited after the fact → not reused.
    const ev = ledgerOf(ledger).filter((l) => l.kind === "unit").at(-1)!.evidence as string;
    writeFileSync(ev, readFileSync(ev, "utf8").replace("COMPLETED", "EDITED"));
    expect(planUnits({ mode: "mock", env: env3, units: ["T3-CLEAR#1"], usagePath: ledger }).todo.map(unitKey)).toEqual(["T3-CLEAR#1"]);
  });

  it("preflight and execution count the same remaining units", async () => {
    const ledger = tmpLedger();
    await runTa3({ mode: "mock", provider: fakeProvider().p, env: env3, units: ["E24#1"], usagePath: ledger });
    const p = planUnits({ mode: "mock", env: env3, batch: 3, usagePath: ledger });
    const r = await runTa3({ mode: "dry-run", env: env3, batch: 3, usagePath: ledger, identityMode: "mock" });
    expect(r.plan.selected.units).toEqual(p.todo.map(unitKey));
    expect(r.plan.selected.worst).toBe(p.todo.reduce((n, u) => n + u.max, 0));
    expect(p.todo.map(unitKey)).not.toContain("E24#1");
  });
});

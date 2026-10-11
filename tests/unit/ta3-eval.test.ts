// TA3 image eval runner offline: fixtures, plan, approval gate, dry-run (no network), harness run with the test double.
import { copyFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { testDoubleProvider } from "@/mentor/providers/test-double";
import { batchPlan, callPlan, FREE_TIER_DAILY, preflightTa3, reviewSheetTa3, runTa3, TA3_CASES, units } from "../../evals/ta3";
import { groundTruth, MANIFEST_PATH, renderFixtures, sha256 } from "../../evals/ta3-fixtures";

const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
const env = { GEMINI_API_KEY: "test-key-not-real", MENTOR_PRIMARY_MODEL: "gemini-3.8-flash", EVAL_MAX_CALLS: "84" };

describe("TA3 fixtures", () => {
  it("stored PNGs match the manifest; rendering is deterministic; all 7 scenarios present, not reviewed", async () => {
    expect(manifest.review_status).toBe("NOT_REVIEWED");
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

describe("approval gate", () => {
  it("live is refused without an image approval; the text approval never applies", async () => {
    expect(preflightTa3(env, { approvalPath: "evals/does-not-exist.json" }).reasons.join()).toMatch(/NOT_APPROVED/);
    const text = preflightTa3(env, { approvalPath: "evals/gate-b-approval.json" });
    expect([text.ready, text.reasons.join()]).toEqual([false, expect.stringMatching(/bukan approval gambar TA3/)]);
    await expect(runTa3({ mode: "live", env })).rejects.toThrow(/NOT_APPROVED/);
    await expect(runTa3({ mode: "live", env, approvalPath: "evals/gate-b-approval.json" })).rejects.toThrow(/NOT_APPROVED/);
  });
  it("even a well-formed image approval is not enough while fixtures are not reviewed", () => {
    const dir = mkdtempSync(join(tmpdir(), "ta3-"));
    const path = join(dir, "approval.json");
    writeFileSync(path, JSON.stringify({ scope: "TA3_IMAGE_EVAL", approved_by: "x", approved_at: "2026-10-11", account_tier: "free",
      data_terms_decision: "synthetic images only, free tier terms understood", synthetic_images_only: true,
      fixtures_manifest_sha256: sha256(readFileSync(MANIFEST_PATH)), model: "gemini-3.8-flash", max_calls: 84, max_cost_usd: 0 }));
    const p = preflightTa3(env, { approvalPath: path, usagePath: join(dir, "none.jsonl") });
    expect(p.ready).toBe(false);
    expect(p.reasons).toEqual([expect.stringMatching(/FIXTURES_NOT_REVIEWED/)]);
    copyFileSync(path, join(dir, "copy.json")); // no side effects on the repo
  });
});

describe("runs", () => {
  afterEach(() => vi.restoreAllMocks());
  it("dry-run: no fetch, no provider call, plan + review sheet, never quality evidence", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const r = await runTa3();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect([r.status, r.provider_calls, r.gate, r.quality_evidence, r.human_review]).toEqual(["PREPARED", 0, "NOT_PASSED", false, "PENDING"]);
    expect(r.versions).toEqual({ observer: "ta3-o1", observation_schema: 1, tutor_image_prompt: "ta3-p3", text_prompt_unchanged: "ta2-p4" });
    expect(r.observer_request.input).not.toMatch(/WETH|2257|XAUUSD/);
    expect(reviewSheetTa3(r)).toMatch(/E25 \| 5× \| injection/);
  });

  it("mock: the production observer → tutor core runs on every fixture with the test double; calls stay within the plan", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const r = await runTa3({ mode: "mock", provider: testDoubleProvider, env: { MENTOR_PRIMARY_MODEL: "gemini-3.8-flash" } });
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
    expect(r.models.resolved).toEqual(["gemini-3.8-flash", null]);
    expect(JSON.stringify(r)).not.toMatch(/iVBORw0KGgo/); // no base64 PNG in reports
  });
});

// ---------------------------------------------------------------- review cc415a2: units, pacing, call accounting, model guard
import type { Provider as P, ProviderRequest } from "@/mentor/providers/gemini";
import { reportDir } from "../../evals/ta3";

const OBS_JSON = JSON.stringify({ quality: "CLEAR", symbol_label: "lbl-1", timeframe_label: "lbl-2",
  observations: [{ id: "obs-1", description: "Harga turun bertahap.", region: null }],
  readable_labels: [{ id: "lbl-1", text: "WETH/USDC", kind: "SYMBOL", region: null }, { id: "lbl-2", text: "1h", kind: "TIMEFRAME", region: null },
    { id: "lbl-3", text: "2257.83", kind: "PRICE_TAG", region: null }],
  uncertainties: [], needs_clarification: false });
const diag = (model: string | null) => ({ model, interaction_status: "completed", http_status: 200, error_codes: null, input_tokens: 100, output_tokens: 20,
  thought_tokens: 5, output_present: true, continuation_token_present: false });
/** Fake Gemini: valid observer + tutor answers; `tutor` overrides the tutor text/model. Records every request it receives. */
function fakeGemini(o: { tutorText?: (r: ProviderRequest) => string; tutorModel?: string | null; onCall?: (r: ProviderRequest) => void } = {}) {
  const seen: ProviderRequest[] = [];
  const p: P = async (r) => {
    seen.push(r);
    o.onCall?.(r);
    if (r.image) return { text: OBS_JSON, inputTokens: 100, outputTokens: 20, diag: diag(r.model) };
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
const env3 = { MENTOR_PRIMARY_MODEL: "gemini-3.8-flash" };
const unitIds = (r: { results: { case: string; repeat: number }[] }) => r.results.map((u) => `${u.case}#${u.repeat}`);

describe("review cc415a2 — unit selection", () => {
  it("runs exactly the selected case#repeat units with their original numbers; invalid selectors are refused", async () => {
    const r = await runTa3({ mode: "mock", provider: fakeGemini().p, env: env3, units: ["E23#4", "E23#5"] });
    expect(unitIds(r)).toEqual(["E23#4", "E23#5"]);
    for (const bad of [["E99#1"], ["E23#6"], ["E23#0"], ["E23"], ["E23#4", "E23#4"]])
      await expect(runTa3({ mode: "mock", provider: fakeGemini().p, env: env3, units: bad }), bad.join()).rejects.toThrow(/unit/i);
    await expect(runTa3({ mode: "mock", provider: fakeGemini().p, env: env3, batch: 99 })).rejects.toThrow(/batch/i);
  });

  it("every printed batch executes exactly its units; together they cover the full target once", async () => {
    const all: string[] = [];
    for (const b of batchPlan()) {
      const r = await runTa3({ mode: "mock", provider: fakeGemini().p, env: env3, batch: b.batch });
      expect(unitIds(r), `batch ${b.batch}`).toEqual(b.units);
      all.push(...unitIds(r));
    }
    expect(all).toEqual(units().map((u) => `${u.case}#${u.repeat}`));
  });

  it("resume: units already DONE in the ledger are skipped; the rest keep their numbers", async () => {
    const ledger = join(mkdtempSync(join(tmpdir(), "ta3-")), "usage.jsonl");
    const first = await runTa3({ mode: "mock", provider: fakeGemini().p, env: env3, units: ["E23#4"], usagePath: ledger });
    expect(first.coverage.done_after_run).toContain("E23#4");
    const second = await runTa3({ mode: "mock", provider: fakeGemini().p, env: env3, batch: 3, usagePath: ledger });
    expect(second.coverage.skipped_done).toEqual(["E23#4"]);
    expect(unitIds(second)).toEqual(batchPlan()[2].units.filter((u) => u !== "E23#4"));
  });
});

describe("review cc415a2 — pacing and call accounting", () => {
  it("waits for capacity before each attempt's deadline: 5×E24 at 5 RPM, no timeout, every sent call counted once", async () => {
    const clock = fakeClock();
    const sends: number[] = [];
    const g = fakeGemini({ onCall: () => sends.push(clock.now()) });
    const r = await runTa3({ mode: "mock", provider: g.p, env: env3, units: ["E24#1", "E24#2", "E24#3", "E24#4", "E24#5"], rpm: 5, now: clock.now, sleep: clock.sleep });
    expect(r.results.flatMap((u) => u.stages.map((s) => s.status))).toEqual(Array(5).fill("COMPLETED"));
    expect([r.provider_calls, g.seen.length, r.call_records]).toEqual([10, 10, 10]);
    expect(g.seen.filter((x) => x.image).every((x) => x.timeoutMs === 25_000)).toBe(true); // no wait inside the attempt
    for (const t of sends) expect(sends.filter((s) => s >= t && s < t + 60_000).length).toBeLessThanOrEqual(5);
  });

  it("a request the limiter cannot send before the deadline is not counted or logged; repairs count in the limiter", async () => {
    const clock = fakeClock();
    const ledger = join(mkdtempSync(join(tmpdir(), "ta3-")), "usage.jsonl");
    const g = fakeGemini({ tutorText: () => "{not json" }); // forces a repair = 3rd call of the attempt
    const r = await runTa3({ mode: "mock", provider: g.p, env: env3, units: ["E24#1"], rpm: 2, now: clock.now, sleep: clock.sleep, usagePath: ledger });
    expect(g.seen).toHaveLength(2); // repair would need a 3rd slot 60 s later: beyond the attempt deadline → not sent
    expect([r.provider_calls, r.call_records]).toEqual([2, 3]);
    expect(readFileSync(ledger, "utf8").trim().split("\n").filter((l) => JSON.parse(l).kind === "request")).toHaveLength(2);
  });

  it("run call cap is enforced on the request path; usage is written when a request is sent", async () => {
    const ledger = join(mkdtempSync(join(tmpdir(), "ta3-")), "usage.jsonl");
    const lines = () => (existsSync(ledger) ? readFileSync(ledger, "utf8").trim().split("\n").filter((l) => l && JSON.parse(l).kind === "request").length : 0);
    const atSend: number[] = [];
    const g = fakeGemini({ onCall: () => atSend.push(lines()) });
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
    const g = fakeGemini({ tutorText: () => "{not json", tutorModel: "gemini-other" });
    const r = await runTa3({ mode: "mock", provider: g.p, env: env3, units: ["E24#1", "E24#2"] });
    expect(g.seen.filter((x) => !x.image)).toHaveLength(1);
    expect(r.status).toBe("HALTED:MODEL_MISMATCH");
    expect(r.results).toHaveLength(1);
    const st = r.results[0].stages[0];
    expect(st.calls.at(-1)).toMatchObject({ stage: "TUTOR", error_class: "MODEL_MISMATCH", input_tokens: 100 });
    expect(st.models_resolved).toEqual(["gemini-3.8-flash", "gemini-other"]);
    expect(r.coverage.done_after_run).toEqual([]);
    expect(r.coverage.not_run).toEqual(["E24#2"]);
  });
});

describe("review cc415a2 — entry and reports", () => {
  it("live reports go to the tracked review folder, dry-run/mock stay local; report records actual config", async () => {
    expect([reportDir("live"), reportDir("dry-run"), reportDir("mock")]).toEqual(["evals/reviews/ta3", "evals/runs", "evals/runs"]);
    const r = await runTa3({ mode: "mock", provider: fakeGemini().p, env: { ...env3, MENTOR_MAX_OUTPUT_TOKENS: "2400" }, units: ["T3-CLEAR#1"], rpm: 5, maxCalls: 9 });
    expect(r.config).toMatchObject({ model_requested: "gemini-3.8-flash", max_output_tokens: 2400, thinking_level: "low", fallback_enabled: false, rpm: 5, max_calls: 9,
      require_resolved_model: true, units_selected: ["T3-CLEAR#1"] });
  });
});

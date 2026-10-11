// TA3 image eval runner offline: fixtures, plan, approval gate, dry-run (no network), harness run with the test double.
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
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

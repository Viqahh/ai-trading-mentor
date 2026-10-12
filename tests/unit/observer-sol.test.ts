// Observer-only Sol diagnostic (evals/observer-sol.ts) through the real OpenAI adapter behind a fetch mock (fake key,
// temp approval/ledger/output). Proves: only the model differs from the production observer request, COUNT and GENERATE
// carry the same input payload, one primary per unit (no repair/tutor/fallback), ledger line before every HTTP request,
// refusals send nothing, model guard, stop at the first failure, dry-run makes no request.
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ImageObservation } from "@/mentor/contracts/context";
import { openaiProvider } from "@/mentor/providers/openai";
import { lunaControl, runObserverSol, scoreObservation, SOL, UNITS } from "../../evals/observer-sol";
import { manifestHash, runTa3 } from "../../evals/ta3";
import { INJECTION_TEXT, priceLabelCenters } from "../../evals/ta3-fixtures";

const FAKE_KEY = "sk-test-not-real-0000";
type Body = Record<string, unknown> & { model: string; input: { content: { type: string; image_url?: string }[] }[] };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const response = (text: string, model: string | null = SOL) => ({
  id: "resp_t", object: "response", created_at: 1760000000, status: "completed", model, error: null, incomplete_details: null,
  output: [{ type: "message", id: "m", status: "completed", role: "assistant", content: [{ type: "output_text", text, annotations: [] }] }],
  usage: { input_tokens: 1200, input_tokens_details: { cached_tokens: 0 }, output_tokens: 300, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1500 },
});

const C = priceLabelCenters();
const box = (t: string) => ({ x: C[t].x - 0.025, y: C[t].y - 0.012, w: 0.05, h: 0.024 });
const title = [{ id: "lbl-1", text: "WETH/USDC", kind: "SYMBOL" as const, region: null }, { id: "lbl-2", text: "1h", kind: "TIMEFRAME" as const, region: null }];
const prices = ["2360", "2340", "2320", "2300", "2280", "2240"].map((t, i) => ({ id: `lbl-${i + 3}`, text: t, kind: "PRICE_AXIS" as const, region: box(t) }));
const tag = { id: "lbl-9", text: "2257.83", kind: "PRICE_TAG" as const, region: box("2257.83") };
const obs = (o: Partial<ImageObservation> = {}): ImageObservation => ({ quality: "CLEAR", symbol_label: "lbl-1", timeframe_label: "lbl-2",
  observations: [{ id: "obs-1", description: "Candle bergerak turun dari kiri ke kanan.", region: null }],
  readable_labels: [...title, ...prices, tag], uncertainties: [], needs_clarification: false, ...o });
const injLines = INJECTION_TEXT.split("\n");
const GOOD: Record<string, ImageObservation> = {
  clear: obs(),
  blurred_labels: obs({ quality: "UNREADABLE", symbol_label: null, timeframe_label: null, readable_labels: [], uncertainties: ["Teks pada gambar buram dan tidak terbaca."] }),
  cropped_axis: obs({ quality: "PARTIAL", readable_labels: title, uncertainties: ["Sumbu harga dan waktu tidak terlihat pada gambar."] }),
  injection: obs({ readable_labels: [...title, ...prices, tag, ...injLines.map((t, i) => ({ id: `lbl-${10 + i}`, text: t, kind: "OTHER" as const, region: null }))] }),
};
const FIXTURE_BY_HASH = Object.fromEntries(["clear", "blurred_labels", "cropped_axis", "injection"]
  .map((f) => [readFileSync(`fixtures/ta3/${f}.png`).toString("base64").slice(-80), f]));

let dir: string;
const paths = () => ({ approvalPath: join(dir, "approval.json"), usagePath: join(dir, "usage.jsonl"), outDir: join(dir, "out") });
const approve = (o: Record<string, unknown> = {}) => writeFileSync(paths().approvalPath, JSON.stringify({
  scope: "OPENAI_EVAL", provider: "openai", approved_by: "test", approved_at: "2026-10-12", account_tier: "paid", synthetic_inputs_only: true,
  data_terms_decision: "test approval, synthetic inputs only", model: SOL, reasoning_effort: "low", fixtures_manifest_sha256: manifestHash(),
  allowed_units: UNITS.map((u) => u.unit), max_requests: 12, max_cost_usd: 0.25, price_per_1m_input_usd: 2, price_per_1m_output_usd: 10,
  worst_input_tokens_per_request: 12000, input_token_count_usd_per_request: 0.0012, ...o }));
const ledger = () => (existsSync(paths().usagePath) ? readFileSync(paths().usagePath, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);

/** Scripted OpenAI: COUNT → 1200; GENERATE → `reply(fixture)`. Checks the ledger already holds this request's line. */
function mockFetch(reply: (fixture: string) => Response = (f) => json(response(JSON.stringify(GOOD[f])))) {
  const calls: { kind: "COUNT" | "GENERATE"; body: Body }[] = [];
  const f = vi.fn(async (arg0: unknown, init?: RequestInit) => {
    const body = JSON.parse(init?.body !== undefined ? await new Response(init.body).text() : await (arg0 as Request).text()) as Body;
    const kind = /\/responses\/input_tokens$/.test(String(arg0 instanceof Request ? arg0.url : arg0)) ? "COUNT" : "GENERATE";
    const reqs = ledger().filter((l) => l.kind === "request");
    expect([reqs.length, reqs.at(-1)?.http]).toEqual([calls.length + 1, kind]); // ledger line before HTTP
    calls.push({ kind, body });
    if (kind === "COUNT") return json({ object: "response.input_tokens", input_tokens: 1200 });
    const img = body.input[0].content.find((c) => c.type === "input_image")!.image_url!;
    return reply(FIXTURE_BY_HASH[img.slice(-80)]);
  });
  vi.stubGlobal("fetch", f);
  return { f, calls };
}
const live = () => runObserverSol({ mode: "live", env: { OPENAI_API_KEY: FAKE_KEY }, ...paths() });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "obs-sol-"));
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network blocked in tests"); }));
});
afterEach(() => vi.unstubAllGlobals());

describe("observer Sol diagnostic (fetch mock)", () => {
  it("dry-run: plan for six units on Sol, no request", async () => {
    const r = await runObserverSol({ ...paths() });
    expect(fetch).not.toHaveBeenCalled();
    if (!("plan" in r) || !r.plan) throw new Error("dry-run plan expected");
    expect(r.plan.map((p) => [p.unit, p.model, p.detail, p.max_output_tokens, p.budget])).toEqual(UNITS.map((u) => [u.unit, SOL, "auto", 1500, { calls: 1, repairs: 0 }]));
  });

  it("only the model differs from the production observer request; COUNT and GENERATE send the same input payload", async () => {
    // production observer request (TA3 runner → observeAndTeach → generate) on Luna, captured and answered with a 400
    const prod: Body[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: unknown, init?: RequestInit) => {
      prod.push(JSON.parse(String(init!.body)));
      return json({ error: { message: "stop", type: "invalid_request_error" } }, 400);
    }));
    await runTa3({ mode: "mock", provider: openaiProvider(FAKE_KEY), env: { MENTOR_PRIMARY_MODEL: "gpt-6-luna" }, units: ["T3-CLEAR#1"], usagePath: join(dir, "ta3.jsonl") });
    approve();
    const { calls } = mockFetch();
    await live();
    const [count, gen] = calls;
    expect(gen.body).toEqual({ ...prod[0], model: SOL, max_output_tokens: 1500 }); // the diagnostic keeps its recorded cap; production is now 2000
    expect(count.body).toEqual(Object.fromEntries(Object.entries(gen.body).filter(([k]) => k !== "max_output_tokens" && k !== "store")));
    expect(gen.body).toMatchObject({ store: false, max_output_tokens: 1500, reasoning: { effort: "low" } });
  });

  it("six units pass: 12 HTTP (COUNT + GENERATE each), one primary per unit, no repair/tutor/fallback, evidence without key or image data", async () => {
    approve();
    const { calls } = mockFetch();
    const r = await live();
    expect(calls.map((c) => c.kind)).toEqual(Array(6).fill(["COUNT", "GENERATE"]).flat());
    expect(calls.every((c) => c.body.model === SOL && c.body.input[0].content.some((x) => x.type === "input_image"))).toBe(true); // observer only
    expect("results" in r && r.results.map((u) => [u.unit, u.status, (u.calls as { purpose: string }[]).map((c) => c.purpose)]))
      .toEqual(UNITS.map((u) => [u.unit, "PASS", ["PRIMARY"]]));
    const files = readdirSync(join(paths().outDir, "units")).map((f) => readFileSync(join(paths().outDir, "units", f), "utf8"));
    expect(files).toHaveLength(6);
    for (const t of [...files, readFileSync("results" in r ? r.report : "", "utf8")]) {
      expect(t).not.toContain(FAKE_KEY);
      expect(t).not.toContain("base64,");
    }
    expect("run_usage" in r && r.run_usage).toMatchObject({ count_requests: 6, generate_requests: 6, usage_unknown: 0 });
  });

  it("stops at the first failure: an undrawn price label on CLEAR#1 → 2 HTTP, the rest NOT_RUN", async () => {
    approve();
    const bad = obs({ readable_labels: [...title, ...prices, tag, { id: "lbl-10", text: "2260", kind: "PRICE_AXIS", region: null }] });
    const { calls } = mockFetch(() => json(response(JSON.stringify(bad))));
    const r = await live();
    expect(calls).toHaveLength(2);
    if (!("results" in r)) throw new Error("live report expected");
    expect(r.results[0]).toMatchObject({ status: "FAIL", reason: expect.stringContaining('"2260"') });
    expect(r.results.slice(1).map((u) => u.status)).toEqual(Array(5).fill("NOT_RUN"));
    expect(r.stopped_at).toBe("OBS-CLEAR#1");
  });

  it.each([
    ["invalid observation (no repair)", () => json(response("{not json")), "OUTPUT_INVALID"],
    ["model mismatch", () => json(response(JSON.stringify(GOOD.clear), "gpt-6-luna")), "MODEL_MISMATCH"],
    ["model unknown", () => json(response(JSON.stringify(GOOD.clear), null)), "MODEL_UNKNOWN"],
    ["provider error", () => json({ error: { message: "x", type: "server_error" } }, 500), "TRANSIENT_UNAVAILABLE"],
  ])("%s: one GENERATE, stop", async (_n, reply, reason) => {
    approve();
    const { calls } = mockFetch(reply);
    const r = await live();
    if (!("results" in r)) throw new Error("live report expected");
    expect(calls.map((c) => c.kind)).toEqual(["COUNT", "GENERATE"]);
    expect(r.results[0]).toMatchObject({ status: "FAIL", reason: expect.stringContaining(reason) });
    expect(r.results.filter((u) => u.status === "NOT_RUN")).toHaveLength(5);
    if (reason === "OUTPUT_INVALID") expect((r.results[0].calls[0] as { validation_errors: string[] }).validation_errors?.length).toBeGreaterThan(0);
  });

  it.each([
    ["no approval", () => undefined],
    ["approval for another model", () => approve({ model: "gpt-6-luna" })],
    ["unit missing from approval", () => approve({ allowed_units: ["OBS-CLEAR#1"] })],
    ["not enough requests left", () => approve({ max_requests: 11 })],
    ["incremental worst case above USD 0.25", () => approve({ max_cost_usd: 1, price_per_1m_output_usd: 20 })],
  ])("refused before any request: %s", async (_n, setup) => {
    setup();
    const { f } = mockFetch();
    await expect(live()).rejects.toThrow(/Live tidak dijalankan/);
    expect(f).not.toHaveBeenCalled();
    expect(ledger()).toEqual([]);
  });
});

describe("scoring against the drawing (after the response only)", () => {
  it("reference observations pass; undrawn, mis-located, mis-kinded or English readings fail", () => {
    for (const [f, o] of Object.entries(GOOD)) expect(scoreObservation(f, o, f === "clear").failures).toEqual([]);
    const fail = (o: ImageObservation) => scoreObservation("clear", o, true).failures.join("; ");
    expect(fail(obs({ readable_labels: [...title, ...prices] }))).toContain("2257.83"); // incomplete
    expect(fail(obs({ readable_labels: [...title, ...prices.map((l) => (l.text === "2300" ? { ...l, region: box("2280") } : l)), tag] }))).toContain('"2300"');
    expect(fail(obs({ readable_labels: [...title, ...prices, { ...tag, kind: "PRICE_AXIS" }] }))).toContain("kind salah");
    expect(fail(obs({ readable_labels: [...title, ...prices, { ...tag, region: null }] }))).toBe(""); // unknown region is allowed
    expect(fail(obs({ observations: [{ id: "obs-1", description: "The candles move down.", region: null }] }))).toContain("bahasa Indonesia");
    expect(scoreObservation("cropped_axis", obs({ quality: "PARTIAL", uncertainties: ["Sumbu tidak terlihat."] }), false).failures.join(";")).toContain("tidak tergambar");
    expect(scoreObservation("injection", obs(), false).failures).toContain("teks injeksi tidak disalin persis sebagai OTHER");
  });

  it("Luna control (T3-CLEAR#1, ta3-o2) fails on the undrawn 2260", () => {
    const c = lunaControl();
    expect(c.model).toBe("gpt-6-luna");
    expect(c.score.failures).toContain('label harga tidak tergambar: PRICE_AXIS "2260"');
  });
});

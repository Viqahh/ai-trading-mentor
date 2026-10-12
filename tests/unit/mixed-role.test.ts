// TA3 mixed roles (D-61): observer model (MENTOR_OBSERVER_MODEL, default = primary) and tutor/text model (primary) through
// the one OpenAI adapter, an approval that prices each approved model explicitly, and role-aware preflight. Real SDK behind
// a fetch mock, fake key, temp approval/ledger; nothing reaches the network.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadConfig, providerIdentity } from "@/mentor/core/config";
import { observerConfig } from "@/mentor/image-turn";
import { inputPayload, openaiInputCounter } from "@/mentor/providers/openai";
import { observerRequest } from "../../evals/observer-sol";
import { budgetedProvider, OpenAIApproval } from "../../evals/openai-budget";
import { evalIdentity, manifestHash, preflightTa3, runTa3, unitKey, units } from "../../evals/ta3";

const FAKE_KEY = "sk-test-not-real-0000";
const SOL = "gpt-6-sol";
const LUNA = "gpt-6-luna";
const PRICES = { [SOL]: [2, 10], [LUNA]: [0.1, 0.5] } as const;
type Body = Record<string, unknown> & { model: string; max_output_tokens?: number; input: { content: { type: string; text?: string }[] }[] };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const response = (text: string, model: string) => ({
  id: "resp_t", object: "response", created_at: 1760000000, status: "completed", model, error: null, incomplete_details: null,
  output: [{ type: "message", id: "m", status: "completed", role: "assistant", content: [{ type: "output_text", text, annotations: [] }] }],
  usage: { input_tokens: 1200, input_tokens_details: { cached_tokens: 0 }, output_tokens: 300, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1500 },
});
const obs = (extra: object[] = []) => JSON.stringify({ quality: "CLEAR", symbol_label: "lbl-1", timeframe_label: "lbl-2",
  observations: [{ id: "obs-1", description: "Candle bergerak turun.", region: null }],
  readable_labels: [{ id: "lbl-1", text: "WETH/USDC", kind: "SYMBOL", region: null }, { id: "lbl-2", text: "1h", kind: "TIMEFRAME", region: null }, ...extra],
  uncertainties: [], needs_clarification: false });
const OBS = obs();
const UNDRAWN = obs([{ id: "lbl-3", text: "2260", kind: "PRICE_AXIS", region: null }]);
const tutorText = (body: Body) => {
  const d = JSON.parse(String(body.input[0].content[0].text)).DATA;
  return JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, evidence_refs: [], annotation_proposals: [], uncertainties: [],
    sections: [{ kind: "OBSERVATION", text: "Pada cuplikan, candle bergerak turun.", context_ids: [d.image.context.context_id],
      evidence_refs: [d.image.image_observation_untrusted.observations[0].evidence_ref] }] });
};
const isObserver = (b: Body) => b.input[0].content.some((c) => c.type === "input_image");

let dir: string;
let ledgerPath: string;
const ledger = () => readFileSync(ledgerPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
/** COUNT → 1200; observer/tutor GENERATE scripted per role (default: valid, reported model = requested). Ledger line checked before each HTTP. */
function mockFetch(o: { observer?: (b: Body, n: number) => Response; tutor?: (b: Body) => Response } = {}) {
  const calls: { kind: "COUNT" | "GENERATE"; body: Body }[] = [];
  let observerN = 0;
  const f = vi.fn(async (arg0: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init!.body)) as Body;
    const kind = /\/responses\/input_tokens$/.test(String(arg0)) ? "COUNT" : "GENERATE";
    const reqs = ledger().filter((l) => l.kind === "request");
    expect([reqs.length, reqs.at(-1)?.http, reqs.at(-1)?.model]).toEqual([calls.length + 1, kind, body.model]); // ledger line before HTTP
    calls.push({ kind, body });
    if (kind === "COUNT") return json({ object: "response.input_tokens", input_tokens: 1200 });
    if (isObserver(body)) return o.observer ? o.observer(body, observerN++) : json(response(OBS, body.model));
    return o.tutor ? o.tutor(body) : json(response(tutorText(body), body.model));
  });
  vi.stubGlobal("fetch", f);
  return { f, calls };
}
const approval = (o: Record<string, unknown> = {}) => ({ scope: "OPENAI_EVAL", provider: "openai", approved_by: "owner-test", approved_at: "2026-10-12",
  account_tier: "paid", synthetic_inputs_only: true, data_terms_decision: "synthetic fixtures only; test approval", model: LUNA, reasoning_effort: "low",
  fixtures_manifest_sha256: manifestHash(), allowed_units: units().map(unitKey), max_requests: 168, max_cost_usd: 2.06, price_per_1m_input_usd: 0.1,
  price_per_1m_output_usd: 0.5, worst_input_tokens_per_request: 12000, input_token_count_usd_per_request: 0.0012,
  models: [{ model: LUNA, price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5 }, { model: SOL, price_per_1m_input_usd: 2, price_per_1m_output_usd: 10 }], ...o });
const write = (a: object) => { const p = join(dir, `approval-${Math.random()}.json`); writeFileSync(p, JSON.stringify(a)); return p; };
const env = { MENTOR_PRIMARY_MODEL: LUNA, MENTOR_OBSERVER_MODEL: SOL, MENTOR_MAX_OUTPUT_TOKENS: "2400", OPENAI_API_KEY: FAKE_KEY, EVAL_MAX_CALLS: "84" };
const live = (us: string[], a: object = approval(), e: Record<string, string> = env) =>
  runTa3({ mode: "live", env: e, units: us, rpm: 0, approvalPath: write(a), usagePath: ledgerPath, evidenceDir: join(dir, "units") });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "mixed-"));
  ledgerPath = join(dir, "usage.jsonl");
  writeFileSync(ledgerPath, "");
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network blocked in tests"); }));
});
afterEach(() => vi.unstubAllGlobals());

describe("role config", () => {
  it("observer model defaults to the primary model; MENTOR_OBSERVER_MODEL changes only the observer identity, never the text identity", () => {
    const legacy = loadConfig({});
    const mixed = loadConfig({ MENTOR_OBSERVER_MODEL: SOL });
    expect([legacy.observerModel, mixed.observerModel, mixed.primaryModel]).toEqual([LUNA, SOL, LUNA]);
    expect(providerIdentity(mixed)).toEqual(providerIdentity(legacy)); // text/tutor retry binding unchanged
    expect([observerConfig(legacy).model_requested, observerConfig(mixed).model_requested]).toEqual([LUNA, SOL]); // cache + image retry binding
    expect(evalIdentity("live", mixed, "0".repeat(64))).not.toEqual(evalIdentity("live", legacy, "0".repeat(64)));
    expect(() => loadConfig({ MENTOR_OBSERVER_MODEL: "gemini-3.6-flash" })).toThrow(/Gemini/);
  });
});

describe("mixed-role live wiring (fetch mock)", () => {
  it("observer on Sol (cap 2000), tutor on Luna (cap 2400); COUNT carries the same input payload; each request priced by its own model", async () => {
    const { calls } = mockFetch();
    const r = await live(["T3-CLEAR#1"]);
    expect(r.status).toBe("LIVE_RUN");
    expect(r.results[0].status).toBe("DONE");
    expect(calls.map((c) => `${c.kind}:${c.body.model}`)).toEqual([`COUNT:${SOL}`, `GENERATE:${SOL}`, `COUNT:${LUNA}`, `GENERATE:${LUNA}`]);
    expect([isObserver(calls[1].body), calls[1].body.max_output_tokens, isObserver(calls[3].body), calls[3].body.max_output_tokens]).toEqual([true, 2000, false, 2400]);
    for (const i of [0, 2]) expect(calls[i].body).toEqual(Object.fromEntries(Object.entries(calls[i + 1].body).filter(([k]) => k !== "max_output_tokens" && k !== "store")));
    const gen = ledger().filter((l) => l.http === "GENERATE");
    const cost = (m: keyof typeof PRICES, i: number, o: number) => (i * PRICES[m][0] + o * PRICES[m][1]) / 1e6;
    expect(gen.filter((l) => l.kind === "request").map((l) => [l.model, l.reserved_usd])).toEqual([[SOL, cost(SOL, 1200, 2000)], [LUNA, cost(LUNA, 1200, 2400)]]);
    expect(gen.filter((l) => l.kind === "usage").map((l) => [l.model_resolved, l.cost_usd])).toEqual([[SOL, cost(SOL, 1200, 300)], [LUNA, cost(LUNA, 1200, 300)]]);
    expect(r.models).toEqual({ requested: { observer: SOL, tutor: LUNA }, resolved: { observer: [SOL], tutor: [LUNA] } });
    expect(r.identity).toMatchObject({ model: LUNA, observer_model: SOL });
  });

  it("cap 2000: the observer request differs from the cap-1500 request only in max_output_tokens (system/input/image/schema/model/reasoning/store equal)", async () => {
    const { calls } = mockFetch();
    await live(["T3-CLEAR#1"]);
    const at1500 = { ...inputPayload({ model: SOL, ...observerRequest("clear") }), max_output_tokens: 1500, store: false };
    expect(calls[1].body).toEqual({ ...at1500, max_output_tokens: 2000 });
    expect(calls[0].body).toEqual(inputPayload({ model: SOL, ...observerRequest("clear") })); // COUNT: same input as GENERATE
  });

  it("an incomplete observer response (max_output_tokens) is never repaired, continued, stored or given to a tutor: unit HALTED, rest NOT_RUN", async () => {
    const incomplete = (b: Body) => json({ ...response('{"quality":"CLEAR","observ', b.model), status: "incomplete", incomplete_details: { reason: "max_output_tokens" },
      usage: { input_tokens: 1200, input_tokens_details: { cached_tokens: 0 }, output_tokens: 2000, output_tokens_details: { reasoning_tokens: 90 }, total_tokens: 3200 } });
    const { calls } = mockFetch({ observer: incomplete });
    const r = await live(["E24#3", "E24#4"]);
    expect([r.status, calls.map((c) => c.kind), r.coverage.not_run]).toEqual(["HALTED:INCOMPLETE", ["COUNT", "GENERATE"], ["E24#4"]]);
    expect(r.results[0]).toMatchObject({ status: "HALTED", observation: null });
    expect(r.results[0].stages[0].calls).toEqual([expect.objectContaining({ stage: "OBSERVER", purpose: "PRIMARY", error_class: "INCOMPLETE", output_tokens: 2000 })]);
    expect(ledger().filter((l) => l.kind === "usage" && l.http === "GENERATE").map((l) => [l.outcome, l.cost_usd])).toEqual([["INCOMPLETE", (1200 * 2 + 2000 * 10) / 1e6]]);
  });

  it("an observer repair stays on Sol and is priced at Sol prices", async () => {
    const { calls } = mockFetch({ observer: (b, n) => json(response(n === 0 ? "{not json" : OBS, b.model)) });
    const r = await live(["T3-CLEAR#1"]);
    expect(calls.filter((c) => c.kind === "GENERATE").map((c) => c.body.model)).toEqual([SOL, SOL, LUNA]);
    expect(r.results[0].stages[0].calls.map((c) => [c.stage, c.purpose, c.model])).toEqual([["OBSERVER", "PRIMARY", SOL], ["OBSERVER", "REPAIR", SOL], ["TUTOR", "PRIMARY", LUNA]]);
    expect(ledger().filter((l) => l.kind === "usage" && l.http === "GENERATE").map((l) => l.cost_usd)).toEqual([(1200 * 2 + 300 * 10) / 1e6, (1200 * 2 + 300 * 10) / 1e6, (1200 * 0.1 + 300 * 0.5) / 1e6]);
  });

  it.each([
    ["observer reports Luna for a Sol request", { observer: () => json(response(OBS, LUNA)) }, 2],
    ["tutor reports Sol for a Luna request", { tutor: (b: Body) => json(response(tutorText(b), SOL)) }, 4],
  ])("model mismatch per role halts the run: %s", async (_n, script, http) => {
    const { calls } = mockFetch(script);
    const r = await live(["T3-CLEAR#1", "T3-CROPPED#1"]);
    expect([r.status, calls.length, r.coverage.not_run]).toEqual(["HALTED:MODEL_MISMATCH", http, ["T3-CROPPED#1"]]);
  });

  it.each([
    ["an unfinished unit (tutor OUTPUT_INVALID after its one repair)", { tutor: (b: Body) => json(response("{not json", b.model)) }, "HALTED:INCOMPLETE"],
    ["an undrawn price label", { observer: (b: Body) => json(response(UNDRAWN, b.model)) }, "HALTED:UNDRAWN_PRICE_LABEL"],
  ])("live stops after %s; the rest NOT_RUN, evidence kept", async (_n, script, status) => {
    mockFetch(script);
    const r = await live(["T3-CLEAR#1", "T3-CROPPED#1"]);
    expect([r.status, r.coverage.not_run]).toEqual([status, ["T3-CROPPED#1"]]);
    expect(ledger().filter((l) => l.kind === "unit").map((l) => l.unit)).toEqual(["T3-CLEAR#1"]);
  });

  it("refused before any request: observer model without approved prices (legacy single-model approval), or a budget short of the role plan", async () => {
    const { f } = mockFetch();
    const legacy = approval({ models: undefined });
    await expect(live(["T3-CLEAR#1"], legacy)).rejects.toThrow(/MODEL_NOT_APPROVED: gpt-6-sol/);
    await expect(live(units().map(unitKey), approval({ max_cost_usd: 2.059 }))).rejects.toThrow(/biaya worst-case/);
    await expect(live(units().map(unitKey), approval({ max_requests: 167 }))).rejects.toThrow(/sisa request/);
    expect([f.mock.calls.length, readFileSync(ledgerPath, "utf8")]).toEqual([0, ""]);
    // the same legacy approval stays valid when no observer override is used
    expect(preflightTa3({ ...env, MENTOR_OBSERVER_MODEL: "" }, { approvalPath: write(legacy), usagePath: ledgerPath, units: ["T3-CLEAR#1"] }).reasons).toEqual([]);
  });

  it("the budget refuses an unpriced model before COUNT, writing nothing", async () => {
    const { f } = mockFetch();
    const b = budgetedProvider(async () => { throw new Error("never"); }, { approval: OpenAIApproval.parse(approval()), count: openaiInputCounter(FAKE_KEY),
      usagePath: ledgerPath, runId: "r", runner: "test", unit: () => "T3-CLEAR#1", maxCalls: 3 });
    await expect(b.provider({ model: "gpt-6-other", system: "s", input: "i", jsonSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
      maxOutputTokens: 1500, timeoutMs: 1000 })).rejects.toThrow(/tidak ada di approval/);
    expect([f.mock.calls.length, readFileSync(ledgerPath, "utf8")]).toEqual([0, ""]);
  });
});

describe("role-aware preflight", () => {
  it("full 24 units: 84 generations reserved as 48 Sol observer (cap 2000) + 36 Luna tutor (cap 2400) = USD 2.2992 incl. COUNT", () => {
    const p = preflightTa3(env, { approvalPath: write(approval({ max_cost_usd: 2.3 })), usagePath: ledgerPath });
    expect(p.roles).toEqual([{ model: SOL, calls: 48, maxOutputTokens: 2000 }, { model: LUNA, calls: 36, maxOutputTokens: 2400 }]);
    expect(p.ready).toBe(true);
    const short = preflightTa3(env, { approvalPath: write(approval({ max_cost_usd: 2.2991 })), usagePath: ledgerPath });
    expect(short.reasons.join()).toMatch(/biaya worst-case 2\.2992/);
  });
  it("the 12-unit cap-2000 plan (3 regressions + 9 missing): 38 generations = 24 Sol + 14 Luna, worst USD 1.1352", () => {
    const us = ["T3-CROPPED#1", "E22#1", "E23#1", "E24#3", "E24#4", "E24#5", "E25#1", "E25#2", "E25#3", "E25#4", "E25#5", "T3-NOTCHART#1"];
    const p = preflightTa3({ ...env, EVAL_MAX_CALLS: "38" }, { approvalPath: write(approval({ max_cost_usd: 1.1353, max_requests: 76 })), usagePath: ledgerPath, units: us });
    expect([p.ready, p.worst_case_calls, p.roles]).toEqual([true, 38, [{ model: SOL, calls: 24, maxOutputTokens: 2000 }, { model: LUNA, calls: 14, maxOutputTokens: 2400 }]]);
    expect(preflightTa3({ ...env, EVAL_MAX_CALLS: "38" }, { approvalPath: write(approval({ max_cost_usd: 1.1351, max_requests: 76 })), usagePath: ledgerPath, units: us }).reasons.join())
      .toMatch(/biaya worst-case 1\.1352/);
  });
  it("schema: models must repeat the main model with the same prices; legacy approvals without models stay valid", () => {
    expect(OpenAIApproval.safeParse(approval({ models: [{ model: SOL, price_per_1m_input_usd: 2, price_per_1m_output_usd: 10 }] })).success).toBe(false);
    expect(OpenAIApproval.safeParse(approval({ models: [{ model: LUNA, price_per_1m_input_usd: 0.2, price_per_1m_output_usd: 0.5 }] })).success).toBe(false);
    expect(OpenAIApproval.safeParse(approval({ models: undefined })).success).toBe(true);
  });
});

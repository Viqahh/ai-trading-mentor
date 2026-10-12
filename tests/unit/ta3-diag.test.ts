// TA3 HTTP 400 diagnosis harness (evals/ta3-diag.ts), offline: the real SDK adapter behind a fetch mock with a fake
// key; any unscripted network call fails the test. Proves the A/B bodies differ only in the schema, B equals the
// production observer request, the A → B stop rules, the request cap/ledger and redaction. Nothing here shows why the
// provider returned HTTP 400.
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OBSERVATION_JSON_SCHEMA } from "@/mentor/core/compile";
import { geminiProvider, type Provider } from "@/mentor/providers/gemini";
import { runTa3 } from "../../evals/ta3";
import { MINIMAL_SCHEMA, runDiag, runDiagEntry } from "../../evals/ta3-diag";

const FAKE_KEY = "test-key-not-real";
const CLEAR_B64 = readFileSync("fixtures/ta3/clear.png").toString("base64");
type Body = Record<string, unknown> & { input: unknown; response_format: { schema: unknown } };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const interaction = (o: Record<string, unknown> = {}) => ({
  id: "v1_test", model: "gemini-3.6-flash", status: "completed", created: "2026-10-12T00:00:00Z", updated: "2026-10-12T00:00:01Z",
  steps: [{ type: "model_output", content: [{ type: "text", text: '{"summary":"chart candle"}' }] }],
  usage: { total_input_tokens: 1200, total_output_tokens: 20, total_thought_tokens: 30, total_tokens: 1250 }, ...o,
});
const err = (code: number, status: string, message: string) => json({ error: { code, message, status } }, code);

/** Scripted responses in order; every request body is captured. Anything beyond the script is a blocked network call. */
function mockFetch(...script: (() => Response)[]) {
  const bodies: Body[] = [];
  const f = vi.fn(async (arg0: unknown, init?: RequestInit) => {
    bodies.push(JSON.parse(init?.body !== undefined ? await new Response(init.body).text() : await (arg0 as Request).text()));
    const next = script.shift();
    if (!next) throw new Error("network blocked in tests");
    return next();
  });
  vi.stubGlobal("fetch", f);
  return { f, bodies };
}
const tmpLedger = () => join(mkdtempSync(join(tmpdir(), "ta3diag-")), "usage.jsonl");
const sdk = () => geminiProvider(FAKE_KEY);

beforeEach(() => void vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network blocked in tests"); })));
afterEach(() => vi.unstubAllGlobals());

describe("TA3 diagnosis harness", () => {
  it("A and B SDK bodies differ only in response_format.schema; B is the production observer request", async () => {
    const { f, bodies } = mockFetch(() => json(interaction()), () => json(interaction()));
    const r = await runDiag({ mode: "mock", provider: sdk() });
    expect(f).toHaveBeenCalledTimes(2); // A completed → B exactly once
    expect(r.results.map((x) => x.status)).toEqual(["COMPLETED", "COMPLETED"]);
    const [a, b] = bodies;
    expect([a.response_format.schema, b.response_format.schema]).toEqual([MINIMAL_SCHEMA, OBSERVATION_JSON_SCHEMA]);
    const noSchema = (x: Body) => ({ ...x, response_format: { ...x.response_format, schema: "<removed>" } });
    expect(noSchema(a)).toEqual(noSchema(b));
    expect(a).toMatchObject({ model: "gemini-3.6-flash", store: false, generation_config: { max_output_tokens: 1500, thinking_level: "low" } });
    expect((a.input as { data?: string }[])[1].data).toBe(CLEAR_B64);

    // Production observer request (runTa3 → observeAndTeach → generate → geminiProvider), captured the same way.
    const prod = mockFetch(() => err(400, "INVALID_ARGUMENT", "Request contains an invalid argument."));
    await runTa3({ mode: "mock", provider: sdk(), env: { MENTOR_PRIMARY_MODEL: "gemini-3.6-flash", MENTOR_MAX_OUTPUT_TOKENS: "2400" }, units: ["T3-CLEAR#1"], usagePath: tmpLedger() });
    expect(prod.bodies[0]).toEqual(b);
    expect(r.interpretation.verdict).toBe("A_OK_B_OK");
    expect(r).toMatchObject({ live_controls: "NOT_RUN", gate: "NOT_PASSED", coverage_effect: "NONE", image_observation: false, requests_sent: 2 });
  });

  it.each([
    ["400", () => err(400, "INVALID_ARGUMENT", "Request contains an invalid argument."), "ERROR", "A_400"],
    ["429", () => err(429, "RESOURCE_EXHAUSTED", "Quota exceeded per day"), "ERROR", "A_ERROR"],
    ["503", () => err(503, "UNAVAILABLE", "The model is overloaded."), "ERROR", "A_ERROR"],
    ["incomplete", () => json(interaction({ status: "incomplete", steps: [] })), "INCOMPLETE", "A_INCOMPLETE"],
    ["model mismatch", () => json(interaction({ model: "gemini-other" })), "MODEL_MISMATCH", "A_MODEL_MISMATCH"],
    ["model not reported", () => json(interaction({ model: undefined })), "MODEL_UNKNOWN", "A_MODEL_UNKNOWN"],
  ])("A %s → B never sent", async (_, res, status, verdict) => {
    const { f } = mockFetch(res);
    const r = await runDiag({ mode: "mock", provider: sdk() });
    expect(f).toHaveBeenCalledTimes(1);
    expect(r.results.map((x) => [x.id, x.status, x.sent])).toEqual([["A", status, true], ["B", "NOT_RUN", false]]);
    expect(r.interpretation.verdict).toBe(verdict);
    expect(r.requests_sent).toBe(1);
  });

  it("A ok, B 400: the report separates the controls and claims no proven cause", async () => {
    mockFetch(() => json(interaction()), () => err(400, "INVALID_ARGUMENT", "Request contains an invalid argument."));
    const r = await runDiag({ mode: "mock", provider: sdk() });
    expect(r.results.map((x) => [x.id, x.status, x.http_status, x.error_codes, x.model_resolved])).toEqual([
      ["A", "COMPLETED", 200, null, "gemini-3.6-flash"], ["B", "ERROR", 400, ["INVALID_ARGUMENT"], null]]);
    expect(r.results[1].error_detail).toBe("400 Request contains an invalid argument.");
    expect(r.results[0]).toMatchObject({ output_json: true, input_tokens: 1200 });
    expect(r.interpretation.verdict).toBe("A_OK_B_400");
    expect(r.interpretation.note).toContain("belum terbukti");
  });

  it("cap and ledger: a sent request is logged before the provider runs; a refused one is neither sent nor logged", async () => {
    const usagePath = tmpLedger();
    const seen: number[] = [];
    const provider: Provider = async (req) => {
      seen.push(readFileSync(usagePath, "utf8").trim().split("\n").length); // ledger line already written
      return { text: "{}", inputTokens: 1, outputTokens: 1, diag: { model: req.model, interaction_status: "completed", http_status: 200, error_codes: null,
        input_tokens: 1, output_tokens: 1, thought_tokens: 0, output_present: true, continuation_token_present: false } };
    };
    const r = await runDiag({ mode: "mock", provider, usagePath, maxRequests: 1 });
    expect(seen).toEqual([1]);
    expect(r.results.map((x) => [x.status, x.sent])).toEqual([["COMPLETED", true], ["REFUSED_BEFORE_SEND", false]]);
    const lines = readFileSync(usagePath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(lines.map((l) => [l.kind, l.control])).toEqual([["request", "A"]]);
    expect(r.requests_sent).toBe(1);
    // the hard maximum is two even when asked for more
    const many = await runDiag({ mode: "mock", provider, maxRequests: 10 });
    expect(many.requests_sent).toBe(2);
  });

  it("ledger write failure: nothing sent, nothing counted, B not run", async () => {
    const usagePath = join(mkdtempSync(join(tmpdir(), "ta3diag-")), "missing-dir", "usage.jsonl");
    const provider = vi.fn<Provider>();
    const r = await runDiag({ mode: "mock", provider, usagePath });
    expect(provider).toHaveBeenCalledTimes(0);
    expect(r.requests_sent).toBe(0);
    expect(r.results.map((x) => [x.id, x.status, x.sent])).toEqual([["A", "REFUSED_BEFORE_SEND", false], ["B", "NOT_RUN", false]]);
    expect(existsSync(usagePath)).toBe(false);
  });

  it("limiter: B waits for a free slot outside its request timeout", async () => {
    let t = 0;
    const sleeps: number[] = [];
    const timeouts: number[] = [];
    const provider: Provider = async (req) => {
      timeouts.push(req.timeoutMs);
      return { text: "{}", inputTokens: 1, outputTokens: 1, diag: { model: req.model, interaction_status: "completed", http_status: 200, error_codes: null,
        input_tokens: 1, output_tokens: 1, thought_tokens: 0, output_present: true, continuation_token_present: false } };
    };
    const r = await runDiag({ mode: "mock", provider, rpm: 1, now: () => t, sleep: async (ms) => { sleeps.push(ms); t += ms; } });
    expect(sleeps).toEqual([60_000]);
    expect(timeouts).toEqual([25_000, 25_000]);
    expect(r.requests_sent).toBe(2);
  });

  it("secret sentinels and image data never reach the report", async () => {
    const SENTINELS = ["AIzaSyFAKESENTINEL0123456789abcdef", "SENTINEL_BEARER_9f8e7d6c", CLEAR_B64.slice(0, 64)];
    mockFetch(() => json(interaction()), () => err(400, "INVALID_ARGUMENT", `Bad key=${SENTINELS[0]} Authorization: Bearer ${SENTINELS[1]} echo ${SENTINELS[2]}`));
    const text = JSON.stringify(await runDiag({ mode: "mock", provider: sdk() }));
    for (const s of [...SENTINELS, FAKE_KEY, CLEAR_B64.slice(1000, 1064)]) expect(text.includes(s), s.slice(0, 12)).toBe(false);
    expect(text).toContain("[redacted");
  });

  it("dry-run and the entry never send, even with a key and EVAL_MODE=live in the environment", async () => {
    const f = vi.fn(async () => { throw new Error("network blocked in tests"); });
    vi.stubGlobal("fetch", f);
    const provider = vi.fn<Provider>();
    const env = { GEMINI_API_KEY: "AIzaSyFAKESENTINEL0123456789abcdef" };
    const LEDGER = "evals/ta3-image-usage.jsonl";
    const snapshot = () => (existsSync(LEDGER) ? readFileSync(LEDGER).toString("base64") : null);
    const before = snapshot();
    await expect(runDiagEntry({ ...env, EVAL_MODE: "live" })).rejects.toThrow(/ditolak sebelum network/);
    await expect(runDiagEntry({ ...env, EVAL_MODE: "mock" })).rejects.toThrow(/hanya dry-run/);
    await expect(runDiag({ mode: "live", provider })).rejects.toThrow(/NOT_ENABLED/);
    const dry = await runDiagEntry(env);
    expect(dry).toMatchObject({ status: "PREPARED", requests_sent: 0, interpretation: { verdict: "NOT_RUN" } });
    expect(dry.requests.map((q) => [q.id, q.model, q.max_output_tokens, q.timeout_ms, q.thinking_level])).toEqual([
      ["A", "gemini-3.6-flash", 1500, 25_000, "low"], ["B", "gemini-3.6-flash", 1500, 25_000, "low"]]);
    expect(dry.requests[0].image.sha256).toBe(dry.requests[1].image.sha256);
    expect(dry.requests[0].schema_sha256).not.toBe(dry.requests[1].schema_sha256);
    expect([f.mock.calls.length, provider.mock.calls.length]).toEqual([0, 0]);
    expect(snapshot()).toEqual(before); // real ledger untouched (presence and bytes, whatever its history)
  });
});

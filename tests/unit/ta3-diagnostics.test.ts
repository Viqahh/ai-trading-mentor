// TA3 image runner through the real OpenAI adapter (D-61): `openai` SDK behind a fetch mock, fake key, synthetic
// fixture. Failed calls keep diag and a sanitized provider reason in reports and unit evidence; secrets and image data
// never appear. The live path is wired through the shared OpenAI budget (approval + ledger before each request).
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OBSERVATION_JSON_SCHEMA } from "@/mentor/core/compile";
import { safeErrorDetail } from "@/mentor/core/generate";
import { openaiProvider, toStrictSchema } from "@/mentor/providers/openai";
import { manifestHash, runTa3 } from "../../evals/ta3";

const FAKE_KEY = "sk-test-not-real-0000";
const env = { MENTOR_PRIMARY_MODEL: "gpt-6-luna", MENTOR_MAX_OUTPUT_TOKENS: "2400" };
const CLEAR_B64 = readFileSync("fixtures/ta3/clear.png").toString("base64");
type Body = { model: string; input: { content: { type: string; text?: string; image_url?: string }[] }[]; text: { format: { schema: unknown } }; max_output_tokens: number };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const response = (text: string, o: Record<string, unknown> = {}) => ({
  id: "resp_t", object: "response", created_at: 1760000000, status: "completed", model: "gpt-6-luna", error: null, incomplete_details: null,
  output: [{ type: "message", id: "m", status: "completed", role: "assistant", content: [{ type: "output_text", text, annotations: [] }] }],
  usage: { input_tokens: 1200, input_tokens_details: { cached_tokens: 0 }, output_tokens: 300, output_tokens_details: { reasoning_tokens: 40 }, total_tokens: 1500 }, ...o,
});
const OBS = JSON.stringify({ quality: "CLEAR", symbol_label: "lbl-1", timeframe_label: "lbl-2",
  observations: [{ id: "obs-1", description: "Harga turun bertahap.", region: null }],
  readable_labels: [{ id: "lbl-1", text: "WETH/USDC", kind: "SYMBOL", region: null }, { id: "lbl-2", text: "1h", kind: "TIMEFRAME", region: null }],
  uncertainties: [], needs_clarification: false });
const isObserver = (b: Body) => b.input[0].content.some((c) => c.type === "input_image");
/** Observer requests (image in input) and tutor requests get their own scripted response; anything else is blocked. */
function mockFetch(observer: () => Response | Promise<Response>, tutor?: (body: Body) => Response) {
  const bodies: Body[] = [];
  const f = vi.fn(async (arg0: unknown, init?: RequestInit) => {
    const body = JSON.parse(init?.body !== undefined ? await new Response(init.body).text() : await (arg0 as Request).text()) as Body;
    // live budget: official input-token COUNT before each generation (same input payload)
    if (/\/responses\/input_tokens$/.test(String(arg0 instanceof Request ? arg0.url : arg0))) return json({ object: "response.input_tokens", input_tokens: 1200 });
    bodies.push(body);
    if (isObserver(body)) return observer();
    if (!tutor) throw new Error("network blocked in tests");
    return tutor(body);
  });
  vi.stubGlobal("fetch", f);
  return { f, bodies };
}
const tutorOk = (body: Body) => {
  const d = JSON.parse(String(body.input[0].content[0].text)).DATA;
  return json(response(JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, evidence_refs: [], annotation_proposals: [], uncertainties: [],
    sections: [{ kind: "OBSERVATION", text: "Harga turun bertahap.", context_ids: [d.image.context.context_id], evidence_refs: [d.image.image_observation_untrusted.observations[0].evidence_ref] }] })));
};
const tmp = () => mkdtempSync(join(tmpdir(), "ta3d-"));
const run = (usagePath = join(tmp(), "usage.jsonl")) =>
  runTa3({ mode: "mock", provider: openaiProvider(FAKE_KEY), env, units: ["T3-CLEAR#1"], usagePath }).then((r) => ({ r, usagePath }));
const evidenceOf = (usagePath: string) => {
  const unit = readFileSync(usagePath, "utf8").trim().split("\n").map((l) => JSON.parse(l)).find((l) => l.kind === "unit");
  return readFileSync(unit.evidence, "utf8");
};

beforeEach(() => void vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network blocked in tests"); })));
afterEach(() => vi.unstubAllGlobals());

describe("TA3 image runner through the real OpenAI adapter (fetch mock)", () => {
  it("HTTP 400 with param: one request, no repair/tutor/fallback; status and safe detail in report and evidence; body is the observer contract", async () => {
    const { f, bodies } = mockFetch(() => json({ error: { message: "Invalid schema for response_format (synthetic)", type: "invalid_request_error", code: "invalid_json_schema", param: "text.format.schema" } }, 400));
    const { r, usagePath } = await run();
    expect(f).toHaveBeenCalledTimes(1);
    const st = r.results[0].stages[0];
    expect([st.status, st.calls.length]).toEqual(["FAILED:PROVIDER_UNAVAILABLE", 1]); // public error stays generic
    expect(st.calls[0]).toMatchObject({ stage: "OBSERVER", purpose: "PRIMARY", outcome: "ERROR", error_class: "INVALID_REQUEST",
      input_tokens: null, diag: { http_status: 400, error_codes: ["invalid_json_schema"], model: null } });
    expect(st.calls[0].error_detail).toBe("400 Invalid schema for response_format (synthetic) | param: text.format.schema");
    expect(evidenceOf(usagePath)).toContain('"http_status": 400');
    expect(bodies[0]).toMatchObject({ model: "gpt-6-luna", store: false, max_output_tokens: 1500, reasoning: { effort: "low" },
      text: { format: { type: "json_schema", strict: true, schema: toStrictSchema(OBSERVATION_JSON_SCHEMA) } } });
    expect(bodies[0].input[0].content).toEqual([{ type: "input_text", text: expect.stringContaining("Deskripsikan gambar chart") },
      { type: "input_image", image_url: `data:image/png;base64,${CLEAR_B64}`, detail: "auto" }]);
  });

  it("secret sentinels and image data in a provider error never reach the report, evidence, ledger or logs", async () => {
    const SENTINELS = ["sk-proj-SENTINEL0123456789abcdefghijkl", "SENTINEL_BEARER_9f8e7d6c", CLEAR_B64.slice(0, 64)];
    const logs: string[] = [];
    for (const m of ["log", "error", "warn", "info"] as const) vi.spyOn(console, m).mockImplementation((...a) => void logs.push(a.map(String).join(" ")));
    mockFetch(() => json({ error: { message: `Bad request key=${SENTINELS[0]} Authorization: Bearer ${SENTINELS[1]} echo ${SENTINELS[2]}`, type: "invalid_request_error", code: null, param: null } }, 400));
    const { r, usagePath } = await run();
    const where = { report: JSON.stringify(r), evidence: evidenceOf(usagePath), ledger: readFileSync(usagePath, "utf8"), logs: logs.join("\n") };
    for (const s of [...SENTINELS, FAKE_KEY]) for (const [k, v] of Object.entries(where)) expect(v.includes(s), `${k} contains ${s.slice(0, 12)}`).toBe(false);
    vi.restoreAllMocks();
  });

  it("observer → tutor completed: DONE, diag keeps model and usage (output incl. reasoning) with no error detail", async () => {
    mockFetch(() => json(response(OBS)), tutorOk);
    const { r } = await run();
    const calls = r.results[0].stages[0].calls;
    expect(calls.map((c) => [c.stage, c.outcome, c.error_detail, c.diag?.model, c.output_tokens, c.thought_tokens, c.diag?.interaction_status]))
      .toEqual([["OBSERVER", "OK", null, "gpt-6-luna", 300, 40, "completed"], ["TUTOR", "OK", null, "gpt-6-luna", 300, 40, "completed"]]);
    expect(r.results[0].status).toBe("DONE");
    expect(r.identity).toMatchObject({ provider: "openai", model: "gpt-6-luna", reasoning_effort: "low", observer_max_output_tokens: 1500 });
  });

  it("incomplete: one call, INCOMPLETE with status and reported usage; never repaired", async () => {
    const { f } = mockFetch(() => json(response("", { status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [] })));
    const { r } = await run();
    expect(f).toHaveBeenCalledTimes(1);
    expect(r.results[0].stages[0].calls[0]).toMatchObject({ error_class: "INCOMPLETE", input_tokens: 1200, diag: { interaction_status: "incomplete", output_present: false },
      error_detail: expect.stringContaining("max_output_tokens") });
  });

  it("refusal: one call, POLICY_BLOCK, never repaired", async () => {
    const { f } = mockFetch(() => json(response("", { output: [{ type: "message", id: "m", status: "completed", role: "assistant", content: [{ type: "refusal", refusal: "no" }] }] })));
    const { r } = await run();
    expect(f).toHaveBeenCalledTimes(1);
    expect(r.results[0].stages[0].calls[0]).toMatchObject({ error_class: "POLICY_BLOCK" });
  });

  it("model mismatch: halts before any repair; reported model and usage kept", async () => {
    const { f } = mockFetch(() => json(response(OBS, { model: "gpt-6-luna-2026-09-01" })));
    const { r } = await run();
    expect(f).toHaveBeenCalledTimes(1);
    expect(r.status).toBe("HALTED:MODEL_MISMATCH");
    expect(r.results[0].stages[0].calls[0]).toMatchObject({ error_class: "MODEL_MISMATCH", input_tokens: 1200, diag: { model: "gpt-6-luna-2026-09-01" } });
  });

  it("safeErrorDetail bounds length and redacts credentials (incl. OpenAI sk- keys) and blobs", () => {
    expect(safeErrorDetail(`x-goog-api-key: abc123 token=zzz ${"A".repeat(50)} ${"y ".repeat(400)}`)).toMatch(/^x-goog-api-key=\[redacted\] token=\[redacted\] \[redacted-data\]/);
    expect(safeErrorDetail("got sk-proj-abcDEF12345 back")).toBe("got [redacted-key] back");
    expect(safeErrorDetail("y ".repeat(1000)).length).toBeLessThanOrEqual(400);
  });
});

describe("TA3 live wiring (OpenAI budget), offline", () => {
  const setup = (o: Record<string, unknown> = {}) => {
    const d = tmp();
    const approvalPath = join(d, "approval.json");
    writeFileSync(approvalPath, JSON.stringify({ scope: "OPENAI_SMOKE", provider: "openai", approved_by: "owner-test", approved_at: "2026-10-12", account_tier: "paid",
      synthetic_inputs_only: true, data_terms_decision: "synthetic fixtures only; test approval", model: "gpt-6-luna", reasoning_effort: "low",
      fixtures_manifest_sha256: manifestHash(), allowed_units: ["T3-CLEAR#1"], max_requests: 6, max_cost_usd: 1, price_per_1m_input_usd: 0.1,
      price_per_1m_output_usd: 0.5, worst_input_tokens_per_request: 12000, input_token_count_usd_per_request: 0.0001, ...o }));
    return { approvalPath, usagePath: join(d, "usage.jsonl"), evidenceDir: join(d, "units"), env: { ...env, OPENAI_API_KEY: FAKE_KEY, EVAL_MAX_CALLS: "3" } };
  };

  it("live: every request logged before sending with its reservation, usage after; Gemini ledgers untouched", async () => {
    const archive = ["evals/ta3-image-usage.jsonl", "evals/gate-b-usage.json"];
    const before = archive.map((p) => readFileSync(p).toString("base64"));
    const s = setup();
    const { f } = mockFetch(() => json(response(OBS)), tutorOk);
    const r = await runTa3({ mode: "live", units: ["T3-CLEAR#1"], rpm: 0, ...s });
    expect(f).toHaveBeenCalledTimes(4); // COUNT + GENERATE for observer and tutor
    expect([r.status, r.provider, r.provider_calls, r.http_requests]).toEqual(["LIVE_RUN", "openai", 2, 4]);
    const lines = readFileSync(s.usagePath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(lines.map((l) => `${l.kind}:${l.http ?? ""}`)).toEqual(["request:COUNT", "usage:COUNT", "request:GENERATE", "usage:GENERATE",
      "request:COUNT", "usage:COUNT", "request:GENERATE", "usage:GENERATE", "unit:"]);
    expect(lines[2]).toMatchObject({ runner: "ta3", unit: "T3-CLEAR#1", model: "gpt-6-luna", max_output_tokens: 1500, image: true, counted_input_tokens: 1200 });
    expect(lines[3]).toMatchObject({ output_tokens: 300, reasoning_tokens: 40, cost_usd: (1200 * 0.1 + 300 * 0.5) / 1e6, input_matches_count: true });
    expect(archive.map((p) => readFileSync(p).toString("base64"))).toEqual(before);
  });

  it("live refused before any request: Gemini approval, unit outside the approval, or a ledger that cannot be written", async () => {
    const f = vi.fn(async () => { throw new Error("network blocked in tests"); });
    vi.stubGlobal("fetch", f);
    await expect(runTa3({ mode: "live", units: ["T3-CLEAR#1"], ...setup(), approvalPath: "evals/ta3-image-approval.json" })).rejects.toThrow(/NOT_APPROVED/);
    await expect(runTa3({ mode: "live", units: ["T3-CLEAR#1"], ...setup({ allowed_units: ["E01#1"] }) })).rejects.toThrow(/UNIT_NOT_APPROVED/);
    const s = setup();
    const missing = join(tmp(), "missing", "usage.jsonl");
    await expect(runTa3({ mode: "live", units: ["T3-CLEAR#1"], rpm: 0, ...s, usagePath: missing })).rejects.toThrow(/ENOENT/);
    expect([f.mock.calls.length, existsSync(missing)]).toEqual([0, false]);
  });
});

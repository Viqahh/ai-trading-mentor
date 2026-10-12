// D-61 OpenAI adapter + live budget, offline: the real `openai` SDK behind a fetch mock with a fake key; any unscripted
// network call fails. Proves request bodies (text, image, strict schema), fail-closed outcomes, no hidden SDK retries,
// usage/cost without double-counting reasoning, ledger-before-send and redaction. Nothing here shows model quality.
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAFT_JSON_SCHEMA } from "@/mentor/contracts/turn";
import { OBSERVATION_JSON_SCHEMA } from "@/mentor/core/compile";
import { loadConfig } from "@/mentor/core/config";
import { generate } from "@/mentor/core/generate";
import { ProviderError, type Provider } from "@/mentor/providers/gemini";
import { inputTokenBound, openaiProvider, toStrictSchema } from "@/mentor/providers/openai";
import { buildObserverPrompt } from "@/mentor/core/compile";
import { budgetedProvider, costUsd, ledgerTotals, openaiPreflight, type OpenAIApproval } from "../../evals/openai-budget";
import { manifestHash } from "../../evals/ta3";

const FAKE_KEY = "sk-test-not-real-0000";
const PNG = readFileSync("fixtures/ta3/clear.png").toString("base64");
type Body = Record<string, unknown> & { input: { role: string; content: Record<string, unknown>[] }[]; text: { format: Record<string, unknown> } };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
export const oaResponse = (text: string, o: Record<string, unknown> = {}) => ({
  id: "resp_test", object: "response", created_at: 1760000000, status: "completed", model: "gpt-6-luna", error: null, incomplete_details: null,
  output: [{ type: "message", id: "msg_1", status: "completed", role: "assistant", content: [{ type: "output_text", text, annotations: [] }] }],
  usage: { input_tokens: 1000, input_tokens_details: { cached_tokens: 0 }, output_tokens: 500, output_tokens_details: { reasoning_tokens: 400 }, total_tokens: 1500 },
  ...o,
});
const apiError = (status: number, message: string, code: string | null = null, param: string | null = null) =>
  json({ error: { message, type: "invalid_request_error", code, param } }, status);

function mockFetch(...script: ((init?: RequestInit) => Response | Promise<Response>)[]) {
  const bodies: Body[] = [];
  const urls: string[] = [];
  const headers: Headers[] = [];
  const f = vi.fn(async (arg0: unknown, init?: RequestInit) => {
    urls.push(String(arg0 instanceof Request ? arg0.url : arg0));
    headers.push(new Headers(init?.headers ?? (arg0 as Request).headers));
    bodies.push(JSON.parse(init?.body !== undefined ? await new Response(init.body).text() : await (arg0 as Request).text()));
    const next = script.shift();
    if (!next) throw new Error("network blocked in tests");
    return next(init);
  });
  vi.stubGlobal("fetch", f);
  return { f, bodies, urls, headers };
}
const req = (o: Partial<Parameters<Provider>[0]> = {}) =>
  ({ model: "gpt-6-luna", system: "SYS", input: "INPUT", jsonSchema: DRAFT_JSON_SCHEMA, maxOutputTokens: 2400, timeoutMs: 20_000, ...o });
const cfg = { ...loadConfig({}), fallbackEnabled: false, requireResolvedModel: true };

beforeEach(() => void vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network blocked in tests"); })));
afterEach(() => vi.unstubAllGlobals());

describe("strict JSON Schema (documented Structured Outputs subset)", () => {
  const walk = (n: unknown, f: (o: Record<string, unknown>) => void) => {
    if (Array.isArray(n)) return n.forEach((x) => walk(x, f));
    if (!n || typeof n !== "object") return;
    f(n as Record<string, unknown>);
    for (const [k, v] of Object.entries(n)) {
      if (k === "properties") Object.values(v as object).forEach((x) => walk(x, f));
      else walk(v, f);
    }
  };
  it.each([["tutor draft", DRAFT_JSON_SCHEMA], ["image observation", OBSERVATION_JSON_SCHEMA]])("%s: closed objects, all fields required, nullable via anyOf null, supported keywords only", (_, raw) => {
    const s = toStrictSchema(raw) as Record<string, unknown>;
    expect(s.type).toBe("object");
    walk(s, (o) => {
      for (const k of ["$schema", "minLength", "maxLength", "allOf", "not", "if", "then", "else", "patternProperties"]) expect(o).not.toHaveProperty(k);
      if (o.type === "object") {
        expect(o.additionalProperties).toBe(false);
        expect([...(o.required as string[])].sort()).toEqual(Object.keys(o.properties as object).sort());
      }
    });
  });
  it("nullable enum and nullable object keep null representable; the backend validator is unchanged", () => {
    const d = toStrictSchema(DRAFT_JSON_SCHEMA) as { properties: Record<string, unknown> };
    expect(d.properties.assessment).toEqual({ anyOf: [{ type: "string", enum: ["CORRECT", "PARTIAL", "INCORRECT"] }, { type: "null" }] });
    const o = toStrictSchema(OBSERVATION_JSON_SCHEMA) as { properties: { observations: { items: { properties: { region: { anyOf: unknown[] } } } } } };
    expect(o.properties.observations.items.properties.region.anyOf[1]).toEqual({ type: "null" });
  });
  it("refuses instead of weakening: open object, optional field, root anyOf", () => {
    expect(() => toStrictSchema({ type: "object", properties: { a: { type: "string" } }, required: ["a"] })).toThrow(/strict/);
    expect(() => toStrictSchema({ type: "object", properties: { a: { type: "string" } }, required: [], additionalProperties: false })).toThrow(/required/);
    expect(() => toStrictSchema({ anyOf: [{ type: "object", properties: {}, required: [], additionalProperties: false }] })).toThrow(/root/);
  });
});

describe("OpenAI Responses adapter (SDK + fetch mock)", () => {
  it("text: one POST /responses, store=false, strict text.format, explicit reasoning low, cap; key only in the auth header", async () => {
    const { f, bodies, urls, headers } = mockFetch(() => json(oaResponse("{}")));
    const r = await openaiProvider(FAKE_KEY)(req());
    expect(f).toHaveBeenCalledTimes(1);
    expect(urls[0]).toMatch(/\/v1\/responses$/);
    expect(headers[0].get("authorization")).toBe(`Bearer ${FAKE_KEY}`);
    expect(bodies[0]).toEqual({
      model: "gpt-6-luna", instructions: "SYS", input: [{ role: "user", content: [{ type: "input_text", text: "INPUT" }] }],
      text: { format: { type: "json_schema", name: "mentor_output", schema: toStrictSchema(DRAFT_JSON_SCHEMA), strict: true } },
      reasoning: { effort: "low" }, max_output_tokens: 2400, store: false,
    });
    // output_tokens is the billed total incl. reasoning; reasoning is the subset (never added again)
    expect(r).toMatchObject({ text: "{}", inputTokens: 1000, outputTokens: 500, thoughtTokens: 400, diag: { model: "gpt-6-luna", interaction_status: "completed", http_status: 200 } });
  });

  it("image: inline data URL input_image (no Files API), observer cap 1500, observation schema", async () => {
    const { f, bodies, urls } = mockFetch(() => json(oaResponse("{}")));
    await openaiProvider(FAKE_KEY)(req({ jsonSchema: OBSERVATION_JSON_SCHEMA, maxOutputTokens: 1500, image: { mime: "image/png", data: PNG } }));
    expect(f).toHaveBeenCalledTimes(1);
    expect(urls.every((u) => !u.includes("/files"))).toBe(true);
    expect(bodies[0].input[0].content).toEqual([{ type: "input_text", text: "INPUT" }, { type: "input_image", image_url: `data:image/png;base64,${PNG}`, detail: "auto" }]);
    expect(bodies[0]).toMatchObject({ max_output_tokens: 1500, text: { format: { schema: toStrictSchema(OBSERVATION_JSON_SCHEMA), strict: true } } });
  });

  it.each([
    ["refusal", oaResponse("", { output: [{ type: "message", id: "m", status: "completed", role: "assistant", content: [{ type: "refusal", refusal: "no" }] }] }), "POLICY_BLOCK"],
    ["incomplete", oaResponse("{\"partial\":", { status: "incomplete", incomplete_details: { reason: "max_output_tokens" } }), "INCOMPLETE"],
    ["failed", oaResponse("", { status: "failed", output: [], error: { code: "server_error", message: "x" } }), "UNKNOWN"],
  ])("%s: fail-closed, usage kept, never repaired (one call)", async (_, body, cls) => {
    const { f } = mockFetch(() => json(body));
    const g = await generate(openaiProvider(FAKE_KEY), cfg, req(), () => ({ ok: true as const, outcome: 1 }));
    expect(f).toHaveBeenCalledTimes(1);
    expect(g.ok).toBe(false);
    expect(g.calls).toHaveLength(1);
    expect(g.calls[0]).toMatchObject({ outcome: "ERROR", error_class: cls, input_tokens: 1000, output_tokens: 500, thought_tokens: 400 });
  });

  it.each([
    [400, "Invalid schema for response_format 'mentor_output'", "invalid_json_schema", "text.format.schema", "INVALID_REQUEST"],
    [401, "Incorrect API key provided", "invalid_api_key", null, "AUTH"],
    [429, "Rate limit reached for gpt-6-luna on requests per min (RPM)", "rate_limit_exceeded", null, "TRANSIENT_RATE"],
    [429, "You exceeded your current quota, please check your plan and billing details.", "insufficient_quota", null, "QUOTA_OR_BILLING"],
    [503, "The server is overloaded", null, null, "TRANSIENT_UNAVAILABLE"],
  ])("HTTP %i: one request (no SDK retry), class from status/body, sanitized detail with param", async (status, message, code, param, cls) => {
    const { f } = mockFetch(() => apiError(status, message, code, param), () => json(oaResponse("{}")));
    const g = await generate(openaiProvider(FAKE_KEY), cfg, req(), () => ({ ok: false as const, errors: ["x"] }));
    expect(f).toHaveBeenCalledTimes(1);
    expect(g.calls[0]).toMatchObject({ error_class: cls, input_tokens: null, diag: { http_status: status, error_codes: code ? [code] : ["invalid_request_error"], model: null } });
    expect(g.calls[0].error_detail).toContain(message.slice(0, 12)); // "key provided" may itself be redacted (over-redaction is acceptable)
    if (param) expect(g.calls[0].error_detail).toContain(`param: ${param}`);
  });

  it("timeout: PROVIDER_DEADLINE after one request; unknown usage stays null", async () => {
    // never answers; like real fetch it rejects when the request signal aborts
    const { f } = mockFetch((init) => new Promise<Response>((_, rej) => init?.signal?.addEventListener("abort", () => rej(init.signal!.reason))));
    const err = await openaiProvider(FAKE_KEY)(req({ timeoutMs: 50 })).catch((e) => e);
    expect(f).toHaveBeenCalledTimes(1);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err).toMatchObject({ cls: "PROVIDER_DEADLINE", diag: { input_tokens: null, http_status: null } });
  });

  it("model mismatch (e.g. a dated snapshot) stops before any repair, even with invalid output", async () => {
    const { f } = mockFetch(() => json(oaResponse("not json", { model: "gpt-6-luna-2026-09-01" })), () => json(oaResponse("{}")));
    const g = await generate(openaiProvider(FAKE_KEY), cfg, req(), () => ({ ok: false as const, errors: ["invalid"] }));
    expect(f).toHaveBeenCalledTimes(1);
    expect(g).toMatchObject({ ok: false, modelResolved: "gpt-6-luna-2026-09-01" });
    expect(g.calls[0]).toMatchObject({ error_class: "MODEL_MISMATCH", output_tokens: 500 });
  });

  it("invalid completed output gets exactly one repair (validator unchanged)", async () => {
    const { f } = mockFetch(() => json(oaResponse("{}")), () => json(oaResponse("{}")));
    let n = 0;
    const g = await generate(openaiProvider(FAKE_KEY), cfg, req(), () => (n++ ? { ok: true as const, outcome: 1 } : { ok: false as const, errors: ["x"] }));
    expect(f).toHaveBeenCalledTimes(2);
    expect(g.calls.map((c) => c.purpose)).toEqual(["PRIMARY", "REPAIR"]);
  });

  it("secrets and image bytes never reach call records", async () => {
    const SENT = ["sk-proj-SENTINELabcdefghijklmnopqrstuvwxyz0123", "SENTINEL_BEARER_9f8e7d6c", PNG.slice(100, 164)];
    mockFetch(() => apiError(400, `Bad key=${SENT[0]} Authorization: Bearer ${SENT[1]} echo ${SENT[2]}`));
    const g = await generate(openaiProvider(FAKE_KEY), cfg, req({ image: { mime: "image/png", data: PNG } }), () => ({ ok: true as const, outcome: 1 }));
    const text = JSON.stringify(g); // call records and the failure message (reports store both)
    for (const s of [...SENT, FAKE_KEY]) expect(text.includes(s), s.slice(0, 12)).toBe(false);
  });
});

describe("OpenAI live budget (approval + ledger)", () => {
  const dir = () => mkdtempSync(join(tmpdir(), "oa-budget-"));
  const approval = (o: Partial<OpenAIApproval> = {}): OpenAIApproval => ({
    scope: "OPENAI_SMOKE", provider: "openai", approved_by: "owner-test", approved_at: "2026-10-12", account_tier: "paid", synthetic_inputs_only: true,
    data_terms_decision: "synthetic fixtures only; test approval", model: "gpt-6-luna", reasoning_effort: "low", fixtures_manifest_sha256: manifestHash(),
    allowed_units: ["E01#1", "T3-CLEAR#1"], max_requests: 3, max_cost_usd: 1, price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5,
    worst_input_tokens_per_request: 12_000, ...o,
  });
  const ok: Provider = async (r) => ({ text: "{}", inputTokens: 1000, outputTokens: 500, thoughtTokens: 400,
    diag: { model: r.model, interaction_status: "completed", http_status: 200, error_codes: null, input_tokens: 1000, output_tokens: 500, thought_tokens: 400, output_present: true, continuation_token_present: null } });

  it("cost: reasoning is inside output_tokens and is not added again; unknown usage → null", () => {
    expect(costUsd(approval(), 1000, 500)).toBeCloseTo((1000 * 0.1 + 500 * 0.5) / 1e6, 12);
    expect(costUsd(approval(), null, 500)).toBeNull();
  });

  it("request line before the call, usage line after; committed cost uses the measured cost", async () => {
    const usagePath = join(dir(), "u.jsonl");
    const seen: number[] = [];
    const b = budgetedProvider(async (r) => { seen.push(readFileSync(usagePath, "utf8").trim().split("\n").length); return ok(r); },
      { approval: approval(), usagePath, runId: "r", runner: "ta1", unit: () => "E01#1", maxCalls: 2 });
    await b.provider(req());
    expect(seen).toEqual([1]);
    const lines = readFileSync(usagePath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(lines.map((l) => [l.kind, l.unit ?? null])).toEqual([["request", "E01#1"], ["usage", null]]);
    expect(lines[1]).toMatchObject({ input_tokens: 1000, output_tokens: 500, reasoning_tokens: 400, cost_usd: (1000 * 0.1 + 500 * 0.5) / 1e6 });
    expect(ledgerTotals(usagePath)).toMatchObject({ requests: 1, usage_unknown: 0 });
    expect(ledgerTotals(usagePath).committed_usd).toBeCloseTo(0.00035, 9);
  });

  it("ledger write failure: provider not called, nothing counted", async () => {
    const inner = vi.fn(ok);
    const usagePath = join(dir(), "missing", "u.jsonl");
    const b = budgetedProvider(inner, { approval: approval(), usagePath, runId: "r", runner: "ta1", unit: () => "E01#1", maxCalls: 2 });
    await expect(b.provider(req())).rejects.toThrow(/ENOENT/);
    expect([inner.mock.calls.length, b.sent(), existsSync(usagePath)]).toEqual([0, 0, false]);
  });

  it("caps refuse before sending and write nothing: run cap, approval requests, cost, model", async () => {
    const usagePath = join(dir(), "u.jsonl");
    const inner = vi.fn(ok);
    const mk = (a: OpenAIApproval, maxCalls = 9) => budgetedProvider(inner, { approval: a, usagePath, runId: "r", runner: "ta1", unit: () => "E01#1", maxCalls });
    const run = mk(approval(), 1);
    await run.provider(req());
    await expect(run.provider(req())).rejects.toMatchObject({ cls: "QUOTA_OR_BILLING", message: expect.stringMatching(/batas call run/) });
    await mk(approval()).provider(req());
    await mk(approval()).provider(req());
    await expect(mk(approval()).provider(req())).rejects.toThrow(/batas request approval/); // 3 of 3 used across "processes"
    await expect(mk(approval({ max_requests: 99, max_cost_usd: 0.002 })).provider(req())).rejects.toThrow(/batas biaya/);
    await expect(mk(approval({ max_requests: 99 })).provider(req({ model: "gpt-other" }))).rejects.toThrow(/tidak ada di approval/);
    expect(inner).toHaveBeenCalledTimes(3);
    expect(ledgerTotals(usagePath).requests).toBe(3);
  });

  it("a failed request still counts, at its measured or reserved cost", async () => {
    const usagePath = join(dir(), "u.jsonl");
    const b = budgetedProvider(async () => { throw new ProviderError("TRANSIENT_UNAVAILABLE", "503", 503); },
      { approval: approval(), usagePath, runId: "r", runner: "ta1", unit: () => "E01#1", maxCalls: 2 });
    await expect(b.provider(req())).rejects.toThrow("503");
    expect(ledgerTotals(usagePath)).toMatchObject({ requests: 1, usage_unknown: 1 });
    const bound = inputTokenBound(req(), "none")!; // unknown usage keeps the reservation made from the request's own bound
    expect(ledgerTotals(usagePath).committed_usd).toBeCloseTo((bound * 0.1 + 2400 * 0.5) / 1e6, 12);
  });

  it("D-61 audit 2: a request not covered by a bound within the approved input ceiling is refused before ledger and provider", async () => {
    const usagePath = join(dir(), "u.jsonl");
    const inner = vi.fn(ok);
    const b = budgetedProvider(inner, { approval: approval(), usagePath, runId: "r", runner: "ta1", unit: () => "E01#1", maxCalls: 9 });
    await expect(b.provider(req({ input: "x".repeat(100_000) }))).rejects.toMatchObject({ cls: "QUOTA_OR_BILLING", message: expect.stringMatching(/batas input request \d+ token > plafon approval 12000/) });
    const big = (await import("sharp")).default({ create: { width: 6000, height: 6000, channels: 3, background: "#000" } }).png();
    await expect(b.provider(req({ image: { mime: "image/png", data: (await big.toBuffer()).toString("base64") } }))).rejects.toThrow(/tidak tercakup batas token/); // 35,344 patches > 30,000
    const wide = (await import("sharp")).default({ create: { width: 4000, height: 2000, channels: 3, background: "#000" } }).png(); // 7,875 patches × 2.46
    await expect(b.provider(req({ image: { mime: "image/png", data: (await wide.toBuffer()).toString("base64") } }))).rejects.toThrow(/plafon approval 12000/);
    await expect(b.provider(req({ image: { mime: "image/png", data: Buffer.from("not an image").toString("base64") } }))).rejects.toThrow(/tidak tercakup batas token/);
    expect([inner.mock.calls.length, b.sent(), existsSync(usagePath)]).toEqual([0, 0, false]);
  });

  it("D-61 audit 2: within the bound → sent; reservation from the request's bound; measured cost without double reasoning", async () => {
    const usagePath = join(dir(), "u.jsonl");
    const b = budgetedProvider(ok, { approval: approval(), usagePath, runId: "r", runner: "ta3", unit: () => "T3-CLEAR#1", maxCalls: 9 });
    const r = { ...buildObserverPrompt(), model: "gpt-6-luna", jsonSchema: OBSERVATION_JSON_SCHEMA, maxOutputTokens: 1500, timeoutMs: 25_000, image: { mime: "image/png", data: PNG } };
    await b.provider(r);
    const bound = inputTokenBound(r, { width: 960, height: 540 })!;
    const [line, usage] = readFileSync(usagePath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(line).toMatchObject({ input_bound_tokens: bound, reserved_usd: (bound * 0.1 + 1500 * 0.5) / 1e6, image: true });
    expect(usage).toMatchObject({ cost_usd: (1000 * 0.1 + 500 * 0.5) / 1e6, reasoning_tokens: 400, input_within_bound: true });
    // the actual T3-CLEAR#1 observer request reported 1,344 input tokens (smoke report): the bound covers it
    expect(bound).toBeGreaterThanOrEqual(1344);
    expect(bound).toBeLessThanOrEqual(12_000);
  });

  it("preflight: wrong or Gemini approval, model, manifest, unit, call and cost limits refused; key never echoed", () => {
    const d = dir();
    const write = (a: unknown) => { const p = join(d, `${Math.random()}.json`); writeFileSync(p, JSON.stringify(a)); return p; };
    const env = { OPENAI_API_KEY: FAKE_KEY, MENTOR_PRIMARY_MODEL: "gpt-6-luna", EVAL_MAX_CALLS: "2" };
    const base = { units: ["E01#1"], worstCalls: 2, maxOutputTokens: 2400, manifestSha: manifestHash(), usagePath: join(d, "u.jsonl") };
    const good = openaiPreflight(env, { ...base, approvalPath: write(approval()) });
    expect(good).toMatchObject({ ready: true, reasons: [], requests_remaining: 3, key_present: true });
    expect(JSON.stringify(good)).not.toContain(FAKE_KEY);
    expect(openaiPreflight(env, { ...base, approvalPath: "evals/gate-b-approval.json" }).reasons.join()).toMatch(/bukan approval OpenAI/);
    expect(openaiPreflight(env, { ...base, approvalPath: "evals/ta3-image-approval.json" }).reasons.join()).toMatch(/bukan approval OpenAI/);
    const p = write(approval());
    const reasons = (e: Record<string, string>, o: Partial<typeof base> = {}) => openaiPreflight({ ...env, ...e }, { ...base, ...o, approvalPath: p }).reasons.join(" | ");
    expect(reasons({ MENTOR_PRIMARY_MODEL: "gpt-other" })).toMatch(/MODEL_NOT_APPROVED/);
    expect(reasons({}, { manifestSha: "0".repeat(64) })).toMatch(/APPROVAL_FIXTURE_MISMATCH/);
    expect(reasons({}, { units: ["E33#1"] })).toMatch(/UNIT_NOT_APPROVED: E33#1/);
    expect(reasons({ EVAL_MAX_CALLS: "1" })).toMatch(/worst-case 2/);
    expect(reasons({ EVAL_MAX_CALLS: "4" }, { worstCalls: 4 })).toMatch(/sisa request approval 3/);
    expect(reasons({ OPENAI_API_KEY: "" })).toMatch(/OPENAI_API_KEY/);
    expect(openaiPreflight(env, { ...base, approvalPath: write(approval({ max_cost_usd: 0.001 })) }).reasons.join()).toMatch(/biaya worst-case/);
  });
});

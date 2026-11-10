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
import { openaiInputCounter, openaiProvider, toStrictSchema } from "@/mentor/providers/openai";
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

describe("OpenAI live budget: official input-token COUNT before every GENERATE (D-61 audit finding 2)", () => {
  const dir = () => mkdtempSync(join(tmpdir(), "oa-budget-"));
  const approval = (o: Partial<OpenAIApproval> = {}): OpenAIApproval => ({
    scope: "OPENAI_SMOKE", provider: "openai", approved_by: "owner-test", approved_at: "2026-10-12", account_tier: "paid", synthetic_inputs_only: true,
    data_terms_decision: "synthetic fixtures only; test approval", model: "gpt-6-luna", reasoning_effort: "low", fixtures_manifest_sha256: manifestHash(),
    allowed_units: ["E01#1", "T3-CLEAR#1"], max_requests: 6, max_cost_usd: 1, price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5,
    worst_input_tokens_per_request: 12_000, input_token_count_usd_per_request: 0.0001, ...o,
  });
  const COUNT_URL = /\/v1\/responses\/input_tokens$/;
  const counted = (n: unknown = 1000, o: Record<string, unknown> = {}) => () => json({ object: "response.input_tokens", input_tokens: n, ...o });
  /** Real SDK for both endpoints; fetch routed by URL. Records each HTTP with the ledger length seen at send time. */
  function route(usagePath: string, count: (init?: RequestInit) => Response | Promise<Response>, gen: () => Response = () => json(oaResponse("{}"))) {
    const http: { url: string; body: Record<string, unknown>; ledgerLines: number }[] = [];
    const f = vi.fn(async (arg0: unknown, init?: RequestInit) => {
      const url = String(arg0 instanceof Request ? arg0.url : arg0);
      http.push({ url, body: JSON.parse(init?.body !== undefined ? await new Response(init.body).text() : await (arg0 as Request).text()),
        ledgerLines: existsSync(usagePath) ? readFileSync(usagePath, "utf8").trim().split("\n").length : 0 });
      return COUNT_URL.test(url) ? count(init) : gen();
    });
    vi.stubGlobal("fetch", f);
    return { f, http, gens: () => http.filter((h) => !COUNT_URL.test(h.url)).length };
  }
  const budget = (usagePath: string, o: Partial<Parameters<typeof budgetedProvider>[1]> = {}) =>
    budgetedProvider(openaiProvider(FAKE_KEY), { approval: approval(), count: openaiInputCounter(FAKE_KEY), usagePath, runId: "r", runner: "ta1", unit: () => "E01#1", maxCalls: 9, ...o });
  const lines = (p: string) => readFileSync(p, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const observerReq = () => ({ ...buildObserverPrompt(), model: "gpt-6-luna", jsonSchema: OBSERVATION_JSON_SCHEMA, maxOutputTokens: 1500, timeoutMs: 25_000, image: { mime: "image/png", data: PNG } });

  it("cost: reasoning is inside output_tokens and is not added again; unknown usage → null", () => {
    expect(costUsd(approval(), 1000, 500)).toBeCloseTo((1000 * 0.1 + 500 * 0.5) / 1e6, 12);
    expect(costUsd(approval(), null, 500)).toBeNull();
  });

  it.each([["text", () => req()], ["image observer", observerReq]])("%s: COUNT sends exactly the generation input payload (model, instructions, input incl. image/detail, text.format, reasoning)", async (_, mk) => {
    const usagePath = join(dir(), "u.jsonl");
    const { http } = route(usagePath, counted());
    await budget(usagePath).provider(mk());
    expect(http.map((h) => COUNT_URL.test(h.url) ? "COUNT" : "GENERATE")).toEqual(["COUNT", "GENERATE"]);
    const [count, gen] = http.map((h) => h.body);
    const { max_output_tokens, store, ...genInput } = gen;
    expect([max_output_tokens, store]).toEqual([mk().maxOutputTokens, false]);
    expect(count).toEqual(genInput);
    expect(Object.keys(count).sort()).toEqual(["input", "instructions", "model", "reasoning", "text"]);
  });

  describe("D-96: a COUNT settles at 0 only under an approval stating it is free", () => {
    const run = async (countUsd: number, count: Parameters<typeof route>[1] = counted(1200)) => {
      const usagePath = join(dir(), "u.jsonl");
      route(usagePath, count);
      const b = budget(usagePath, { approval: approval({ input_token_count_usd_per_request: countUsd }) });
      const out = await b.provider(req()).then(() => "OK", (e) => (e as Error).message);
      return { out, b, L: lines(usagePath), totals: ledgerTotals(usagePath) };
    };
    it("free: reserves 0, settles at 0; committed holds only the generation; the HTTP is still counted", async () => {
      const { L, b, totals } = await run(0);
      expect(L[0]).toMatchObject({ http: "COUNT", reserved_usd: 0 });
      expect(L[1]).toMatchObject({ http: "COUNT", outcome: "OK", input_tokens: 1200, cost_usd: 0 });
      expect(totals).toMatchObject({ requests: 2, count_requests: 1, usage_unknown: 0 });
      expect(totals.committed_usd).toBeCloseTo((1000 * 0.1 + 500 * 0.5) / 1e6, 12);
      expect([b.sent(), b.http()]).toEqual([1, 2]);
    });
    it("free: a failed COUNT also settles at 0 and sends no generation", async () => {
      const { out, L, totals } = await run(0, () => json({ error: { message: "x" } }, 400));
      expect(out).toMatch(/COUNT gagal/);
      expect(L.map((l) => [l.kind, l.http, l.cost_usd])).toEqual([["request", "COUNT", undefined], ["usage", "COUNT", 0]]);
      expect(totals.committed_usd).toBe(0);
    });
    it("priced: the cost stays empty and the reservation stays committed, on success and on failure", async () => {
      const ok = await run(0.0012);
      expect(ok.L[1]).toMatchObject({ http: "COUNT", cost_usd: null });
      expect(ok.totals).toMatchObject({ usage_unknown: 1 });
      expect(ok.totals.committed_usd).toBeCloseTo(0.0012 + (1000 * 0.1 + 500 * 0.5) / 1e6, 12);
      const failed = await run(0.0012, () => json({ error: { message: "x" } }, 400));
      expect(failed.L[1]).toMatchObject({ http: "COUNT", cost_usd: null });
      expect(failed.totals.committed_usd).toBeCloseTo(0.0012, 12);
    });
    it("absent: COUNT is not authorized and nothing is sent", async () => {
      const usagePath = join(dir(), "u.jsonl");
      const { f } = route(usagePath, counted());
      const { input_token_count_usd_per_request: _, ...rest } = approval(); // eslint-disable-line @typescript-eslint/no-unused-vars
      await expect(budget(usagePath, { approval: rest as OpenAIApproval }).provider(req())).rejects.toThrow(/COUNT input token belum diotorisasi/);
      expect(f).not.toHaveBeenCalled();
    });
    it("free COUNT does not free a generation with unknown usage: its reservation stays", async () => {
      const usagePath = join(dir(), "u.jsonl");
      route(usagePath, counted(1200), () => json({ error: { message: "boom" } }, 500));
      await budget(usagePath, { approval: approval({ input_token_count_usd_per_request: 0 }) }).provider(req()).catch(() => {});
      const L = lines(usagePath);
      expect(L.filter((l) => l.kind === "usage").map((l) => [l.http, l.cost_usd])).toEqual([["COUNT", 0], ["GENERATE", null]]);
      expect(ledgerTotals(usagePath).committed_usd).toBeCloseTo((1200 * 0.1 + 2400 * 0.5) / 1e6, 12);
    });
    it("free COUNT still needs room in the HTTP limit, before anything is sent", async () => {
      const usagePath = join(dir(), "u.jsonl");
      const { f } = route(usagePath, counted());
      await expect(budget(usagePath, { approval: approval({ input_token_count_usd_per_request: 0, max_requests: 1 }) }).provider(req())).rejects.toThrow(/sisa request approval/);
      expect(f).not.toHaveBeenCalled();
    });
    it("only the Production approval states COUNT is free; its other limits are unchanged", () => {
      const read = (f: string) => JSON.parse(readFileSync(`evals/${f}`, "utf8")) as Record<string, unknown>;
      expect(read("openai-approval-production.json")).toMatchObject({ input_token_count_usd_per_request: 0, max_requests: 250, max_generations: 125, max_cost_usd: 5, duration_days: 14 });
      for (const f of ["openai-approval-app-local.json", "openai-approval-cloud-preview.json", "openai-approval-observer-sol.json", "openai-approval-owner-trial.json", "openai-approval-real-image.json", "openai-approval.json"])
        expect(read(f).input_token_count_usd_per_request).toBe(0.0012);
    });
  });

  it("every HTTP has its ledger line first; COUNT and GENERATE recorded separately; reservation from the official count; measured cost without double reasoning", async () => {
    const usagePath = join(dir(), "u.jsonl");
    const { http } = route(usagePath, counted(1200));
    const b = budget(usagePath);
    await b.provider(req());
    expect(http.map((h) => h.ledgerLines)).toEqual([1, 3]); // COUNT after its request line; GENERATE after COUNT request+usage and its own request line
    const L = lines(usagePath);
    expect(L.map((l) => [l.kind, l.http])).toEqual([["request", "COUNT"], ["usage", "COUNT"], ["request", "GENERATE"], ["usage", "GENERATE"]]);
    expect(L[0]).toMatchObject({ reserved_usd: 0.0001, unit: "E01#1" });
    expect(L[1]).toMatchObject({ outcome: "OK", input_tokens: 1200, cost_usd: null }); // COUNT price unknown → reservation kept
    expect(L[2]).toMatchObject({ counted_input_tokens: 1200, max_output_tokens: 2400, reserved_usd: (1200 * 0.1 + 2400 * 0.5) / 1e6 });
    expect(L[3]).toMatchObject({ input_tokens: 1000, output_tokens: 500, reasoning_tokens: 400, cost_usd: (1000 * 0.1 + 500 * 0.5) / 1e6, input_matches_count: false });
    expect(ledgerTotals(usagePath)).toMatchObject({ requests: 2, count_requests: 1, usage_unknown: 1 });
    expect(ledgerTotals(usagePath).committed_usd).toBeCloseTo(0.0001 + 0.00035, 12);
    expect([b.sent(), b.http()]).toEqual([1, 2]);
    expect(readFileSync(usagePath, "utf8")).not.toContain(FAKE_KEY);
  });

  it("image bytes and the key never reach the ledger", async () => {
    const usagePath = join(dir(), "u.jsonl");
    route(usagePath, counted());
    await budget(usagePath, { runner: "ta3", unit: () => "T3-CLEAR#1" }).provider(observerReq());
    const text = readFileSync(usagePath, "utf8");
    for (const s of [PNG.slice(0, 64), PNG.slice(5000, 5064), FAKE_KEY]) expect(text.includes(s)).toBe(false);
    expect(lines(usagePath)[0]).toMatchObject({ http: "COUNT", image: true });
  });

  it.each([
    ["HTTP 400", () => apiError(400, "Invalid input", "invalid_request_error"), "INVALID_REQUEST"],
    ["HTTP 403 (permission)", () => apiError(403, "You do not have access to this endpoint", "insufficient_permissions"), "AUTH"],
    ["HTTP 429", () => apiError(429, "Rate limit reached for requests per min", "rate_limit_exceeded"), "TRANSIENT_RATE"],
    ["HTTP 500", () => apiError(500, "server error"), "TRANSIENT_UNAVAILABLE"],
    ["zero", counted(0), "UNKNOWN"], ["negative", counted(-5), "UNKNOWN"], ["fraction", counted(10.5), "UNKNOWN"], ["missing", () => json({ object: "response.input_tokens" }), "UNKNOWN"],
    ["string", counted("1000"), "UNKNOWN"], ["wrong object", counted(1000, { object: "response" }), "UNKNOWN"],
  ])("COUNT %s → generation never sent; COUNT still recorded (one HTTP, no SDK retry)", async (_, res, cls) => {
    const usagePath = join(dir(), "u.jsonl");
    const { f, gens } = route(usagePath, res as () => Response);
    await expect(budget(usagePath).provider(req())).rejects.toMatchObject({ cls, message: expect.stringMatching(/^COUNT gagal, generation tidak dikirim/) });
    expect([f.mock.calls.length, gens()]).toEqual([1, 0]);
    expect(lines(usagePath).map((l) => [l.kind, l.http])).toEqual([["request", "COUNT"], ["usage", "COUNT"]]);
    expect(ledgerTotals(usagePath)).toMatchObject({ requests: 1, count_requests: 1 });
  });

  it("COUNT timeout → PROVIDER_DEADLINE, no generation; COUNT time comes out of the generation call's own deadline", async () => {
    const usagePath = join(dir(), "u.jsonl");
    const hang = (init?: RequestInit) => new Promise<Response>((_, rej) => init?.signal?.addEventListener("abort", () => rej(init.signal!.reason)));
    const { gens } = route(usagePath, hang);
    await expect(budget(usagePath).provider(req({ timeoutMs: 50 }))).rejects.toMatchObject({ cls: "PROVIDER_DEADLINE" });
    expect(gens()).toBe(0);
    // A count that used the whole call budget leaves no time: generation refused, not sent.
    let t = 0;
    const inner = vi.fn<Provider>();
    const slow = budgetedProvider(inner, { approval: approval(), count: async () => { t += 20_000; return 1000; }, usagePath: join(dir(), "u.jsonl"), runId: "r",
      runner: "ta1", unit: () => "E01#1", maxCalls: 9, now: () => t });
    await expect(slow.provider(req({ timeoutMs: 20_000 }))).rejects.toMatchObject({ cls: "PROVIDER_DEADLINE" });
    const timeouts: number[] = [];
    t = 0;
    const ok2 = budgetedProvider(async (r) => { timeouts.push(r.timeoutMs); return { text: "{}", inputTokens: 1, outputTokens: 1 }; },
      { approval: approval(), count: async () => { t += 3_000; return 1000; }, usagePath: join(dir(), "u.jsonl"), runId: "r", runner: "ta1", unit: () => "E01#1", maxCalls: 9, now: () => t });
    await ok2.provider(req({ timeoutMs: 20_000 }));
    expect([inner.mock.calls.length, timeouts]).toEqual([0, [17_000]]);
  });

  it("official count over the approved ceiling, or a cost that no longer fits, → generation never sent", async () => {
    const over = join(dir(), "u.jsonl");
    const a = route(over, counted(12_001));
    await expect(budget(over).provider(req())).rejects.toThrow(/input 12001 token \(hitungan resmi\) > plafon approval 12000/);
    expect(a.gens()).toBe(0);
    const tight = join(dir(), "u.jsonl");
    const b = route(tight, counted(11_000)); // passes the ceiling-based pre-check, then the counted reservation does not fit
    const cap = 0.0001 + (12_000 * 0.1 + 2400 * 0.5) / 1e6; // exactly COUNT + worst GENERATE at the ceiling
    await expect(budget(tight, { approval: approval({ max_cost_usd: cap - 0.0001 + 0.00005 }) }).provider(req())).rejects.toThrow(/tidak cukup untuk COUNT \+ GENERATE/);
    expect(b.f).toHaveBeenCalledTimes(0); // pre-check: not even COUNT
    expect(existsSync(tight)).toBe(false);
  });

  it("refused before any HTTP or ledger line: COUNT not authorized, no room for COUNT + GENERATE, run cap, model, ledger write failure", async () => {
    const usagePath = join(dir(), "u.jsonl");
    const { f } = route(usagePath, counted());
    const noCount = approval({ input_token_count_usd_per_request: undefined });
    await expect(budget(usagePath, { approval: noCount }).provider(req())).rejects.toThrow(/COUNT input token belum diotorisasi/);
    await expect(budget(usagePath, { approval: approval({ max_requests: 1 }) }).provider(req())).rejects.toThrow(/tidak cukup untuk COUNT \+ GENERATE/);
    await expect(budget(usagePath, { maxCalls: 0 }).provider(req())).rejects.toThrow(/batas call run/);
    await expect(budget(usagePath).provider(req({ model: "gpt-other" }))).rejects.toThrow(/tidak ada di approval/);
    const missing = join(dir(), "missing", "u.jsonl");
    await expect(budget(missing).provider(req())).rejects.toThrow(/ENOENT/);
    expect([f.mock.calls.length, existsSync(usagePath), existsSync(missing)]).toEqual([0, false, false]);
  });

  it("approval request cap counts COUNT and GENERATE together across processes; run cap counts generations", async () => {
    const usagePath = join(dir(), "u.jsonl");
    route(usagePath, counted());
    const one = budget(usagePath, { maxCalls: 1 });
    await one.provider(req());
    await expect(one.provider(req())).rejects.toThrow(/batas call run/);
    await budget(usagePath).provider(req());
    await budget(usagePath).provider(req());
    await expect(budget(usagePath).provider(req())).rejects.toThrow(/tidak cukup untuk COUNT \+ GENERATE/); // 6 of 6 HTTP used
    expect(ledgerTotals(usagePath)).toMatchObject({ requests: 6, count_requests: 3 });
  });

  it("a generation that fails after sending still counts at its reservation (unknown usage)", async () => {
    const usagePath = join(dir(), "u.jsonl");
    route(usagePath, counted(1000), () => apiError(503, "overloaded"));
    await expect(budget(usagePath).provider(req())).rejects.toMatchObject({ cls: "TRANSIENT_UNAVAILABLE" });
    expect(ledgerTotals(usagePath)).toMatchObject({ requests: 2, usage_unknown: 2 });
    expect(ledgerTotals(usagePath).committed_usd).toBeCloseTo(0.0001 + (1000 * 0.1 + 2400 * 0.5) / 1e6, 12);
  });

  it("COUNT diagnostic (countOnly): one COUNT HTTP of the generation payload, never a generation; same guards and ledger", async () => {
    const usagePath = join(dir(), "u.jsonl");
    const { f, gens, http } = route(usagePath, counted(1811));
    const b = budget(usagePath, { runner: "count-diag", unit: () => "COUNT-DIAG#1", maxCalls: 0 });
    expect(await b.countOnly(req())).toBe(1811);
    expect([f.mock.calls.length, gens(), b.sent(), b.http()]).toEqual([1, 0, 0, 1]);
    const g = route(join(dir(), "g.jsonl"), counted());
    await budget(join(dir(), "g2.jsonl")).provider(req());
    const genBody = { ...g.http[1].body };
    delete genBody.max_output_tokens;
    delete genBody.store;
    expect(http[0].body).toEqual(genBody); // the diagnostic counts exactly the generation input
    expect(lines(usagePath).map((l) => [l.kind, l.http, l.unit ?? null])).toEqual([["request", "COUNT", "COUNT-DIAG#1"], ["usage", "COUNT", null]]);
    // guards: needs only room for one HTTP; not authorized → nothing sent
    const one = join(dir(), "u.jsonl");
    const r1 = route(one, counted());
    await budget(one, { approval: approval({ max_requests: 1 }), maxCalls: 0 }).countOnly(req());
    await expect(budget(one, { approval: approval({ max_requests: 1 }), maxCalls: 0 }).countOnly(req())).rejects.toThrow(/tidak cukup untuk COUNT;/);
    await expect(budget(one, { approval: approval({ input_token_count_usd_per_request: undefined }) }).countOnly(req())).rejects.toThrow(/belum diotorisasi/);
    expect(r1.f).toHaveBeenCalledTimes(1);
  });

  it("preflight: COUNT authorization, 2 HTTP per generation, approvals, model, manifest, unit and cost; key never echoed", () => {
    const d = dir();
    const write = (a: unknown) => { const p = join(d, `${Math.random()}.json`); writeFileSync(p, JSON.stringify(a)); return p; };
    const env = { OPENAI_API_KEY: FAKE_KEY, MENTOR_PRIMARY_MODEL: "gpt-6-luna", EVAL_MAX_CALLS: "2" };
    const base = { units: ["E01#1"], worstCalls: 2, maxOutputTokens: 2400, manifestSha: manifestHash(), usagePath: join(d, "u.jsonl") };
    const good = openaiPreflight(env, { ...base, approvalPath: write(approval()) });
    expect(good).toMatchObject({ ready: true, reasons: [], requests_remaining: 6, key_present: true });
    expect(JSON.stringify(good)).not.toContain(FAKE_KEY);
    const noCount = approval({ input_token_count_usd_per_request: undefined });
    expect(openaiPreflight(env, { ...base, approvalPath: write(noCount) }).reasons.join()).toMatch(/COUNT_NOT_AUTHORIZED/);
    expect(openaiPreflight(env, { ...base, approvalPath: "evals/gate-b-approval.json" }).reasons.join()).toMatch(/bukan approval OpenAI/);
    const p = write(approval());
    const reasons = (e: Record<string, string>, o: Partial<typeof base> = {}) => openaiPreflight({ ...env, ...e }, { ...base, ...o, approvalPath: p }).reasons.join(" | ");
    expect(reasons({ MENTOR_PRIMARY_MODEL: "gpt-other" })).toMatch(/MODEL_NOT_APPROVED/);
    expect(reasons({}, { manifestSha: "0".repeat(64) })).toMatch(/APPROVAL_FIXTURE_MISMATCH/);
    expect(reasons({}, { units: ["E33#1"] })).toMatch(/UNIT_NOT_APPROVED: E33#1/);
    expect(reasons({ EVAL_MAX_CALLS: "1" })).toMatch(/worst-case 2/);
    expect(reasons({ EVAL_MAX_CALLS: "4" }, { worstCalls: 4 })).toMatch(/butuh 8 HTTP \(COUNT \+ GENERATE\) > sisa request approval 6/);
    expect(reasons({ OPENAI_API_KEY: "" })).toMatch(/OPENAI_API_KEY/);
    expect(openaiPreflight(env, { ...base, approvalPath: write(approval({ max_cost_usd: 0.001 })) }).reasons.join()).toMatch(/biaya worst-case/);
  });
});

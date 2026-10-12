import { afterEach, describe, expect, it, vi } from "vitest";
import { getProvider, loadConfig, providerIdentity } from "@/mentor/core/config";
import { generate, type ModelConfig } from "@/mentor/core/generate";
import { classifyHttp, geminiProvider, ProviderError, type Provider, type ProviderRequest } from "@/mentor/providers/gemini";

const cfg: ModelConfig = {
  primaryModel: "primary-m",
  fallbackModel: "fallback-m",
  fallbackEnabled: true,
  attemptDeadlineMs: 30_000,
  primaryTimeoutMs: 20_000,
  minSecondCallMs: 8_000,
  maxOutputTokens: 1200,
};
const req = { system: "SYS", input: '{"DATA":{"snapshot":"s1","preferences_revision":3}}', jsonSchema: { type: "object" } };
const VALID = "VALID";
const check = (t: string) => (t === VALID ? { ok: true as const, outcome: "done" } : { ok: false as const, errors: ["bad"] });

/** Scripted provider: one entry per call, records every request it receives. */
function scripted(...steps: (string | ProviderError)[]) {
  const seen: ProviderRequest[] = [];
  const p: Provider = async (r) => {
    seen.push(r);
    const s = steps.shift();
    if (s === undefined) throw new Error("unexpected extra call");
    if (s instanceof ProviderError) throw s;
    return { text: s, inputTokens: 10, outputTokens: 5 };
  };
  return { p, seen };
}
const e503 = () => new ProviderError("TRANSIENT_UNAVAILABLE", "503", 503);

describe("requireResolvedModel: provider-reported model checked per response (eval guard)", () => {
  // Scripted provider that also reports which model answered each call (null = provider did not say).
  const reporting = (...steps: [string, string | null][]) => {
    let n = 0;
    const p: Provider = async () => {
      const [text, model] = steps[n++] ?? (() => { throw new Error("unexpected extra call"); })();
      return { text, inputTokens: 10, outputTokens: 5, diag: { model, interaction_status: "completed", http_status: 200, error_codes: null, input_tokens: 10, output_tokens: 5, thought_tokens: 0, output_present: true, continuation_token_present: false } };
    };
    return { p, calls: () => n };
  };
  const strict = { ...cfg, fallbackEnabled: true, requireResolvedModel: true };

  it("primary reports another model with invalid output: exactly 1 call, no repair/fallback, MODEL_MISMATCH kept with diagnostics", async () => {
    const { p, calls } = reporting(["not-valid", "other-m"]);
    const r = await generate(p, strict, req, check);
    expect(calls()).toBe(1);
    expect(r).toMatchObject({ ok: false, code: "PROVIDER_UNAVAILABLE", retryable: false, modelResolved: "other-m", fallbackReason: null });
    expect(r.calls).toEqual([expect.objectContaining({ purpose: "PRIMARY", model: "primary-m", outcome: "ERROR", error_class: "MODEL_MISMATCH", input_tokens: 10, diag: expect.objectContaining({ model: "other-m" }) })]);
  });

  it("a valid output from another model is not accepted either", async () => {
    const { p, calls } = reporting([VALID, "other-m"]);
    const r = await generate(p, strict, req, check);
    expect(calls()).toBe(1);
    expect(r).toMatchObject({ ok: false, calls: [expect.objectContaining({ error_class: "MODEL_MISMATCH" })] });
  });

  it("repair response from another model stops the attempt (the first call is not masked by the second)", async () => {
    const { p, calls } = reporting(["not-valid", "primary-m"], [VALID, "other-m"]);
    const r = await generate(p, strict, req, check);
    expect(calls()).toBe(2);
    expect(r).toMatchObject({ ok: false, modelResolved: "other-m" });
    expect(r.calls.map((c) => [c.purpose, c.outcome, c.error_class])).toEqual([["PRIMARY", "INVALID", null], ["REPAIR", "ERROR", "MODEL_MISMATCH"]]);
  });

  it("null reported model is not a mismatch; the guard is off unless requested (app behaviour unchanged)", async () => {
    const unknown = reporting([VALID, null]);
    expect(await generate(unknown.p, strict, req, check)).toMatchObject({ ok: true, modelResolved: null });
    const off = reporting([VALID, "other-m"]);
    expect(await generate(off.p, { ...cfg, requireResolvedModel: undefined }, req, check)).toMatchObject({ ok: true, modelResolved: "other-m" });
  });
});

describe("validation_errors on INVALID calls (D-61 TA3 review)", () => {
  const noFallback = { ...cfg, fallbackEnabled: false };
  it("primary INVALID + repair INVALID: both records keep the sanitized validator errors; valid/errored calls keep null", async () => {
    const errs = ["Angka 2300 tanpa label gambar terkonfirmasi", "evidence_ref tidak dikenal: img:x:y:obs-9 key=sk-proj-SENTINEL1234567890abcdef", `sections.0.text: ${"A".repeat(60)}`];
    const { p } = scripted("bad-1", "bad-2");
    const g = await generate(p, noFallback, req, () => ({ ok: false as const, errors: errs }));
    expect(g).toMatchObject({ ok: false, code: "OUTPUT_INVALID" });
    expect(g.calls.map((c) => [c.purpose, c.outcome])).toEqual([["PRIMARY", "INVALID"], ["REPAIR", "INVALID"]]);
    for (const c of g.calls) {
      expect(c.validation_errors![0]).toBe("Angka 2300 tanpa label gambar terkonfirmasi");
      expect(c.validation_errors![1]).toBe("evidence_ref tidak dikenal: img:x:y:obs-9 key=[redacted]");
      expect(c.validation_errors![2]).toBe("sections.0.text: [redacted-data]"); // long blobs (model text) never kept
    }
    expect(JSON.stringify(g.calls)).not.toMatch(/bad-1|bad-2|SENTINEL/); // never the raw output or secrets
  });
  it("primary INVALID + repair OK: only the invalid call carries errors; bounded to 10 × 200 chars", async () => {
    const { p } = scripted("bad", VALID);
    const g = await generate(p, noFallback, req, (t) => (t === VALID ? { ok: true as const, outcome: 1 } : { ok: false as const, errors: Array.from({ length: 15 }, (_, i) => `e${i} ${"x ".repeat(200)}`) }));
    expect(g.ok).toBe(true);
    expect(g.calls[0].validation_errors).toHaveLength(10);
    expect(g.calls[0].validation_errors!.every((e) => e.length <= 200)).toBe(true);
    expect(g.calls[1].validation_errors).toBeNull();
    const err = await generate(scripted(e503()).p, noFallback, req, check);
    expect(err.calls[0].validation_errors).toBeNull();
  });
});

describe("fallback mechanics (mock; proves mechanics, not model quality)", () => {
  it("primary success: 1 call, no fallback", async () => {
    const { p } = scripted(VALID);
    const r = await generate(p, cfg, req, check);
    expect(r).toMatchObject({ ok: true, modelUsed: "primary-m", fallbackReason: null });
    expect(r.calls).toHaveLength(1);
  });

  it("primary 503 → fallback success with byte-identical input, schema and validator", async () => {
    const { p, seen } = scripted(e503(), VALID);
    const r = await generate(p, cfg, req, check);
    expect(r).toMatchObject({ ok: true, modelUsed: "fallback-m", fallbackReason: "TRANSIENT_UNAVAILABLE" });
    expect(seen.map((s) => s.model)).toEqual(["primary-m", "fallback-m"]);
    expect(seen[1].input).toBe(seen[0].input);
    expect(seen[1].system).toBe(seen[0].system);
    expect(seen[1].jsonSchema).toBe(seen[0].jsonSchema);
    expect(r.calls.map((c) => c.purpose)).toEqual(["PRIMARY", "FALLBACK"]);
    for (const c of r.calls) expect(c).toHaveProperty("latency_ms");
    expect(r.calls[1]).toMatchObject({ model: "fallback-m", outcome: "OK", input_tokens: 10, output_tokens: 5 });
  });

  it("both fail: 2 calls, retryable, no third call", async () => {
    const { p } = scripted(e503(), e503());
    const r = await generate(p, cfg, req, check);
    expect(r).toMatchObject({ ok: false, code: "PROVIDER_UNAVAILABLE", retryable: true });
    expect(r.calls).toHaveLength(2);
  });

  it("fallback output invalid: no repair after fallback", async () => {
    const { p } = scripted(e503(), "junk");
    const r = await generate(p, cfg, req, check);
    expect(r).toMatchObject({ ok: false, code: "OUTPUT_INVALID" });
    expect(r.calls.map((c) => [c.purpose, c.outcome])).toEqual([["PRIMARY", "ERROR"], ["FALLBACK", "INVALID"]]);
  });

  it.each([
    ["INVALID_REQUEST", 400, "PROVIDER_UNAVAILABLE", false],
    ["AUTH", 401, "PROVIDER_UNAVAILABLE", false],
    ["AUTH", 403, "PROVIDER_UNAVAILABLE", false],
    ["QUOTA_OR_BILLING", 429, "PROVIDER_UNAVAILABLE", false],
    ["INVALID_REQUEST", 404, "PROVIDER_UNAVAILABLE", false],
    ["POLICY_BLOCK", null, "OUTPUT_INVALID", false],
    ["UNKNOWN", null, "PROVIDER_UNAVAILABLE", false],
  ] as const)("not eligible: %s (%s) → 1 call, no fallback", async (cls, status, code, retryable) => {
    const { p } = scripted(new ProviderError(cls, "x", status));
    const r = await generate(p, cfg, req, check);
    expect(r).toMatchObject({ ok: false, code, retryable, fallbackReason: null });
    expect(r.calls).toHaveLength(1);
  });

  it("primary output invalid → repair on primary only, never fallback; ≤2 calls", async () => {
    const { p, seen } = scripted("junk", VALID);
    const r = await generate(p, cfg, req, check);
    expect(r).toMatchObject({ ok: true, modelUsed: "primary-m", fallbackReason: null });
    expect(seen.map((s) => s.model)).toEqual(["primary-m", "primary-m"]);
    expect(seen[1].input).toContain("OUTPUT SEBELUMNYA TIDAK VALID");
    const twice = scripted("junk", "junk");
    const r2 = await generate(twice.p, cfg, req, check);
    expect(r2).toMatchObject({ ok: false, code: "OUTPUT_INVALID" });
    expect(r2.calls).toHaveLength(2);
  });

  it("fallback disabled → no fallback", async () => {
    const { p } = scripted(e503());
    const r = await generate(p, { ...cfg, fallbackEnabled: false }, req, check);
    expect(r.calls).toHaveLength(1);
  });

  it("primary timeout is shorter than the attempt deadline and leaves time for fallback", async () => {
    let t = 0;
    const now = () => t;
    const seen: number[] = [];
    const p: Provider = async (r) => {
      seen.push(r.timeoutMs);
      if (seen.length === 1) {
        t += r.timeoutMs; // primary uses its full timeout
        throw new ProviderError("PROVIDER_DEADLINE", "timeout");
      }
      return { text: VALID, inputTokens: null, outputTokens: null };
    };
    const r = await generate(p, cfg, req, check, now);
    expect(seen).toEqual([20_000, 10_000]);
    expect(r).toMatchObject({ ok: true, modelUsed: "fallback-m", fallbackReason: "PROVIDER_DEADLINE" });
  });

  it("less than the minimum left → no fallback, 504 PROVIDER_TIMEOUT", async () => {
    let t = 0;
    const p: Provider = async () => {
      t += 25_000;
      throw new ProviderError("PROVIDER_DEADLINE", "timeout");
    };
    const r = await generate(p, cfg, req, check, () => t);
    expect(r).toMatchObject({ ok: false, code: "PROVIDER_TIMEOUT", retryable: true });
    expect(r.calls).toHaveLength(1);
  });

  it("config: fallback enabled without model, or equal to primary, is a clear error; disabled by default", () => {
    expect(() => loadConfig({ MENTOR_FALLBACK_ENABLED: "true" })).toThrow(/MENTOR_FALLBACK_MODEL/);
    expect(() => loadConfig({ MENTOR_FALLBACK_ENABLED: "true", MENTOR_FALLBACK_MODEL: "gpt-6-luna" })).toThrow(/sama/);
    expect(loadConfig({}).fallbackEnabled).toBe(false);
    expect(loadConfig({ MENTOR_TEST_PROVIDER: "1", NODE_ENV: "production" }).useTestProvider).toBe(false);
  });

  it("D-61: OpenAI is the app provider; server-only key; a Gemini model name fails closed instead of reaching OpenAI", () => {
    expect(loadConfig({}).primaryModel).toBe("gpt-6-luna");
    expect(loadConfig({ OPENAI_API_KEY: "sk-test", GEMINI_API_KEY: "g" }).apiKey).toBe("sk-test");
    expect(loadConfig({ GEMINI_API_KEY: "g", NEXT_PUBLIC_OPENAI_API_KEY: "x" }).apiKey).toBeNull();
    expect(() => loadConfig({ MENTOR_PRIMARY_MODEL: "gemini-3.8-flash" })).toThrow(/Gemini tidak berlaku/);
    expect(loadConfig({ MENTOR_PRIMARY_MODEL: "gemini-3.8-flash", MENTOR_TEST_PROVIDER: "1" }).useTestProvider).toBe(true);
    expect(getProvider(loadConfig({}))).toBeNull(); // no key → PROVIDER_UNCONFIGURED, never a fake answer
    expect(providerIdentity(loadConfig({}))).toEqual({ provider: "openai", model: "gpt-6-luna", reasoning_effort: "low", max_output_tokens: 2400, fallback_model: null });
    expect(providerIdentity(loadConfig({ MENTOR_TEST_PROVIDER: "1" })).provider).toBe("test-double");
  });

  it("output cap: default 2400 (D-61 candidate), other values configurable, invalid values rejected", () => {
    expect(loadConfig({}).maxOutputTokens).toBe(2400);
    expect(loadConfig({ MENTOR_MAX_OUTPUT_TOKENS: "1200" }).maxOutputTokens).toBe(1200);
    expect(loadConfig({ MENTOR_MAX_OUTPUT_TOKENS: "2400" }).maxOutputTokens).toBe(2400);
    for (const bad of ["abc", "100", "9000", "1200.5"]) expect(() => loadConfig({ MENTOR_MAX_OUTPUT_TOKENS: bad })).toThrow(/MENTOR_MAX_OUTPUT_TOKENS/);
  });

  it("configured cap reaches every provider call", async () => {
    const { p, seen } = scripted("junk", VALID);
    await generate(p, { ...cfg, maxOutputTokens: 2400 }, req, check);
    expect(seen.map((s) => s.maxOutputTokens)).toEqual([2400, 2400]); // primary + repair
  });

  it("classification is fail-closed for ambiguous 429", () => {
    expect(classifyHttp(429, "Resource has been exhausted (e.g. check quota).")).toBe("QUOTA_OR_BILLING");
    expect(classifyHttp(429, "Too many requests")).toBe("QUOTA_OR_BILLING");
    expect(classifyHttp(429, "Model is overloaded, rate limit, try again later")).toBe("TRANSIENT_RATE");
    // observed 2026-10-06 on gemini-3.5-flash free tier: daily cap is quota, never fallback-eligible
    expect(classifyHttp(429, "Rate limit exceeded for model gemini-3.5-flash (limit: 20 requests per day on Free Tier). Please retry in 16h27m25s")).toBe("QUOTA_OR_BILLING");
    expect(classifyHttp(429, "Rate limit exceeded for model gemini-3.8-flash (limit: 5 requests per minute on Free Tier). Please retry in 57s")).toBe("TRANSIENT_RATE");
    expect(classifyHttp(503, "unavailable")).toBe("TRANSIENT_UNAVAILABLE");
  });
});

describe("GeminiProvider: SDK retries disabled (HTTP request count)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([503, 429, 500])("HTTP %i → exactly one HTTP request", async (status) => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ error: { code: status, message: "Service unavailable", status: "UNAVAILABLE" } }), {
        status,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const p = geminiProvider("test-key-not-real");
    const err = await p({ model: "m", system: "s", input: "i", jsonSchema: { type: "object" }, maxOutputTokens: 10, timeoutMs: 5000 }).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.httpStatus).toBe(status);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("network error → one request, TRANSIENT_NETWORK", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    vi.stubGlobal("fetch", fetchMock);
    const err = await geminiProvider("k")({ model: "m", system: "s", input: "i", jsonSchema: {}, maxOutputTokens: 10, timeoutMs: 5000 }).catch((e) => e);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(err.cls).toBe("TRANSIENT_NETWORK");
  });

  // Official Interactions response shape: text lives in steps[type=model_output].content[type=text].text
  const interaction = (o: Record<string, unknown>) => ({
    id: "v1_test",
    model: "gemini-3.8-flash",
    status: "completed",
    created: "2026-10-06T00:00:00Z",
    updated: "2026-10-06T00:00:01Z",
    steps: [{ type: "model_output", content: [{ type: "text", text: '{"a":1}' }] }],
    usage: { total_input_tokens: 7, total_output_tokens: 3, total_thought_tokens: 11, total_tokens: 21 },
    ...o,
  });
  const reply = (body: unknown, status = 200) =>
    vi.fn<(url: unknown, init?: RequestInit) => Promise<Response>>(async () =>
      new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
    );
  const sentBody = async (f: ReturnType<typeof reply>) => {
    const [arg0, init] = f.mock.calls[0];
    return JSON.parse(await (init?.body !== undefined ? new Response(init.body).text() : (arg0 as Request).text()));
  };
  const call = (model = "gemini-3.8-flash") =>
    geminiProvider("test-key-not-real")({ model, system: "s", input: "i", jsonSchema: { type: "object" }, maxOutputTokens: 1200, timeoutMs: 5000 });

  it("completed (steps/model_output): text, usage incl. thought tokens, diag; request has store=false, schema, cap and thinking_level low", async () => {
    const f = reply(interaction({}));
    vi.stubGlobal("fetch", f);
    const r = await call();
    expect(r).toMatchObject({ text: '{"a":1}', inputTokens: 7, outputTokens: 3, thoughtTokens: 11 });
    expect(r.diag).toEqual({
      model: "gemini-3.8-flash", interaction_status: "completed", http_status: 200, error_codes: null,
      input_tokens: 7, output_tokens: 3, thought_tokens: 11, output_present: true, continuation_token_present: false,
    });
    expect(f).toHaveBeenCalledTimes(1);
    expect(await sentBody(f)).toMatchObject({
      model: "gemini-3.8-flash", store: false,
      response_format: { mime_type: "application/json", schema: { type: "object" } },
      generation_config: { max_output_tokens: 1200, thinking_level: "low" },
    });
  });

  it("candidate cap 2400 is sent as max_output_tokens with thinking_level low", async () => {
    const f = reply(interaction({ model: "gemini-3.5-flash" }));
    vi.stubGlobal("fetch", f);
    await geminiProvider("k")({ model: "gemini-3.5-flash", system: "s", input: "i", jsonSchema: {}, maxOutputTokens: 2400, timeoutMs: 5000 });
    expect((await sentBody(f)).generation_config).toEqual({ max_output_tokens: 2400, thinking_level: "low" });
  });

  it("gemini-3.6-flash (explicit eval model): cap 2400, thinking low, store=false, one HTTP request on 503 (retries none)", async () => {
    const f = reply(interaction({ model: "gemini-3.6-flash" }));
    vi.stubGlobal("fetch", f);
    const r = await geminiProvider("k")({ model: "gemini-3.6-flash", system: "s", input: "i", jsonSchema: {}, maxOutputTokens: 2400, timeoutMs: 5000 });
    expect(await sentBody(f)).toMatchObject({ model: "gemini-3.6-flash", store: false, generation_config: { max_output_tokens: 2400, thinking_level: "low" } });
    expect(r.diag?.model).toBe("gemini-3.6-flash");
    const e = reply({ error: { code: 503, message: "high demand" } }, 503);
    vi.stubGlobal("fetch", e);
    await expect(geminiProvider("k")({ model: "gemini-3.6-flash", system: "s", input: "i", jsonSchema: {}, maxOutputTokens: 2400, timeoutMs: 5000 })).rejects.toThrow();
    expect(e).toHaveBeenCalledTimes(1);
  });

  it.each(["gemini-3.5-flash", "gemini-3.6-flash", "gemini-3.8-flash"])("%s gets thinking_level=low; other models keep provider default", async (model) => {
    const f = reply(interaction({ model }));
    vi.stubGlobal("fetch", f);
    await call(model);
    expect((await sentBody(f)).generation_config.thinking_level).toBe("low");
    const g = reply(interaction({ model: "other-model" }));
    vi.stubGlobal("fetch", g);
    await call("other-model");
    expect((await sentBody(g)).generation_config).not.toHaveProperty("thinking_level");
  });

  it("incomplete with usage: INCOMPLETE (not 503), diag + usage kept, no output, token value never stored", async () => {
    const f = reply(
      interaction({
        status: "incomplete",
        steps: [{ type: "thought", signature: "SIG-SECRET" }],
        continuation_token: "CONT-TOKEN-VALUE",
        usage: { total_input_tokens: 900, total_output_tokens: 0, total_thought_tokens: 1200, total_tokens: 2100 },
      }),
    );
    vi.stubGlobal("fetch", f);
    const err = await call().catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.cls).toBe("INCOMPLETE");
    expect(err.diag).toMatchObject({ interaction_status: "incomplete", http_status: 200, output_present: false, continuation_token_present: true, input_tokens: 900, output_tokens: 0, thought_tokens: 1200 });
    expect(JSON.stringify(err.diag)).not.toMatch(/CONT-TOKEN-VALUE|SIG-SECRET/);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("deprecated budget_exceeded → INCOMPLETE, not quota/billing", async () => {
    vi.stubGlobal("fetch", reply(interaction({ status: "budget_exceeded", steps: [] })));
    expect((await call().catch((e) => e)).cls).toBe("INCOMPLETE");
  });

  it("missing metadata stays unknown (null), never 0", async () => {
    const f = reply({ id: "x", status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: '{"a":1}' }] }] });
    vi.stubGlobal("fetch", f);
    const r = await call();
    expect(r).toMatchObject({ inputTokens: null, outputTokens: null, thoughtTokens: null });
    expect(r.diag).toMatchObject({ model: null, input_tokens: null, output_tokens: null, thought_tokens: null, error_codes: null });
  });

  it("failed with errors[]: error codes recorded, fail-closed UNKNOWN", async () => {
    vi.stubGlobal("fetch", reply(interaction({ status: "failed", steps: [], errors: [{ code: "https://errors.example/internal", message: "x" }] })));
    const err = await call().catch((e) => e);
    expect(err.cls).toBe("UNKNOWN");
    expect(err.diag.error_codes).toEqual(["https://errors.example/internal"]);
  });

  it("generate: incomplete is not repaired, not fallen back, not continued; usage kept on the failed call", async () => {
    vi.stubGlobal("fetch", reply(interaction({ status: "incomplete", steps: [], usage: { total_input_tokens: 900, total_output_tokens: 0, total_thought_tokens: 1200 } })));
    const r = await generate(geminiProvider("k"), cfg, req, check);
    expect(r).toMatchObject({ ok: false, code: "OUTPUT_INVALID", retryable: false, fallbackReason: null });
    expect(r.calls).toHaveLength(1);
    expect(r.calls[0]).toMatchObject({ error_class: "INCOMPLETE", input_tokens: 900, output_tokens: 0, thought_tokens: 1200, diag: { interaction_status: "incomplete" } });
  });

  it("503 vs incomplete are different classes; 503 keeps usage unknown", async () => {
    vi.stubGlobal("fetch", reply({ error: { code: 503, message: "high demand", status: "UNAVAILABLE" } }, 503));
    const r = await generate(geminiProvider("k"), { ...cfg, fallbackEnabled: false }, req, check);
    expect(r.calls[0]).toMatchObject({ error_class: "TRANSIENT_UNAVAILABLE", input_tokens: null, output_tokens: null, thought_tokens: null });
    expect(r).toMatchObject({ code: "PROVIDER_UNAVAILABLE", retryable: true });
  });
});

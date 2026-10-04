import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "@/mentor/core/config";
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
    expect(() => loadConfig({ MENTOR_FALLBACK_ENABLED: "true", MENTOR_FALLBACK_MODEL: "gemini-3.8-flash" })).toThrow(/sama/);
    expect(loadConfig({}).fallbackEnabled).toBe(false);
    expect(loadConfig({ MENTOR_TEST_PROVIDER: "1", NODE_ENV: "production" }).useTestProvider).toBe(false);
  });

  it("classification is fail-closed for ambiguous 429", () => {
    expect(classifyHttp(429, "Resource has been exhausted (e.g. check quota).")).toBe("QUOTA_OR_BILLING");
    expect(classifyHttp(429, "Too many requests")).toBe("QUOTA_OR_BILLING");
    expect(classifyHttp(429, "Model is overloaded, rate limit, try again later")).toBe("TRANSIENT_RATE");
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

  it("sends store=false, response_format JSON schema and max_output_tokens", async () => {
    const fetchMock = vi.fn<(url: unknown, init?: RequestInit) => Promise<Response>>(async () =>
      new Response(JSON.stringify({ id: "x", status: "completed", output_text: '{"a":1}', usage: { total_input_tokens: 7, total_output_tokens: 3 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const r = await geminiProvider("k")({ model: "m1", system: "s", input: "i", jsonSchema: { type: "object" }, maxOutputTokens: 1200, timeoutMs: 5000 });
    expect(r).toEqual({ text: '{"a":1}', inputTokens: 7, outputTokens: 3 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0][1] ?? (fetchMock.mock.calls[0][0] as Request);
    const body = JSON.parse(await new Response((init as RequestInit).body ?? (init as Request).body).text());
    expect(body).toMatchObject({ model: "m1", store: false, response_format: { mime_type: "application/json", schema: { type: "object" } }, generation_config: { max_output_tokens: 1200 } });
  });
});

import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { deepseekBudgeted, deepseekCostUsd, deepseekGate, deepseekProvider, isPeak, textProviderChoice, type DeepSeekApproval } from "@/mentor/providers/deepseek";

// D-103: DeepSeek adapter with mocks only. No request is ever sent to DeepSeek.
const req = { model: "deepseek-flash", system: "S", input: "I", jsonSchema: { type: "object" }, maxOutputTokens: 100, timeoutMs: 2000 };
const ok = (content: string, finish = "stop") => vi.fn(async () => new Response(JSON.stringify({ model: "deepseek-flash", choices: [{ message: { content }, finish_reason: finish }],
  usage: { prompt_tokens: 1000, completion_tokens: 200, prompt_cache_hit_tokens: 400, prompt_cache_miss_tokens: 600 } }), { status: 200 })) as unknown as typeof fetch;
const approval: DeepSeekApproval = { provider: "deepseek", approved_by: "test", approved_at: "2026-12-09", model: "deepseek-flash", max_output_tokens: 2400,
  peak_usd_per_mtok: { input_cache_hit: 0.006, input_cache_miss: 0.3, output: 1.2 }, off_peak_factor: 0.5 };

describe("deepseek adapter (mock)", () => {
  it("success: JSON mode, thinking off, key only in the header, usage returned", async () => {
    const f = ok('{"a":1}');
    const r = await deepseekProvider("sk-test", f)(req);
    expect(r).toMatchObject({ text: '{"a":1}', inputTokens: 1000, outputTokens: 200 });
    const [url, init] = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0];
    expect(url).toBe("https://api.deepseek.com/chat/completions");
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ response_format: { type: "json_object" }, thinking: { type: "disabled" }, stream: false });
    expect(JSON.stringify(body)).not.toContain("sk-test");
  });
  it("blank or cut-off output is INCOMPLETE; 429 is a rate limit; 401 is AUTH; timeout is a deadline; images refused", async () => {
    await expect(deepseekProvider("k", ok("   "))(req)).rejects.toMatchObject({ cls: "INCOMPLETE" });
    await expect(deepseekProvider("k", ok("{", "length"))(req)).rejects.toMatchObject({ cls: "INCOMPLETE" });
    const err = (s: number, m: string) => vi.fn(async () => new Response(JSON.stringify({ error: { message: m } }), { status: s })) as unknown as typeof fetch;
    await expect(deepseekProvider("k", err(429, "Rate Limit Reached"))(req)).rejects.toMatchObject({ cls: "TRANSIENT_RATE", httpStatus: 429 });
    await expect(deepseekProvider("k", err(401, "Authentication Fails"))(req)).rejects.toMatchObject({ cls: "AUTH" });
    const slow = vi.fn((_u: string, i: RequestInit) => new Promise((_, rej) => i.signal!.addEventListener("abort", () => rej(new DOMException("timeout", "TimeoutError"))))) as unknown as typeof fetch;
    await expect(deepseekProvider("k", slow)({ ...req, timeoutMs: 20 })).rejects.toMatchObject({ cls: "PROVIDER_DEADLINE" });
    await expect(deepseekProvider("k", ok("{}"))({ ...req, image: { mime: "image/png", data: "x" } })).rejects.toMatchObject({ cls: "INVALID_REQUEST" });
  });
  it("ledger: reserved before the call at peak worst case, settled from DeepSeek usage (cache hit/miss, off-peak); failure keeps the reservation", async () => {
    const lines: Record<string, unknown>[] = [];
    const store = { reserve: ({ line }: { line: Record<string, unknown> }) => { lines.push(line); }, usage: (l: Record<string, unknown>) => { lines.push(l); } };
    const sat = Date.parse("2026-12-12T12:00:00Z"); // Saturday: off-peak
    expect(isPeak(sat)).toBe(false);
    expect(isPeak(Date.parse("2026-12-09T07:00:00Z"))).toBe(true);
    await deepseekBudgeted(deepseekProvider("k", ok("{}")), { approval, store, runId: "r", runner: "test", unit: () => "U", now: () => sat })(req);
    expect(lines[0]).toMatchObject({ http: "GENERATE", provider: "deepseek", model: "deepseek-flash" });
    expect(lines[1]).toMatchObject({ outcome: "OK", input_tokens: 1000, cache_hit_tokens: 400, output_tokens: 200, cost_usd: deepseekCostUsd(approval, { hit: 400, miss: 600, output: 200 }, sat) });
    lines.length = 0;
    await expect(deepseekBudgeted(deepseekProvider("k", ok("  ")), { approval, store, runId: "r", runner: "t", unit: () => "U" })(req)).rejects.toThrow();
    expect(lines[1]).toMatchObject({ outcome: "INCOMPLETE", cost_usd: null });
  });
});

describe("provider choice (no silent failover)", () => {
  it("OpenAI by default; DeepSeek refused with the missing piece; a complete config still refused until a real smoke", () => {
    expect(textProviderChoice({})).toEqual({ provider: "openai" });
    expect(() => deepseekGate({})).not.toThrow();
    expect(() => textProviderChoice({ MENTOR_TEXT_PROVIDER: "deepseek" })).toThrow(/DEEPSEEK_API_KEY belum diset/);
    expect(() => textProviderChoice({ MENTOR_TEXT_PROVIDER: "deepseek", DEEPSEEK_API_KEY: "k" }, "/nonexistent.json")).toThrow(/model dan tarif belum disetujui/);
    const dir = mkdtempSync(join(tmpdir(), "ds-")), p = join(dir, "a.json");
    writeFileSync(p, JSON.stringify(approval));
    expect(() => textProviderChoice({ MENTOR_TEXT_PROVIDER: "deepseek", DEEPSEEK_API_KEY: "k", DEEPSEEK_MODEL: "deepseek-v4-pro" }, p)).toThrow(/tidak sama dengan model yang disetujui/);
    expect(() => deepseekGate({ MENTOR_TEXT_PROVIDER: "deepseek", DEEPSEEK_API_KEY: "k" }, p)).toThrow(/menunggu smoke nyata.*tidak dialihkan ke OpenAI/);
  });
});

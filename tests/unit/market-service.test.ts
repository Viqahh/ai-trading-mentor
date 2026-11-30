import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { runTurn } from "@/mentor/service";
import { INITIAL_STATE, type Envelope } from "@/mentor/contracts/turn";
import { loadConfig } from "@/mentor/core/config";
import { marketConfig, resetMarketMemory, type Candle, type MarketDeps } from "@/mentor/market/data";
import type { Provider } from "@/mentor/providers/gemini";

// D-99 service boundary with a URL-routed fake PostgREST (no network, no real provider).
const owner = crypto.randomUUID(), conversation = crypto.randomUUID(), H = 3_600_000, NOW = Date.parse("2026-11-30T10:05:00Z");
const f = (i: number) => (i <= 108 ? 2000 + 2 * i : i <= 115 ? 2216 - 4 * (i - 108) : 2188 + (i - 115));
const candles: Candle[] = Array.from({ length: 120 }, (_, i) => { const t = Date.parse("2026-11-30T10:00:00Z") - (119 - i) * H, c = f(i), o = f(i - 1);
  return { t, o, c, h: Math.max(o, c) + 1 + (c > o ? 1 : 0), l: Math.min(o, c) - 1 - (c < o ? 1 : 0) }; });

let prior: Envelope | null, finished: { p_envelope: Envelope; p_status: string } | null, adapterCalls: number;
function fakeDb() {
  const fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const u = String(url), json = (x: unknown) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json" } });
    if (u.includes("/mentor_conversations")) return json({ id: conversation, state: INITIAL_STATE, state_version: 1 });
    if (u.includes("/mentor_turns") && u.includes("client_turn_id=eq.")) return json(null);
    if (u.includes("/mentor_turns") && u.includes("client_turn_id=neq.")) return json(prior ? { status: "COMPLETED", envelope: prior } : null);
    if (u.includes("/rpc/mentor_claim_turn")) {
      const b = JSON.parse(String(init!.body));
      return json({ outcome: "CLAIMED", state: INITIAL_STATE, turn: { id: crypto.randomUUID(), action: b.p_action, user_message: b.p_message, preferences_revision: 0,
        attempt_token: crypto.randomUUID(), attempt_count: 1, envelope: null, context_refs: b.p_context_refs, prompt_version: b.p_prompt_version } });
    }
    if (u.includes("/rpc/mentor_finish_turn")) { finished = JSON.parse(String(init!.body)); return json({ outcome: "OK", state_version: 2 }); }
    return json([]);
  });
  return createClient("http://127.0.0.1:54321", "test-service-key", { global: { fetch }, auth: { persistSession: false } });
}
const market = (): MarketDeps => ({ cfg: { ...marketConfig({ MENTOR_MARKET_ENABLED: "on" }), twelveKey: "x" }, now: () => NOW,
  adapters: { twelvedata: { credits: 1, candles: async () => { adapterCalls++; return candles; },
    quote: async () => ({ price: f(118), price_type: "PROVIDER_LAST", bid: null, ask: null, mid: null, market_time: new Date(NOW - 30_000).toISOString(),
      market_open: true, change_pct_24h: null, quote_volume_24h: null }) } } });
const ask = (message: string) => ({ client_turn_id: crypto.randomUUID(), action: "ASK", message, contexts: [{ source_type: "TEXT_ONLY" }], expected_state_version: 1, preferences_revision: 0 });
const draftWith = (text: string, ref: string) => JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, annotation_proposals: [], uncertainties: [],
  evidence_refs: [ref], follow_up: null, sections: [{ kind: "SUMMARY", text, context_ids: [], evidence_refs: [ref] }] });

beforeEach(() => { prior = null; finished = null; adapterCalls = 0; resetMarketMemory(); });
const deps = (provider: Provider | null, m: MarketDeps | null = market()) => ({ provider, cfg: loadConfig({}), requestId: crypto.randomUUID(), market: m, now: () => NOW, log: () => {} });

describe("market turns in runTurn", () => {
  it("price + scenario without any model call; card bound to the snapshot", async () => {
    const provider = vi.fn<Provider>();
    const env = await runTurn(fakeDb(), owner, conversation, ask("Gold H1 ada skenario apa?"), deps(provider));
    expect(provider).not.toHaveBeenCalled();
    expect(env.status).toBe("COMPLETED");
    expect(env.market!.analyses[0]).toMatchObject({ instrument: "XAU/USD", timeframe: "H1", scenario: { side: "BUY" } });
    expect(env.content!.evidence_refs).toEqual([`market:${env.market!.analyses[0].snapshot_id}`]);
    expect(finished!.p_envelope.market!.analyses[0].snapshot_id).toBe(env.market!.analyses[0].snapshot_id);
  });

  it("follow-up “SL TP-nya berapa dan kenapa?” inherits gold H1, calls the model once, and a wrong number falls back to server text", async () => {
    prior = (await runTurn(fakeDb(), owner, conversation, ask("Gold H1 ada skenario apa?"), deps(null))) as Envelope;
    const ref = `market:${prior.market!.analyses[0].snapshot_id}`, sl = prior.market!.analyses[0].scenario.sl!;
    const lying = vi.fn<Provider>(async () => ({ text: draftWith(`SL sebaiknya ${(sl - 9).toFixed(2)}.`, ref), inputTokens: 1, outputTokens: 1 }));
    const env = await runTurn(fakeDb(), owner, conversation, ask("SL TP-nya berapa dan kenapa?"), deps(lying));
    expect(lying).toHaveBeenCalled();
    expect(env.market!.request).toMatchObject({ instruments: ["XAU/USD"], timeframe: "H1", explain: true });
    expect(env.content!.uncertainties[0]).toMatch(/tidak lolos pemeriksaan/);
    expect(JSON.stringify(env.content!.sections)).not.toContain((sl - 9).toFixed(2));

    const honest = vi.fn<Provider>(async () => ({ text: draftWith("SL ada di bawah support swing dengan buffer ATR14; levelnya di kartu.", ref), inputTokens: 1, outputTokens: 1 }));
    const ok = await runTurn(fakeDb(), owner, conversation, ask("SL TP-nya berapa dan kenapa?"), deps(honest));
    expect(ok.content!.sections.some((s) => s.kind === "INTERPRETATION" && s.text.includes("buffer ATR14"))).toBe(true);
    expect(ok.content!.sections[0].text).toMatch(/entry, SL, dan TP ada di kartu/); // plain server summary first (D-101)
    expect(ok.market!.analyses[0].scenario.sl).toBe(sl); // numbers: the server card only
    expect(ok.prompt_versions?.market).toBe("market-s2");
  });

  it("explicit timeframe change wins over the inherited one", async () => {
    prior = (await runTurn(fakeDb(), owner, conversation, ask("Gold H1 ada skenario apa?"), deps(null))) as Envelope;
    const env = await runTurn(fakeDb(), owner, conversation, ask("kalau M15?"), deps(null));
    expect(env.market!.request).toMatchObject({ instruments: ["XAU/USD"], timeframe: "M15" });
  });

  it("concept questions and a disabled feature never touch the market provider", async () => {
    const tutor = vi.fn<Provider>(async () => ({ text: draftWith("ATR mengukur rata-rata rentang harga.", "x"), inputTokens: 1, outputTokens: 1 }));
    await runTurn(fakeDb(), owner, conversation, ask("Apa itu ATR?"), deps(tutor)).catch(() => {});
    expect(tutor).toHaveBeenCalled();
    await runTurn(fakeDb(), owner, conversation, ask("Silver sekarang bagaimana?"), deps(tutor, null)).catch(() => {});
    expect(adapterCalls).toBe(0);
    expect(finished?.p_envelope?.market).toBeUndefined();
  });
});

import { createClient } from "@supabase/supabase-js";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { productionLive } from "@/mentor/core/production-live";
import { loadAppApproval, loadProductionApproval, loadRealImageApproval } from "../../evals/openai-budget";
import type { ProviderRequest } from "@/mentor/providers/gemini";

const owner = "11111111-1111-4111-8111-111111111111", conv = "33333333-3333-4333-8333-333333333333";
const sup = "44444444-4444-4444-8444-444444444444", third = "55555555-5555-4555-8555-555555555555";
const env = { NODE_ENV: "production", VERCEL_ENV: "production", VERCEL_PROJECT_ID: "prod", VERCEL_URL: "mentor.vercel.app",
  MENTOR_PRODUCTION_PROJECT_ID: "prod", MENTOR_PRODUCTION_OWNER_ID: owner, MENTOR_PRODUCTION_MEMBER_IDS: sup, MENTOR_PRODUCTION_SUPABASE_REF: "abcdefghijklmnopqrst",
  NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co", MENTOR_APP_ORIGIN: "https://mentor.vercel.app",
  MENTOR_PRODUCTION_LIVE: "on", MENTOR_PRIMARY_MODEL: "gpt-6-luna", MENTOR_OBSERVER_MODEL: "gpt-6-sol",
  MENTOR_HISTORICAL_PRODUCTION_ENABLED: "true", MENTOR_IMAGE_ENABLED: "true", OPENAI_API_KEY: "sk-test-not-real" };
const initial = () => ({ enabled: true, consented_at: "2026-10-20T00:00:00Z" as string | null, expires_at: "2026-11-03T00:00:00Z",
  max_http: 250, max_generations: 125, max_usd: 5, http: 0, generations: 0, committed: 0 });
let dir: string, approvalPath: string;
beforeEach(() => { mkdirSync(".scratch", { recursive: true }); dir = mkdtempSync(".scratch/production-live-"); approvalPath = `${dir}/approval.json`;
  writeFileSync(approvalPath, readFileSync("evals/openai-approval-production.json")); });
afterEach(() => { vi.unstubAllGlobals(); rmSync(dir, { recursive: true }); });
const request = (): ProviderRequest => ({ model: "gpt-6-luna", system: "system", input: "question", maxOutputTokens: 2400, timeoutMs: 20000,
  jsonSchema: { type: "object", properties: {}, required: [], additionalProperties: false } });
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
function setup(change = {}, reservation = "OK") {
  // Shared totals in `state`; consent per account (D-85), like mentor_production_state(p_owner).
  const state = { ...initial(), ...change }, order: string[] = [];
  const consents: Record<string, string | null> = { [owner]: state.consented_at, [sup]: null };
  const dbFetch = vi.fn(async (url: RequestInfo | URL, opts?: RequestInit) => {
    const path = new URL(String(url)).pathname, body = JSON.parse(String(opts?.body || "{}"));
    if (path.endsWith("/mentor_production_state")) return json({ ...state, consented_at: body.p_owner === owner ? state.consented_at : consents[body.p_owner] ?? null });
    if (path.endsWith("/mentor_production_consent")) { consents[body.p_owner] = "2026-10-24T00:00:00Z"; return json("OK"); }
    if (path.endsWith("/mentor_production_reserve")) { order.push(`reserve:${body.p_http}`); return json(reservation); }
    if (path.endsWith("/mentor_ai_record_usage")) return json(null);
    throw new Error(`Unexpected DB request ${path}`);
  });
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, "test-service-key", { global: { fetch: dbFetch }, auth: { persistSession: false } });
  const providerFetch = vi.fn(async (url: RequestInfo | URL) => {
    if (String(url).endsWith("/input_tokens")) { order.push("COUNT"); return json({ object: "response.input_tokens", input_tokens: 100 }); }
    if (!String(url).endsWith("/responses")) throw new Error("Unexpected provider endpoint");
    order.push("GENERATE");
    return json({ id: "r", object: "response", created_at: 1, status: "completed", model: "gpt-6-luna", error: null, incomplete_details: null,
      output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text: "{}", annotations: [] }] }],
      usage: { input_tokens: 100, output_tokens: 20, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 120 } });
  });
  vi.stubGlobal("fetch", providerFetch);
  return { db, state, consents, dbFetch, providerFetch, order, live: productionLive(env, db, { approvalPath })! };
}

describe("Production permit", () => {
  it("explains an image-only cost block while text and chart remain usable, without reserving or calling AI", async () => {
    const { live, providerFetch, order } = setup({ http: 68, generations: 34, committed: 4.95 }); // D-96: left USD0,05, between the worst TEXT (0,0048) and IMAGE (0,0904)
    const access = await live.access(owner);
    expect(access.flows).toEqual(["TEXT", "CHART", "CONFIRM"]);
    expect(access.reason).toMatch(/anggaran biaya.*analisis gambar baru/);
    expect(access.left).toMatchObject({ http: 182, generations: 91 });
    await expect(live.provider(owner, conv, "IMAGE", { sha256: "f".repeat(64) })).rejects.toThrow(/anggaran biaya.*analisis gambar baru/);
    expect(providerFetch).not.toHaveBeenCalled(); expect(order).toEqual([]);
  });
  it("reflects off/on access without spending quota", async () => {
    const { live, state, providerFetch, order } = setup();
    expect((await live.access(owner)).flows).toContain("TEXT");
    state.enabled = false;
    expect(await live.access(owner)).toMatchObject({ flows: [], reason: expect.stringMatching(/dimatikan/) });
    state.enabled = true;
    expect((await live.access(owner)).flows).toContain("TEXT");
    expect(providerFetch).not.toHaveBeenCalled(); expect(order).toEqual([]);
  });
  it("loads the two-member grant without a smoke sub-cap; a leftover smoke field, another member count or larger totals fail closed", () => {
    const a = JSON.parse(readFileSync(approvalPath, "utf8"));
    expect(a).toMatchObject({ production_members: 2, max_requests: 250, max_cost_usd: 5, max_generations: 125, duration_days: 14 });
    expect(a).not.toHaveProperty("smoke_max_requests");
    for (const change of [{ smoke_max_requests: 80 }, { production_members: 3 }, { max_requests: 251 }, { max_generations: 126 }]) {
      writeFileSync(approvalPath, JSON.stringify({ ...a, ...change }));
      expect(loadProductionApproval(approvalPath).approval).toBeNull();
    }
  });
  it("past the old 80-HTTP smoke ceiling both accounts keep the total room; worst case at 247/250 is refused; no smoke/phase sent to the DB", async () => {
    const { live, state, providerFetch, dbFetch } = setup({ http: 100, generations: 50, committed: 1.3 });
    expect((await live.access(owner)).flows).toContain("TEXT");
    await (await live.provider(owner, conv, "TEXT", null))(request());
    const bodies = dbFetch.mock.calls.filter(([u]) => String(u).endsWith("/mentor_production_reserve")).map(([, o]) => JSON.parse(String(o?.body)));
    expect(bodies.length).toBe(2);
    for (const b of bodies) {
      expect(b).toMatchObject({ p_owner: owner, p_max_requests: 250, p_max_generations: 125, p_max_cost: 5 });
      expect(Object.keys(b).filter((k) => /smoke|phase/.test(k))).toEqual([]);
    }
    state.http = 247;
    providerFetch.mockClear();
    await expect(live.provider(owner, conv, "TEXT", null)).rejects.toThrow(/jatah/);
    expect(providerFetch).not.toHaveBeenCalled();
  });
  it("the supervisor gets access with its own consent; the owner's consent is not inherited; a third account is refused before any DB call", async () => {
    const { live, consents, dbFetch, providerFetch } = setup({ http: 68, generations: 34, committed: 0.8521434 });
    expect(await live.access(sup)).toMatchObject({ flows: [], consentRequired: true, production: true });
    await expect(live.provider(sup, conv, "TEXT", null)).rejects.toThrow(/Setujui/);
    await live.consent!(sup);
    expect(consents[sup]).not.toBeNull();
    const access = await live.access(sup);
    expect(access.flows).toEqual(["TEXT", "CHART", "IMAGE", "CONFIRM"]);
    expect(access.left).toMatchObject({ http: 182, generations: 91 }); // the same shared remainder as the owner
    expect((await live.access(owner)).left).toEqual(access.left);
    const before = dbFetch.mock.calls.length;
    await expect(live.access(third)).resolves.toMatchObject({ flows: [], reason: expect.stringMatching(/akun yang diizinkan/) });
    await expect(live.provider(third, conv, "TEXT", null)).rejects.toThrow(/akun yang diizinkan/);
    await expect(live.consent!(third)).rejects.toThrow(/akun yang diizinkan/);
    expect(dbFetch.mock.calls.length).toBe(before); expect(providerFetch).not.toHaveBeenCalled();
  });
  it.each([{ VERCEL_ENV: "preview" }, { MENTOR_PRODUCTION_LIVE: "off" }, { MENTOR_PRODUCTION_PROJECT_ID: "other" },
    { MENTOR_TEST_PROVIDER: "1" }, { MENTOR_FALLBACK_ENABLED: "true" }, { OPENAI_API_KEY: "" }])("never activates on unsafe config %j", change => {
    const { db, dbFetch } = setup(); expect(productionLive({ ...env, ...change }, db, { approvalPath })).toBeNull();
    expect(dbFetch).not.toHaveBeenCalled();
  });
  it("does not let Preview or eval loaders consume the new grant; malformed or excessive grants fail closed", () => {
    expect(loadAppApproval(approvalPath).approval).toBeNull(); expect(loadRealImageApproval(approvalPath).approval).toBeNull();
    const a = JSON.parse(readFileSync(approvalPath, "utf8")); writeFileSync(approvalPath, JSON.stringify({ ...a, max_cost_usd: 6 }));
    expect(loadProductionApproval(approvalPath).approval).toBeNull();
    writeFileSync(approvalPath, "{"); expect(loadProductionApproval(approvalPath).approval).toBeNull();
  });
  it.each([{ MENTOR_MAX_OUTPUT_TOKENS: "8192" }, { MENTOR_PRIMARY_MODEL: "gpt-6-sol" }, { MENTOR_OBSERVER_MODEL: "gpt-6-luna" }])
    ("refuses configuration drift from the evaluated role profile %j", async change => {
      const { db, providerFetch } = setup();
      await expect(productionLive({ ...env, ...change }, db, { approvalPath })!.provider(owner, conv, "TEXT", null)).rejects.toThrow(/profil|Profil/);
      expect(providerFetch).not.toHaveBeenCalled();
    });
  it("requires consent, does not expose another account's budget, and accepts a Production-owned image hash", async () => {
    const { live, state, dbFetch, providerFetch } = setup({ consented_at: null });
    expect(await live.access(owner)).toMatchObject({ flows: [], consentRequired: true, production: true, conversationId: null });
    await expect(live.provider(owner, conv, "TEXT", null)).rejects.toThrow(/Setujui/);
    const before = dbFetch.mock.calls.length;
    await expect(live.provider(third, conv, "TEXT", null)).rejects.toThrow(/akun yang diizinkan/);
    expect(dbFetch.mock.calls.length).toBe(before); expect(providerFetch).not.toHaveBeenCalled();
    state.consented_at = initial().consented_at;
    expect((await live.access(owner)).flows).toEqual(["TEXT", "CHART", "IMAGE", "CONFIRM"]);
    expect(await live.provider(owner, conv, "IMAGE", { sha256: "f".repeat(64) })).toBeTypeOf("function");
    await expect(live.provider(owner, conv, "IMAGE", null)).rejects.toThrow(/Gambar/);
  });
  it("uses the same budget for a second conversation and reserves each HTTP before calling the real SDK mock", async () => {
    const { live, order, dbFetch } = setup();
    await (await live.provider(owner, conv, "CHART", null))(request());
    const second = crypto.randomUUID(); await (await live.provider(owner, second, "TEXT", null))(request());
    expect(order).toEqual(["reserve:COUNT", "COUNT", "reserve:GENERATE", "GENERATE", "reserve:COUNT", "COUNT", "reserve:GENERATE", "GENERATE"]);
    const bodies = dbFetch.mock.calls.filter(([u]) => String(u).endsWith("/mentor_production_reserve")).map(([, o]) => JSON.parse(String(o?.body)));
    expect(bodies.map(b => b.p_run_id)).toEqual([conv, conv, second, second]);
    expect(bodies.every(b => b.p_max_requests === 250 && b.p_max_cost === 5)).toBe(true);
  });
  it("a provider constructed earlier cannot send after a DB kill switch", async () => {
    const { live, providerFetch, order } = setup({}, "DISABLED");
    const provider = await live.provider(owner, conv, "TEXT", null);
    await expect(provider(request())).rejects.toThrow(/DISABLED/);
    expect(providerFetch).not.toHaveBeenCalled(); expect(order).toEqual(["reserve:COUNT"]);
  });
  it.each([{ http: 249 }, { committed: 4.999 }, { generations: 124 }])("refuses an insufficient shared total %j", async change => {
    const { live, providerFetch } = setup(change);
    await expect(live.provider(owner, conv, "TEXT", null)).rejects.toThrow(/jatah/);
    expect(providerFetch).not.toHaveBeenCalled();
  });
});

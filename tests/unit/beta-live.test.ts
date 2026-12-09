import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { betaLive, limitsOf, pickNewsSearch } from "@/mentor/core/beta-live";
import { loadBetaApproval } from "../../evals/openai-budget";
import { BETA_TERMS } from "@/mentor/contracts/pilot";
import { productionLive } from "@/mentor/core/production-live";
import type { LivePermit } from "@/mentor/core/local-live";
import type { ProviderRequest } from "@/mentor/providers/gemini";

// Package A permit with a mocked database (the SQL itself: beta-budget.test.ts). No network, no model, no Brave.
const owner = "11111111-1111-4111-8111-111111111111", sup = "33333333-3333-4333-8333-333333333333", guest = "44444444-4444-4444-8444-444444444444";
const conv = "22222222-2222-4222-8222-222222222222";
const env = { NODE_ENV: "production", VERCEL_ENV: "production", VERCEL_PROJECT_ID: "prod", VERCEL_URL: "mentor.vercel.app",
  MENTOR_PRODUCTION_PROJECT_ID: "prod", MENTOR_PRODUCTION_OWNER_ID: owner, MENTOR_PRODUCTION_MEMBER_IDS: sup, MENTOR_PRODUCTION_SUPABASE_REF: "abcdefghijklmnopqrst",
  NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co", MENTOR_APP_ORIGIN: "https://mentor.vercel.app",
  MENTOR_PRODUCTION_LIVE: "on", MENTOR_BETA_ACCESS: "on", MENTOR_PRIMARY_MODEL: "gpt-6-luna", MENTOR_OBSERVER_MODEL: "gpt-6-sol",
  MENTOR_IMAGE_ENABLED: "true", OPENAI_API_KEY: "test-key-not-real" } as Record<string, string | undefined>;
// A test approval only: the real numbers are the owner's decision and no file exists in the repo.
const production = JSON.parse(readFileSync("evals/openai-approval-production.json", "utf8"));
const approval = { ...production, scope: "BETA", allowed_units: ["BETA-TEXT#1", "BETA-IMAGE#1"], max_accounts: 7, max_cost_usd: 20,
  quotas: { TEXT: { day: 20, month: 200 }, IMAGE: { day: 3, month: 30 }, SEARCH: { day: 5, month: 150 } }, account_month_usd: 0.5,
  brave_usd_per_search: 0.005, data_permissions: { owner_uploads_qualitative: true, send_to_openai: true, retention_terms: production.data_permissions.retention_terms } };
delete approval.duration_days; delete approval.production_members; delete approval.max_generations; delete approval.max_requests;
const fresh = () => ({ member: true, consented_at: "2026-11-08T00:00:00Z" as string | null, terms_version: "beta-2", consented_before: true, enabled: true, ends_at: null, ceiling_usd: 20 as number | null,
  month_spend: 0, account_month_usd: 0, actions: { TEXT: { day: 0, month: 0 }, IMAGE: { day: 0, month: 0 }, SEARCH: { day: 0, month: 0 } }, uncertain: 0 });
let dir: string, approvalPath: string;
beforeEach(() => { mkdirSync(".scratch", { recursive: true }); dir = mkdtempSync(".scratch/beta-live-"); approvalPath = `${dir}/beta.json`; writeFileSync(approvalPath, JSON.stringify(approval)); });
afterEach(() => { vi.unstubAllGlobals(); rmSync(dir, { recursive: true }); });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const request = (): ProviderRequest => ({ model: "gpt-6-luna", system: "s", input: "q", maxOutputTokens: 2400, timeoutMs: 20000,
  jsonSchema: { type: "object", properties: {}, required: [], additionalProperties: false } });
function setup(o: { state?: object; reservation?: string; e?: Record<string, string | undefined> } = {}) {
  const st = { ...fresh(), ...o.state }, order: string[] = [], reserves: Record<string, unknown>[] = [], usages: Record<string, unknown>[] = [];
  const dbFetch = vi.fn(async (url: RequestInfo | URL, opts?: RequestInit) => {
    const path = new URL(String(url)).pathname, body = JSON.parse(String(opts?.body || "{}"));
    if (path.endsWith("/mentor_beta_state")) return json(st);
    if (path.endsWith("/mentor_beta_consent")) return json("OK");
    if (path.endsWith("/mentor_beta_reserve")) { order.push(`reserve:${body.p_http}`); reserves.push(body); return json(o.reservation ?? "OK"); }
    if (path.endsWith("/mentor_ai_record_usage")) { usages.push(body); return json(null); }
    throw new Error(`Unexpected DB request ${path}`);
  });
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, "test-service-key", { global: { fetch: dbFetch }, auth: { persistSession: false } });
  const providerFetch = vi.fn(async (url: RequestInfo | URL) => {
    if (String(url).endsWith("/input_tokens")) { order.push("COUNT"); return json({ object: "response.input_tokens", input_tokens: 100 }); }
    order.push("GENERATE");
    return json({ id: "r", object: "response", created_at: 1, status: "completed", model: "gpt-6-luna", error: null, incomplete_details: null,
      output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text: "{}", annotations: [] }] }],
      usage: { input_tokens: 100, output_tokens: 20, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 120 } });
  });
  vi.stubGlobal("fetch", providerFetch);
  return { db, order, reserves, usages, providerFetch, dbFetch, live: betaLive({ ...env, ...o.e }, db, { approvalPath }) };
}
const attempt = () => ({ turnId: crypto.randomUUID(), attemptToken: crypto.randomUUID() });

describe("beta permit is off unless every switch says so", () => {
  it.each([{ MENTOR_BETA_ACCESS: undefined }, { MENTOR_BETA_ACCESS: "off" }, { MENTOR_TEST_PROVIDER: "1" }, { OPENAI_API_KEY: undefined }, { VERCEL_ENV: "preview" }])("%j → no permit", (e) => {
    expect(setup({ e }).live).toBeNull();
  });
  it("no approval file: refused, nothing reserved (the numbers are never defaulted)", async () => {
    const { live, dbFetch } = setup();
    rmSync(approvalPath);
    expect((await live!.access(guest)).flows).toEqual([]);
    await expect(live!.provider(guest, conv, "TEXT", null, attempt())).rejects.toThrow(/Persetujuan AI beta belum tersedia/);
    expect(dbFetch).not.toHaveBeenCalled();
  });
  it("activation prerequisite: the old path's news switch must be off", async () => {
    const { live, providerFetch, dbFetch } = setup({ e: { MENTOR_NEWS_SEARCH_ENABLED: "on" } });
    expect((await live!.access(guest)).reason).toMatch(/Berita jalur lama masih aktif/);
    await expect(live!.provider(guest, conv, "TEXT", null, attempt())).rejects.toThrow(/Berita jalur lama masih aktif/);
    expect([providerFetch.mock.calls.length, dbFetch.mock.calls.length]).toEqual([0, 0]);
  });
  it.each([[{ enabled: false }, /dimatikan atau sudah berakhir/], [{ member: false }, /belum punya slot beta/], [{ ceiling_usd: null }, /Batas biaya bulanan beta belum ditetapkan/],
    [{ consented_at: null }, /Setujui ketentuan/], [{ month_spend: 19.999 }, /bulan ini sudah tercapai untuk semua akun/], [{ account_month_usd: 0.4999 }, /akunmu bulan ini/],
    [{ actions: { TEXT: { day: 20, month: 20 }, IMAGE: { day: 0, month: 0 }, SEARCH: { day: 0, month: 0 } } }, /Jatah harian/]])("%j: refused before claim and HTTP", async (state, why) => {
    const { live, providerFetch, order } = setup({ state });
    await expect(live!.provider(guest, conv, "TEXT", null, attempt())).rejects.toThrow(why);
    expect([providerFetch.mock.calls.length, order]).toEqual([0, []]);
  });
});

describe("reservations carry the worker and the action kind", () => {
  it("text: COUNT then GENERATE, each reserved with this account, turn, attempt token, kind TEXT and its unit", async () => {
    const { live, order, reserves } = setup();
    const at = attempt();
    await (await live!.provider(guest, conv, "TEXT", null, at))(request());
    expect(order).toEqual(["reserve:COUNT", "COUNT", "reserve:GENERATE", "GENERATE"]);
    expect(reserves.map((r) => [r.p_owner, r.p_turn, r.p_attempt_token, r.p_kind, r.p_unit, r.p_provider])).toEqual([
      [guest, at.turnId, at.attemptToken, "TEXT", "BETA-TEXT#1", "openai"], [guest, at.turnId, at.attemptToken, "TEXT", "BETA-TEXT#1", "openai"]]);
    expect(reserves[0].p_limits).toEqual({ ...approval.quotas, account_month_usd: 0.5, month_usd: 20 });
    expect(reserves[0].p_reserved).toBe(0); // COUNT is free (D-96)
  });
  it("an image analysis is kind IMAGE for every call; a confirmation is TEXT", async () => {
    const { live, reserves } = setup();
    await (await live!.provider(guest, conv, "IMAGE", { sha256: "f".repeat(64) }, attempt()))(request()); // the kind comes from the flow, not the model
    await (await live!.provider(guest, conv, "CONFIRM", { sha256: "f".repeat(64) }, attempt()))(request());
    expect(reserves.map((r) => r.p_kind)).toEqual(["IMAGE", "IMAGE", "TEXT", "TEXT"]);
  });
  it("no claimed attempt, or a stale worker, or a refusal: nothing is sent", async () => {
    for (const [at, reservation] of [[{}, "OK"], [attempt(), "STALE_ATTEMPT"], [attempt(), "QUOTA_DAY"], [attempt(), "CEILING"]] as const) {
      const { live, providerFetch } = setup({ reservation });
      await expect((await live!.provider(guest, conv, "TEXT", null, at))(request())).rejects.toThrow(/tidak dikirim|budget menolak/);
      expect(providerFetch).not.toHaveBeenCalled();
    }
  });
});

describe("Brave through the ledger", () => {
  it("reserved before the HTTP, settled at the approved price; a failure keeps the reservation; a refusal never calls Brave", async () => {
    const { live, order, reserves, usages } = setup();
    const at = attempt();
    const inner = vi.fn(async () => { order.push("BRAVE"); return []; });
    await live!.search!(guest, at, inner)("q", "pd");
    expect(order).toEqual(["reserve:SEARCH", "BRAVE"]);
    expect(reserves[0]).toMatchObject({ p_kind: "SEARCH", p_http: "SEARCH", p_provider: "brave", p_unit: "BETA-SEARCH#1", p_reserved: 0.005, p_turn: at.turnId });
    expect(usages[0]).toMatchObject({ p_outcome: "OK", p_cost: 0.005 });
    await expect(live!.search!(guest, at, async () => { throw new Error("brave down"); })("q")).rejects.toThrow(/brave down/);
    expect(usages[1]).toMatchObject({ p_outcome: "FAILED", p_cost: null }); // not proven either way: the reservation stays
    const refused = setup({ reservation: "QUOTA_DAY" }), never = vi.fn();
    await expect(refused.live!.search!(guest, at, never)("q")).rejects.toThrow(/Jatah harian/);
    expect(never).not.toHaveBeenCalled();
  });
  it("which search a turn may use: beta only via its wrapper; the old Production path never; local/preview keep the old switch", () => {
    const brave = vi.fn(() => async () => []);
    const wrapped = vi.fn(() => async () => []);
    const beta = { scope: "beta", search: wrapped } as unknown as LivePermit, prod = { scope: "production" } as LivePermit;
    const e = { BRAVE_SEARCH_API_KEY: "k", MENTOR_NEWS_SEARCH_ENABLED: "on" };
    expect(pickNewsSearch(prod, e, guest, {}, brave)).toBeNull();
    expect(pickNewsSearch(beta, e, guest, {}, brave)).toBeNull(); // beta news needs its own switch
    expect(pickNewsSearch(beta, { ...e, MENTOR_BETA_NEWS_ENABLED: "on" }, guest, {}, brave)).not.toBeNull();
    expect(wrapped).toHaveBeenCalledTimes(1);
    expect(pickNewsSearch(null, e, guest, {}, brave)).not.toBeNull(); // local / test servers
    expect(pickNewsSearch(null, { MENTOR_NEWS_SEARCH_ENABLED: "on" }, guest, {}, brave)).toBeNull();
  });
});

describe("old client against the new guard", () => {
  it("an RPC error from the ceiling guard is a refusal before the HTTP", async () => {
    const dbFetch = vi.fn(async (url: RequestInfo | URL) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith("/mentor_production_state")) return json({ enabled: true, consented_at: "2026-10-20T00:00:00Z", expires_at: "2026-12-01T00:00:00Z", max_http: 250, max_generations: 125, max_usd: 5, http: 0, generations: 0, committed: 0 });
      if (path.endsWith("/mentor_production_reserve")) return json({ code: "P0001", message: "mentor_spend_ceiling" }, 400);
      throw new Error(path);
    });
    const providerFetch = vi.fn();
    vi.stubGlobal("fetch", providerFetch);
    const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, "k", { global: { fetch: dbFetch }, auth: { persistSession: false } });
    const old = productionLive({ ...env, MENTOR_BETA_ACCESS: undefined, MENTOR_HISTORICAL_PRODUCTION_ENABLED: "true" }, db)!;
    await expect((await old.provider(owner, conv, "TEXT", null))(request())).rejects.toThrow(/budget menolak \(UNAVAILABLE\)/);
    expect(providerFetch).not.toHaveBeenCalled();
  });
});

describe("the owner-approved beta configuration (8 November 2026)", () => {
  it("loads, and carries exactly the approved limits; COUNT free; no HTTP field pretending to be a limit", () => {
    const { approval: a, reason } = loadBetaApproval("evals/openai-approval-beta.json");
    expect(reason).toBeNull();
    expect(limitsOf(a!)).toEqual({ TEXT: { day: 10, month: 100 }, IMAGE: { day: 2, month: 10 }, SEARCH: { day: 3, month: 30 }, account_month_usd: 0.5, month_usd: 5 });
    expect([a!.max_accounts, a!.brave_usd_per_search, a!.input_token_count_usd_per_request, a!.model, a!.observer_model]).toEqual([7, 0.005, 0, "gpt-6-luna", "gpt-6-sol"]);
    expect(a).not.toHaveProperty("max_requests");
    const raw = JSON.parse(readFileSync("evals/openai-approval-beta.json", "utf8"));
    expect(loadBetaApproval).toBeDefined();
    for (const bad of [{ max_accounts: 8 }, { quotas: { ...raw.quotas, TEXT: { day: 0, month: 100 } } }, { max_requests: 250 }, { account_month_usd: 0 }]) {
      writeFileSync(approvalPath, JSON.stringify({ ...raw, ...bad }));
      expect(loadBetaApproval(approvalPath).approval).toBeNull();
    }
  });
  it("the file alone does not switch anything on: flag off → no permit", () => {
    expect(betaLive({ ...env, MENTOR_BETA_ACCESS: undefined }, {} as never, { approvalPath: "evals/openai-approval-beta.json" })).toBeNull();
  });
  it("a beta account sees the beta terms: per-account limits, one monthly ceiling, no expiry", async () => {
    const { live } = setup({ state: { consented_at: null } });
    expect(await live!.access(guest)).toMatchObject({ consentRequired: true, beta: true });
    expect(BETA_TERMS.join(" ")).toMatch(/jatah harian dan bulanan sendiri/);
    expect(BETA_TERMS.join(" ")).not.toMatch(/owner dan supervisor|masa aktif/);
    // D-103 external users: every recipient and the operator's view are named; no invitation wording; market internal-only
    expect(BETA_TERMS.join(" ")).toMatch(/Brave Search/);
    expect(BETA_TERMS.join(" ")).toMatch(/Pengelola Luna AI dapat melihat percakapan/);
    expect(BETA_TERMS.join(" ")).toMatch(/maksimal 7 akun aktif.*tidak ada jaminan akses/);
    expect(BETA_TERMS.join(" ")).toMatch(/Data market .* hanya untuk akun internal/);
    expect(BETA_TERMS.join(" ")).not.toMatch(/undangan/);
  });
  it("D-103 versioned terms: old consent → re-consent before any AI; the page's version must be the current one; mismatch fails closed", async () => {
    const old = setup({ state: { consented_at: null, consented_before: true } });
    expect(await old.live!.access(guest)).toMatchObject({ consentRequired: true, reconsent: true, termsVersion: "beta-2", flows: [] });
    expect(BETA_TERMS.join(" ")).toMatch(/Kontak & data/);
    await expect(old.live!.consent!(guest, "beta-1")).rejects.toThrow(/Ketentuan sudah diperbarui/);
    await expect(old.live!.consent!(guest, undefined)).rejects.toThrow(/Ketentuan sudah diperbarui/);
    expect(old.dbFetch.mock.calls.some(([u]) => String(u).endsWith("/mentor_beta_consent"))).toBe(false); // nothing stored
    await old.live!.consent!(guest, "beta-2");
    const sent = old.dbFetch.mock.calls.find(([u]) => String(u).endsWith("/mentor_beta_consent"))!;
    expect(JSON.parse(String(sent[1]!.body))).toEqual({ p_owner: guest, p_terms: "beta-2" });
    const mismatch = setup({ state: { terms_version: "beta-1" } });
    const a = await mismatch.live!.access(guest);
    expect(a.flows).toEqual([]); expect(a.consentRequired).toBeUndefined(); expect(a.reason).toMatch(/Versi ketentuan/);
  });
});

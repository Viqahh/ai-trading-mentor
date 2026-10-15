// D-61 hosted preview budget in Postgres (mentor_ai_*) against the local Supabase stack: atomic reservation under
// concurrency, scope/flow/global caps incl. COUNT-only failures, binding, kill switch, unknown usage, idempotent import/
// export, and the preview permit end to end with the OpenAI SDK behind a fetch mock (Supabase keeps the real fetch).
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { allowedImageSha256, previewLive } from "@/mentor/core/local-live";
import type { ProviderRequest } from "@/mentor/providers/gemini";
import { exportLedger, importLedger } from "../../evals/ledger-sync";
import { manifestHash } from "../../evals/ta3";

process.loadEnvFile(".env.local");
const realFetch = globalThis.fetch;
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false }, global: { fetch: (...a) => realFetch(...a) } });
const OWNER = "11111111-1111-4111-8111-111111111111";
const CONV = "22222222-2222-4222-8222-222222222222";
const prefix = () => `TEST-${randomUUID().slice(0, 8).toUpperCase()}`;
const state = async (p: string, u = "-") => (await db.rpc("mentor_ai_state", { p_prefix: p, p_unit: u })).data;
const scope = (p: string, o: Record<string, unknown> = {}) => db.from("mentor_ai_scopes").insert({ prefix: p, enabled: true, consented_at: new Date().toISOString(), scope_http: 14, scope_generations: 7,
  flow_http: { TEXT: 4, IMAGE: 6, CONFIRM: 4 }, ...o });
const reserve = (p: string, o: Record<string, unknown> = {}, max = 1e9) => db.rpc("mentor_ai_reserve", { p_id: randomUUID(), p_http: "COUNT", p_unit: `${p}-TEXT#1`,
  p_prefix: p, p_run_id: CONV, p_runner: "test", p_model: "gpt-6-luna", p_reserved: 0.0012, p_need_requests: 1, p_need_usd: 0.0012,
  p_max_requests: max, p_max_cost: 1e9, p_detail: {}, ...o }).then((r) => r.data as string);

afterEach(() => vi.unstubAllGlobals());

describe("mentor_ai_reserve", () => {
  it("25 parallel reservations (two 'functions') never pass the scope cap of 14; COUNT-only rows count", async () => {
    const p = prefix();
    await scope(p, { flow_http: { TEXT: 100 } });
    const out = await Promise.all(Array.from({ length: 25 }, () => reserve(p)));
    expect([out.filter((x) => x === "OK").length, out.filter((x) => x === "SCOPE").length]).toEqual([14, 11]);
    expect((await state(p)).scope_http).toBe(14);
  });
  it("flow cap, global request cap, generations, binding, kill switch and duplicate ids refuse without writing", async () => {
    const p = prefix();
    await scope(p);
    for (let i = 0; i < 4; i++) expect(await reserve(p)).toBe("OK");
    expect(await reserve(p)).toBe("FLOW"); // TEXT 4 HTTP
    const n = Number((await state(p)).requests);
    expect(await reserve(p, { p_unit: `${p}-IMAGE#1` }, n)).toBe("REQUESTS"); // global cap reached
    expect(await reserve(p, { p_unit: `${p}-IMAGE#1`, p_run_id: "other-conversation" })).toBe("BOUND");
    const id = randomUUID();
    expect(await reserve(p, { p_id: id, p_unit: `${p}-IMAGE#1` })).toBe("OK");
    expect(await reserve(p, { p_id: id, p_unit: `${p}-IMAGE#1` })).toBe("DUPLICATE");
    await db.from("mentor_ai_scopes").update({ enabled: false }).eq("prefix", p);
    expect(await reserve(p, { p_unit: `${p}-IMAGE#1` })).toBe("DISABLED");
    expect((await state(p)).scope_http).toBe(5);
  });
  it("an unknown usage keeps the reservation committed; a measured cost replaces it", async () => {
    const p = prefix();
    await scope(p);
    const before = Number((await state(p)).committed);
    const id = randomUUID();
    await reserve(p, { p_id: id, p_reserved: 0.5 });
    expect(Number((await state(p)).committed) - before).toBeCloseTo(0.5, 9);
    await db.rpc("mentor_ai_record_usage", { p_id: id, p_outcome: "OK", p_cost: 0.01, p_detail: {} });
    expect(Number((await state(p)).committed) - before).toBeCloseTo(0.01, 9);
  });
});

describe("ledger import/export (same ids, never counted twice)", () => {
  it("import is idempotent; export appends only preview rows missing from the JSONL", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ledger-"));
    const path = join(dir, "usage.jsonl");
    const [r1, r2] = [randomUUID(), randomUUID()];
    writeFileSync(path, [
      { kind: "request", id: r1, http: "COUNT", at: "2026-10-13T00:00:00Z", run_id: "x", runner: "ta3", unit: "IMPORT-T#1", model: "gpt-6-luna", reserved_usd: 0.0012 },
      { kind: "usage", id: r1, http: "COUNT", at: "2026-10-13T00:00:01Z", outcome: "OK", cost_usd: null },
      { kind: "request", id: r2, at: "2026-10-01T00:00:00Z", run_id: "y", runner: "ta1", unit: "OLD#1", model: "gemini" }, // pre-COUNT line: no http
      { kind: "usage", id: r2, at: "2026-10-01T00:00:01Z", outcome: "OK", cost_usd: 0.002 },
    ].map((l) => JSON.stringify(l)).join("\n") + "\n");
    expect((await importLedger(db, path)).inserted).toEqual({ requests: 2, usage: 2 });
    expect((await importLedger(db, path)).inserted).toEqual({ requests: 0, usage: 0 });
    const rows = (await db.from("mentor_ai_requests").select("id, http, imported").in("id", [r1, r2])).data!;
    expect(rows.map((r) => [r.http, r.imported]).sort()).toEqual([["COUNT", true], ["GENERATE", true]]);
    const p = prefix();
    await scope(p);
    const fresh = randomUUID();
    await reserve(p, { p_id: fresh, p_detail: { kind: "request", id: fresh, http: "COUNT", unit: `${p}-TEXT#1` } });
    const first = await exportLedger(db, path);
    expect(first.appended).toBeGreaterThanOrEqual(1);
    expect(readFileSync(path, "utf8")).toContain(fresh);
    expect((await exportLedger(db, path)).appended).toBe(0);
  });
});

describe("preview permit end to end (fetch-mocked OpenAI, Postgres budget)", () => {
  let approvalPath: string;
  let p: string;
  const env = () => ({ VERCEL_ENV: "preview", VERCEL_PROJECT_ID: "prj_test", MENTOR_PREVIEW_PROJECT_ID: "prj_test", VERCEL_BRANCH_URL: "mentor-git-x.vercel.app",
    MENTOR_APP_ORIGIN: "https://mentor-git-x.vercel.app", MENTOR_PREVIEW_LIVE: "on", OPENAI_API_KEY: "sk-test-not-real-0000", MENTOR_PREVIEW_USERS: JSON.stringify({ [OWNER]: p }),
    MENTOR_PRIMARY_MODEL: "gpt-6-luna", MENTOR_OBSERVER_MODEL: "gpt-6-sol", MENTOR_MAX_OUTPUT_TOKENS: "2400", NODE_ENV: "production" });
  const req = (): ProviderRequest => ({ model: "gpt-6-luna", system: "s", input: "i", jsonSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
    maxOutputTokens: 2400, timeoutMs: 20_000 });
  beforeAll(async () => {
    p = prefix();
    await scope(p);
    const n = Number((await state(p)).requests);
    approvalPath = join(mkdtempSync(join(tmpdir(), "prev-")), "approval.json");
    writeFileSync(approvalPath, JSON.stringify({ scope: "OPENAI_SMOKE", provider: "openai", approved_by: "test", approved_at: "2026-10-13", account_tier: "paid",
      synthetic_inputs_only: true, data_terms_decision: "test approval, synthetic inputs only", model: "gpt-6-luna", reasoning_effort: "low",
      fixtures_manifest_sha256: manifestHash(), allowed_units: [`${p}-TEXT#1`, `${p}-IMAGE#1`, `${p}-CONFIRM#1`], max_requests: n + 1000, max_cost_usd: 1e6,
      price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5, worst_input_tokens_per_request: 12000, input_token_count_usd_per_request: 0.0012,
      models: [{ model: "gpt-6-luna", price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5 }, { model: "gpt-6-sol", price_per_1m_input_usd: 2, price_per_1m_output_usd: 10 }] }));
  });
  const mockOpenAI = (count = 200) => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: unknown) => {
      const kind = /input_tokens$/.test(String(url)) ? "COUNT" : "GENERATE";
      const rows = (await db.from("mentor_ai_requests").select("http").like("unit", `${p}-%`).order("at", { ascending: false }).limit(1)).data!;
      expect(rows[0]?.http).toBe(kind); // reserved in Postgres before the HTTP call
      seen.push(kind);
      const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
      if (kind === "COUNT") return count === 200 ? json({ object: "response.input_tokens", input_tokens: 900 }) : json({ error: { message: "x", type: "server_error" } }, count);
      return json({ id: "r", object: "response", created_at: 1, status: "completed", model: "gpt-6-luna", error: null, incomplete_details: null,
        output: [{ type: "message", id: "m", status: "completed", role: "assistant", content: [{ type: "output_text", text: "{}", annotations: [] }] }],
        usage: { input_tokens: 900, input_tokens_details: { cached_tokens: 0 }, output_tokens: 100, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1000 } });
    }));
    return seen;
  };
  it("only the configured preview: production, another project/origin, switch off, test provider → no permit", () => {
    expect(previewLive(env(), db, { approvalPath })).not.toBeNull();
    // vercel-deployment = this deployment's own URL (CLI previews have no branch alias)
    expect(previewLive({ ...env(), VERCEL_BRANCH_URL: undefined, VERCEL_URL: "mentor-abc123.vercel.app", MENTOR_APP_ORIGIN: "vercel-deployment" }, db, { approvalPath })?.origin)
      .toBe("https://mentor-abc123.vercel.app");
    for (const o of [{ VERCEL_ENV: "production" }, { VERCEL_PROJECT_ID: "prj_other" }, { MENTOR_APP_ORIGIN: "https://evil.vercel.app" }, { MENTOR_PREVIEW_LIVE: "off" },
      { MENTOR_APP_ORIGIN: "vercel-deployment", VERCEL_BRANCH_URL: undefined, VERCEL_URL: undefined },
      { MENTOR_TEST_PROVIDER: "1" }, { MENTOR_PREVIEW_USERS: undefined }, { MENTOR_PREVIEW_USERS: "not json" }, { MENTOR_PREVIEW_USERS: JSON.stringify({ [OWNER]: "lower-case" }) }, { OPENAI_API_KEY: undefined }])
      expect(previewLive({ ...env(), ...o }, db, { approvalPath }), JSON.stringify(o)).toBeNull();
  });
  it("COUNT then GENERATE reserved in Postgres first; non-owner, foreign image and kill switch refused with 0 HTTP", async () => {
    const seen = mockOpenAI();
    const live = previewLive(env(), db, { approvalPath })!;
    await (await live.provider(OWNER, CONV, "TEXT", null))(req());
    expect(seen).toEqual(["COUNT", "GENERATE"]);
    await expect(live.provider("33333333-3333-4333-8333-333333333333", CONV, "TEXT", null)).rejects.toThrow(/akun yang diundang/);
    await expect(live.provider(OWNER, CONV, "IMAGE", { sha256: "0".repeat(64) })).rejects.toThrow(/clear\.png/);
    expect(await live.provider(OWNER, CONV, "IMAGE", { sha256: await allowedImageSha256() })).toBeTypeOf("function");
    await db.from("mentor_ai_scopes").update({ enabled: false }).eq("prefix", p);
    await expect(live.provider(OWNER, CONV, "IMAGE", { sha256: await allowedImageSha256() })).rejects.toThrow(/kill switch/);
    await db.from("mentor_ai_scopes").update({ enabled: true }).eq("prefix", p);
    expect(seen).toHaveLength(2);
  });
  it("two functions with providers built early: repeated COUNT failures stop at the flow cap (IMAGE 6) — no more HTTP", async () => {
    const seen = mockOpenAI(500);
    const live = previewLive(env(), db, { approvalPath })!;
    const img = { sha256: await allowedImageSha256() };
    const [a, b] = [await live.provider(OWNER, CONV, "IMAGE", img), await live.provider(OWNER, CONV, "IMAGE", img)];
    const r = { ...req(), model: "gpt-6-sol", maxOutputTokens: 2000 };
    await Promise.all(Array.from({ length: 5 }, () => [a(r).catch(() => {}), b(r).catch(() => {})]).flat());
    expect(seen.length).toBe(6);
    expect((await state(p, `${p}-IMAGE#1`)).unit_http).toBe(6);
  });
});

// D-61 owner-approved retest: the approval lists only CONFIRM#2, the scope row is raised from 14/7 to 16/8 and the global
// cap is the ledger + 4. TEXT/IMAGE stay closed, CONFIRM#2 gets exactly its 4 HTTP (primary + repair), nothing beyond.
describe("approved retest unit CONFIRM#2 (scope 16/8 in the DB, approval = ledger + 4)", () => {
  it("routes CONFIRM to #2, allows exactly 4 HTTP, then refuses with 0 HTTP; TEXT/IMAGE and #1 units stay closed", async () => {
    const p = prefix();
    await scope(p);
    for (const [u, n] of [["TEXT#1", 2], ["IMAGE#1", 6], ["CONFIRM#1", 4]] as const)
      for (let i = 0; i < n; i++) expect(await reserve(p, { p_unit: `${p}-${u}`, p_http: i % 2 ? "GENERATE" : "COUNT" })).toBe("OK");
    await db.from("mentor_ai_scopes").update({ scope_http: 16, scope_generations: 8 }).eq("prefix", p);
    const approvalPath = join(mkdtempSync(join(tmpdir(), "retest-")), "approval.json");
    const n = Number((await state(p)).requests);
    writeFileSync(approvalPath, JSON.stringify({ scope: "OPENAI_SMOKE", provider: "openai", approved_by: "test", approved_at: "2026-10-14", account_tier: "paid",
      synthetic_inputs_only: true, data_terms_decision: "test approval, synthetic inputs only", model: "gpt-6-luna", reasoning_effort: "low",
      fixtures_manifest_sha256: manifestHash(), allowed_units: [`${p}-CONFIRM#2`], max_requests: n + 4, max_cost_usd: 1e6,
      price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5, worst_input_tokens_per_request: 12000, input_token_count_usd_per_request: 0.0012,
      models: [{ model: "gpt-6-luna", price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5 }, { model: "gpt-6-sol", price_per_1m_input_usd: 2, price_per_1m_output_usd: 10 }] }));
    const env = { VERCEL_ENV: "preview", VERCEL_PROJECT_ID: "prj_test", MENTOR_PREVIEW_PROJECT_ID: "prj_test", VERCEL_URL: "mentor-abc.vercel.app",
      MENTOR_APP_ORIGIN: "vercel-deployment", MENTOR_PREVIEW_LIVE: "on", OPENAI_API_KEY: "sk-test-not-real-0000", MENTOR_PREVIEW_USERS: JSON.stringify({ [OWNER]: p }),
      MENTOR_PRIMARY_MODEL: "gpt-6-luna", MENTOR_OBSERVER_MODEL: "gpt-6-sol", MENTOR_MAX_OUTPUT_TOKENS: "2400" };
    const seen: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: unknown) => {
      const kind = /input_tokens$/.test(String(url)) ? "COUNT" : "GENERATE";
      seen.push(kind);
      const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
      if (kind === "COUNT") return json({ object: "response.input_tokens", input_tokens: 900 });
      return json({ id: "r", object: "response", created_at: 1, status: "completed", model: "gpt-6-luna", error: null, incomplete_details: null,
        output: [{ type: "message", id: "m", status: "completed", role: "assistant", content: [{ type: "output_text", text: "{}", annotations: [] }] }],
        usage: { input_tokens: 900, input_tokens_details: { cached_tokens: 0 }, output_tokens: 100, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1000 } });
    }));
    const live = previewLive(env, db, { approvalPath })!;
    const img = { sha256: await allowedImageSha256() };
    await expect(live.provider(OWNER, CONV, "TEXT", null)).rejects.toThrow(/pertanyaan teks tidak \(lagi\) diizinkan/);
    await expect(live.provider(OWNER, CONV, "IMAGE", img)).rejects.toThrow(/analisis gambar baru tidak \(lagi\) diizinkan/);
    await expect(live.provider(OWNER, "44444444-4444-4444-8444-444444444444", "CONFIRM", img)).rejects.toThrow(/percakapan uji lain/);
    // the UI sees the same answer as a send: only the label confirmation, in the bound conversation; nothing for others
    expect(await live.access(OWNER)).toMatchObject({ flows: ["CONFIRM"], conversationId: CONV, left: { http: 4, generations: 2 }, reason: expect.stringMatching(/pertanyaan teks tidak \(lagi\) diizinkan/) });
    expect((await live.access("33333333-3333-4333-8333-333333333333")).flows).toEqual([]);
    const confirm = await live.provider(OWNER, CONV, "CONFIRM", img);
    const r: ProviderRequest = { model: "gpt-6-luna", system: "s", input: "i", jsonSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
      maxOutputTokens: 2400, timeoutMs: 20_000 };
    await confirm(r); // primary
    await confirm(r); // repair
    await expect(confirm(r)).rejects.toThrow(); // per-turn cap = worst 2 generations
    expect(seen).toEqual(["COUNT", "GENERATE", "COUNT", "GENERATE"]);
    const rows = (await db.from("mentor_ai_requests").select("unit").like("unit", `${p}-%`)).data!;
    expect(rows.filter((x) => x.unit === `${p}-CONFIRM#2`)).toHaveLength(4);
    // a second attempt: refused before any HTTP (flow 4/4, scope 16/16, global = ledger + 4)
    await expect(live.provider(OWNER, CONV, "CONFIRM", img)).rejects.toThrow(/konfirmasi label gambar sudah habis/);
    // the reason of the approved flow, not "text not approved"; with the kill switch off, that is the reason
    expect(await live.access(OWNER)).toMatchObject({ flows: [], reason: expect.stringMatching(/konfirmasi label gambar sudah habis/) });
    await db.from("mentor_ai_scopes").update({ enabled: false }).eq("prefix", p);
    expect(await live.access(OWNER)).toMatchObject({ flows: [], reason: expect.stringMatching(/kill switch/) });
    await db.from("mentor_ai_scopes").update({ enabled: true }).eq("prefix", p);
    expect(await reserve(p, { p_unit: `${p}-CONFIRM#2` })).toBe("SCOPE");
    expect(await reserve(p, { p_unit: `${p}-TEXT#1` })).toBe("SCOPE");
    expect(await reserve(p, { p_unit: `${p}-CONFIRM#3` }, n + 4)).toBe("REQUESTS");
    const s = await state(p, `${p}-CONFIRM#2`);
    expect([s.scope_http, s.scope_generations, s.unit_http, seen.length]).toEqual([16, 8, 4, 4]);
  });
});

// D-61 owner trial (option A): one shared allowance for TEXT / IMAGE (clear.png) / CONFIRM on top of the smoke's 14 HTTP / 7
// generations: scope 40 / 20 in the DB, per-unit flow cap 26 (not one attempt), approval = ledger + 26 HTTP and + USD0.15.
describe("owner trial: shared allowance across flows (scope 40/20, flow cap 26, approval = ledger + 26)", () => {
  it("repeats and mixes flows, counts COUNT failures, closes each flow when its worst attempt no longer fits; never past the caps", async () => {
    const p = prefix();
    await scope(p, { flow_http: { TEXT: 4, IMAGE: 6, CONFIRM: 4 } });
    for (const [u, n] of [["TEXT#1", 2], ["IMAGE#1", 6], ["CONFIRM#1", 4], ["CONFIRM#2", 2]] as const)
      for (let i = 0; i < n; i++) expect(await reserve(p, { p_unit: `${p}-${u}`, p_http: i % 2 ? "GENERATE" : "COUNT" })).toBe("OK");
    await db.from("mentor_ai_scopes").update({ scope_http: 40, scope_generations: 20, flow_http: { TEXT: 26, IMAGE: 26, CONFIRM: 26 } }).eq("prefix", p);
    const s0 = await state(p);
    const n = Number(s0.requests), committed = Number(s0.committed);
    const approvalPath = join(mkdtempSync(join(tmpdir(), "trial-")), "approval.json");
    writeFileSync(approvalPath, JSON.stringify({ scope: "OPENAI_SMOKE", provider: "openai", approved_by: "test", approved_at: "2026-10-14", account_tier: "paid",
      synthetic_inputs_only: true, data_terms_decision: "test approval, synthetic inputs only", model: "gpt-6-luna", reasoning_effort: "low",
      fixtures_manifest_sha256: manifestHash(), allowed_units: [`${p}-TEXT#2`, `${p}-IMAGE#2`, `${p}-CONFIRM#3`], max_requests: n + 26, max_cost_usd: committed + 0.15,
      price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5, worst_input_tokens_per_request: 12000, input_token_count_usd_per_request: 0.0012,
      models: [{ model: "gpt-6-luna", price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5 }, { model: "gpt-6-sol", price_per_1m_input_usd: 2, price_per_1m_output_usd: 10 }] }));
    const env = { VERCEL_ENV: "preview", VERCEL_PROJECT_ID: "prj_test", MENTOR_PREVIEW_PROJECT_ID: "prj_test", VERCEL_URL: "mentor-abc.vercel.app",
      MENTOR_APP_ORIGIN: "vercel-deployment", MENTOR_PREVIEW_LIVE: "on", OPENAI_API_KEY: "sk-test-not-real-0000", MENTOR_PREVIEW_USERS: JSON.stringify({ [OWNER]: p }),
      MENTOR_PRIMARY_MODEL: "gpt-6-luna", MENTOR_OBSERVER_MODEL: "gpt-6-sol", MENTOR_MAX_OUTPUT_TOKENS: "2400" };
    let countStatus = 200;
    const seen: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: unknown, init?: RequestInit) => {
      const kind = /input_tokens$/.test(String(url)) ? "COUNT" : "GENERATE";
      seen.push(kind);
      const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
      if (kind === "COUNT") return countStatus === 200 ? json({ object: "response.input_tokens", input_tokens: 900 }) : json({ error: { message: "x", type: "server_error" } }, countStatus);
      return json({ id: "r", object: "response", created_at: 1, status: "completed", model: JSON.parse(String(init?.body)).model, error: null, incomplete_details: null,
        output: [{ type: "message", id: "m", status: "completed", role: "assistant", content: [{ type: "output_text", text: "{}", annotations: [] }] }],
        usage: { input_tokens: 900, input_tokens_details: { cached_tokens: 0 }, output_tokens: 100, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1000 } });
    }));
    const live = previewLive(env, db, { approvalPath })!;
    const img = { sha256: await allowedImageSha256() };
    const r = (model = "gpt-6-luna", maxOutputTokens = 2400): ProviderRequest => ({ model, system: "s", input: "i",
      jsonSchema: { type: "object", properties: {}, required: [], additionalProperties: false }, maxOutputTokens, timeoutMs: 20_000 });

    const a0 = await live.access(OWNER);
    expect(a0).toMatchObject({ flows: ["TEXT", "IMAGE", "CONFIRM"], conversationId: CONV, left: { http: 26, generations: 13 }, imageSha256s: [img.sha256] });
    expect(a0.left!.usd).toBeCloseTo(0.15, 9);
    await expect(live.provider(OWNER, "44444444-4444-4444-8444-444444444444", "TEXT", null)).rejects.toThrow(/percakapan uji lain/); // one conversation
    await expect(live.provider(OWNER, CONV, "IMAGE", { sha256: "0".repeat(64) })).rejects.toThrow(/clear\.png/);

    for (let i = 0; i < 3; i++) await (await live.provider(OWNER, CONV, "TEXT", null))(r()); // the same flow again and again (old cap was 4 HTTP)
    const image = await live.provider(OWNER, CONV, "IMAGE", img);
    await image(r("gpt-6-sol", 2000)); // observer
    await image(r()); // tutor
    await (await live.provider(OWNER, CONV, "CONFIRM", img))(r());
    countStatus = 500;
    await expect((await live.provider(OWNER, CONV, "TEXT", null))(r())).rejects.toThrow(); // COUNT failure: 1 HTTP, no GENERATE
    countStatus = 200;
    expect(seen).toHaveLength(13);
    expect(await live.access(OWNER)).toMatchObject({ left: { http: 13, generations: 7 } });

    let more = 0;
    for (;;) { // keep asking text questions until the shared allowance refuses
      const t = await live.provider(OWNER, CONV, "TEXT", null).catch((e: Error) => e);
      if (t instanceof Error) { expect(t.message).toMatch(/sudah habis|tidak cukup/); break; }
      await t(r());
      more++;
    }
    const s = await state(p);
    expect([more, Number(s.scope_http), Number(s.scope_generations), Number(s.requests) - n]).toEqual([5, 37, 18, 23]); // 37 + worst 4 > 40
    // 3 HTTP remain but no attempt fits: nothing is offered and the reason says so (no "3 left" that cannot be used)
    expect(await live.access(OWNER)).toMatchObject({ flows: [], left: null, reason: expect.stringMatching(/pertanyaan teks sudah habis/) });
    for (const u of ["TEXT#2", "IMAGE#2", "CONFIRM#3"]) {
      expect(await reserve(p, { p_unit: `${p}-${u}` }, n + 26)).toBe("OK"); // the DB itself stops at the scope cap of 40
    }
    expect(await reserve(p, { p_unit: `${p}-TEXT#2` }, n + 26)).toBe("REQUESTS");
    expect(Number((await state(p)).scope_http)).toBe(40);
    expect(Number((await state(p)).committed) - committed).toBeLessThanOrEqual(0.15);
  });
});

// TA5 pilot: allowlisted testers (MENTOR_PREVIEW_USERS user → own scope), consent on the scope before any call, and a
// per-tester committed-USD cap checked in the same locked reservation as the HTTP caps (refusal SCOPE_COST).
describe("pilot testers: allowlist, consent, per-tester USD cap, isolation", () => {
  it("consent first; each tester spends only their own 30 HTTP / USD cap in one conversation; outsiders get nothing", async () => {
    const [t1, t2] = [prefix(), prefix()];
    const [u1, u2, outsider] = [randomUUID(), randomUUID(), randomUUID()];
    for (const p of [t1, t2]) await scope(p, { consented_at: null, scope_http: 30, scope_generations: 15, flow_http: { TEXT: 30, IMAGE: 30, CONFIRM: 30 }, max_usd: 0.009 });
    const n = Number((await state(t1)).requests);
    const approvalPath = join(mkdtempSync(join(tmpdir(), "pilot-")), "approval.json");
    writeFileSync(approvalPath, JSON.stringify({ scope: "OPENAI_SMOKE", provider: "openai", approved_by: "test", approved_at: "2026-10-14", account_tier: "paid",
      synthetic_inputs_only: true, data_terms_decision: "test approval, synthetic inputs only", model: "gpt-6-luna", reasoning_effort: "low",
      fixtures_manifest_sha256: manifestHash(), allowed_units: [t1, t2].flatMap((p) => [`${p}-TEXT#1`, `${p}-IMAGE#1`, `${p}-CONFIRM#1`]), max_requests: n + 1000, max_cost_usd: 1e6,
      price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5, worst_input_tokens_per_request: 12000, input_token_count_usd_per_request: 0.0012,
      models: [{ model: "gpt-6-luna", price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5 }, { model: "gpt-6-sol", price_per_1m_input_usd: 2, price_per_1m_output_usd: 10 }] }));
    const env = { VERCEL_ENV: "preview", VERCEL_PROJECT_ID: "prj_test", MENTOR_PREVIEW_PROJECT_ID: "prj_test", VERCEL_URL: "mentor-abc.vercel.app",
      MENTOR_APP_ORIGIN: "vercel-deployment", MENTOR_PREVIEW_LIVE: "on", OPENAI_API_KEY: "sk-test-not-real-0000", MENTOR_PREVIEW_USERS: JSON.stringify({ [u1]: t1, [u2]: t2 }),
      MENTOR_PRIMARY_MODEL: "gpt-6-luna", MENTOR_OBSERVER_MODEL: "gpt-6-sol", MENTOR_MAX_OUTPUT_TOKENS: "2400" };
    const seen: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: unknown, init?: RequestInit) => {
      const kind = /input_tokens$/.test(String(url)) ? "COUNT" : "GENERATE";
      seen.push(kind);
      const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
      if (kind === "COUNT") return json({ object: "response.input_tokens", input_tokens: 900 });
      return json({ id: "r", object: "response", created_at: 1, status: "completed", model: JSON.parse(String(init?.body)).model, error: null, incomplete_details: null,
        output: [{ type: "message", id: "m", status: "completed", role: "assistant", content: [{ type: "output_text", text: "{}", annotations: [] }] }],
        usage: { input_tokens: 900, input_tokens_details: { cached_tokens: 0 }, output_tokens: 100, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1000 } });
    }));
    const r: ProviderRequest = { model: "gpt-6-luna", system: "s", input: "i", jsonSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
      maxOutputTokens: 2400, timeoutMs: 20_000 };
    const live = previewLive(env, db, { approvalPath })!;
    const [c1, c2] = [randomUUID(), randomUUID()];

    expect(await live.access(outsider)).toMatchObject({ flows: [], reason: expect.stringMatching(/akun yang diundang/) });
    await expect(live.provider(outsider, c1, "TEXT", null)).rejects.toThrow(/akun yang diundang/);
    await expect(live.consent!(outsider)).rejects.toThrow(/akun yang diundang/);
    expect(await live.access(u1)).toMatchObject({ flows: [], consentRequired: true });
    await expect(live.provider(u1, c1, "TEXT", null)).rejects.toThrow(/Setujui ketentuan pilot/);
    await live.consent!(u1);
    const at = (await db.from("mentor_ai_scopes").select("consented_at").eq("prefix", t1).single()).data!.consented_at;
    await live.consent!(u1); // recorded once
    expect((await db.from("mentor_ai_scopes").select("consented_at").eq("prefix", t1).single()).data!.consented_at).toBe(at);
    expect(await live.access(u2)).toMatchObject({ consentRequired: true }); // another tester's consent is their own
    expect(seen).toHaveLength(0);

    const a1 = await live.access(u1);
    expect(a1).toMatchObject({ flows: ["TEXT", "CONFIRM"], left: { http: 30, generations: 15 } }); // IMAGE worst (USD0.094) > the USD0.009 cap
    expect(a1.left!.usd).toBeCloseTo(0.009, 9);
    await (await live.provider(u1, c1, "TEXT", null))(r); // COUNT 0.0012 + GENERATE 0.00014
    await expect(live.provider(u1, c2, "TEXT", null)).rejects.toThrow(/percakapan uji lain/); // one conversation per tester
    await (await live.provider(u1, c1, "TEXT", null))(r);
    await expect(live.provider(u1, c1, "TEXT", null)).rejects.toThrow(/tidak cukup/); // 0.009 − 0.00268 < worst 0.0072
    expect(await reserve(t1, { p_unit: `${t1}-TEXT#1`, p_run_id: c1, p_need_usd: 0.007 })).toBe("SCOPE_COST"); // the DB holds the cap too
    const s1 = await state(t1);
    expect([Number(s1.scope_http), Number(s1.scope_committed)]).toEqual([4, expect.closeTo(0.00268, 9)]);

    await live.consent!(u2); // tester 2 is untouched by tester 1
    expect(await live.access(u2)).toMatchObject({ flows: ["TEXT", "CONFIRM"], left: { http: 30, generations: 15 } });
    await (await live.provider(u2, c2, "TEXT", null))(r);
    expect(Number((await state(t2)).scope_http)).toBe(2);
    expect(seen).toHaveLength(6);
  });
});

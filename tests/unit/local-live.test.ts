// Local real-provider permit (src/mentor/core/local-live.ts): activation conditions, scope/account/conversation/flow
// limits counted from the ledger (restart-proof), refusals with no HTTP and no ledger line, COUNT before GENERATE,
// model guard. Real OpenAI SDK behind a fetch mock with a fake key; temp approval and ledger.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MentorError } from "@/mentor/contracts/errors";
import { allowedImageSha256, localLive, modelGuard } from "@/mentor/core/local-live";
import { processImage } from "@/mentor/context/image";
import { createHash } from "node:crypto";
import { ProviderError, type ProviderRequest } from "@/mentor/providers/gemini";
import { manifestHash } from "../../evals/ta3";

const KEY = "sk-test-not-real-0000";
const USER = "11111111-1111-4111-8111-111111111111";
const CONV = "22222222-2222-4222-8222-222222222222";
const LUNA = "gpt-6-luna";
const env = { MENTOR_LOCAL_LIVE: "smoke", NODE_ENV: "development", MENTOR_APP_ORIGIN: "http://127.0.0.1:3000", OPENAI_API_KEY: KEY,
  MENTOR_LOCAL_LIVE_USER: USER, MENTOR_PRIMARY_MODEL: LUNA, MENTOR_OBSERVER_MODEL: "gpt-6-sol", MENTOR_MAX_OUTPUT_TOKENS: "2400" };
let dir: string;
let paths: { approvalPath: string; usagePath: string };
const approve = (o: Record<string, unknown> = {}) => writeFileSync(paths.approvalPath, JSON.stringify({
  scope: "OPENAI_SMOKE", provider: "openai", approved_by: "test", approved_at: "2026-10-13", account_tier: "paid", synthetic_inputs_only: true,
  data_terms_decision: "test approval, synthetic inputs only", model: LUNA, reasoning_effort: "low", fixtures_manifest_sha256: manifestHash(),
  allowed_units: ["APP-SMOKE-TEXT#1", "APP-SMOKE-IMAGE#1", "APP-SMOKE-CONFIRM#1"], max_requests: 28, max_cost_usd: 0.25,
  price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5, worst_input_tokens_per_request: 12000, input_token_count_usd_per_request: 0.0012,
  models: [{ model: LUNA, price_per_1m_input_usd: 0.1, price_per_1m_output_usd: 0.5 }, { model: "gpt-6-sol", price_per_1m_input_usd: 2, price_per_1m_output_usd: 10 }], ...o }));
const ledger = () => readFileSync(paths.usagePath, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
const req = (): ProviderRequest => ({ model: LUNA, system: "s", input: "i", jsonSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
  maxOutputTokens: 2400, timeoutMs: 20_000 });
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
const answer = (model: string | null) => ({ id: "r", object: "response", created_at: 1, status: "completed", model, error: null, incomplete_details: null,
  output: [{ type: "message", id: "m", status: "completed", role: "assistant", content: [{ type: "output_text", text: "{}", annotations: [] }] }],
  usage: { input_tokens: 900, input_tokens_details: { cached_tokens: 0 }, output_tokens: 100, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1000 } });
function mockFetch(o: { model?: string | null; countStatus?: number } = {}) {
  const kinds: string[] = [];
  const f = vi.fn(async (url: unknown) => {
    const kind = /input_tokens$/.test(String(url)) ? "COUNT" : "GENERATE";
    expect(ledger().filter((l) => l.kind === "request").at(-1)?.http).toBe(kind); // ledger line before HTTP
    kinds.push(kind);
    if (kind === "COUNT") return o.countStatus ? json({ error: { message: "x", type: "server_error" } }, o.countStatus) : json({ object: "response.input_tokens", input_tokens: 900 });
    return json(answer(o.model === undefined ? LUNA : o.model));
  });
  vi.stubGlobal("fetch", f);
  return { f, kinds };
}
const permit = (e: Record<string, string | undefined> = env) => localLive(e, paths)!;
const refused = async (fn: () => unknown, msg: RegExp) => {
  try { await fn(); } catch (e) { expect(e).toBeInstanceOf(MentorError); expect((e as MentorError).message).toMatch(msg); return; }
  throw new Error("not refused");
};
const requests = () => ledger().filter((l) => l.kind === "request");

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "live-"));
  paths = { approvalPath: join(dir, "approval.json"), usagePath: join(dir, "usage.jsonl") };
  writeFileSync(paths.usagePath, "");
  approve();
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network blocked in tests"); }));
});
afterEach(() => vi.unstubAllGlobals());

describe("activation", () => {
  it.each([
    ["no scope", { MENTOR_LOCAL_LIVE: undefined }], ["unknown scope", { MENTOR_LOCAL_LIVE: "prod" }], ["production", { NODE_ENV: "production" }],
    ["another origin", { MENTOR_APP_ORIGIN: "http://localhost:3000" }], ["test provider", { MENTOR_TEST_PROVIDER: "1" }],
    ["no key", { OPENAI_API_KEY: undefined }], ["no owner account", { MENTOR_LOCAL_LIVE_USER: undefined }], ["fallback on", { MENTOR_FALLBACK_ENABLED: "true" }],
  ])("off when %s (default/production never activate)", (_n, o) => expect(localLive({ ...env, ...o }, paths)).toBeNull());
});

describe("refusals before any HTTP or ledger line", () => {
  it.each([
    ["another account", () => permit().provider("33333333-3333-4333-8333-333333333333", CONV, "TEXT", null), /hanya untuk akun yang diundang/],
    ["unit not in the approval (owner trial before smoke acceptance)", () => permit({ ...env, MENTOR_LOCAL_LIVE: "owner" }).provider(USER, CONV, "TEXT", null), /pertanyaan teks tidak \(lagi\) diizinkan/],
    ["unapproved model", () => permit({ ...env, MENTOR_PRIMARY_MODEL: "gpt-6-other" }).provider(USER, CONV, "TEXT", null), /Model uji AI nyata/],
    ["not enough request room", () => (approve({ max_requests: 3 }), permit().provider(USER, CONV, "TEXT", null)), /Sisa request\/biaya/],
    ["not enough cost room", async () => (approve({ max_cost_usd: 0.001 }), permit().provider(USER, CONV, "IMAGE", { sha256: await allowedImageSha256() })), /Sisa request\/biaya/],
  ])("%s", async (_n, fn, msg) => {
    const { f } = mockFetch();
    await refused(fn, msg);
    expect([f.mock.calls.length, ledger()]).toEqual([0, []]);
  });
});

describe("budgeted calls", () => {
  it("COUNT then GENERATE with ledger lines first, bound to the conversation; the flow and scope limits survive a restart", async () => {
    const { kinds } = mockFetch();
    await (await permit().provider(USER, CONV, "TEXT", null))(req());
    expect(kinds).toEqual(["COUNT", "GENERATE"]);
    expect(requests().map((l) => [l.http, l.unit, l.run_id, l.runner])).toEqual([
      ["COUNT", "APP-SMOKE-TEXT#1", CONV, "app-local"], ["GENERATE", "APP-SMOKE-TEXT#1", CONV, "app-local"]]);
    // New permit instance = process restart: limits come from the ledger, not memory.
    await refused(() => permit().provider(USER, CONV, "TEXT", null), /Jatah uji AI nyata untuk .* sudah habis/); // 2 HTTP used + worst 4 > 4
    await refused(async () => permit().provider(USER, "44444444-4444-4444-8444-444444444444", "IMAGE", { sha256: await allowedImageSha256() }), /percakapan uji lain/);
    expect(await permit().provider(USER, CONV, "IMAGE", { sha256: await allowedImageSha256() })).toBeTypeOf("function"); // other flows still allowed
  });
  it("repeated COUNT failures count as HTTP: the flow stops at 4 requests, then nothing more is sent, also after a restart", async () => {
    const { f } = mockFetch({ countStatus: 500 });
    const p = await permit().provider(USER, CONV, "TEXT", null);
    for (let i = 0; i < 6; i++) await expect(p(req())).rejects.toThrow();
    expect([f.mock.calls.length, requests().length]).toEqual([4, 4]); // calls 5 and 6: refused before the request line
    await refused(() => permit().provider(USER, CONV, "TEXT", null), /Jatah uji AI nyata untuk .* sudah habis/);
    expect(f.mock.calls.length).toBe(4);
  });
  it("a provider built before the ledger grew carries no stale authorization; the scope never exceeds 14 HTTP", async () => {
    const { f } = mockFetch({ countStatus: 500 });
    const img = { sha256: await allowedImageSha256() };
    const early = await permit().provider(USER, CONV, "IMAGE", img); // authorized at an empty ledger
    const flows = [["TEXT", null], ["IMAGE", img], ["CONFIRM", img]] as const;
    for (const [flow, image] of flows) {
      const p = await permit().provider(USER, CONV, flow, image);
      for (let i = 0; i < 8; i++) await p(req()).catch(() => {});
    }
    expect(requests().length).toBe(14); // TEXT 4 + IMAGE 6 + CONFIRM 4, all COUNT-only failures
    await expect(early(req())).rejects.toThrow(/request tidak dikirim/);
    for (const [flow, image] of flows) await refused(() => permit().provider(USER, CONV, flow, image), /Jatah uji AI nyata untuk .* sudah habis/);
    expect([f.mock.calls.length, requests().length]).toEqual([14, 14]);
  });
  it("COUNT failure: no GENERATE; per-turn call cap = the flow's worst", async () => {
    const { kinds } = mockFetch({ countStatus: 500 });
    await expect((await permit().provider(USER, CONV, "TEXT", null))(req())).rejects.toThrow(/COUNT gagal/);
    expect(kinds).toEqual(["COUNT"]);
    mockFetch();
    const p = await permit().provider(USER, CONV, "CONFIRM", { sha256: await allowedImageSha256() });
    await p(req());
    await p(req());
    await expect(p(req())).rejects.toThrow(/batas call run/);
  });
  it.each([[null], ["gpt-6-sol"]])("model guard: a response reporting %s for a Luna request fails (usage still logged)", async (model) => {
    mockFetch({ model });
    await expect((await permit().provider(USER, CONV, "TEXT", null))(req())).rejects.toMatchObject({ cls: "MODEL_MISMATCH" });
    expect(ledger().filter((l) => l.kind === "usage" && l.http === "GENERATE").map((l) => [l.outcome, typeof l.cost_usd])).toEqual([["MODEL_MISMATCH", "number"]]);
  });
  it("modelGuard passes the requested model through unchanged", async () => {
    const r = { text: "{}", inputTokens: 1, outputTokens: 1, diag: { model: LUNA } } as Awaited<ReturnType<Parameters<typeof modelGuard>[0]>>;
    expect(await modelGuard(async () => r)(req())).toBe(r);
    await expect(modelGuard(async () => ({ ...r, diag: undefined }))(req())).rejects.toBeInstanceOf(ProviderError);
  });
});

describe("image scope: only the REVIEWED clear fixture as stored by the upload path", () => {
  const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
  it("the allowed hash is the re-encoded upload of clear.png (not the file bytes); other valid images and missing hashes are refused with 0 HTTP", async () => {
    const raw = readFileSync("fixtures/ta3/clear.png");
    const stored = sha((await processImage("image/png", raw)).data);
    expect(await allowedImageSha256()).toBe(stored);
    expect(sha(raw)).not.toBe(stored);
    const { f } = mockFetch();
    const other = sha((await processImage("image/png", readFileSync("fixtures/ta3/blurred_labels.png"))).data);
    for (const flow of ["IMAGE", "CONFIRM"] as const) {
      for (const image of [{ sha256: other }, { sha256: sha(raw) }, null])
        await refused(() => permit().provider(USER, CONV, flow, image), /hanya untuk gambar sintetis/);
      expect(await permit().provider(USER, CONV, flow, { sha256: stored })).toBeTypeOf("function");
    }
    expect([f.mock.calls.length, ledger()]).toEqual([0, []]);
  });
});

// Turbopack matches outputFileTracingIncludes keys as strict globs: a literal "[id]" is a character class and matched
// nothing, so the preview approval was missing from the deployed turns function (NOT_APPROVED on Vercel, 0 HTTP).
describe("hosted preview bundle tracing", () => {
  // "/" since f8d0035: the page calls the permit's access(), which reads the approval (NOT_APPROVED on fnwtw2xy1).
  it.each(["/api/mentor/conversations/[id]/turns", "/", "/api/mentor/live"])("includes the approval, clear fixture and manifest for %s", async (route) => {
    const { matchesGlob } = await import("node:path");
    const { default: cfg } = await import("../../next.config");
    const files = Object.entries(cfg.outputFileTracingIncludes ?? {}).filter(([key]) => matchesGlob(route, key)).flatMap(([, f]) => f);
    expect(files).toEqual(expect.arrayContaining(["./evals/openai-approval-cloud-preview.json", "./fixtures/ta3/clear.png", "./fixtures/ta3/manifest.json"]));
  });
});

describe("pilot terms", () => {
  it("the tester guide carries exactly the terms the app shows", async () => {
    const { PILOT_TERMS } = await import("@/mentor/contracts/pilot");
    const guide = readFileSync("docs/pilot/TA5-PILOT-GUIDE.md", "utf8");
    for (const [i, t] of PILOT_TERMS.entries()) expect(guide).toContain(`${i + 1}. ${t}`);
  });
});

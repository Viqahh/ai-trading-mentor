// Real-OpenAI permits for the app (D-61). Server-only; nothing here applies to the test provider.
// - Local (smoke / owner trial): MENTOR_LOCAL_LIVE=smoke|owner outside production, origin http://127.0.0.1:3000, one dev
//   account; budget on the shared JSONL ledger (evals/openai-approval-app-local.json).
// - Hosted preview: VERCEL_ENV=preview of the configured project, exact HTTPS branch origin, one owner, env switch
//   MENTOR_PREVIEW_LIVE=on and the DB kill switch; budget reserved atomically in Postgres (mentor_ai_* tables), so caps
//   hold across concurrent functions, cold starts and redeploys (evals/openai-approval-cloud-preview.json).
// Both: official COUNT, per-model prices, request reserved before each HTTP, model guard, clear-fixture-only images,
// scope bound to its first conversation, per-flow and per-scope limits; refusals before claim/quota/HTTP.
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { MentorError } from "../contracts/errors";
import { ProviderError, type Provider } from "../providers/gemini";
import { openaiInputCounter, openaiProvider } from "../providers/openai";
import { OBSERVER_MAX_OUTPUT } from "../image-turn";
import { processImage } from "../context/image";
import type { SupabaseClient } from "@supabase/supabase-js";
import { budgetedProvider, BudgetRefusal, ledgerTotals, loadOpenAIApproval, OPENAI_USAGE_PATH, pricesFor, reserveUsd, type BudgetStore,
  type OpenAIApproval } from "../../../evals/openai-budget";

export const APP_APPROVAL_PATH = "evals/openai-approval-app-local.json";
export const PREVIEW_APPROVAL_PATH = "evals/openai-approval-cloud-preview.json";
export const PREVIEW_PREFIX = "CLOUD-PREVIEW";
export const LOCAL_ORIGIN = "http://127.0.0.1:3000";
const PREFIX = { smoke: "APP-SMOKE", owner: "APP-OWNER" } as const;
export type Flow = "TEXT" | "IMAGE" | "CONFIRM";
/** Worst generations per flow: text primary+repair; image observer+tutor+one repair; confirmation tutor+repair (observer cached). */
export const FLOW_GENERATIONS: Record<Flow, number> = { TEXT: 2, IMAGE: 3, CONFIRM: 2 };
/** HTTP per flow (one COUNT per generation) and per scope; COUNT-only failures count too. */
export const FLOW_HTTP: Record<Flow, number> = { TEXT: 4, IMAGE: 6, CONFIRM: 4 };
export const SCOPE_GENERATIONS = 7;
export const SCOPE_HTTP = 14;
export const CLEAR_FIXTURE = "fixtures/ta3/clear.png";

export type LivePermit = { scope: keyof typeof PREFIX | "preview"; /** exact request Origin required (preview) */ origin?: string;
  provider: (userId: string, conversationId: string, flow: Flow, image: { sha256: string } | null) => Promise<Provider>;
  /** for the UI: what a send would be allowed to do right now (the send itself re-checks everything) */
  access: (userId: string) => Promise<LiveAccess> };
/**
 * flows = startable now; conversationId = the conversation the scope is bound to; reason = why the rest is closed;
 * left = shared remaining HTTP (COUNT + GENERATE), generations and committed USD; imageSha256 = the only image allowed.
 */
export type LiveAccess = { flows: Flow[]; conversationId: string | null; reason: string | null;
  left?: { http: number; generations: number; usd: number } | null; imageSha256?: string | null };
type ScopeState = { requests: number; committed: number; scopeHttp: number; unitHttp: number; scopeGens: number; bound: string | null;
  /** preview: the scope row's limits (owner-approved retests/trials set them in the DB); local: SCOPE_HTTP / SCOPE_GENERATIONS / FLOW_HTTP */
  scopeHttpMax?: number; scopeGensMax?: number; flowHttpMax?: number };
const refuse = (msg: string): never => { throw new MentorError("FEATURE_UNAVAILABLE", msg); };
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
/**
 * The only image this permit may send: the REVIEWED clear fixture as the upload path stores it (processImage re-encodes,
 * so the stored hash differs from the file's). The file must still match the manifest.
 */
let clearSha: Promise<string> | null = null;
export const allowedImageSha256 = () => (clearSha ??= (async () => {
  const raw = readFileSync(CLEAR_FIXTURE);
  const m = JSON.parse(readFileSync("fixtures/ta3/manifest.json", "utf8"));
  if (sha(raw) !== m.fixtures.find((f: { id: string }) => f.id === "clear")?.sha256) throw new Error("clear.png tidak cocok dengan manifest");
  return sha((await processImage("image/png", raw)).data);
})());

/** Fails closed on any model other than the one requested (null included), for every call incl. tutor and repair. */
export const modelGuard = (inner: Provider): Provider => async (req) => {
  const r = await inner(req);
  if (r.diag?.model !== req.model)
    throw new ProviderError("MODEL_MISMATCH", `model diminta ${req.model}, provider melaporkan ${r.diag?.model ?? "tidak diketahui"}`, 200, r.diag);
  return r;
};

/** Checks shared by both permits, before claim: account, image, then the flow's room (room()). */
async function admit(env: Record<string, string | undefined>, owner: string | undefined, label: string, approvalPath: string, prefix: string,
  userId: string, conversationId: string, flow: Flow, image: { sha256: string } | null, state: (unit: string) => Promise<ScopeState>) {
  if (!owner || userId !== owner) refuse(`Uji AI nyata ${label} hanya untuk akun owner.`);
  if (flow !== "TEXT" && image?.sha256 !== await allowedImageSha256())
    refuse(`Uji AI nyata ${label} hanya untuk gambar sintetis fixtures/ta3/clear.png; gambar lain tidak dikirim ke OpenAI.`);
  return room(env, label, approvalPath, prefix, conversationId, flow, state);
}

/** What the person sees for each flow (refusals and UI never name units). */
export const FLOW_NAME: Record<Flow, string> = { TEXT: "pertanyaan teks", IMAGE: "analisis gambar baru", CONFIRM: "konfirmasi label gambar" };

/** Approved unit, binding (null = any conversation, for access()), flow/scope HTTP and worst cost of one attempt. */
async function room(env: Record<string, string | undefined>, label: string, approvalPath: string, prefix: string, conversationId: string | null,
  flow: Flow, state: (unit: string) => Promise<ScopeState>) {
  const { approval, reason } = loadOpenAIApproval(approvalPath);
  if (!approval) return refuse(`Uji AI nyata ${label} belum disetujui (${reason}).`);
  // The approval names the one unit per flow (e.g. CLOUD-PREVIEW-CONFIRM#2 for an approved retest); none or several = refused.
  const units = approval.allowed_units.filter((x) => x.startsWith(`${prefix}-${flow}#`));
  if (units.length !== 1) return refuse(`Uji AI nyata ${label} untuk ${FLOW_NAME[flow]} tidak (lagi) diizinkan.`);
  const unit = units[0];
  const u = await state(unit);
  if (conversationId && u.bound && u.bound !== conversationId) refuse("Uji AI nyata ini terikat ke percakapan uji lain. Buka percakapan itu atau hentikan uji.");
  const worst = FLOW_GENERATIONS[flow];
  const scopeHttpMax = u.scopeHttpMax ?? SCOPE_HTTP, scopeGensMax = u.scopeGensMax ?? SCOPE_GENERATIONS;
  if (u.unitHttp + 2 * worst > (u.flowHttpMax ?? FLOW_HTTP[flow]) || u.scopeHttp + 2 * worst > scopeHttpMax || u.scopeGens + worst > scopeGensMax)
    refuse(`Jatah uji AI nyata untuk ${FLOW_NAME[flow]} sudah habis. App tidak beralih ke provider tiruan.`);
  // Worst reservation of this flow at the approved input ceiling (observer may take 2 calls in an image attempt).
  const luna = env.MENTOR_PRIMARY_MODEL ?? "", sol = env.MENTOR_OBSERVER_MODEL ?? luna;
  const calls = flow === "IMAGE" ? [[sol, OBSERVER_MAX_OUTPUT], [sol, OBSERVER_MAX_OUTPUT], [luna, Number(env.MENTOR_MAX_OUTPUT_TOKENS) || 2400]]
    : Array(worst).fill([luna, Number(env.MENTOR_MAX_OUTPUT_TOKENS) || 2400]);
  const prices = calls.map(([m]) => pricesFor(approval, m as string));
  if (prices.some((p) => !p)) refuse("Model uji AI nyata tidak ada di approval.");
  const need = calls.reduce((n, [, cap], i) => n + reserveUsd(approval, cap as number, prices[i]!) + (approval.input_token_count_usd_per_request ?? Infinity), 0);
  if (u.requests + 2 * worst > approval.max_requests || u.committed + need > approval.max_cost_usd)
    refuse("Sisa request/biaya uji AI nyata tidak cukup. App tidak beralih ke provider tiruan.");
  const left = { http: Math.max(0, Math.min(scopeHttpMax - u.scopeHttp, approval.max_requests - u.requests)), generations: Math.max(0, scopeGensMax - u.scopeGens),
    usd: Math.max(0, approval.max_cost_usd - u.committed) };
  return { approval, unit, worst, bound: u.bound, left };
}

/** Flows this account could start now (same checks as a send, minus the image), and the conversation the scope is bound to. */
async function access(owner: string | undefined, label: string, userId: string, approvalPath: string, prefix: string,
  check: (flow: Flow) => Promise<{ bound: string | null; left: LiveAccess["left"] }>): Promise<LiveAccess> {
  if (!owner || userId !== owner) return { flows: [], conversationId: null, reason: `Uji AI nyata ${label} hanya untuk akun owner.` };
  const units = loadOpenAIApproval(approvalPath).approval?.allowed_units ?? [];
  const out: LiveAccess = { flows: [], conversationId: null, reason: null, left: null, imageSha256: null };
  let approvedReason: string | null = null; // why an approved flow is closed (kill switch, quota) says more than "not approved"
  for (const flow of ["TEXT", "IMAGE", "CONFIRM"] as const) {
    try {
      const r = await check(flow);
      out.conversationId = r.bound ?? out.conversationId;
      out.left = r.left;
      out.flows.push(flow);
    } catch (e) {
      if (!(e instanceof MentorError)) throw e;
      out.reason ??= e.message;
      if (units.some((u) => u.startsWith(`${prefix}-${flow}#`))) approvedReason ??= e.message;
    }
  }
  if (out.flows.some((f) => f !== "TEXT")) out.imageSha256 = await allowedImageSha256(); // the only image a send may analyse
  return { ...out, reason: approvedReason ?? out.reason };
}

export function localLive(env: Record<string, string | undefined> = process.env, o: { approvalPath?: string; usagePath?: string } = {}): LivePermit | null {
  const scope = env.MENTOR_LOCAL_LIVE as keyof typeof PREFIX | undefined;
  if (!scope || !(scope in PREFIX) || env.NODE_ENV === "production" || env.MENTOR_TEST_PROVIDER === "1" || env.MENTOR_APP_ORIGIN !== LOCAL_ORIGIN
    || !env.OPENAI_API_KEY || !env.MENTOR_LOCAL_LIVE_USER || env.MENTOR_FALLBACK_ENABLED === "true") return null;
  const approvalPath = o.approvalPath ?? APP_APPROVAL_PATH;
  const usagePath = o.usagePath ?? OPENAI_USAGE_PATH;
  const prefix = PREFIX[scope];
  const key = env.OPENAI_API_KEY;
  // Scope state from the shared ledger: every HTTP (COUNT and GENERATE, failed or not) counts; read again per request.
  const used = (unit: string): ScopeState => {
    const lines = existsSync(usagePath) ? readFileSync(usagePath, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
    const mine = lines.filter((l) => l.kind === "request" && typeof l.unit === "string" && l.unit.startsWith(`${prefix}-`));
    const t = ledgerTotals(usagePath);
    return { requests: t.requests, committed: t.committed_usd, scopeHttp: mine.length, unitHttp: mine.filter((l) => l.unit === unit).length,
      scopeGens: mine.filter((l) => l.http === "GENERATE").length, bound: mine[0]?.run_id ?? null };
  };
  return {
    scope,
    access: (userId) => access(env.MENTOR_LOCAL_LIVE_USER, "lokal", userId, approvalPath, prefix, (flow) => room(env, "lokal", approvalPath, prefix, null, flow, async (u) => used(u))),
    async provider(userId, conversationId, flow, image) {
      const { approval, unit, worst } = await admit(env, env.MENTOR_LOCAL_LIVE_USER, "lokal", approvalPath, prefix, userId, conversationId, flow, image, async (u) => used(u));
      // Checked again right before every COUNT/GENERATE line, so a provider built earlier never carries stale authorization.
      const beforeRequest = (http: "COUNT" | "GENERATE") => {
        try {
          const n = used(unit);
          if (n.bound && n.bound !== conversationId) throw new Error("terikat ke percakapan uji lain");
          if (n.scopeHttp + 1 > SCOPE_HTTP || n.unitHttp + 1 > FLOW_HTTP[flow] || (http === "GENERATE" && n.scopeGens + 1 > SCOPE_GENERATIONS)) throw new Error("jatah HTTP uji habis");
        } catch (e) {
          throw new ProviderError("QUOTA_OR_BILLING", `Uji AI nyata lokal: ${(e as Error).message}; request tidak dikirim.`);
        }
      };
      return budgetedProvider(modelGuard(openaiProvider(key)), { approval, count: openaiInputCounter(key), usagePath, runId: conversationId,
        runner: "app-local", unit: () => unit, maxCalls: worst, beforeRequest }).provider;
    },
  };
}

/** Postgres ledger of the hosted preview: one locked transaction checks every cap and writes the request row before HTTP. */
export const cloudStore = (db: SupabaseClient, a: Pick<OpenAIApproval, "max_requests" | "max_cost_usd">, prefix: string): BudgetStore => ({
  async reserve({ line, needRequests, needUsd }) {
    const { data, error } = await db.rpc("mentor_ai_reserve", { p_id: line.id, p_http: line.http, p_unit: line.unit, p_prefix: prefix, p_run_id: line.run_id,
      p_runner: line.runner, p_model: line.model, p_reserved: line.reserved_usd, p_need_requests: needRequests, p_need_usd: needUsd,
      p_max_requests: a.max_requests, p_max_cost: a.max_cost_usd, p_detail: line });
    if (error || data !== "OK") throw new BudgetRefusal(error ? "UNAVAILABLE" : String(data)); // unknown = no HTTP
  },
  async usage(line) {
    const { error } = await db.rpc("mentor_ai_record_usage", { p_id: line.id, p_outcome: String(line.outcome ?? "UNKNOWN"),
      p_cost: typeof line.cost_usd === "number" ? line.cost_usd : null, p_detail: line });
    if (error) throw new Error(error.message); // caller ignores: a missing usage keeps the reservation committed
  },
});

/**
 * The app's exact origin. MENTOR_APP_ORIGIN=vercel-deployment = this deployment's own URL from Vercel's system env
 * (https://$VERCEL_URL; CLI previews have no branch alias); never a *.vercel.app wildcard or a request Host.
 */
export const appOrigin = (env: Record<string, string | undefined> = process.env) =>
  env.MENTOR_APP_ORIGIN === "vercel-deployment" ? (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : undefined) : env.MENTOR_APP_ORIGIN;

export function previewLive(env: Record<string, string | undefined>, db: SupabaseClient, o: { approvalPath?: string; prefix?: string } = {}): LivePermit | null {
  const origin = appOrigin(env);
  const own = [env.VERCEL_URL, env.VERCEL_BRANCH_URL].filter(Boolean).map((h) => `https://${h}`); // Vercel system env only
  if (env.VERCEL_ENV !== "preview" || env.MENTOR_PREVIEW_LIVE !== "on" || !env.VERCEL_PROJECT_ID || env.VERCEL_PROJECT_ID !== env.MENTOR_PREVIEW_PROJECT_ID
    || !origin || !own.includes(origin) || env.MENTOR_TEST_PROVIDER === "1" || !env.OPENAI_API_KEY
    || !env.MENTOR_PREVIEW_OWNER_ID || env.MENTOR_FALLBACK_ENABLED === "true") return null;
  const approvalPath = o.approvalPath ?? PREVIEW_APPROVAL_PATH;
  const prefix = o.prefix ?? PREVIEW_PREFIX;
  const key = env.OPENAI_API_KEY;
  const state = async (unit: string): Promise<ScopeState> => {
    const [{ data, error }, lim] = await Promise.all([db.rpc("mentor_ai_state", { p_prefix: prefix, p_unit: unit }),
      db.from("mentor_ai_scopes").select("scope_http, scope_generations, flow_http").eq("prefix", prefix).maybeSingle()]);
    if (error || lim.error || !lim.data) return refuse("Budget uji AI nyata preview tidak dapat dibaca; request tidak dikirim.");
    if (!data.enabled) refuse("Uji AI nyata preview sedang dimatikan (kill switch).");
    return { requests: Number(data.requests), committed: Number(data.committed), scopeHttp: Number(data.scope_http), unitHttp: Number(data.unit_http),
      scopeGens: Number(data.scope_generations), bound: data.bound ?? null, scopeHttpMax: lim.data.scope_http, scopeGensMax: lim.data.scope_generations,
      flowHttpMax: Number(lim.data.flow_http?.[unit.slice(prefix.length + 1).split("#")[0]]) || 0 }; // same key as mentor_ai_reserve
  };
  return {
    scope: "preview",
    origin,
    access: (userId) => access(env.MENTOR_PREVIEW_OWNER_ID, "preview", userId, approvalPath, prefix, (flow) => room(env, "preview", approvalPath, prefix, null, flow, state)),
    async provider(userId, conversationId, flow, image) {
      const { approval, unit, worst } = await admit(env, env.MENTOR_PREVIEW_OWNER_ID, "preview", approvalPath, prefix, userId, conversationId, flow, image, state);
      return budgetedProvider(modelGuard(openaiProvider(key)), { approval, count: openaiInputCounter(key), runId: conversationId, runner: "cloud-preview",
        unit: () => unit, maxCalls: worst, store: cloudStore(db, approval, prefix) }).provider;
    },
  };
}

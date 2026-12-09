// Real-OpenAI permits for the app (D-61). Server-only; nothing here applies to the test provider.
// - Local (smoke / owner trial): MENTOR_LOCAL_LIVE=smoke|owner outside production, origin http://127.0.0.1:3000, one dev
//   account; budget on the shared JSONL ledger (evals/openai-approval-app-local.json).
// - Hosted preview: VERCEL_ENV=preview of the configured project, exact HTTPS origin, allowlisted users (MENTOR_PREVIEW_USERS:
//   user id → own scope prefix, consent recorded on the scope), env switch
//   MENTOR_PREVIEW_LIVE=on and the DB kill switch; budget reserved atomically in Postgres (mentor_ai_* tables), so caps
//   hold across concurrent functions, cold starts and redeploys (evals/openai-approval-cloud-preview.json).
// Both: official COUNT, per-model prices, request reserved before each HTTP, model guard, clear-fixture-only images,
// scope bound to its first conversation, per-flow and per-scope limits; refusals before claim/quota/HTTP.
import { readFileSync, existsSync } from "node:fs";
import { MentorError } from "../contracts/errors";
import { ProviderError, type Provider } from "../providers/gemini";
import { openaiInputCounter, openaiProvider } from "../providers/openai";
import { OBSERVER_MAX_OUTPUT } from "../image-turn";
import { CLEAR_FIXTURE, reviewedImageSha256 } from "../context/reviewed-image";
import type { SupabaseClient } from "@supabase/supabase-js";
import { budgetedProvider, BudgetRefusal, ledgerTotals, loadAppApproval, OPENAI_USAGE_PATH, pricesFor, reserveUsd, type AppApproval, type BudgetStore,
  type OpenAIApproval } from "../../../evals/openai-budget";

export const APP_APPROVAL_PATH = "evals/openai-approval-app-local.json";
export const PREVIEW_APPROVAL_PATH = "evals/openai-approval-cloud-preview.json";
export const PREVIEW_PREFIX = "CLOUD-PREVIEW";
/** D-67 owner app trial: its own scope prefix and approval (permitted dataset image hashes); pilot/preview scopes keep clear only. */
export const TRIAL_PREFIX = "OWNER-TRIAL";
export const TRIAL_APPROVAL_PATH = "evals/openai-approval-owner-trial.json";
export const CONSENT_MISSING = "Setujui ketentuan pilot dulu sebelum memakai AI nyata.";
export const LOCAL_ORIGIN = "http://127.0.0.1:3000";
const PREFIX = { smoke: "APP-SMOKE", owner: "APP-OWNER" } as const;
export type Flow = "TEXT" | "IMAGE" | "CONFIRM" | "CHART";
/** Worst generations per flow: text primary+repair; image observer+tutor+one repair; confirmation tutor+repair (observer cached). */
export const FLOW_GENERATIONS: Record<Flow, number> = { TEXT: 2, IMAGE: 3, CONFIRM: 2, CHART: 2 };
/** HTTP per flow (one COUNT per generation) and per scope; COUNT-only failures count too. */
export const FLOW_HTTP: Record<Flow, number> = { TEXT: 4, IMAGE: 6, CONFIRM: 4, CHART: 4 };
export const SCOPE_GENERATIONS = 7;
export const SCOPE_HTTP = 14;

/** The worker's identity: set by runTurn right after the claim; the beta permit sends it with every reservation. */
export type Attempt = { turnId?: string; attemptToken?: string };
export type LivePermit = { scope: keyof typeof PREFIX | "preview" | "production" | "beta"; /** exact request Origin required (hosted) */ origin?: string;
  provider: (userId: string, conversationId: string, flow: Flow, image: { sha256: string } | null, attempt?: Attempt) => Promise<Provider>;
  /** beta only: Brave through the ledger, bound to the same worker */ search?: (userId: string, attempt: Attempt, inner: import("../news").NewsSearch) => import("../news").NewsSearch;
  /** for the UI: what a send would be allowed to do right now (the send itself re-checks everything) */
  access: (userId: string) => Promise<LiveAccess>;
  /** records the person's consent to the pilot terms on their own scope (preview only) */
  consent?: (userId: string, termsVersion?: string) => Promise<void> };
/**
 * flows = startable now; conversationId = the conversation the scope is bound to; reason = why the rest is closed;
 * left = shared remaining HTTP (COUNT + GENERATE), generations and committed USD; imageSha256s = the only images allowed (server-side hashes).
 */
export type LiveAccess = { flows: Flow[]; conversationId: string | null; reason: string | null;
  left?: { http: number; generations: number; usd: number } | null; consentRequired?: boolean; /** D-103: an earlier terms version was agreed; this one is new */ reconsent?: boolean; termsVersion?: string;
  /** server-side hashes of the images a send may analyse (clear first; owner trial adds its permitted dataset images) */ imageSha256s?: string[] | null;
  /** owner app trial (D-67): the UI shows the trial terms instead of the pilot terms */ trial?: boolean;
  production?: boolean; /** invited beta (D-97): the beta terms */ beta?: boolean; expiresAt?: string; /** beta: this account's actions left today per kind */ actions?: { TEXT: number; IMAGE: number; SEARCH: number } };
type ScopeState = { requests: number; committed: number; scopeHttp: number; unitHttp: number; scopeGens: number; bound: string | null;
  /** preview: the scope row's limits (owner-approved retests/trials set them in the DB); local: SCOPE_HTTP / SCOPE_GENERATIONS / FLOW_HTTP */
  scopeHttpMax?: number; scopeGensMax?: number; flowHttpMax?: number;
  /** preview scope with a USD cap (pilot tester): what is left of it */
  scopeUsdLeft?: number };
const refuse = (msg: string): never => { throw new MentorError("FEATURE_UNAVAILABLE", msg); };
/** The only image this permit may send: the REVIEWED clear fixture as the upload path stores it (shared helper, D-66). */
export const allowedImageSha256 = reviewedImageSha256;
export { CLEAR_FIXTURE };

/** Fails closed on any model other than the one requested (null included), for every call incl. tutor and repair. */
export const modelGuard = (inner: Provider): Provider => async (req) => {
  const r = await inner(req);
  if (r.diag?.model !== req.model)
    throw new ProviderError("MODEL_MISMATCH", `model diminta ${req.model}, provider melaporkan ${r.diag?.model ?? "tidak diketahui"}`, 200, r.diag);
  return r;
};

/** Images a send may analyse under this approval: the reviewed clear fixture, plus an owner trial's permitted hashes. */
const allowedImages = async (a: AppApproval | null) => [await allowedImageSha256(), ...(a && "allowed_image_sha256" in a ? a.allowed_image_sha256 : [])];

/** Checks shared by both permits, before claim: account, image (server-side hash), then the flow's room (room()). */
async function admit(env: Record<string, string | undefined>, allowed: boolean, label: string, approvalPath: string, prefix: string,
  userId: string, conversationId: string, flow: Flow, image: { sha256: string } | null, state: (unit: string) => Promise<ScopeState>) {
  if (!allowed) refuse(notAllowed(label));
  const approval = loadAppApproval(approvalPath).approval;
  if (flow !== "TEXT" && !(image && (await allowedImages(approval)).includes(image.sha256)))
    refuse(approval && "allowed_image_sha256" in approval
      ? `Uji AI nyata ${label} hanya untuk gambar yang disetujui untuk uji ini (dicocokkan dari isi gambar); gambar lain tidak dikirim ke OpenAI.`
      : `Uji AI nyata ${label} hanya untuk gambar sintetis fixtures/ta3/clear.png; gambar lain tidak dikirim ke OpenAI.`);
  return room(env, label, approvalPath, prefix, conversationId, flow, state);
}

const notAllowed = (label: string) => `Uji AI nyata ${label} hanya untuk akun yang diundang.`;
/** What the person sees for each flow (refusals and UI never name units). */
export const FLOW_NAME: Record<Flow, string> = { TEXT: "pertanyaan teks", IMAGE: "analisis gambar baru", CONFIRM: "konfirmasi label gambar", CHART: "chart historis" };

/** Approved unit, binding (null = any conversation, for access()), flow/scope HTTP and worst cost of one attempt. */
async function room(env: Record<string, string | undefined>, label: string, approvalPath: string, prefix: string, conversationId: string | null,
  flow: Flow, state: (unit: string) => Promise<ScopeState>) {
  const { approval, reason } = loadAppApproval(approvalPath);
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
  const usdLeft = Math.min(approval.max_cost_usd - u.committed, u.scopeUsdLeft ?? Infinity);
  if (u.requests + 2 * worst > approval.max_requests || need > usdLeft)
    refuse("Sisa request/biaya uji AI nyata tidak cukup. App tidak beralih ke provider tiruan.");
  const left = { http: Math.max(0, Math.min(scopeHttpMax - u.scopeHttp, approval.max_requests - u.requests)), generations: Math.max(0, scopeGensMax - u.scopeGens),
    usd: Math.max(0, usdLeft) };
  return { approval, unit, worst, bound: u.bound, left };
}

/** Flows this account could start now (same checks as a send, minus the image), and the conversation the scope is bound to. */
async function access(allowed: boolean, label: string, approvalPath: string, prefix: string,
  check: (flow: Flow) => Promise<{ bound: string | null; left: LiveAccess["left"] }>): Promise<LiveAccess> {
  if (!allowed) return { flows: [], conversationId: null, reason: notAllowed(label) };
  const approval = loadAppApproval(approvalPath).approval;
  const units = approval?.allowed_units ?? [];
  const out: LiveAccess = { flows: [], conversationId: null, reason: null, left: null, imageSha256s: null };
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
  if (out.flows.some((f) => f !== "TEXT")) out.imageSha256s = await allowedImages(approval); // the only images a send may analyse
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
    access: (userId) => access(userId === env.MENTOR_LOCAL_LIVE_USER, "lokal", approvalPath, prefix, (flow) => room(env, "lokal", approvalPath, prefix, null, flow, async (u) => used(u))),
    async provider(userId, conversationId, flow, image) {
      const { approval, unit, worst } = await admit(env, userId === env.MENTOR_LOCAL_LIVE_USER, "lokal", approvalPath, prefix, userId, conversationId, flow, image, async (u) => used(u));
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

/** MENTOR_PREVIEW_USERS = {"<user uuid>": "<scope prefix>"}; anything malformed = no live at all. */
const previewUsers = (raw: string | undefined): Record<string, string> => {
  try {
    const m = JSON.parse(raw ?? "");
    return m && typeof m === "object" && Object.values(m).every((p) => typeof p === "string" && /^[A-Z][A-Z0-9-]*$/.test(p)) ? m : {};
  } catch {
    return {};
  }
};

export function previewLive(env: Record<string, string | undefined>, db: SupabaseClient, o: { approvalPath?: string; trialApprovalPath?: string; /** tests only */ trialPrefix?: string } = {}): LivePermit | null {
  const origin = appOrigin(env);
  const own = [env.VERCEL_URL, env.VERCEL_BRANCH_URL].filter(Boolean).map((h) => `https://${h}`); // Vercel system env only
  const users = previewUsers(env.MENTOR_PREVIEW_USERS);
  if (env.VERCEL_ENV !== "preview" || env.MENTOR_PREVIEW_LIVE !== "on" || !env.VERCEL_PROJECT_ID || env.VERCEL_PROJECT_ID !== env.MENTOR_PREVIEW_PROJECT_ID
    || !origin || !own.includes(origin) || env.MENTOR_TEST_PROVIDER === "1" || !env.OPENAI_API_KEY
    || !Object.keys(users).length || env.MENTOR_FALLBACK_ENABLED === "true") return null;
  // The owner trial scope runs on its own approval (permitted dataset images, own totals); every other scope on the preview approval.
  const trialPrefix = o.trialPrefix ?? TRIAL_PREFIX;
  const approvalFor = (prefix: string) => prefix === trialPrefix ? o.trialApprovalPath ?? TRIAL_APPROVAL_PATH : o.approvalPath ?? PREVIEW_APPROVAL_PATH;
  const key = env.OPENAI_API_KEY;
  const scopeRow = async (prefix: string) => {
    const { data, error } = await db.from("mentor_ai_scopes").select("scope_http, scope_generations, flow_http, max_usd, consented_at").eq("prefix", prefix).maybeSingle();
    if (error || !data) return refuse("Budget uji AI nyata preview tidak dapat dibaca; request tidak dikirim.");
    return data;
  };
  const stateOf = (prefix: string) => async (unit: string): Promise<ScopeState> => {
    const [{ data, error }, lim] = await Promise.all([db.rpc("mentor_ai_state", { p_prefix: prefix, p_unit: unit }), scopeRow(prefix)]);
    if (error) return refuse("Budget uji AI nyata preview tidak dapat dibaca; request tidak dikirim.");
    if (!data.enabled) refuse("Uji AI nyata preview sedang dimatikan (kill switch).");
    if (!lim.consented_at) refuse(CONSENT_MISSING);
    return { requests: Number(data.requests), committed: Number(data.committed), scopeHttp: Number(data.scope_http), unitHttp: Number(data.unit_http),
      scopeGens: Number(data.scope_generations), bound: data.bound ?? null, scopeHttpMax: lim.scope_http, scopeGensMax: lim.scope_generations,
      flowHttpMax: Number(lim.flow_http?.[unit.slice(prefix.length + 1).split("#")[0]]) || 0, // same key as mentor_ai_reserve
      ...(lim.max_usd !== null ? { scopeUsdLeft: Number(lim.max_usd) - Number(data.scope_committed) } : {}) };
  };
  return {
    scope: "preview",
    origin,
    async access(userId) {
      const prefix = users[userId];
      if (prefix && !(await scopeRow(prefix).catch(() => null))?.consented_at)
        return { flows: [], conversationId: null, reason: CONSENT_MISSING, consentRequired: true, ...(prefix === trialPrefix ? { trial: true } : {}) };
      const a = await access(Boolean(prefix), "preview", approvalFor(prefix), prefix, (flow) => room(env, "preview", approvalFor(prefix), prefix, null, flow, stateOf(prefix)));
      return prefix === trialPrefix ? { ...a, trial: true } : a;
    },
    async consent(userId) {
      const prefix = users[userId];
      if (!prefix) refuse(notAllowed("preview"));
      const { error } = await db.from("mentor_ai_scopes").update({ consented_at: new Date().toISOString() }).eq("prefix", prefix).is("consented_at", null);
      if (error) throw new Error(error.message);
    },
    async provider(userId, conversationId, flow, image) {
      const prefix = users[userId];
      const { approval, unit, worst } = await admit(env, Boolean(prefix), "preview", approvalFor(prefix), prefix, userId, conversationId, flow, image, stateOf(prefix));
      return budgetedProvider(modelGuard(openaiProvider(key)), { approval, count: openaiInputCounter(key), runId: conversationId, runner: "cloud-preview",
        unit: () => unit, maxCalls: worst, store: cloudStore(db, approval, prefix) }).provider;
    },
  };
}

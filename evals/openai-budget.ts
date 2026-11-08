// OpenAI live budget for both eval runners (D-61): one owner approval and one append-only ledger shared by text and
// image runs, so the request and cost caps are totals across processes. Gemini approvals/ledgers are never read here.
// Per generation (D-61 audit finding 2): run cap → room for COUNT + GENERATE → ledger line → COUNT (official input-token
// count of the exact same input payload) → counted input ≤ approved ceiling and USD reservation from it → ledger line →
// GENERATE. Every HTTP request (COUNT and GENERATE) is a ledger request line and counts against max_requests.
// A ledger write that fails means the request is not sent.
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { ProviderError, type Provider } from "../src/mentor/providers/gemini";
import { REASONING_EFFORT, type InputCounter } from "../src/mentor/providers/openai";

export const OPENAI_APPROVAL_PATH = "evals/openai-approval.json";
export const OPENAI_USAGE_PATH = "evals/openai-usage.jsonl";

export const REAL_IMAGE_APPROVAL_PATH = "evals/openai-approval-real-image.json";

/** Fields every OpenAI approval shares (scope and data kind are added by each variant). */
const approvalFields = {
  provider: z.literal("openai"),
  approved_by: z.string().min(1),
  approved_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  account_tier: z.literal("paid"),
  data_terms_decision: z.string().min(20),
  model: z.string().min(1),
  reasoning_effort: z.literal(REASONING_EFFORT),
  fixtures_manifest_sha256: z.string().regex(/^[a-f0-9]{64}$/),
  allowed_units: z.array(z.string().regex(/^[A-Z0-9-]+#\d+$/)).min(1),
  max_requests: z.number().int().positive(),
  max_cost_usd: z.number().positive(),
  price_per_1m_input_usd: z.number().positive(),
  price_per_1m_output_usd: z.number().positive(), // output_tokens already include reasoning tokens
  worst_input_tokens_per_request: z.number().int().positive(), // approved ceiling; each request's official count must be ≤ this
  // Reservation per COUNT request. Absent = COUNT not authorized: its pricing/permissions were not stated in the official
  // docs read on 12 Oct 2026, so the owner sets this only after verifying them (0 only if documented free; D-96: then a COUNT settles at 0).
  input_token_count_usd_per_request: z.number().min(0).optional(),
  // Mixed roles (TA3 observer/tutor): every approved model with its explicit Standard prices. Absent = legacy single
  // model (`model` + top-level prices). When present it must repeat `model` with the same prices.
  models: z.array(z.object({ model: z.string().min(1), price_per_1m_input_usd: z.number().positive(), price_per_1m_output_usd: z.number().positive() }).strict())
    .min(1).optional(),
};
type ModelsCheck = { models?: { model: string; price_per_1m_input_usd: number; price_per_1m_output_usd: number }[]; model: string;
  price_per_1m_input_usd: number; price_per_1m_output_usd: number };
const modelsOk = (a: ModelsCheck) => !a.models || (new Set(a.models.map((m) => m.model)).size === a.models.length
  && a.models.some((m) => m.model === a.model && m.price_per_1m_input_usd === a.price_per_1m_input_usd && m.price_per_1m_output_usd === a.price_per_1m_output_usd));
const MODELS_MSG = "models harus unik dan memuat model utama dengan harga yang sama";

/** Written owner approval (paid, synthetic inputs only). The agent records it only from the owner's explicit instruction. */
export const OpenAIApproval = z.object({
  scope: z.enum(["OPENAI_SMOKE", "OPENAI_EVAL"]), // smoke (12 Oct) or a later eval scope; caps stay totals over one ledger
  synthetic_inputs_only: z.literal(true),
  ...approvalFields,
}).strict().refine(modelsOk, MODELS_MSG);
export type OpenAIApproval = z.infer<typeof OpenAIApproval>;
/**
 * Real-chart eval approval (REAL-IMAGE-PREP): a separate scope, never accepted by loadOpenAIApproval, so the app permits and
 * synthetic runners cannot use it. Bound to one REVIEWED dataset manifest (fixtures_manifest_sha256 + dataset_id) and the
 * owner's data decisions (send to OpenAI, private evidence location, retention).
 */
export const RealImageApproval = z.object({
  scope: z.literal("REAL_IMAGE_EVAL"),
  synthetic_inputs_only: z.literal(false),
  dataset_id: z.string().min(1),
  data_permissions: z.object({ send_to_openai: z.literal(true), store_private_evidence: z.literal(true), storage_location: z.string().min(1),
    retention_terms: z.string().min(10) }).strict(),
  ...approvalFields,
}).strict().refine(modelsOk, MODELS_MSG);
export type RealImageApproval = z.infer<typeof RealImageApproval>;
/**
 * Owner app trial with permitted dataset images (D-67): the app permit may send the reviewed clear fixture plus exactly these
 * server-side image hashes (sha256 of the processImage PNG). Real images, so the owner's data decisions are part of it; output
 * stays under the D-66 qualitative policy. Accepted only by loadAppApproval (app permits), never by eval runners.
 */
export const AppTrialApproval = z.object({
  scope: z.literal("REAL_IMAGE_APP_TRIAL"),
  synthetic_inputs_only: z.literal(false),
  dataset_id: z.string().min(1),
  data_permissions: z.object({ send_to_openai: z.literal(true), store_private_evidence: z.literal(true), storage_location: z.string().min(1),
    retention_terms: z.string().min(10) }).strict(),
  allowed_image_sha256: z.array(z.string().regex(/^[a-f0-9]{64}$/)).min(1),
  ...approvalFields,
}).strict().refine(modelsOk, MODELS_MSG);
export type AppTrialApproval = z.infer<typeof AppTrialApproval>;
/** D-75: separate owner Production grant; never accepted by an eval or Preview loader. */
export const ProductionApproval = z.object({
  ...approvalFields,
  scope: z.literal("OWNER_PRODUCTION"), synthetic_inputs_only: z.literal(false),
  observer_model: z.string().min(1),
  duration_days: z.literal(14), max_generations: z.number().int().positive().max(125),
  production_members: z.literal(2), // D-85: owner + one supervisor share this grant; the smoke sub-cap is retired
  max_requests: z.number().int().positive().max(250), max_cost_usd: z.number().positive().max(5),
  data_permissions: z.object({ historical_chart: z.literal(true), owner_uploads_qualitative: z.literal(true),
    send_to_openai: z.literal(true), retention_terms: z.string().min(20) }).strict(),
}).strict().refine(modelsOk, MODELS_MSG);
export type ProductionApproval = z.infer<typeof ProductionApproval>;
/** Package A invited beta (docs/phases/BETA-A.md): per-account action quotas, per-account and global monthly USD (OpenAI and
 * Brave). No file = no beta spending; the numbers are the owner's decision and are not defaulted anywhere. */
const { max_requests: _requests, ...betaFields } = approvalFields; // eslint-disable-line @typescript-eslint/no-unused-vars -- not a beta limit
const quota = z.object({ day: z.number().int().positive(), month: z.number().int().positive() }).strict();
export const BetaApproval = z.object({
  ...betaFields,
  scope: z.literal("BETA"), synthetic_inputs_only: z.literal(false),
  observer_model: z.string().min(1),
  max_accounts: z.number().int().positive().max(7),
  quotas: z.object({ TEXT: quota, IMAGE: quota, SEARCH: quota }).strict(),
  account_month_usd: z.number().positive(), // per account, OpenAI + Brave
  brave_usd_per_search: z.number().positive(),
  max_cost_usd: z.number().positive(), // global per month (UTC), every scope and provider; the DB ceiling row caps it too
  // No max_requests: the beta path is limited by actions and USD, checked in the database (a file ledger refuses it).
  data_permissions: z.object({ owner_uploads_qualitative: z.literal(true), send_to_openai: z.literal(true), retention_terms: z.string().min(20) }).strict(),
}).strict().refine(modelsOk, MODELS_MSG);
export type BetaApproval = z.infer<typeof BetaApproval>;
export function loadBetaApproval(path: string): { approval: BetaApproval | null; reason: string | null } {
  try { return load(BetaApproval, path); }
  catch { return { approval: null, reason: "Approval beta tidak dapat dibaca." }; }
}
export function loadProductionApproval(path: string): { approval: ProductionApproval | null; reason: string | null } {
  try { return load(ProductionApproval, path); }
  catch { return { approval: null, reason: "Approval Production tidak dapat dibaca." }; }
}
/** What an app permit may run on: a synthetic approval (clear only) or an owner app trial; never an eval-only approval. */
export type AppApproval = OpenAIApproval | AppTrialApproval;
/** Either approval kind, for the shared budget/pricing code (callers decide which kind they load). */
export type BudgetApproval = OpenAIApproval | RealImageApproval | AppTrialApproval | ProductionApproval | BetaApproval;
type Prices = Pick<OpenAIApproval, "price_per_1m_input_usd" | "price_per_1m_output_usd">;
/** Explicit approved prices of exactly this model, or null (unapproved model: never priced by fallback). */
export const pricesFor = (a: BudgetApproval, model: string): Prices | null =>
  a.models ? a.models.find((m) => m.model === model) ?? null : model === a.model ? a : null;

export function loadOpenAIApproval(path = OPENAI_APPROVAL_PATH): { approval: OpenAIApproval | null; reason: string | null } {
  return load(OpenAIApproval, path);
}
/** The real-chart approval only (a synthetic approval is refused here, as a real one is refused by loadOpenAIApproval). */
export function loadRealImageApproval(path = REAL_IMAGE_APPROVAL_PATH): { approval: RealImageApproval | null; reason: string | null } {
  return load(RealImageApproval, path);
}
/** App permits: synthetic or owner-trial approval; a REAL_IMAGE_EVAL approval is refused (eval budget never runs the app). */
export function loadAppApproval(path: string): { approval: AppApproval | null; reason: string | null } {
  const synthetic = load(OpenAIApproval, path);
  if (synthetic.approval) return synthetic;
  const trial = load(AppTrialApproval, path);
  return trial.approval ? trial : synthetic;
}
function load<T>(schema: z.ZodType<T>, path: string): { approval: T | null; reason: string | null } {
  if (!existsSync(path)) return { approval: null, reason: `NOT_APPROVED: ${path} tidak ada (approval Gemini tidak berlaku)` };
  const p = schema.safeParse(JSON.parse(readFileSync(path, "utf8")));
  return p.success ? { approval: p.data, reason: null }
    : { approval: null, reason: `NOT_APPROVED: ${path} bukan approval OpenAI yang valid (${p.error.issues.map((i) => i.path.join(".") || i.message).join(", ")})` };
}

/** Billed cost; reasoning is part of output_tokens and is not added again. null when usage is unknown. */
export const costUsd = (a: Prices, input: number | null, output: number | null) =>
  input === null || output === null ? null : (input * a.price_per_1m_input_usd + output * a.price_per_1m_output_usd) / 1e6;
/** Worst-case reservation at the approved input ceiling plus the full output cap (preflight; per request see budgetedProvider). */
export const reserveUsd = (a: BudgetApproval, maxOutputTokens: number, prices: Prices = a) => costUsd(prices, a.worst_input_tokens_per_request, maxOutputTokens)!;
/** Worst generations per model role (e.g. TA3: observer Sol, tutor Luna), each with its own output cap. */
export type RoleCalls = { model: string; calls: number; maxOutputTokens: number }[];

type Line = { kind: string; id?: string; http?: string; reserved_usd?: number; cost_usd?: number | null };
const lines = (path: string): Line[] => (existsSync(path) ? readFileSync(path, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

/** Every request line counts; its cost is the measured cost when known, otherwise its reservation. */
export function ledgerTotals(path = OPENAI_USAGE_PATH) {
  const all = lines(path);
  const requests = all.filter((l) => l.kind === "request");
  const measured = new Map(all.filter((l) => l.kind === "usage" && typeof l.cost_usd === "number").map((l) => [l.id, l.cost_usd as number]));
  const committed = requests.reduce((n, r) => n + (measured.get(r.id) ?? r.reserved_usd ?? 0), 0);
  const actual = [...measured.values()].reduce((n, c) => n + c, 0);
  return { requests: requests.length, count_requests: requests.filter((r) => r.http === "COUNT").length, // lines before COUNT existed are GENERATE
    committed_usd: committed, actual_usd: actual, usage_unknown: requests.filter((r) => !measured.has(r.id)).length };
}

/** Live prerequisites; never returns secret values and never touches the network. */
export function openaiPreflight(env: Record<string, string | undefined>, o: { units: string[]; worstCalls: number; maxOutputTokens: number;
  manifestSha: string; approvalPath?: string; usagePath?: string; roles?: RoleCalls; realImage?: boolean }) {
  const reasons: string[] = [];
  const roles0 = (): RoleCalls => o.roles ?? [{ model: env.MENTOR_PRIMARY_MODEL || "gpt-6-luna", calls: o.worstCalls, maxOutputTokens: o.maxOutputTokens }];
  const { approval, reason }: { approval: BudgetApproval | null; reason: string | null } = o.realImage ? loadRealImageApproval(o.approvalPath) : loadOpenAIApproval(o.approvalPath);
  if (reason) reasons.push(reason);
  if (!env.OPENAI_API_KEY) reasons.push("OPENAI_API_KEY tidak ada di environment server lokal");
  if (env.MENTOR_FALLBACK_ENABLED === "true") reasons.push("MENTOR_FALLBACK_ENABLED harus false");
  const t = ledgerTotals(o.usagePath);
  const max = Number(env.EVAL_MAX_CALLS);
  if (approval) {
    // Without roles: one model for every call (legacy). With roles: each role's model needs explicit approved prices.
    const roles: RoleCalls = roles0();
    const unpriced = [...new Set(roles.map((r) => r.model).filter((m) => !pricesFor(approval, m)))];
    if (unpriced.length) reasons.push(`MODEL_NOT_APPROVED: ${unpriced.join(", ")} tidak ada di approval (${(approval.models?.map((m) => m.model) ?? [approval.model]).join(", ")})`);
    if (o.manifestSha !== approval.fixtures_manifest_sha256) reasons.push("APPROVAL_FIXTURE_MISMATCH: approval untuk manifest lain");
    const outside = o.units.filter((u) => !approval.allowed_units.includes(u));
    if (outside.length) reasons.push(`UNIT_NOT_APPROVED: ${outside.join(", ")}`);
    const remaining = approval.max_requests - t.requests;
    const countUsd = approval.input_token_count_usd_per_request;
    if (countUsd === undefined) reasons.push("COUNT_NOT_AUTHORIZED: approval belum memuat input_token_count_usd_per_request (tarif/izin COUNT belum diverifikasi)");
    // EVAL_MAX_CALLS caps generations; each generation is preceded by one COUNT, so HTTP requests = 2 × generations.
    if (!Number.isInteger(max) || max <= 0) reasons.push("EVAL_MAX_CALLS wajib diisi");
    else if (max < o.worstCalls) reasons.push(`EVAL_MAX_CALLS ${max} < worst-case ${o.worstCalls}`);
    else if (2 * max > remaining) reasons.push(`EVAL_MAX_CALLS ${max} butuh ${2 * max} HTTP (COUNT + GENERATE) > sisa request approval ${remaining}`);
    const need = roles.reduce((n, r) => n + r.calls * (reserveUsd(approval, r.maxOutputTokens, pricesFor(approval, r.model) ?? { price_per_1m_input_usd: 0, price_per_1m_output_usd: 0 }) + (countUsd ?? 0)), 0);
    if (t.committed_usd + need > approval.max_cost_usd)
      reasons.push(`biaya worst-case ${need.toFixed(4)} melebihi sisa ${(approval.max_cost_usd - t.committed_usd).toFixed(4)} USD`);
  }
  const worstUsd = approval ? roles0().reduce((n, r) => n + r.calls * (reserveUsd(approval, r.maxOutputTokens, pricesFor(approval, r.model) ?? { price_per_1m_input_usd: 0, price_per_1m_output_usd: 0 })
    + (approval.input_token_count_usd_per_request ?? 0)), 0) : null;
  return { ready: reasons.length === 0, reasons, approval, key_present: Boolean(env.OPENAI_API_KEY), worst_case_calls: o.worstCalls, roles: o.roles ?? null,
    worst_usd: worstUsd === null ? null : Number(worstUsd.toFixed(7)),
    requests_used: t.requests, requests_remaining: approval ? approval.max_requests - t.requests : null,
    committed_usd: Number(t.committed_usd.toFixed(6)), actual_usd: Number(t.actual_usd.toFixed(6)),
    remaining_usd: approval ? Number((approval.max_cost_usd - t.committed_usd).toFixed(6)) : null };
}

/** A refusal from a budget store before any request line is written (REQUESTS, COST or a store-specific reason). */
export class BudgetRefusal extends Error {}
/**
 * Where request/usage lines live. reserve() checks the caps and writes the request line in one step, before the HTTP
 * call (the file store does it synchronously, no await in between; a DB store does it in one locked transaction).
 * usage() is best-effort: a missing usage line keeps the reservation counted.
 */
export type BudgetStore = {
  reserve(r: { line: Record<string, unknown> & { id: string; http: "COUNT" | "GENERATE" }; needRequests: number; needUsd: number }): void | Promise<void>;
  usage(line: Record<string, unknown> & { id: string }): void | Promise<void>;
};
/** The shared append-only JSONL ledger (evals, local app permit). `beforeRequest` = extra synchronous check, may throw. */
export const fileStore = (path: string, a: Pick<OpenAIApproval, "max_requests" | "max_cost_usd">, beforeRequest?: (http: "COUNT" | "GENERATE") => void): BudgetStore => ({
  reserve({ line, needRequests, needUsd }) {
    const t = ledgerTotals(path);
    if (t.requests + needRequests > a.max_requests) throw new BudgetRefusal("REQUESTS");
    if (t.committed_usd + needUsd > a.max_cost_usd) throw new BudgetRefusal("COST");
    beforeRequest?.(line.http);
    appendFileSync(path, JSON.stringify(line) + "\n"); // a failed write throws: the request is not sent
  },
  usage(line) {
    try {
      appendFileSync(path, JSON.stringify(line) + "\n");
    } catch {
      // the request line already reserved its cost; a missing usage line keeps that reservation counted
    }
  },
});

/** Wraps the real provider. Refusals before sending throw QUOTA_OR_BILLING (runners halt on it) and write nothing. */
export function budgetedProvider(inner: Provider, o: { approval: BudgetApproval; count: InputCounter; usagePath?: string; runId: string; runner: string;
  unit: () => string; maxCalls: number; now?: () => number;
  /** Extra synchronous limit check right before each request line of the file ledger (COUNT and GENERATE); throw to refuse. */
  beforeRequest?: (http: "COUNT" | "GENERATE") => void;
  /** Another ledger (hosted preview: Postgres). Default: the file ledger at usagePath. */
  store?: BudgetStore }) {
  const a = o.approval;
  const now = o.now ?? Date.now;
  const store = o.store ?? fileStore(o.usagePath ?? OPENAI_USAGE_PATH, { max_requests: "max_requests" in a ? a.max_requests : 0, max_cost_usd: a.max_cost_usd }, o.beforeRequest);
  let sent = 0;
  let counts = 0;
  const refuse = (why: string): never => { throw new ProviderError("QUOTA_OR_BILLING", `${why}; request tidak dikirim.`); };
  /** Request line reserved before its HTTP request; a refusal or failed write throws, so the request is not sent. */
  const logRequest = async (http: "COUNT" | "GENERATE", req: { model: string; image?: unknown }, extra: Record<string, unknown> & { reserved_usd: number },
    need: { requests: number; usd: number }, refusal: (code: string) => string) => {
    const id = randomUUID();
    try {
      await store.reserve({ line: { kind: "request", id, http, at: new Date(now()).toISOString(), run_id: o.runId, runner: o.runner,
        unit: o.unit(), model: req.model, image: Boolean(req.image), ...extra }, needRequests: need.requests, needUsd: need.usd });
    } catch (e) {
      if (e instanceof BudgetRefusal) refuse(refusal(e.message));
      throw e;
    }
    return id;
  };
  const logUsage = (id: string, http: "COUNT" | "GENERATE", fields: Record<string, unknown>) =>
    Promise.resolve(store.usage({ kind: "usage", id, http, at: new Date(now()).toISOString(), ...fields })).catch(() => {});
  /** Official COUNT with its own ledger line; `withGenerate` also requires room and worst cost for the generation after it. */
  const countInput = async (req: Parameters<Provider>[0], withGenerate: boolean) => {
    const prices = pricesFor(a, req.model) ?? refuse(`model ${req.model} tidak ada di approval`);
    if (withGenerate && sent >= o.maxCalls) refuse("batas call run tercapai");
    const countUsd = a.input_token_count_usd_per_request ?? refuse("COUNT input token belum diotorisasi di approval (tarif/izin belum diverifikasi)");
    // COUNT: official exact input tokens of the same payload generation will send. No estimate fallback.
    const what = withGenerate ? "COUNT + GENERATE" : "COUNT";
    const countId = await logRequest("COUNT", req, { reserved_usd: countUsd },
      { requests: withGenerate ? 2 : 1, usd: countUsd + (withGenerate ? reserveUsd(a, req.maxOutputTokens, prices) : 0) },
      (code) => code === "REQUESTS" ? `sisa request approval OpenAI tidak cukup untuk ${what}`
        : code === "COST" ? `sisa biaya approval OpenAI tidak cukup untuk ${withGenerate ? "COUNT + GENERATE terburuk" : "COUNT"}` : `budget menolak (${code})`);
    counts++;
    const countCost = countUsd === 0 ? 0 : null; // only an approval stating COUNT is free settles at 0; otherwise price unknown: reservation kept
    try {
      const n = await o.count(req, req.timeoutMs);
      await logUsage(countId, "COUNT", { outcome: "OK", input_tokens: n, cost_usd: countCost });
      return n;
    } catch (e) {
      const pe = e instanceof ProviderError ? e : new ProviderError("UNKNOWN", String(e));
      await logUsage(countId, "COUNT", { outcome: pe.cls, http_status: pe.httpStatus, cost_usd: countCost });
      throw new ProviderError(pe.cls, `COUNT gagal${withGenerate ? ", generation tidak dikirim" : ""}: ${pe.message}`, pe.httpStatus, pe.diag);
    }
  };
  const provider: Provider = async (req) => {
    const t0 = now();
    const counted = await countInput(req, true);
    if (counted > a.worst_input_tokens_per_request) refuse(`input ${counted} token (hitungan resmi) > plafon approval ${a.worst_input_tokens_per_request}`);
    const prices = pricesFor(a, req.model)!; // countInput refused unapproved models; repairs/tutor priced by their own model
    const reserved = costUsd(prices, counted, req.maxOutputTokens)!;
    const timeoutMs = req.timeoutMs - (now() - t0); // COUNT time comes out of the same call deadline
    if (timeoutMs <= 0) throw new ProviderError("PROVIDER_DEADLINE", "COUNT menghabiskan sisa waktu call; generation tidak dikirim");

    const id = await logRequest("GENERATE", req, { max_output_tokens: req.maxOutputTokens, counted_input_tokens: counted, reserved_usd: reserved },
      { requests: 1, usd: reserved },
      (code) => code === "REQUESTS" ? "batas request approval OpenAI tercapai" : code === "COST" ? "batas biaya approval OpenAI tercapai" : `budget menolak (${code})`);
    sent++;
    const usage = (d: { model: string | null; interaction_status: string | null; http_status: number | null; input_tokens: number | null;
      output_tokens: number | null; thought_tokens: number | null } | null, outcome: string) =>
      logUsage(id, "GENERATE", { outcome, model_resolved: d?.model ?? null, status: d?.interaction_status ?? null, http_status: d?.http_status ?? null,
        input_tokens: d?.input_tokens ?? null, output_tokens: d?.output_tokens ?? null, reasoning_tokens: d?.thought_tokens ?? null,
        input_matches_count: d?.input_tokens == null ? null : d.input_tokens === counted,
        cost_usd: costUsd(prices, d?.input_tokens ?? null, d?.output_tokens ?? null) }); // output_tokens already include reasoning
    try {
      const r = await inner({ ...req, timeoutMs });
      await usage(r.diag ?? null, "OK");
      return r;
    } catch (e) {
      await usage(e instanceof ProviderError ? e.diag : null, e instanceof ProviderError ? e.cls : "UNKNOWN");
      throw e;
    }
  };
  /** sent = GENERATE requests (run cap); http = every HTTP request this run made (COUNT + GENERATE). */
  /** Diagnostic: one official COUNT, never followed by a generation. */
  const countOnly = (req: Parameters<Provider>[0]) => countInput(req, false);
  return { provider, countOnly, sent: () => sent, http: () => sent + counts };
}

import type { SupabaseClient } from "@supabase/supabase-js";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { budgetedProvider, BudgetRefusal, loadBetaApproval, pricesFor, reserveUsd, type BetaApproval, type BudgetStore } from "../../../evals/openai-budget";
import { MentorError } from "../contracts/errors";
import { OBSERVER_MAX_OUTPUT } from "../image-turn";
import type { NewsSearch } from "../news";
import { openaiInputCounter, openaiProvider } from "../providers/openai";
import { FLOW_GENERATIONS, modelGuard, type Attempt, type Flow, type LiveAccess, type LivePermit } from "./local-live";
import { productionTarget } from "./production-target";
import { deepseekGate } from "../providers/deepseek";
import { BETA_TERMS_VERSION } from "../contracts/pilot";

// Package A invited beta (docs/phases/BETA-A.md): its own permit behind MENTOR_BETA_ACCESS=on, per-account action quotas and
// a monthly ceiling over OpenAI and Brave, all checked atomically by mentor_beta_reserve together with the turn's attempt
// token and lease (a worker whose turn was taken over is refused). No approval file = no beta spending; no number defaults.
export const BETA_APPROVAL_PATH = "evals/openai-approval-beta.json";
export type Kind = "TEXT" | "IMAGE" | "SEARCH";
export const kindOf = (flow: Flow): Kind => (flow === "IMAGE" ? "IMAGE" : "TEXT"); // observer/tutor/repair are one action
type Quota = { day: number; month: number };
type State = { member: boolean; consented_at: string | null; terms_version?: string | null; consented_before?: boolean; enabled: boolean; ends_at: string | null; ceiling_usd: number | null;
  month_spend: number; account_month_usd: number; actions: Record<Kind, Quota>; uncertain: number };
const REFUSAL: Record<string, string> = {
  DISABLED: "AI beta sedang dimatikan atau sudah berakhir.", MEMBER: "Akun ini belum punya slot beta Luna AI.",
  CONSENT: "Setujui ketentuan penggunaan AI sebelum mengirim konteks.", CEILING_UNSET: "Batas biaya bulanan beta belum ditetapkan.",
  CEILING: "Batas biaya AI bulan ini sudah tercapai untuk semua akun.", ACCOUNT_COST: "Batas biaya AI akunmu bulan ini sudah tercapai.",
  QUOTA_DAY: "Jatah harian untuk jenis permintaan ini sudah habis.", QUOTA_MONTH: "Jatah bulanan untuk jenis permintaan ini sudah habis.",
};
const STALE_TERMS = "Ketentuan sudah diperbarui. Muat ulang halaman, baca ketentuan terbaru, lalu setujui lagi.";
function refuse(message: string): never { throw new MentorError("FEATURE_UNAVAILABLE", message); }
/**
 * Which news search a turn may use. Beta: only through its ledgered wrapper (MENTOR_BETA_NEWS_ENABLED). The old Production
 * path never searches (its Brave calls were unledgered); local and preview keep the old switch.
 */
export function pickNewsSearch(live: LivePermit | null, env: Record<string, string | undefined>, userId: string, attempt: Attempt,
  brave: (key: string) => NewsSearch): NewsSearch | null {
  const key = env.BRAVE_SEARCH_API_KEY;
  if (!key) return null;
  if (live?.scope === "beta") return env.MENTOR_BETA_NEWS_ENABLED === "on" && live.search ? live.search(userId, attempt, brave(key)) : null;
  if (live?.scope === "production") return null;
  return env.MENTOR_NEWS_SEARCH_ENABLED === "on" ? brave(key) : null;
}
/**
 * D-103 self-enrolment with the user's OWN session client (role authenticated): the database takes the account from auth.uid()
 * and the switch, the 7-slot cap and the lock live there. Never the service-role client. Errors read as CLOSED (no access).
 */
export async function selfEnroll(session: SupabaseClient): Promise<string> {
  const { data, error } = await session.rpc("mentor_beta_self_enroll");
  return error ? "CLOSED" : String(data);
}
const ENROL_TEXT: Record<string, string> = {
  FULL: "Beta Luna AI sedang penuh (7 akun aktif). Akunmu sudah terdaftar, tetapi belum mendapat akses AI; belum ada jadwal kapan slot tersedia.",
  PAUSED: "Akses beta akunmu sedang dijeda oleh admin.",
};
/** A refused enrolment explains itself instead of the generic member refusal; access is never widened here. */
export const withEnrolment = (enrol: string, access: LiveAccess): LiveAccess =>
  ENROL_TEXT[enrol] && !access.flows.length && !access.consentRequired ? { ...access, reason: ENROL_TEXT[enrol] } : access;

export const limitsOf = (a: BetaApproval) => ({ ...a.quotas, account_month_usd: a.account_month_usd, month_usd: a.max_cost_usd });

export function betaLive(env: Record<string, string | undefined>, db: SupabaseClient, o: { approvalPath?: string } = {}): LivePermit | null {
  const target = productionTarget(env);
  if (env.MENTOR_BETA_ACCESS !== "on" || !target || !env.OPENAI_API_KEY || env.MENTOR_TEST_PROVIDER === "1" || env.MENTOR_FALLBACK_ENABLED === "true") return null;
  const key = env.OPENAI_API_KEY;
  const approval = () => {
    // Activation prerequisite: the old path's news (unledgered Brave) must be off, here and for any rollback deployment.
    if (env.MENTOR_NEWS_SEARCH_ENABLED === "on") refuse("Berita jalur lama masih aktif; AI beta tidak dijalankan.");
    const { approval: a } = loadBetaApproval(o.approvalPath ?? BETA_APPROVAL_PATH);
    return a ?? refuse("Persetujuan AI beta belum tersedia.");
  };
  const state = async (userId: string): Promise<State> => {
    const { data, error } = await db.rpc("mentor_beta_state", { p_user: userId });
    if (error || !data) refuse("Status AI beta tidak dapat dibaca.");
    if (!data.enabled) refuse(REFUSAL.DISABLED);
    if (!data.member) refuse(REFUSAL.MEMBER);
    if (data.ceiling_usd === null) refuse(REFUSAL.CEILING_UNSET);
    return data;
  };
  const worstUsd = (a: BetaApproval, flow: Flow) => {
    const primary = env.MENTOR_PRIMARY_MODEL || "gpt-6-luna", observer = env.MENTOR_OBSERVER_MODEL || primary;
    if (primary !== a.model || observer !== a.observer_model) refuse("Profil model beta tidak cocok dengan persetujuan.");
    if ((env.MENTOR_MAX_OUTPUT_TOKENS ? Number(env.MENTOR_MAX_OUTPUT_TOKENS) : 2400) !== 2400) refuse("Batas output beta tidak cocok dengan profil yang disetujui.");
    const roles = flow === "IMAGE" ? [[observer, OBSERVER_MAX_OUTPUT], [observer, OBSERVER_MAX_OUTPUT], [primary, 2400]] as const : [[primary, 2400], [primary, 2400]] as const;
    return roles.reduce((n, [model, out]) => {
      const prices = pricesFor(a, model);
      if (!prices || a.input_token_count_usd_per_request === undefined) refuse("Model atau tarif beta belum disetujui.");
      return n + reserveUsd(a, out, prices) + a.input_token_count_usd_per_request;
    }, 0);
  };
  const room = (a: BetaApproval, s: State, kind: Kind, need: number) => {
    if (!s.consented_at) refuse(REFUSAL.CONSENT);
    const q = a.quotas[kind], used = s.actions[kind];
    const left = { day: Math.max(0, q.day - used.day), month: Math.max(0, q.month - used.month) };
    if (!left.day) refuse(REFUSAL.QUOTA_DAY);
    if (!left.month) refuse(REFUSAL.QUOTA_MONTH);
    if (Math.min(a.max_cost_usd, s.ceiling_usd!) - s.month_spend < need) refuse(REFUSAL.CEILING);
    if (a.account_month_usd - s.account_month_usd < need) refuse(REFUSAL.ACCOUNT_COST);
    return left;
  };
  const flowAllowed = (flow: Flow) => {
    if (flow === "TEXT" || flow === "CHART") deepseekGate(env); // D-103: tutor-text provider choice; OpenAI unless DeepSeek is chosen
    if (flow === "CHART") {
      if (env.MENTOR_HISTORICAL_PRODUCTION_ENABLED !== "true") refuse("Analisis chart historis belum diaktifkan.");
      readFileSync("fixtures/ta2/weth-usdc-uniswap-v2-20260512/manifest.json"); // reviewed source present (hash bound by the approval)
    }
    if (["IMAGE", "CONFIRM"].includes(flow) && env.MENTOR_IMAGE_ENABLED !== "true") refuse("Analisis gambar belum diaktifkan.");
  };
  /** The worker's identity for every reservation: the claimed turn and its attempt token (set by runTurn after the claim). */
  const reserveRpc = async (userId: string, attempt: Attempt | undefined, kind: Kind, a: BetaApproval,
    line: { id: string; http: string; unit: string; model: string; reserved_usd: number } & Record<string, unknown>, needUsd: number, provider: string) => {
    if (!attempt?.turnId || !attempt.attemptToken) throw new BudgetRefusal("STALE_ATTEMPT");
    const { data, error } = await db.rpc("mentor_beta_reserve", { p_owner: userId, p_turn: attempt.turnId, p_attempt_token: attempt.attemptToken,
      p_kind: kind, p_id: line.id, p_http: line.http, p_provider: provider, p_unit: line.unit, p_model: line.model, p_reserved: line.reserved_usd,
      p_need_usd: needUsd, p_limits: limitsOf(a), p_detail: line });
    if (error || data !== "OK") throw new BudgetRefusal(error ? "UNAVAILABLE" : String(data));
  };
  const usage = async (line: { id: string; outcome?: unknown; cost_usd?: unknown } & Record<string, unknown>) => {
    const { error } = await db.rpc("mentor_ai_record_usage", { p_id: line.id, p_outcome: String(line.outcome ?? "UNKNOWN"),
      p_cost: typeof line.cost_usd === "number" ? line.cost_usd : null, p_detail: line });
    if (error) throw new Error("Pemakaian AI belum tercatat; reservasi tetap dihitung.");
  };
  return {
    scope: "beta", origin: target.origin,
    async access(userId) {
      const out: LiveAccess = { flows: [], conversationId: null, reason: null, production: true, beta: true };
      try {
        const a = approval(), s = await state(userId);
        out.expiresAt = s.ends_at ?? undefined;
        // D-103: the database requires the version this build shows, or nobody can agree (fail closed on a mismatch).
        if (s.terms_version !== BETA_TERMS_VERSION) return { ...out, reason: "Versi ketentuan server belum cocok dengan database; AI ditahan sampai pengelola memperbaikinya." };
        if (!s.consented_at) return { ...out, consentRequired: true, termsVersion: BETA_TERMS_VERSION, ...(s.consented_before ? { reconsent: true } : {}) };
        out.actions = { TEXT: 0, IMAGE: 0, SEARCH: 0 };
        for (const kind of ["TEXT", "IMAGE", "SEARCH"] as const) {
          try { out.actions[kind] = room(a, s, kind, kind === "SEARCH" ? a.brave_usd_per_search : worstUsd(a, kind === "IMAGE" ? "IMAGE" : "TEXT")).day; }
          catch (e) { if (!(e instanceof MentorError)) throw e; out.reason ??= e.message; }
        }
        for (const flow of ["TEXT", "CHART", "IMAGE", "CONFIRM"] as const) {
          try { flowAllowed(flow); room(a, s, kindOf(flow), worstUsd(a, flow)); out.flows.push(flow); }
          catch (e) { if (!(e instanceof MentorError)) throw e; out.reason ??= e.message; }
        }
      } catch (e) { if (!(e instanceof MentorError)) throw e; out.reason = e.message; }
      return out;
    },
    async consent(userId, termsVersion) {
      approval();
      // The version the page showed: an older page cannot agree to newer terms (STALE → reload).
      if (termsVersion !== BETA_TERMS_VERSION) throw new MentorError("CONTEXT_CHANGED", STALE_TERMS);
      const { data, error } = await db.rpc("mentor_beta_consent", { p_owner: userId, p_terms: termsVersion });
      if (error || data !== "OK") throw new MentorError(data === "STALE" ? "CONTEXT_CHANGED" : "FEATURE_UNAVAILABLE", data === "MEMBER" ? REFUSAL.MEMBER : data === "STALE" ? STALE_TERMS : "Persetujuan penggunaan AI tidak dapat disimpan.");
    },
    async provider(userId, conversationId, flow, image, attempt) {
      const a = approval();
      flowAllowed(flow);
      if (flow === "CHART" && createHash("sha256").update(readFileSync("fixtures/ta2/weth-usdc-uniswap-v2-20260512/manifest.json")).digest("hex") !== a.fixtures_manifest_sha256)
        refuse("Sumber chart tidak cocok dengan persetujuan beta.");
      if (["IMAGE", "CONFIRM"].includes(flow) && (!image || !/^[a-f0-9]{64}$/.test(image.sha256))) refuse("Gambar milik percakapan ini tidak tersedia.");
      const kind = kindOf(flow);
      room(a, await state(userId), kind, worstUsd(a, flow)); // early refusal before claim; every reservation re-checks atomically
      const store: BudgetStore = {
        reserve: ({ line, needUsd }) => reserveRpc(userId, attempt, kind, a, line as never, needUsd, "openai"),
        usage: (line) => usage(line),
      };
      return budgetedProvider(modelGuard(openaiProvider(key)), { approval: a, count: openaiInputCounter(key),
        runId: conversationId, runner: "beta", unit: () => `BETA-${kind}#1`, maxCalls: FLOW_GENERATIONS[flow], store }).provider;
    },
    /** Brave through the same ledger: reserved before the HTTP, settled at the approved price when Brave answered; a failure
     * (no proof of the charge either way) keeps the reservation. A cached result never reaches this. */
    search(userId, attempt, inner: NewsSearch): NewsSearch {
      return async (query, freshness) => {
        const a = approval();
        const id = randomUUID(), price = a.brave_usd_per_search;
        try {
          await reserveRpc(userId, attempt, "SEARCH", a, { id, http: "SEARCH", unit: "BETA-SEARCH#1", model: "brave-web-search", reserved_usd: price,
            kind: "request", at: new Date().toISOString(), runner: "beta" }, price, "brave");
        } catch (e) {
          if (e instanceof BudgetRefusal) refuse(REFUSAL[e.message] ?? `Pencarian berita ditolak (${e.message}).`);
          throw e;
        }
        try {
          const out = await inner(query, freshness);
          await usage({ id, kind: "usage", http: "SEARCH", outcome: "OK", cost_usd: price, result_count: out.length }).catch(() => {});
          return out;
        } catch (e) {
          await usage({ id, kind: "usage", http: "SEARCH", outcome: "FAILED", cost_usd: null }).catch(() => {});
          throw e;
        }
      };
    },
  };
}

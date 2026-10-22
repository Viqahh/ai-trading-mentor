import type { SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { budgetedProvider, BudgetRefusal, loadProductionApproval, pricesFor, reserveUsd, type BudgetStore } from "../../../evals/openai-budget";
import { MentorError } from "../contracts/errors";
import { OBSERVER_MAX_OUTPUT } from "../image-turn";
import { openaiInputCounter, openaiProvider } from "../providers/openai";
import { FLOW_GENERATIONS, modelGuard, type Flow, type LiveAccess, type LivePermit } from "./local-live";
import { productionTarget } from "./production-target";

export const PRODUCTION_APPROVAL_PATH = "evals/openai-approval-production.json";
type State = { enabled: boolean; consented_at: string | null; expires_at: string; phase: "smoke" | "owner";
  max_http: number; max_generations: number; max_usd: number; http: number; generations: number; committed: number;
  smoke_http: number; smoke_committed: number };
function refuse(message: string): never { throw new MentorError("FEATURE_UNAVAILABLE", message); }

/** Owner-only Production. Preview grants, bare keys and a caller-provided identity cannot activate it. */
export function productionLive(env: Record<string, string | undefined>, db: SupabaseClient,
  o: { approvalPath?: string } = {}): LivePermit | null {
  const target = productionTarget(env);
  if (!target || env.MENTOR_PRODUCTION_LIVE !== "on" || !env.OPENAI_API_KEY
    || env.MENTOR_TEST_PROVIDER === "1" || env.MENTOR_FALLBACK_ENABLED === "true") return null;
  const key = env.OPENAI_API_KEY;
  const state = async (userId: string): Promise<State> => {
    if (userId !== target.ownerId) refuse("AI Production hanya tersedia untuk akun owner yang diizinkan.");
    const { data, error } = await db.rpc("mentor_production_state", { p_owner: userId });
    if (error || !data || data.enabled !== true || !["smoke", "owner"].includes(data.phase))
      refuse("AI Production belum aktif, telah kedaluwarsa, atau sedang dimatikan.");
    return data;
  };
  const room = async (userId: string, flow: Flow, displayState?: State) => {
    const s = displayState ?? await state(userId);
    if (!s.consented_at) refuse("Setujui ketentuan penggunaan AI sebelum mengirim konteks.");
    const { approval: a } = loadProductionApproval(o.approvalPath ?? PRODUCTION_APPROVAL_PATH);
    if (!a || !a.allowed_units.includes(`OWNER-PRODUCTION-${flow}#1`)) refuse("Persetujuan AI Production untuk alur ini belum tersedia.");
    if (flow === "CHART" && createHash("sha256").update(readFileSync("fixtures/ta2/weth-usdc-uniswap-v2-20260512/manifest.json")).digest("hex") !== a.fixtures_manifest_sha256)
      refuse("Sumber chart tidak cocok dengan persetujuan Production.");
    if (flow === "CHART" && env.MENTOR_HISTORICAL_PRODUCTION_ENABLED !== "true") refuse("Analisis chart historis belum diaktifkan.");
    if (["IMAGE", "CONFIRM"].includes(flow) && env.MENTOR_IMAGE_ENABLED !== "true") refuse("Analisis gambar belum diaktifkan.");
    const primary = env.MENTOR_PRIMARY_MODEL || "gpt-6-luna", observer = env.MENTOR_OBSERVER_MODEL || primary;
    if (primary !== a.model || observer !== a.observer_model) refuse("Profil model Production tidak cocok dengan persetujuan.");
    const cap = env.MENTOR_MAX_OUTPUT_TOKENS ? Number(env.MENTOR_MAX_OUTPUT_TOKENS) : 2400;
    if (cap !== 2400) refuse("Batas output Production tidak cocok dengan profil yang disetujui.");
    const roles = flow === "IMAGE" ? [[observer, OBSERVER_MAX_OUTPUT], [observer, OBSERVER_MAX_OUTPUT], [primary, cap]] as const
      : [[primary, cap], [primary, cap]] as const;
    let need = 0;
    for (const [model, output] of roles) {
      const prices = pricesFor(a, model);
      if (!prices || a.input_token_count_usd_per_request === undefined) refuse("Model atau tarif Production belum disetujui.");
      need += reserveUsd(a, output, prices) + a.input_token_count_usd_per_request;
    }
    const left = { http: Math.max(0, Math.min(a.max_requests, s.max_http) - s.http),
      generations: Math.max(0, Math.min(a.max_generations, s.max_generations) - s.generations),
      usd: Math.max(0, Math.min(a.max_cost_usd, s.max_usd) - s.committed) };
    if (s.phase === "smoke") {
      left.http = Math.min(left.http, Math.max(0, a.smoke_max_requests - s.smoke_http));
      left.usd = Math.min(left.usd, Math.max(0, a.smoke_max_cost_usd - s.smoke_committed));
    }
    if (left.usd < need)
      refuse(`Sisa anggaran biaya AI tidak cukup${flow === "IMAGE" ? " untuk analisis gambar baru" : " untuk permintaan ini"}. Ganti percakapan tidak menambah jatah.`);
    if (left.http < 2 * FLOW_GENERATIONS[flow] || left.generations < FLOW_GENERATIONS[flow])
      refuse("Sisa jatah AI tidak cukup. Ganti percakapan tidak menambah jatah.");
    return { a, s, left };
  };
  return {
    scope: "production", origin: target.origin,
    async access(userId) {
      const out: LiveAccess = { flows: [], conversationId: null, reason: null, production: true };
      try {
        const s = await state(userId);
        out.expiresAt = s.expires_at;
        if (!s.consented_at) return { ...out, consentRequired: true };
        for (const flow of ["TEXT", "CHART", "IMAGE", "CONFIRM"] as const) {
          try { const r = await room(userId, flow, s); out.flows.push(flow); out.left = r.left; }
          catch (e) { if (!(e instanceof MentorError)) throw e; out.reason ??= e.message; }
        }
      } catch (e) { if (!(e instanceof MentorError)) throw e; out.reason = e.message; }
      return out;
    },
    async consent(userId) {
      await state(userId);
      const { error } = await db.from("mentor_ai_scopes").update({ consented_at: new Date().toISOString() })
        .eq("prefix", "OWNER-PRODUCTION").eq("production_owner_id", userId).is("consented_at", null);
      if (error) throw new Error("Persetujuan penggunaan AI tidak dapat disimpan.");
    },
    async provider(userId, conversationId, flow, image) {
      const { a, s } = await room(userId, flow);
      if (["IMAGE", "CONFIRM"].includes(flow) && (!image || !/^[a-f0-9]{64}$/.test(image.sha256)))
        refuse("Gambar milik percakapan ini tidak tersedia.");
      const store: BudgetStore = {
        async reserve({ line, needRequests, needUsd }) {
          const { data, error } = await db.rpc("mentor_production_reserve", { p_owner: userId, p_id: line.id, p_http: line.http,
            p_unit: line.unit, p_run_id: conversationId, p_phase: s.phase, p_model: line.model, p_reserved: line.reserved_usd,
            p_need_requests: needRequests, p_need_usd: needUsd, p_max_requests: a.max_requests, p_max_generations: a.max_generations,
            p_max_cost: a.max_cost_usd, p_smoke_requests: a.smoke_max_requests, p_smoke_cost: a.smoke_max_cost_usd, p_detail: line });
          if (error || data !== "OK") throw new BudgetRefusal(error ? "UNAVAILABLE" : String(data));
        },
        async usage(line) {
          const { error } = await db.rpc("mentor_ai_record_usage", { p_id: line.id, p_outcome: String(line.outcome ?? "UNKNOWN"),
            p_cost: typeof line.cost_usd === "number" ? line.cost_usd : null, p_detail: line });
          if (error) throw new Error("Pemakaian AI belum tercatat; reservasi tetap dihitung.");
        },
      };
      return budgetedProvider(modelGuard(openaiProvider(key)), { approval: a, count: openaiInputCounter(key),
        runId: conversationId, runner: s.phase === "smoke" ? "production-smoke" : "production", unit: () => `OWNER-PRODUCTION-${flow}#1`,
        maxCalls: FLOW_GENERATIONS[flow], store }).provider;
    },
  };
}

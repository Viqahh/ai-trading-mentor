// Local real-OpenAI permit for the app (D-61 app smoke, then owner trial). Server-only. Active only when the process sets
// MENTOR_LOCAL_LIVE=smoke|owner outside production, on origin http://127.0.0.1:3000, for one dev account. Every call goes
// through the eval budget (official COUNT, per-model prices, ledger line before HTTP) of evals/openai-approval-app-local.json
// on the shared append-only ledger, so limits survive restarts and hot reloads. Each scope is bound to the first
// conversation that used it. Refusals happen before claim/quota/HTTP. Nothing here applies to the test provider.
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { MentorError } from "../contracts/errors";
import { ProviderError, type Provider } from "../providers/gemini";
import { openaiInputCounter, openaiProvider } from "../providers/openai";
import { OBSERVER_MAX_OUTPUT } from "../image-turn";
import { processImage } from "../context/image";
import { budgetedProvider, ledgerTotals, loadOpenAIApproval, OPENAI_USAGE_PATH, pricesFor, reserveUsd } from "../../../evals/openai-budget";

export const APP_APPROVAL_PATH = "evals/openai-approval-app-local.json";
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

export type LivePermit = { scope: keyof typeof PREFIX;
  provider: (userId: string, conversationId: string, flow: Flow, image: { sha256: string } | null) => Promise<Provider> };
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

export function localLive(env: Record<string, string | undefined> = process.env, o: { approvalPath?: string; usagePath?: string } = {}): LivePermit | null {
  const scope = env.MENTOR_LOCAL_LIVE as keyof typeof PREFIX | undefined;
  if (!scope || !(scope in PREFIX) || env.NODE_ENV === "production" || env.MENTOR_TEST_PROVIDER === "1" || env.MENTOR_APP_ORIGIN !== LOCAL_ORIGIN
    || !env.OPENAI_API_KEY || !env.MENTOR_LOCAL_LIVE_USER || env.MENTOR_FALLBACK_ENABLED === "true") return null;
  const approvalPath = o.approvalPath ?? APP_APPROVAL_PATH;
  const usagePath = o.usagePath ?? OPENAI_USAGE_PATH;
  const prefix = PREFIX[scope];
  const key = env.OPENAI_API_KEY;
  return {
    scope,
    async provider(userId, conversationId, flow, image) {
      if (userId !== env.MENTOR_LOCAL_LIVE_USER) refuse("Uji AI nyata lokal hanya untuk akun dev owner.");
      if (flow !== "TEXT" && image?.sha256 !== await allowedImageSha256())
        refuse("Uji AI nyata lokal hanya untuk gambar sintetis fixtures/ta3/clear.png; gambar lain tidak dikirim ke OpenAI.");
      const { approval, reason } = loadOpenAIApproval(approvalPath);
      if (!approval) return refuse(`Uji AI nyata lokal belum disetujui (${reason}).`);
      const unit = `${prefix}-${flow}#1`;
      if (!approval.allowed_units.includes(unit)) refuse(`Uji AI nyata untuk ${unit} tidak (lagi) diizinkan.`);
      // Scope state from the shared ledger: every HTTP (COUNT and GENERATE, failed or not) counts; read again per request.
      const used = () => {
        const lines = existsSync(usagePath) ? readFileSync(usagePath, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
        const mine = lines.filter((l) => l.kind === "request" && typeof l.unit === "string" && l.unit.startsWith(`${prefix}-`));
        if (mine.length && mine[0].run_id !== conversationId) refuse("Uji AI nyata ini terikat ke percakapan uji lain. Buka percakapan itu atau hentikan uji.");
        return { http: mine.length, unitHttp: mine.filter((l) => l.unit === unit).length, gens: mine.filter((l) => l.http === "GENERATE").length };
      };
      const worst = FLOW_GENERATIONS[flow];
      const u = used();
      if (u.unitHttp + 2 * worst > FLOW_HTTP[flow] || u.http + 2 * worst > SCOPE_HTTP || u.gens + worst > SCOPE_GENERATIONS)
        refuse("Jatah uji AI nyata untuk alur ini sudah habis. App tidak beralih ke provider tiruan.");
      // Worst reservation of this flow at the approved input ceiling (observer may take 2 calls in an image attempt).
      const luna = env.MENTOR_PRIMARY_MODEL ?? "", sol = env.MENTOR_OBSERVER_MODEL ?? luna;
      const calls = flow === "IMAGE" ? [[sol, OBSERVER_MAX_OUTPUT], [sol, OBSERVER_MAX_OUTPUT], [luna, Number(env.MENTOR_MAX_OUTPUT_TOKENS) || 2400]]
        : Array(worst).fill([luna, Number(env.MENTOR_MAX_OUTPUT_TOKENS) || 2400]);
      const prices = calls.map(([m]) => pricesFor(approval, m as string));
      if (prices.some((p) => !p)) refuse("Model uji AI nyata tidak ada di approval.");
      const need = calls.reduce((n, [, cap], i) => n + reserveUsd(approval, cap as number, prices[i]!) + (approval.input_token_count_usd_per_request ?? Infinity), 0);
      const t = ledgerTotals(usagePath);
      if (t.requests + 2 * worst > approval.max_requests || t.committed_usd + need > approval.max_cost_usd)
        refuse("Sisa request/biaya uji AI nyata tidak cukup. App tidak beralih ke provider tiruan.");
      // Checked again right before every COUNT/GENERATE line, so a provider built earlier never carries stale authorization.
      const beforeRequest = (http: "COUNT" | "GENERATE") => {
        try {
          const n = used();
          if (n.http + 1 > SCOPE_HTTP || n.unitHttp + 1 > FLOW_HTTP[flow] || (http === "GENERATE" && n.gens + 1 > SCOPE_GENERATIONS)) throw new Error("jatah HTTP uji habis");
        } catch (e) {
          throw new ProviderError("QUOTA_OR_BILLING", `Uji AI nyata lokal: ${(e as Error).message}; request tidak dikirim.`);
        }
      };
      return budgetedProvider(modelGuard(openaiProvider(key)), { approval, count: openaiInputCounter(key), usagePath, runId: conversationId,
        runner: "app-local", unit: () => unit, maxCalls: worst, beforeRequest }).provider;
    },
  };
}

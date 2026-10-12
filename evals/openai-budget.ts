// OpenAI live budget for both eval runners (D-61): one owner approval and one append-only ledger shared by text and
// image runs, so the request and cost caps are totals across processes. Gemini approvals/ledgers are never read here.
// Request path: run cap → per-request input bound (≤ approval ceiling) → approval caps (requests, USD reservation from that
// bound) → ledger line written → HTTP request.
// A ledger write that fails means the request is not sent.
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { ProviderError, type Provider } from "../src/mentor/providers/gemini";
import sharp from "sharp";
import { inputTokenBound, REASONING_EFFORT } from "../src/mentor/providers/openai";

export const OPENAI_APPROVAL_PATH = "evals/openai-approval.json";
export const OPENAI_USAGE_PATH = "evals/openai-usage.jsonl";

/** Written owner approval (paid, synthetic inputs only). The agent records it only from the owner's explicit instruction. */
export const OpenAIApproval = z.object({
  scope: z.literal("OPENAI_SMOKE"),
  provider: z.literal("openai"),
  approved_by: z.string().min(1),
  approved_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  account_tier: z.literal("paid"),
  synthetic_inputs_only: z.literal(true),
  data_terms_decision: z.string().min(20),
  model: z.string().min(1),
  reasoning_effort: z.literal(REASONING_EFFORT),
  fixtures_manifest_sha256: z.string().regex(/^[a-f0-9]{64}$/),
  allowed_units: z.array(z.string().regex(/^[A-Z0-9-]+#\d+$/)).min(1),
  max_requests: z.number().int().positive(),
  max_cost_usd: z.number().positive(),
  price_per_1m_input_usd: z.number().positive(),
  price_per_1m_output_usd: z.number().positive(), // output_tokens already include reasoning tokens
  worst_input_tokens_per_request: z.number().int().positive(), // approved ceiling; each request must prove a bound ≤ this
}).strict();
export type OpenAIApproval = z.infer<typeof OpenAIApproval>;

export function loadOpenAIApproval(path = OPENAI_APPROVAL_PATH): { approval: OpenAIApproval | null; reason: string | null } {
  if (!existsSync(path)) return { approval: null, reason: `NOT_APPROVED: ${path} tidak ada (approval Gemini tidak berlaku)` };
  const p = OpenAIApproval.safeParse(JSON.parse(readFileSync(path, "utf8")));
  return p.success ? { approval: p.data, reason: null }
    : { approval: null, reason: `NOT_APPROVED: ${path} bukan approval OpenAI yang valid (${p.error.issues.map((i) => i.path.join(".") || i.message).join(", ")})` };
}

/** Billed cost; reasoning is part of output_tokens and is not added again. null when usage is unknown. */
export const costUsd = (a: Pick<OpenAIApproval, "price_per_1m_input_usd" | "price_per_1m_output_usd">, input: number | null, output: number | null) =>
  input === null || output === null ? null : (input * a.price_per_1m_input_usd + output * a.price_per_1m_output_usd) / 1e6;
/** Worst-case reservation at the approved input ceiling plus the full output cap (preflight; per request see budgetedProvider). */
export const reserveUsd = (a: OpenAIApproval, maxOutputTokens: number) => costUsd(a, a.worst_input_tokens_per_request, maxOutputTokens)!;

type Line = { kind: string; id?: string; reserved_usd?: number; cost_usd?: number | null };
const lines = (path: string): Line[] => (existsSync(path) ? readFileSync(path, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

/** Every request line counts; its cost is the measured cost when known, otherwise its reservation. */
export function ledgerTotals(path = OPENAI_USAGE_PATH) {
  const all = lines(path);
  const requests = all.filter((l) => l.kind === "request");
  const measured = new Map(all.filter((l) => l.kind === "usage" && typeof l.cost_usd === "number").map((l) => [l.id, l.cost_usd as number]));
  const committed = requests.reduce((n, r) => n + (measured.get(r.id) ?? r.reserved_usd ?? 0), 0);
  const actual = [...measured.values()].reduce((n, c) => n + c, 0);
  return { requests: requests.length, committed_usd: committed, actual_usd: actual, usage_unknown: requests.filter((r) => !measured.has(r.id)).length };
}

/** Live prerequisites; never returns secret values and never touches the network. */
export function openaiPreflight(env: Record<string, string | undefined>, o: { units: string[]; worstCalls: number; maxOutputTokens: number;
  manifestSha: string; approvalPath?: string; usagePath?: string }) {
  const reasons: string[] = [];
  const { approval, reason } = loadOpenAIApproval(o.approvalPath);
  if (reason) reasons.push(reason);
  if (!env.OPENAI_API_KEY) reasons.push("OPENAI_API_KEY tidak ada di environment server lokal");
  if (env.MENTOR_FALLBACK_ENABLED === "true") reasons.push("MENTOR_FALLBACK_ENABLED harus false");
  const t = ledgerTotals(o.usagePath);
  const max = Number(env.EVAL_MAX_CALLS);
  if (approval) {
    if ((env.MENTOR_PRIMARY_MODEL || "gpt-6-luna") !== approval.model) reasons.push(`MODEL_NOT_APPROVED: ${env.MENTOR_PRIMARY_MODEL ?? "(default)"} ≠ ${approval.model}`);
    if (o.manifestSha !== approval.fixtures_manifest_sha256) reasons.push("APPROVAL_FIXTURE_MISMATCH: approval untuk manifest lain");
    const outside = o.units.filter((u) => !approval.allowed_units.includes(u));
    if (outside.length) reasons.push(`UNIT_NOT_APPROVED: ${outside.join(", ")}`);
    const remaining = approval.max_requests - t.requests;
    if (!Number.isInteger(max) || max <= 0) reasons.push("EVAL_MAX_CALLS wajib diisi");
    else if (max < o.worstCalls) reasons.push(`EVAL_MAX_CALLS ${max} < worst-case ${o.worstCalls}`);
    else if (max > remaining) reasons.push(`EVAL_MAX_CALLS ${max} > sisa request approval ${remaining}`);
    const need = o.worstCalls * reserveUsd(approval, o.maxOutputTokens);
    if (t.committed_usd + need > approval.max_cost_usd)
      reasons.push(`biaya worst-case ${need.toFixed(4)} melebihi sisa ${(approval.max_cost_usd - t.committed_usd).toFixed(4)} USD`);
  }
  return { ready: reasons.length === 0, reasons, approval, key_present: Boolean(env.OPENAI_API_KEY), worst_case_calls: o.worstCalls,
    requests_used: t.requests, requests_remaining: approval ? approval.max_requests - t.requests : null,
    committed_usd: Number(t.committed_usd.toFixed(6)), actual_usd: Number(t.actual_usd.toFixed(6)),
    remaining_usd: approval ? Number((approval.max_cost_usd - t.committed_usd).toFixed(6)) : null };
}

/** Wraps the real provider. Refusals before sending throw QUOTA_OR_BILLING (runners halt on it) and write nothing. */
export function budgetedProvider(inner: Provider, o: { approval: OpenAIApproval; usagePath: string; runId: string; runner: string;
  unit: () => string; maxCalls: number; now?: () => number }) {
  const now = o.now ?? Date.now;
  let sent = 0;
  const refuse = (why: string) => { throw new ProviderError("QUOTA_OR_BILLING", `${why}; request tidak dikirim.`); };
  const provider: Provider = async (req) => {
    if (req.model !== o.approval.model) refuse(`model ${req.model} tidak ada di approval`);
    if (sent >= o.maxCalls) refuse("batas call run tercapai");
    // The request must be covered by a computed input bound within the approved ceiling; the reservation uses that bound.
    const dims = req.image ? await sharp(Buffer.from(req.image.data, "base64")).metadata().then((m) => ({ width: m.width ?? 0, height: m.height ?? 0 }), () => null) : "none";
    const bound = inputTokenBound(req, dims);
    if (bound === null) refuse("input gambar tidak tercakup batas token (dimensi tidak terbaca atau > 30.000 patch)");
    if (bound! > o.approval.worst_input_tokens_per_request) refuse(`batas input request ${bound} token > plafon approval ${o.approval.worst_input_tokens_per_request}`);
    const t = ledgerTotals(o.usagePath);
    const reserved = costUsd(o.approval, bound!, req.maxOutputTokens)!;
    if (t.requests >= o.approval.max_requests) refuse("batas request approval OpenAI tercapai");
    if (t.committed_usd + reserved > o.approval.max_cost_usd) refuse("batas biaya approval OpenAI tercapai");
    const id = randomUUID();
    appendFileSync(o.usagePath, JSON.stringify({ kind: "request", id, at: new Date(now()).toISOString(), run_id: o.runId, runner: o.runner,
      unit: o.unit(), model: req.model, max_output_tokens: req.maxOutputTokens, image: Boolean(req.image), input_bound_tokens: bound, reserved_usd: reserved }) + "\n");
    sent++;
    const usage = (d: { model: string | null; interaction_status: string | null; http_status: number | null; input_tokens: number | null;
      output_tokens: number | null; thought_tokens: number | null } | null, outcome: string) => {
      try {
        appendFileSync(o.usagePath, JSON.stringify({ kind: "usage", id, at: new Date(now()).toISOString(), outcome, model_resolved: d?.model ?? null,
          status: d?.interaction_status ?? null, http_status: d?.http_status ?? null, input_tokens: d?.input_tokens ?? null,
          output_tokens: d?.output_tokens ?? null, reasoning_tokens: d?.thought_tokens ?? null,
          input_within_bound: d?.input_tokens == null ? null : d.input_tokens <= bound!, // audit trail for the bound itself
          cost_usd: costUsd(o.approval, d?.input_tokens ?? null, d?.output_tokens ?? null) }) + "\n");
      } catch {
        // the request line already reserved the worst-case cost; a missing usage line keeps that reservation counted
      }
    };
    try {
      const r = await inner(req);
      usage(r.diag ?? null, "OK");
      return r;
    } catch (e) {
      usage(e instanceof ProviderError ? e.diag : null, e instanceof ProviderError ? e.cls : "UNKNOWN");
      throw e;
    }
  };
  return { provider, sent: () => sent };
}

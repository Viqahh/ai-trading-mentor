// D-103 DeepSeek text adapter (api-docs.deepseek.com, read 3 Dec 2026). Same Provider contract as the OpenAI adapter:
// one call = one HTTP request, no retry, fail-closed on anything but a complete, non-empty JSON answer. Text only.
// Status: tested with mocks only; no request has ever been sent to DeepSeek (no key yet).
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { BudgetRefusal, type BudgetStore } from "../../../evals/openai-budget";
import { MentorError } from "../contracts/errors";
import { classifyHttp, ProviderError, type Provider, type ProviderDiag } from "./gemini";

export const DEEPSEEK_BASE = "https://api.deepseek.com"; // OpenAI-compatible: POST /chat/completions, Authorization: Bearer
export const DEEPSEEK_MODELS = ["deepseek-flash", "deepseek-v4-pro"] as const; // the two current models in the docs
export const DEEPSEEK_APPROVAL_PATH = "evals/deepseek-approval.json";

const UNKNOWN: ProviderDiag = { model: null, interaction_status: null, http_status: null, error_codes: null, input_tokens: null,
  output_tokens: null, thought_tokens: null, output_present: null, continuation_token_present: null };

type Usage = { prompt_tokens?: number; completion_tokens?: number; prompt_cache_hit_tokens?: number; prompt_cache_miss_tokens?: number;
  completion_tokens_details?: { reasoning_tokens?: number } };

/**
 * DeepSeek has `json_object` output, not strict `json_schema`: the schema goes into the system prompt (the docs require the
 * word "json" there) and the app's own validators stay the gate. Thinking is turned off: visible JSON only, bounded cost.
 */
export function deepseekProvider(apiKey: string, fetcher: typeof fetch = fetch, base = DEEPSEEK_BASE): Provider {
  return async (req) => {
    if (req.image) throw new ProviderError("INVALID_REQUEST", "DeepSeek dipakai untuk tutor teks saja; gambar tetap memakai provider yang sudah teruji.");
    const signal = AbortSignal.timeout(req.timeoutMs);
    let res: Response;
    try {
      res = await fetcher(`${base}/chat/completions`, { method: "POST", signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model: req.model, stream: false, max_tokens: req.maxOutputTokens, thinking: { type: "disabled" },
          response_format: { type: "json_object" },
          messages: [{ role: "system", content: `${req.system}\n\nBalas hanya dengan satu objek json yang valid sesuai JSON Schema ini:\n${JSON.stringify(req.jsonSchema)}` },
            { role: "user", content: req.input }] }) });
    } catch (e) {
      const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e); // never the key: it is only in the header
      if (signal.aborted || /timeout|abort/i.test(msg)) throw new ProviderError("PROVIDER_DEADLINE", msg);
      throw new ProviderError("TRANSIENT_NETWORK", msg);
    }
    if (!res.ok) {
      const body = await res.json().catch(() => null) as { error?: { message?: string; code?: string } } | null;
      const msg = String(body?.error?.message ?? `HTTP ${res.status}`).slice(0, 300);
      throw new ProviderError(classifyHttp(res.status, msg), msg, res.status, { ...UNKNOWN, http_status: res.status, error_codes: body?.error?.code ? [String(body.error.code)] : null });
    }
    const j = await res.json().catch(() => null) as { model?: string; choices?: { message?: { content?: string }; finish_reason?: string }[]; usage?: Usage } | null;
    const c = j?.choices?.[0], text = c?.message?.content ?? "", u = j?.usage ?? {};
    const diag: ProviderDiag = { ...UNKNOWN, model: j?.model ?? null, interaction_status: c?.finish_reason ?? null, http_status: 200,
      input_tokens: u.prompt_tokens ?? null, output_tokens: u.completion_tokens ?? null, thought_tokens: u.completion_tokens_details?.reasoning_tokens ?? null,
      cached_input_tokens: u.prompt_cache_hit_tokens ?? null, output_present: text.trim().length > 0 };
    // Docs: content may be only spaces even with finish_reason "stop", and "length" may cut it off. Neither is repaired here.
    if (c?.finish_reason !== "stop" || !text.trim())
      throw new ProviderError("INCOMPLETE", `jawaban DeepSeek tidak lengkap (${c?.finish_reason ?? "tanpa finish_reason"}${text.trim() ? "" : ", kosong"})`, 200, diag);
    return { text, inputTokens: diag.input_tokens, outputTokens: diag.output_tokens, thoughtTokens: diag.thought_tokens, diag };
  };
}

/** Owner-approved model and peak prices (USD per 1M tokens). Without this file DeepSeek cannot be switched on. */
export const DeepSeekApproval = z.object({
  provider: z.literal("deepseek"), approved_by: z.string().min(1), approved_at: z.string().min(1),
  model: z.enum(DEEPSEEK_MODELS), max_output_tokens: z.number().int().positive(),
  peak_usd_per_mtok: z.object({ input_cache_hit: z.number().positive(), input_cache_miss: z.number().positive(), output: z.number().positive() }).strict(),
  /** docs: off-peak = half of peak; kept explicit so a price change needs a new approval */ off_peak_factor: z.number().positive().max(1),
}).strict();
export type DeepSeekApproval = z.infer<typeof DeepSeekApproval>;

/** Peak per the docs: 01:00–04:00 and 06:00–10:00 UTC, Monday–Friday. Chinese holidays are treated as peak (over-, never under-reserved). */
export const isPeak = (at: number) => { const d = new Date(at), h = d.getUTCHours(), wd = d.getUTCDay();
  return wd >= 1 && wd <= 5 && ((h >= 1 && h < 4) || (h >= 6 && h < 10)); };
export function deepseekCostUsd(a: DeepSeekApproval, u: { hit: number; miss: number; output: number }, at: number) {
  const f = isPeak(at) ? 1 : a.off_peak_factor, p = a.peak_usd_per_mtok;
  return Math.round(((u.hit * p.input_cache_hit + u.miss * p.input_cache_miss + u.output * p.output) * f / 1e6) * 1e10) / 1e10;
}
/** No count endpoint exists: the docs give ≤ 0.6 token per character, so every character is reserved at 0.6, all as cache miss, at peak. */
export const worstInputTokens = (chars: number) => Math.ceil(chars * 0.6);

/**
 * Which tutor-text provider this server uses. Default OpenAI. "deepseek" is refused, with the exact missing piece, until the
 * key, an allowed model and an owner approval of that model and its prices exist. There is never a silent switch back to
 * OpenAI: a refused choice stops the request.
 */
export function textProviderChoice(env: Record<string, string | undefined> = process.env, approvalPath = DEEPSEEK_APPROVAL_PATH):
  { provider: "openai" } | { provider: "deepseek"; key: string; approval: DeepSeekApproval } {
  const want = (env.MENTOR_TEXT_PROVIDER ?? "openai").trim().toLowerCase();
  if (want === "openai") return { provider: "openai" };
  const no = (why: string): never => { throw new MentorError("FEATURE_UNAVAILABLE", `DeepSeek belum dapat diaktifkan: ${why}`); };
  if (want !== "deepseek") no(`MENTOR_TEXT_PROVIDER "${want}" tidak dikenal (pilih openai atau deepseek).`);
  if (!env.DEEPSEEK_API_KEY) no("DEEPSEEK_API_KEY belum diset di environment server.");
  if (!existsSync(approvalPath)) no(`model dan tarif belum disetujui (${approvalPath} tidak ada).`);
  const parsed = DeepSeekApproval.safeParse(JSON.parse(readFileSync(approvalPath, "utf8")));
  if (!parsed.success) no(`persetujuan DeepSeek tidak valid (${parsed.error.issues[0]?.path.join(".")}).`);
  const a = parsed.data!;
  if (env.DEEPSEEK_MODEL && env.DEEPSEEK_MODEL !== a.model) no(`DEEPSEEK_MODEL ${env.DEEPSEEK_MODEL} tidak sama dengan model yang disetujui (${a.model}).`);
  return { provider: "deepseek", key: env.DEEPSEEK_API_KEY!, approval: a };
}

/**
 * The ledger around a DeepSeek call, through the same BudgetStore as OpenAI (beta: mentor_beta_reserve with provider
 * "deepseek"). Reserved before the HTTP request at the worst case (estimated input at peak + max output at peak); settled
 * from DeepSeek's own usage fields after a complete answer. A failure keeps the reservation (no proof either way).
 */
export function deepseekBudgeted(inner: Provider, o: { approval: DeepSeekApproval; store: BudgetStore; runId: string; runner: string;
  unit: () => string; now?: () => number }): Provider {
  const a = o.approval, now = o.now ?? Date.now;
  return async (req) => {
    if (req.model !== a.model) throw new ProviderError("QUOTA_OR_BILLING", `model ${req.model} tidak disetujui untuk DeepSeek; request tidak dikirim.`);
    const maxOut = Math.min(req.maxOutputTokens, a.max_output_tokens);
    const worstIn = worstInputTokens(req.system.length + req.input.length + JSON.stringify(req.jsonSchema).length + 80);
    const reserved = deepseekCostUsd({ ...a, off_peak_factor: 1 }, { hit: 0, miss: worstIn, output: maxOut }, now());
    const id = randomUUID();
    try {
      await o.store.reserve({ line: { kind: "request", id, http: "GENERATE", at: new Date(now()).toISOString(), run_id: o.runId, runner: o.runner,
        unit: o.unit(), model: req.model, provider: "deepseek", estimated_input_tokens: worstIn, max_output_tokens: maxOut, reserved_usd: reserved },
        needRequests: 1, needUsd: reserved });
    } catch (e) {
      if (e instanceof BudgetRefusal) throw new ProviderError("QUOTA_OR_BILLING", `batas biaya menolak DeepSeek (${e.message}); request tidak dikirim.`);
      throw e;
    }
    const settle = (fields: Record<string, unknown>) => Promise.resolve(o.store.usage({ kind: "usage", id, http: "GENERATE", at: new Date(now()).toISOString(), provider: "deepseek", ...fields })).catch(() => {});
    try {
      const r = await inner({ ...req, maxOutputTokens: maxOut });
      const d = r.diag, hit = d?.cached_input_tokens ?? 0, input = r.inputTokens, output = r.outputTokens;
      await settle({ outcome: "OK", model_resolved: d?.model ?? null, input_tokens: input, cache_hit_tokens: hit, output_tokens: output,
        cost_usd: input === null || output === null ? null : deepseekCostUsd(a, { hit, miss: input - hit, output }, now()) });
      return r;
    } catch (e) {
      await settle({ outcome: e instanceof ProviderError ? e.cls : "UNKNOWN", http_status: e instanceof ProviderError ? e.httpStatus : null, cost_usd: null });
      throw e;
    }
  };
}

/**
 * The permits' gate for tutor text (TEXT/CHART flows). OpenAI by default. Choosing DeepSeek refuses with the missing piece;
 * even a complete configuration refuses until a real smoke with a key has proven the end-to-end path (resolved model names,
 * beta reservations). The request stops: it never silently goes to OpenAI instead.
 */
export function deepseekGate(env: Record<string, string | undefined> = process.env, approvalPath = DEEPSEEK_APPROVAL_PATH) {
  if (textProviderChoice(env, approvalPath).provider === "deepseek")
    throw new MentorError("FEATURE_UNAVAILABLE", "DeepSeek sudah terkonfigurasi, tetapi jalur tutor DeepSeek belum diaktifkan: menunggu smoke nyata dengan key. Permintaan tidak dialihkan ke OpenAI.");
}

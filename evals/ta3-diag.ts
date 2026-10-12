// TA3 HTTP 400 diagnosis harness (offline). PAUSED by D-61: the app now uses OpenAI; this stays the archived Gemini diagnosis.
// Two observer requests through the Gemini adapter (geminiProvider)
// that differ ONLY in response_format.schema: A = a minimal object schema, B = the production OBSERVATION_JSON_SCHEMA.
// Everything else is the production observer request (image-turn.ts): clear.png (hash-verified), buildObserverPrompt,
// model, output cap, timeout, thinking level, store=false, retries none (the last three are set by the adapter).
// B runs only after A completed with output from the requested model. Results are diagnostics only: never an
// ImageObservation, never a DONE unit, no coverage, no gate. Live is refused here: no diagnostic approval exists.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { buildObserverPrompt, OBSERVATION_JSON_SCHEMA, OBSERVER_VERSION } from "../src/mentor/core/compile";
import { safeErrorDetail } from "../src/mentor/core/generate";
import { OBSERVER_TIMEOUT_MS } from "../src/mentor/image-turn";
const OBSERVER_MAX_OUTPUT = 1_500; // archived Gemini diagnosis: the observer cap of its time, pinned
import { ProviderError, thinkingLevelFor, type Provider, type ProviderDiag, type ProviderRequest } from "../src/mentor/providers/gemini";
import { rateLimiter } from "./ta1";
import { fixtureImage, manifestHash } from "./ta3";
import { sha256 } from "./ta3-fixtures";

export const DIAG_MODEL = "gemini-3.6-flash";
export const MAX_DIAG_REQUESTS = 2; // one per control
/** Control A: the smallest schema of the documented form (object with typed properties and required). */
export const MINIMAL_SCHEMA = { type: "object", properties: { summary: { type: "string" } }, required: ["summary"] };
const CONTROLS = [
  { id: "A", schema_kind: "MINIMAL", schema: MINIMAL_SCHEMA },
  { id: "B", schema_kind: "PRODUCTION_OBSERVATION", schema: OBSERVATION_JSON_SCHEMA },
] as const;
type ControlId = (typeof CONTROLS)[number]["id"];
const hash = (v: unknown) => sha256(Buffer.from(typeof v === "string" ? v : JSON.stringify(v)));

/** The two provider requests, identical except jsonSchema. */
export function controlRequests(): { id: ControlId; schema_kind: string; req: ProviderRequest }[] {
  const { bytes } = fixtureImage("clear"); // refuses when the PNG does not match the reviewed manifest hash
  const prompt = buildObserverPrompt();
  return CONTROLS.map((c) => ({ id: c.id, schema_kind: c.schema_kind, req: { model: DIAG_MODEL, ...prompt, jsonSchema: c.schema,
    maxOutputTokens: OBSERVER_MAX_OUTPUT, timeoutMs: OBSERVER_TIMEOUT_MS, image: { mime: "image/png", data: bytes.toString("base64") } } }));
}

/** What a report may say about a request: hashes and parameters, never prompt text, key or image data. */
const describe = (c: ReturnType<typeof controlRequests>[number]) => ({
  id: c.id, schema_kind: c.schema_kind, schema_sha256: hash(c.req.jsonSchema), model: c.req.model, max_output_tokens: c.req.maxOutputTokens,
  thinking_level: thinkingLevelFor(c.req.model), timeout_ms: c.req.timeoutMs, system_sha256: hash(c.req.system), input_sha256: hash(c.req.input),
  image: { fixture: "clear.png", mime: c.req.image!.mime, sha256: sha256(Buffer.from(c.req.image!.data, "base64")) },
});

type Status = "COMPLETED" | "ERROR" | "INCOMPLETE" | "MODEL_MISMATCH" | "MODEL_UNKNOWN" | "REFUSED_BEFORE_SEND" | "NOT_RUN";
export type ControlResult = {
  id: ControlId; status: Status; sent: boolean; note: string | null; error_class: string | null; http_status: number | null; error_codes: string[] | null;
  error_detail: string | null; model_resolved: string | null; interaction_status: string | null; output_chars: number | null; output_json: boolean | null;
  input_tokens: number | null; output_tokens: number | null; thought_tokens: number | null; latency_ms: number | null;
};
const empty = (id: ControlId, status: Status, note: string | null): ControlResult => ({ id, status, sent: false, note, error_class: null, http_status: null,
  error_codes: null, error_detail: null, model_resolved: null, interaction_status: null, output_chars: null, output_json: null, input_tokens: null,
  output_tokens: null, thought_tokens: null, latency_ms: null });
const fromDiag = (d: ProviderDiag | null) => ({ http_status: d?.http_status ?? null, error_codes: d?.error_codes ?? null, model_resolved: d?.model ?? null,
  interaction_status: d?.interaction_status ?? null, input_tokens: d?.input_tokens ?? null, output_tokens: d?.output_tokens ?? null, thought_tokens: d?.thought_tokens ?? null });
const isJson = (t: string) => { try { JSON.parse(t); return true; } catch { return false; } };

/** What the pair can and cannot say. Never a proven cause: one request each, free tier, no repeat. */
export function interpret(rs: ControlResult[]) {
  const a = rs.find((r) => r.id === "A");
  const b = rs.find((r) => r.id === "B");
  if (!a || a.status === "NOT_RUN") return { verdict: "NOT_RUN", note: "Kontrol belum dijalankan; penyebab HTTP 400 belum terbukti." };
  if (a.status !== "COMPLETED")
    return a.http_status === 400
      ? { verdict: "A_400", note: "Schema minimal juga ditolak: schema lengkap bukan satu-satunya kandidat (gambar, prompt, config atau model masih mungkin). B tidak dijalankan; penyebab belum terbukti." }
      : { verdict: `A_${a.status}`, note: "Kontrol A tidak menghasilkan output dari model yang diminta; inkonklusif. B tidak dijalankan." };
  if (!b || b.status === "NOT_RUN" || b.status === "REFUSED_BEFORE_SEND")
    return { verdict: "A_OK_B_NOT_RUN", note: "Request dengan schema minimal diterima; B belum terkirim, jadi peran schema lengkap belum teruji." };
  if (b.status === "COMPLETED")
    return { verdict: "A_OK_B_OK", note: "Kedua kontrol diterima: HTTP 400 sebelumnya tidak direproduksi; schema saja tidak menjelaskan kegagalan. Bukan bukti kualitas observer." };
  if (b.http_status === 400)
    return { verdict: "A_OK_B_400", note: "Hanya schema yang berbeda dan hanya B yang ditolak: dugaan mengarah ke schema observasi lengkap; bagian schema penyebabnya belum terbukti." };
  return { verdict: `A_OK_B_${b.status}`, note: "B gagal bukan karena HTTP 400; inkonklusif." };
}

export async function runDiag(o: { mode?: string; provider?: Provider; usagePath?: string | null; maxRequests?: number; rpm?: number | null;
  now?: () => number; sleep?: (ms: number) => Promise<void> } = {}) {
  const mode = o.mode ?? "dry-run";
  // Checked before anything else: no request object, no provider, no network in this batch.
  if (mode === "live") throw new Error("TA3 diagnostik live NOT_ENABLED: belum ada approval diagnostik; tidak ada request yang dikirim.");
  if (mode !== "dry-run" && mode !== "mock") throw new Error(`EVAL_MODE tidak dikenal untuk diagnostik: ${mode}`);
  const controls = controlRequests();
  const base = {
    kind: "TA3_HTTP400_DIAGNOSIS", mode, live_controls: "NOT_RUN" as const, gate: "NOT_PASSED" as const, coverage_effect: "NONE" as const,
    image_observation: false, manifest_sha256: manifestHash(), observer_version: OBSERVER_VERSION, adapter: "geminiProvider (store=false, retries none)",
    differs_only_in: "response_format.schema (bukti body SDK: tests/unit/ta3-diag.test.ts)", requests: controls.map(describe),
  };
  if (mode === "dry-run") {
    const results = controls.map((c) => empty(c.id, "NOT_RUN", "dry-run"));
    return { ...base, status: "PREPARED", requests_sent: 0, results, interpretation: interpret(results) };
  }
  if (!o.provider) throw new Error("mock membutuhkan provider tiruan");

  const now = o.now ?? Date.now;
  const cap = Math.min(o.maxRequests ?? MAX_DIAG_REQUESTS, MAX_DIAG_REQUESTS);
  let sent = 0;
  let current: ControlId = "A";
  // Same request path as the TA3 runner: cap, then a durable ledger line, then the provider. Refused = not counted.
  const counted: Provider = async (req) => {
    if (sent >= cap) throw new ProviderError("QUOTA_OR_BILLING", "Batas request diagnostik tercapai; request tidak dikirim.");
    // A failed ledger write throws here: nothing sent, nothing counted.
    if (o.usagePath) appendFileSync(o.usagePath, JSON.stringify({ kind: "request", at: new Date(now()).toISOString(), run: "ta3-diag", control: current, model: req.model }) + "\n");
    sent++;
    return o.provider!(req);
  };
  const limiter = o.rpm ? rateLimiter(o.rpm, now, o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)))) : null;
  const provider = limiter ? limiter.wrap(counted) : counted;

  const results: ControlResult[] = [];
  for (const c of controls) {
    const prev = results.at(-1);
    if (prev && prev.status !== "COMPLETED") { results.push(empty(c.id, "NOT_RUN", `berhenti: kontrol ${prev.id} ${prev.status}`)); continue; }
    current = c.id;
    if (limiter) await limiter.waitForSlots(1); // waits outside the request timeout, like the runner's beforeAttempt
    const before = sent;
    const t0 = now();
    try {
      const r = await provider(c.req);
      const model = r.diag?.model ?? null;
      const status: Status = model === null ? "MODEL_UNKNOWN" : model !== c.req.model ? "MODEL_MISMATCH"
        : r.diag?.interaction_status === "completed" && r.text ? "COMPLETED" : "INCOMPLETE";
      results.push({ ...empty(c.id, status, status === "MODEL_MISMATCH" ? `model diminta ${c.req.model}, provider melaporkan ${model}` : null),
        ...fromDiag(r.diag ?? null), sent: true, output_chars: r.text.length, output_json: isJson(r.text), latency_ms: now() - t0 });
    } catch (e) {
      const pe = e instanceof ProviderError ? e : null;
      const wasSent = sent > before;
      results.push({ ...empty(c.id, !wasSent ? "REFUSED_BEFORE_SEND" : pe?.cls === "INCOMPLETE" ? "INCOMPLETE" : "ERROR", null), ...fromDiag(pe?.diag ?? null),
        sent: wasSent, error_class: pe?.cls ?? "UNKNOWN", error_detail: safeErrorDetail(e instanceof Error ? e.message : String(e)), latency_ms: now() - t0 });
    }
  }
  return { ...base, status: "TEST_PROVIDER_RUN", requests_sent: sent, results, interpretation: interpret(results) };
}
export type DiagReport = Awaited<ReturnType<typeof runDiag>>;

/** The only entry: dry-run. Never reads the key; any other EVAL_MODE is refused before a provider exists. */
export async function runDiagEntry(env: Record<string, string | undefined>) {
  const mode = env.EVAL_MODE ?? "dry-run";
  if (mode !== "dry-run") throw new Error(`TA3 diagnostik: hanya dry-run tersedia (EVAL_MODE=${mode} ditolak sebelum network; mock hanya lewat tes).`);
  return runDiag({ mode });
}

export function writeDiagReport(r: DiagReport, dir = "evals/runs") {
  mkdirSync(dir, { recursive: true });
  const path = `${dir}/ta3-diag-${new Date().toISOString().replace(/[:.]/g, "-")}-${r.mode}.json`;
  writeFileSync(path, JSON.stringify(r, null, 2) + "\n");
  return path;
}

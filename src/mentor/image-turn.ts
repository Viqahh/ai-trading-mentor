import type { SupabaseClient } from "@supabase/supabase-js";
import { MentorError, OBSERVER_INCOMPLETE, OBSERVER_TRUNCATED } from "./contracts/errors";
import { ImageObservation, ImageSnapshot, type MetadataResolution, type SnapshotBinding } from "./contracts/context";
import { DRAFT_JSON_SCHEMA, type Action, type LearningState, type MetadataConflict, type TurnRequest } from "./contracts/turn";
import type { Preferences } from "./contracts/preferences";
import { buildImagePrompt, buildObserverPrompt, OBSERVATION_JSON_SCHEMA, OBSERVATION_SCHEMA_VERSION, OBSERVER_VERSION, type HistoryItem } from "./core/compile";
import { providerIdentity, type MentorConfig } from "./core/config";
import { generate, newImageBudget, type Budget, type CallRecord, type GenerateResult } from "./core/generate";
import { metadataOutcome, resolvedBaseState, unreadableOutcome, type ImageOutcome, type Outcome } from "./core/state";
import { checkImageDraft, checkObservation } from "./core/validate";
import { IMAGE_OUTPUT_POLICY, priceConfirmable } from "./context/reviewed-image";
import { bindOutcomeState } from "./context/historical";
import { retrieve } from "./knowledge/retrieve";
import type { Provider } from "./providers/gemini";
import { rpc } from "./storage/rpc";

// TA3 observer → tutor for one claimed image attempt (docs/phases/TA3.md §3–§5). No DB transaction is open
// while a provider runs; every write after the claim goes through a fenced RPC (token + live lease).

export const IMAGE_LEASE_SECONDS = 75; // > 60 s shared deadline
export const OBSERVER_TIMEOUT_MS = 25_000;
const TUTOR_TIMEOUT_MS = 20_000;
// D-61 owner decision (12 Oct 2026): 2000 after a Sol observer hit 1500 (E24#3, incomplete); was 1500. Single source for service and runner.
export const OBSERVER_MAX_OUTPUT = 2_000;
const CONFIRMABLE = new Set(["PRICE_AXIS", "PRICE_TAG", "SYMBOL", "TIMEFRAME"]);
const PRICE_KINDS = new Set(["PRICE_AXIS", "PRICE_TAG"]);

export type ObserverConfig = { observer_version: string; observation_schema_version: number; provider: string; model_requested: string; max_output_tokens: number;
  /** D-66: the image output policy binds a turn's retry (old turns without it → VERSION_CHANGED); not a cache column */ image_output_policy: string };
// Provider and observer model are part of the cache identity (D-61) and of the turn's retry binding (observer_config):
// a test-double, another provider's or another observer model's reading is never reused, and a retry under another
// observer model is refused at claim (VERSION_CHANGED) before any provider call or quota.
export const observerConfig = (cfg: MentorConfig): ObserverConfig =>
  ({ observer_version: OBSERVER_VERSION, observation_schema_version: OBSERVATION_SCHEMA_VERSION, provider: providerIdentity(cfg).provider, model_requested: cfg.observerModel,
    max_output_tokens: OBSERVER_MAX_OUTPUT, image_output_policy: IMAGE_OUTPUT_POLICY }); // binds a turn's retry to the cap (old turns without it → VERSION_CHANGED); not a cache column
export const imageBinding = (attachmentId: string): SnapshotBinding => ({ snapshot_id: attachmentId, context_id: `ctx_img_${attachmentId.slice(0, 8)}` });

export type StoredObservation = { id: string; payload: ImageObservation };
export type ImageSelector = Extract<TurnRequest["contexts"][number], { source_type: "UPLOADED_IMAGE" }>;

export type ObservationIdentity = { observer_version: string; observation_schema_version: number; provider: string; model_requested: string; image_sha256: string };
/** The cache contract (TA3 §4.3, D-61): same observer version, schema, provider and model, and the same image when its hash is known. */
export const observationMatches = (r: ObservationIdentity, cfg: ObserverConfig, sha256: string | null) =>
  r.observer_version === cfg.observer_version && r.observation_schema_version === cfg.observation_schema_version && r.provider === cfg.provider
  && r.model_requested === cfg.model_requested && (!sha256 || r.image_sha256 === sha256);

/** The compatible observation for this snapshot and observer config (TA3 §4.3), or null. */
export async function compatibleObservation(db: SupabaseClient, userId: string, snapshotId: string, cfg: ObserverConfig, sha256: string | null): Promise<StoredObservation | null> {
  const { data, error } = await db.from("mentor_image_observations").select("id, payload, observer_version, observation_schema_version, provider, model_requested, image_sha256")
    .eq("owner_id", userId).eq("snapshot_id", snapshotId);
  if (error) throw new Error(error.message);
  const hit = (data ?? []).find((r) => observationMatches(r, cfg, sha256));
  return hit ? { id: hit.id, payload: ImageObservation.parse(hit.payload) } : null;
}

/**
 * Confirmed labels must come from exactly this observation and be price/symbol/timeframe labels (TA3 §4.5). D-66: a price
 * label only on the reviewed image (`pricesAllowed`, decided from the image hash by the caller); a label's kind comes from the
 * observer and is never verified, so on any other image a ticked "price" could be a misread spread.
 */
export function checkConfirmation(sel: ImageSelector, obs: StoredObservation | null, pricesAllowed: boolean) {
  if (!sel.confirmed) return;
  const labels = new Map(obs?.payload.readable_labels.map((l) => [l.id, l.kind]) ?? []);
  if (!obs || sel.confirmed.observation_id !== obs.id || sel.confirmed.label_ids.some((id) => !labels.has(id)))
    throw new MentorError("CONTEXT_CHANGED", "Label berasal dari pembacaan gambar lama/lain. Pilih ulang label yang ingin dikonfirmasi.", false);
  if (sel.confirmed.label_ids.some((id) => !CONFIRMABLE.has(labels.get(id)!)))
    throw new MentorError("INVALID_INPUT", "Hanya label harga, symbol atau timeframe yang bisa dikonfirmasi.");
  if (!pricesAllowed && sel.confirmed.label_ids.some((id) => PRICE_KINDS.has(labels.get(id)!)))
    throw new MentorError("INVALID_INPUT", "Angka dari gambar ini hanya pembacaan dan tidak bisa dikonfirmasi sebagai harga. Symbol/timeframe masih bisa dikonfirmasi.");
}

/** RESOLVE must answer the current METADATA pending: same observation, exactly its conflict fields. */
export function checkResolution(state: LearningState, resolution: NonNullable<TurnRequest["resolution"]>): MetadataConflict[] {
  const p = state.pending;
  if (p?.kind !== "METADATA" || !p.conflicts) throw new MentorError("INVALID_INPUT", "Tidak ada konflik metadata gambar yang perlu dipilih.");
  if (p.conflicts.some((c) => c.observation_id !== resolution.observation_id))
    throw new MentorError("CONTEXT_CHANGED", "Konflik metadata berasal dari pembacaan lain. Muat ulang percakapan.", false);
  const fields = resolution.choices.map((c) => c.field);
  if (new Set(fields).size !== fields.length || fields.length !== p.conflicts.length || p.conflicts.some((c) => !fields.includes(c.field)))
    throw new MentorError("INVALID_INPUT", "Pilihan harus menjawab setiap konflik tepat satu kali.");
  return p.conflicts;
}

/**
 * Latest resolution per field from finished resolve turns: a resolved field never raises the same conflict again. A resolve
 * turn may finish as NEEDS_CONTEXT (D-94: the original news question then asks for a missing detail); its choice still holds.
 */
export const RESOLVED_TURN = ["COMPLETED", "NEEDS_CONTEXT"];
export async function effectiveResolutions(db: SupabaseClient, userId: string, snapshotId: string): Promise<MetadataResolution[]> {
  const { data, error } = await db.from("mentor_image_resolutions")
    .select("field, choice, value, observation_id, turn_id, created_at, mentor_turns!inner(status)")
    .eq("owner_id", userId).eq("snapshot_id", snapshotId).in("mentor_turns.status", RESOLVED_TURN).order("created_at");
  if (error) throw new Error(error.message);
  const latest = new Map<string, MetadataResolution>();
  for (const r of data ?? []) latest.set(r.field, { field: r.field, choice: r.choice, value: r.value, observation_id: r.observation_id, turn_id: r.turn_id });
  return [...latest.values()];
}

// D-93: conservative metadata comparison. A claim only skips the conflict question when it cannot contradict the label;
// nothing is confirmed here (the claim stays a claim, the label stays unconfirmed). Unknown text → exact match or conflict.
const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
// ponytail: explicit names seen on chart legends (Smartin case: "Bitcoin / TetherUS"); extend only from a real case.
const ASSET_NAMES: Record<string, string> = { BITCOIN: "BTC", ETHEREUM: "ETH", TETHER: "USDT", TETHERUS: "USDT" };
// A part keeps its punctuation (".P" stays a marker); only a mapped name is replaced by its ticker.
const asset = (s: string) => ASSET_NAMES[norm(s)] ?? s.toUpperCase().replace(/\s+/g, "");
/** "BINANCE:BTC/USDT" → exchange BINANCE, parts [BTC, USDT]; "BTCUSDT" stays one part (no split guessing). */
function symbolParts(s: string) {
  const m = s.match(/^\s*([A-Za-z0-9_]+)\s*:(.+)$/);
  const raw = (m ? m[2] : s).split("/").map((p) => p.trim()).filter(Boolean);
  return { exchange: m ? norm(m[1]) : null, raw, parts: raw.map(asset) };
}
/** A plain quote: letters/digits only, no perpetual marker (".P", "Perpetual", "PERP" stay instrument types). */
const plainQuote = (q: string) => /^[A-Za-z0-9]+$/.test(q) && !/PERP/i.test(q);
/**
 * Same instrument part by part (base/quote boundaries kept; joined text is never evidence), or the claim/label names only
 * the base asset of the other's plain spot-looking pair (more complete, not contradicting). Anything else → conflict.
 */
export function symbolsCompatible(claim: string, label: string) {
  const a = symbolParts(claim), b = symbolParts(label);
  if (a.exchange && b.exchange && a.exchange !== b.exchange) return false;
  if (a.parts.length === b.parts.length) return a.parts.every((p, i) => p === b.parts[i]);
  const [one, pair] = a.parts.length === 1 ? [a, b] : [b, a];
  return one.parts.length === 1 && pair.parts.length === 2 && one.parts[0] === pair.parts[0] && plainQuote(pair.raw[1]);
}
// Case matters only for m (minute) vs M (month); minutes and hours convert, other units compare as written.
const TF_UNITS: Record<string, [string, number]> = { m: ["min", 1], min: ["min", 1], h: ["min", 60], H: ["min", 60], d: ["D", 1], D: ["D", 1], w: ["W", 1], W: ["W", 1], M: ["M", 1], mo: ["M", 1] };
function timeframe(s: string) {
  const m = s.trim().match(/^(\d{1,4})\s*([a-zA-Z]{1,3})$/);
  const u = m && TF_UNITS[m[2]];
  return u ? `${Number(m[1]) * u[1]}${u[0]}` : null;
}
/** 1h = 60m = 1H; 1m ≠ 1M; a bare number ("60") or an unknown unit only equals the same text. */
export function timeframesEqual(claim: string, label: string) {
  const a = timeframe(claim), b = timeframe(label);
  return a && b ? a === b : claim.trim() === label.trim();
}

export function detectConflicts(snap: ImageSnapshot, obs: StoredObservation, resolved: MetadataResolution[]): MetadataConflict[] {
  const out: MetadataConflict[] = [];
  for (const field of ["symbol", "timeframe"] as const) {
    const claimed = snap.user_claimed[field];
    const labelId = field === "symbol" ? obs.payload.symbol_label : obs.payload.timeframe_label;
    const label = obs.payload.readable_labels.find((l) => l.id === labelId);
    if (!claimed || !label || resolved.some((r) => r.field === field)) continue;
    if (field === "symbol" ? symbolsCompatible(claimed, label.text) : timeframesEqual(claimed, label.text)) continue;
    out.push({ field, claimed, label_id: label.id, label_text: label.text, observation_id: obs.id });
  }
  return out;
}

/** Answers an image turn from news instead of the tutor, or null to keep the tutor path. */
export type NewsAnswer = (n: { observation: ImageObservation; action: Action; message: string; symbol: string | null;
  /** this attempt re-runs the original message after the user resolved the symbol: the resolution wins over that message */ resolved: boolean; budget: Budget;
  record: (g: GenerateResult<unknown>) => void }) => Promise<Outcome | null>;

/** Provider calls made so far in this attempt; owned by the caller so a throw after a provider call keeps them for finish/log. */
export type ImageTrace = { calls: CallRecord[]; modelUsed: string | null; modelResolved: string | null };
export type ImageAttempt = { outcome: ImageOutcome | null; failure: MentorError | null };

type Turn = { id: string; action: Action; user_message: string; attempt_token: string; preferences_revision: number };

type StoredResult<T> = { ok: true; value: T } | { ok: false; error: MentorError };
/**
 * Storage the observer→tutor core needs. The service implements it with fenced Supabase RPCs; the TA3 eval runner
 * (evals/ta3.ts) implements it in memory. One pipeline, two stores.
 */
export type ImageIO = {
  snapshot(): Promise<ImageSnapshot>;
  cachedObservation(cfg: ObserverConfig, sha256: string): Promise<StoredObservation | null>;
  imageData(): Promise<{ mime: string; data: string } | null>; // base64; never logged
  saveObservation(identity: ObserverConfig & { model_resolved: string }, payload: ImageObservation): Promise<StoredResult<StoredObservation>>;
  resolutions(): Promise<MetadataResolution[]>;
  saveResolution(observationId: string, rows: { field: string; choice: string; value: string | null }[]): Promise<StoredResult<MetadataResolution[]>>;
  prefs(): Promise<Preferences>;
  history(): Promise<HistoryItem[]>;
};

/** Service adapter: Supabase reads + fenced RPC writes for one claimed attempt. */
export function dbImageIO(db: SupabaseClient, userId: string, conversationId: string, turn: Turn, snapshotId: string,
  prefs: () => Promise<Preferences>, history: () => Promise<HistoryItem[]>): ImageIO {
  const stale = () => new MentorError("TURN_ACTIVE", "Attempt ini sudah digantikan; muat ulang percakapan.");
  return {
    async snapshot() {
      const { data, error } = await db.from("mentor_snapshots").select("payload").eq("id", snapshotId).eq("owner_id", userId).eq("conversation_id", conversationId).single();
      if (error) throw new Error(error.message);
      return ImageSnapshot.parse(data.payload);
    },
    cachedObservation: (cfg, sha) => compatibleObservation(db, userId, snapshotId, cfg, sha),
    async imageData() {
      const { data: att, error } = await db.from("mentor_attachments").select("mime, bytes")
        .eq("id", snapshotId).eq("owner_id", userId).eq("status", "SENT").gt("expires_at", new Date().toISOString()).maybeSingle();
      if (error) throw new Error(error.message);
      return att?.bytes ? { mime: att.mime, data: Buffer.from((att.bytes as string).slice(2), "hex").toString("base64") } : null;
    },
    async saveObservation(identity, payload) {
      const saved = await rpc<{ outcome: string; observation?: { id: string; payload: unknown } }>(db, "mentor_save_observation", {
        p_owner: userId, p_turn: turn.id, p_attempt_token: turn.attempt_token, p_snapshot: snapshotId, p_identity: identity, p_payload: payload,
      });
      if (saved.outcome === "OK") return { ok: true, value: { id: saved.observation!.id, payload: ImageObservation.parse(saved.observation!.payload) } };
      return { ok: false, error: saved.outcome === "STALE_ATTEMPT" ? stale()
        : saved.outcome === "CONTEXT_UNAVAILABLE" ? new MentorError("CONTEXT_UNAVAILABLE", "Gambar sudah dihapus atau kedaluwarsa.", false)
        : new MentorError("STATE_CONFLICT", `Konfigurasi pembaca gambar berubah (${saved.outcome}).`, false) };
    },
    resolutions: () => effectiveResolutions(db, userId, snapshotId),
    async saveResolution(observationId, rows) {
      const r = await rpc<{ outcome: string; rows?: MetadataResolution[] }>(db, "mentor_save_resolution", {
        p_owner: userId, p_turn: turn.id, p_attempt_token: turn.attempt_token, p_snapshot: snapshotId, p_observation: observationId, p_rows: rows,
      });
      if (r.outcome === "OK") return { ok: true, value: r.rows!.map(({ field, choice, value, observation_id, turn_id }) => ({ field, choice, value, observation_id, turn_id })) };
      return { ok: false, error: r.outcome === "STALE_ATTEMPT" ? stale()
        : new MentorError(r.outcome === "CONTEXT_UNAVAILABLE" ? "CONTEXT_UNAVAILABLE" : "CONTEXT_CHANGED", "Gambar atau pembacaannya sudah berubah.", false) };
    },
    prefs, history,
  };
}

export async function runImageAttempt(a: {
  db: SupabaseClient; userId: string; conversationId: string; turn: Turn; snapshotId: string; state: LearningState;
  selector: ImageSelector; resolution: TurnRequest["resolution"]; provider: Provider; cfg: MentorConfig;
  prefs: () => Promise<Preferences>; history: () => Promise<HistoryItem[]>; now: () => number; trace: ImageTrace;
  newsAnswer?: NewsAnswer;
}): Promise<ImageAttempt> {
  const io = dbImageIO(a.db, a.userId, a.conversationId, a.turn, a.snapshotId, a.prefs, a.history);
  return observeAndTeach({ ...a, io, action: a.turn.action, message: a.turn.user_message });
}

/** The TA3 observer → tutor pipeline for one attempt (TA3 §4–§5), independent of where data is stored. */
export async function observeAndTeach(a: {
  io: ImageIO; snapshotId: string; action: Action; message: string; state: LearningState;
  selector: ImageSelector; resolution: TurnRequest["resolution"]; provider: Provider; cfg: MentorConfig; now: () => number; trace: ImageTrace;
  newsAnswer?: NewsAnswer;
}): Promise<ImageAttempt> {
  const { io, snapshotId, state, cfg, now, trace } = a;
  const budget = newImageBudget(now());
  const done = (outcome: ImageOutcome | null, failure: MentorError | null = null): ImageAttempt => ({ outcome, failure });
  const failed = (g: Extract<GenerateResult<unknown>, { ok: false }>, what: string) =>
    done(null, new MentorError(g.code, g.code === "OUTPUT_INVALID" ? `${what} tidak lolos validasi.` : "Mentor sedang tidak tersedia.", g.retryable));
  const track = (g: GenerateResult<unknown>, stage: CallRecord["stage"]) => {
    trace.calls.push(...g.calls.map((c) => ({ ...c, stage })));
    trace.modelUsed = g.modelUsed ?? trace.modelUsed;
    trace.modelResolved = g.modelResolved;
  };

  const snap = await io.snapshot();
  const binding = imageBinding(snapshotId);
  const ocfg = observerConfig(cfg);
  const image = (o: StoredObservation, resolutions: MetadataResolution[] = []) => ({ observation_id: o.id, quality: o.payload.quality, evidence: [], resolutions });

  // 1. Observation: compatible cache first (retry/follow-up/resolve → 0 observer calls).
  let obs = await io.cachedObservation(ocfg, snap.fixture_hash);
  if (!obs) {
    if (a.action === "RESOLVE_IMAGE_METADATA")
      return done(null, new MentorError("CONTEXT_CHANGED", "Pembacaan gambar yang dipakai konflik ini sudah berubah. Kirim ulang pertanyaanmu.", false));
    const img = await io.imageData();
    if (!img) return done(null, new MentorError("CONTEXT_UNAVAILABLE", "Gambar sudah dihapus atau kedaluwarsa.", false));
    const g = await generate(a.provider, { ...cfg, primaryModel: ocfg.model_requested, primaryTimeoutMs: OBSERVER_TIMEOUT_MS, maxOutputTokens: ocfg.max_output_tokens, fallbackEnabled: false, requireResolvedModel: true },
      { ...buildObserverPrompt(), jsonSchema: OBSERVATION_JSON_SCHEMA, image: img, budget }, checkObservation, now);
    track(g, "OBSERVER");
    const last = g.calls.at(-1);
    if (!g.ok && last?.error_class === "INCOMPLETE") // the token cap only when the provider says so (D-68 review F2)
      return done(null, new MentorError(g.code, last.diag?.incomplete_reason === "max_output_tokens" ? OBSERVER_TRUNCATED : OBSERVER_INCOMPLETE, g.retryable));
    if (!g.ok) return failed(g, "Pembacaan gambar");
    // Unknown (null) or different model → never stored as a compatible observation.
    if (g.modelResolved !== ocfg.model_requested)
      return done(null, new MentorError("PROVIDER_UNAVAILABLE", "Model pembaca gambar tidak dapat dipastikan; hasil tidak dipakai.", false));
    const saved = await io.saveObservation({ ...ocfg, model_resolved: g.modelResolved }, g.outcome);
    if (!saved.ok) return done(null, saved.error);
    obs = saved.value;
  }

  // 2. Confirmations are bound to the observation actually used; prices only on the reviewed image (D-66, from the hash).
  const qualitative = !(await priceConfirmable(snap.fixture_hash));
  checkConfirmation(a.selector, obs, !qualitative);

  // 3. Metadata: conflict → METADATA pending (no tutor); RESOLVE → store choices, then run the original action.
  let resolutions = await io.resolutions();
  let tutorState = state;
  let action = a.action;
  let message = a.message;
  if (a.action === "RESOLVE_IMAGE_METADATA") {
    const conflicts = checkResolution(state, a.resolution!);
    const rows = a.resolution!.choices.map((c) => {
      const k = conflicts.find((x) => x.field === c.field)!;
      return { field: c.field, choice: c.choice, value: c.choice === "LABEL" ? k.label_text : c.choice === "CLAIM" ? k.claimed : null };
    });
    const r = await io.saveResolution(obs.id, rows);
    if (!r.ok) return done(null, r.error);
    resolutions = [...resolutions.filter((x) => !r.value.some((m) => m.field === x.field)), ...r.value];
    const origin = state.pending!.origin!;
    tutorState = resolvedBaseState(state);
    action = origin.action;
    message = origin.message;
  } else {
    const conflicts = detectConflicts(snap, obs, resolutions);
    if (conflicts.length)
      return done({ ...metadataOutcome(state, { action: a.action, message: a.message }, conflicts, binding), image: image(obs, resolutions) });
  }

  // News (D-94): on the original action/message after RESOLVE and the effective symbol (UNKNOWN → none, never the old claim).
  const symbolRes = resolutions.find((r) => r.field === "symbol");
  const symbol = symbolRes ? (symbolRes.choice === "UNKNOWN" ? null : symbolRes.value) : snap.user_claimed.symbol;
  const found = a.newsAnswer ? await a.newsAnswer({ observation: obs.payload, action, message, symbol, resolved: a.action === "RESOLVE_IMAGE_METADATA" && Boolean(symbolRes),
    budget, record: (g) => track(g, "TUTOR") }) : null;
  if (found) {
    found.next = bindOutcomeState(tutorState, found.next, binding);
    found.content.sections.unshift({ kind: "OBSERVATION", text: "Gambar terlampir; pembacaan visual tidak memastikan waktu atau penyebab candle.", context_ids: [], evidence_refs: [] });
    return done({ ...found, image: image(obs, resolutions) });
  }

  // An unreadable image cannot ground a chart answer, but a news question may still use explicit user time/asset.
  if (obs.payload.quality === "UNREADABLE" || obs.payload.quality === "NOT_A_CHART")
    return done({ ...unreadableOutcome(state, state.mode, obs.payload.uncertainties, obs.payload.quality === "NOT_A_CHART"), image: image(obs) });

  // 4. Tutor: validated observation only (as untrusted data), never the image bytes.
  const lessons = retrieve(`${message} ${tutorState.pending?.question ?? ""}`);
  const confirmedLabelIds = a.selector.confirmed?.label_ids ?? [];
  const prompt = buildImagePrompt({ state: tutorState, action, message, prefs: await io.prefs(), lessons, history: await io.history(),
    context: snap.context, userClaimed: snap.user_claimed, observationId: obs.id, observation: obs.payload, confirmedLabelIds, resolutions, qualitative,
    newsEnabled: Boolean(a.newsAnswer) });
  const ctx = { state: tutorState, action, lessonIds: lessons.map((l) => l.id), context: snap.context, observationId: obs.id,
    observation: obs.payload, confirmedLabelIds, resolutions, userClaimed: snap.user_claimed, qualitative };
  const g = await generate(a.provider, { ...cfg, primaryTimeoutMs: TUTOR_TIMEOUT_MS, fallbackEnabled: false },
    { ...prompt, jsonSchema: DRAFT_JSON_SCHEMA, budget }, (t) => checkImageDraft(t, ctx), now);
  track(g, "TUTOR");
  if (!g.ok) return failed(g, "Jawaban mentor");
  const outcome = g.outcome;
  outcome.next = bindOutcomeState(tutorState, outcome.next, binding);
  outcome.image = { ...outcome.image!, resolutions };
  return done(outcome);
}

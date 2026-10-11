import type { SupabaseClient } from "@supabase/supabase-js";
import { MentorError } from "./contracts/errors";
import { ImageObservation, ImageSnapshot, type MetadataResolution, type SnapshotBinding } from "./contracts/context";
import { DRAFT_JSON_SCHEMA, type Action, type LearningState, type MetadataConflict, type TurnRequest } from "./contracts/turn";
import type { Preferences } from "./contracts/preferences";
import { buildImagePrompt, buildObserverPrompt, OBSERVATION_JSON_SCHEMA, OBSERVATION_SCHEMA_VERSION, OBSERVER_VERSION, type HistoryItem } from "./core/compile";
import type { MentorConfig } from "./core/config";
import { generate, newImageBudget, type CallRecord, type GenerateResult } from "./core/generate";
import { metadataOutcome, resolvedBaseState, unreadableOutcome, type ImageOutcome } from "./core/state";
import { checkImageDraft, checkObservation } from "./core/validate";
import { bindOutcomeState } from "./context/historical";
import { retrieve } from "./knowledge/retrieve";
import type { Provider } from "./providers/gemini";
import { rpc } from "./storage/rpc";

// TA3 observer → tutor for one claimed image attempt (docs/phases/TA3.md §3–§5). No DB transaction is open
// while a provider runs; every write after the claim goes through a fenced RPC (token + live lease).

export const IMAGE_LEASE_SECONDS = 75; // > 60 s shared deadline
const OBSERVER_TIMEOUT_MS = 25_000;
const TUTOR_TIMEOUT_MS = 20_000;
const OBSERVER_MAX_OUTPUT = 1_500; // candidate, unmeasured
const CONFIRMABLE = new Set(["PRICE_AXIS", "PRICE_TAG", "SYMBOL", "TIMEFRAME"]);

export type ObserverConfig = { observer_version: string; observation_schema_version: number; model_requested: string };
export const observerConfig = (cfg: MentorConfig): ObserverConfig =>
  ({ observer_version: OBSERVER_VERSION, observation_schema_version: OBSERVATION_SCHEMA_VERSION, model_requested: cfg.primaryModel });
export const imageBinding = (attachmentId: string): SnapshotBinding => ({ snapshot_id: attachmentId, context_id: `ctx_img_${attachmentId.slice(0, 8)}` });

type StoredObservation = { id: string; payload: ImageObservation };
type ImageSelector = Extract<TurnRequest["contexts"][number], { source_type: "UPLOADED_IMAGE" }>;

/** The compatible observation for this snapshot and observer config (TA3 §4.3), or null. */
export async function compatibleObservation(db: SupabaseClient, userId: string, snapshotId: string, cfg: ObserverConfig, sha256: string | null): Promise<StoredObservation | null> {
  let q = db.from("mentor_image_observations").select("id, payload").eq("owner_id", userId).eq("snapshot_id", snapshotId)
    .eq("observer_version", cfg.observer_version).eq("observation_schema_version", cfg.observation_schema_version).eq("model_requested", cfg.model_requested);
  if (sha256) q = q.eq("image_sha256", sha256);
  const { data, error } = await q.maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { id: data.id, payload: ImageObservation.parse(data.payload) } : null;
}

/** Confirmed labels must come from exactly this observation and be price/symbol/timeframe labels (TA3 §4.5). */
export function checkConfirmation(sel: ImageSelector, obs: StoredObservation | null) {
  if (!sel.confirmed) return;
  const labels = new Map(obs?.payload.readable_labels.map((l) => [l.id, l.kind]) ?? []);
  if (!obs || sel.confirmed.observation_id !== obs.id || sel.confirmed.label_ids.some((id) => !labels.has(id)))
    throw new MentorError("CONTEXT_CHANGED", "Label berasal dari pembacaan gambar lama/lain. Pilih ulang label yang ingin dikonfirmasi.", false);
  if (sel.confirmed.label_ids.some((id) => !CONFIRMABLE.has(labels.get(id)!)))
    throw new MentorError("INVALID_INPUT", "Hanya label harga, symbol atau timeframe yang bisa dikonfirmasi.");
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

/** Latest resolution per field from COMPLETED resolve turns: a resolved field never raises the same conflict again. */
export async function effectiveResolutions(db: SupabaseClient, userId: string, snapshotId: string): Promise<MetadataResolution[]> {
  const { data, error } = await db.from("mentor_image_resolutions")
    .select("field, choice, value, observation_id, turn_id, created_at, mentor_turns!inner(status)")
    .eq("owner_id", userId).eq("snapshot_id", snapshotId).eq("mentor_turns.status", "COMPLETED").order("created_at");
  if (error) throw new Error(error.message);
  const latest = new Map<string, MetadataResolution>();
  for (const r of data ?? []) latest.set(r.field, { field: r.field, choice: r.choice, value: r.value, observation_id: r.observation_id, turn_id: r.turn_id });
  return [...latest.values()];
}

const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
export function detectConflicts(snap: ImageSnapshot, obs: StoredObservation, resolved: MetadataResolution[]): MetadataConflict[] {
  const out: MetadataConflict[] = [];
  for (const field of ["symbol", "timeframe"] as const) {
    const claimed = snap.user_claimed[field];
    const labelId = field === "symbol" ? obs.payload.symbol_label : obs.payload.timeframe_label;
    const label = obs.payload.readable_labels.find((l) => l.id === labelId);
    if (!claimed || !label || resolved.some((r) => r.field === field) || norm(claimed) === norm(label.text)) continue;
    out.push({ field, claimed, label_id: label.id, label_text: label.text, observation_id: obs.id });
  }
  return out;
}

/** Provider calls made so far in this attempt; owned by the caller so a throw after a provider call keeps them for finish/log. */
export type ImageTrace = { calls: CallRecord[]; modelUsed: string | null; modelResolved: string | null };
export type ImageAttempt = { outcome: ImageOutcome | null; failure: MentorError | null };

type Turn = { id: string; action: Action; user_message: string; attempt_token: string; preferences_revision: number };

export async function runImageAttempt(a: {
  db: SupabaseClient; userId: string; conversationId: string; turn: Turn; snapshotId: string; state: LearningState;
  selector: ImageSelector; resolution: TurnRequest["resolution"]; provider: Provider; cfg: MentorConfig;
  prefs: () => Promise<Preferences>; history: () => Promise<HistoryItem[]>; now: () => number; trace: ImageTrace;
}): Promise<ImageAttempt> {
  const { db, userId, turn, snapshotId, state, cfg, now, trace } = a;
  const budget = newImageBudget(now());
  const done = (outcome: ImageOutcome | null, failure: MentorError | null = null): ImageAttempt => ({ outcome, failure });
  const failed = (g: Extract<GenerateResult<unknown>, { ok: false }>, what: string) =>
    done(null, new MentorError(g.code, g.code === "OUTPUT_INVALID" ? `${what} tidak lolos validasi.` : "Mentor sedang tidak tersedia.", g.retryable));
  const track = (g: GenerateResult<unknown>, stage: CallRecord["stage"]) => {
    trace.calls.push(...g.calls.map((c) => ({ ...c, stage })));
    trace.modelUsed = g.modelUsed ?? trace.modelUsed;
    trace.modelResolved = g.modelResolved;
  };

  const { data: row, error } = await db.from("mentor_snapshots").select("payload").eq("id", snapshotId).eq("owner_id", userId).eq("conversation_id", a.conversationId).single();
  if (error) throw new Error(error.message);
  const snap = ImageSnapshot.parse(row.payload);
  const binding = imageBinding(snapshotId);
  const ocfg = observerConfig(cfg);
  const image = (o: StoredObservation, resolutions: MetadataResolution[] = []) => ({ observation_id: o.id, quality: o.payload.quality, evidence: [], resolutions });

  // 1. Observation: compatible cache first (retry/follow-up/resolve → 0 observer calls).
  let obs = await compatibleObservation(db, userId, snapshotId, ocfg, snap.fixture_hash);
  if (!obs) {
    if (turn.action === "RESOLVE_IMAGE_METADATA")
      return done(null, new MentorError("CONTEXT_CHANGED", "Pembacaan gambar yang dipakai konflik ini sudah berubah. Kirim ulang pertanyaanmu.", false));
    const { data: att, error: e2 } = await db.from("mentor_attachments").select("mime, bytes")
      .eq("id", snapshotId).eq("owner_id", userId).eq("status", "SENT").gt("expires_at", new Date().toISOString()).maybeSingle();
    if (e2) throw new Error(e2.message);
    if (!att?.bytes) return done(null, new MentorError("CONTEXT_UNAVAILABLE", "Gambar sudah dihapus atau kedaluwarsa.", false));
    const data = Buffer.from((att.bytes as string).slice(2), "hex").toString("base64");
    const g = await generate(a.provider, { ...cfg, primaryTimeoutMs: OBSERVER_TIMEOUT_MS, maxOutputTokens: OBSERVER_MAX_OUTPUT, fallbackEnabled: false, requireResolvedModel: true },
      { ...buildObserverPrompt(), jsonSchema: OBSERVATION_JSON_SCHEMA, image: { mime: att.mime, data }, budget }, checkObservation, now);
    track(g, "OBSERVER");
    if (!g.ok) return failed(g, "Pembacaan gambar");
    // Unknown (null) or different model → never stored as a compatible observation.
    if (g.modelResolved !== ocfg.model_requested)
      return done(null, new MentorError("PROVIDER_UNAVAILABLE", "Model pembaca gambar tidak dapat dipastikan; hasil tidak dipakai.", false));
    const saved = await rpc<{ outcome: string; observation?: { id: string; payload: unknown } }>(db, "mentor_save_observation", {
      p_owner: userId, p_turn: turn.id, p_attempt_token: turn.attempt_token, p_snapshot: snapshotId,
      p_identity: { ...ocfg, model_resolved: g.modelResolved }, p_payload: g.outcome,
    });
    if (saved.outcome === "STALE_ATTEMPT") return done(null, new MentorError("TURN_ACTIVE", "Attempt ini sudah digantikan; muat ulang percakapan."));
    if (saved.outcome === "CONTEXT_UNAVAILABLE") return done(null, new MentorError("CONTEXT_UNAVAILABLE", "Gambar sudah dihapus atau kedaluwarsa.", false));
    if (saved.outcome !== "OK") return done(null, new MentorError("STATE_CONFLICT", `Konfigurasi pembaca gambar berubah (${saved.outcome}).`, false));
    obs = { id: saved.observation!.id, payload: ImageObservation.parse(saved.observation!.payload) };
  }

  // 2. Confirmations are bound to the observation actually used.
  checkConfirmation(a.selector, obs);

  // 3. Quality gate: no tutor for an unreadable image or a non-chart.
  if (obs.payload.quality === "UNREADABLE" || obs.payload.quality === "NOT_A_CHART")
    return done({ ...unreadableOutcome(state, state.mode, obs.payload.uncertainties, obs.payload.quality === "NOT_A_CHART"), image: image(obs) });

  // 4. Metadata: conflict → METADATA pending (no tutor); RESOLVE → store choices, then run the original action.
  let resolutions = await effectiveResolutions(db, userId, snapshotId);
  let tutorState = state;
  let action = turn.action;
  let message = turn.user_message;
  if (turn.action === "RESOLVE_IMAGE_METADATA") {
    const conflicts = checkResolution(state, a.resolution!);
    const rows = a.resolution!.choices.map((c) => {
      const k = conflicts.find((x) => x.field === c.field)!;
      return { field: c.field, choice: c.choice, value: c.choice === "LABEL" ? k.label_text : c.choice === "CLAIM" ? k.claimed : null };
    });
    const r = await rpc<{ outcome: string; rows?: MetadataResolution[] }>(db, "mentor_save_resolution", {
      p_owner: userId, p_turn: turn.id, p_attempt_token: turn.attempt_token, p_snapshot: snapshotId, p_observation: obs.id, p_rows: rows,
    });
    if (r.outcome === "STALE_ATTEMPT") return done(null, new MentorError("TURN_ACTIVE", "Attempt ini sudah digantikan; muat ulang percakapan."));
    if (r.outcome !== "OK") return done(null, new MentorError(r.outcome === "CONTEXT_UNAVAILABLE" ? "CONTEXT_UNAVAILABLE" : "CONTEXT_CHANGED", "Gambar atau pembacaannya sudah berubah.", false));
    const mine = r.rows!.map(({ field, choice, value, observation_id, turn_id }) => ({ field, choice, value, observation_id, turn_id }));
    resolutions = [...resolutions.filter((x) => !mine.some((m) => m.field === x.field)), ...mine];
    const origin = state.pending!.origin!;
    tutorState = resolvedBaseState(state);
    action = origin.action;
    message = origin.message;
  } else {
    const conflicts = detectConflicts(snap, obs, resolutions);
    if (conflicts.length)
      return done({ ...metadataOutcome(state, { action: turn.action, message: turn.user_message }, conflicts, binding), image: image(obs, resolutions) });
  }

  // 5. Tutor: validated observation only (as untrusted data), never the image bytes.
  const lessons = retrieve(`${message} ${tutorState.pending?.question ?? ""}`);
  const confirmedLabelIds = a.selector.confirmed?.label_ids ?? [];
  const prompt = buildImagePrompt({ state: tutorState, action, message, prefs: await a.prefs(), lessons, history: await a.history(),
    context: snap.context, userClaimed: snap.user_claimed, observationId: obs.id, observation: obs.payload, confirmedLabelIds, resolutions });
  const ctx = { state: tutorState, action, lessonIds: lessons.map((l) => l.id), context: snap.context, observationId: obs.id, observation: obs.payload, confirmedLabelIds,
    resolvedValues: resolutions.flatMap((r) => (r.value ? [r.value] : [])) };
  const g = await generate(a.provider, { ...cfg, primaryTimeoutMs: TUTOR_TIMEOUT_MS, fallbackEnabled: false },
    { ...prompt, jsonSchema: DRAFT_JSON_SCHEMA, budget }, (t) => checkImageDraft(t, ctx), now);
  track(g, "TUTOR");
  if (!g.ok) return failed(g, "Jawaban mentor");
  const outcome = g.outcome;
  outcome.next = bindOutcomeState(tutorState, outcome.next, binding);
  outcome.image = { ...outcome.image!, resolutions };
  return done(outcome);
}

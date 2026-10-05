import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MentorError, type ErrorCode } from "./contracts/errors";
import { DEFAULT_PREFERENCES, Preferences, PreferencesPut } from "./contracts/preferences";
import {
  DRAFT_JSON_SCHEMA,
  INITIAL_STATE,
  RESPONSE_SCHEMA_VERSION,
  TEXT_ONLY_CONTEXT,
  TurnRequest,
  type Action,
  type Envelope,
  type LearningState,
} from "./contracts/turn";
import { buildPrompt, checkAdditionalInstruction, PROMPT_VERSION, type HistoryItem } from "./core/compile";
import type { MentorConfig } from "./core/config";
import { generate, type CallRecord } from "./core/generate";
import { checkRequest, deterministicOutcome, needsProvider, type Outcome } from "./core/state";
import { checkDraft } from "./core/validate";
import { KNOWLEDGE_VERSION, retrieve } from "./knowledge/retrieve";
import type { Provider } from "./providers/gemini";

// Every function takes the session-verified userId and filters by owner. Callers never pass a user id from the request body.

const LEASE_SECONDS = 45; // > 30s attempt deadline; an expired lease is recovered on the next claim
const HISTORY_TURNS = 8;
const pseudonym = (userId: string) => createHash("sha256").update(userId).digest("hex").slice(0, 12);

async function rpc<T = Record<string, unknown>>(db: SupabaseClient, fn: string, args: object): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as T;
}

async function ownedConversation(db: SupabaseClient, userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new MentorError("NOT_FOUND", "Percakapan tidak ditemukan.");
  const { data, error } = await db
    .from("mentor_conversations")
    .select("id, state, state_version")
    .eq("id", id)
    .eq("owner_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new MentorError("NOT_FOUND", "Percakapan tidak ditemukan.");
  return data as { id: string; state: LearningState; state_version: number };
}

export async function createConversation(db: SupabaseClient, userId: string, title: string | null = null) {
  const { data, error } = await db
    .from("mentor_conversations")
    .insert({ owner_id: userId, title: title?.slice(0, 120) ?? null, state: INITIAL_STATE })
    .select("id, state, state_version")
    .single();
  if (error) throw new Error(error.message);
  return { conversation_id: data.id as string, state: data.state as LearningState, state_version: data.state_version as number };
}

export async function deleteConversation(db: SupabaseClient, userId: string, id: string) {
  await ownedConversation(db, userId, id);
  const { error } = await db.from("mentor_conversations").delete().eq("id", id).eq("owner_id", userId);
  if (error) throw new Error(error.message);
  return { deleted: true };
}

export async function getConversation(db: SupabaseClient, userId: string, id: string, cursor: string | null, limit = 25) {
  const conv = await ownedConversation(db, userId, id);
  let q = db
    .from("mentor_turns")
    .select("id, client_turn_id, action, user_message, status, envelope, error, attempt_count, lease_expires_at, created_at")
    .eq("conversation_id", id)
    .eq("owner_id", userId)
    .order("created_at", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 100));
  if (cursor) q = q.lt("created_at", cursor);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  return {
    conversation_id: conv.id,
    state: conv.state,
    state_version: conv.state_version,
    turns: rows.reverse().map((t) => {
      // A PENDING turn whose lease expired is dead; the next claim recovers it, so offer retry.
      const expired = t.status === "PENDING" && new Date(t.lease_expires_at).getTime() < Date.now();
      const error = expired ? { code: "PROVIDER_TIMEOUT", message: "Attempt kedaluwarsa.", retryable: true } : t.error;
      return {
        turn_id: t.id,
        client_turn_id: t.client_turn_id,
        action: t.action,
        user_message: t.user_message,
        status: expired ? "FAILED" : t.status,
        envelope: t.envelope, // only ever written after validation
        error: error ? { code: error.code, message: error.message, retryable: Boolean(error.retryable) && t.attempt_count < 2 } : null,
        created_at: t.created_at,
      };
    }),
    next_cursor: rows.length === limit ? rows[0].created_at : null,
  };
}

export async function getPreferences(db: SupabaseClient, userId: string): Promise<{ config: Preferences; revision: number }> {
  const { data, error } = await db
    .from("mentor_preference_revisions")
    .select("revision, config")
    .eq("user_id", userId)
    .order("revision", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { config: data.config, revision: data.revision } : { config: DEFAULT_PREFERENCES, revision: 0 };
}

async function preferencesAt(db: SupabaseClient, userId: string, revision: number): Promise<Preferences> {
  if (revision === 0) return DEFAULT_PREFERENCES;
  const { data, error } = await db
    .from("mentor_preference_revisions")
    .select("config")
    .eq("user_id", userId)
    .eq("revision", revision)
    .single();
  if (error) throw new Error(error.message);
  return data.config;
}

export async function savePreferences(db: SupabaseClient, userId: string, body: unknown) {
  const parsed = PreferencesPut.safeParse(body);
  if (!parsed.success) throw new MentorError("INVALID_INPUT", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  const reasons = checkAdditionalInstruction(parsed.data.config.additional_instruction);
  if (reasons.length) throw new MentorError("PREFERENCES_UNSUPPORTED", `Instruksi tambahan tidak didukung: ${reasons.join(" ")}`);
  const r = await rpc<{ outcome: string; revision?: number; latest?: number }>(db, "mentor_save_preferences", {
    p_owner: userId,
    p_config: parsed.data.config,
    p_expected_revision: parsed.data.expected_revision,
  });
  if (r.outcome === "PREFERENCES_CONFLICT")
    throw new MentorError("PREFERENCES_CONFLICT", `Preferensi sudah berubah (revision ${r.latest}). Muat ulang lalu simpan lagi.`);
  return { config: parsed.data.config, revision: r.revision! };
}

type TurnRow = {
  id: string;
  action: Action;
  user_message: string;
  preferences_revision: number;
  attempt_token: string;
  attempt_count: number;
  envelope: Envelope | null;
};

const CLAIM_ERRORS: Record<string, [ErrorCode, string, boolean?]> = {
  NOT_FOUND: ["NOT_FOUND", "Percakapan tidak ditemukan."],
  IDEMPOTENCY_CONFLICT: ["IDEMPOTENCY_CONFLICT", "client_turn_id sudah dipakai untuk pesan lain."],
  TURN_ACTIVE: ["TURN_ACTIVE", "Masih ada pesan yang sedang diproses di percakapan ini."],
  NOT_RETRYABLE: ["STATE_CONFLICT", "Pesan ini tidak bisa diulang lagi. Kirim sebagai pesan baru.", false],
  STALE: ["STATE_CONFLICT", "Percakapan sudah berubah sejak pesan ini gagal. Kirim sebagai pesan baru.", false],
  VERSION_CHANGED: ["STATE_CONFLICT", "Versi prompt/materi/schema mentor sudah berubah sejak pesan ini dibuat. Pesan lama tidak diulang dengan versi baru; kirim sebagai pesan baru.", false],
  PREFERENCES_CONFLICT: ["PREFERENCES_CONFLICT", "Preferensi sudah berubah. Muat ulang preferensi lalu kirim lagi."],
  STATE_CONFLICT: ["STATE_CONFLICT", "Percakapan berubah di tab lain. Muat ulang percakapan."],
  RATE_LIMITED: ["RATE_LIMITED", "Batas harian pesan mentor tercapai."],
};

export type TurnDeps = { provider: Provider | null; cfg: MentorConfig; requestId: string; log?: (line: object) => void };

export async function runTurn(db: SupabaseClient, userId: string, conversationId: string, body: unknown, deps: TurnDeps): Promise<Envelope> {
  if (body && typeof body === "object" && "attachment_id" in body)
    throw new MentorError("FEATURE_UNAVAILABLE", "Upload gambar belum tersedia di tahap ini.");
  const parsed = TurnRequest.safeParse(body);
  if (!parsed.success) throw new MentorError("INVALID_INPUT", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  const req = parsed.data;
  if (req.contexts.some((c) => c.source_type !== "TEXT_ONLY"))
    throw new MentorError("FEATURE_UNAVAILABLE", "Konteks chart/gambar belum tersedia di tahap ini.");

  // 1. ownership, 2. resolve existing turn before revision/state checks.
  const conv = await ownedConversation(db, userId, conversationId);
  const { data: existing, error: existingErr } = await db
    .from("mentor_turns")
    .select("status")
    .eq("conversation_id", conversationId)
    .eq("owner_id", userId)
    .eq("client_turn_id", req.client_turn_id)
    .maybeSingle();
  if (existingErr) throw new Error(existingErr.message);
  if (!existing) checkRequest(conv.state, req.action, req.message);
  if ((!existing || existing.status === "FAILED") && needsProvider(req.action, req.message) && !deps.provider)
    throw new MentorError("PROVIDER_UNCONFIGURED", "Mentor AI belum dikonfigurasi di server (GEMINI_API_KEY kosong).");

  const claim = await rpc<{ outcome: string; turn?: TurnRow; state?: LearningState }>(db, "mentor_claim_turn", {
    p_owner: userId,
    p_conversation: conversationId,
    p_client_turn_id: req.client_turn_id,
    p_request_hash: createHash("sha256").update(JSON.stringify([req.action, req.message, req.contexts.map((c) => c.source_type)])).digest("hex"),
    p_action: req.action,
    p_message: req.message,
    p_context_refs: [TEXT_ONLY_CONTEXT],
    p_expected_state_version: req.expected_state_version,
    p_preferences_revision: req.preferences_revision,
    p_knowledge_version: KNOWLEDGE_VERSION,
    p_prompt_version: PROMPT_VERSION,
    p_schema_version: RESPONSE_SCHEMA_VERSION,
    p_needs_provider: needsProvider(req.action, req.message),
    p_daily_limit: deps.cfg.dailyTurnLimit,
    p_lease_seconds: LEASE_SECONDS,
  });
  if (claim.outcome === "REPLAY") return claim.turn!.envelope!; // no provider call, no quota
  if (claim.outcome !== "CLAIMED") {
    const [code, msg, retryable] = CLAIM_ERRORS[claim.outcome] ?? ["STATE_CONFLICT", claim.outcome];
    throw new MentorError(code, msg, retryable);
  }

  // From here on use the bound input stored on the turn (a retry keeps its original message/revision).
  const turn = claim.turn!;
  const state = claim.state!;
  const action = turn.action;
  const message = turn.user_message;
  let outcome: Outcome | null = null;
  let calls: CallRecord[] = [];
  let modelUsed: string | null = null;
  let fallbackReason: string | null = null;
  let failure: MentorError | null = null;

  try {
    if (turn.attempt_count === 1) checkRequest(state, action, message); // state may have moved since the pre-read
    if (!needsProvider(action, message)) {
      outcome = deterministicOutcome(state, action);
    } else {
      const prefs = await preferencesAt(db, userId, turn.preferences_revision);
      const lessons = retrieve(`${message} ${state.pending?.question ?? ""}`);
      const prompt = buildPrompt({ state, action, message, prefs, lessons, history: await history(db, userId, conversationId) });
      const ctx = { state, action, lessonIds: lessons.map((l) => l.id), contextIds: [TEXT_ONLY_CONTEXT.context_id] };
      const r = await generate(deps.provider!, deps.cfg, { ...prompt, jsonSchema: DRAFT_JSON_SCHEMA }, (text) => checkDraft(text, ctx));
      calls = r.calls;
      modelUsed = r.modelUsed;
      fallbackReason = r.fallbackReason;
      if (r.ok) outcome = r.outcome;
      else failure = new MentorError(r.code, r.code === "OUTPUT_INVALID" ? "Jawaban mentor tidak lolos validasi." : "Mentor sedang tidak tersedia.", r.retryable);
    }
  } catch (e) {
    // Any post-claim error must release the turn (FAILED), not leave it PENDING until the lease expires.
    outcome = null;
    failure = e instanceof MentorError ? e : new MentorError("INTERNAL", "Terjadi kesalahan server.");
    if (!(e instanceof MentorError)) console.error(JSON.stringify({ event: "mentor_error", request_id: deps.requestId, message: String(e) }));
  }

  const envelope: Envelope | null = outcome && {
    request_id: deps.requestId,
    turn_id: turn.id,
    conversation_id: conversationId,
    status: outcome.status,
    contexts: [TEXT_ONLY_CONTEXT],
    preferences_revision: turn.preferences_revision,
    knowledge_version: KNOWLEDGE_VERSION,
    response_schema_version: RESPONSE_SCHEMA_VERSION,
    content: outcome.content,
    annotations: [],
    state: outcome.next,
    state_version: -1, // set atomically by mentor_finish_turn
    error: null,
  };
  const fin = await rpc<{ outcome: string; state_version?: number }>(db, "mentor_finish_turn", {
    p_owner: userId,
    p_turn: turn.id,
    p_attempt_token: turn.attempt_token,
    p_status: outcome ? outcome.status : "FAILED",
    p_envelope: envelope,
    p_state: outcome?.next ?? null,
    p_error: failure && { code: failure.code, message: failure.message, retryable: failure.retryable },
    p_model_used: modelUsed,
    p_fallback_reason: fallbackReason,
    p_calls: calls,
  });

  (deps.log ?? ((l) => console.log(JSON.stringify(l))))({
    event: "mentor_turn",
    request_id: deps.requestId,
    owner: pseudonym(userId),
    turn_id: turn.id,
    attempt: turn.attempt_count,
    action,
    status: fin.outcome === "OK" ? (outcome?.status ?? "FAILED") : fin.outcome,
    code: failure?.code ?? null,
    model_requested: needsProvider(action, message) ? deps.cfg.primaryModel : null,
    model_used: modelUsed,
    fallback_reason: fallbackReason,
    call_count: calls.length,
    calls: calls.map(({ purpose, model, outcome: o, error_class, latency_ms, input_tokens, output_tokens }) => ({
      purpose, model, outcome: o, error_class, latency_ms, input_tokens, output_tokens,
    })),
    preferences_revision: turn.preferences_revision,
    knowledge_version: KNOWLEDGE_VERSION,
    prompt_version: PROMPT_VERSION,
    schema_version: RESPONSE_SCHEMA_VERSION,
  });

  if (fin.outcome === "STALE_ATTEMPT") throw new MentorError("TURN_ACTIVE", "Attempt ini sudah digantikan; muat ulang percakapan.");
  if (fin.outcome === "STATE_CONFLICT") throw new MentorError("STATE_CONFLICT", "Percakapan berubah selama diproses.", false);
  if (fin.outcome === "NOT_FOUND") throw new MentorError("NOT_FOUND", "Percakapan tidak ditemukan.");
  if (fin.outcome !== "OK") throw new Error(`mentor_finish_turn: ${fin.outcome}`);
  if (failure) throw failure;
  return { ...envelope!, state_version: fin.state_version! };
}

async function history(db: SupabaseClient, userId: string, conversationId: string): Promise<HistoryItem[]> {
  const { data, error } = await db
    .from("mentor_turns")
    .select("user_message, envelope")
    .eq("conversation_id", conversationId)
    .eq("owner_id", userId)
    .in("status", ["COMPLETED", "OUT_OF_SCOPE", "NEEDS_CONTEXT"])
    .order("created_at", { ascending: false })
    .limit(HISTORY_TURNS);
  if (error) throw new Error(error.message);
  return (data ?? []).reverse().map((t) => {
    const c = (t.envelope as Envelope).content;
    const text = c ? [...c.sections.map((s) => s.text), c.follow_up ?? ""].join(" ").slice(0, 600) : "";
    return { user: t.user_message, mentor: text };
  });
}

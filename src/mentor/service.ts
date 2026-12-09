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
import { buildPrompt, checkAdditionalInstruction, HISTORY_TURNS, IMAGE_PROMPT_VERSION, PROMPT_VERSION, toHistoryItem, type HistoryItem } from "./core/compile";
import { checkConfirmation, checkResolution, compatibleObservation, IMAGE_LEASE_SECONDS, imageBinding, observationMatches, observerConfig, RESOLVED_TURN, runImageAttempt, type ImageTrace, type ObserverConfig } from "./image-turn";
import { priceConfirmable, reviewedImageSha256 } from "./context/reviewed-image";
import { loadConfig, providerIdentity, type MentorConfig } from "./core/config";
import type { Attempt, LivePermit } from "./core/local-live";
import { generate, type Budget, type CallRecord, type GenerateResult } from "./core/generate";
import { checkRequest, deterministicOutcome, needsProvider, type ImageOutcome, type Outcome } from "./core/state";
import { checkDraft } from "./core/validate";
import { KNOWLEDGE_VERSION, retrieve } from "./knowledge/retrieve";
import type { Provider } from "./providers/gemini";
import { z } from "zod";
import { HistoricalSnapshot, ImageObservation, safeEnvelope, safeObservation, type ContextRef } from "./contracts/context";
import { FIXTURE_ID, makeSnapshot, checkContextBinding, bindOutcomeState } from "./context/historical";
import { requireHistoricalAccess } from "./context/historical-access";
import { processImage } from "./context/image";
import { rpc } from "./storage/rpc";
import { logError } from "./core/log";
import { buildMarketPrompt, checkMarketDraft, INTERNAL_ONLY, MARKET_PROMPT_VERSION, marketOutcome, marketPayload, routeMarket, type MarketPayload, type MarketRequest } from "./market/chat";
import { marketConfig, type MarketDeps } from "./market/data";
import { bindNews, buildNewsPrompt, cachedNews, checkNewsDraft, NEWS_PROMPT_VERSION, newsOutcome, routeNews, withImageTime, type NewsPlan, type NewsRequest, type NewsResult, type NewsSearch } from "./news";

// Every function takes the session-verified userId and filters by owner. Callers never pass a user id from the request body.

const LEASE_SECONDS = 45; // > 30s attempt deadline; an expired lease is recovered on the next claim
const pseudonym = (userId: string) => createHash("sha256").update(userId).digest("hex").slice(0, 12);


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

export async function listConversations(db: SupabaseClient, userId: string) {
  const { data, error } = await db.from("mentor_conversations").select("id,title,created_at")
    .eq("owner_id", userId).order("created_at", { ascending: false }).limit(25);
  if (error) throw new Error(error.message);
  return { conversations: data ?? [] };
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

export async function getConversation(db: SupabaseClient, userId: string, id: string, cursor: string | null, limit = 25, cfg: MentorConfig = loadConfig()) {
  const conv = await ownedConversation(db, userId, id);
  let q = db
    .from("mentor_turns")
    .select("id, client_turn_id, action, user_message, context_refs, request_input, status, envelope, error, attempt_count, lease_expires_at, created_at")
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
        contexts: t.context_refs,
        // Original selectors/resolution for a retry with identical input; null for turns created before D-59 review.
        request: (t.request_input ?? null) as { contexts: TurnRequest["contexts"]; resolution: TurnRequest["resolution"] } | null,
        status: expired ? "FAILED" : t.status,
        envelope: safeEnvelope(t.envelope), // validated when written; observation estimates masked on read (old rows too)
        error: error ? { code: error.code, message: error.message, retryable: Boolean(error.retryable) && t.attempt_count < 2 } : null,
        created_at: t.created_at,
      };
    }),
    next_cursor: rows.length === limit ? rows[0].created_at : null,
    ...(await imageRestore(db, userId, id, observerConfig(cfg))),
  };
}

/**
 * TA3 restore without bytes: every image of the conversation with attachment status, frozen context/claims,
 * observations and resolutions (effective = its RESOLVE turn completed). `draft` = the unsent preview, if any.
 */
async function imageRestore(db: SupabaseClient, userId: string, conversationId: string, ocfg: ObserverConfig) {
  const q = async <T>(p: PromiseLike<{ data: T[] | null; error: { message: string } | null }>) => {
    const { data, error } = await p;
    if (error) throw new Error(error.message);
    return data ?? [];
  };
  const atts = await q(db.from("mentor_attachments").select("id, status, mime, byte_size, width, height, created_at, sent_at, expires_at, sha256")
    .eq("conversation_id", conversationId).eq("owner_id", userId).order("created_at"));
  const now = Date.now();
  const view = (a: (typeof atts)[number]) => ({ attachment_id: a.id, status: a.status, mime: a.mime, byte_size: a.byte_size, width: a.width, height: a.height,
    created_at: a.created_at, sent_at: a.sent_at, expires_at: a.expires_at, sha256: a.sha256, // owner's own image; lets the UI tell the live-test image apart
    available: ["DRAFT", "SENT"].includes(a.status) && new Date(a.expires_at).getTime() > now }); // false → label "kedaluwarsa/dihapus"
  const draft = atts.find((a) => a.status === "DRAFT");
  const sentIds = atts.filter((a) => a.status !== "DRAFT").map((a) => a.id);
  if (!sentIds.length) return { images: [], draft: draft ? view(draft) : null };
  const reviewed = await reviewedImageSha256();
  const [snaps, obs, res] = await Promise.all([
    q(db.from("mentor_snapshots").select("id, payload").eq("owner_id", userId).in("id", sentIds)),
    q(db.from("mentor_image_observations").select("id, snapshot_id, payload, observer_version, observation_schema_version, provider, model_requested, image_sha256, created_at")
      .eq("owner_id", userId).in("snapshot_id", sentIds).order("created_at")),
    q(db.from("mentor_image_resolutions").select("snapshot_id, observation_id, turn_id, field, choice, value, created_at, mentor_turns!inner(status)")
      .eq("owner_id", userId).in("snapshot_id", sentIds).order("created_at")),
  ]);
  return {
    draft: draft ? view(draft) : null,
    images: atts.filter((a) => a.status !== "DRAFT").map((a) => {
      const s = snaps.find((x) => x.id === a.id)?.payload;
      return {
        snapshot_id: a.id, attachment: view(a), context: s?.context ?? null, user_claimed: s?.user_claimed ?? null,
        price_confirmable: Boolean(s?.fixture_hash) && s.fixture_hash === reviewed, // D-66: server decides from the snapshot hash; missing → false
        // estimates masked; active = the reading the next attempt would reuse (same cache contract as the pipeline), D-68 review F1
        observations: obs.filter((o) => o.snapshot_id === a.id).map(({ provider: _p, image_sha256: _h, ...o }) => ({ ...o, payload: safeObservation(ImageObservation.parse(o.payload)),
          active: observationMatches({ ...o, provider: _p, image_sha256: _h }, ocfg, s?.fixture_hash ?? null) })),
        resolutions: res.filter((r) => r.snapshot_id === a.id).map(({ mentor_turns, ...r }) =>
          ({ ...r, effective: RESOLVED_TURN.includes([mentor_turns].flat()[0]?.status) })), // many-to-one embed: object at runtime
      };
    }),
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
  context_refs: ContextRef[];
  prompt_version: string;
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
  CONTEXT_CHANGED: ["CONTEXT_CHANGED", "Pertanyaan memakai snapshot lama. Pulihkan chart tersebut atau keluar panduan.", false],
  CONTEXT_UNAVAILABLE: ["CONTEXT_UNAVAILABLE", "Snapshot tidak cocok atau tidak tersedia.", false],
};

/**
 * Idempotency hash of the bound input. TEXT/PLATFORM keep the exact pre-TA3 encoding so stored turns still match.
 * Image selectors hash attachment, claims and confirmed labels (unique, sorted) — TA3 §4.1.
 */
export function requestHashOf(req: Pick<TurnRequest, "action" | "message" | "contexts"> & { resolution?: TurnRequest["resolution"] }): string {
  // RESOLVE: observation_id + the sorted fields identify the pending conflict (snapshot and observation are immutable).
  const resolution = req.resolution && { observation_id: req.resolution.observation_id,
    choices: [...req.resolution.choices].sort((a, b) => a.field.localeCompare(b.field)).map(({ field, choice }) => ({ field, choice })) };
  return createHash("sha256").update(JSON.stringify([req.action, req.message, req.contexts.map(c =>
    c.source_type === "PLATFORM_DATA" ? { source_type: c.source_type, context_id: c.context_id, snapshot_id: c.snapshot_id }
    : c.source_type === "UPLOADED_IMAGE" ? { source_type: c.source_type, attachment_id: c.attachment_id, user_symbol: c.user_symbol, user_timeframe: c.user_timeframe,
        confirmed: c.confirmed && { observation_id: c.confirmed.observation_id, label_ids: [...new Set(c.confirmed.label_ids)].sort() } }
    : c.source_type), ...(resolution ? [resolution] : [])])).digest("hex");
}

/** Continue only the immediately preceding news turn, within this owner and conversation. */
export async function priorNewsRequest(db: SupabaseClient, userId: string, conversationId: string, turnId: string): Promise<NewsRequest | null> {
  const { data, error } = await db.from("mentor_turns").select("status, envelope").eq("owner_id", userId).eq("conversation_id", conversationId)
    .neq("id", turnId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  if (data?.status === "NEEDS_CONTEXT") return data.envelope?.news_request ?? null;
  if (data?.status !== "COMPLETED" || !data.envelope?.news) return null;
  if (data.envelope.news.assumedYear && data.envelope.news_request) return { ...data.envelope.news_request,
    fields: { ...data.envelope.news_request.fields, year: data.envelope.news.assumedYear }, yearOnly: true, followUp: true };
  const news = data.envelope.news as NewsResult;
  const asset = news.query.replace(/ (?:\d{4}-\d{2}-\d{2} market announcement|latest) news$/, "");
  const fields: NewsRequest["fields"] = { asset, ...(news.instrument ? { instrument: news.instrument } : {}),
    ...(news.latestHours ? news.eventDay ? { today: true, todayAt: Date.parse(news.candleTime), zoneMinutes: news.eventDay.zoneMinutes }
      : { latestHours: news.latestHours }
      : news.asked ? { date: news.asked.date, clock: news.asked.clock, zoneMinutes: news.asked.zoneMinutes }
      : { date: news.candleTime.slice(0, 10), clock: news.candleTime.slice(11, 16), zoneMinutes: 0 }) };
  return { message: news.query, fields, followUp: true };
}

export function serviceNewsPlan(enabled: boolean, action: Action, message: string, prior: NewsRequest | null, now: number, symbol?: string | null, resolved = false) {
  return enabled && ["ASK", "EXPLAIN_DIRECTLY"].includes(action) ? routeNews(message, { prior, symbol, resolved, now }) : null;
}

/** D-99: the market request of the immediately preceding completed market turn (follow-ups inherit only from it). */
export async function priorMarketRequest(db: SupabaseClient, userId: string, conversationId: string, clientTurnId: string): Promise<MarketRequest | null> {
  const { data, error } = await db.from("mentor_turns").select("status, envelope").eq("owner_id", userId).eq("conversation_id", conversationId)
    .neq("client_turn_id", clientTurnId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.status === "COMPLETED" ? (data.envelope?.market?.request ?? null) : null;
}

export type TurnDeps = { provider: Provider | null; cfg: MentorConfig; requestId: string; log?: (line: object) => void; now?: () => number;
  newsSearch?: NewsSearch | null;
  /** D-99 market data for this account (null = feature off or not allowed); public cache, provider limits apart from OpenAI. */
  market?: MarketDeps | null;
  /** D-103: market data is on for the server but not licensed for this account (internal-only): answer that plainly, no model. */
  marketRestricted?: boolean;
  /** Local real-provider permit (D-61 app smoke/trial): builds the budgeted provider per turn or refuses before claim. */
  live?: LivePermit | null;
  /** The claimed turn and attempt token, filled after the claim (beta reservations are bound to this worker). */
  attempt?: Attempt };

export async function runTurn(db: SupabaseClient, userId: string, conversationId: string, body: unknown, deps: TurnDeps): Promise<Envelope> {
  if (body && typeof body === "object" && "attachment_id" in body)
    throw new MentorError("FEATURE_UNAVAILABLE", "Upload gambar belum tersedia di tahap ini.");
  const parsed = TurnRequest.safeParse(body);
  if (!parsed.success) throw new MentorError("INVALID_INPUT", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  const req = parsed.data;
  const imageSel = req.contexts.find((c) => c.source_type === "UPLOADED_IMAGE");
  const isResolve = req.action === "RESOLVE_IMAGE_METADATA";
  if ((imageSel || isResolve) && !deps.cfg.imageEnabled) throw new MentorError("FEATURE_UNAVAILABLE", "Analisis gambar belum tersedia.");
  if (isResolve !== Boolean(req.resolution) || (isResolve && !imageSel))
    throw new MentorError("INVALID_INPUT", "resolution hanya untuk RESOLVE_IMAGE_METADATA, bersama selector gambar.");

  // 1. ownership, 2. resolve existing turn before revision/state checks.
  const conv = await ownedConversation(db, userId, conversationId);
  const { data: existing, error: existingErr } = await db
    .from("mentor_turns")
    .select("status, request_hash, context_refs")
    .eq("conversation_id", conversationId)
    .eq("owner_id", userId)
    .eq("client_turn_id", req.client_turn_id)
    .maybeSingle();
  if (existingErr) throw new Error(existingErr.message);
  const requestHash = requestHashOf(req);
  if (existing && existing.request_hash !== requestHash) throw new MentorError("IDEMPOTENCY_CONFLICT", "client_turn_id sudah dipakai untuk pesan lain.");
  const selected = req.contexts.find(c => c.source_type === "PLATFORM_DATA");
  let snapshot: HistoricalSnapshot | null = null;
  let contexts: ContextRef[] = existing?.context_refs ?? [TEXT_ONLY_CONTEXT];
  if (!existing && selected?.source_type === "PLATFORM_DATA") {
    snapshot = await getSnapshot(db, userId, selected.snapshot_id, conversationId);
    if (snapshot.context.context_id !== selected.context_id) throw new MentorError("CONTEXT_UNAVAILABLE", "Identitas snapshot tidak cocok.");
    contexts = [snapshot.context];
  }
  const binding = imageSel ? imageBinding(imageSel.attachment_id) : (snapshot?.context ?? null);
  const hasChart = Boolean(imageSel) || contexts.some(c => c.source_type === "PLATFORM_DATA");
  if (!existing) checkContextBinding(conv.state, req.action, binding);
  if (!existing) checkRequest(conv.state, req.action, req.message);
  if (!existing && isResolve) checkResolution(conv.state, req.resolution!);
  // Confirmed labels must belong to the observation the next attempt will use; checked before claim/quota (TA3 §4.5).
  if (!existing && imageSel?.confirmed) {
    const { data: snapRow } = await db.from("mentor_snapshots").select("fixture_hash").eq("id", imageSel.attachment_id).eq("owner_id", userId).eq("conversation_id", conversationId).maybeSingle();
    checkConfirmation(imageSel, snapRow ? await compatibleObservation(db, userId, imageSel.attachment_id, observerConfig(deps.cfg), snapRow.fixture_hash) : null,
      await priceConfirmable(snapRow?.fixture_hash)); // D-66: prices only on the reviewed image, from the server's hash
  }
  // D-99: a market question on text only. Prices and scenarios need no model; a model only explains them when asked.
  const asked = (deps.market || deps.marketRestricted) && req.action === "ASK" && !hasChart && !conv.state.pending
    ? routeMarket(req.message, await priorMarketRequest(db, userId, conversationId, req.client_turn_id)) : null;
  const marketReq: MarketRequest | null = asked && !deps.market ? { ...asked, kind: "UNSUPPORTED", explain: false, asked: INTERNAL_ONLY } : asked;
  const marketDeps: MarketDeps | null = deps.market ?? (marketReq ? { cfg: marketConfig() } : null); // restricted: nothing is fetched
  const marketExplain = Boolean(marketReq?.explain && ["VIEW", "COMPARE"].includes(marketReq.kind));
  const callsProvider = (!existing || existing.status === "FAILED") && needsProvider(req.action, req.message, hasChart) && (!marketReq || marketExplain);
  // Production chart authorization is rechecked by its own budgeted permit; Preview/local grants remain image-only.
  if (callsProvider && hasChart && !deps.cfg.useTestProvider && !(imageSel && deps.live) && deps.live?.scope !== "production")
    throw new MentorError("FEATURE_UNAVAILABLE", imageSel
      ? "Analisis gambar dengan model nyata belum memiliki persetujuan (data terms, model, budget). Gunakan provider tiruan lokal."
      : "Evaluasi chart dengan model nyata belum memiliki persetujuan data terms/budget. Gunakan provider tiruan lokal.");
  // Permit checks (scope, account, conversation, flow budget) run before claim and quota; a replay never gets here.
  // An image goes to the real provider only if the stored (server-hashed, owner/conversation-checked) attachment is allowed.
  const imageHash = callsProvider && deps.live && imageSel ? (await db.from("mentor_attachments").select("sha256").eq("id", imageSel.attachment_id)
    .eq("owner_id", userId).eq("conversation_id", conversationId).maybeSingle()).data : null;
  const permitProvider = () => deps.live!.provider(userId, conversationId, imageSel?.confirmed ? "CONFIRM" : imageSel ? "IMAGE" : hasChart ? "CHART" : "TEXT", imageHash, deps.attempt);
  // A market explanation that the permit refuses (quota, ceiling, consent) still gets the deterministic answer, without a model.
  const provider = callsProvider && deps.live && !deps.cfg.useTestProvider
    ? marketReq ? await permitProvider().catch((e) => { if (e instanceof MentorError) return null; throw e; }) : await permitProvider()
    : callsProvider ? deps.provider : null;
  if (callsProvider && !provider && !marketReq)
    throw new MentorError("PROVIDER_UNCONFIGURED", "Mentor AI nyata belum aktif di server ini (tanpa izin uji lokal atau OPENAI_API_KEY).");

  const claim = await rpc<{ outcome: string; turn?: TurnRow; state?: LearningState }>(db, "mentor_claim_turn", {
    p_owner: userId,
    p_conversation: conversationId,
    p_client_turn_id: req.client_turn_id,
    p_request_hash: requestHash,
    p_action: req.action,
    p_message: req.message,
    // Image: minimal selector; the claim RPC replaces it with the snapshot context it creates or finds.
    p_context_refs: imageSel ? [{ source_type: "UPLOADED_IMAGE", ...binding }] : contexts,
    p_expected_state_version: req.expected_state_version,
    p_preferences_revision: req.preferences_revision,
    p_knowledge_version: KNOWLEDGE_VERSION,
    p_prompt_version: imageSel ? IMAGE_PROMPT_VERSION : PROMPT_VERSION,
    p_schema_version: RESPONSE_SCHEMA_VERSION,
    p_needs_provider: needsProvider(req.action, req.message, hasChart),
    p_daily_limit: deps.cfg.dailyTurnLimit,
    p_lease_seconds: imageSel ? IMAGE_LEASE_SECONDS : LEASE_SECONDS,
    ...(imageSel ? { p_image: { attachment_id: imageSel.attachment_id, user_claimed: { symbol: imageSel.user_symbol, timeframe: imageSel.user_timeframe },
      observer: observerConfig(deps.cfg), daily_image_limit: deps.cfg.dailyImageLimit } } : {}),
    // Exactly the hashed input (parsed selectors + resolution), stored with the first claim for retry after a refresh.
    p_request: { contexts: req.contexts, resolution: req.resolution },
    p_provider: providerIdentity(deps.cfg), // a retry under another provider/model/config → VERSION_CHANGED
  });
  if (claim.outcome === "REPLAY") return safeEnvelope(claim.turn!.envelope!); // no provider call, no quota; old envelopes masked on read
  if (claim.outcome !== "CLAIMED") {
    const [code, msg, retryable] = CLAIM_ERRORS[claim.outcome] ?? ["STATE_CONFLICT", claim.outcome];
    throw new MentorError(code, msg, retryable);
  }

  // From here on use the bound input stored on the turn (a retry keeps its original message/revision).
  const turn = claim.turn!;
  if (deps.attempt) { deps.attempt.turnId = turn.id; deps.attempt.attemptToken = turn.attempt_token; }
  const state = claim.state!;
  const action = turn.action;
  const message = turn.user_message;
  let outcome: ImageOutcome | null = null;
  let calls: CallRecord[] = [];
  let modelUsed: string | null = null;
  let modelResolved: string | null = null; // model the provider reported (may differ from the requested one)
  let fallbackReason: string | null = null;
  let failure: MentorError | null = null;
  let news: NewsResult | null = null;
  let newsRequest: NewsRequest | null = null;
  let newsPrompt: string | null = null;
  let market: MarketPayload | null = null;
  let marketPrompt: string | null = null;
  const trace: ImageTrace = { calls: [], modelUsed: null, modelResolved: null }; // image turns: survives a throw after a provider call

  try {
    // D-94: a clarifying news turn right before this one may be continued; nothing else in history fills a field.
    const prior = deps.newsSearch ? await priorNewsRequest(db, userId, conversationId, turn.id) : null;
    const newsFor = (act: Action, msg: string, symbol?: string | null, resolved = false) =>
      serviceNewsPlan(Boolean(deps.newsSearch), act, msg, prior, (deps.now ?? Date.now)(), symbol, resolved);
    const answerNews = async (plan: NewsPlan, o: { message: string; timeBasis: "user" | "image_reading"; cfg: MentorConfig; budget?: Budget;
      record: (g: GenerateResult<unknown>) => void }): Promise<Outcome> => {
      if ("clarify" in plan) { newsRequest = plan.request; return newsOutcome(state, plan, null); }
      if (plan.assumedYear) newsRequest = plan.request; // the next turn may correct the year
      let unavailable = false;
      news = await cachedNews(db, userId, conversationId, plan, (deps.now ?? Date.now)());
      if (!news) {
        try {
          news = { ...bindNews(plan, await deps.newsSearch!(plan.query, plan.freshness), false), timeBasis: o.timeBasis }; // at most one new search per turn
        } catch (e) {
          unavailable = true;
          logError(deps.requestId, e, "turn");
          news = { ...bindNews(plan, [], false), failed: true }; // one attempted request, charged outside OpenAI ledger
        }
      }
      (deps.log ?? ((line) => console.log(JSON.stringify(line))))({ event: "mentor_news_search", request_id: deps.requestId,
        owner: pseudonym(userId), status: news.failed ? "FAILED" : news.cached ? "CACHED" : "OK", result_count: news.sources.length, estimated_usd: news.searchUsd });
      const base = newsOutcome(state, plan, news, unavailable);
      if (news.failed || !news.sources.some((x) => x.relevant)) return base; // nothing relevant to summarise: no model call
      // One bounded synthesis with this turn's provider (already permitted and budgeted for the flow; ledger as any call).
      const found = news;
      newsPrompt = NEWS_PROMPT_VERSION;
      const g = await generate(provider!, o.cfg, { ...buildNewsPrompt(o.message, found), jsonSchema: DRAFT_JSON_SCHEMA, budget: o.budget },
        (t) => checkNewsDraft(t, found, base), deps.now ?? Date.now);
      o.record(g);
      if (g.ok) return g.outcome;
      return newsOutcome(state, plan, found, false, true); // the fallback notice is the summary itself, next to the sources
    };
    const newsPlan = newsFor(action, message);
    const imageRef = turn.context_refs.find(c => c.source_type === "UPLOADED_IMAGE");
    if (imageRef) {
      checkContextBinding(state, action, imageBinding(imageRef.snapshot_id));
      if (turn.attempt_count === 1) checkRequest(state, action, message);
      if (!needsProvider(action, message, true)) {
        outcome = deterministicOutcome(state, action);
      } else {
        const r = await runImageAttempt({
          db, userId, conversationId, turn, snapshotId: imageRef.snapshot_id, state, selector: imageSel!, resolution: req.resolution,
          provider: provider!, cfg: deps.cfg, now: deps.now ?? Date.now,
          prefs: () => preferencesAt(db, userId, turn.preferences_revision),
          history: () => history(db, userId, conversationId, imageRef.snapshot_id), trace,
          // Routed after metadata resolution, on the original action/message and the effective symbol (D-94 review 2).
          newsAnswer: deps.newsSearch ? async (n) => {
            let plan = newsFor(n.action, n.message, n.symbol, n.resolved);
            if (!plan) return null;
            const fromImage = withImageTime(plan, n.observation.readable_labels.filter((l) => l.kind === "TIME_AXIS").map((l) => l.text), (deps.now ?? Date.now)());
            if (fromImage) plan = fromImage;
            return answerNews(plan, { message: n.message, timeBasis: fromImage ? "image_reading" : "user", cfg: { ...deps.cfg, fallbackEnabled: false }, budget: n.budget, record: n.record });
          } : undefined,
        });
        ({ outcome, failure } = r);
      }
    } else {
      const bound = turn.context_refs.find(c => c.source_type === "PLATFORM_DATA");
      if (bound) snapshot = await getSnapshot(db, userId, bound.snapshot_id!, conversationId);
      checkContextBinding(state, action, snapshot?.context ?? null);
      if (turn.attempt_count === 1) checkRequest(state, action, message); // state may have moved since the pre-read
      if (!needsProvider(action, message, Boolean(snapshot))) {
        outcome = deterministicOutcome(state, action);
        outcome.next = bindOutcomeState(state, outcome.next, snapshot?.context ?? null);
      } else if (marketReq && !snapshot) {
        const found = await marketPayload(marketReq, marketDeps!);
        market = found;
        // Style/length preferences shape the deterministic text only (no model call, no number or decision changes).
        const prefs = await preferencesAt(db, userId, turn.preferences_revision);
        const base = marketOutcome(state, found, { message, prefs });
        outcome = base;
        if (marketExplain && provider && found.analyses.length) {
          marketPrompt = MARKET_PROMPT_VERSION;
          const g = await generate(provider, { ...deps.cfg, fallbackEnabled: false }, { ...buildMarketPrompt(message, found, prefs), jsonSchema: DRAFT_JSON_SCHEMA },
            (t) => checkMarketDraft(t, found, base), deps.now ?? Date.now);
          ({ calls, modelUsed, modelResolved, fallbackReason } = g);
          outcome = g.ok ? { ...g.outcome, content: { ...g.outcome.content, sections: [...base.content.sections, ...g.outcome.content.sections.map((x) => ({ ...x, kind: x.kind === "SUMMARY" ? "INTERPRETATION" as const : x.kind }))] } }
            : { ...base, content: { ...base.content, uncertainties: ["Penjelasan AI tidak lolos pemeriksaan angka/arah, jadi yang tampil hanya hasil hitungan server.", ...base.content.uncertainties] } };
        } else if (marketExplain) base.content.uncertainties.unshift("Penjelasan AI sedang tidak tersedia; alasan di kartu dihitung server dari aturan.");
      } else if (newsPlan) {
        const found = await answerNews(newsPlan, { message, timeBasis: "user", cfg: deps.cfg,
          record: (g) => ({ calls, modelUsed, modelResolved, fallbackReason } = g) });
        found.next = bindOutcomeState(state, found.next, snapshot?.context ?? null);
        if (snapshot) found.content.sections.unshift({ kind: "OBSERVATION", text: "Snapshot historis terikat pada pesan ini; jalur berita tidak menyimpulkan pola atau penyebab dari candle.",
          context_ids: [], evidence_refs: [] });
        outcome = found;
      } else {
        const prefs = await preferencesAt(db, userId, turn.preferences_revision);
        const lessons = retrieve(`${message} ${state.pending?.question ?? ""}`);
        const prompt = buildPrompt({ state, action, message, prefs, lessons, snapshot, history: await history(db, userId, conversationId, snapshot?.context.snapshot_id ?? null),
          newsEnabled: Boolean(deps.newsSearch) });
        const ctx = { state, action, lessonIds: lessons.map((l) => l.id), contextIds: [snapshot?.context.context_id ?? TEXT_ONLY_CONTEXT.context_id], snapshot };
        const r = await generate(provider!, deps.cfg, { ...prompt, jsonSchema: DRAFT_JSON_SCHEMA }, (text) => checkDraft(text, ctx));
        calls = r.calls;
        modelUsed = r.modelUsed;
        modelResolved = r.modelResolved;
        fallbackReason = r.fallbackReason;
        if (r.ok) outcome = r.outcome;
        else failure = new MentorError(r.code, r.code === "OUTPUT_INVALID" ? "Jawaban mentor tidak lolos validasi." : "Mentor sedang tidak tersedia.", r.retryable);
      }
    }
  } catch (e) {
    // Any post-claim error must release the turn (FAILED), not leave it PENDING until the lease expires.
    outcome = null;
    failure = e instanceof MentorError ? e : new MentorError("INTERNAL", "Terjadi kesalahan server.");
    if (!(e instanceof MentorError)) logError(deps.requestId, e, "turn");
  }
  if (trace.calls.length) ({ calls, modelUsed, modelResolved } = trace);

  const envelope: Envelope | null = outcome && {
    request_id: deps.requestId,
    turn_id: turn.id,
    conversation_id: conversationId,
    status: outcome.status,
    contexts: turn.context_refs,
    preferences_revision: turn.preferences_revision,
    knowledge_version: KNOWLEDGE_VERSION,
    response_schema_version: RESPONSE_SCHEMA_VERSION,
    content: outcome.content,
    annotations: outcome.annotations ?? [],
    ...(outcome.evidence ? { evidence: outcome.evidence } : {}),
    ...(outcome.image ? { image: outcome.image } : {}),
    ...(news ? { news } : {}),
    ...(newsRequest ? { news_request: newsRequest } : {}),
    ...(market ? { market } : {}),
    prompt_versions: { tutor: imageSel ? IMAGE_PROMPT_VERSION : PROMPT_VERSION, ...(newsPrompt ? { news: newsPrompt } : {}), ...(marketPrompt ? { market: marketPrompt } : {}) },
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
    model_requested: needsProvider(action, message, hasChart) ? deps.cfg.primaryModel : null,
    model_used: modelUsed,
    model_resolved: modelResolved,
    fallback_reason: fallbackReason,
    call_count: calls.length,
    calls: calls.map(({ purpose, model, outcome: o, error_class, latency_ms, input_tokens, output_tokens }) => ({
      purpose, model, outcome: o, error_class, latency_ms, input_tokens, output_tokens,
    })),
    preferences_revision: turn.preferences_revision,
    knowledge_version: KNOWLEDGE_VERSION,
    prompt_version: turn.prompt_version,
    schema_version: RESPONSE_SCHEMA_VERSION,
  });

  if (fin.outcome === "STALE_ATTEMPT") throw new MentorError("TURN_ACTIVE", "Attempt ini sudah digantikan; muat ulang percakapan.");
  if (fin.outcome === "STATE_CONFLICT") throw new MentorError("STATE_CONFLICT", "Percakapan berubah selama diproses.", false);
  if (fin.outcome === "NOT_FOUND") throw new MentorError("NOT_FOUND", "Percakapan tidak ditemukan.");
  if (fin.outcome !== "OK") throw new Error(`mentor_finish_turn: ${fin.outcome}`);
  if (failure) throw failure;
  return { ...envelope!, state_version: fin.state_version! };
}

async function history(db: SupabaseClient, userId: string, conversationId: string, snapshotId: string | null): Promise<HistoryItem[]> {
  const { data, error } = await db
    .from("mentor_turns")
    .select("user_message, envelope")
    .eq("conversation_id", conversationId)
    .eq("owner_id", userId)
    .in("status", ["COMPLETED", "OUT_OF_SCOPE", "NEEDS_CONTEXT"])
    // JSON string: postgrest-js turns a JS array into a Postgres array literal ({[object Object]}), not jsonb.
    .contains("context_refs", JSON.stringify(snapshotId ? [{ snapshot_id: snapshotId }] : [{ source_type: "TEXT_ONLY" }]))
    .order("created_at", { ascending: false })
    .limit(HISTORY_TURNS);
  if (error) throw new Error(error.message);
  return (data ?? []).reverse().filter(t => (t.envelope as Envelope)?.contexts?.some(c => snapshotId ? c.snapshot_id === snapshotId : c.source_type === "TEXT_ONLY")).map((t) => toHistoryItem(t.user_message, (t.envelope as Envelope).content, (t.envelope as Envelope).annotations));
}

export async function getSnapshot(db: SupabaseClient, userId: string, id: string, conversationId?: string): Promise<HistoricalSnapshot> {
  requireHistoricalAccess(userId);
  if (!z.uuid().safeParse(id).success) throw new MentorError("NOT_FOUND", "Snapshot tidak ditemukan.");
  let q = db.from("mentor_snapshots").select("payload").eq("id", id).eq("owner_id", userId);
  if (conversationId) q = q.eq("conversation_id", conversationId);
  const { data, error } = await q.maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new MentorError("NOT_FOUND", "Snapshot tidak ditemukan.");
  // Image turns store their snapshot in the same table; this reader serves historical charts only, so an image id is "not found"
  // here (it was a 500). Any other payload still goes through the historical schema: a damaged historical snapshot stays an error.
  if ((data.payload as { context?: { source_type?: unknown } } | null)?.context?.source_type === "UPLOADED_IMAGE")
    throw new MentorError("NOT_FOUND", "Snapshot tidak ditemukan.");
  return HistoricalSnapshot.parse(data.payload);
}

export async function createSnapshot(db: SupabaseClient, userId: string, body: unknown): Promise<HistoricalSnapshot> {
  requireHistoricalAccess(userId);
  const p = z.object({ conversation_id: z.uuid(), fixture_id: z.literal(FIXTURE_ID) }).strict().safeParse(body);
  if (!p.success) throw new MentorError("INVALID_INPUT", "Snapshot memerlukan conversation_id dan fixture_id katalog.");
  await ownedConversation(db, userId, p.data.conversation_id);
  const s = makeSnapshot(p.data.conversation_id, userId);
  const { data, error } = await db.from("mentor_snapshots").insert({ id: s.context.snapshot_id, owner_id: userId,
    conversation_id: p.data.conversation_id, context_id: s.context.context_id, fixture_id: FIXTURE_ID, fixture_hash: s.fixture_hash, payload: s }).select("payload").single();
  if (error?.code === "23505") {
    const r = await db.from("mentor_snapshots").select("payload").eq("conversation_id", p.data.conversation_id).eq("owner_id", userId).eq("fixture_id", FIXTURE_ID).eq("fixture_hash", s.fixture_hash).single();
    if (r.error) throw new Error(r.error.message);
    return HistoricalSnapshot.parse(r.data.payload);
  }
  if (error?.code === "23503") throw new MentorError("NOT_FOUND", "Percakapan tidak ditemukan.");
  if (error) throw new Error(error.message);
  return HistoricalSnapshot.parse(data.payload);
}

// TA3 §3.1–§3.6: image drafts and retained bytes. Bytes are never selected by list/history queries.
export const IMAGE_LIMITS = {
  userBytes: 100 * 1024 * 1024,
  globalBytes: 2 * 1024 ** 3,
  dailyUploads: Number(process.env.MENTOR_DAILY_UPLOAD_LIMIT) || 20, // candidate (TA3 §3.1); e2e raises it like the turn limit
  draftTtlSeconds: 24 * 3600,
};

export async function uploadAttachment(db: SupabaseClient, userId: string, conversationId: string, body: { mime: string; data: Buffer }, limits = IMAGE_LIMITS) {
  await ownedConversation(db, userId, conversationId); // 404 before any decode work
  const img = await processImage(body.mime, body.data);
  const r = await rpc<{ outcome: string; attachment?: Record<string, unknown> }>(db, "mentor_put_draft", {
    p_owner: userId, p_conversation: conversationId, p_data: img.data.toString("base64"), p_mime: img.mime,
    p_width: img.width, p_height: img.height, p_user_cap: limits.userBytes, p_global_cap: limits.globalBytes,
    p_daily_uploads: limits.dailyUploads, p_ttl_seconds: limits.draftTtlSeconds,
  });
  if (r.outcome === "NOT_FOUND") throw new MentorError("NOT_FOUND", "Percakapan tidak ditemukan.");
  if (r.outcome === "STORAGE_FULL") throw new MentorError("IMAGE_STORAGE_FULL", "Penyimpanan gambar penuh. Hapus gambar lama lalu coba lagi.");
  if (r.outcome === "RATE_LIMITED") throw new MentorError("RATE_LIMITED", "Batas upload gambar harian tercapai.");
  const a = r.attachment!;
  return { attachment_id: a.id as string, status: "DRAFT" as const, mime: a.mime as string, byte_size: a.byte_size as number,
    width: a.width as number, height: a.height as number, expires_at: a.expires_at as string };
}

export async function getAttachmentContent(db: SupabaseClient, userId: string, id: string): Promise<Response> {
  const missing = new MentorError("NOT_FOUND", "Gambar tidak ditemukan.");
  if (!z.uuid().safeParse(id).success) throw missing;
  const { data, error } = await db.from("mentor_attachments").select("mime, bytes, expires_at")
    .eq("id", id).eq("owner_id", userId).in("status", ["DRAFT", "SENT"]).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data?.bytes) throw missing;
  return new Response(Buffer.from((data.bytes as string).slice(2), "hex"), { headers: {
    "Content-Type": data.mime, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store", "Content-Disposition": "inline",
  } });
}

export async function deleteAttachment(db: SupabaseClient, userId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw new MentorError("NOT_FOUND", "Gambar tidak ditemukan.");
  const r = await rpc<{ outcome: string; status?: string }>(db, "mentor_delete_attachment", { p_owner: userId, p_attachment: id });
  if (r.outcome === "NOT_FOUND") throw new MentorError("NOT_FOUND", "Gambar tidak ditemukan.");
  if (r.outcome === "TURN_ACTIVE") throw new MentorError("TURN_ACTIVE", "Gambar sedang dipakai pesan yang diproses.");
  return { deleted: true, status: r.status as "REMOVED" | "DELETED" };
}

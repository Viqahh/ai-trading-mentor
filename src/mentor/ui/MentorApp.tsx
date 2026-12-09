"use client";
import { createBrowserClient } from "@supabase/ssr";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { DEFAULT_PREFERENCES, type Preferences } from "../contracts/preferences";
import { PRACTICE_NEXT, type Action, type Envelope, type LearningState } from "../contracts/turn";
import { activeQuestionTurnId } from "./pending";
import { IMAGE_MAX_POLLS, MAX_POLLS, POLL_MS, startPolling } from "./poll";
import { cleanText, zonedTime } from "../news";
import { ActiveImage, DraftPreview, type Panel, IMAGE_TYPES, ImageFacts, imageSelector, isImageBinding, MAX_IMAGE_BYTES, MetadataCard, Toggle, UnavailableNote, ZoomImage, contentUrl, type Att, type Choice, type ImageView } from "./ImageUI";
import RulesDrawer from "./RulesDrawer";
import HistoricalChart from "./HistoricalChart";
import TradingViewChart from "./TradingViewChart";
import { ActiveList, MarketCard, MarketPanel } from "./MarketUI";
import { ThemeSelect, Wordmark } from "./Appearance";
import type { HistoricalSnapshot, ContextRef, ContextSelector, Annotation } from "../contracts/context";
import type { Flow, LiveAccess } from "../core/local-live";
import { BETA_TERMS, PILOT_TERMS, TRIAL_TERMS, PRODUCTION_TERMS } from "../contracts/pilot";
import { OBSERVER_INCOMPLETE, OBSERVER_TRUNCATED } from "../contracts/errors";
import { inlineMd, Markdown } from "./markdown";

type ApiErr = { code: string; message: string; retryable: boolean };
type Resolution = { observation_id: string; choices: { field: "symbol" | "timeframe"; choice: Choice }[] };
type Turn = {
  turn_id: string;
  client_turn_id: string;
  action: Action;
  user_message: string;
  status: "PENDING" | "COMPLETED" | "NEEDS_CONTEXT" | "OUT_OF_SCOPE" | "FAILED";
  envelope: Envelope | null;
  error: ApiErr | null;
  contexts?: ContextRef[];
  request?: { contexts: ContextSelector[]; resolution: Resolution | null } | null; // stored original input (retry)
};
type Conv = { conversation_id: string; state: LearningState; state_version: number; turns: Turn[]; images?: ImageView[]; draft?: Att | null };
type TurnReq = { client_turn_id: string; action: Action; message: string; contexts?: ContextSelector[]; resolution?: Resolution };

const ACTION_LABEL: Record<Action, string> = {
  ASK: "",
  GUIDE_ME: "Guide Me",
  CHECK_ANALYSIS: "Check My Analysis",
  PRACTICE: "Practice",
  EXPLAIN_CHART: "Explain Chart",
  EXPLAIN_DIRECTLY: "Jelaskan saja",
  EXIT_GUIDE: "Keluar dari panduan",
  RESUME_GUIDE: "Lanjutkan panduan",
  RESOLVE_IMAGE_METADATA: "Pilih metadata gambar",
};
const MODE_NAME = { QUESTION: "Tanya", EXPLAIN_CHART: "Explain Chart", GUIDE: "Guide", CHECK_ANALYSIS: "Check", PRACTICE: "Practice" };
const ASSESSMENT = { CORRECT: "Tepat", PARTIAL: "Sebagian tepat", INCORRECT: "Belum tepat" };
const ERROR_TEXT: Record<string, string> = {
  PROVIDER_UNCONFIGURED: "Mentor AI nyata belum aktif di server ini (tanpa izin uji lokal atau OPENAI_API_KEY). Belum ada jawaban AI yang bisa dibuat.",
  PROVIDER_TIMEOUT: "Mentor terlalu lama merespons. Pesanmu tetap tersimpan; coba lagi.",
  PROVIDER_UNAVAILABLE: "Mentor sedang tidak tersedia.",
  OUTPUT_INVALID: "Jawaban mentor tidak lolos pemeriksaan, jadi tidak ditampilkan.",
  RATE_LIMITED: "Batas harian pesan mentor tercapai.",
  TURN_ACTIVE: "Pesan sebelumnya masih diproses.",
  CONTEXT_CHANGED: "Label yang dipilih berasal dari pembacaan gambar lama atau gambar lain. Pilih ulang labelnya.",
  CONTEXT_UNAVAILABLE: "Gambar ini sudah kedaluwarsa atau dihapus. Unggah gambar baru.",
};
const CONV_KEY = "mentor.conversation";
const FIXTURE_ID = "weth-usdc-uniswap-v2-20260512-1h";
const NO_ANNOTATIONS: Annotation[] = [];
const selectors = (contexts?: ContextRef[]): ContextSelector[] => contexts?.flatMap(c => c.source_type === "PLATFORM_DATA" ? [{source_type:"PLATFORM_DATA" as const,context_id:c.context_id,snapshot_id:c.snapshot_id}] : []) ?? [];

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  const body = await res.json().catch(() => ({ code: "INTERNAL", message: "Respons tidak valid", retryable: false }));
  if (!res.ok) throw body as ApiErr;
  return body as T;
}
const store = {
  get: () => {
    try {
      return localStorage.getItem(CONV_KEY);
    } catch {
      return null;
    }
  },
  set: (v: string) => {
    try {
      localStorage.setItem(CONV_KEY, v);
    } catch {}
  },
};

// A document navigation intentionally remounts all chart/image/pending state for the selected conversation.
const openConversation = (id: string) => {
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- SPA reuse would carry the previous chart and draft into another conversation
  window.location.assign(`/?c=${encodeURIComponent(id)}`);
};

const imageOf = (t: Turn) => (t.contexts ?? t.envelope?.contexts)?.find((c) => c.source_type === "UPLOADED_IMAGE");
/**
 * Labels this very message confirmed (its stored request), so its own facts block can tell confirmed from candidate.
 * Only when the confirmation is bound to the reading this answer used: label ids of another observation say nothing about
 * this one (ids repeat across readings), so the candidate stays offered rather than silently counted as confirmed.
 */
const confirmedOf = (t: Turn) => {
  const sel = t.request?.contexts[0];
  const c = sel?.source_type === "UPLOADED_IMAGE" ? sel.confirmed : null;
  return c && c.observation_id === t.envelope?.image?.observation_id ? c.label_ids : [];
};

/** D-89: Check feedback labels become headings; line breaks become paragraphs; "- " lines become a list. Plain text otherwise. */
const FEEDBACK_HEAD = /^(Yang tepat|Yang perlu diperbaiki|Contoh perbaikan):\s*/;
function SectionText({ text, suffix }: { text: string; suffix?: ReactNode }) {
  const head = text.match(FEEDBACK_HEAD);
  return (
    <div className={head ? "feedback-block md" : "md"}>
      {head && <h4>{head[1]}</h4>}
      <Markdown text={head ? text.slice(head[0].length) : text} suffix={suffix} />
    </div>
  );
}

/** Live-test flows in the person's words (no unit names). */
const FLOW_TEXT: Record<Flow, string> = { TEXT: "pertanyaan teks", IMAGE: "analisis gambar baru", CONFIRM: "konfirmasi label gambar", CHART: "chart historis" };


/** M3 desktop split: mentor share of the workspace width (%), with limits so both panes stay readable. */
const SPLIT = { min: 24, max: 50, start: 30, step: 2 };
const clampSplit = (v: number) => Math.min(SPLIT.max, Math.max(SPLIT.min, Math.round(v)));

export default function MentorApp({ view = "workspace", testProvider, imageEnabled = false, liveScope = null, liveAccess: initialAccess = null, maxUploadBytes = MAX_IMAGE_BYTES, historicalEnabled = true, marketEnabled = false, marketScope, marketRestricted = false }: {
  view?: "workspace" | "hub"; testProvider: boolean; imageEnabled?: boolean; liveScope?: string | null; liveAccess?: LiveAccess | null; maxUploadBytes?: number; historicalEnabled?: boolean; marketEnabled?: boolean; marketScope?: string[]; marketRestricted?: boolean }) {
  const [mentorPct, setMentorPct] = useState(SPLIT.start);
  const [mentorOpen, setMentorOpen] = useState(true);
  // Separate mobile cards have their own room; only context or an explicit toggle collapses the chart.
  const [chartPick, setChartPick] = useState<boolean | null>(null);
  const [ctxOpen, setCtxOpen] = useState(false); // mobile: snapshot details behind "Detail"
  const mainRef = useRef<HTMLElement>(null);
  const openMentorRef = useRef<HTMLButtonElement>(null);
  const closeMentorRef = useRef<HTMLButtonElement>(null);
  // Keyboard users keep their place: focus moves to the control that undoes the collapse/expand.
  const toggleMentor = (open: boolean) => { setMentorOpen(open); setTimeout(() => (open ? closeMentorRef : openMentorRef).current?.focus()); };
  const [email, setEmail] = useState<string | null>(null);
  const [recent, setRecent] = useState<{ id: string; title: string | null; created_at: string }[]>([]);
  useEffect(() => {
    createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!).auth.getUser()
      .then(({ data }) => setEmail(data.user?.email ?? null)).catch(() => {});
  }, []);
  // The live permit's answer; refreshed after every send and when a pending turn finishes (not only on reload).
  const [liveAccess, setLiveAccess] = useState(initialAccess);
  const refreshAccess = useCallback(() => {
    if (initialAccess) api<LiveAccess | null>("/api/mentor/live").then(setLiveAccess).catch(() => {});
  }, [initialAccess]);
  const maxMb = `${Number((maxUploadBytes / 1024 / 1024).toFixed(1))} MB`;
  const [conv, setConv] = useState<Conv | null>(null);
  const [prefs, setPrefs] = useState<{ config: Preferences; revision: number } | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<TurnReq | null>(null);
  const [stage, setStage] = useState<string | null>(null); // D-68: real stage of the running turn (observation saved = image read)
  const [failed, setFailed] = useState<{ req: TurnReq; err: ApiErr } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<HistoricalSnapshot | null>(null);
  const [useChart, setUseChart] = useState(false);
  // D-86: what the chart card shows. Viewing never changes the mentor's context; only the historical example can be used by it.
  const [chartSource, setChartSource] = useState<"tradingview" | "historical">("tradingview");
  const [contextLoading, setContextLoading] = useState(false);
  // Guard submissions immediately, before React commits the disabled controls.
  const contextLoadRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const convRef = useRef<HTMLDivElement>(null);
  // TA3 image: the draft comes from the server; imageId = the sent image used for follow-ups.
  const [imageId, setImageId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [claims, setClaims] = useState({ symbol: "", timeframe: "" });
  // Composer label choice, bound to the reading it was made on ("snapshot:observation"); null = unchanged, i.e. the
  // confirmation already sent (sentConfirm). A choice made on another reading is never applied (checked in `chosen`).
  const [confirm, setConfirm] = useState<{ scope: string; ids: string[] } | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const modeOpen = panel === "mode";
  const [metaChoices, setMetaChoices] = useState<Record<string, Choice>>({});
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadRef = useRef<HTMLButtonElement>(null);
  const removeRef = useRef<HTMLButtonElement>(null);

  const selectSnapshot = useCallback(async (path: string, init?: RequestInit) => {
    if (contextLoadRef.current) return null;
    contextLoadRef.current = true;
    setContextLoading(true);
    setNotice(null);
    try {
      const selected = await api<HistoricalSnapshot>(path, init);
      setSnapshot(selected);
      setUseChart(true);
      setChartSource("historical"); // a loaded/restored historical context is shown where the mentor's context is
      return selected;
    } catch (e) {
      setNotice((e as ApiErr).message ?? "Gagal memuat chart.");
      return null;
    } finally {
      contextLoadRef.current = false;
      setContextLoading(false);
    }
  }, []);

  const loadConv = useCallback(async (id: string, restore = false) => {
    const c = await api<Conv>(`/api/mentor/conversations/${id}?limit=100`);
    setConv(c);
    if (restore) {
      const bound = c.state.pending?.context_binding ?? c.state.suspended_pending?.context_binding;
      const lastCtx = [...c.turns].reverse().flatMap(t => t.contexts ?? t.envelope?.contexts ?? []).find(x => x.source_type !== "TEXT_ONLY");
      // Image bindings/contexts restore the image in use; chart bindings restore the chart (TA2).
      const imageSnap = isImageBinding(bound) ? bound!.snapshot_id : !bound && lastCtx?.source_type === "UPLOADED_IMAGE" ? lastCtx.snapshot_id : null;
      if (imageSnap && c.images?.some((i) => i.snapshot_id === imageSnap && i.attachment.available)) setImageId(imageSnap);
      const snapshotId = isImageBinding(bound) ? null : bound?.snapshot_id ?? (lastCtx?.source_type === "PLATFORM_DATA" ? lastCtx.snapshot_id : null);
      if (snapshotId) await selectSnapshot(`/api/mentor/snapshots/${snapshotId}`);
    }
    return c;
  }, [selectSnapshot, setImageId]);

  useEffect(() => {
    // StrictMode (dev) runs this effect twice; only the live run may create/pick the conversation,
    // otherwise localStorage and the shown conversation can diverge (UAT U08 regression).
    let live = true;
    (async () => {
      try {
        const p = await api<{ config: Preferences; revision: number }>("/api/mentor/preferences");
        if (!live) return;
        setPrefs(p);
        // ?c=<id> opens an existing (owned, server-checked) conversation on a new origin, e.g. a new preview deployment URL.
        // A live test bound to its conversation opens that one (its image and reading), unless ?c names another.
        const id = new URLSearchParams(window.location.search).get("c") ?? initialAccess?.conversationId ?? store.get();
        if (id) {
          try {
            await loadConv(id, true);
            store.set(id);
            return;
          } catch (e) {
            if ((e as ApiErr).code !== "NOT_FOUND") throw e;
          }
        }
        const c = await api<{ conversation_id: string }>("/api/mentor/conversations", { method: "POST", body: "{}" });
        if (!live) return;
        store.set(c.conversation_id);
        await loadConv(c.conversation_id);
      } catch (e) {
        if (live) setNotice((e as ApiErr).message ?? "Gagal memuat mentor.");
      }
    })();
    return () => {
      live = false;
    };
  }, [loadConv, initialAccess?.conversationId]); // server-rendered prop: constant for this page load

  // Statuses, not just length: PENDING → COMPLETED via polling adds the answer without a new turn.
  const turnsKey = conv?.turns.map((t) => t.status).join() ?? "";
  const followLatest = useRef(true);
  useEffect(() => {
    // Scroll history inside its card, never the page. Preserve an older message being read during polling.
    const c = convRef.current;
    if (c && (window.matchMedia("(min-width: 1024px)").matches || busy || followLatest.current)) c.scrollTop = c.scrollHeight;
  }, [turnsKey, busy]);

  // Refresh while a turn is PENDING (after Cancel or a reload mid-turn). Bounded; transient fetch errors
  // keep polling within the same budget; gives up with a visible reload control; stops on unmount.
  const [pollStuck, setPollStuck] = useState<null | "ERROR" | "LIMIT">(null);
  const [pollRun, setPollRun] = useState(0);
  const convId = conv?.conversation_id;
  const pendingKey = conv?.turns.filter((t) => t.status === "PENDING").map((t) => t.turn_id).join() ?? "";
  useEffect(() => { if (!pendingKey) refreshAccess(); }, [pendingKey, refreshAccess]); // a polled turn finished: its HTTP counted
  // After Cancel the server may not have created the turn yet: keep polling until that turn is terminal.
  const cancelledId = failed?.err.code === "CANCELLED" ? failed.req.client_turn_id : null;
  const isTerminal = (turns: Turn[], id: string) => turns.some((t) => t.client_turn_id === id && t.status !== "PENDING");
  const awaitCancelled = cancelledId && conv && !isTerminal(conv.turns, cancelledId) ? cancelledId : null;
  // Image attempts last up to 60 s (lease 75 s): 40 × 2 s. Text keeps 30 × 2 s.
  const imagePolling = Boolean(conv?.turns.some((t) => t.status === "PENDING" && imageOf(t)) || (awaitCancelled && failed?.req.contexts?.[0]?.source_type === "UPLOADED_IMAGE"));
  useEffect(() => {
    if (!convId || (!pendingKey && !awaitCancelled) || busy) return;
    const waiting = (turns: { status: string }[]) =>
      turns.some((t) => t.status === "PENDING") || (awaitCancelled !== null && !isTerminal(turns as Turn[], awaitCancelled));
    return startPolling(async () => (await loadConv(convId)).turns, setPollStuck, POLL_MS, imagePolling ? IMAGE_MAX_POLLS : MAX_POLLS, waiting);
  }, [convId, pendingKey, awaitCancelled, busy, pollRun, loadConv, imagePolling]);

  async function post(req: TurnReq) {
    if (!conv || !prefs || busy || uploading || contextLoadRef.current) return;
    // One context per turn: unsent image draft > image in use (+ confirmed labels) > historical chart > text.
    const draftAtt = conv.draft;
    const imageCtx = draftAtt
      ? [imageSelector(draftAtt.attachment_id, { user_symbol: claims.symbol.trim() || null, user_timeframe: claims.timeframe.trim() || null })]
      : activeImage?.attachment.available
        ? [imageSelector(activeImage.snapshot_id, { confirmed: chosen.length && activeObservation ? { observation_id: activeObservation.id, label_ids: chosen } : null })]
        : null;
    req = { ...req, contexts: req.contexts ?? (req.action === "EXIT_GUIDE" ? [] : imageCtx ?? (useChart && snapshot ? selectors([snapshot.context]) : [])) };
    const sentImage = req.contexts?.[0]?.source_type === "UPLOADED_IMAGE" ? req.contexts[0].attachment_id : null;
    followLatest.current = true;
    setBusy(req);
    setFailed(null);
    setNotice(null);
    // Image turns: "reading" until a reading the pipeline reuses (server `active`, same cache contract) is stored (GET, no AI call);
    // only such a reading skips straight to the answer — an older observer version's reading does not (D-68 review F1).
    const read = (c: Conv) => c.images?.find((i) => i.snapshot_id === sentImage)?.observations.filter((o) => o.active).length ?? 0;
    const before = sentImage ? read(conv) : 1;
    setStage(before ? "Menyusun jawaban…" : "Membaca gambar…");
    const stopStage = before ? () => {} : startPolling(async () => read(await api<Conv>(`/api/mentor/conversations/${conv.conversation_id}?limit=1`)) > 0
      ? (setStage("Gambar sudah dibaca. Menyusun jawaban…"), []) : [{ status: "PENDING" }], () => {}, POLL_MS, IMAGE_MAX_POLLS);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      await api(`/api/mentor/conversations/${conv.conversation_id}/turns`, {
        method: "POST",
        signal: ctrl.signal,
        body: JSON.stringify({ ...req, expected_state_version: conv.state_version, preferences_revision: prefs.revision }),
      });
      if (req.message && req.message === draft.trim()) setDraft(""); // keep input until a validated response exists
      if (sentImage) {
        setImageId(sentImage);
        setClaims({ symbol: "", timeframe: "" });
        setConfirm(null); // now shown from the stored request of this turn
      }
      setMetaChoices({});
      setPanel(null); // the answer gets the room; open panels collapse after a successful send
      await loadConv(conv.conversation_id);
    } catch (e) {
      if (ctrl.signal.aborted) {
        setFailed({ req, err: { code: "CANCELLED", message: "", retryable: true } });
        await loadConv(conv.conversation_id).catch(() => {}); // shows the PENDING turn; polling picks up the result
      } else {
        const err = e as ApiErr;
        if (err.code === "PREFERENCES_CONFLICT") setPrefs(await api("/api/mentor/preferences"));
        // Rejected labels: an explicit empty choice on this reading, so the stored (rejected) confirmation is not re-applied.
        if (err.code === "CONTEXT_CHANGED") setConfirm({ scope: readingScope, ids: [] });
        setFailed({ req, err });
        await loadConv(conv.conversation_id).catch(() => {});
      }
    } finally {
      stopStage();
      setStage(null);
      setBusy(null);
      refreshAccess();
    }
  }
  const send = (action: Action, message = "") => post({ client_turn_id: crypto.randomUUID(), action, message });
  const showSnapshot = (id: string) => selectSnapshot(`/api/mentor/snapshots/${id}`);
  const loadChart = async () => {
    if(!conv || busy)return;
    await selectSnapshot("/api/mentor/snapshots",{method:"POST",body:JSON.stringify({conversation_id:conv.conversation_id,fixture_id:FIXTURE_ID})});
  };
  const resume = async () => {
    const binding=conv?.state.suspended_pending?.context_binding;
    if (isImageBinding(binding)) { setImageId(binding!.snapshot_id); await post({ client_turn_id: crypto.randomUUID(), action: "RESUME_GUIDE", message: "", contexts: [imageSelector(binding!.snapshot_id)] }); }
    else if(binding){const s=await showSnapshot(binding.snapshot_id);if(!s)return;await post({client_turn_id:crypto.randomUUID(),action:"RESUME_GUIDE",message:"",contexts:selectors([s.context])});}
    else await send("RESUME_GUIDE");
  };

  async function upload(file: File | undefined) {
    if (!file || !conv || uploading || busy) return;
    setUploadError(null);
    if (!IMAGE_TYPES.includes(file.type)) return setUploadError("Hanya gambar JPEG, PNG atau WebP yang didukung.");
    if (file.size > maxUploadBytes) return setUploadError(`Gambar melebihi ${maxMb}.`); // checked before upload: the platform body limit is never reached
    setUploading(true);
    try {
      // Upload only validates and stores a draft; no analysis happens before Send.
      const bytes = await file.arrayBuffer().catch(() => { throw new Error("Gambar tidak dapat dibaca dari perangkat. Simpan salinan lokal lalu pilih ulang."); });
      const res = await fetch(`/api/mentor/conversations/${conv.conversation_id}/attachments`, { method: "POST", headers: { "content-type": file.type }, body: bytes })
        .catch(() => { throw new Error("Koneksi upload gagal. Periksa jaringan lalu coba lagi."); });
      if (!res.ok) {
        const error = await res.json().catch(() => null) as ApiErr | null;
        throw new Error(error?.code && error.message ? error.message : `Upload gagal (HTTP ${res.status}).`);
      }
      await loadConv(conv.conversation_id).catch(() => { throw new Error("Gambar tersimpan, tetapi pratinjau belum dimuat. Muat ulang halaman."); });
      setTimeout(() => removeRef.current?.focus());
    } catch (e) {
      setUploadError((e as ApiErr).message ?? "Upload gagal.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }
  async function removeDraft(id: string) {
    if (!conv) return;
    setUploadError(null);
    try {
      await api(`/api/mentor/attachments/${id}`, { method: "DELETE" });
    } catch (e) {
      setUploadError((e as ApiErr).message ?? "Gagal menghapus gambar.");
    }
    await loadConv(conv.conversation_id).catch(() => {});
    setTimeout(() => uploadRef.current?.focus());
  }
  const resolveMetadata = () => {
    const p = conv?.state.pending;
    if (!p?.conflicts || !p.context_binding) return;
    post({ client_turn_id: crypto.randomUUID(), action: "RESOLVE_IMAGE_METADATA", message: "", contexts: [imageSelector(p.context_binding.snapshot_id)],
      resolution: { observation_id: p.conflicts[0].observation_id, choices: p.conflicts.map((c) => ({ field: c.field, choice: metaChoices[c.field] })) } });
  };
  /**
   * Retry after a refresh resends the input stored with the first claim (selectors, claims, confirmed labels,
   * RESOLVE choice). Image turns created before that column existed have none: no retry is offered (it would be
   * a different request). Text/chart turns without it rebuild exactly from their context (hash uses ids only).
   */
  const retryReq = (t: Turn): TurnReq | null => {
    if (t.request) return { client_turn_id: t.client_turn_id, action: t.action, message: t.user_message, contexts: t.request.contexts, ...(t.request.resolution ? { resolution: t.request.resolution } : {}) };
    if (imageOf(t) || t.action === "RESOLVE_IMAGE_METADATA") return null;
    return { client_turn_id: t.client_turn_id, action: t.action, message: t.user_message, contexts: selectors(t.contexts ?? t.envelope?.contexts) };
  };

  const s = conv?.state;
  const awaiting = s?.pending && (s.learning_state === "AWAITING_ANSWER" || s.learning_state === "AWAITING_REASONING");
  const clarifying = s?.pending?.kind === "CLARIFICATION";
  // The active card shows pending.question; hide only the follow_up of the turn that asked it.
  const metadataActive = s?.pending?.kind === "METADATA";
  // The active card (Guide/Clarification/METADATA) shows pending.question; hide only the follow_up of the turn that asked it.
  const activeAskerId = awaiting || clarifying || metadataActive ? activeQuestionTurnId(conv?.turns ?? [], s!.pending) : null;
  const rulesActive = prefs && JSON.stringify(prefs.config) !== JSON.stringify(DEFAULT_PREFERENCES);
  const hasTurns = (conv?.turns.length ?? 0) > 0;
  const blocked = !!busy || contextLoading || uploading || !conv || !prefs; // not ready yet: clicks would otherwise be dropped silently
  const metadata = s?.pending?.kind === "METADATA"; // only RESOLVE or Keluar until answered
  const draftAtt = conv?.draft ?? null;
  const activeImage = !draftAtt && imageId ? conv?.images?.find((i) => i.snapshot_id === imageId) ?? null : null;
  const chartOpen = chartPick ?? (useChart && !draftAtt && !activeImage);
  // The reading used by the latest answer on this image = the compatible observation the server reuses.
  const activeObsId = activeImage ? [...(conv?.turns ?? [])].reverse().find((t) => imageOf(t)?.snapshot_id === activeImage.snapshot_id && t.envelope?.image?.observation_id)?.envelope?.image?.observation_id : null;
  const activeObservation = activeImage?.observations.find((o) => o.id === activeObsId) ?? null;
  // Confirmation in force = what the latest completed message on this image sent (its stored request), if it named
  // this reading. A sent empty choice clears it; another image/reading never inherits it; retries keep their own input.
  const lastSent = activeImage ? [...(conv?.turns ?? [])].reverse().find((t) => t.status === "COMPLETED" && imageOf(t)?.snapshot_id === activeImage.snapshot_id
    && !["RESOLVE_IMAGE_METADATA", "RESUME_GUIDE", "EXIT_GUIDE"].includes(t.action) && t.request) : undefined;
  const sentSel = lastSent?.request?.contexts[0];
  const sentConfirm = sentSel?.source_type === "UPLOADED_IMAGE" && sentSel.confirmed && sentSel.confirmed.observation_id === activeObservation?.id ? sentSel.confirmed.label_ids : [];
  const readingScope = `${activeImage?.snapshot_id}:${activeObservation?.id}`;
  const chosen = confirm?.scope === readingScope ? confirm.ids : sentConfirm;
  const imageReady = Boolean(draftAtt || activeImage?.attachment.available);
  // Live test: offer only what the server allows right now (same order as post(): draft > image in use > chart > text).
  const nextFlow: Flow | "CHART" = draftAtt ? "IMAGE" : activeImage?.attachment.available ? (chosen.length && activeObservation ? "CONFIRM" : "IMAGE")
    : useChart && snapshot ? "CHART" : "TEXT";
  // Only approved images go to OpenAI (server-checked hashes); another image would be refused, so it is not offered.
  const sendImage = draftAtt ?? activeImage?.attachment;
  const foreignImage = Boolean(liveAccess?.imageSha256s && (nextFlow === "IMAGE" || nextFlow === "CONFIRM") && !liveAccess.imageSha256s.includes(sendImage?.sha256 ?? ""));
  const liveBlocked = Boolean(liveAccess) && (!liveAccess!.flows.includes(nextFlow) || foreignImage);
  const canUpload = imageEnabled && (!liveAccess || liveAccess.flows.includes("IMAGE"));
  const testConv = liveAccess?.conversationId ?? null;
  const pendingBinding=s?.pending?.context_binding;
  const mismatch=Boolean(pendingBinding && (isImageBinding(pendingBinding)
    ? activeImage?.snapshot_id !== pendingBinding.snapshot_id
    : !useChart || snapshot?.context.snapshot_id!==pendingBinding.snapshot_id));
  const displayedAnnotations=snapshot ? [...(conv?.turns??[])].reverse().find(t=>t.envelope?.contexts.some(c=>c.snapshot_id===snapshot.context.snapshot_id))?.envelope?.annotations ?? NO_ANNOTATIONS : NO_ANNOTATIONS;

  const actions = (
    <>
      <button type="button" onClick={() => send("EXPLAIN_CHART")} disabled={blocked || metadata || liveBlocked || !((useChart && snapshot) || imageReady)}>Explain Chart</button>
      <button type="button" onClick={() => send("GUIDE_ME", draft.trim())} disabled={blocked || metadata || liveBlocked}>Guide Me</button>
      <button type="button" onClick={() => send("CHECK_ANALYSIS", draft.trim())} disabled={blocked || metadata || liveBlocked}>Check My Analysis</button>
      <button type="button" onClick={() => send("PRACTICE", draft.trim())} disabled={blocked || metadata || liveBlocked}>Practice</button>
    </>
  );
  // D-99: the opening shortcuts are the three learning modes; Explain Chart stays an action (mode panel, history) and the
  // uploaded image gets its own suggestion instead.
  const openingActions = (
    <>
      <button type="button" onClick={() => send("GUIDE_ME", draft.trim())} disabled={blocked || metadata || liveBlocked}>Guide Me</button>
      <button type="button" onClick={() => send("CHECK_ANALYSIS", draft.trim())} disabled={blocked || metadata || liveBlocked}>Check My Analysis</button>
      <button type="button" onClick={() => send("PRACTICE", draft.trim())} disabled={blocked || metadata || liveBlocked}>Practice</button>
    </>
  );
  const CHART_SUGGESTION = "Jelaskan chart ini";

  return (
    <div className="app">
      <header className="topbar">
        <Link className="logo" href="/"><Wordmark /></Link>
        <nav className="nav" aria-label="Navigasi utama">
          <Link href="/" aria-current={view === "workspace" ? "page" : undefined}>Workspace</Link>
          <Link href="/learn" aria-current={view === "hub" ? "page" : undefined}>Learning Hub</Link>
        </nav>
        {testProvider && <span className="badge warn">TEST PROVIDER · bukan AI nyata</span>}
        {liveScope && <span className="badge warn">{liveScope === "production" || liveScope === "beta" ? "Beta · AI aktif dengan kuota" : liveScope === "preview" ? "Preview pribadi · OpenAI" : `OpenAI nyata · uji terbatas (${liveScope === "owner" ? "trial owner lokal" : "smoke lokal"})`}</span>}
        <details className="account" onToggle={(e) => {
          if (e.currentTarget.open) api<{ conversations: typeof recent }>("/api/mentor/conversations")
            .then(r => setRecent(r.conversations ?? [])).catch(() => {});
        }}>
          <summary aria-label="Menu akun">{(email ?? "?").slice(0, 2).toUpperCase()}</summary>
          <div className="menu">
            {email && <p className="small muted">{email}</p>}
            <p className="small muted">Tema</p>
            <ThemeSelect />
            <button type="button" disabled={blocked || Boolean(testConv)} onClick={async () => {
              try {
                const c = await api<{ conversation_id: string }>("/api/mentor/conversations", { method: "POST", body: "{}" });
                openConversation(c.conversation_id);
              } catch (e) { setNotice((e as ApiErr).message); }
            }}>Percakapan baru</button>
            {recent.length > 0 && <label className="small">Riwayat · 25 percakapan terbaru
              <select aria-label="Buka percakapan" disabled={blocked || Boolean(testConv)} value="" onChange={e => {
                if (e.target.value) openConversation(e.target.value);
              }}>
                <option value="">Pilih percakapan</option>
                {recent.map(c => <option key={c.id} value={c.id}>{c.title || `${new Date(c.created_at).toLocaleString("id-ID")} · ${c.id.slice(0, 6)}`}</option>)}
              </select>
            </label>}
            <Link href="/forgot">Ganti password</Link>
            <Link href="/akun">Kontak &amp; data</Link>
            <button
              type="button"
              onClick={async () => {
                await createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!).auth.signOut();
                window.location.replace("/login");
              }}
            >
              Keluar akun
            </button>
          </div>
        </details>
      </header>
      <main ref={mainRef} className={view === "hub" ? "hub" : `workspace${mentorOpen ? "" : " mentor-closed"}${panel ? " composer-open" : ""}`} style={{ "--mentor-w": `${mentorPct}%` } as React.CSSProperties}>
        {view === "workspace" && <section className={`chart chart-${chartSource}${snapshot ? " has-chart" : ""}${chartOpen ? "" : " chart-collapsed"}`} aria-label="Area chart">
          <div className="greeting">
            <div>
              <p className="eyebrow">Workspace belajar</p>
              <h2>Halo, mari baca chart dengan tenang.</h2>
            </div>
            {!mentorOpen && <button type="button" ref={openMentorRef} className="open-mentor" onClick={() => toggleMentor(true)}>Buka mentor</button>}
          </div>
          <div className="tabs" role="group" aria-label="Pilih chart">
            {/* View only: the widget never becomes the mentor's context. */}
            <button type="button" className="show-tradingview" aria-pressed={chartSource === "tradingview"} onClick={() => setChartSource("tradingview")}>Chart TradingView</button>
            {historicalEnabled && <button type="button" className="load-historical" aria-pressed={chartSource === "historical" && Boolean(snapshot && useChart && !draftAtt && !activeImage)} onClick={() => { setImageId(null); setChartSource("historical"); loadChart(); }} disabled={blocked}>Contoh chart untuk belajar</button>}
            {!historicalEnabled && <span className="small muted">Chart historis belum tersedia untuk akun ini. Kamu tetap bisa belajar konsep lewat mentor.</span>}
            {chartSource === "historical" && snapshot && <button type="button" disabled={blocked} onClick={()=>setUseChart(x=>!x)}>{useChart?"Belajar tanpa chart":"Gunakan chart ini"}</button>}
            {chartSource === "historical" && snapshot && <button type="button" className="chart-toggle disclosure" aria-expanded={chartOpen} aria-controls="chart-body" onClick={() => setChartPick(!chartOpen)}>{chartOpen ? "Sembunyikan chart" : "Tampilkan chart"}<span className="chev" aria-hidden="true">▾</span></button>}
          </div>
          {marketEnabled && view === "workspace" && <MarketPanel scope={marketScope} />}
          {marketRestricted && view === "workspace" && <p className="small muted market-restricted" data-testid="market-restricted">Data market (harga, skenario, aset aktif) saat ini hanya untuk akun internal Luna AI karena izin penyedia data baru mencakup penggunaan internal. Tutor, konsep, dan analisis chart tetap tersedia.</p>}
          {chartSource === "historical" && historicalEnabled && <p className="small muted example-note">Data lama yang tetap, bukan live. Mentor bisa membahas contoh ini langsung tanpa screenshot.</p>}
          {/* Kept mounted while the historical example is shown: switching back never recreates the widget. */}
          <div className="tv-body" hidden={chartSource !== "tradingview"}><TradingViewChart /></div>
          {chartSource === "historical" && (snapshot ? <div id="chart-body" className="chart-body"><HistoricalChart snapshot={snapshot} annotations={displayedAnnotations} /></div> : <div className="chart-empty">
            <h2 id="chart-title">Chart historis untuk belajar</h2>
            <p>{historicalEnabled ? "Contoh belajar: 16 candle WETH/USDC historis yang bisa dipakai mentor sebagai konteks. Untuk chart lain, unggah screenshot lewat mentor." : "Chart historis belum tersedia untuk akun ini. Kamu tetap bisa belajar konsep lewat mentor."}</p>
          </div>)}
        </section>}
        {view === "workspace" && mentorOpen && (
          // WAI-ARIA window splitter: value = mentor share of the width; arrows/Home/End move it; pointer drag on desktop.
          <div className="splitter" role="separator" tabIndex={0} aria-orientation="vertical" aria-label="Ubah lebar panel mentor"
            aria-valuemin={SPLIT.min} aria-valuemax={SPLIT.max} aria-valuenow={mentorPct} aria-valuetext={`Mentor ${mentorPct}% lebar`}
            onKeyDown={(e) => {
              const next = { ArrowLeft: (p: number) => p + SPLIT.step, ArrowRight: (p: number) => p - SPLIT.step, Home: () => SPLIT.max, End: () => SPLIT.min }[e.key];
              if (next) { e.preventDefault(); setMentorPct((p) => clampSplit(next(p))); } // functional: key repeat never reads a stale width
            }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              const move = (ev: PointerEvent) => {
                const r = mainRef.current!.getBoundingClientRect();
                setMentorPct(clampSplit(((r.right - ev.clientX) / r.width) * 100));
              };
              const el = e.currentTarget;
              const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); };
              el.addEventListener("pointermove", move);
              el.addEventListener("pointerup", up);
            }} />
        )}

        <aside className="panel" aria-label="Mentor">
          <div className="panel-head">
            <span className="mark" aria-hidden="true">✦</span>
            <h1>Luna AI</h1>
            <button type="button" onClick={() => setRulesOpen(true)} aria-haspopup="dialog">Custom Rules</button>
            {view === "workspace" && <button type="button" ref={closeMentorRef} className="close-mentor" aria-label="Tutup mentor" title="Tutup mentor" onClick={() => toggleMentor(false)}>✕</button>}
            <p className="muted small head-note">Untuk belajar, bukan rekomendasi jual atau beli.</p>
          </div>
          <div className="context">
            <div className={`context-card${ctxOpen ? " open" : ""}`} aria-label="Konteks aktif">
              <span className="chip">{draftAtt ? "Uploaded image · belum dikirim" : activeImage ? "Uploaded image" : useChart && snapshot ? `${snapshot.context.symbol} · 1h · Historical chart data` : "Belajar konsep · tanpa chart"}</span>
              {useChart && snapshot && !draftAtt && !activeImage && <button type="button" className="ctx-toggle disclosure" aria-expanded={ctxOpen} aria-controls="ctx-more" onClick={() => setCtxOpen((o) => !o)}>Detail<span className="chev" aria-hidden="true">▾</span></button>}
              {useChart && snapshot && !draftAtt && !activeImage && <span id="ctx-more" className="small muted ctx-more">Snapshot {snapshot.context.market_time} · bukan data live{view === "hub" && <> · <Link href="/">lihat di Workspace</Link> · <button type="button" className="inline" disabled={blocked} onClick={() => setUseChart(false)}>Belajar tanpa chart</button></>}</span>}
              <span className="ctx-foot">
                {rulesActive && <span className="chip gold">Custom rules active</span>}
              </span>
            </div>
          </div>

          <div className="conversation" aria-live="polite" role="region" aria-label="Riwayat percakapan" tabIndex={0} ref={convRef}
            onScroll={(e) => { const c = e.currentTarget; followLatest.current = c.scrollHeight - c.scrollTop - c.clientHeight < 48; }}>
            {!hasTurns && (
              <div className="welcome">
                {!conv && !notice && <p className="muted" role="status">Memuat percakapan…</p>}
                <p className="eyebrow">Mari pahami</p>
                <h2>Belajar melihat, bukan menebak.</h2>
                <p>Mau mulai dari mana? Aku bisa bantu kamu memahami konsep trading, langkah demi langkah.</p>
                <div className="actions">{openingActions}</div>
              </div>
            )}
            {conv?.turns.map((t) => <TurnView key={t.turn_id} hub={view === "hub"} t={t} retry={retryReq(t)} onRetry={(r) => post(r)} onSnapshot={showSnapshot} busy={blocked} hideFollowUp={t.turn_id === activeAskerId}
              image={conv.images?.find((i) => i.snapshot_id === imageOf(t)?.snapshot_id)} />)}
            {contextLoading && <p className="notice" role="status">Memuat chart… Pengiriman pesan sementara dinonaktifkan.</p>}
            {busy && (
              <div className="msg ai" role="status">
                {stage ?? "Menyiapkan penjelasan…"}{" "}
                <button type="button" onClick={() => abortRef.current?.abort()}>Batal menunggu</button>
              </div>
            )}
            {failed && failed.err.code !== "CANCELLED" && !conv?.turns.some((t) => t.client_turn_id === failed.req.client_turn_id) && (
              <div className="msg error" role="alert">
                {ERROR_TEXT[failed.err.code] ?? failed.err.message}
                {failed.err.retryable && <button type="button" disabled={blocked} onClick={() => post(failed.req)}>Coba lagi</button>}
              </div>
            )}
            {awaitCancelled && failed && (
              // shown only until the cancelled turn is terminal on the server
              <p className="notice" role="status">
                Berhenti menunggu. Server mungkin tetap menyelesaikan pesan ini (maks. {imagePolling ? 60 : 30} detik); hasilnya muncul otomatis bila ada.{" "}
                <button type="button" disabled={blocked} onClick={() => post(failed.req)}>Coba lagi</button>
              </p>
            )}
            {notice && <p className="notice" role="status">{notice}</p>}
            {pollStuck && (
              <div className="msg error" role="alert">
                {pollStuck === "ERROR" ? "Gagal memperbarui status pesan." : "Status pesan belum berubah."}{" "}
                <button
                  type="button"
                  onClick={() => {
                    setPollStuck(null);
                    setPollRun((n) => n + 1);
                  }}
                >
                  Muat ulang status
                </button>
              </div>
            )}
            {(awaiting || clarifying) && (
              <div className="guide" aria-label="Pertanyaan aktif">
                <span className="step">{clarifying ? `Klarifikasi sebelum ${ACTION_LABEL[s!.pending!.mode === "GUIDE" ? "GUIDE_ME" : s!.pending!.mode === "QUESTION" ? "ASK" : s!.pending!.mode]}` : s!.pending!.mode === "PRACTICE" ? "Soal latihan" : s!.pending!.mode === "CHECK_ANALYSIS" ? "Analisis untuk diperiksa" : `Langkah ${s!.pending!.step}`}</span>
                <p>{s!.pending!.question}</p>
                {mismatch && <p role="alert">Pertanyaan memakai snapshot lama. <button type="button" disabled={blocked} onClick={()=>showSnapshot(pendingBinding!.snapshot_id)}>Pulihkan chart panduan</button></p>}
                <div className="row">
                  {!clarifying && <button type="button" onClick={() => send("EXPLAIN_DIRECTLY")} disabled={blocked}>Jelaskan saja</button>}
                  <button type="button" onClick={() => send("EXIT_GUIDE")} disabled={blocked}>Keluar</button>
                </div>
              </div>
            )}
            {/* D-89: after a graded Practice the user picks the next exercise; nothing is sent until a click (one ordinary PRACTICE turn). */}
            {s?.mode === "PRACTICE" && s.learning_state === "COMPLETE" && !s.pending && (
              <div className="guide" aria-label="Lanjutkan latihan">
                <span className="step">Latihan selesai</span>
                <div className="row">
                  <button type="button" onClick={() => send("PRACTICE", PRACTICE_NEXT.similar)} disabled={blocked || liveBlocked}>{PRACTICE_NEXT.similar}</button>
                  <button type="button" onClick={() => send("PRACTICE", PRACTICE_NEXT.next)} disabled={blocked || liveBlocked}>{PRACTICE_NEXT.next}</button>
                </div>
              </div>
            )}
            {metadata && (
              <MetadataCard question={s!.pending!.question} conflicts={s!.pending!.conflicts ?? []} choices={metaChoices} setChoices={setMetaChoices}
                onSubmit={resolveMetadata} onExit={() => send("EXIT_GUIDE")} busy={blocked} />
            )}
            {!awaiting && !metadata && s?.suspended_pending && (
              <div className="guide">
                <button type="button" onClick={resume} disabled={blocked}>Lanjutkan panduan (langkah {s.suspended_pending.step})</button>
              </div>
            )}
          </div>

          <form
            className={`composer${dragging ? " drop" : ""}`}
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.trim() && !metadata && !liveBlocked) send("ASK", draft.trim());
            }}
            onDragOver={(e) => { if (canUpload && !blocked && !metadata) { e.preventDefault(); setDragging(true); } }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); if (canUpload && !blocked && !metadata) upload(e.dataTransfer.files[0]); }}
          >
            {liveAccess && (
              <div className="guide" role="status" aria-label={liveAccess.production ? "Status AI" : "Status uji AI nyata"}>
                {liveAccess.consentRequired && (
                  <div>
                    <span className="step">{liveAccess.production ? "Ketentuan penggunaan AI" : liveAccess.trial ? "Ketentuan uji owner" : "Ketentuan pilot"}</span>
                    {liveAccess.reconsent && <p className="small" data-testid="reconsent">Ketentuan diperbarui. Baca dan setujui versi terbaru sebelum memakai AI lagi; riwayat percakapanmu tetap ada.</p>}
                    <ul className="small">{(liveAccess.beta ? BETA_TERMS : liveAccess.production ? PRODUCTION_TERMS : liveAccess.trial ? TRIAL_TERMS : PILOT_TERMS).map((t) => <li key={t}>{t}</li>)}</ul>
                    <button type="button" className="primary" disabled={blocked}
                      onClick={() => api<LiveAccess>("/api/mentor/live", { method: "POST", body: JSON.stringify({ terms_version: liveAccess.termsVersion }) }).then(setLiveAccess).catch((e: ApiErr) => setNotice(e.message))}>
                      {liveAccess.production ? "Saya setuju dengan ketentuan penggunaan AI" : liveAccess.trial ? "Saya setuju dengan ketentuan uji" : "Saya setuju dengan ketentuan pilot"}</button>
                  </div>
                )}
                {liveAccess.actions && liveAccess.flows.length > 0 && (
                  <p className="small">AI tersedia · sisa hari ini: {liveAccess.actions.TEXT} pertanyaan · {liveAccess.actions.IMAGE} analisis gambar · {liveAccess.actions.SEARCH} pencarian berita</p>
                )}
                {liveAccess.left && liveAccess.flows.length > 0 && (
                  <details className="ai-budget">
                    <summary>AI tersedia · {liveAccess.left.http} request API tersisa</summary>
                  <p className="small">Tersedia: {liveAccess.flows.map((f) => FLOW_TEXT[f]).join(", ")}. Sisa jatah bersama: {liveAccess.left.http} request API ·{" "}
                    {liveAccess.left.generations} panggilan model · USD {liveAccess.left.usd.toFixed(4)}. Batas ini dipakai bersama oleh semua akun beta dan berlaku bersamaan; AI berhenti saat salah satunya tidak cukup, meskipun saldo provider masih ada. Sisa panggilan model bukan jumlah jawaban yang dijamin. Gagal dan perbaikan otomatis ikut mengurangi jatah.</p>
                  </details>
                )}
                {liveAccess.flows.length > 0 && liveAccess.reason && !liveBlocked && <p className="small">{liveAccess.reason}</p>}
                {liveAccess.left && !liveAccess.production && liveAccess.flows.includes("IMAGE") && <a href="/api/mentor/live/test-image" download="clear.png">Unduh gambar uji (clear.png)</a>}
                {foreignImage ? (
                  <p>{liveAccess.trial
                    ? "Uji ini hanya menganalisis clear.png dan gambar dataset yang disetujui (dicocokkan dari isi gambar); gambar ini tidak dikirim ke OpenAI. Hapus gambar ini, lalu kirim pertanyaan teks atau pakai gambar yang disetujui."
                    : "Preview ini hanya menganalisis gambar uji clear.png; gambar ini tidak dikirim ke OpenAI. Hapus gambar ini, lalu kirim pertanyaan teks atau pakai gambar uji."}</p>
                ) : liveAccess.consentRequired ? null : liveAccess.flows.length === 0 ? (
                  <p>{liveAccess.production ? "AI nyata sedang tidak tersedia:" : "Uji AI nyata sedang tidak tersedia:"} {liveAccess.reason ?? "tidak ada izin aktif."} Pesan tidak dikirim ke AI dan tidak diganti jawaban tiruan.</p>
                ) : liveAccess.flows.length === 1 && liveAccess.flows[0] === "CONFIRM" ? (
                  <>
                    <span className="step">Uji konfirmasi label</span>
                    {testConv && conv && conv.conversation_id !== testConv ? (
                      <p>Uji ini memakai gambar di percakapan uji.{" "}
                        <button type="button" disabled={blocked} onClick={async () => { await loadConv(testConv, true); store.set(testConv); }}>Buka percakapan uji</button></p>
                    ) : draftAtt ? (
                      <p>Gambar baru tidak dianalisis dalam uji ini. Hapus draft gambar, lalu pakai gambar uji yang sudah ada.</p>
                    ) : !activeImage ? (
                      <p>Gambar uji belum terbuka di percakapan ini.</p>
                    ) : !chosen.length ? (
                      <p>Buka <strong>Periksa label</strong>, centang label harga, lalu kirim pertanyaanmu tentang label itu.</p>
                    ) : (
                      <p>Label dipilih. Tulis pertanyaanmu tentang label itu, lalu Kirim.</p>
                    )}
                  </>
                ) : liveBlocked ? (
                  <p>{nextFlow === "CHART" && !liveAccess.production ? "Chart historis tidak memakai AI nyata di preview ini. Pilih Belajar tanpa chart." : `Pesan seperti ini (${FLOW_TEXT[nextFlow]}) sedang tidak tersedia${liveAccess.reason ? `: ${liveAccess.reason}` : "."}`}</p>
                ) : null}
              </div>
            )}
            {draftAtt && <DraftPreview att={draftAtt} claims={claims} setClaims={setClaims} onRemove={() => removeDraft(draftAtt.attachment_id)} busy={blocked} removeRef={removeRef} />}
            {activeImage && (
              <ActiveImage key={`${activeImage.snapshot_id}:${activeObservation?.id}`} img={activeImage} observation={activeObservation} sent={sentConfirm} selected={chosen}
                setSelected={(ids) => setConfirm({ scope: readingScope, ids })} busy={blocked} open={panel} setOpen={setPanel} onStop={() => { setImageId(null); setConfirm(null); setPanel(null); }} />
            )}
            {/* Fills the composer only; the analysis starts when the user presses Kirim. D-103: the selected historical chart gets the
                same suggestion as an uploaded image (D-99 removed the opening Explain Chart shortcut; it stays in the mode panel). */}
            {(imageReady || (useChart && snapshot && !draftAtt && !activeImage)) && !uploading && !metadata && draft.trim() !== CHART_SUGGESTION && (
              <div className="suggest" aria-label="Saran pertanyaan">
                <button type="button" className="chip" disabled={blocked} onClick={() => { setDraft(CHART_SUGGESTION); setTimeout(() => document.getElementById("composer")?.focus()); }}>{CHART_SUGGESTION}</button>
              </div>
            )}
            {uploading && <p className="notice" role="status">Mengunggah gambar… Kirim dinonaktifkan sampai selesai.</p>}
            {uploadError && <p className="msg error" role="alert">{uploadError}</p>}
            {hasTurns && modeOpen && <div id="mode-panel" className="modes disclosure-panel" onClick={(e) => { if ((e.target as HTMLElement).closest("button")) setPanel(null); }}><div className="actions">{actions}</div></div>}
            <label htmlFor="composer" className="sr-only">Pesan</label>
            <textarea
              id="composer"
              value={draft}
              maxLength={4000}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={metadata ? "Pilih metadata gambar di atas dulu" : awaiting ? "Tulis jawabanmu…" : imageReady ? "Tanya tentang gambar ini…" : "Tanya tentang konsep trading…"}
              rows={2}
              disabled={metadata}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <div className="row">
              {canUpload ? (
                <>
                  <button type="button" ref={uploadRef} onClick={() => fileRef.current?.click()} disabled={blocked || metadata} aria-describedby="upload-reason">
                    {draftAtt ? "Ganti gambar" : "Upload image"}
                  </button>
                  <span id="upload-reason" className="sr-only">Satu gambar JPEG, PNG atau WebP berisi satu panel chart, maks. {maxMb}. Bisa juga ditarik ke area ini. Gambar baru dianalisis setelah Kirim.</span>
                  <input ref={fileRef} type="file" accept={IMAGE_TYPES.join(",")} hidden onChange={(e) => upload(e.target.files?.[0])} aria-label="Pilih gambar chart" />
                </>
              ) : (
                <>
                  <button type="button" disabled aria-describedby="upload-reason" title={imageEnabled ? liveAccess?.reason ?? "Analisis gambar baru sedang tidak tersedia." : "Upload gambar belum diaktifkan."}>Upload image</button>
                  <span id="upload-reason" className="sr-only">{imageEnabled ? liveAccess?.reason ?? "Analisis gambar baru sedang tidak tersedia." : "Upload gambar belum diaktifkan di server ini."}</span>
                </>
              )}
              {hasTurns && <Toggle open={modeOpen} onToggle={() => setPanel(modeOpen ? null : "mode")} controls="mode-panel" disabled={metadata} label={`Pilih mode, aktif: ${MODE_NAME[s!.mode]}`}>
                Mode: {MODE_NAME[s!.mode]}</Toggle>}
              <button className="primary" disabled={blocked || metadata || liveBlocked || !draft.trim()}>Kirim</button>
            </div>
          </form>
        </aside>
      </main>
      {prefs && (
        <RulesDrawer
          open={rulesOpen}
          prefs={prefs}
          onClose={() => setRulesOpen(false)}
          onSaved={(p) => {
            setPrefs(p);
            setNotice("Preferensi tersimpan. Berlaku untuk pesan berikutnya.");
          }}
          save={(config, expected_revision) => api("/api/mentor/preferences", { method: "PUT", body: JSON.stringify({ config, expected_revision }) })}
        />
      )}
    </div>
  );
}


function TurnView({ t, hub, retry, onRetry, onSnapshot, busy, hideFollowUp, image }: { t: Turn; hub: boolean; retry: TurnReq | null; onRetry: (r: TurnReq) => void; onSnapshot: (id:string)=>void; busy: boolean; hideFollowUp: boolean; image?: ImageView }) {
  const c = t.envelope?.content;
  const context=t.envelope?.contexts.find(c=>c.source_type==="PLATFORM_DATA");
  const imageCtx = imageOf(t);
  const newsLabels:Partial<Record<string,string>>={INTERPRETATION:"Kemungkinan kaitan dengan harga"};
  const labels={SUMMARY:"Ringkasan",OBSERVATION:"Observasi",INTERPRETATION:"Interpretasi",SCENARIO:"Skenario",INVALIDATION:"Invalidation",LEARNING_NOTE:"Catatan belajar",FEEDBACK:"Feedback"};
  return (
    <>
      <div className="msg user">
        {imageCtx && image && (image.attachment.available
          ? <ZoomImage src={contentUrl(image.snapshot_id)} alt="Gambar chart yang dikirim" label="Perbesar gambar riwayat" className="thumb small-thumb" />
          : <UnavailableNote att={image.attachment} />)}
        {t.user_message || <em>{ACTION_LABEL[t.action]}</em>}
      </div>
      {t.status === "PENDING" && <div className="msg ai muted">Sedang diproses…</div>}
      {t.status === "FAILED" && t.error && (
        <div className="msg error" role="alert">
          {[OBSERVER_TRUNCATED, OBSERVER_INCOMPLETE].includes(t.error.message) ? t.error.message : ERROR_TEXT[t.error.code] ?? t.error.message}{" "}
          {t.error.retryable && (retry
            ? <button type="button" onClick={() => onRetry(retry)} disabled={busy}>Coba lagi</button>
            : <span className="small">Input asli pesan lama ini tidak tersimpan, jadi tidak bisa diulang persis. Kirim sebagai pesan baru.</span>)}
        </div>
      )}
      {c && (
        <div className="msg ai">
          <div className="meta">
            {(!t.envelope?.news || imageCtx || context) && <span className="chip small">{imageCtx ? "Uploaded image · bukan data live" : t.envelope?.market ? `Data market · ${t.envelope.market.analyses.some((a) => a.replay) ? "REPLAY" : t.envelope.market.analyses.some((a) => a.mock) ? "DEMO" : "server"}` : context ? `Historical chart data · ${context.symbol} · ${context.timeframe}` : t.envelope?.news_request ? "Butuh detail berita" : t.status === "NEEDS_CONTEXT" ? "Butuh chart" : "Belajar konsep · tanpa chart"}</span>}
            {context && (hub ? <Link href="/" className="small">Lihat chart di Workspace</Link>
              : <button type="button" onClick={()=>onSnapshot(context.snapshot_id!)} disabled={busy}>Lihat snapshot</button>)}
            {c.assessment && <span className="chip small gold">{ASSESSMENT[c.assessment]}</span>}
            {c.evidence_refs.length === 0 && !t.envelope?.news && !t.envelope?.market && t.status === "COMPLETED" && <span className="muted small">Penjelasan umum · bukan materi terkurasi</span>}
          </div>
          {context && <p className="small muted">Market time: {context.market_time} · UTC</p>}
          {c.sections.map((sec, i) => <div key={i}>{(context || imageCtx || (t.envelope?.news && sec.kind !== "SUMMARY")) && <strong className="small">{(t.envelope?.news && newsLabels[sec.kind]) || labels[sec.kind]}</strong>}<SectionText text={sec.text} suffix={t.envelope?.news && sec.evidence_refs.length > 0 && <span className="small muted">{sec.evidence_refs.map((r) => { const n = Number(r.replace("news:", "")), source = t.envelope?.news?.sources[n - 1]; return source && /^https:\/\//i.test(source.url) ? <a key={r} href={source.url} target="_blank" rel="noopener noreferrer"> [{n}]</a> : null; })}</span>} /></div>)}
          {t.envelope?.market?.analyses.map((a) => <MarketCard key={a.snapshot_id} a={a} />)}
          {t.envelope?.market?.active && <ActiveList active={t.envelope.market.active} />}
          {t.envelope?.image && <ImageFacts info={t.envelope.image} img={image} confirmedLabelIds={confirmedOf(t)} />}
          {Boolean(t.envelope?.evidence?.length) && <details><summary>Bukti chart</summary><ul>{t.envelope!.evidence!.map(f=><li key={f.evidence_ref}>{f.time} · {f.field}: {String(f.value)}</li>)}</ul><ol>{t.envelope!.annotations.map(a=><li key={a.number}>#{a.number} {a.label} · {a.time} · {a.price}</li>)}</ol></details>}
          {t.envelope?.news && <details><summary>Sumber &amp; detail</summary>
            <p className="small muted">{t.envelope.news.eventDay ? `Kejadian ${t.envelope.news.eventDay.date}` : t.envelope.news.latestHours ? "Pencarian berita terkini" : `Waktu candle ${t.envelope.news.candleTime} UTC`} · dicari {t.envelope.news.candleTime} UTC · estimasi biaya pencarian ${t.envelope.news.searchUsd.toFixed(3)}{t.envelope.news.cached ? " (cache)" : ""}</p>
            <p className="small muted">{t.envelope.news.timeBasis === "image_reading" ? "Waktu diambil dari pembacaan label gambar yang belum dikonfirmasi. " : ""}{t.envelope.news.assumedYear ? `Tahun ${t.envelope.news.assumedYear} diasumsikan karena pesan tidak menyebut tahun. ` : ""}{t.envelope.news.zoneAssumed ? "“Hari ini” dibaca menurut Asia/Jakarta karena pesan tidak menyebut zona. " : ""}Tanggal halaman dapat berarti publikasi atau perubahan. Waktu kejadian dan publikasi pasti belum terverifikasi{t.envelope.news.latestHours ? "." : "; tautan ini tidak membuktikan penyebab candle."}</p>
            {/* Plain text only (cleaned again for rows stored before the D-94 smoke fixes); a time without a zone is never "before the candle". */}
            <ol>{t.envelope.news.sources.map((source) => <li key={source.url}>{/^https:\/\//i.test(source.url) && <a href={source.url} target="_blank" rel="noopener noreferrer">{cleanText(source.title)}</a>}
              {source.pageDate && <> · tanggal halaman: {source.pageDate}{zonedTime(source.pageDate) ? "" : " (zona waktu tidak disebut)"}</>}
              {t.envelope?.news?.latestHours ? "" : source.beforeCandle && zonedTime(source.pageDate) ? " · timestamp halaman sebelum candle" : " · belum terbukti tersedia saat candle"}
              {source.timeUnverified ? " · waktu publikasi belum terverifikasi" : source.timeUnknown ? " · tanpa tanggal, tidak dipakai di ringkasan" : source.relevant === false && " · halaman umum atau di luar waktu, tidak dipakai di ringkasan"}
              {source.description && <p className="small">Cuplikan indeks: {cleanText(source.description)}</p>}</li>)}</ol>
            <p className="small muted">Pencarian oleh <a href="https://brave.com/search/api/" target="_blank" rel="noopener noreferrer">Brave Search API</a>.</p>
            {c.uncertainties.length > 0 && <p className="muted small">Keterbatasan: {inlineMd(c.uncertainties.join(" "))}</p>}
          </details>}
          {!t.envelope?.news && c.uncertainties.length > 0 && <p className="muted small">Ketidakpastian: {inlineMd(c.uncertainties.join(" "))}</p>}
          {c.follow_up && !hideFollowUp && <p className="follow">{inlineMd(c.follow_up)}</p>}
        </div>
      )}
    </>
  );
}

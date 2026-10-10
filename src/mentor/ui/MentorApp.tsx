"use client";
import { createBrowserClient } from "@supabase/ssr";
import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_PREFERENCES, type Preferences } from "../contracts/preferences";
import type { Action, Envelope, LearningState } from "../contracts/turn";
import { activeQuestionTurnId } from "./pending";
import { startPolling } from "./poll";
import RulesDrawer from "./RulesDrawer";
import HistoricalChart from "./HistoricalChart";
import type { HistoricalSnapshot, ContextRef, ContextSelector, Annotation } from "../contracts/context";

type ApiErr = { code: string; message: string; retryable: boolean };
type Turn = {
  turn_id: string;
  client_turn_id: string;
  action: Action;
  user_message: string;
  status: "PENDING" | "COMPLETED" | "NEEDS_CONTEXT" | "OUT_OF_SCOPE" | "FAILED";
  envelope: Envelope | null;
  error: ApiErr | null;
  contexts?: ContextRef[];
};
type Conv = { conversation_id: string; state: LearningState; state_version: number; turns: Turn[] };
type TurnReq = { client_turn_id: string; action: Action; message: string; contexts?: ContextSelector[] };

const ACTION_LABEL: Record<Action, string> = {
  ASK: "",
  GUIDE_ME: "Guide Me",
  CHECK_ANALYSIS: "Check My Analysis",
  PRACTICE: "Practice",
  EXPLAIN_CHART: "Explain Chart",
  EXPLAIN_DIRECTLY: "Jelaskan saja",
  EXIT_GUIDE: "Keluar dari panduan",
  RESUME_GUIDE: "Lanjutkan panduan",
  RESOLVE_IMAGE_METADATA: "Pilih metadata gambar", // TA3: no image UI yet
};
const ASSESSMENT = { CORRECT: "Tepat", PARTIAL: "Sebagian tepat", INCORRECT: "Belum tepat" };
const ERROR_TEXT: Record<string, string> = {
  PROVIDER_UNCONFIGURED: "Mentor AI belum dikonfigurasi di server (GEMINI_API_KEY kosong). Belum ada jawaban AI yang bisa dibuat.",
  PROVIDER_TIMEOUT: "Mentor terlalu lama merespons. Pesanmu tetap tersimpan; coba lagi.",
  PROVIDER_UNAVAILABLE: "Mentor sedang tidak tersedia.",
  OUTPUT_INVALID: "Jawaban mentor tidak lolos pemeriksaan, jadi tidak ditampilkan.",
  RATE_LIMITED: "Batas harian pesan mentor tercapai.",
  TURN_ACTIVE: "Pesan sebelumnya masih diproses.",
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

export default function MentorApp({ testProvider }: { testProvider: boolean }) {
  const [conv, setConv] = useState<Conv | null>(null);
  const [prefs, setPrefs] = useState<{ config: Preferences; revision: number } | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<TurnReq | null>(null);
  const [failed, setFailed] = useState<{ req: TurnReq; err: ApiErr } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<HistoricalSnapshot | null>(null);
  const [useChart, setUseChart] = useState(false);
  const [contextLoading, setContextLoading] = useState(false);
  // Guard submissions immediately, before React commits the disabled controls.
  const contextLoadRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const convRef = useRef<HTMLDivElement>(null);

  const selectSnapshot = useCallback(async (path: string, init?: RequestInit) => {
    if (contextLoadRef.current) return null;
    contextLoadRef.current = true;
    setContextLoading(true);
    setNotice(null);
    try {
      const selected = await api<HistoricalSnapshot>(path, init);
      setSnapshot(selected);
      setUseChart(true);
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
      const last = [...c.turns].reverse().flatMap(t => t.contexts ?? t.envelope?.contexts ?? []).find(x=>x.source_type === "PLATFORM_DATA");
      const snapshotId = bound?.snapshot_id ?? last?.snapshot_id;
      if (snapshotId) await selectSnapshot(`/api/mentor/snapshots/${snapshotId}`);
    }
    return c;
  }, [selectSnapshot]);

  useEffect(() => {
    // StrictMode (dev) runs this effect twice; only the live run may create/pick the conversation,
    // otherwise localStorage and the shown conversation can diverge (UAT U08 regression).
    let live = true;
    (async () => {
      try {
        const p = await api<{ config: Preferences; revision: number }>("/api/mentor/preferences");
        if (!live) return;
        setPrefs(p);
        const id = store.get();
        if (id) {
          try {
            await loadConv(id, true);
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
  }, [loadConv]);

  // Statuses, not just length: PENDING → COMPLETED via polling adds the answer without a new turn.
  const turnsKey = conv?.turns.map((t) => t.status).join() ?? "";
  useEffect(() => {
    // Scroll only the conversation pane; scrolling the page would push the composer off-screen on small viewports.
    const c = convRef.current;
    if (c) c.scrollTop = c.scrollHeight;
  }, [turnsKey, busy]);

  // Refresh while a turn is PENDING (after Cancel or a reload mid-turn). Bounded; transient fetch errors
  // keep polling within the same budget; gives up with a visible reload control; stops on unmount.
  const [pollStuck, setPollStuck] = useState<null | "ERROR" | "LIMIT">(null);
  const [pollRun, setPollRun] = useState(0);
  const convId = conv?.conversation_id;
  const pendingKey = conv?.turns.filter((t) => t.status === "PENDING").map((t) => t.turn_id).join() ?? "";
  // After Cancel the server may not have created the turn yet: keep polling until that turn is terminal.
  const cancelledId = failed?.err.code === "CANCELLED" ? failed.req.client_turn_id : null;
  const isTerminal = (turns: Turn[], id: string) => turns.some((t) => t.client_turn_id === id && t.status !== "PENDING");
  const awaitCancelled = cancelledId && conv && !isTerminal(conv.turns, cancelledId) ? cancelledId : null;
  useEffect(() => {
    if (!convId || (!pendingKey && !awaitCancelled) || busy) return;
    const waiting = (turns: { status: string }[]) =>
      turns.some((t) => t.status === "PENDING") || (awaitCancelled !== null && !isTerminal(turns as Turn[], awaitCancelled));
    return startPolling(async () => (await loadConv(convId)).turns, setPollStuck, undefined, undefined, waiting);
  }, [convId, pendingKey, awaitCancelled, busy, pollRun, loadConv]);

  async function post(req: TurnReq) {
    if (!conv || !prefs || busy || contextLoadRef.current) return;
    req = { ...req, contexts: req.contexts ?? (req.action === "EXIT_GUIDE" ? [] : useChart && snapshot ? selectors([snapshot.context]) : []) };
    setBusy(req);
    setFailed(null);
    setNotice(null);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      await api(`/api/mentor/conversations/${conv.conversation_id}/turns`, {
        method: "POST",
        signal: ctrl.signal,
        body: JSON.stringify({ ...req, expected_state_version: conv.state_version, preferences_revision: prefs.revision }),
      });
      if (req.message && req.message === draft.trim()) setDraft(""); // keep input until a validated response exists
      await loadConv(conv.conversation_id);
    } catch (e) {
      if (ctrl.signal.aborted) {
        setFailed({ req, err: { code: "CANCELLED", message: "", retryable: true } });
        await loadConv(conv.conversation_id).catch(() => {}); // shows the PENDING turn; polling picks up the result
      } else {
        const err = e as ApiErr;
        if (err.code === "PREFERENCES_CONFLICT") setPrefs(await api("/api/mentor/preferences"));
        setFailed({ req, err });
        await loadConv(conv.conversation_id).catch(() => {});
      }
    } finally {
      setBusy(null);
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
    if(binding){const s=await showSnapshot(binding.snapshot_id);if(!s)return;await post({client_turn_id:crypto.randomUUID(),action:"RESUME_GUIDE",message:"",contexts:selectors([s.context])});}
    else await send("RESUME_GUIDE");
  };

  const s = conv?.state;
  const awaiting = s?.pending && (s.learning_state === "AWAITING_ANSWER" || s.learning_state === "AWAITING_REASONING");
  const clarifying = s?.pending?.kind === "CLARIFICATION";
  // The active card shows pending.question; hide only the follow_up of the turn that asked it.
  const activeAskerId = awaiting || clarifying ? activeQuestionTurnId(conv?.turns ?? [], s!.pending) : null;
  const rulesActive = prefs && JSON.stringify(prefs.config) !== JSON.stringify(DEFAULT_PREFERENCES);
  const hasTurns = (conv?.turns.length ?? 0) > 0;
  const blocked = !!busy || contextLoading || !conv || !prefs; // not ready yet: clicks would otherwise be dropped silently
  const pendingBinding=s?.pending?.context_binding;
  const mismatch=Boolean(pendingBinding && (!useChart || snapshot?.context.snapshot_id!==pendingBinding.snapshot_id));
  const displayedAnnotations=snapshot ? [...(conv?.turns??[])].reverse().find(t=>t.envelope?.contexts.some(c=>c.snapshot_id===snapshot.context.snapshot_id))?.envelope?.annotations ?? NO_ANNOTATIONS : NO_ANNOTATIONS;

  const actions = (
    <>
      <button type="button" onClick={() => send("EXPLAIN_CHART")} disabled={blocked || !useChart || !snapshot}>Explain Chart</button>
      <button type="button" onClick={() => send("GUIDE_ME", draft.trim())} disabled={blocked}>Guide Me</button>
      <button type="button" onClick={() => send("CHECK_ANALYSIS", draft.trim())} disabled={blocked}>Check My Analysis</button>
      <button type="button" onClick={() => send("PRACTICE", draft.trim())} disabled={blocked}>Practice</button>
    </>
  );

  return (
    <div className="app">
      <header className="topbar">
        <strong>AI Trading Mentor</strong>
        <span className="muted">Prototype lokal</span>
        {testProvider && <span className="badge warn">TEST PROVIDER · bukan AI nyata</span>}
        <button
          type="button"
          className="link"
          onClick={async () => {
            await createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!).auth.signOut();
            window.location.replace("/login");
          }}
        >
          Keluar akun
        </button>
      </header>
      <main className="workspace">
        <section className="chart" aria-label="Chart historis">
          <div className="tabs">
            <button type="button" onClick={loadChart} disabled={blocked}>Muat chart historis</button>
            {snapshot && <button type="button" disabled={blocked} onClick={()=>setUseChart(x=>!x)}>{useChart?"Belajar tanpa chart":"Gunakan chart ini"}</button>}
          </div>
          {snapshot ? <HistoricalChart snapshot={snapshot} annotations={displayedAnnotations} /> : <div className="chart-empty">
            <h2 id="chart-title">Chart historis untuk belajar</h2>
            <p>Muat 16 candle WETH/USDC historis. Tab, pin dan compare tersedia di TA4.</p>
          </div>}
        </section>

        <aside className="panel" aria-label="AI Trading Mentor">
          <div className="panel-head">
            <div>
              <h1>AI Trading Mentor</h1>
              <p className="muted">Untuk belajar, bukan rekomendasi jual atau beli.</p>
            </div>
            <button type="button" onClick={() => setRulesOpen(true)} aria-haspopup="dialog">Custom Rules</button>
          </div>
          <div className="context">
            <span className="chip">{useChart && snapshot ? `${snapshot.context.symbol} · 1h · Historical chart data` : "Belajar konsep · tanpa chart"}</span>
            {rulesActive && <span className="chip gold">Custom rules active</span>}
            <span className="muted small">
              <button type="button" disabled aria-describedby="later">Pin chart</button>{" "}
              <button type="button" disabled aria-describedby="later">Compare</button>
              <span id="later" className="sr-only">Tersedia setelah chart terhubung (TA4).</span>
            </span>
          </div>

          <div className="conversation" aria-live="polite" ref={convRef}>
            {!hasTurns && (
              <div className="welcome">
                {!conv && !notice && <p className="muted" role="status">Memuat percakapan…</p>}
                <p>Mau mulai dari mana? Aku bisa bantu kamu memahami konsep trading, langkah demi langkah.</p>
                <div className="actions">{actions}</div>
              </div>
            )}
            {conv?.turns.map((t) => <TurnView key={t.turn_id} t={t} onRetry={() => post({ client_turn_id: t.client_turn_id, action: t.action, message: t.user_message, contexts:selectors(t.contexts??t.envelope?.contexts) })} onSnapshot={showSnapshot} busy={blocked} hideFollowUp={t.turn_id === activeAskerId} />)}
            {contextLoading && <p className="notice" role="status">Memuat chart… Pengiriman pesan sementara dinonaktifkan.</p>}
            {busy && (
              <div className="msg ai" role="status">
                Menyiapkan penjelasan…{" "}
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
                Berhenti menunggu. Server mungkin tetap menyelesaikan pesan ini (maks. 30 detik); hasilnya muncul otomatis bila ada.{" "}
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
                <span className="step">{clarifying ? `Klarifikasi sebelum ${ACTION_LABEL[s!.pending!.mode === "GUIDE" ? "GUIDE_ME" : s!.pending!.mode === "QUESTION" ? "ASK" : s!.pending!.mode]}` : `Langkah ${s!.pending!.step}`}</span>
                <p>{s!.pending!.question}</p>
                {mismatch && <p role="alert">Pertanyaan memakai snapshot lama. <button type="button" disabled={blocked} onClick={()=>showSnapshot(pendingBinding!.snapshot_id)}>Pulihkan chart panduan</button></p>}
                <div className="row">
                  {!clarifying && <button type="button" onClick={() => send("EXPLAIN_DIRECTLY")} disabled={blocked}>Jelaskan saja</button>}
                  <button type="button" onClick={() => send("EXIT_GUIDE")} disabled={blocked}>Keluar</button>
                </div>
              </div>
            )}
            {!awaiting && s?.suspended_pending && (
              <div className="guide">
                <button type="button" onClick={resume} disabled={blocked}>Lanjutkan panduan (langkah {s.suspended_pending.step})</button>
              </div>
            )}
          </div>

          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.trim()) send("ASK", draft.trim());
            }}
          >
            {hasTurns && (
              <details className="modes">
                <summary>Mode</summary>
                <div className="actions">{actions}</div>
              </details>
            )}
            <label htmlFor="composer" className="sr-only">Pesan</label>
            <textarea
              id="composer"
              value={draft}
              maxLength={4000}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={awaiting ? "Tulis jawabanmu…" : "Tanya tentang konsep trading…"}
              rows={2}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <div className="row">
              <button type="button" disabled aria-describedby="upload-reason" title="Upload gambar tersedia di TA3.">Upload image</button>
              <span id="upload-reason" className="sr-only">Upload gambar tersedia di TA3.</span>
              <button className="primary" disabled={blocked || !draft.trim()}>Kirim</button>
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

function TurnView({ t, onRetry, onSnapshot, busy, hideFollowUp }: { t: Turn; onRetry: () => void; onSnapshot: (id:string)=>void; busy: boolean; hideFollowUp: boolean }) {
  const c = t.envelope?.content;
  const context=t.envelope?.contexts.find(c=>c.source_type==="PLATFORM_DATA");
  const labels={SUMMARY:"Ringkasan",OBSERVATION:"Observasi",INTERPRETATION:"Interpretasi",SCENARIO:"Skenario",INVALIDATION:"Invalidation",LEARNING_NOTE:"Catatan belajar",FEEDBACK:"Feedback"};
  return (
    <>
      <div className="msg user">{t.user_message || <em>{ACTION_LABEL[t.action]}</em>}</div>
      {t.status === "PENDING" && <div className="msg ai muted">Sedang diproses…</div>}
      {t.status === "FAILED" && t.error && (
        <div className="msg error" role="alert">
          {ERROR_TEXT[t.error.code] ?? t.error.message}{" "}
          {t.error.retryable && <button type="button" onClick={onRetry} disabled={busy}>Coba lagi</button>}
        </div>
      )}
      {c && (
        <div className="msg ai">
          <div className="meta">
            <span className="chip small">{context ? `Historical chart data · ${context.symbol} · ${context.timeframe}` : t.status === "NEEDS_CONTEXT" ? "Butuh chart" : "Belajar konsep · tanpa chart"}</span>
            {context && <button type="button" onClick={()=>onSnapshot(context.snapshot_id!)} disabled={busy}>Lihat snapshot</button>}
            {c.assessment && <span className="chip small gold">{ASSESSMENT[c.assessment]}</span>}
            {c.evidence_refs.length === 0 && t.status === "COMPLETED" && <span className="muted small">Penjelasan umum · bukan materi terkurasi</span>}
          </div>
          {context && <p className="small muted">Market time: {context.market_time} · UTC</p>}
          {c.sections.map((sec, i) => <div key={i}>{context && <strong className="small">{labels[sec.kind]}</strong>}<p>{sec.text}</p></div>)}
          {Boolean(t.envelope?.evidence?.length) && <details><summary>Bukti chart</summary><ul>{t.envelope!.evidence!.map(f=><li key={f.evidence_ref}>{f.time} · {f.field}: {String(f.value)}</li>)}</ul><ol>{t.envelope!.annotations.map(a=><li key={a.number}>#{a.number} {a.label} · {a.time} · {a.price}</li>)}</ol></details>}
          {c.uncertainties.length > 0 && <p className="muted small">Ketidakpastian: {c.uncertainties.join(" ")}</p>}
          {c.follow_up && !hideFollowUp && <p className="follow">{c.follow_up}</p>}
        </div>
      )}
    </>
  );
}

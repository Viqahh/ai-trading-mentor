"use client";
// TA3 §6 presentational pieces. State and requests live in MentorApp; the server is the source of truth
// (draft, images, observations and resolutions come back from GET conversation, so a refresh restores them).
import { effectiveMeta, type ContextSelector, type ImageObservation, type ImageTurnInfo } from "../contracts/context";
import type { MetadataConflict } from "../contracts/turn";
import { useRef } from "react";

export type Att = {
  attachment_id: string; status: "DRAFT" | "SENT" | "EXPIRED" | "DELETED"; mime: string; byte_size: number; width: number; height: number;
  created_at: string; sent_at: string | null; expires_at: string; available: boolean; sha256?: string;
};
export type ImageView = {
  snapshot_id: string; attachment: Att; user_claimed: { symbol: string | null; timeframe: string | null } | null;
  observations: { id: string; payload: ImageObservation; /** server: the reading the next attempt reuses (cache contract) */ active?: boolean }[];
  resolutions: { field: "symbol" | "timeframe"; choice: "LABEL" | "CLAIM" | "UNKNOWN"; value: string | null; turn_id: string; observation_id: string; effective: boolean }[];
  /** D-66, decided by the server from the image hash; missing → false (only the reviewed test image) */ price_confirmable?: boolean;
};
export type Choice = "LABEL" | "CLAIM" | "UNKNOWN";

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const CONFIRMABLE = new Set(["PRICE_AXIS", "PRICE_TAG", "SYMBOL", "TIMEFRAME"]);
const PRICE_KINDS = new Set(["PRICE_AXIS", "PRICE_TAG"]);
export const QUALITATIVE_NOTE = "Gambar ini dijelaskan secara kualitatif: angka di dalamnya hanya pembacaan dan tidak dipakai sebagai harga. Kirim satu panel chart.";
export const contentUrl = (id: string) => `/api/mentor/attachments/${id}/content`;
export const isImageBinding = (b?: { context_id: string } | null) => Boolean(b?.context_id.startsWith("ctx_img_"));
export const imageSelector = (attachment_id: string, o: Partial<Extract<ContextSelector, { source_type: "UPLOADED_IMAGE" }>> = {}): ContextSelector =>
  ({ source_type: "UPLOADED_IMAGE", attachment_id, user_symbol: null, user_timeframe: null, confirmed: null, ...o });
const kb = (n: number) => (n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const when = (iso: string) => new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });

/** Symbol/timeframe as shown to the user, with provenance: resolution > own claim > unknown. Never from an unconfirmed label. */
export function metadataText(img: ImageView): string {
  const one = (field: "symbol" | "timeframe") => {
    const r = img.resolutions.filter((x) => x.field === field && x.effective).at(-1);
    if (r) return r.value ? `${r.value} (${r.choice === "LABEL" ? "label dikonfirmasi" : "pilihanmu"})` : "tidak diketahui";
    const claim = img.user_claimed?.[field];
    return claim ? `${claim} (klaimmu)` : "tidak diketahui";
  };
  return `symbol ${one("symbol")} · timeframe ${one("timeframe")}`;
}

/** What the reading saw for symbol/timeframe (never confirmed by itself) and what it could not read. */
export function readingText(observation: { payload: ImageObservation } | null): string[] {
  if (!observation) return [];
  const o = observation.payload;
  const read = [o.symbol_label, o.timeframe_label].map((id) => o.readable_labels.find((l) => l.id === id)?.text).filter(Boolean);
  return [read.length ? `Terbaca di gambar (belum dikonfirmasi): ${read.join(" · ")}` : "Symbol/timeframe tidak terbaca di gambar",
    ...(o.uncertainties.length ? [`Belum diketahui: ${o.uncertainties.join(" ")}`] : [])];
}

/**
 * D-97: symbol/timeframe the reading found but nobody confirmed, with the one step that makes them facts. Shown under the
 * answer so a turn cannot leave the user with "tidak dapat dipastikan" while the reading sits in a collapsed panel.
 * Empty once this turn confirmed that label or the field is settled (effectiveMeta: resolution, else the user's claim):
 * then the answer and `metadataText` may state it as a fact with its provenance.
 * `observationId` is the reading the answer used, so an older answer keeps quoting its own reading (provenance) instead of
 * a newer observation's labels; without one the active reading is used (the live image, which has no answer yet).
 */
export function unconfirmedMetaText(img: ImageView | undefined, observationId?: string | null, confirmedLabelIds: string[] = []): string | null {
  const obs = observationId ? img?.observations.find((x) => x.id === observationId)
    : img?.observations.find((x) => x.active) ?? img?.observations.at(-1);
  const o = obs?.payload;
  if (!o) return null;
  const settled = img!.resolutions.filter((r) => r.effective);
  const open = ([["symbol", o.symbol_label], ["timeframe", o.timeframe_label]] as const)
    .filter(([field, id]) => !effectiveMeta(field, settled, img!.user_claimed).settled && !(id && confirmedLabelIds.includes(id)))
    .map(([, id]) => o.readable_labels.find((l) => l.id === id)?.text).filter(Boolean);
  return open.length ? `Terbaca di gambar, belum dikonfirmasi: ${open.join(" · ")} — centang di "Periksa label" lalu kirim, agar dipakai sebagai fakta.` : null;
}

/**
 * Thumbnail that opens the same image larger in a native modal <dialog> (Escape closes, focus returns to the thumbnail).
 * Only shows the already-loaded image: no upload and no model call. Helps the user check legibility, not the observer.
 */
export function ZoomImage({ src, alt, label, className }: { src: string; alt: string; label: string; className: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="zoom-thumb" aria-label={label} onClick={() => ref.current?.showModal()}>
        {/* eslint-disable-next-line @next/next/no-img-element -- private, session-checked route; not optimizable */}
        <img src={src} alt={alt} className={className} />
      </button>
      <dialog ref={ref} className="zoom" aria-label={alt} onClick={(e) => { if (e.target === e.currentTarget) ref.current?.close(); }}>
        <button type="button" className="zoom-close" onClick={() => ref.current?.close()}>Tutup</button>
        {/* eslint-disable-next-line @next/next/no-img-element -- same private route as the thumbnail */}
        <img src={src} alt="" />
      </dialog>
    </>
  );
}

export function UnavailableNote({ att }: { att: Att }) {
  return <span className="chip small warn-chip">{att.status === "DELETED" ? "Gambar dihapus" : "Gambar kedaluwarsa"} · tidak bisa dianalisis lagi</span>;
}

export function DraftPreview({ att, claims, setClaims, onRemove, busy, removeRef }: {
  att: Att; claims: { symbol: string; timeframe: string }; setClaims: (c: { symbol: string; timeframe: string }) => void;
  onRemove: () => void; busy: boolean; removeRef: React.RefObject<HTMLButtonElement | null>;
}) {
  return (
    <div className="image-draft" aria-label="Gambar siap dikirim">
      <ZoomImage src={contentUrl(att.attachment_id)} alt="Pratinjau gambar chart yang diunggah" label="Perbesar pratinjau gambar" className="thumb" />
      <div className="image-meta">
        <span className="chip small">Belum dianalisis</span>
        <span className="small muted">{kb(att.byte_size)} · {att.width}×{att.height}px</span>
        <div className="claims">
          <label>Symbol (opsional)<input value={claims.symbol} maxLength={20} pattern="[A-Za-z0-9./:_\-]{1,20}" onChange={(e) => setClaims({ ...claims, symbol: e.target.value })} disabled={busy} /></label>
          <label>Timeframe (opsional)<input value={claims.timeframe} maxLength={6} pattern="[A-Za-z0-9]{1,6}" onChange={(e) => setClaims({ ...claims, timeframe: e.target.value })} disabled={busy} /></label>
        </div>
        <button type="button" ref={removeRef} onClick={onRemove} disabled={busy}>Hapus gambar</button>
      </div>
    </div>
  );
}

/** A disclosure that looks and acts like a control (button + chevron + aria-expanded), not plain text. */
export function Toggle({ open, onToggle, controls, children, disabled, label }: { open: boolean; onToggle: () => void; controls: string; children: React.ReactNode; disabled?: boolean; label?: string }) {
  return (
    <button type="button" className="disclosure" aria-expanded={open} aria-controls={controls} onClick={onToggle} disabled={disabled} aria-label={label}>
      {children}<span className="chev" aria-hidden="true">▾</span>
    </button>
  );
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * The sent image in use, compact: thumbnail, "not live" and confirmation status stay visible; metadata/time and the
 * label check open on demand. `sent` = labels confirmed by the last sent message on this reading; `selected` = the
 * composer's choice, used only when the next message is sent.
 */
export type Panel = "mode" | "detail" | "labels" | null; // one composer panel open at a time keeps the chat usable
export function ActiveImage({ img, observation, sent, selected, setSelected, onStop, busy, open, setOpen }: {
  img: ImageView; observation: { id: string; payload: ImageObservation } | null; sent: string[]; selected: string[]; setSelected: (ids: string[]) => void;
  onStop: () => void; busy: boolean; open: Panel; setOpen: (p: Panel) => void;
}) {
  const toggle = (k: "detail" | "labels") => setOpen(open === k ? null : k);
  // D-66: on any image but the reviewed test image only symbol/timeframe can be confirmed (the server refuses prices anyway)
  const labels = observation?.payload.readable_labels.filter((l) => CONFIRMABLE.has(l.kind) && (img.price_confirmable || !PRICE_KINDS.has(l.kind))) ?? [];
  const dirty = !sameSet(selected, sent);
  const status = `${sent.length ? `${sent.length} label dikonfirmasi` : "Label belum dikonfirmasi"}${dirty ? " · pilihan belum dikirim" : ""}`;
  return (
    <div className="image-active" aria-label="Gambar yang dipakai">
      <div className="image-strip">
        {img.attachment.available
          ? <ZoomImage src={contentUrl(img.snapshot_id)} alt="Gambar chart yang sedang dipakai" label="Perbesar gambar yang dipakai" className="thumb small-thumb" />
          : <UnavailableNote att={img.attachment} />}
        <div className="image-status">
          <span className="chip small">Uploaded image · bukan data live</span>
          {labels.length > 0 && <span className={`chip small${sent.length ? " gold" : ""}`} role="status">{status}</span>}
        </div>
      </div>
      <div className="row">
        <Toggle open={open === "detail"} onToggle={() => toggle("detail")} controls="image-detail">Detail gambar</Toggle>
        {labels.length > 0 && <Toggle open={open === "labels"} onToggle={() => toggle("labels")} controls="image-labels">Periksa label ({labels.length})</Toggle>}
      </div>
      {open === "detail" && (
        <div id="image-detail" className="disclosure-panel">
          <p className="small muted">{metadataText(img)} · diunggah {when(img.attachment.created_at)} (bukan tanggal chart)</p>
          {readingText(observation).map((t) => <p key={t} className="small muted">{t}</p>)}
          {!img.price_confirmable && <p className="small muted" role="note">{QUALITATIVE_NOTE}</p>}
          <button type="button" onClick={onStop} disabled={busy}>Belajar tanpa gambar</button>
        </div>
      )}
      {open === "labels" && (
        <fieldset id="image-labels" className="disclosure-panel label-chips">
          <legend className="small muted">Pilihan berlaku setelah dikirim bersama pertanyaanmu, lalu tetap dipakai untuk gambar ini.</legend>
          {!img.price_confirmable && <p className="small muted" role="note">{QUALITATIVE_NOTE}</p>}
          {labels.map((l) => {
            const on = selected.includes(l.id);
            const state = sent.includes(l.id) ? (on ? "dikonfirmasi" : "dilepas saat dikirim") : on ? "dipilih · belum dikirim" : "belum dikonfirmasi";
            return (
              <label key={l.id} className="opt">
                <input type="checkbox" checked={on} disabled={busy} onChange={(e) => setSelected(e.target.checked ? [...selected, l.id] : selected.filter((x) => x !== l.id))} />
                <span>{l.text} <span className="muted small">· {l.kind} · {state}</span></span>
              </label>
            );
          })}
        </fieldset>
      )}
    </div>
  );
}

export function MetadataCard({ question, conflicts, choices, setChoices, onSubmit, onExit, busy }: {
  question: string; conflicts: MetadataConflict[]; choices: Record<string, Choice>; setChoices: (c: Record<string, Choice>) => void;
  onSubmit: () => void; onExit: () => void; busy: boolean;
}) {
  const ready = conflicts.every((c) => choices[c.field]);
  return (
    <div className="guide" role="group" aria-label="Konflik metadata gambar">
      <span className="step">Metadata gambar</span>
      <p>{question}</p>
      {conflicts.map((c) => (
        <fieldset key={c.field} className="label-chips">
          <legend>{c.field === "symbol" ? "Symbol" : "Timeframe"}</legend>
          {([["LABEL", `Pakai label gambar (${c.label_text})`], ["CLAIM", `Pakai klaimku (${c.claimed})`], ["UNKNOWN", "Tidak tahu"]] as const).map(([v, text]) => (
            <label key={v} className="opt">
              <input type="radio" name={`meta-${c.field}`} checked={choices[c.field] === v} disabled={busy} onChange={() => setChoices({ ...choices, [c.field]: v })} />
              {text}
            </label>
          ))}
        </fieldset>
      ))}
      <div className="row">
        <button type="button" className="primary" onClick={onSubmit} disabled={busy || !ready}>Kirim pilihan</button>
        <button type="button" onClick={onExit} disabled={busy}>Keluar</button>
      </div>
    </div>
  );
}

/** Image facts under a mentor answer: source, metadata resolutions and cited readings (confirmed or not). */
export function ImageFacts({ info, img, confirmedLabelIds = [] }: { info: ImageTurnInfo; img: ImageView | undefined; confirmedLabelIds?: string[] }) {
  const unconfirmed = unconfirmedMetaText(img, info.observation_id, confirmedLabelIds);
  return (
    <>
      {img && !img.attachment.available && <UnavailableNote att={img.attachment} />}
      {info.resolutions.length > 0 && (
        <p className="small muted">Metadata: {info.resolutions.map((r) => `${r.field} ${r.value ?? "tidak diketahui"} (${r.choice === "LABEL" ? "label gambar, dipilih user" : r.choice === "CLAIM" ? "klaim user" : "tidak diketahui"})`).join(" · ")}</p>
      )}
      {unconfirmed && <p className="small muted" role="note">{unconfirmed}</p>}
      {info.evidence.length > 0 && (
        <details>
          <summary>Bukti gambar</summary>
          <ul>{info.evidence.map((e) => <li key={e.evidence_ref}>{e.text} · {e.kind === "OBSERVATION" ? "pembacaan gambar" : e.confirmed ? "label dikonfirmasi user" : "label belum dikonfirmasi"}</li>)}</ul>
        </details>
      )}
    </>
  );
}

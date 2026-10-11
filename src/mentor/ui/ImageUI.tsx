"use client";
// TA3 §6 presentational pieces. State and requests live in MentorApp; the server is the source of truth
// (draft, images, observations and resolutions come back from GET conversation, so a refresh restores them).
import type { ContextSelector, ImageObservation, ImageTurnInfo } from "../contracts/context";
import type { MetadataConflict } from "../contracts/turn";

export type Att = {
  attachment_id: string; status: "DRAFT" | "SENT" | "EXPIRED" | "DELETED"; mime: string; byte_size: number; width: number; height: number;
  created_at: string; sent_at: string | null; expires_at: string; available: boolean;
};
export type ImageView = {
  snapshot_id: string; attachment: Att; user_claimed: { symbol: string | null; timeframe: string | null } | null;
  observations: { id: string; payload: ImageObservation }[];
  resolutions: { field: "symbol" | "timeframe"; choice: "LABEL" | "CLAIM" | "UNKNOWN"; value: string | null; turn_id: string; observation_id: string; effective: boolean }[];
};
export type Choice = "LABEL" | "CLAIM" | "UNKNOWN";

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const CONFIRMABLE = new Set(["PRICE_AXIS", "PRICE_TAG", "SYMBOL", "TIMEFRAME"]);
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

export function UnavailableNote({ att }: { att: Att }) {
  return <span className="chip small warn-chip">{att.status === "DELETED" ? "Gambar dihapus" : "Gambar kedaluwarsa"} · tidak bisa dianalisis lagi</span>;
}

export function DraftPreview({ att, claims, setClaims, onRemove, busy, removeRef }: {
  att: Att; claims: { symbol: string; timeframe: string }; setClaims: (c: { symbol: string; timeframe: string }) => void;
  onRemove: () => void; busy: boolean; removeRef: React.RefObject<HTMLButtonElement | null>;
}) {
  return (
    <div className="image-draft" aria-label="Gambar siap dikirim">
      {/* eslint-disable-next-line @next/next/no-img-element -- private, session-checked route; not optimizable */}
      <img src={contentUrl(att.attachment_id)} alt="Pratinjau gambar chart yang diunggah" className="thumb" />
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

/** The sent image in use: source chip, metadata with provenance, and unconfirmed readable labels to confirm. */
export function ActiveImage({ img, observation, confirm, setConfirm, onStop, busy }: {
  img: ImageView; observation: { id: string; payload: ImageObservation } | null; confirm: string[]; setConfirm: (ids: string[]) => void;
  onStop: () => void; busy: boolean;
}) {
  const labels = observation?.payload.readable_labels.filter((l) => CONFIRMABLE.has(l.kind)) ?? [];
  return (
    <div className="image-active" aria-label="Gambar yang dipakai">
      {img.attachment.available
        // eslint-disable-next-line @next/next/no-img-element -- private, session-checked route
        ? <img src={contentUrl(img.snapshot_id)} alt="Gambar chart yang sedang dipakai" className="thumb small-thumb" />
        : <UnavailableNote att={img.attachment} />}
      <div className="image-meta">
        <span className="chip small">Uploaded image · bukan data live</span>
        <span className="small muted">{metadataText(img)} · diunggah {when(img.attachment.created_at)} (bukan tanggal chart)</span>
        {labels.length > 0 && (
          <details>
            <summary>Label terbaca dari gambar ({labels.length}) · belum dikonfirmasi</summary>
            <fieldset className="label-chips">
              <legend className="small muted">Centang label yang benar untuk dipakai sebagai fakta pada pesan berikutnya.</legend>
              {labels.map((l) => (
                <label key={l.id} className="opt">
                  <input type="checkbox" checked={confirm.includes(l.id)} disabled={busy}
                    onChange={(e) => setConfirm(e.target.checked ? [...confirm, l.id] : confirm.filter((x) => x !== l.id))} />
                  {l.text} <span className="muted small">· {l.kind}</span>
                </label>
              ))}
            </fieldset>
          </details>
        )}
        <button type="button" onClick={onStop} disabled={busy}>Belajar tanpa gambar</button>
      </div>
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
export function ImageFacts({ info, img }: { info: ImageTurnInfo; img: ImageView | undefined }) {
  return (
    <>
      {img && !img.attachment.available && <UnavailableNote att={img.attachment} />}
      {info.resolutions.length > 0 && (
        <p className="small muted">Metadata: {info.resolutions.map((r) => `${r.field} ${r.value ?? "tidak diketahui"} (${r.choice === "LABEL" ? "label gambar, dipilih user" : r.choice === "CLAIM" ? "klaim user" : "tidak diketahui"})`).join(" · ")}</p>
      )}
      {info.evidence.length > 0 && (
        <details>
          <summary>Bukti gambar</summary>
          <ul>{info.evidence.map((e) => <li key={e.evidence_ref}>{e.text} · {e.kind === "OBSERVATION" ? "pembacaan gambar" : e.confirmed ? "label dikonfirmasi user" : "label belum dikonfirmasi"}</li>)}</ul>
        </details>
      )}
    </>
  );
}

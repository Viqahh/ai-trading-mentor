"use client";
import { useEffect, useRef, useState } from "react";
import { DEFAULT_PREFERENCES, FOCUS_TOPICS, type Preferences } from "../contracts/preferences";

type Saved = { config: Preferences; revision: number };
type Props = {
  open: boolean;
  prefs: Saved;
  onClose: () => void;
  onSaved: (p: Saved) => void;
  save: (config: Preferences, expectedRevision: number) => Promise<Saved>;
};

const LEVELS = [["beginner", "Beginner — Pemula"], ["intermediate", "Intermediate — Menengah"], ["expert", "Expert — Lanjutan"]] as const;
const STYLES = [["simple", "Sederhana"], ["balanced", "Seimbang"], ["technical", "Teknis"]] as const;
const LENGTHS = [["concise", "Ringkas"], ["standard", "Standar"], ["detailed", "Detail"]] as const;
const BEHAVIORS = [
  ["step_by_step", "Jelaskan langkah demi langkah"],
  ["ask_before_answer", "Tanya dulu sebelum menjawab (latihan/reasoning)"],
  ["challenge_reasoning", "Tantang reasoning-ku"],
  ["risk_focus", "Fokus risk & invalidation"],
  ["suggest_exercises", "Sarankan latihan"],
] as const;
const TOPICS: Record<(typeof FOCUS_TOPICS)[number], string> = {
  market_structure: "Market structure",
  support_resistance: "Support/resistance",
  indicators: "Indikator",
  risk_management: "Risk management",
  psychology: "Psikologi",
  price_action: "Price action",
};

// Native <dialog>.showModal(): focus trap, inert background, Escape, focus restore.
export default function RulesDrawer({ open, prefs, onClose, onSaved, save }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<Preferences>(prefs.config);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const saveRef = useRef<HTMLButtonElement>(null);
  const keepEditing = useRef(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(prefs.config);

  useEffect(() => {
    const d = ref.current!;
    if (open && !d.open) {
      setDraft(prefs.config);
      setError(null);
      setConfirmDiscard(false);
      d.showModal();
    } else if (!open && d.open) d.close();
  }, [open, prefs.config]);

  // "Lanjut edit" unmounts the focused button; move focus to Simpan instead of letting it fall to <body>.
  useEffect(() => {
    if (!confirmDiscard && keepEditing.current) {
      keepEditing.current = false;
      saveRef.current?.focus();
    }
  }, [confirmDiscard]);

  const requestClose = () => (dirty ? setConfirmDiscard(true) : onClose());
  const set = <K extends keyof Preferences>(k: K, v: Preferences[K]) => setDraft((d) => ({ ...d, [k]: v }));

  return (
    <dialog
      ref={ref}
      className="drawer"
      aria-labelledby="rules-title"
      onCancel={(e) => {
        e.preventDefault(); // Escape: ask before discarding
        requestClose();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          setError(null);
          try {
            const saved = await save(draft, prefs.revision);
            onSaved(saved);
            onClose();
          } catch (err) {
            setError((err as { message?: string }).message ?? "Gagal menyimpan. Draft tetap ada; coba lagi.");
          } finally {
            setSaving(false);
          }
        }}
      >
        <h2 id="rules-title">Preferensi Luna AI</h2>
        <p className="muted small">Mengatur cara mentor mengajar. Aturan dasar (tanpa signal, ketidakpastian tetap disebut) selalu berlaku.</p>
        {/* D-101: say exactly where each preference applies; nothing here changes numbers, scenario decisions, sources or label confirmation. */}
        <p className="muted small" data-testid="rules-scope">Jawaban selalu berbahasa Indonesia. Gaya dan panjang dipakai pada penjelasan konsep dan gambar, serta menentukan seberapa rinci ringkasan dan penjelasan AI market (angka dan keputusan skenario tetap dari hitungan server). Instruksi tambahan hanya dipakai pada penjelasan konsep dan gambar. Jawaban berita memakai format ringkas tetap.</p>

        <fieldset aria-describedby="level-help">
          <legend>Tingkat materi</legend>
          {LEVELS.map(([v, l]) => (
            <label key={v} className="opt">
              <input type="radio" name="level" checked={(draft.learning_level ?? "beginner") === v} onChange={() => set("learning_level", v)} /> {l}
            </label>
          ))}
          <p id="level-help" className="muted small">Mengatur titik awal dan kedalaman materi. Mentor tetap membantu dari dasar saat kamu bingung; level tidak naik otomatis.</p>
        </fieldset>
        <fieldset>
          <legend>Gaya penjelasan</legend>
          {STYLES.map(([v, l]) => (
            <label key={v} className="opt">
              <input type="radio" name="style" checked={draft.explanation_style === v} onChange={() => set("explanation_style", v)} /> {l}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Panjang jawaban</legend>
          {LENGTHS.map(([v, l]) => (
            <label key={v} className="opt">
              <input type="radio" name="length" checked={draft.response_length === v} onChange={() => set("response_length", v)} /> {l}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Cara mengajar</legend>
          {BEHAVIORS.map(([k, l]) => (
            <label key={k} className="opt">
              <input type="checkbox" checked={draft[k]} onChange={(e) => set(k, e.target.checked)} /> {l}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Fokus belajar</legend>
          {FOCUS_TOPICS.map((t) => (
            <label key={t} className="opt">
              <input
                type="checkbox"
                checked={draft.focus_topics.includes(t)}
                onChange={(e) => set("focus_topics", e.target.checked ? [...draft.focus_topics, t] : draft.focus_topics.filter((x) => x !== t))}
              />{" "}
              {TOPICS[t]}
            </label>
          ))}
        </fieldset>
        <label className="block">
          Instruksi tambahan (opsional)
          <textarea
            value={draft.additional_instruction}
            maxLength={500}
            rows={3}
            onChange={(e) => set("additional_instruction", e.target.value)}
            aria-describedby="addl-count"
          />
          <span id="addl-count" className="muted small">{draft.additional_instruction.length}/500 · permintaan signal/entry pasti atau “selalu setujui” tidak didukung.</span>
        </label>

        {error && <p role="alert" className="error">{error}</p>}
        {confirmDiscard ? (
          // Distinct keys: React must not reuse "Lanjut edit" as the submit button (a click would then save the form).
          <div key="confirm" className="row" role="alertdialog" aria-label="Buang perubahan?">
            <span>Buang perubahan yang belum disimpan?</span>
            <button type="button" onClick={onClose}>Buang</button>
            <button
              type="button"
              autoFocus
              onClick={() => {
                keepEditing.current = true;
                setConfirmDiscard(false);
              }}
            >
              Lanjut edit
            </button>
          </div>
        ) : (
          <div key="actions" className="row">
            <button type="button" onClick={() => setDraft(DEFAULT_PREFERENCES)}>Reset default</button>
            <button type="button" onClick={requestClose}>Batal</button>
            <button ref={saveRef} className="primary" disabled={saving || !dirty}>{saving ? "Menyimpan…" : "Simpan"}</button>
          </div>
        )}
      </form>
    </dialog>
  );
}

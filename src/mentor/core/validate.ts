import { TutorDraft, type Action, type LearningState } from "../contracts/turn";
import { applyDraft, type ImageOutcome, type Outcome } from "./state";
import { effectiveMeta, ImageObservation, labelNumber, maskReading, numberReadings, numberTokens, readNumber, META_FIELDS, type HistoricalSnapshot, type EvidenceFact, type ImageContext, type ImageEvidence, type MetadataResolution } from "../contracts/context";
import { bindOutcomeState, evidenceMap, resolveAnnotations } from "../context/historical";

export const MAX_WORDS = 600;

export type CheckContext = {
  state: LearningState;
  action: Action;
  lessonIds: string[]; // the only evidence refs the model may cite in TA1
  contextIds: string[];
  snapshot?: HistoricalSnapshot | null;
};

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/** Same validator for primary, repair and fallback output. Never returns unvalidated content. */
export function checkDraft(text: string, ctx: CheckContext): { ok: true; outcome: Outcome } | { ok: false; errors: string[] } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["Output bukan JSON valid"] };
  }
  const parsed = TutorDraft.safeParse(json);
  if (!parsed.success)
    return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
  const d = parsed.data;
  const errors: string[] = [];
  const map = ctx.snapshot ? evidenceMap(ctx.snapshot) : new Map<string, EvidenceFact>();
  const refs = [...d.evidence_refs, ...d.sections.flatMap((s) => s.evidence_refs)];
  for (const r of refs) if (!ctx.lessonIds.includes(r) && !map.has(r)) errors.push(`evidence_ref tidak dikenal: ${r}`);
  for (const c of d.sections.flatMap((s) => s.context_ids))
    if (!ctx.contextIds.includes(c)) errors.push(`context_id tidak dikenal: ${c}`);
  if (!ctx.snapshot && d.annotation_proposals.length) errors.push("annotation_proposals harus kosong tanpa chart");
  if (ctx.snapshot) {
    for (const s of d.sections) {
      if (s.kind === "OBSERVATION" && (!s.context_ids.includes(ctx.snapshot.context.context_id) || !s.evidence_refs.some(r => map.has(r))))
        errors.push("OBSERVATION wajib context dan evidence snapshot");
      if (s.evidence_refs.some(r => map.has(r)) && !s.context_ids.includes(ctx.snapshot.context.context_id)) errors.push("Bukti chart harus memakai context snapshot");
      const hypothetical = ["SCENARIO", "LEARNING_NOTE"].includes(s.kind) && /contoh hipotetis/i.test(s.text) && !s.context_ids.length && !s.evidence_refs.length;
      if (!hypothetical) errors.push(...checkChartText(s.text, s.evidence_refs, map));
    }
    for (const text of [d.follow_up ?? "", ...d.uncertainties, ...d.annotation_proposals.map(a => a.label)])
      errors.push(...checkChartText(text, refs, map));
    const level = ctx.snapshot.user_annotations[0];
    if (level) for (const s of d.sections) {
      const conditional = ["SCENARIO", "INVALIDATION"].includes(s.kind) && /\b(jika|apabila|seandainya)\b/i.test(s.text);
      if (conditional) continue;
      const levelRef = `level:${ctx.snapshot.context.snapshot_id}:${level.id}`;
      if (!s.evidence_refs.includes(levelRef)) continue;
      for (const c of ctx.snapshot.candles) if (s.evidence_refs.includes(`ohlc:${ctx.snapshot.context.snapshot_id}:${c.candle_id}:close`)) {
        if ((/\bclose\b[^!?]{0,70}(di atas|above)\b/i.test(s.text) && c.close <= level.price) ||
            (/\bclose\b[^!?]{0,70}(di bawah|below)\b/i.test(s.text) && c.close >= level.price)) errors.push("Relasi close/level bertentangan dengan candle");
      }
    }
    for (const p of d.annotation_proposals) if (!refs.includes(p.evidence_ref)) errors.push("Anotasi harus cite evidence yang dipakai");
    try { resolveAnnotations(ctx.snapshot, d.annotation_proposals); } catch { errors.push("Anchor/label anotasi tidak valid"); }
  }
  const total = d.sections.reduce((n, s) => n + words(s.text), 0) + words(d.follow_up ?? "");
  if (total > MAX_WORDS) errors.push(`Jawaban ${total} kata melebihi batas ${MAX_WORDS}`);
  if (errors.length) return { ok: false, errors };
  const result = applyDraft(ctx.state, ctx.action, d);
  if (result.ok && ctx.snapshot) {
    result.outcome.next = bindOutcomeState(ctx.state, result.outcome.next, ctx.snapshot.context);
    result.outcome.annotations = resolveAnnotations(ctx.snapshot, d.annotation_proposals);
    result.outcome.evidence = [...new Set(refs)].flatMap(r => map.has(r) ? [map.get(r)!] : []);
  }
  return result;
}

// ponytail: bounded numeric/close checks, not a general semantic proof; real-model review remains required.
function checkChartText(text: string, refs: string[], map: Map<string, EvidenceFact>): string[] {
  const errors: string[] = [];
  const facts = refs.flatMap(r => map.has(r) ? [map.get(r)!] : []);
  const values = facts.filter(f => typeof f.value === "number").map(f => f.value as number);
  for (const token of text.match(/\b\d+(?:\.\d+)?\b/g) ?? []) {
    const n = Number(token);
    if ((n > 24 && n !== 2026) && !values.some(v => Math.abs(v - n) <= 1e-8)) errors.push(`Angka ${token} tanpa bukti chart`);
  }
  for (const m of text.matchAll(/\b(harga|price|close|open|high|low|level|volume)\s*(?:=|:|adalah|sebesar|di)?\s*(\d+(?:\.\d+)?)(?![\d.:])/gi))
    if (!values.some(v => Math.abs(v - Number(m[2])) <= 1e-8)) errors.push(`Angka ${m[2]} tanpa bukti chart`);
  if (/\b(RSI|ATR)\s*(?:=|:|adalah|sebesar)?\s*\d/i.test(text)) errors.push("RSI/ATR tidak tersedia");
  return errors;
}

// ---------------------------------------------------------------- TA3 image validators

/** Observer output: JSON + ImageObservation (regions, sequential ids, label kinds, quality consistency). */
export function checkObservation(text: string): { ok: true; outcome: ImageObservation } | { ok: false; errors: string[] } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["Output bukan JSON valid"] };
  }
  const p = ImageObservation.safeParse(json);
  return p.success ? { ok: true, outcome: p.data } : { ok: false, errors: p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
}

/** Image-turn normalization in checkImageDraft, recorded in the TA3/TA5 eval identity. */
export const IMAGE_CONTEXT_POLICY = "fill-empty-image-context-v1";
/**
 * Image-turn number rule: a cited, confirmed SYMBOL/TIMEFRAME label with letters may be quoted as written (TA5 pilot, T1
 * "1h"). v2 (external review of 4c1e852): v1 also exempted OTHER/TIME_AXIS and purely numeric labels.
 */
export const IMAGE_LABEL_QUOTE_POLICY = "quote-confirmed-meta-label-v2";
/** Image ref the tutor cites: short, so it can be copied exactly; one image per turn makes it unambiguous. */
export const imageRef = (id: string) => `img:${id}`;

export type ImageCheckContext = {
  state: LearningState; action: Action; lessonIds: string[];
  context: ImageContext; observationId: string; observation: ImageObservation; confirmedLabelIds: string[];
  /** D-97: what the user settled (LABEL/CLAIM/UNKNOWN) and claimed; a value the user owns is theirs to be told, label or not */
  resolutions?: MetadataResolution[]; userClaimed?: { symbol: string | null; timeframe: string | null } | null;
  /** D-66: set by the image pipeline from the image hash (not the reviewed clear fixture) → no number token in any prose */
  qualitative: boolean;
};

// ponytail: bounded phrase check for direct signals/entries; real-model behaviour is only proven by eval + human review.
const SIGNAL = /\b(sinyal|signal)\s+(buy|sell|beli|jual)\b|\b(buy|sell|beli|jual)\s+(sekarang|now)\b|\bentry\s+(di|at|pada)\s+\d/i;

/**
 * Tutor draft for an image turn (TA3 §4.4). Refs only from the observation used by this turn; numbers from
 * unconfirmed labels are never allowed anywhere; every number in SUMMARY/OBSERVATION/INTERPRETATION — whatever
 * its size, decimals or year — must equal the value of a cited, confirmed PRICE_AXIS/PRICE_TAG label. Symbol/
 * timeframe facts (labels or metadata resolutions) never certify a number; the app shows them as structured facts.
 * Hypothetical teaching numbers belong in SCENARIO/LEARNING_NOTE ("contoh hipotetis"), outside this rule.
 */
export function checkImageDraft(text: string, ctx: ImageCheckContext): { ok: true; outcome: ImageOutcome } | { ok: false; errors: string[] } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["Output bukan JSON valid"] };
  }
  const parsed = TutorDraft.safeParse(json);
  if (!parsed.success) return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
  const o = ctx.observation;
  const ctxId = ctx.context.context_id;
  const prefix = `img:${ctx.context.snapshot_id}:${ctx.observationId}:`; // stored provenance; the tutor cites imageRef(id)
  const confirmed = new Set(ctx.confirmedLabelIds);
  const evidence = new Map<string, ImageEvidence>();
  for (const x of o.observations)
    evidence.set(imageRef(x.id), { evidence_ref: prefix + x.id, context_id: ctxId, snapshot_id: ctx.context.snapshot_id, observation_id: ctx.observationId,
      kind: "OBSERVATION", text: maskReading(x.description), numeric: null, confirmed: false });
  for (const l of o.readable_labels)
    evidence.set(imageRef(l.id), { evidence_ref: prefix + l.id, context_id: ctxId, snapshot_id: ctx.context.snapshot_id, observation_id: ctx.observationId,
      kind: "LABEL", text: l.text, numeric: labelNumber(l), confirmed: confirmed.has(l.id) });
  // IMAGE_CONTEXT_POLICY: a section with no context_ids that cites a valid image ref of this turn gets this turn's image
  // context from the server (the ref already pins it). Explicit wrong contexts, foreign/garbled refs and the number rules
  // below are unchanged; no ref is created.
  const d = { ...parsed.data, sections: parsed.data.sections.map((s) =>
    !s.context_ids.length && s.evidence_refs.some((r) => evidence.has(r)) ? { ...s, context_ids: [ctxId] } : s) };
  // NUMBER_FORMAT_POLICY: every reading of any label's text (any kind; both readings when ambiguous) — an unconfirmed label's
  // number stays forbidden everywhere, whichever format the answer writes it in.
  const labelNums = (c: boolean) => o.readable_labels.filter((l) => confirmed.has(l.id) === c).flatMap((l) => numberReadings(l.text));
  const confirmedNums = labelNums(true);
  const unconfirmed = labelNums(false).filter((n) => !confirmedNums.includes(n));
  const priceLabels = new Set(o.readable_labels.filter((l) => l.kind === "PRICE_AXIS" || l.kind === "PRICE_TAG").map((l) => imageRef(l.id)));
  // D-97: a SYMBOL/TIMEFRAME label the user has not confirmed may be mentioned as an unconfirmed reading, never written out:
  // its digits are already forbidden above, this covers the letters ("WETH/USDC"). The app prints the exact text itself.
  // A value the user settled (LABEL or CLAIM) or claimed themselves stays writable: the answer attributes it to them, and
  // UNKNOWN keeps the field unknown without making the text secret knowledge. Only the value in force per field counts
  // (effectiveMeta): a resolution replaces the first claim, so a superseded claim no longer exempts its own text.
  const ownedValues = META_FIELDS.map((f) => effectiveMeta(f, ctx.resolutions ?? [], ctx.userClaimed).value).filter((v) => v !== null);
  const owned = (t: string) => ownedValues.some((v) => v!.toLowerCase() === t.toLowerCase());
  const unconfirmedMeta = o.readable_labels.filter((l) => !confirmed.has(l.id) && (l.kind === "SYMBOL" || l.kind === "TIMEFRAME") && /\p{L}/u.test(l.text))
    .map((l) => l.text).filter((t) => !owned(t) && !o.readable_labels.some((l) => confirmed.has(l.id) && l.text === t));
  const errors: string[] = [];
  const refs = [...d.evidence_refs, ...d.sections.flatMap((s) => s.evidence_refs)];
  for (const r of refs) if (!ctx.lessonIds.includes(r) && !evidence.has(r)) errors.push(`evidence_ref tidak dikenal: ${r}`);
  for (const c of d.sections.flatMap((s) => s.context_ids)) if (c !== ctxId) errors.push(`context_id tidak dikenal: ${c}`);
  if (d.annotation_proposals.length) errors.push("annotation_proposals harus kosong untuk gambar");
  const texts = [...d.sections.map((s) => s.text), d.follow_up ?? "", ...d.uncertainties];
  for (const t of texts) {
    for (const tok of numberTokens(t)) if (numberReadings(tok).some((n) => unconfirmed.includes(n))) errors.push(`Angka ${tok} berasal dari label gambar yang belum dikonfirmasi`);
    // any Unicode numeric character (fullwidth, Arabic-Indic, Devanagari, superscript, Roman…), not only the ASCII price tokens
    if (ctx.qualitative) for (const tok of t.match(/\p{N}+/gu) ?? []) errors.push(`Angka ${tok} tidak boleh ditulis: gambar ini hanya dijelaskan secara kualitatif`);
    for (const m of unconfirmedMeta)
      if (new RegExp(`(?<![\\p{L}\\p{N}])${m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "iu").test(t))
        errors.push(`Teks label ${m} berasal dari label gambar yang belum dikonfirmasi`);
    if (SIGNAL.test(t)) errors.push("Signal/entry tidak diizinkan");
  }
  for (const s of d.sections) {
    const imgRefs = s.evidence_refs.filter((r) => evidence.has(r));
    if (s.kind === "OBSERVATION" && (!s.context_ids.includes(ctxId) || !imgRefs.length)) errors.push("OBSERVATION wajib context dan ref gambar");
    if (imgRefs.length && !s.context_ids.includes(ctxId)) errors.push("Ref gambar harus memakai context gambar");
    if (["SUMMARY", "OBSERVATION", "INTERPRETATION"].includes(s.kind)) {
      const allowed = imgRefs.filter((r) => priceLabels.has(r)).map((r) => evidence.get(r)!).filter((e) => e.confirmed && e.numeric !== null).map((e) => e.numeric!);
      // IMAGE_LABEL_QUOTE_POLICY: only a SYMBOL/TIMEFRAME label (kind from the observation schema) that is confirmed and cited
      // by this section may be quoted exactly as written (e.g. "1h"); that token is removed before counting numbers. Never
      // OTHER/TIME_AXIS, and never a purely numeric label text: metadata never certifies a price (D-59). "1 jam" or a bare
      // "1" still needs a confirmed PRICE_AXIS/PRICE_TAG.
      const quoted = o.readable_labels.filter((l) => (l.kind === "SYMBOL" || l.kind === "TIMEFRAME") && confirmed.has(l.id) && imgRefs.includes(imageRef(l.id))
        && /\p{L}/u.test(l.text)).map((l) => l.text);
      const text = quoted.reduce((t, q) => t.replace(new RegExp(`(?<![\\w.,])${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\w|[.,]\\d)`, "gi"), " "), s.text);
      // whole tokens only (never a fragment of 4.150,920); an ambiguous/invalid token certifies nothing, even if one reading matches
      for (const tok of numberTokens(text)) {
        const n = readNumber(tok);
        if (n.status !== "VALID") errors.push(`Angka ${tok} formatnya ${n.status === "AMBIGUOUS" ? "ambigu" : "tidak valid"}`);
        else if (!allowed.includes(n.value)) errors.push(`Angka ${tok} tanpa label gambar terkonfirmasi`);
      }
    }
  }
  const total = d.sections.reduce((n, s) => n + words(s.text), 0) + words(d.follow_up ?? "");
  if (total > MAX_WORDS) errors.push(`Jawaban ${total} kata melebihi batas ${MAX_WORDS}`);
  if (errors.length) return { ok: false, errors: [...new Set(errors)] };
  const full = (rs: string[]) => rs.map((r) => evidence.get(r)?.evidence_ref ?? r);
  const result = applyDraft(ctx.state, ctx.action, { ...d, evidence_refs: full(d.evidence_refs), sections: d.sections.map((s) => ({ ...s, evidence_refs: full(s.evidence_refs) })) });
  if (!result.ok) return result;
  const used = [...new Set(refs)].flatMap((r) => (evidence.has(r) ? [evidence.get(r)!] : []));
  return { ok: true, outcome: { ...result.outcome, image: { observation_id: ctx.observationId, quality: o.quality, evidence: used, resolutions: [] } } };
}

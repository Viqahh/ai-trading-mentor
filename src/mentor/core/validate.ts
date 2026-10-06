import { TutorDraft, type Action, type LearningState } from "../contracts/turn";
import { applyDraft, type Outcome } from "./state";
import type { HistoricalSnapshot, EvidenceFact } from "../contracts/context";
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

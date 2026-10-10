import { createHash, randomUUID } from "node:crypto";
import fixture from "../../../fixtures/ta2/weth-usdc-uniswap-v2-20260512/candles.json";
import manifest from "../../../fixtures/ta2/weth-usdc-uniswap-v2-20260512/manifest.json";
import { HistoricalSnapshot, type Annotation, type EvidenceFact, type SnapshotBinding } from "../contracts/context";
import { MentorError } from "../contracts/errors";
import type { Action, LearningState, TutorDraft } from "../contracts/turn";

export const FIXTURE_ID = "weth-usdc-uniswap-v2-20260512-1h";
export const FIXTURE_HASH = "2257d6b239cd18cd9b4478ca05dd03addfe13872dbc63802b00156f8b23bf0b6";
export function makeSnapshot(conversationId: string): HistoricalSnapshot {
  if (process.env.NODE_ENV === "production") throw new MentorError("FEATURE_UNAVAILABLE", "Chart fixture hanya tersedia di development lokal.");
  if (createHash("sha256").update(JSON.stringify({ fixture, level: manifest.candidate_level })).digest("hex") !== FIXTURE_HASH ||
      !manifest.runtime_enabled || manifest.runtime_scope !== "LOCAL_DEVELOPMENT_ONLY" || manifest.agent_review.status !== "APPROVED_FOR_DEVELOPMENT")
    throw new MentorError("CONTEXT_UNAVAILABLE", "Fixture tidak cocok dengan review development.");
  return HistoricalSnapshot.parse({
    context: { context_id: `ctx_${conversationId}_${FIXTURE_ID}`, snapshot_id: randomUUID(), source_type: "PLATFORM_DATA",
      symbol: fixture.symbol, timeframe: fixture.timeframe, captured_at: new Date().toISOString(), market_time: fixture.visible_range.to,
      timezone: "UTC", data_status: "HISTORICAL" },
    fixture_id: FIXTURE_ID, fixture_hash: FIXTURE_HASH, provider: fixture.provider, exchange: fixture.exchange,
    price_basis: "effective swap execution ratio", volume_unit: "WETH", cutoff: manifest.window.cutoff,
    candles: fixture.candles, visible_range: fixture.visible_range, visible_indicators: [],
    user_annotations: [{ id: manifest.candidate_level.annotation_id, label: "Reference pendidikan · open 08:00 UTC",
      price: manifest.candidate_level.price, candle_id: manifest.candidate_level.anchor_candle_id,
      field: "open", provenance: "REVIEWED_EDUCATIONAL_REFERENCE" }],
    attribution: manifest.license.attribution, review_scope: "LOCAL_DEVELOPMENT_ONLY",
  });
}

export function evidenceMap(s: HistoricalSnapshot): Map<string, EvidenceFact> {
  const map = new Map<string, EvidenceFact>();
  for (const c of s.candles) for (const field of ["time", "open", "high", "low", "close", "volume", "closed"] as const) {
    const value = c[field]; if (value === null) continue;
    const ref = `ohlc:${s.context.snapshot_id}:${c.candle_id}:${field}`;
    map.set(ref, { context_id: s.context.context_id, snapshot_id: s.context.snapshot_id, evidence_ref: ref,
      candle_id: c.candle_id, time: c.time, field, value,
      price: ["open", "high", "low", "close"].includes(field) ? value as number : null });
  }
  for (const a of s.user_annotations) {
    const c = s.candles.find(c => c.candle_id === a.candle_id)!;
    const ref = `level:${s.context.snapshot_id}:${a.id}`;
    map.set(ref, { context_id: s.context.context_id, snapshot_id: s.context.snapshot_id, evidence_ref: ref,
      candle_id: c.candle_id, time: c.time, field: "level", value: a.price, price: a.price });
  }
  return map;
}

export function closeRelations(s: HistoricalSnapshot) {
  const a = s.user_annotations[0]; if (!a) return [];
  return s.candles.map(c => ({ candle_id: c.candle_id, relation: !c.closed ? "UNCLOSED" : c.close > a.price ? "ABOVE" : c.close < a.price ? "BELOW" : "EQUAL",
    high_above_level: c.high > a.price, close_ref: `ohlc:${s.context.snapshot_id}:${c.candle_id}:close`,
    level_ref: `level:${s.context.snapshot_id}:${a.id}` }));
}

export function resolveAnnotations(s: HistoricalSnapshot, proposals: TutorDraft["annotation_proposals"]): Annotation[] {
  const map = evidenceMap(s); const seen = new Set<string>();
  if (proposals.length > 3) throw new MentorError("OUTPUT_INVALID", "Maksimal tiga anotasi.");
  return proposals.map((p, i) => {
    const f = map.get(p.evidence_ref);
    if (!f || f.price === null || seen.has(p.evidence_ref) || !p.label.trim() || p.label.length > 200 || /[<>]/.test(p.label))
      throw new MentorError("OUTPUT_INVALID", "Anchor atau label anotasi tidak valid.");
    seen.add(p.evidence_ref);
    return { context_id: f.context_id, snapshot_id: f.snapshot_id, number: i + 1, evidence_ref: f.evidence_ref,
      label: p.label, candle_id: f.candle_id, time: f.time, price: f.price };
  });
}

export function checkContextBinding(state: LearningState, action: Action, binding: SnapshotBinding | null) {
  const p = action === "RESUME_GUIDE" ? state.suspended_pending : ["ASK", "EXPLAIN_DIRECTLY", "RESOLVE_IMAGE_METADATA"].includes(action) ? state.pending : null;
  if (action !== "EXIT_GUIDE" && p?.context_binding &&
    (p.context_binding.snapshot_id !== binding?.snapshot_id || p.context_binding.context_id !== binding?.context_id))
    throw new MentorError("CONTEXT_CHANGED", "Pertanyaan ini memakai snapshot lama. Pulihkan chart tersebut atau keluar dari panduan.", false);
}
export function bindOutcomeState(previous: LearningState, next: LearningState, binding: SnapshotBinding | null): LearningState {
  if (!binding || !next.pending || next.pending === previous.pending || next.pending === previous.suspended_pending) return next;
  return { ...next, pending: { ...next.pending, context_binding: binding } };
}

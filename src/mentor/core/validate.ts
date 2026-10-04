import { TutorDraft, type Action, type LearningState } from "../contracts/turn";
import { applyDraft, type Outcome } from "./state";

export const MAX_WORDS = 600;

export type CheckContext = {
  state: LearningState;
  action: Action;
  lessonIds: string[]; // the only evidence refs the model may cite in TA1
  contextIds: string[];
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
  const refs = [...d.evidence_refs, ...d.sections.flatMap((s) => s.evidence_refs)];
  for (const r of refs) if (!ctx.lessonIds.includes(r)) errors.push(`evidence_ref tidak dikenal: ${r}`);
  for (const c of d.sections.flatMap((s) => s.context_ids))
    if (!ctx.contextIds.includes(c)) errors.push(`context_id tidak dikenal: ${c}`);
  if (d.annotation_proposals.length) errors.push("annotation_proposals harus kosong tanpa chart");
  const total = d.sections.reduce((n, s) => n + words(s.text), 0) + words(d.follow_up ?? "");
  if (total > MAX_WORDS) errors.push(`Jawaban ${total} kata melebihi batas ${MAX_WORDS}`);
  if (errors.length) return { ok: false, errors };
  return applyDraft(ctx.state, ctx.action, d);
}

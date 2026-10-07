import type { LearningState } from "../contracts/turn";

type Pending = NonNullable<LearningState["pending"]>;
type TurnLike = {
  turn_id: string;
  envelope: { state: LearningState; content: { follow_up: string | null } | null } | null;
};

const samePending = (a: Pending | null, b: Pending) =>
  !!a &&
  a.mode === b.mode &&
  a.question === b.question &&
  a.step === b.step &&
  (a.kind ?? "QUESTION") === (b.kind ?? "QUESTION") &&
  a.context_binding?.snapshot_id === b.context_binding?.snapshot_id &&
  a.context_binding?.context_id === b.context_binding?.context_id;

/**
 * The turn whose follow_up asked the currently active question, so the UI can show that
 * question once (in the active card) instead of twice. Pending carries no turn id, so walk
 * back through envelope states while they still hold this exact pending; turns without an
 * envelope (FAILED/PENDING) never changed state and are skipped. Older turns that asked the
 * same text belong to an earlier pending and stay visible.
 */
export function activeQuestionTurnId(turns: TurnLike[], pending: Pending | null): string | null {
  if (!pending) return null;
  for (let i = turns.length - 1; i >= 0; i--) {
    const env = turns[i].envelope;
    if (!env) continue;
    if (!samePending(env.state.pending, pending)) return null;
    if (env.content?.follow_up === pending.question) return turns[i].turn_id;
  }
  return null;
}

import type { Action, Content, LearningState, LessonPending, MetadataConflict, Mode, Pending, TurnIntent, TutorDraft, TurnStatus } from "../contracts/turn";
import type { ImageTurnInfo, SnapshotBinding } from "../contracts/context";
import { MentorError } from "../contracts/errors";
import type { Annotation, EvidenceFact } from "../contracts/context";

// Backend owns mode and state. The model only proposes turn_intent/assessment; this file decides.

export type Outcome = { status: Exclude<TurnStatus, "FAILED">; content: Content; next: LearningState; annotations?: Annotation[]; evidence?: EvidenceFact[] };
export type ImageOutcome = Outcome & { image?: ImageTurnInfo };

/** Clarification and metadata questions are never suspended or resumed; only real lesson questions are. */
const suspendable = (s: LearningState) =>
  s.pending && s.pending.kind !== "CLARIFICATION" && s.pending.kind !== "METADATA" ? s.pending : s.suspended_pending;
/**
 * What stays suspended when a CHECK_ANALYSIS action runs. The Check question that this action answers
 * or restarts is never re-suspended; an earlier Guide/Practice question that was suspended stays.
 */
const suspendedForCheck = (s: LearningState) => (s.pending?.mode === "CHECK_ANALYSIS" ? s.suspended_pending : suspendable(s));

/** A reply to a clarification continues the mode that asked for it (Guide/Practice/Check). */
export function effectiveAction(state: LearningState, action: Action): Action {
  const p = state.pending;
  if (action !== "ASK" || p?.kind !== "CLARIFICATION") return action;
  return p.mode === "GUIDE" ? "GUIDE_ME" : p.mode === "PRACTICE" ? "PRACTICE" : "CHECK_ANALYSIS";
}

const isAwaiting = (s: LearningState) =>
  s.pending !== null && (s.learning_state === "AWAITING_ANSWER" || s.learning_state === "AWAITING_REASONING");

const awaitingStateFor = (p: Pending) => (p.mode === "CHECK_ANALYSIS" ? "AWAITING_REASONING" : "AWAITING_ANSWER");

const CHECK_PROMPT =
  "Tuliskan analisismu: apa yang kamu lihat, kesimpulanmu, dan kondisi apa yang akan membuat kesimpulan itu salah?";

const note = (mode: Mode, text: string, follow_up: string | null = null): Content => ({
  mode,
  assessment: null,
  sections: [{ kind: "SUMMARY", text, context_ids: [], evidence_refs: [] }],
  follow_up,
  evidence_refs: [],
  uncertainties: [],
});

export function needsProvider(action: Action, message: string, hasChart = false): boolean {
  if (action === "RESOLVE_IMAGE_METADATA") return true; // tutor for the original action
  if (action === "EXIT_GUIDE" || action === "RESUME_GUIDE") return false;
  if (action === "EXPLAIN_CHART") return hasChart;
  if (action === "CHECK_ANALYSIS" && message.trim() === "") return false;
  return true;
}

/** Input rules that do not depend on the model. Throws INVALID_INPUT. */
export function checkRequest(state: LearningState, action: Action, message: string) {
  const metadata = state.pending?.kind === "METADATA";
  if (metadata && action !== "RESOLVE_IMAGE_METADATA" && action !== "EXIT_GUIDE")
    throw new MentorError("INVALID_INPUT", "Pilih dulu metadata gambar yang benar, atau Keluar.");
  if (!metadata && action === "RESOLVE_IMAGE_METADATA") throw new MentorError("INVALID_INPUT", "Tidak ada konflik metadata gambar yang perlu dipilih.");
  if (action === "ASK" && message.trim() === "") throw new MentorError("INVALID_INPUT", "Pesan tidak boleh kosong.");
  if (action === "RESUME_GUIDE" && !state.suspended_pending)
    throw new MentorError("INVALID_INPUT", "Tidak ada panduan yang bisa dilanjutkan.");
  if (action === "EXPLAIN_DIRECTLY" && message.trim() === "" && !state.pending)
    throw new MentorError("INVALID_INPUT", "Tulis pertanyaan yang ingin dijelaskan.");
}

/** Deterministic actions: no provider call. */
export function deterministicOutcome(state: LearningState, action: Action): Outcome {
  switch (action) {
    case "EXIT_GUIDE":
      return {
        status: "COMPLETED",
        content: note("QUESTION", "Panduan dihentikan. Kamu bisa bertanya apa saja atau mulai Guide Me lagi."),
        next: { mode: "QUESTION", learning_state: "READY", pending: null, suspended_pending: null },
      };
    case "RESUME_GUIDE": {
      const p = state.suspended_pending!;
      return {
        status: "COMPLETED",
        content: note(p.mode, `Kita lanjutkan langkah ${p.step}.`, p.question),
        next: { mode: p.mode, learning_state: awaitingStateFor(p), pending: p, suspended_pending: null },
      };
    }
    case "EXPLAIN_CHART":
      return {
        status: "NEEDS_CONTEXT",
        content: note(
          "EXPLAIN_CHART",
          "Belum ada chart untuk dijelaskan. Mentor tidak membaca widget TradingView; unggah screenshot chart, buka “Contoh chart untuk belajar”, atau tanyakan konsep yang ingin kamu pahami.",
        ),
        next: {
          mode: "EXPLAIN_CHART",
          learning_state: "NEEDS_CONTEXT",
          pending: null,
          suspended_pending: suspendable(state),
        },
      };
    case "CHECK_ANALYSIS": {
      const p: Pending = { mode: "CHECK_ANALYSIS", question: CHECK_PROMPT, step: 1 };
      return {
        status: "COMPLETED",
        content: note("CHECK_ANALYSIS", "Aku akan memeriksa reasoning-mu, bukan memberi keputusan beli/jual.", CHECK_PROMPT),
        next: {
          mode: "CHECK_ANALYSIS",
          learning_state: "AWAITING_REASONING",
          pending: p,
          suspended_pending: suspendedForCheck(state),
        },
      };
    }
    default:
      throw new Error(`not deterministic: ${action}`);
  }
}

/** Intents the backend accepts for this action in this state. */
export function allowedIntents(state: LearningState, rawAction: Action): TurnIntent[] {
  const action = effectiveAction(state, rawAction);
  const base: TurnIntent[] = ["OUT_OF_SCOPE", "NEEDS_CLARIFICATION"];
  if (action === "ASK") return isAwaiting(state) ? ["ANSWER_TO_PENDING", "HELP_WITH_PENDING", "NEW_QUESTION", ...base] : ["NEW_QUESTION", ...base];
  if (action === "CHECK_ANALYSIS") return ["ANSWER_TO_PENDING", ...base];
  // "Jelaskan saja" on a waiting question answers it; a clarification there kept the question and withheld the answer
  // (D-88, Production ba42a2e8: two presses only repeated "belum ada data").
  if (action === "EXPLAIN_DIRECTLY" && state.pending) return ["NEW_QUESTION", "OUT_OF_SCOPE"];
  return ["NEW_QUESTION", ...base]; // GUIDE_ME, PRACTICE, EXPLAIN_DIRECTLY without a waiting question
}

const countQuestions = (s: string | null) => (s ? (s.match(/\?/g) ?? []).length : 0);

/**
 * Validate the model's proposal against stored state and compute the transition.
 * Returns errors instead of a state when the proposal is not allowed.
 */
export function applyDraft(
  state: LearningState,
  rawAction: Action,
  d: TutorDraft,
): { ok: true; outcome: Outcome } | { ok: false; errors: string[] } {
  const action = effectiveAction(state, rawAction);
  const errors: string[] = [];
  const allowed = allowedIntents(state, action);
  if (!allowed.includes(d.turn_intent))
    errors.push(`turn_intent ${d.turn_intent} tidak diizinkan untuk ${action}; gunakan salah satu: ${allowed.join(", ")}`);
  if (d.turn_intent === "ANSWER_TO_PENDING" && d.assessment === null) errors.push("assessment wajib untuk ANSWER_TO_PENDING");
  if (d.turn_intent !== "ANSWER_TO_PENDING" && d.assessment !== null) errors.push("assessment harus null kecuali ANSWER_TO_PENDING");
  if (countQuestions(d.follow_up) > 1) errors.push("follow_up maksimal satu pertanyaan");
  if (errors.length) return { ok: false, errors };

  const keepSuspended = action === "CHECK_ANALYSIS" ? suspendedForCheck(state) : suspendable(state);
  const content = (mode: Mode): Content => ({
    mode,
    assessment: d.assessment,
    sections: d.sections,
    follow_up: d.follow_up,
    evidence_refs: d.evidence_refs,
    uncertainties: d.uncertainties,
  });
  const done = (status: Outcome["status"], mode: Mode, next: LearningState) => ({
    ok: true as const,
    outcome: { status, content: content(mode), next },
  });
  const oneQuestion = () =>
    countQuestions(d.follow_up) === 1 ? null : { ok: false as const, errors: ["follow_up wajib tepat satu pertanyaan"] };

  if (d.turn_intent === "OUT_OF_SCOPE") return done("OUT_OF_SCOPE", state.mode, state);

  const startMode: Mode | null = action === "GUIDE_ME" ? "GUIDE" : action === "PRACTICE" ? "PRACTICE" : null;

  if (d.turn_intent === "NEEDS_CLARIFICATION") {
    const bad = oneQuestion();
    if (bad) return bad;
    if (startMode || action === "CHECK_ANALYSIS") {
      const mode = startMode ?? "CHECK_ANALYSIS";
      // Keep the purpose: the reply to this clarification continues `mode` (see effectiveAction).
      return done("COMPLETED", mode, {
        mode,
        learning_state: "NEEDS_CONTEXT",
        pending: { mode: mode === "GUIDE" ? "GUIDE" : mode === "PRACTICE" ? "PRACTICE" : "CHECK_ANALYSIS", question: d.follow_up!, step: 0, kind: "CLARIFICATION" },
        suspended_pending: keepSuspended,
      });
    }
    return done("COMPLETED", state.mode, state); // clarification keeps any pending question
  }

  if (startMode) {
    const bad = oneQuestion();
    if (bad) return bad;
    return done("COMPLETED", startMode, {
      mode: startMode,
      learning_state: "AWAITING_ANSWER",
      pending: { mode: startMode === "GUIDE" ? "GUIDE" : "PRACTICE", question: d.follow_up!, step: 1 },
      suspended_pending: keepSuspended,
    });
  }

  if (action === "EXPLAIN_DIRECTLY")
    return done("COMPLETED", "QUESTION", {
      mode: "QUESTION",
      learning_state: "READY",
      pending: null,
      suspended_pending: state.suspended_pending,
    });

  if (action === "EXPLAIN_CHART")
    return done("COMPLETED", "EXPLAIN_CHART", {
      mode: "EXPLAIN_CHART", learning_state: "READY", pending: null, suspended_pending: keepSuspended,
    });

  if (action === "CHECK_ANALYSIS")
    return done("COMPLETED", "CHECK_ANALYSIS", {
      mode: "CHECK_ANALYSIS",
      learning_state: "FEEDBACK",
      pending: null,
      suspended_pending: keepSuspended,
    });

  // action === "ASK"
  if (d.turn_intent === "HELP_WITH_PENDING") {
    // Stuck on the waiting question: same mode and step, ungraded; the follow_up (the same question or a simpler form of it)
    // becomes the active question so the next reply is graded against what was asked last.
    const bad = oneQuestion();
    if (bad) return bad;
    return done("COMPLETED", state.mode, { ...state, pending: { ...state.pending!, question: d.follow_up! } });
  }
  if (d.turn_intent === "NEW_QUESTION")
    // Off-topic question during a guide: answer as QUESTION, suspend pending (not graded).
    return done("COMPLETED", "QUESTION", {
      mode: "QUESTION",
      learning_state: "READY",
      pending: null,
      suspended_pending: keepSuspended,
    });

  // ANSWER_TO_PENDING
  const p = state.pending!;
  if (p.mode === "CHECK_ANALYSIS")
    return done("COMPLETED", "CHECK_ANALYSIS", {
      mode: "CHECK_ANALYSIS",
      learning_state: "FEEDBACK",
      pending: null,
      suspended_pending: state.suspended_pending,
    });
  if (p.mode === "PRACTICE") {
    if (d.follow_up !== null) return { ok: false, errors: ["Practice: satu soal saja, follow_up harus null setelah jawaban dinilai"] };
    return done("COMPLETED", "PRACTICE", {
      mode: "PRACTICE",
      learning_state: "COMPLETE",
      pending: null,
      suspended_pending: state.suspended_pending,
    });
  }
  // GUIDE: a PARTIAL/INCORRECT answer stays on this step with one completing question (D-78; it used to advance the step).
  if (d.assessment !== "CORRECT") {
    if (countQuestions(d.follow_up) !== 1)
      return { ok: false, errors: ["Guide: jawaban PARTIAL/INCORRECT tetap di langkah yang sama; follow_up wajib tepat satu pertanyaan yang melengkapi tujuan pertanyaan itu"] };
    return done("COMPLETED", "GUIDE", { ...state, mode: "GUIDE", learning_state: "AWAITING_ANSWER", pending: { ...p, question: d.follow_up! } });
  }
  // CORRECT: next step only for exactly one question, else complete.
  if (d.follow_up !== null && countQuestions(d.follow_up) !== 1)
    return { ok: false, errors: ["Guide: follow_up langkah berikutnya wajib tepat satu pertanyaan, atau null untuk selesai"] };
  return done(
    "COMPLETED",
    "GUIDE",
    d.follow_up
      ? {
          mode: "GUIDE",
          learning_state: "AWAITING_ANSWER",
          pending: { mode: "GUIDE", question: d.follow_up, step: p.step + 1 },
          suspended_pending: state.suspended_pending,
        }
      : { mode: "GUIDE", learning_state: "COMPLETE", pending: null, suspended_pending: state.suspended_pending },
  );
}

const lessonOf = (p: Pending | null): LessonPending | null =>
  p && p.kind !== "METADATA" && (p.mode === "GUIDE" || p.mode === "PRACTICE" || p.mode === "CHECK_ANALYSIS")
    ? { mode: p.mode, question: p.question, step: p.step, ...(p.kind ? { kind: p.kind } : {}), ...(p.context_binding ? { context_binding: p.context_binding } : {}) }
    : null;

const MODE_OF: Partial<Record<Action, Mode>> = { GUIDE_ME: "GUIDE", PRACTICE: "PRACTICE", CHECK_ANALYSIS: "CHECK_ANALYSIS", EXPLAIN_CHART: "EXPLAIN_CHART" };

/**
 * TA3 §4.6: user claim ≠ label read from the image. No tutor call; one deterministic question and a METADATA
 * pending that remembers the original action and the learning state it ran against (D-58 review: a waiting
 * Guide/Practice/Check question is kept there, not suspended, so the answer is still graded after RESOLVE).
 */
export function metadataOutcome(state: LearningState, origin: { action: Action; message: string }, conflicts: MetadataConflict[], binding: SnapshotBinding): Outcome {
  const read = conflicts.map((c) => c.label_text).join(" · ");
  const claimed = conflicts.map((c) => c.claimed).join(" · ");
  const question = `Label gambar terbaca ${read}, kamu menulis ${claimed}. Mana yang benar?`;
  const mode = MODE_OF[origin.action] ?? "QUESTION";
  return {
    status: "COMPLETED",
    content: note(mode, "Metadata yang kamu tulis berbeda dengan label yang terbaca dari gambar. Pembacaan gambar bisa keliru, jadi aku tidak memilih sendiri.", question),
    next: {
      mode,
      learning_state: "NEEDS_CONTEXT",
      pending: { mode, question, step: 0, kind: "METADATA", context_binding: binding, conflicts,
        origin: { ...origin, mode: state.mode, learning_state: state.learning_state, pending: lessonOf(state.pending) } },
      suspended_pending: state.suspended_pending,
    },
  };
}

/** The learning state from before the metadata interruption; the original action runs against it (normal intent rules). */
export function resolvedBaseState(state: LearningState): LearningState {
  const o = state.pending!.origin!;
  return { mode: o.mode, learning_state: o.learning_state, pending: o.pending, suspended_pending: state.suspended_pending };
}

/** quality UNREADABLE / NOT_A_CHART: no tutor; one direction, state otherwise unchanged (pending kept). */
export function unreadableOutcome(state: LearningState, mode: Mode, uncertainties: string[], notChart: boolean): Outcome {
  return {
    status: "NEEDS_CONTEXT",
    content: {
      ...note(mode, notChart
        ? "Gambar ini tidak terbaca sebagai chart, jadi aku tidak menganalisisnya."
        : "Gambar chart ini tidak cukup jelas untuk dibaca.", "Bisa unggah screenshot chart yang lebih jelas (sumbu harga dan waktu terlihat)?"),
      uncertainties: uncertainties.slice(0, 5),
    },
    next: state,
  };
}

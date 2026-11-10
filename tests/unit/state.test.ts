import { describe, expect, it } from "vitest";
import { INITIAL_STATE, type LearningState, type TutorDraft } from "@/mentor/contracts/turn";
import { buildPrompt } from "@/mentor/core/compile";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";
import { allowedIntents, applyDraft, checkRequest, deterministicOutcome, needsProvider } from "@/mentor/core/state";

const draft = (o: Partial<TutorDraft>): TutorDraft => ({
  turn_intent: "NEW_QUESTION",
  assessment: null,
  sections: [{ kind: "SUMMARY", text: "x", context_ids: [], evidence_refs: [] }],
  follow_up: null,
  evidence_refs: [],
  annotation_proposals: [],
  uncertainties: [],
  ...o,
});
const guiding: LearningState = {
  mode: "GUIDE",
  learning_state: "AWAITING_ANSWER",
  pending: { mode: "GUIDE", question: "Apa itu close?", step: 1 },
  suspended_pending: null,
};
const ok = (r: ReturnType<typeof applyDraft>) => {
  if (!r.ok) throw new Error(r.errors.join("; "));
  return r.outcome;
};

describe("state machine (backend-owned)", () => {
  it("Guide Me needs exactly one question → AWAITING_ANSWER step 1", () => {
    const o = ok(applyDraft(INITIAL_STATE, "GUIDE_ME", draft({ follow_up: "Apa bedanya wick dan close?" })));
    expect(o.next).toMatchObject({ mode: "GUIDE", learning_state: "AWAITING_ANSWER", pending: { step: 1 } });
    expect(applyDraft(INITIAL_STATE, "GUIDE_ME", draft({ follow_up: null })).ok).toBe(false);
    expect(applyDraft(INITIAL_STATE, "GUIDE_ME", draft({ follow_up: "Satu? Dua?" })).ok).toBe(false);
  });

  it("answer to pending is assessed before advancing; only CORRECT advances (D-78)", () => {
    expect(applyDraft(guiding, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: null })).ok).toBe(false);
    const o = ok(applyDraft(guiding, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "PARTIAL", follow_up: "Lalu?" })));
    expect(o.content.mode).toBe("GUIDE");
    expect(o.next.pending).toMatchObject({ step: 1, question: "Lalu?" });
    expect(ok(applyDraft(guiding, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "CORRECT", follow_up: "Lalu?" }))).next.pending).toMatchObject({ step: 2, question: "Lalu?" });
    const done = ok(applyDraft(guiding, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "CORRECT" })));
    expect(done.next).toMatchObject({ learning_state: "COMPLETE", pending: null });
  });

  it("ASK during guide + NEW_QUESTION: final mode QUESTION, pending suspended and resumable", () => {
    const o = ok(applyDraft(guiding, "ASK", draft({ turn_intent: "NEW_QUESTION" })));
    expect(o.content.mode).toBe("QUESTION");
    expect(o.content.assessment).toBeNull();
    expect(o.next).toMatchObject({ mode: "QUESTION", learning_state: "READY", pending: null });
    expect(o.next.suspended_pending).toEqual(guiding.pending);
    const r = deterministicOutcome(o.next, "RESUME_GUIDE");
    expect(r.next).toMatchObject({ mode: "GUIDE", learning_state: "AWAITING_ANSWER", pending: guiding.pending, suspended_pending: null });
    expect(r.content.follow_up).toBe(guiding.pending!.question);
  });

  it("rejects intents outside the allowlist and never turns them into state", () => {
    expect(applyDraft(INITIAL_STATE, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "CORRECT" })).ok).toBe(false);
    expect(applyDraft(INITIAL_STATE, "GUIDE_ME", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "CORRECT" })).ok).toBe(false);
    expect(applyDraft(INITIAL_STATE, "ASK", draft({ assessment: "CORRECT" })).ok).toBe(false);
  });

  it("explicit actions stay under product rules: OUT_OF_SCOPE keeps state", () => {
    const o = ok(applyDraft(guiding, "GUIDE_ME", draft({ turn_intent: "OUT_OF_SCOPE" })));
    expect(o.status).toBe("OUT_OF_SCOPE");
    expect(o.next).toEqual(guiding);
  });

  it("Explain directly answers and clears pending; Exit returns READY", () => {
    expect(ok(applyDraft(guiding, "EXPLAIN_DIRECTLY", draft({}))).next).toMatchObject({ learning_state: "READY", pending: null });
    expect(deterministicOutcome(guiding, "EXIT_GUIDE").next).toEqual(INITIAL_STATE);
  });

  it("Check My Analysis without reasoning is deterministic AWAITING_REASONING; with reasoning → FEEDBACK", () => {
    expect(needsProvider("CHECK_ANALYSIS", "  ")).toBe(false);
    const w = deterministicOutcome(INITIAL_STATE, "CHECK_ANALYSIS");
    expect(w.next.learning_state).toBe("AWAITING_REASONING");
    const f = ok(applyDraft(w.next, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "INCORRECT" })));
    expect(f.next).toMatchObject({ mode: "CHECK_ANALYSIS", learning_state: "FEEDBACK" });
  });

  it("Practice: one exercise, then COMPLETE (no second question)", () => {
    const p = ok(applyDraft(INITIAL_STATE, "PRACTICE", draft({ follow_up: "Soal?" }))).next;
    expect(applyDraft(p, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "CORRECT", follow_up: "Lagi?" })).ok).toBe(false);
    expect(ok(applyDraft(p, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "CORRECT" }))).next.learning_state).toBe("COMPLETE");
  });

  it("Explain Chart → NEEDS_CONTEXT without provider and without chart claims", () => {
    expect(needsProvider("EXPLAIN_CHART", "")).toBe(false);
    const o = deterministicOutcome(INITIAL_STATE, "EXPLAIN_CHART");
    expect(o.status).toBe("NEEDS_CONTEXT");
    expect(JSON.stringify(o.content)).not.toMatch(/live|connected|terhubung ke chart/i);
  });

  it("guide continuation: non-null follow_up must be exactly one question to become the next step", () => {
    const ans = (follow_up: string | null) => applyDraft(guiding, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "CORRECT", follow_up }));
    expect(ans("Lanjut ke materi berikutnya.").ok).toBe(false); // statement, not a question
    expect(ans("Apa itu close? Dan wick?").ok).toBe(false);
    expect(ok(ans("Kapan breakout perlu ditinjau ulang?")).next.pending).toMatchObject({ step: 2 });
    expect(ok(ans(null)).next.learning_state).toBe("COMPLETE");
  });

  it("clarification keeps the requested mode; the reply starts it and is never graded", () => {
    for (const [action, mode, start] of [["GUIDE_ME", "GUIDE", "GUIDE_ME"], ["PRACTICE", "PRACTICE", "PRACTICE"]] as const) {
      const c = ok(applyDraft(guiding, action, draft({ turn_intent: "NEEDS_CLARIFICATION", follow_up: "Topik apa?" })));
      expect(c.next).toMatchObject({ mode, learning_state: "NEEDS_CONTEXT", pending: { mode, kind: "CLARIFICATION", step: 0 } });
      expect(c.next.suspended_pending).toEqual(guiding.pending); // real lesson question suspended, clarification is not
      expect(allowedIntents(c.next, "ASK")).not.toContain("ANSWER_TO_PENDING");
      expect(applyDraft(c.next, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "CORRECT" })).ok).toBe(false);
      const started = ok(applyDraft(c.next, "ASK", draft({ follow_up: "Apa bedanya wick dan close?" })));
      expect(started.content).toMatchObject({ mode, assessment: null });
      expect(started.next).toMatchObject({ mode, learning_state: "AWAITING_ANSWER", pending: { step: 1 } });
      expect(started.next.pending!.kind).not.toBe("CLARIFICATION");
      expect(started.next.suspended_pending).toEqual(guiding.pending);
      expect(buildPrompt({ state: c.next, action: "ASK", message: "candle", prefs: DEFAULT_PREFERENCES, lessons: [], history: [] }).system).toContain(`MODE SAAT INI (${start})`);
    }
  });

  it("check clarification: the reply is the reasoning and is assessed (Check purpose)", () => {
    const c = ok(applyDraft(INITIAL_STATE, "CHECK_ANALYSIS", draft({ turn_intent: "NEEDS_CLARIFICATION", follow_up: "Timeframe apa?" })));
    expect(c.next.pending).toMatchObject({ mode: "CHECK_ANALYSIS", kind: "CLARIFICATION" });
    const f = ok(applyDraft(c.next, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "PARTIAL" })));
    expect(f.next).toMatchObject({ mode: "CHECK_ANALYSIS", learning_state: "FEEDBACK", pending: null, suspended_pending: null });
  });

  it("clarifications are never suspended by Explain Chart", () => {
    const c = ok(applyDraft(INITIAL_STATE, "GUIDE_ME", draft({ turn_intent: "NEEDS_CLARIFICATION", follow_up: "Topik apa?" })));
    expect(deterministicOutcome(c.next, "EXPLAIN_CHART").next.suspended_pending).toBeNull();
  });

  it("request rules", () => {
    expect(() => checkRequest(INITIAL_STATE, "ASK", " ")).toThrow();
    expect(() => checkRequest(INITIAL_STATE, "RESUME_GUIDE", "")).toThrow();
  });
});

describe("Check state: the active Check question is never re-suspended (E10 finding, D-54)", () => {
  const checkPending = deterministicOutcome(INITIAL_STATE, "CHECK_ANALYSIS").next.pending!;
  const guide = guiding.pending!;
  // Check started while a Guide question was pending: the Guide is the legitimately suspended question.
  const checkOverGuide = deterministicOutcome(guiding, "CHECK_ANALYSIS").next;
  const checkAlone = deterministicOutcome(INITIAL_STATE, "CHECK_ANALYSIS").next;
  const answer = draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "PARTIAL" });

  it("starting Check during a Guide suspends the Guide (unchanged behaviour)", () => {
    expect(checkOverGuide).toMatchObject({ learning_state: "AWAITING_REASONING", pending: checkPending, suspended_pending: guide });
  });

  it("reasoning via ASK and via the CHECK_ANALYSIS button give the same state; the answered Check is not suspended", () => {
    for (const start of [checkAlone, checkOverGuide]) {
      const viaAsk = ok(applyDraft(start, "ASK", answer)).next;
      const viaButton = ok(applyDraft(start, "CHECK_ANALYSIS", answer)).next;
      expect(viaButton).toEqual(viaAsk);
      expect(viaButton).toMatchObject({ mode: "CHECK_ANALYSIS", learning_state: "FEEDBACK", pending: null });
      expect(viaButton.suspended_pending).toEqual(start.suspended_pending); // null alone, the Guide when one was suspended
    }
  });

  it("repeating an empty Check while the Check question is active does not duplicate it as suspended", () => {
    expect(deterministicOutcome(checkAlone, "CHECK_ANALYSIS").next).toMatchObject({ pending: checkPending, suspended_pending: null });
    expect(deterministicOutcome(checkOverGuide, "CHECK_ANALYSIS").next).toMatchObject({ pending: checkPending, suspended_pending: guide });
  });

  it("a clarification asked while the Check question is active keeps only the earlier suspended question", () => {
    const clar = draft({ turn_intent: "NEEDS_CLARIFICATION", follow_up: "Timeframe apa yang kamu pakai?" });
    expect(ok(applyDraft(checkAlone, "CHECK_ANALYSIS", clar)).next).toMatchObject({ pending: { kind: "CLARIFICATION" }, suspended_pending: null });
    expect(ok(applyDraft(checkOverGuide, "CHECK_ANALYSIS", clar)).next).toMatchObject({ pending: { kind: "CLARIFICATION" }, suspended_pending: guide });
  });

  it("a suspended Guide stays resumable after the Check completes", () => {
    const after = ok(applyDraft(checkOverGuide, "CHECK_ANALYSIS", answer)).next;
    expect(() => checkRequest(after, "RESUME_GUIDE", "")).not.toThrow();
    expect(deterministicOutcome(after, "RESUME_GUIDE").next).toMatchObject({ mode: "GUIDE", pending: guide, suspended_pending: null });
    const alone = ok(applyDraft(checkAlone, "CHECK_ANALYSIS", answer)).next;
    expect(() => checkRequest(alone, "RESUME_GUIDE", "")).toThrow(); // nothing to resume
  });

  it("an off-topic question during an active Check still suspends that Check (legitimate suspension)", () => {
    expect(ok(applyDraft(checkAlone, "ASK", draft({ turn_intent: "NEW_QUESTION" }))).next).toMatchObject({ pending: null, suspended_pending: checkPending });
  });
});

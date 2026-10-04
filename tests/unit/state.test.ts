import { describe, expect, it } from "vitest";
import { INITIAL_STATE, type LearningState, type TutorDraft } from "@/mentor/contracts/turn";
import { applyDraft, checkRequest, deterministicOutcome, needsProvider } from "@/mentor/core/state";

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

  it("answer to pending is assessed before advancing", () => {
    expect(applyDraft(guiding, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: null })).ok).toBe(false);
    const o = ok(applyDraft(guiding, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "PARTIAL", follow_up: "Lalu?" })));
    expect(o.content.mode).toBe("GUIDE");
    expect(o.next.pending).toMatchObject({ step: 2, question: "Lalu?" });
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

  it("request rules", () => {
    expect(() => checkRequest(INITIAL_STATE, "ASK", " ")).toThrow();
    expect(() => checkRequest(INITIAL_STATE, "RESUME_GUIDE", "")).toThrow();
  });
});

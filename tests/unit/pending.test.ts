import { describe, expect, it } from "vitest";
import type { LearningState } from "@/mentor/contracts/turn";
import { activeQuestionTurnId } from "@/mentor/ui/pending";

type P = NonNullable<LearningState["pending"]>;
const Q = "Langkah berikutnya: kapan breakout perlu ditinjau ulang?";
const guide = (step: number, question = Q): P => ({ mode: "GUIDE", question, step });
const state = (pending: P | null, suspended: P | null = null): LearningState => ({
  mode: pending ? pending.mode : "QUESTION",
  learning_state: pending ? "AWAITING_ANSWER" : "READY",
  pending,
  suspended_pending: suspended,
});
const turn = (id: string, next: LearningState, follow_up: string | null) => ({ turn_id: id, envelope: { state: next, content: { follow_up } } });
const failed = (id: string) => ({ turn_id: id, envelope: null });

// Guide with five steps; steps 2–5 repeat the same question text (as the test provider does).
const fiveSteps = [
  turn("t1", state(guide(1, "Menurutmu, apa bedanya wick dan close?")), "Menurutmu, apa bedanya wick dan close?"),
  turn("t2", state(guide(2)), Q),
  turn("t3", state(guide(3)), Q),
  turn("t4", state(guide(4)), Q),
  turn("t5", state(guide(5)), Q),
];

describe("activeQuestionTurnId", () => {
  it("no active pending → nothing hidden", () => {
    expect(activeQuestionTurnId(fiveSteps, null)).toBeNull();
  });

  it("picks only the turn that asked the active step, not earlier turns with the same text", () => {
    expect(activeQuestionTurnId(fiveSteps, guide(5))).toBe("t5");
  });

  it("failed turns and turns that kept the pending without asking it are skipped", () => {
    const turns = [...fiveSteps, failed("f1"), turn("oos", state(guide(5)), null)];
    expect(activeQuestionTurnId(turns, guide(5))).toBe("t5");
  });

  it("a later state without this pending breaks the chain (no text-only match)", () => {
    // Pending re-appears with identical fields but the latest envelope shows it was cleared: no asker.
    const turns = [...fiveSteps, turn("exit", state(null), null)];
    expect(activeQuestionTurnId(turns, guide(5))).toBeNull();
  });

  it("resume: the RESUME turn is the asker; the original step-5 turn stays visible", () => {
    const turns = [...fiveSteps, turn("off", state(null, guide(5)), null), turn("resume", state(guide(5)), Q)];
    expect(activeQuestionTurnId(turns, guide(5))).toBe("resume");
  });

  it("clarification and check prompts are matched by kind/mode as well", () => {
    const clar: P = { mode: "GUIDE", question: "Topik apa yang ingin kamu pelajari?", step: 0, kind: "CLARIFICATION" };
    expect(activeQuestionTurnId([turn("c", state(clar), clar.question)], clar)).toBe("c");
    const check: P = { mode: "CHECK_ANALYSIS", question: "Tuliskan analisismu?", step: 1 };
    expect(activeQuestionTurnId([turn("k", state(check), check.question)], { ...check, mode: "PRACTICE" })).toBeNull();
    expect(activeQuestionTurnId([turn("k", state(check), check.question)], check)).toBe("k");
  });

  it("snapshot binding must match too", () => {
    const bound: P = { ...guide(2), context_binding: { context_id: "ctx_a", snapshot_id: "11111111-1111-4111-8111-111111111111" } };
    const other: P = { ...bound, context_binding: { context_id: "ctx_b", snapshot_id: "22222222-2222-4222-8222-222222222222" } };
    expect(activeQuestionTurnId([turn("b", state(bound), Q)], other)).toBeNull();
    expect(activeQuestionTurnId([turn("b", state(bound), Q)], bound)).toBe("b");
  });
});

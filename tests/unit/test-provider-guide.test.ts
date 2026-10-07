import { describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";
import { INITIAL_STATE, type LearningState } from "@/mentor/contracts/turn";
import { buildPrompt } from "@/mentor/core/compile";
import { checkDraft } from "@/mentor/core/validate";
import { deterministicOutcome } from "@/mentor/core/state";
import { testDoubleProvider } from "@/mentor/providers/test-double";

async function run(state: LearningState, action: "GUIDE_ME" | "ASK", message = "") {
  const prompt = buildPrompt({ state, action, message, prefs: DEFAULT_PREFERENCES, lessons: [], history: [] });
  const response = await testDoubleProvider({ ...prompt, model: "mock", jsonSchema: {}, maxOutputTokens: 1200, timeoutMs: 1000 });
  const checked = checkDraft(response.text, { state, action, lessonIds: [], contextIds: ["ctx_text"] });
  if (!checked.ok) throw new Error(checked.errors.join("; "));
  return checked.outcome;
}

describe("test-provider Guide preview", () => {
  it("asks five distinct questions and finishes automatically, even with arbitrary demo answers", async () => {
    let outcome = await run(INITIAL_STATE, "GUIDE_ME");
    const questions = new Set<string>();
    for (let step = 1; step <= 5; step++) {
      expect(outcome.next.pending?.step).toBe(step);
      expect(outcome.content?.follow_up).toBe(outcome.next.pending?.question);
      questions.add(outcome.next.pending!.question);
      outcome = await run(outcome.next, "ASK", "udrjd");
    }
    expect(questions.size).toBe(5);
    expect(outcome.next).toMatchObject({ learning_state: "COMPLETE", pending: null });
    expect(outcome.content?.follow_up).toBeNull();
    expect(outcome.content?.sections[0].text).toContain("Panduan demo selesai");
    expect(outcome.content?.sections[0].text).toContain("bukan bukti penguasaan materi");
  });

  it("repeats a question only when the regression marker is explicitly supplied", async () => {
    let outcome = await run(INITIAL_STATE, "GUIDE_ME");
    const questions: string[] = [];
    for (let i = 0; i < 5; i++) {
      outcome = await run(outcome.next, "ASK", "[repeat-question] demo");
      questions.push(outcome.next.pending!.question);
    }
    expect(new Set(questions).size).toBe(1);
    expect(outcome.next.pending?.step).toBe(6);
  });

  it("Keluar finishes the active guide without a user marker or a provider call", async () => {
    const started = await run(INITIAL_STATE, "GUIDE_ME");
    const exited = deterministicOutcome(started.next, "EXIT_GUIDE");
    expect(exited.next).toMatchObject({ learning_state: "READY", pending: null });
  });

  it("a pending question from an older demo does not restart an endless loop", async () => {
    const started = await run(INITIAL_STATE, "GUIDE_ME");
    const state = { ...started.next, pending: { ...started.next.pending!, question: "Old demo question?" } };
    const ended = await run(state, "ASK", "demo");
    expect(ended.next).toMatchObject({ learning_state: "COMPLETE", pending: null });
  });
});

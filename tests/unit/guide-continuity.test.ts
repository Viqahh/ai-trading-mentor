// Owner Production Guide (conversation 2dd56709, 21 Oct 2026) replayed with mocked tutor drafts. Mechanics only: the mock
// stands in for the model's proposals, so these tests prove what the backend and the prompt contract do with them, not how
// a real model behaves.
import { describe, expect, it } from "vitest";
import { DRAFT_JSON_SCHEMA, INITIAL_STATE, type Content, type LearningState, type TutorDraft } from "@/mentor/contracts/turn";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";
import { buildImagePrompt, buildPrompt, toHistoryItem } from "@/mentor/core/compile";
import type { ImageObservation } from "@/mentor/contracts/context";
import type { Action } from "@/mentor/contracts/turn";
import { allowedIntents, applyDraft, deterministicOutcome } from "@/mentor/core/state";

const draft = (o: Partial<TutorDraft>): TutorDraft => ({
  turn_intent: "NEW_QUESTION", assessment: null, sections: [{ kind: "SUMMARY", text: "x", context_ids: [], evidence_refs: [] }],
  follow_up: null, evidence_refs: [], annotation_proposals: [], uncertainties: [], ...o,
});
const step = (s: LearningState, action: Parameters<typeof applyDraft>[1], d: TutorDraft) => {
  const r = applyDraft(s, action, d);
  if (!r.ok) throw new Error(r.errors.join("; "));
  return r.outcome;
};
const prompt = (state: LearningState, message: string, history: ReturnType<typeof toHistoryItem>[] = []) =>
  buildPrompt({ state, action: "ASK", message, prefs: DEFAULT_PREFERENCES, lessons: [], history });
const data = (p: { input: string }) => JSON.parse(p.input).DATA;

const PICK = "Topik trading apa yang ingin kamu pelajari terlebih dahulu?";
const MENU = "Dari topik-topik itu, mana yang ingin kamu pelajari terlebih dahulu?";
const LESSON_1 = "Menurutmu, mengapa ukuran posisi sebaiknya disesuaikan dengan jarak ke titik yang membatalkan skenario?";
const OFFER = "Mau kita bahas dengan contoh hipotetis yang sederhana?";

describe("Guide continuity — clarification, topic choice, lesson (owner sequence)", () => {
  const asked = step(INITIAL_STATE, "GUIDE_ME", draft({ turn_intent: "NEEDS_CLARIFICATION", follow_up: PICK })).next;

  it("the topic question is a clarification (step 0), not lesson step 1", () =>
    expect(asked).toMatchObject({ mode: "GUIDE", learning_state: "NEEDS_CONTEXT", pending: { kind: "CLARIFICATION", step: 0, question: PICK } }));

  it("prompt: a reply to the clarification carries the clarification-reply rule (the Guide start rule alone made the topic menu step 1)", () => {
    const p = prompt(asked, "saya kurang tau ada apa saja bisa jelasin?");
    expect(p.system).toContain("MODE SAAT INI (GUIDE_ME)");
    expect(p.system).toContain("BALASAN KLARIFIKASI");
    expect(p.system).toMatch(/belum memilih[^]*NEEDS_CLARIFICATION/);
    expect(data(p)).toMatchObject({ pending_kind: "CLARIFICATION", allowed_turn_intents: ["NEW_QUESTION", "OUT_OF_SCOPE", "NEEDS_CLARIFICATION"] });
  });

  it("asking for the options keeps preparing; choosing a topic (written as a question) starts the lesson at step 1", () => {
    const still = step(asked, "ASK", draft({ turn_intent: "NEEDS_CLARIFICATION", follow_up: MENU })).next;
    expect(still).toMatchObject({ mode: "GUIDE", learning_state: "NEEDS_CONTEXT", pending: { kind: "CLARIFICATION", step: 0, question: MENU } });
    const started = step(still, "ASK", draft({ turn_intent: "NEW_QUESTION", follow_up: LESSON_1 }));
    expect(started.content.mode).toBe("GUIDE");
    expect(started.next).toMatchObject({ mode: "GUIDE", learning_state: "AWAITING_ANSWER", pending: { step: 1, question: LESSON_1 }, suspended_pending: null });
    expect(started.next.pending!.kind).toBeUndefined(); // a lesson question, graded on reply
    // The rule is only for clarification replies: a lesson question never gets it.
    expect(prompt(started.next, "karena risikonya tetap").system).not.toContain("BALASAN KLARIFIKASI");
  });

  it("a real interruption is answered as QUESTION and the lesson waits; Resume brings back that lesson question; Jelaskan saja leaves explicitly", () => {
    const lesson: LearningState = { mode: "GUIDE", learning_state: "AWAITING_ANSWER", pending: { mode: "GUIDE", question: LESSON_1, step: 1 }, suspended_pending: null };
    const asideOut = step(lesson, "ASK", draft({ turn_intent: "NEW_QUESTION" }));
    expect(asideOut.content.mode).toBe("QUESTION");
    expect(asideOut.next).toMatchObject({ mode: "QUESTION", pending: null, suspended_pending: { step: 1, question: LESSON_1 } });
    const resumed = deterministicOutcome(asideOut.next, "RESUME_GUIDE");
    expect(resumed.next).toMatchObject({ mode: "GUIDE", learning_state: "AWAITING_ANSWER", pending: { step: 1, question: LESSON_1 }, suspended_pending: null });
    expect(resumed.content.follow_up).toBe(LESSON_1);
    const direct = step(resumed.next, "EXPLAIN_DIRECTLY", draft({}));
    expect(direct.next).toMatchObject({ mode: "QUESTION", learning_state: "READY", pending: null });
  });
});

describe("Ask mode — a short reply accepts the mentor's offer (owner \"iya\")", () => {
  const offerContent = (text: string): Content => ({ mode: "QUESTION", assessment: null, sections: [{ kind: "SUMMARY", text, context_ids: [], evidence_refs: [] }],
    follow_up: OFFER, evidence_refs: [], uncertainties: [] });
  const ready: LearningState = { mode: "QUESTION", learning_state: "READY", pending: null, suspended_pending: null };

  it("history keeps the offer even after a long answer (the old 600-character cut dropped the follow_up at the end)", () => {
    const long = "Manajemen risiko adalah cara membatasi dampak kerugian. ".repeat(20); // ≈ 1100 characters, like the 11:51 answer
    const h = toHistoryItem("boleh dri sederhana dlu", offerContent(long));
    expect(JSON.stringify(h)).toContain(OFFER); // the model must still see the offer somewhere
    expect(h.follow_up).toBe(OFFER);
    expect(h.mentor.length).toBeLessThanOrEqual(600);
  });

  it("prompt: with no pending question the offer is visible and the rule says to carry it out, ungraded", () => {
    const p = prompt(ready, "iya", [toHistoryItem("boleh dri sederhana dlu", offerContent("Kita mulai dari yang paling sederhana."))]);
    expect(data(p)).toMatchObject({ pending_question: null, allowed_turn_intents: ["NEW_QUESTION", "OUT_OF_SCOPE", "NEEDS_CLARIFICATION"] });
    expect(data(p).history.at(-1).follow_up).toBe(OFFER);
    expect(p.system).toMatch(/pending_question null, follow_up mentor di history adalah tawaran/);
    expect(p.system).toContain("Jangan menyebut bahwa tidak ada pertanyaan yang menunggu jawaban");
  });

  it("the backend accepts the continuation as an ungraded NEW_QUESTION and never grades it", () => {
    expect(allowedIntents(ready, "ASK")).not.toContain("ANSWER_TO_PENDING");
    const o = step(ready, "ASK", draft({ turn_intent: "NEW_QUESTION" }));
    expect(o.next).toMatchObject({ mode: "QUESTION", pending: null });
    expect(o.content.assessment).toBeNull();
    expect(applyDraft(ready, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "CORRECT" })).ok).toBe(false);
  });
});

// Review of 8cdc642: the rule follows the action contract — only an ASK replying to a clarification is remapped by
// effectiveAction; an explicit action taken while the clarification waits keeps its own contract.
describe("clarification-reply rule is tied to the reply action, in both prompt builders", () => {
  const waiting: LearningState = { mode: "GUIDE", learning_state: "NEEDS_CONTEXT", pending: { mode: "GUIDE", question: PICK, step: 0, kind: "CLARIFICATION" }, suspended_pending: null };
  const obs: ImageObservation = { quality: "PARTIAL", symbol_label: null, timeframe_label: null, needs_clarification: false, uncertainties: [],
    observations: [{ id: "obs-1", description: "Candle naik lalu turun.", region: null }], readable_labels: [] };
  const ctx = { context_id: "ctx_img_aaaaaaaa", source_type: "UPLOADED_IMAGE", snapshot_id: "aaaaaaaa-0000-4000-8000-000000000000", symbol: null, timeframe: null,
    market_time: null, captured_at: "2026-10-16T05:00:00.000Z", timezone: null, data_status: "UNKNOWN" } as never;
  const builders = {
    text: (action: Action, message: string) => buildPrompt({ state: waiting, action, message, prefs: DEFAULT_PREFERENCES, lessons: [], history: [] }),
    image: (action: Action, message: string) => buildImagePrompt({ state: waiting, action, message, prefs: DEFAULT_PREFERENCES, lessons: [], history: [],
      context: ctx, userClaimed: { symbol: null, timeframe: null }, observationId: "obs", observation: obs, confirmedLabelIds: [], resolutions: [], qualitative: true }),
  };
  for (const [name, build] of Object.entries(builders)) {
    it(`${name}: an ASK replying to the clarification gets the rule and runs as the asking mode`, () => {
      const p = build("ASK", "saya kurang tau ada apa saja bisa jelasin?");
      expect(p.system).toContain("MODE SAAT INI (GUIDE_ME)");
      expect(p.system).toContain("BALASAN KLARIFIKASI");
    });
    it(`${name}: Jelaskan saja while the clarification waits explains directly, without the clarification instruction`, () => {
      const p = build("EXPLAIN_DIRECTLY", "");
      expect(p.system).toContain("MODE SAAT INI (EXPLAIN_DIRECTLY)");
      expect(p.system).not.toContain("BALASAN KLARIFIKASI");
    });
    for (const action of ["GUIDE_ME", "PRACTICE", "CHECK_ANALYSIS", "EXPLAIN_CHART"] as const)
      it(`${name}: an explicit ${action} follows its own contract and does not inherit the old clarification`, () => {
        const p = build(action, "apa itu RSI?");
        expect(p.system).toContain(`MODE SAAT INI (${action})`);
        expect(p.system).not.toContain("BALASAN KLARIFIKASI");
      });
  }
});

// D-78 (Production 3764127a, ta2-p8): "bagaimana menilai struktur sy blm paham" and "aku masih bingung" during Guide step 1
// became NEW_QUESTION — QUESTION mode, lesson suspended, the hint question ungradable. A stuck user stays on the step, ungraded;
// a PARTIAL/INCORRECT answer stays on the step too (it used to advance).
describe("stuck on the active Guide question, and non-CORRECT answers, keep the step", () => {
  const STRUCT = "Dalam situasi hipotetis, harga menembus ke bawah lembah ayunan sebelumnya tetapi lalu kembali naik. Apa yang perlu diperiksa sebelum menyimpulkan struktur berubah?";
  const SIMPLER = "Kalau lembah baru lebih rendah dari lembah sebelumnya, apa artinya bagi rangkaian lembah?";
  const binding = { snapshot_id: "11111111-1111-4111-8111-111111111111", context_id: "ctx_hist_x" } as never;
  const lesson: LearningState = { mode: "GUIDE", learning_state: "AWAITING_ANSWER", pending: { mode: "GUIDE", question: STRUCT, step: 1, context_binding: binding },
    suspended_pending: { mode: "PRACTICE", question: "Soal lama?", step: 1 } };

  it("the reply intents include HELP_WITH_PENDING only while a question waits, and the draft schema offers it", () => {
    expect(allowedIntents(lesson, "ASK")).toContain("HELP_WITH_PENDING");
    expect(allowedIntents({ ...lesson, learning_state: "READY", pending: null }, "ASK")).not.toContain("HELP_WITH_PENDING");
    expect(JSON.stringify(DRAFT_JSON_SCHEMA)).toContain("HELP_WITH_PENDING");
  });

  for (const msg of ["aku masih bingung", "belum tahu", "bagaimana menilai struktur sy blm paham"])
    it(`"${msg}": same mode and step, ungraded, the simpler question becomes the active one; binding and suspended lesson kept`, () => {
      const o = step(lesson, "ASK", draft({ turn_intent: "HELP_WITH_PENDING", follow_up: SIMPLER }));
      expect(o.content).toMatchObject({ mode: "GUIDE", assessment: null, follow_up: SIMPLER });
      expect(o.next).toEqual({ ...lesson, pending: { ...lesson.pending!, question: SIMPLER } });
    });

  it("HELP_WITH_PENDING is never graded and must ask exactly one question", () => {
    expect(applyDraft(lesson, "ASK", draft({ turn_intent: "HELP_WITH_PENDING", assessment: "INCORRECT", follow_up: SIMPLER })).ok).toBe(false);
    expect(applyDraft(lesson, "ASK", draft({ turn_intent: "HELP_WITH_PENDING", follow_up: null })).ok).toBe(false);
  });

  for (const assessment of ["PARTIAL", "INCORRECT"] as const)
    it(`${assessment}: stays on step 1 with the completing question (it used to become step 2)`, () => {
      const o = step(lesson, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment, follow_up: SIMPLER }));
      expect(o.content).toMatchObject({ mode: "GUIDE", assessment });
      expect(o.next).toMatchObject({ mode: "GUIDE", learning_state: "AWAITING_ANSWER", pending: { step: 1, question: SIMPLER, context_binding: binding } });
      expect(applyDraft(lesson, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment, follow_up: null })).ok).toBe(false); // never "complete" on a miss
    });

  it("CORRECT still advances (or completes); a new topic and an explicit mode still leave the step as before", () => {
    expect(step(lesson, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "CORRECT", follow_up: SIMPLER })).next.pending).toMatchObject({ step: 2 });
    expect(step(lesson, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "CORRECT", follow_up: null })).next).toMatchObject({ learning_state: "COMPLETE", pending: null });
    expect(step(lesson, "ASK", draft({ turn_intent: "NEW_QUESTION" })).next).toMatchObject({ mode: "QUESTION", pending: null, suspended_pending: { step: 1, question: STRUCT } });
    expect(step(lesson, "PRACTICE", draft({ turn_intent: "NEW_QUESTION", follow_up: "Soal latihan?" })).next).toMatchObject({ mode: "PRACTICE", pending: { step: 1 }, suspended_pending: { mode: "GUIDE", question: STRUCT } });
  });

  it("prompts (text and image) define HELP_WITH_PENDING for a stuck user and offer it while the question waits", () => {
    const text = buildPrompt({ state: lesson, action: "ASK", message: "aku masih bingung", prefs: DEFAULT_PREFERENCES, lessons: [], history: [] });
    expect(data(text).allowed_turn_intents).toContain("HELP_WITH_PENDING");
    expect(text.system).toMatch(/bingung, belum tahu, atau meminta penjelasan[^]*HELP_WITH_PENDING/);
    expect(text.system).toContain("HELP_WITH_PENDING = user belum menjawab");
    const image = buildImagePrompt({ state: lesson, action: "ASK", message: "aku masih bingung", prefs: DEFAULT_PREFERENCES, lessons: [], history: [],
      context: { context_id: "ctx_img_aaaaaaaa", source_type: "UPLOADED_IMAGE", snapshot_id: "aaaaaaaa-0000-4000-8000-000000000000", symbol: null, timeframe: null,
        market_time: null, captured_at: "2026-10-16T05:00:00.000Z", timezone: null, data_status: "UNKNOWN" } as never,
      userClaimed: { symbol: null, timeframe: null }, observationId: "obs", confirmedLabelIds: [], resolutions: [], qualitative: true,
      observation: { quality: "PARTIAL", symbol_label: null, timeframe_label: null, needs_clarification: false, uncertainties: [],
        observations: [{ id: "obs-1", description: "Candle naik lalu turun.", region: null }], readable_labels: [] } });
    expect(data(image).allowed_turn_intents).toContain("HELP_WITH_PENDING");
    expect(image.system).toContain("HELP_WITH_PENDING = user belum menjawab");
  });
});

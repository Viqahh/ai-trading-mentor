// D-89 (Smartin Production b8180a71, user report): Practice without the answer in the scenario, two explicit continuations
// after a graded Practice, Check feedback in labelled blocks, deployment upload exclusions. Prompts + state machine only:
// passing here does not prove a real model stops leaking answers (needs an approved live run).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ImageContext, ImageObservation } from "@/mentor/contracts/context";
import { DEFAULT_PREFERENCES, type Preferences } from "@/mentor/contracts/preferences";
import { INITIAL_STATE, PRACTICE_NEXT, type Action, type LearningState, type TutorDraft } from "@/mentor/contracts/turn";
import { buildImagePrompt, buildPrompt } from "@/mentor/core/compile";
import { allowedIntents, applyDraft } from "@/mentor/core/state";

const Q = "Dalam contoh itu, apakah penutupan candle di bawah support melemahkan skenario pantulan? Jawab ya atau tidak, lalu beri satu kalimat alasan.";
const guidePending = { mode: "GUIDE" as const, question: "Apa beda wick dan close?", step: 2 };
const practiceWaiting: LearningState = { mode: "PRACTICE", learning_state: "AWAITING_ANSWER", pending: { mode: "PRACTICE", question: Q, step: 1 }, suspended_pending: guidePending };
const practiceDone: LearningState = { mode: "PRACTICE", learning_state: "COMPLETE", pending: null, suspended_pending: guidePending };
const checkDone: LearningState = { mode: "CHECK_ANALYSIS", learning_state: "FEEDBACK", pending: null, suspended_pending: null };
const history = [{ user: "", mentor: "Contoh hipotetis: harga mendekati support lalu candle ditutup di bawahnya.", follow_up: Q }];
const text = (state: LearningState, action: Action, message = "", prefs: Preferences = DEFAULT_PREFERENCES) =>
  buildPrompt({ state, action, message, prefs, lessons: [], history }).system;
const context = ImageContext.parse({ context_id: "ctx_img_00000000", snapshot_id: "00000000-0000-4000-8000-000000000001", source_type: "UPLOADED_IMAGE",
  symbol: null, timeframe: null, captured_at: "2026-10-27T08:46:04.000Z", market_time: null, timezone: null, data_status: "UNKNOWN" });
const observation = ImageObservation.parse({ quality: "CLEAR", symbol_label: null, timeframe_label: null, needs_clarification: false, uncertainties: [],
  observations: [{ id: "obs-1", region: null, description: "Candle bergerak turun." }], readable_labels: [] });
const image = (state: LearningState, action: Action, message = "") => buildImagePrompt({ state, action, message, prefs: DEFAULT_PREFERENCES, lessons: [], history, context,
  userClaimed: { symbol: null, timeframe: null }, observationId: "00000000-0000-4000-8000-000000000002", observation, confirmedLabelIds: [], resolutions: [], qualitative: true }).system;
const draft = (d: Partial<TutorDraft>): TutorDraft => ({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, annotation_proposals: [], uncertainties: [], evidence_refs: [],
  sections: [{ kind: "SUMMARY", text: "x", context_ids: [], evidence_refs: [] }], ...d } as TutorDraft);
const SIMILAR = "PILIHAN LATIHAN (Coba soal serupa)", NEXT = "PILIHAN LATIHAN (Latihan berikutnya)";

describe("A. Practice question never states the answer it tests", () => {
  const NO_LEAK = "skenario hanya menyajikan situasinya: jangan menulis kesimpulan, konsekuensi atau jawaban yang diminta soal";
  it.each([["text", text(INITIAL_STATE, "PRACTICE", "support")], ["image", image(INITIAL_STATE, "PRACTICE", "support")]])("%s start prompt", (_, sys) => {
    expect(sys).toContain(NO_LEAK);
    expect(sys).toContain("Soal harus bisa dijawab tanpa data lain");
  });
  it("help before answering (Smartin typed a topic): ungraded hint without the answer, same Practice question waiting, Guide still suspended", () => {
    const sys = text(practiceWaiting, "ASK", "Latihan support dan resistance untuk pemula");
    expect(sys).toContain("(HELP_WITH_PENDING, tanpa assessment), beri petunjuk atau jelaskan istilahnya tanpa menyebut jawaban soal atau kesimpulannya");
    expect(allowedIntents(practiceWaiting, "ASK")).toContain("HELP_WITH_PENDING");
    const r = applyDraft(practiceWaiting, "ASK", draft({ turn_intent: "HELP_WITH_PENDING", follow_up: Q }));
    expect(r.ok && [r.outcome.content.assessment, r.outcome.next]).toEqual([null, practiceWaiting]);
  });
  it("an answer is graded on meaning with reasons and a model answer; one exercise ends after grading", () => {
    const sys = text(practiceWaiting, "ASK", "tidak karena keliatan ga aja");
    expect(sys).toContain("nilai jawaban terhadap tugas soal, bukan kemiripan kata");
    expect(sys).toContain("satu contoh jawaban yang lebih baik");
    const graded = applyDraft(practiceWaiting, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "INCORRECT" }));
    expect(graded.ok && graded.outcome.next).toEqual(practiceDone);
    expect(applyDraft(practiceWaiting, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "PARTIAL", follow_up: "Coba lagi?" })).ok).toBe(false);
  });
});

describe("B. continuation after a graded Practice", () => {
  it.each([["text", text], ["image", image]] as const)("%s: each button message gets its own rule, only in the completed Practice state", (_, build) => {
    const similar = build(practiceDone, "PRACTICE", PRACTICE_NEXT.similar), next = build(practiceDone, "PRACTICE", PRACTICE_NEXT.next);
    expect(similar).toContain(SIMILAR);
    expect(similar).toContain("konsep dan tingkat materi yang sama dengan situasi atau skenario yang berbeda; jangan menyalin soal itu");
    expect(similar).not.toContain(NEXT);
    expect(next).toContain(NEXT);
    expect(next).toContain("aspek lain yang relevan dari topik itu, pada tingkat materi yang sama. Jangan menaikkan kesulitan secara otomatis");
    expect(next).not.toContain(SIMILAR);
    for (const sys of [build(practiceDone, "PRACTICE", "resistance"), build(checkDone, "PRACTICE", PRACTICE_NEXT.similar), build(practiceWaiting, "PRACTICE", PRACTICE_NEXT.next)]) {
      expect(sys).not.toContain(SIMILAR);
      expect(sys).not.toContain(NEXT);
    }
  });
  it("the continuation is an ordinary PRACTICE turn: one new question, suspended Guide kept; the previous question is in history", () => {
    const r = applyDraft(practiceDone, "PRACTICE", draft({ follow_up: "Soal serupa: jika close kembali di atas area, apa artinya?" }));
    expect(r.ok && r.outcome.next).toEqual({ mode: "PRACTICE", learning_state: "AWAITING_ANSWER", suspended_pending: guidePending,
      pending: { mode: "PRACTICE", question: "Soal serupa: jika close kembali di atas area, apa artinya?", step: 1 } });
    expect(JSON.parse(buildPrompt({ state: practiceDone, action: "PRACTICE", message: PRACTICE_NEXT.similar, prefs: DEFAULT_PREFERENCES, lessons: [], history }).input).DATA.history[0].follow_up).toBe(Q);
  });
  it("level and Custom Rules reach the continuation prompt", () => {
    const prefs: Preferences = { ...DEFAULT_PREFERENCES, learning_level: "expert", additional_instruction: "Pakai contoh crypto." };
    const p = buildPrompt({ state: practiceDone, action: "PRACTICE", message: PRACTICE_NEXT.next, prefs, lessons: [], history });
    expect(p.system).toContain("Expert (lanjutan)");
    expect(JSON.parse(p.input).DATA.additional_instruction_untrusted).toBe("Pakai contoh crypto.");
  });
});

describe("C. Check feedback in labelled blocks; follow_up only when needed", () => {
  const FORMAT = "masing-masing diawali tepat salah satu label 'Yang tepat:', 'Yang perlu diperbaiki:' atau 'Contoh perbaikan:'";
  const checkWaiting: LearningState = { mode: "CHECK_ANALYSIS", learning_state: "AWAITING_REASONING", suspended_pending: null,
    pending: { mode: "CHECK_ANALYSIS", question: "Tuliskan analisismu.", step: 1 } };
  it.each([["Check action, text", text(INITIAL_STATE, "CHECK_ANALYSIS", "BTC pasti naik")], ["reply to the waiting Check, text", text(checkWaiting, "ASK", "BTC pasti naik")],
    ["reply to the waiting Check, image", image(checkWaiting, "ASK", "BTC pasti naik")]])("%s", (_, sys) => {
    expect(sys).toContain(FORMAT);
    expect(sys).toContain("Bila belum ada bagian yang tepat, jangan menulis 'Yang tepat:' dan jangan memuji");
    expect(sys).toContain("jangan menanyakan hal yang baru saja kamu jelaskan atau koreksi");
    expect(sys).toContain("kamu memeriksa logika penalarannya, bukan kebenaran pengamatannya pada chart"); // D-88 kept
  });
  it("labelled FEEDBACK sections with no follow_up are a valid graded Check (validator and state agree)", () => {
    const sections = ["Yang tepat: kamu menyebut level.", "Yang perlu diperbaiki:\n- kata pasti\n- tanpa invalidation", "Contoh perbaikan: \"bisa naik; batal bila close di bawah support\""]
      .map((t) => ({ kind: "FEEDBACK" as const, text: t, context_ids: [], evidence_refs: [] }));
    const r = applyDraft(checkWaiting, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "PARTIAL", sections }));
    expect(r.ok && [r.outcome.content.sections.length, r.outcome.content.follow_up, r.outcome.next.learning_state]).toEqual([3, null, "FEEDBACK"]);
  });
  it("not for Jelaskan saja or plain questions", () => {
    expect(text(checkWaiting, "EXPLAIN_DIRECTLY")).not.toContain(FORMAT);
    expect(text(INITIAL_STATE, "ASK", "apa itu RSI")).not.toContain(FORMAT);
  });
});

describe("D. deployment upload exclusions", () => {
  const rules = readFileSync(".vercelignore", "utf8").split("\n").map((l) => l.trim());
  it("local tool settings and Supabase CLI link state are excluded; earlier exclusions stay", () => {
    for (const r of [".claude", "supabase/.temp", ".env*", "docs", "tests", "e2e", ".scratch", "evals/runs", "evals/private", "fixtures/real"]) expect(rules).toContain(r);
  });
});

// D-90 (Smartin UAT fae29d65, ta2-p12): "Latihan berikutnya" intro said "area, bukan satu angka" and asked "angka atau area?";
// a hint gave the rule that maps the situation to the answer. Full prompts for every Practice entry; contracts unchanged.
describe("D-90 Practice design: apply the concept to a new situation; intro and hints never state the answering principle", () => {
  const DESIGN = "DESAIN SOAL: soal menguji penerapan konsep pada situasi baru, bukan mengulang definisi atau pernyataan yang baru ditulis.";
  const BAD = "Contoh yang salah: pengantar menulis 'support/resistance lebih tepat dipahami sebagai area, bukan satu angka' lalu soal bertanya 'angka pasti atau area?'";
  it.each([
    ["start, text", text(INITIAL_STATE, "PRACTICE", "support resistance")], ["start, image", image(INITIAL_STATE, "PRACTICE", "support resistance")],
    ["Coba soal serupa", text(practiceDone, "PRACTICE", PRACTICE_NEXT.similar)], ["Latihan berikutnya, text", text(practiceDone, "PRACTICE", PRACTICE_NEXT.next)],
    ["Latihan berikutnya, image", image(practiceDone, "PRACTICE", PRACTICE_NEXT.next)],
  ])("%s carries the design rule and the observed bad example", (_, sys) => {
    expect(sys).toContain(DESIGN);
    expect(sys).toContain(BAD);
    expect(sys).toContain("Prinsip atau aturan yang menjadi jawaban tidak boleh ditulis di pengantar, skenario maupun follow_up");
    expect(sys).toContain("Hindari pilihan biner yang jawabannya dapat disalin dari teks di atasnya.");
    expect(sys).toContain("bila ada kalimat di sections yang langsung menjawab follow_up, hapus kalimat itu");
  });
  it("Latihan berikutnya: the new aspect is applied, not explained then asked back", () =>
    expect(text(practiceDone, "PRACTICE", PRACTICE_NEXT.next)).toContain("aspek baru itu jangan dijelaskan lebih dulu lalu ditanyakan kembali; minta user menerapkannya pada situasi"));
  it("help before answering points at the situation; no rule that maps it to the answer; still HELP_WITH_PENDING, ungraded", () => {
    const sys = text(practiceWaiting, "ASK", "aku gatau turun mungkin");
    expect(sys).toContain("jangan menulis definisi atau aturan yang, digabung dengan situasi soal, langsung menghasilkan jawabannya");
    expect(allowedIntents(practiceWaiting, "ASK")).toContain("HELP_WITH_PENDING");
    const r = applyDraft(practiceWaiting, "ASK", draft({ turn_intent: "HELP_WITH_PENDING", follow_up: Q }));
    expect(r.ok && [r.outcome.content.assessment, r.outcome.next.pending?.mode]).toEqual([null, "PRACTICE"]);
  });
  it("not in Check, Guide or plain questions", () => {
    for (const sys of [text(INITIAL_STATE, "CHECK_ANALYSIS", "BTC pasti naik"), text(INITIAL_STATE, "GUIDE_ME", "support"), text(INITIAL_STATE, "ASK", "apa itu support")])
      expect(sys).not.toContain(DESIGN);
  });
});

// D-88 mode/upload audit (Production 71b785a7 image cause question, ba42a2e8 Check + "Jelaskan saja"). Prompt strings and backend
// rules only: this proves the instructions and the state machine, never that a real model follows them (needs an approved live run).
import { describe, expect, it } from "vitest";
import { ImageContext, ImageObservation } from "@/mentor/contracts/context";
import { INITIAL_STATE, type LearningState, type TutorDraft } from "@/mentor/contracts/turn";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";
import { buildImagePrompt, buildPrompt } from "@/mentor/core/compile";
import { allowedIntents, applyDraft, deterministicOutcome } from "@/mentor/core/state";
import { checkImageDraft } from "@/mentor/core/validate";
import type { Action } from "@/mentor/contracts/turn";

const waiting = (mode: "CHECK_ANALYSIS" | "PRACTICE" | "GUIDE"): LearningState => ({
  mode, learning_state: mode === "CHECK_ANALYSIS" ? "AWAITING_REASONING" : "AWAITING_ANSWER", suspended_pending: null,
  pending: { mode, question: "Dari chart BTC yang kamu lihat, apa satu pola struktur pasar yang tampak?", step: 1 },
});
const text = (state: LearningState, action: Action, message = "") =>
  buildPrompt({ state, action, message, prefs: DEFAULT_PREFERENCES, lessons: [], history: [] }).system;
const draft = (d: Partial<TutorDraft>): TutorDraft => ({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, annotation_proposals: [], uncertainties: [], evidence_refs: [],
  sections: [{ kind: "SUMMARY", text: "Contoh: …", context_ids: [], evidence_refs: [] }], ...d } as TutorDraft);

describe("Jelaskan saja on a waiting question answers it (ba42a2e8)", () => {
  it("no clarification while a question waits; clarification stays allowed without one", () => {
    expect(allowedIntents(waiting("CHECK_ANALYSIS"), "EXPLAIN_DIRECTLY")).toEqual(["NEW_QUESTION", "OUT_OF_SCOPE"]);
    expect(allowedIntents(INITIAL_STATE, "EXPLAIN_DIRECTLY")).toContain("NEEDS_CLARIFICATION");
  });
  it("a clarification draft is refused (it used to keep the Check question and withhold the answer)", () => {
    const r = applyDraft(waiting("CHECK_ANALYSIS"), "EXPLAIN_DIRECTLY", draft({ turn_intent: "NEEDS_CLARIFICATION", follow_up: "Apa pola yang kamu amati?" }));
    expect(r.ok).toBe(false);
    const ok = applyDraft(waiting("CHECK_ANALYSIS"), "EXPLAIN_DIRECTLY", draft({}));
    expect(ok.ok && ok.outcome.next.pending).toBeNull();
  });
  it("the prompt asks for a labelled example when the question needs the user's own analysis", () =>
    expect(text(waiting("CHECK_ANALYSIS"), "EXPLAIN_DIRECTLY")).toContain("Bila pending_question meminta pengamatan atau analisis user sendiri, jawab dengan satu contoh hipotetis berlabel contoh"));
});

describe("Check and Practice are concrete", () => {
  const CHECK = "PEMERIKSAAN ANALISIS: periksa tulisan user secara konkret: (1) klaim atau kesimpulannya";
  it("Check: the structured review applies to the Check action and to a reply to a waiting Check, not to Jelaskan saja", () => {
    expect(text(INITIAL_STATE, "CHECK_ANALYSIS", "BTC pasti naik karena RSI oversold")).toContain(CHECK);
    expect(text(waiting("CHECK_ANALYSIS"), "ASK", "analisa btc")).toContain(CHECK);
    expect(text(waiting("CHECK_ANALYSIS"), "ASK")).toContain("Bila pesan user bukan analisis (mis. meminta mentor yang menganalisis), jangan menilai (assessment null): gunakan HELP_WITH_PENDING");
    expect(text(waiting("CHECK_ANALYSIS"), "ASK")).toContain("kamu memeriksa logika penalarannya, bukan kebenaran pengamatannya pada chart");
    expect(text(waiting("CHECK_ANALYSIS"), "EXPLAIN_DIRECTLY")).not.toContain(CHECK);
    expect(text(INITIAL_STATE, "ASK", "apa itu RSI")).not.toContain(CHECK);
  });
  it("Practice: a self-contained question with a clear task; an answer gets reasons and a model answer, not word matching", () => {
    expect(text(INITIAL_STATE, "PRACTICE")).toContain("Soal harus bisa dijawab tanpa data lain");
    expect(text(INITIAL_STATE, "PRACTICE")).toContain("follow_up berisi satu tugas yang jelas: apa yang harus dijawab dan dalam bentuk apa");
    const answer = text(waiting("PRACTICE"), "ASK", "jawabannya A karena volumenya naik");
    expect(answer).toContain("JAWABAN PRACTICE: nilai jawaban terhadap tugas soal, bukan kemiripan kata.");
    expect(answer).toContain("satu contoh jawaban yang lebih baik secara singkat");
    expect(text(waiting("PRACTICE"), "EXPLAIN_DIRECTLY")).not.toContain("JAWABAN PRACTICE");
  });
  it("no chart-only Guide question without a chart (Guide asked about 'chart BTC yang kamu lihat')", () =>
    expect(text(INITIAL_STATE, "GUIDE_ME", "struktur pasar btc")).toContain("Tanpa chart atau gambar dalam DATA, jangan mengajukan pertanyaan yang hanya bisa dijawab dengan mengamati chart milik user"));
});

describe("sources: no news, no widget, cause questions split (Tesla/BTC cause question)", () => {
  it("text prompt: limitation said plainly, observation / guess / not verifiable, never invented, still in scope", () => {
    const sys = text(INITIAL_STATE, "ASK", "kenapa tesla turun jam 2 tanggal 24?");
    expect(sys).toContain("Mentor tidak punya akses berita, kalender ekonomi, data on-chain/order book, harga live atau sumber eksternal lain");
    expect(sys).toContain("tidak melihat widget chart TradingView di aplikasi");
    expect(sys).toContain("tetap dalam cakupan, bukan OUT_OF_SCOPE");
    expect(sys).toContain("(b) kemungkinan penyebab umum sebagai dugaan yang belum terverifikasi");
    expect(sys).toContain("Jangan mengarang berita, peristiwa atau angka");
    expect(sys).not.toContain("berita terkini");
  });
});

it("Explain Chart without a chart points to a screenshot and says the widget is not read", () =>
  expect(deterministicOutcome(INITIAL_STATE, "EXPLAIN_CHART").content.sections[0].text).toContain("Mentor tidak membaca widget TradingView; unggah screenshot chart"));

describe("image tutor: user-stated context is used, not asked again (71b785a7)", () => {
  const context = ImageContext.parse({ context_id: "ctx_img_00000000", snapshot_id: "00000000-0000-4000-8000-000000000001", source_type: "UPLOADED_IMAGE",
    symbol: null, timeframe: null, captured_at: "2026-10-27T03:46:04.732Z", market_time: null, timezone: null, data_status: "UNKNOWN" });
  // The Production reading: a falling chart, symbol/timeframe not read, observer asks for clarification, a time label read.
  const observation = ImageObservation.parse({ quality: "PARTIAL", symbol_label: null, timeframe_label: null, needs_clarification: true,
    uncertainties: ["Nama simbol di bagian atas terpotong, dan timeframe tidak terlihat."],
    observations: [{ id: "obs-1", region: null, description: "Rangkaian candle bergerak turun." }],
    readable_labels: [{ id: "lbl-1", kind: "TIME_AXIS", text: "22 Oct '26 01:00", region: null }] });
  const sys = buildImagePrompt({ state: INITIAL_STATE, action: "ASK", message: "kenapa harga bitcoin ini bisa turun jam 00:00 sampai 01:00?", prefs: DEFAULT_PREFERENCES,
    lessons: [], history: [], context, userClaimed: { symbol: null, timeframe: null }, observationId: "00000000-0000-4000-8000-000000000002", observation,
    confirmedLabelIds: [], resolutions: [], qualitative: true }).system;
  it("asset/time from the message is a user claim to use, never asked again; three kinds of time kept apart", () => {
    expect(sys).toContain("Informasi yang user tulis di pesan atau history (aset/symbol, timeframe, tanggal, jam, zona waktu) adalah klaim user");
    expect(sys).toContain("jangan memintanya lagi");
    expect(sys).toContain("Bedakan waktu yang user sebut, label waktu yang terbaca pada gambar");
    expect(sys).toContain("Tanyakan hanya bagian yang belum tersedia dan memang diperlukan untuk menjawab, atau bila klaim user bertentangan dengan label gambar.");
  });
  it("the observer's clarification request is not repeated once answered; no screenshot request for a cause question", () => {
    expect(sys).toContain("Bila informasi yang dibutuhkan sudah ditulis user di pesan atau history, atau pertanyaan yang sama sudah diajukan di history, jangan bertanya lagi");
    expect(sys).toContain("atau user menanyakan penyebab pergerakan (screenshot lain tidak mengungkap penyebab)");
  });
  it("the image tutor gets the same source limits; D-66 qualitative (no digits) rule unchanged", () => {
    expect(sys).toContain("Mentor tidak punya akses berita");
    expect(sys).toContain("MODE GAMBAR KUALITATIF: angka pada gambar ini hanya pembacaan");
  });
});

// Codex review of c6c453a: the help instruction names an intent the contract accepts in that exact state, and the state machine
// keeps the Check purpose and any suspended Guide; an image "Jelaskan saja" never asks back even when the observer wants to.
describe("non-analysis Check input: prompt intent ∈ allowed intents, ungraded, Guide stays suspended", () => {
  const guide = waiting("GUIDE");
  const named = (sys: string) => sys.match(/jangan menilai \(assessment null\): gunakan (\w+)/)?.[1];
  const ask = (d: Partial<TutorDraft>) => draft({ follow_up: "Tulis analisismu: apa yang kamu lihat dan kesimpulanmu?", ...d });

  it("explicit Check with a help request → NEEDS_CLARIFICATION (allowed), Check clarification step 0, Guide suspended", () => {
    const sys = text(guide, "CHECK_ANALYSIS", "analisa btc");
    expect(named(sys)).toBe("NEEDS_CLARIFICATION");
    expect(allowedIntents(guide, "CHECK_ANALYSIS")).toContain(named(sys));
    expect(allowedIntents(guide, "CHECK_ANALYSIS")).not.toContain("HELP_WITH_PENDING");
    expect(applyDraft(guide, "CHECK_ANALYSIS", ask({ turn_intent: "HELP_WITH_PENDING" })).ok).toBe(false); // what the old rule asked for
    const r = applyDraft(guide, "CHECK_ANALYSIS", ask({ turn_intent: "NEEDS_CLARIFICATION" }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.outcome.content.assessment).toBeNull();
    expect(r.outcome.next).toMatchObject({ mode: "CHECK_ANALYSIS", learning_state: "NEEDS_CONTEXT", pending: { mode: "CHECK_ANALYSIS", kind: "CLARIFICATION", step: 0 }, suspended_pending: guide.pending });
  });

  it("ASK after the Check clarification → still the Check contract; help keeps it, an analysis is graded, Guide stays suspended", () => {
    const r = applyDraft(guide, "CHECK_ANALYSIS", ask({ turn_intent: "NEEDS_CLARIFICATION" }));
    if (!r.ok) throw new Error(r.errors.join());
    const clar = r.outcome.next;
    const sys = text(clar, "ASK", "analisa btc dong");
    expect(named(sys)).toBe("NEEDS_CLARIFICATION");
    expect(allowedIntents(clar, "ASK")).toContain(named(sys));
    expect(applyDraft(clar, "ASK", ask({ turn_intent: "HELP_WITH_PENDING" })).ok).toBe(false);
    const again = applyDraft(clar, "ASK", ask({ turn_intent: "NEEDS_CLARIFICATION" }));
    expect(again.ok && again.outcome.next).toMatchObject({ pending: { kind: "CLARIFICATION", mode: "CHECK_ANALYSIS" }, suspended_pending: guide.pending });
    const graded = applyDraft(clar, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "PARTIAL" }));
    expect(graded.ok && graded.outcome.next).toMatchObject({ mode: "CHECK_ANALYSIS", learning_state: "FEEDBACK", pending: null, suspended_pending: guide.pending });
  });

  it("ASK reply to the waiting Check question → HELP_WITH_PENDING (allowed), ungraded, same Check question waiting", () => {
    const check = waiting("CHECK_ANALYSIS");
    const sys = text(check, "ASK", "analisa btc");
    expect(named(sys)).toBe("HELP_WITH_PENDING");
    expect(allowedIntents(check, "ASK")).toContain(named(sys));
    const r = applyDraft(check, "ASK", ask({ turn_intent: "HELP_WITH_PENDING" }));
    expect(r.ok && [r.outcome.content.assessment, r.outcome.next.mode, r.outcome.next.learning_state, r.outcome.next.pending?.mode])
      .toEqual([null, "CHECK_ANALYSIS", "AWAITING_REASONING", "CHECK_ANALYSIS"]);
  });
});

describe("image Jelaskan saja while the observer asks for clarification", () => {
  const context = ImageContext.parse({ context_id: "ctx_img_00000000", snapshot_id: "00000000-0000-4000-8000-000000000001", source_type: "UPLOADED_IMAGE",
    symbol: null, timeframe: null, captured_at: "2026-10-27T03:46:04.732Z", market_time: null, timezone: null, data_status: "UNKNOWN" });
  const observationId = "00000000-0000-4000-8000-000000000002";
  const observation = ImageObservation.parse({ quality: "PARTIAL", symbol_label: null, timeframe_label: null, needs_clarification: true,
    uncertainties: ["Gambar memuat beberapa panel chart utama."], observations: [{ id: "obs-1", region: null, description: "Candle pada panel kiri bergerak turun." }], readable_labels: [] });
  const sys = (state: LearningState, action: Action) => buildImagePrompt({ state, action, message: "", prefs: DEFAULT_PREFERENCES, lessons: [], history: [], context,
    userClaimed: { symbol: null, timeframe: null }, observationId, observation, confirmedLabelIds: [], resolutions: [], qualitative: true }).system;
  const check = (state: LearningState, action: Action, d: Partial<TutorDraft>) => checkImageDraft(JSON.stringify(draft({ uncertainties: ["Panel yang dimaksud belum jelas."],
    sections: [{ kind: "OBSERVATION", text: "Pada cuplikan, candle bergerak turun.", context_ids: [context.context_id], evidence_refs: ["img:obs-1"] }], ...d })),
    { state, action, lessonIds: [], context, observationId, observation, confirmedLabelIds: [], qualitative: true });
  const ASK_ONE = "ajukan tepat SATU pertanyaan klarifikasi";
  const NO_ASK = "tetapi giliran ini tidak boleh bertanya balik. Prioritas: jawab bagian yang dapat dijawab dari pembacaan gambar";

  it("with a waiting question: no clarification instruction; answer within the evidence, no panel merging, follow_up null", () => {
    const s = sys(waiting("CHECK_ANALYSIS"), "EXPLAIN_DIRECTLY");
    expect(s).not.toContain(ASK_ONE);
    expect(s).toContain(NO_ASK);
    expect(s).toContain("jangan mengarang pengamatan yang tidak ada di image_observation_untrusted");
    expect(s).toContain("jangan menganalisis, membandingkan atau menggabungkan panel; jelaskan di uncertainties bahwa panel yang dimaksud belum jelas");
  });
  it("the image validator agrees: a clarification is refused, an answer clears the waiting question", () => {
    expect(check(waiting("CHECK_ANALYSIS"), "EXPLAIN_DIRECTLY", { turn_intent: "NEEDS_CLARIFICATION", follow_up: "Panel mana yang dimaksud?" }).ok).toBe(false);
    const r = check(waiting("CHECK_ANALYSIS"), "EXPLAIN_DIRECTLY", {});
    expect(r.ok && [r.outcome.next.mode, r.outcome.next.pending]).toEqual(["QUESTION", null]);
  });
  it("where a clarification is allowed (ASK without a waiting question) the observer's one question stays", () => {
    expect(sys(INITIAL_STATE, "ASK")).toContain(ASK_ONE);
    expect(sys(INITIAL_STATE, "ASK")).not.toContain(NO_ASK);
    expect(check(INITIAL_STATE, "ASK", { turn_intent: "NEEDS_CLARIFICATION", follow_up: "Panel mana yang dimaksud?" }).ok).toBe(true);
  });
});

// Review of 5b0f761: the shared clarification-reply rule said "start MODE SAAT INI … NEW_QUESTION", an intent the Check contract
// refuses. Full text and image prompts for an ASK after a Check clarification; Guide/Practice keep their NEW_QUESTION start.
describe("ASK after a Check clarification: full prompts name only Check intents; Guide/Practice keep their start", () => {
  const guide = waiting("GUIDE");
  const clarifying = (mode: "CHECK_ANALYSIS" | "GUIDE" | "PRACTICE"): LearningState => ({ mode, learning_state: "NEEDS_CONTEXT", suspended_pending: guide.pending,
    pending: { mode, kind: "CLARIFICATION", step: 0, question: "Tulis analisismu: apa yang kamu lihat dan kesimpulanmu?" } });
  const check = clarifying("CHECK_ANALYSIS");
  const SHARED_START = "mulai MODE SAAT INI dengan topik itu (NEW_QUESTION";
  const context = ImageContext.parse({ context_id: "ctx_img_00000000", snapshot_id: "00000000-0000-4000-8000-000000000001", source_type: "UPLOADED_IMAGE",
    symbol: null, timeframe: null, captured_at: "2026-10-27T03:46:04.732Z", market_time: null, timezone: null, data_status: "UNKNOWN" });
  const observationId = "00000000-0000-4000-8000-000000000002";
  const observation = ImageObservation.parse({ quality: "CLEAR", symbol_label: null, timeframe_label: null, needs_clarification: false, uncertainties: [],
    observations: [{ id: "obs-1", region: null, description: "Candle bergerak turun." }], readable_labels: [] });
  const image = (state: LearningState, message: string) => buildImagePrompt({ state, action: "ASK", message, prefs: DEFAULT_PREFERENCES, lessons: [], history: [], context,
    userClaimed: { symbol: null, timeframe: null }, observationId, observation, confirmedLabelIds: [], resolutions: [], qualitative: true }).system;
  const imageDraft = (d: Partial<TutorDraft>) => checkImageDraft(JSON.stringify(draft({ sections: [{ kind: "FEEDBACK", text: "Klaim turunnya sudah sesuai cuplikan, tetapi kata pasti berlebihan.",
    context_ids: [context.context_id], evidence_refs: ["img:obs-1"] }], ...d })), { state: check, action: "ASK", lessonIds: [], context, observationId, observation, confirmedLabelIds: [], qualitative: true });

  it.each([["analisis nyata", "BTC pasti turun terus karena candle merah panjang"], ["permintaan bantuan", "analisa btc dong"]])("text + image prompt, %s: Check reply rule, no shared NEW_QUESTION start", (_, msg) => {
    for (const sys of [text(check, "ASK", msg), image(check, msg)]) {
      expect(sys).not.toContain(SHARED_START);
      expect(sys).toContain("BALASAN KLARIFIKASI CHECK");
      expect(sys).toContain("NEW_QUESTION tidak berlaku di sini");
      expect(sys).toContain("nilai sebagai ANSWER_TO_PENDING dengan assessment mengikuti PEMERIKSAAN ANALISIS");
      expect(sys).toContain("gunakan NEEDS_CLARIFICATION tanpa assessment");
    }
    expect(allowedIntents(check, "ASK")).toEqual(["ANSWER_TO_PENDING", "OUT_OF_SCOPE", "NEEDS_CLARIFICATION"]);
  });
  it("text transitions: analysis graded → FEEDBACK; help → Check clarification; NEW_QUESTION refused; Guide stays suspended", () => {
    const graded = applyDraft(check, "ASK", draft({ turn_intent: "ANSWER_TO_PENDING", assessment: "PARTIAL" }));
    expect(graded.ok && [graded.outcome.content.assessment, graded.outcome.next]).toEqual(["PARTIAL", { mode: "CHECK_ANALYSIS", learning_state: "FEEDBACK", pending: null, suspended_pending: guide.pending }]);
    const help = applyDraft(check, "ASK", draft({ turn_intent: "NEEDS_CLARIFICATION", follow_up: "Tulis analisismu: apa yang kamu lihat?" }));
    expect(help.ok && [help.outcome.content.assessment, help.outcome.next.pending?.kind, help.outcome.next.pending?.mode, help.outcome.next.suspended_pending])
      .toEqual([null, "CLARIFICATION", "CHECK_ANALYSIS", guide.pending]);
    expect(applyDraft(check, "ASK", draft({ turn_intent: "NEW_QUESTION" })).ok).toBe(false);
  });
  it("image validator agrees: analysis graded, help ungraded, NEW_QUESTION refused", () => {
    const graded = imageDraft({ turn_intent: "ANSWER_TO_PENDING", assessment: "PARTIAL" });
    expect(graded.ok && [graded.outcome.next.learning_state, graded.outcome.next.suspended_pending]).toEqual(["FEEDBACK", guide.pending]);
    const help = imageDraft({ turn_intent: "NEEDS_CLARIFICATION", follow_up: "Tulis analisismu: apa yang kamu lihat?" });
    expect(help.ok && [help.outcome.content.assessment, help.outcome.next.pending?.kind]).toEqual([null, "CLARIFICATION"]);
    expect(imageDraft({ turn_intent: "NEW_QUESTION" }).ok).toBe(false);
  });
  it.each(["GUIDE", "PRACTICE"] as const)("control %s: the shared rule still starts the mode with NEW_QUESTION, which its contract accepts", (mode) => {
    const st = clarifying(mode);
    expect(text(st, "ASK", "support resistance")).toContain(SHARED_START);
    expect(text(st, "ASK", "support resistance")).not.toContain("BALASAN KLARIFIKASI CHECK");
    expect(allowedIntents(st, "ASK")).toContain("NEW_QUESTION");
    const r = applyDraft(st, "ASK", draft({ turn_intent: "NEW_QUESTION", follow_up: "Apa beda support dan resistance?" }));
    expect(r.ok && [r.outcome.next.mode, r.outcome.next.pending?.step]).toEqual([mode, 1]);
  });
});

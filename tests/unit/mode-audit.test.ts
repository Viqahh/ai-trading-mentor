// D-88 mode/upload audit (Production 71b785a7 image cause question, ba42a2e8 Check + "Jelaskan saja"). Prompt strings and backend
// rules only: this proves the instructions and the state machine, never that a real model follows them (needs an approved live run).
import { describe, expect, it } from "vitest";
import { ImageContext, ImageObservation } from "@/mentor/contracts/context";
import { INITIAL_STATE, type LearningState, type TutorDraft } from "@/mentor/contracts/turn";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";
import { buildImagePrompt, buildPrompt } from "@/mentor/core/compile";
import { allowedIntents, applyDraft, deterministicOutcome } from "@/mentor/core/state";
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
    expect(text(waiting("CHECK_ANALYSIS"), "ASK")).toContain("Bila pesan user bukan analisis (mis. meminta mentor yang menganalisis), itu HELP_WITH_PENDING");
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

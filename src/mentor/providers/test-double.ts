import { ProviderError, type Provider } from "./gemini";
import type { TutorDraft } from "../contracts/turn";

// A finite demo sequence, not a curriculum or an assessment of the user's ability.
const GUIDE_QUESTIONS = [
  "Menurutmu, apa bedanya wick dan close?",
  "Langkah berikutnya: kapan breakout perlu ditinjau ulang?",
  "Mengapa satu candle close belum menjamin harga akan terus bergerak searah?",
  "Bukti tambahan apa yang ingin kamu periksa sebelum menarik kesimpulan?",
  "Bagaimana kamu membatasi risiko jika interpretasimu ternyata salah?",
];

// Deterministic provider for automated tests (MENTOR_TEST_PROVIDER=1, non-production only).
// It proves app mechanics, not mentor quality. Markers in the user message force failures.
// TA3 observer double: a fixed clear chart reading; the requested model is reported back (no MODEL_MISMATCH). Like the real
// T3-CLEAR output, the description carries unlabelled price estimates (D-61 audit) that must never be shown as evidence.
const TEST_OBSERVATION = {
  quality: "CLEAR", symbol_label: "lbl-1", timeframe_label: "lbl-2",
  observations: [{ id: "obs-1", description: "[TEST PROVIDER] Candle terakhir lebih tinggi dari candle sebelumnya, naik dari sekitar 64,100 ke sekitar 64,300.", region: null }],
  readable_labels: [
    { id: "lbl-1", text: "BTCUSDT", kind: "SYMBOL", region: null },
    { id: "lbl-2", text: "1h", kind: "TIMEFRAME", region: null },
    { id: "lbl-3", text: "64,250.5", kind: "PRICE_AXIS", region: null },
  ],
  uncertainties: [], needs_clarification: false,
};
const diagFor = (model: string) => ({ model, interaction_status: "completed", http_status: 200, error_codes: null, input_tokens: null,
  output_tokens: null, thought_tokens: null, output_present: true, continuation_token_present: false });

// D-89: Check feedback in the labelled FEEDBACK sections the prompt asks for (the app renders them as headings and a list);
// a Practice continuation follows the rule the compiled prompt carries, proving the button's choice reaches the prompt.
const CHECK_FEEDBACK: TutorDraft["sections"] = [
  { kind: "FEEDBACK", text: "Yang tepat: [TEST PROVIDER] kamu menyebut level dan kondisi pembatalan.", context_ids: [], evidence_refs: [] },
  { kind: "FEEDBACK", text: "Yang perlu diperbaiki:\n- kata 'pasti' terlalu kuat\n- bukti pantulan belum disebut", context_ids: [], evidence_refs: [] },
  { kind: "FEEDBACK", text: "Contoh perbaikan: \"Harga di atas support bisa memantul; ide ini batal bila close di bawah support.\"", context_ids: [], evidence_refs: [] },
];
const PRACTICE_QUESTION = (system: string) => system.includes("PILIHAN LATIHAN (Coba soal serupa)")
  ? "Soal serupa: jika close kembali di atas area setelah breakdown, apa artinya untuk ide breakdown?"
  : system.includes("PILIHAN LATIHAN (Latihan berikutnya)")
    ? "Latihan berikutnya: mengapa satu candle close belum cukup sebagai konfirmasi?"
    : "Jika close kembali di bawah area, apa artinya untuk ide breakout?";

export const testDoubleProvider: Provider = async ({ input, system, timeoutMs, image, model }) => {
  if (image) return { text: JSON.stringify(TEST_OBSERVATION), inputTokens: null, outputTokens: 50, diag: diagFor(model) };
  const isRepair = input.includes("\n\nOUTPUT SEBELUMNYA TIDAK VALID");
  const { DATA } = JSON.parse(input.split("\n\nOUTPUT SEBELUMNYA")[0]);
  const msg: string = DATA.user_message ?? "";
  if (msg.includes("[timeout]")) {
    await new Promise((r) => setTimeout(r, Math.min(timeoutMs, 50)));
    throw new ProviderError("PROVIDER_DEADLINE", "test double timeout");
  }
  if (msg.includes("[slow]")) await new Promise((r) => setTimeout(r, 1500));
  if (msg.includes("[very-slow]")) await new Promise((r) => setTimeout(r, 5000)); // still PENDING after a page reload

  const section = (text: string): TutorDraft["sections"] => [{ kind: "SUMMARY", text: `[TEST PROVIDER] ${text}`, context_ids: [], evidence_refs: [] }];
  const draft = (turn_intent: TutorDraft["turn_intent"], text: string, follow_up: string | null = null, assessment: TutorDraft["assessment"] = null): TutorDraft => ({
    turn_intent,
    assessment,
    sections: section(text),
    follow_up,
    evidence_refs: msg.includes("[badref]") ? ["lesson-yang-tidak-ada"] : [],
    annotation_proposals: [],
    uncertainties: [],
  });
  const out = (d: ReturnType<typeof draft>) => {
    // no unproven numbers; the summary follows what was actually confirmed (UAT 12 Oct: it used to deny a sent confirmation)
    if (DATA.image) d.sections[0].text = DATA.image.confirmed_labels.length
      ? "[TEST PROVIDER] Penjelasan memakai label gambar yang kamu konfirmasi; label lain belum dikonfirmasi."
      : "[TEST PROVIDER] Penjelasan berdasarkan pembacaan gambar upload; label belum dikonfirmasi.";
    if (DATA.image && d.turn_intent !== "OUT_OF_SCOPE" && d.turn_intent !== "NEEDS_CLARIFICATION") {
      const ref = DATA.image.image_observation_untrusted.observations[0]?.evidence_ref;
      const confirmed: string[] = DATA.image.confirmed_labels.map((l: { evidence_ref: string }) => l.evidence_ref);
      if (ref) d.sections.push({ kind: "OBSERVATION", text: confirmed.length ? "[TEST PROVIDER] Pembacaan gambar memakai label yang kamu konfirmasi." : "[TEST PROVIDER] Pembacaan gambar: candle terakhir lebih tinggi.",
        context_ids: [DATA.image.context.context_id], evidence_refs: [ref, ...confirmed].slice(0, 5) });
    }
    if (DATA.snapshot && d.turn_intent !== "OUT_OF_SCOPE" && d.turn_intent !== "NEEDS_CLARIFICATION") {
      const s = DATA.snapshot;
      const c = s.candles.find((c: { time: string }) => c.time.includes("T10:00:00"));
      const close = `ohlc:${s.context.snapshot_id}:${c.candle_id}:close`;
      const level = `level:${s.context.snapshot_id}:reference-08-open`;
      d.sections.push({ kind: "OBSERVATION", text: `[TEST PROVIDER] Candle 10:00 UTC memiliki close ${c.close} di bawah reference pendidikan ${s.user_annotations[0].price}.`,
        context_ids: [s.context.context_id], evidence_refs: [close, level] });
      d.evidence_refs = [close, level];
      Object.assign(d, { annotation_proposals: [{ evidence_ref: close, label: "Close candle 10:00 UTC" }],
        uncertainties: ["Execution ratio historis satu pool; fee/slippage dan kelengkapan log membatasi interpretasi. RSI/ATR tidak tersedia."] });
    }
    return { text: JSON.stringify(d), inputTokens: input.length, outputTokens: 50 };
  };

  if (msg.includes("[invalid]") || (msg.includes("[invalid-once]") && !isRepair)) return out(draft("NEW_QUESTION", "x", "satu? dua?"));
  if (/resep|masak/i.test(msg)) return out(draft("OUT_OF_SCOPE", "Itu di luar topik belajar trading. Mau belajar konsep apa?"));

  if (msg.includes("[clarify]")) return out(draft("NEEDS_CLARIFICATION", "Aku perlu tahu dulu topiknya.", "Topik apa yang ingin kamu pelajari?"));
  // A reply to a clarification continues the requested mode.
  const action = DATA.pending_kind === "CLARIFICATION" ? { GUIDE: "GUIDE_ME", PRACTICE: "PRACTICE", CHECK_ANALYSIS: "CHECK_ANALYSIS" }[DATA.pending_mode as string] : DATA.action;
  switch (action) {
    case "GUIDE_ME":
      return out(draft("NEW_QUESTION", "Kita mulai panduan tentang candle close. Ini demo lima pertanyaan; feedback tetap, bukan penilaian AI atas jawabanmu.", GUIDE_QUESTIONS[0]));
    case "PRACTICE":
      return out(draft("NEW_QUESTION", "Latihan singkat.", PRACTICE_QUESTION(system)));
    case "CHECK_ANALYSIS":
      return out({ ...draft("ANSWER_TO_PENDING", "", null, "PARTIAL"), sections: structuredClone(CHECK_FEEDBACK) });
    case "EXPLAIN_DIRECTLY":
      return out(draft("NEW_QUESTION", "Penjelasan langsung: close adalah harga terakhir periode candle."));
    case "EXPLAIN_CHART":
      return out(draft("NEW_QUESTION", "Chart WETH/USDC historis satu pool Uniswap V2. Reference adalah pembanding pendidikan, bukan signal atau support/resistance approved."));
  }
  // ASK
  if (DATA.pending_question && !msg.toLowerCase().startsWith("pertanyaan lain")) {
    if (DATA.pending_mode === "GUIDE") {
      // Repeated text remains an explicit regression fixture, never the default preview.
      if (msg.includes("[repeat-question]") && !msg.includes("[last]"))
        return out(draft("ANSWER_TO_PENDING", "Feedback simulasi; bukan penilaian isi jawabanmu.", GUIDE_QUESTIONS[1], "CORRECT"));
      const current = GUIDE_QUESTIONS.indexOf(DATA.pending_question);
      const next = msg.includes("[last]") || current < 0 ? null : GUIDE_QUESTIONS[current + 1] ?? null;
      return out(draft("ANSWER_TO_PENDING", next
        ? "Feedback simulasi; bukan penilaian isi jawabanmu. Kita lanjutkan ke pertanyaan demo berikutnya."
        : "Panduan demo selesai: bedakan wick dan close, tinjau invalidation, periksa bukti tambahan, dan batasi risiko. Ini ringkasan simulasi, bukan bukti penguasaan materi.", next, "CORRECT")); // D-78: only CORRECT advances
    }
    if (DATA.pending_mode === "CHECK_ANALYSIS") return out({ ...draft("ANSWER_TO_PENDING", "", null, "PARTIAL"), sections: structuredClone(CHECK_FEEDBACK) });
    return out(
      draft("ANSWER_TO_PENDING", "Jawabanmu sebagian tepat.", null, "PARTIAL"),
    );
  }
  // [long]: a long answer (~360 words, under the 600-word limit) for layout/scroll checks.
  if (msg.includes("[long]"))
    return out(draft("NEW_QUESTION", `${Array.from({ length: 30 }, (_, i) => `Paragraf ${i + 1}: leverage memperbesar hasil dan risiko.`).join(" ")} AKHIR JAWABAN PANJANG.`));
  return out(draft("NEW_QUESTION", `Penjelasan konsep untuk: ${msg.slice(0, 80)}`));
};

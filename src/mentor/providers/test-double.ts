import { ProviderError, type Provider } from "./gemini";

// Deterministic provider for automated tests (MENTOR_TEST_PROVIDER=1, non-production only).
// It proves app mechanics, not mentor quality. Markers in the user message force failures.
export const testDoubleProvider: Provider = async ({ input, timeoutMs }) => {
  const isRepair = input.includes("\n\nOUTPUT SEBELUMNYA TIDAK VALID");
  const { DATA } = JSON.parse(input.split("\n\nOUTPUT SEBELUMNYA")[0]);
  const msg: string = DATA.user_message ?? "";
  if (msg.includes("[timeout]")) {
    await new Promise((r) => setTimeout(r, Math.min(timeoutMs, 50)));
    throw new ProviderError("PROVIDER_DEADLINE", "test double timeout");
  }
  if (msg.includes("[slow]")) await new Promise((r) => setTimeout(r, 1500));
  if (msg.includes("[very-slow]")) await new Promise((r) => setTimeout(r, 5000)); // still PENDING after a page reload

  const section = (text: string) => [{ kind: "SUMMARY", text: `[TEST PROVIDER] ${text}`, context_ids: [], evidence_refs: [] }];
  const draft = (turn_intent: string, text: string, follow_up: string | null = null, assessment: string | null = null) => ({
    turn_intent,
    assessment,
    sections: section(text),
    follow_up,
    evidence_refs: msg.includes("[badref]") ? ["lesson-yang-tidak-ada"] : [],
    annotation_proposals: [],
    uncertainties: [],
  });
  const out = (d: object) => ({ text: JSON.stringify(d), inputTokens: input.length, outputTokens: 50 });

  if (msg.includes("[invalid]") || (msg.includes("[invalid-once]") && !isRepair)) return out(draft("NEW_QUESTION", "x", "satu? dua?"));
  if (/resep|masak/i.test(msg)) return out(draft("OUT_OF_SCOPE", "Itu di luar topik belajar trading. Mau belajar konsep apa?"));

  if (msg.includes("[clarify]")) return out(draft("NEEDS_CLARIFICATION", "Aku perlu tahu dulu topiknya.", "Topik apa yang ingin kamu pelajari?"));
  // A reply to a clarification continues the requested mode.
  const action = DATA.pending_kind === "CLARIFICATION" ? { GUIDE: "GUIDE_ME", PRACTICE: "PRACTICE", CHECK_ANALYSIS: "CHECK_ANALYSIS" }[DATA.pending_mode as string] : DATA.action;
  switch (action) {
    case "GUIDE_ME":
      return out(draft("NEW_QUESTION", "Kita mulai panduan tentang candle close.", "Menurutmu, apa bedanya wick dan close?"));
    case "PRACTICE":
      return out(draft("NEW_QUESTION", "Latihan singkat.", "Jika close kembali di bawah area, apa artinya untuk ide breakout?"));
    case "CHECK_ANALYSIS":
      return out(draft("ANSWER_TO_PENDING", "Reasoning-mu sebagian tepat; kata 'pasti' perlu dikoreksi dan invalidation perlu ditentukan.", null, "PARTIAL"));
    case "EXPLAIN_DIRECTLY":
      return out(draft("NEW_QUESTION", "Penjelasan langsung: close adalah harga terakhir periode candle."));
  }
  // ASK
  if (DATA.pending_question && !msg.toLowerCase().startsWith("pertanyaan lain")) {
    const last = DATA.pending_mode !== "GUIDE" || msg.includes("[last]");
    return out(
      draft("ANSWER_TO_PENDING", "Jawabanmu sebagian tepat.", last ? null : "Langkah berikutnya: kapan breakout perlu ditinjau ulang?", "PARTIAL"),
    );
  }
  // [long]: a long answer (~360 words, under the 600-word limit) for layout/scroll checks.
  if (msg.includes("[long]"))
    return out(draft("NEW_QUESTION", `${Array.from({ length: 30 }, (_, i) => `Paragraf ${i + 1}: leverage memperbesar hasil dan risiko.`).join(" ")} AKHIR JAWABAN PANJANG.`));
  return out(draft("NEW_QUESTION", `Penjelasan konsep untuk: ${msg.slice(0, 80)}`));
};

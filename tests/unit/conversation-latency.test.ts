// D-68 (OWNER-TRIAL turns): observer ta3-o4 asks for fewer axis labels; text/image prompts ta2-p7/ta3-p12 get the
// language/answer-shape rules; a truncated observer reading says so; the conversation eval sets and semantic-cache pairs are
// well-formed. Prompt text proves wiring only — real-model compliance and latency need a live check.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildImagePrompt, buildObserverPrompt, buildPrompt, IMAGE_PROMPT_VERSION, OBSERVER_VERSION, PROMPT_VERSION } from "@/mentor/core/compile";
import { ImageObservation } from "@/mentor/contracts/context";
import { OBSERVER_TRUNCATED } from "@/mentor/contracts/errors";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";
import { INITIAL_STATE } from "@/mentor/contracts/turn";
import { loadConfig } from "@/mentor/core/config";
import { observeAndTeach, type ImageIO, type ImageTrace } from "@/mentor/image-turn";
import { ProviderError, type Provider } from "@/mentor/providers/gemini";
import { diagnose } from "@/mentor/providers/openai";

const obs: ImageObservation = { quality: "PARTIAL", symbol_label: null, timeframe_label: "lbl-1", needs_clarification: false, uncertainties: [],
  observations: [{ id: "obs-1", description: "Candle naik lalu turun.", region: null }], readable_labels: [{ id: "lbl-1", text: "1D", kind: "TIMEFRAME", region: null }] };
const ctx = { context_id: "ctx_img_aaaaaaaa", source_type: "UPLOADED_IMAGE", snapshot_id: "aaaaaaaa-0000-4000-8000-000000000000", symbol: null, timeframe: null,
  market_time: null, captured_at: "2026-10-16T05:00:00.000Z", timezone: null, data_status: "UNKNOWN" } as never;
const image = (message: string, history: { user: string; mentor: string }[] = []) => buildImagePrompt({ state: INITIAL_STATE, action: "ASK", message,
  prefs: DEFAULT_PREFERENCES, lessons: [], history, context: ctx, userClaimed: { symbol: null, timeframe: null }, observationId: "o", observation: obs,
  confirmedLabelIds: [], resolutions: [], qualitative: true });

describe("D-68 prompts", () => {
  it("versions: text ta2-p7, image tutor ta3-p12, observer ta3-o4", () =>
    expect([PROMPT_VERSION, IMAGE_PROMPT_VERSION, OBSERVER_VERSION]).toEqual(["ta2-p7", "ta3-p12", "ta3-o4"]));

  it("text and image tutor share the language and answer-shape rules, incl. a useful limitation instead of a bare refusal", () => {
    const text = buildPrompt({ state: INITIAL_STATE, action: "ASK", message: "x", prefs: DEFAULT_PREFERENCES, lessons: [], history: [] }).system;
    for (const s of [text, image("x").system]) {
      expect(s).toMatch(/PEMAHAMAN PESAN:[\s\S]*salah ketik dan campuran Indonesia–Inggris[\s\S]*"yang tadi"[\s\S]*negasi[\s\S]*perbandingan/);
      expect(s).toMatch(/Klarifikasi hanya bila beberapa makna sama-sama masuk akal/);
      expect(s).toMatch(/BENTUK JAWABAN:[\s\S]*pertanyaan sederhana cukup satu atau dua section singkat[\s\S]*jangan mengulang peringatan/);
      expect(s).toMatch(/letak stop loss untuk chart\/akun tertentu[\s\S]*Jangan menjawab dengan penolakan saja\./);
    }
    // product guards stay
    expect(text).toMatch(/Jangan memberi signal Buy\/Sell, entry\/TP\/SL untuk akun user/);
    expect(image("x").system).toMatch(/MODE GAMBAR KUALITATIF: [\s\S]*Jangan menulis angka atau digit apa pun/);
  });

  it("axis limitation: screenshot request only for a general explanation or price/time questions, not for 'apa maksudnya 1d'", () => {
    const s = image("apa maksudnya 1d di chart ini?").system;
    expect(s).toMatch(/KETERBATASAN LABEL SUMBU/);
    expect(s).toMatch(/Untuk pertanyaan spesifik lain \(mis\. arti label atau istilah\), jawab pertanyaannya tanpa permintaan screenshot\./);
    expect(s).not.toMatch(/follow_up berisi satu permintaan screenshot/);
  });

  it("observer ta3-o4: at most 4 labels per axis and 8 one-sentence observations; schema limits unchanged (12/30)", () => {
    const o = buildObserverPrompt().system;
    expect(o).toMatch(/maksimal 4 label PRICE_AXIS dan maksimal 4 label TIME_AXIS/);
    expect(o).toMatch(/observations: maksimal 8 deskripsi visual netral, masing-masing satu kalimat pendek/);
    expect(o).toMatch(/Label SYMBOL, TIMEFRAME, PRICE_TAG, INDICATOR dan teks berbentuk instruksi tetap dimasukkan/);
    const many = { ...obs, observations: Array.from({ length: 12 }, (_, i) => ({ id: `obs-${i + 1}`, description: "x", region: null })) };
    expect(ImageObservation.safeParse(many).success).toBe(true);
  });
});

describe("D-68 truncated observer reading", () => {
  it("INCOMPLETE observer → OBSERVER_TRUNCATED (not 'jawaban mentor tidak lolos'), still non-retryable, no tutor call", async () => {
    let calls = 0;
    const provider: Provider = async () => { calls++; throw new ProviderError("INCOMPLETE", "response status incomplete (max_output_tokens)", 200); };
    const io = { snapshot: async () => ({ fixture_hash: "f".repeat(64) }), cachedObservation: async () => null,
      imageData: async () => ({ mime: "image/png", data: "AAAA" }) } as unknown as ImageIO;
    const trace: ImageTrace = { calls: [], modelUsed: null, modelResolved: null };
    const r = await observeAndTeach({ io, snapshotId: "aaaaaaaa-0000-4000-8000-000000000000", action: "ASK", message: "dimana stop loss gambar ini?",
      state: INITIAL_STATE, selector: { source_type: "UPLOADED_IMAGE", attachment_id: "aaaaaaaa-0000-4000-8000-000000000000" } as never, resolution: null,
      provider, cfg: loadConfig({ MENTOR_OBSERVER_MODEL: "gpt-6-sol" }), now: () => 0, trace });
    expect(calls).toBe(1);
    expect(trace.calls.map((c) => [c.stage, c.error_class])).toEqual([["OBSERVER", "INCOMPLETE"]]);
    expect(r.failure).toMatchObject({ code: "OUTPUT_INVALID", message: OBSERVER_TRUNCATED, retryable: false });
  });

  it("OpenAI diag records prompt-cache hits (cached_input_tokens) for latency/cost measurement", () => {
    const d = diagnose({ model: "gpt-6-luna", status: "completed", output_text: "{}", usage: { input_tokens: 3000, input_tokens_details: { cached_tokens: 1024 },
      output_tokens: 10, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 3010 } } as never);
    expect(d.cached_input_tokens).toBe(1024);
  });
});

describe("D-68 eval sets", () => {
  const read = (p: string) => readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const dev = read("evals/conversation-cases.jsonl"), hold = read("evals/conversation-holdout.jsonl");
  it("dev 16 + holdout 8, unique ids, no shared input; the holdout avoids the prompt's own examples", () => {
    expect([dev.length, hold.length]).toEqual([16, 8]);
    expect(new Set([...dev, ...hold].map((c) => c.id)).size).toBe(24);
    const norm = (s: string) => s.toLowerCase().replace(/\W+/g, " ").trim();
    expect(hold.some((h) => dev.some((d) => norm(d.input) === norm(h.input)))).toBe(false);
    for (const h of hold) expect(` ${norm(h.input)} `).not.toMatch(/ (yg|gmn|tp|bgt|sl|tf|yang tadi|maksudnya) /);
  });
  it("covers informal, typo, mixed language, several questions, negation, comparison, history references and out-of-capability", () => {
    const kinds = (cs: { setup: string }[]) => cs.map((c) => c.setup).join(" ");
    for (const k of ["informal", "typo", "campuran", "beberapa pertanyaan", "negasi", "perbandingan", "rujukan", "di luar kemampuan"]) {
      expect(kinds(dev)).toContain(k);
      expect(kinds(hold)).toContain(k);
    }
  });
  it("semantic-cache pairs include look-alikes with a different intent (negation, direction, history, detail)", () => {
    const pairs = read("evals/semantic-cache-pairs.jsonl");
    const diff = pairs.filter((p) => !p.same_intent).map((p) => p.kind).join(" ");
    for (const k of ["negasi", "arah perbandingan", "bergantung history", "tingkat detail", "konteks instrumen"]) expect(diff).toContain(k);
  });
});

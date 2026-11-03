// D-68 (OWNER-TRIAL turns): observer ta3-o4 asks for fewer axis labels; text/image prompts ta2-p7/ta3-p12 get the
// language/answer-shape rules; a truncated observer reading says so; the conversation eval sets and semantic-cache pairs are
// well-formed. Prompt text proves wiring only — real-model compliance and latency need a live check.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildImagePrompt, buildObserverPrompt, buildPrompt, IMAGE_PROMPT_VERSION, OBSERVER_VERSION, PROMPT_VERSION } from "@/mentor/core/compile";
import { ImageObservation } from "@/mentor/contracts/context";
import { OBSERVER_INCOMPLETE, OBSERVER_TRUNCATED } from "@/mentor/contracts/errors";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";
import { INITIAL_STATE } from "@/mentor/contracts/turn";
import { loadConfig } from "@/mentor/core/config";
import { observationMatches, observerConfig, observeAndTeach, type ImageIO, type ImageTrace } from "@/mentor/image-turn";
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
  it("versions: text ta2-p8, image tutor ta3-p13, observer ta3-o4", () =>
    expect([PROMPT_VERSION, IMAGE_PROMPT_VERSION, OBSERVER_VERSION]).toEqual(["ta2-p14", "ta3-p19", "ta3-o4"]));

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

describe("D-68 incomplete observer reading (review F2: the cause is the provider's reason, never a guess)", () => {
  const run = async (reason: string | null) => {
    let calls = 0;
    const diag = { model: "gpt-6-sol", interaction_status: "incomplete", http_status: 200, error_codes: null, input_tokens: 3520, output_tokens: 2000,
      thought_tokens: 69, output_present: true, continuation_token_present: null, incomplete_reason: reason };
    const provider: Provider = async () => { calls++; throw new ProviderError("INCOMPLETE", `response status incomplete${reason ? ` (${reason})` : ""}`, 200, diag); };
    const io = { snapshot: async () => ({ fixture_hash: "f".repeat(64) }), cachedObservation: async () => null,
      imageData: async () => ({ mime: "image/png", data: "AAAA" }) } as unknown as ImageIO;
    const trace: ImageTrace = { calls: [], modelUsed: null, modelResolved: null };
    const r = await observeAndTeach({ io, snapshotId: "aaaaaaaa-0000-4000-8000-000000000000", action: "ASK", message: "dimana stop loss gambar ini?",
      state: INITIAL_STATE, selector: { source_type: "UPLOADED_IMAGE", attachment_id: "aaaaaaaa-0000-4000-8000-000000000000" } as never, resolution: null,
      provider, cfg: loadConfig({ MENTOR_OBSERVER_MODEL: "gpt-6-sol" }), now: () => 0, trace });
    expect(calls).toBe(1); // fail-closed: no repair, no tutor
    expect(trace.calls.map((c) => [c.stage, c.error_class])).toEqual([["OBSERVER", "INCOMPLETE"]]);
    return r.failure;
  };
  it("max_output_tokens → OBSERVER_TRUNCATED (not 'jawaban mentor tidak lolos'), still non-retryable", async () =>
    expect(await run("max_output_tokens")).toMatchObject({ code: "OUTPUT_INVALID", message: OBSERVER_TRUNCATED, retryable: false }));
  it.each(["content_filter", null])("reason %s → neutral OBSERVER_INCOMPLETE, never 'terlalu banyak teks'", async (reason) => {
    const f = await run(reason);
    expect(f).toMatchObject({ code: "OUTPUT_INVALID", message: OBSERVER_INCOMPLETE, retryable: false });
    expect(f!.message).not.toMatch(/terlalu banyak teks|dipotong/);
  });
  it("the OpenAI adapter keeps incomplete_details.reason as a structured diag field", () => {
    const d = diagnose({ model: "gpt-6-sol", status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output_text: "{",
      usage: { input_tokens: 3520, output_tokens: 2000, output_tokens_details: { reasoning_tokens: 69 }, total_tokens: 5520 } } as never);
    expect(d.incomplete_reason).toBe("max_output_tokens");
    expect(diagnose({ model: "x", status: "completed", output_text: "{}" } as never).incomplete_reason).toBeNull();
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

describe("D-68 review F1: only a reading under the active cache contract counts as already read", () => {
  const cfg = observerConfig(loadConfig({ MENTOR_OBSERVER_MODEL: "gpt-6-sol" }));
  const sha = "a".repeat(64);
  const row = { observer_version: cfg.observer_version, observation_schema_version: cfg.observation_schema_version, provider: cfg.provider, model_requested: cfg.model_requested, image_sha256: sha };
  it("the current version/schema/provider/model/image matches; each older or different field does not", () => {
    expect(observationMatches(row, cfg, sha)).toBe(true);
    for (const old of [{ observer_version: "ta3-o3" }, { observation_schema_version: 0 }, { provider: "legacy" }, { model_requested: "gpt-6-luna" }, { image_sha256: "b".repeat(64) }])
      expect(observationMatches({ ...row, ...old }, cfg, sha)).toBe(false);
    expect(observationMatches({ ...row, image_sha256: "b".repeat(64) }, cfg, null)).toBe(true); // hash unknown: same as the DB query before
  });
});

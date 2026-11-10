// TA3 observer → tutor units: shared budget, SDK request shape (fetch mock), image validator, METADATA state, RESOLVE hash.
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImageContext } from "@/mentor/contracts/context";
import { INITIAL_STATE, LearningState, TurnRequest } from "@/mentor/contracts/turn";
import { buildImagePrompt, IMAGE_PROMPT_VERSION, OBSERVATION_JSON_SCHEMA, PROMPT_VERSION } from "@/mentor/core/compile";
import { toProviderSchema } from "@/mentor/contracts/turn";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";
import { loadConfig } from "@/mentor/core/config";
import { generate, newImageBudget } from "@/mentor/core/generate";
import { checkRequest, metadataOutcome, resolvedBaseState } from "@/mentor/core/state";
import { checkImageDraft, checkObservation } from "@/mentor/core/validate";
import { geminiProvider, type Provider, type ProviderRequest } from "@/mentor/providers/gemini";
import { requestHashOf } from "@/mentor/service";
import { symbolsCompatible, timeframesEqual } from "@/mentor/image-turn";

const SNAP = "11111111-1111-4111-8111-111111111111";
const OBS = "22222222-2222-4222-8222-222222222222";
const context = ImageContext.parse({ context_id: "ctx_img_11111111", snapshot_id: SNAP, source_type: "UPLOADED_IMAGE", symbol: null, timeframe: null,
  captured_at: "2026-10-11T00:00:00.000Z", market_time: null, timezone: null, data_status: "UNKNOWN" });
const observation = checkObservation(JSON.stringify({
  quality: "CLEAR", symbol_label: "lbl-1", timeframe_label: null,
  observations: [{ id: "obs-1", description: "Harga naik.", region: null }],
  readable_labels: [{ id: "lbl-1", text: "BTCUSDT", kind: "SYMBOL", region: null }, { id: "lbl-2", text: "64,250.5", kind: "PRICE_AXIS", region: null },
    { id: "lbl-3", text: "63,900", kind: "PRICE_AXIS", region: null }],
  uncertainties: [], needs_clarification: false,
}));
if (!observation.ok) throw new Error("fixture");
/** Ref the tutor cites (ta3-p6) and the full provenance ref the app stores. */
const ref = (id: string) => `img:${id}`;
const full = (id: string, obs = OBS, snap = SNAP) => `img:${snap}:${obs}:${id}`;
const draft = (sections: object[], o: object = {}) => JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, sections, follow_up: null, evidence_refs: [], annotation_proposals: [], uncertainties: [], ...o });
const sec = (text: string, refs: string[] = [ref("obs-1")], kind = "OBSERVATION", ctx = ["ctx_img_11111111"]) => ({ kind, text, context_ids: ctx, evidence_refs: refs });
const check = (text: string, confirmed: string[] = []) =>
  checkImageDraft(text, { state: INITIAL_STATE, action: "ASK", lessonIds: [], context, observationId: OBS, observation: observation.outcome, confirmedLabelIds: confirmed, qualitative: false });
const errs = (r: ReturnType<typeof check>) => (r.ok ? [] : r.errors);

describe("shared image budget (generate)", () => {
  const cfg = { ...loadConfig({}), primaryTimeoutMs: 20_000, minSecondCallMs: 8_000 };
  const ok = (): Provider => async () => ({ text: "{}", inputTokens: 1, outputTokens: 1 });
  const pass = () => ({ ok: true as const, outcome: 1 });

  it("deadline is absolute: 50 s used → next call timeout 10 s; 53 s used → no call", async () => {
    for (const [used, expected] of [[50_000, 10_000], [53_000, null]] as const) {
      let t = 0;
      const b = newImageBudget(t);
      const seen: ProviderRequest[] = [];
      const p: Provider = async (r) => (seen.push(r), { text: "{}", inputTokens: 1, outputTokens: 1 });
      await generate(p, cfg, { system: "s", input: "i", jsonSchema: {}, budget: b }, pass, () => t);
      t = used;
      const r = await generate(p, cfg, { system: "s", input: "i", jsonSchema: {}, budget: b }, pass, () => t);
      if (expected) expect([r.ok, seen[1].timeoutMs]).toEqual([true, expected]);
      else expect([r.ok, seen.length, !r.ok && r.code]).toEqual([false, 1, "PROVIDER_TIMEOUT"]);
    }
  });

  it("at most 3 calls and one repair per attempt across observer and tutor", async () => {
    const b = newImageBudget(0);
    let n = 0;
    const p: Provider = async () => (n++, { text: "{}", inputTokens: 1, outputTokens: 1 });
    const bad = () => ({ ok: false as const, errors: ["x"] });
    const first = await generate(p, cfg, { system: "s", input: "i", jsonSchema: {}, budget: b }, () => (n === 1 ? bad() : pass()), () => 0);
    expect([first.ok, n]).toEqual([true, 2]); // primary + the attempt's only repair
    const second = await generate(p, cfg, { system: "s", input: "i", jsonSchema: {}, budget: b }, bad, () => 0);
    expect([second.ok, n]).toEqual([false, 3]); // no second repair
    const third = await generate(ok(), cfg, { system: "s", input: "i", jsonSchema: {}, budget: b }, pass, () => 0);
    expect([third.ok, !third.ok && third.code, b.callsLeft]).toEqual([false, "PROVIDER_TIMEOUT", 0]);
  });

  it("text turns without a budget keep the 2-call/30 s behaviour", async () => {
    let n = 0;
    const p: Provider = async () => (n++, { text: "{}", inputTokens: 1, outputTokens: 1 });
    const r = await generate(p, { ...loadConfig({}) }, { system: "s", input: "i", jsonSchema: {} }, () => ({ ok: false as const, errors: ["x"] }), () => 0);
    expect([r.ok, n]).toEqual([false, 2]);
    expect(PROMPT_VERSION).toBe("ta2-p14");
  });
});

describe("Gemini adapter: image + structured output request (fetch mock)", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("one HTTP request with [text, image] input, response_format schema, store=false, no SDK retry; base64 not in errors", async () => {
    const f = vi.fn<(url: unknown, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({
      id: "v1", model: "gemini-3.8-flash", status: "completed", created: "2026-10-11T00:00:00Z", updated: "2026-10-11T00:00:01Z",
      steps: [{ type: "model_output", content: [{ type: "text", text: "{}" }] }], usage: { total_input_tokens: 300, total_output_tokens: 20 },
    }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", f);
    const data = Buffer.from("not-really-a-png").toString("base64");
    const r = await geminiProvider("test-key-not-real")({ model: "gemini-3.8-flash", system: "s", input: "baca", jsonSchema: OBSERVATION_JSON_SCHEMA, maxOutputTokens: 1500, timeoutMs: 25_000, image: { mime: "image/png", data } });
    expect(f).toHaveBeenCalledTimes(1);
    const [arg0, init] = f.mock.calls[0];
    const sent = JSON.parse(await (init?.body !== undefined ? new Response(init.body).text() : (arg0 as Request).text()));
    expect(sent).toMatchObject({
      model: "gemini-3.8-flash", store: false,
      input: [{ type: "text", text: "baca" }, { type: "image", data, mime_type: "image/png" }],
      response_format: { type: "text", mime_type: "application/json", schema: toProviderSchema(OBSERVATION_JSON_SCHEMA) },
      generation_config: { max_output_tokens: 1500, thinking_level: "low" },
    });
    expect(r.diag).toMatchObject({ model: "gemini-3.8-flash", input_tokens: 300 });

    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { code: 503, message: "unavailable" } }), { status: 503, headers: { "content-type": "application/json" } })));
    const err = await geminiProvider("k")({ model: "m", system: "s", input: "i", jsonSchema: {}, maxOutputTokens: 10, timeoutMs: 5000, image: { mime: "image/png", data } }).catch((e) => e);
    expect(String(err.message) + JSON.stringify(err.diag)).not.toContain(data);
  });
});

describe("image tutor validator (img refs, numeric provenance)", () => {
  it("accepts an observation citing this observation; rejects foreign/cross-snapshot refs, other contexts and annotations", () => {
    expect(check(draft([sec("Harga naik bertahap.")])).ok).toBe(true);
    expect(errs(check(draft([sec("x", [full("obs-1", "33333333-3333-4333-8333-333333333333")])])))).toContain("OBSERVATION wajib context dan ref gambar");
    expect(errs(check(draft([sec("x", [full("obs-1", OBS, "44444444-4444-4444-8444-444444444444")])]))).join()).toMatch(/evidence_ref tidak dikenal/);
    // ta3-p6: the long form is not a citation format any more, even for this observation (no fuzzy acceptance)
    expect(errs(check(draft([sec("x", [full("obs-1")])]))).join()).toMatch(/evidence_ref tidak dikenal/);
    expect(errs(check(draft([sec("x", [ref("obs-9")])]))).join()).toMatch(/evidence_ref tidak dikenal/);
    expect(errs(check(draft([sec("x", [ref("obs-1")], "OBSERVATION", ["ctx_text"])]))).join()).toMatch(/context_id tidak dikenal/);
    expect(errs(check(draft([sec("x", ["ohlc:abc:c1:close"])]))).join()).toMatch(/evidence_ref tidak dikenal/);
    expect(errs(check(draft([sec("x")], { annotation_proposals: [{ evidence_ref: ref("obs-1"), label: "a" }] })))).toContain("annotation_proposals harus kosong untuk gambar");
  });

  it("no size/year whitelist: small, decimal and year numbers in SUMMARY/OBSERVATION/INTERPRETATION need a confirmed label ref", () => {
    for (const t of ["Harga terlihat berada di 12.", "Harga terlihat berada di 2026.", "Harga terlihat berada di 0.8."])
      for (const kind of ["SUMMARY", "OBSERVATION", "INTERPRETATION"])
        expect(errs(check(draft([sec(t, [ref("obs-1")], kind)]))).join(), `${kind}: ${t}`).toMatch(/tanpa label gambar terkonfirmasi/);
    // A confirmed label supports exactly its own number, cited by ref.
    const small = checkObservation(JSON.stringify({ ...JSON.parse(JSON.stringify(observation.outcome)), readable_labels: [
      { id: "lbl-1", text: "BTCUSDT", kind: "SYMBOL", region: null }, { id: "lbl-2", text: "0.8", kind: "PRICE_AXIS", region: null }] }));
    if (!small.ok) throw new Error("fixture");
    const c = (text: string, refs: string[]) => checkImageDraft(draft([sec(text, refs)]), { state: INITIAL_STATE, action: "ASK", lessonIds: [], context, observationId: OBS, observation: small.outcome, confirmedLabelIds: ["lbl-2"], qualitative: false });
    expect(c("Harga terlihat berada di 0.8.", [ref("obs-1"), ref("lbl-2")]).ok).toBe(true);
    expect(c("Harga terlihat berada di 0.8.", [ref("obs-1")]).ok).toBe(false); // confirmed but not cited
    expect(c("Harga terlihat berada di 0.9.", [ref("obs-1"), ref("lbl-2")]).ok).toBe(false);
    // Hypothetical teaching example: SCENARIO/LEARNING_NOTE labelled "contoh hipotetis", without image context/refs.
    for (const kind of ["SCENARIO", "LEARNING_NOTE"])
      expect(check(draft([sec("Ringkas."), sec("Contoh hipotetis: harga 100 naik ke 110 lalu turun ke 12.", [], kind, [])])).ok, kind).toBe(true);
    expect(check(draft([sec("Ringkas."), sec("Contoh hipotetis: 64,250.5 bisa jadi level.", [], "SCENARIO", [])])).ok).toBe(false); // equals an unconfirmed label
  });

  it("metadata facts never certify prices: resolved timeframe 4h or a confirmed TIMEFRAME label does not allow price 4", () => {
    const ctx = { state: INITIAL_STATE, action: "ASK" as const, lessonIds: [], context, observationId: OBS, observation: observation.outcome, confirmedLabelIds: [] as string[], qualitative: false };
    const withResolution = { ...ctx, resolvedValues: ["4h"] }; // what the tutor saw in metadata_resolutions
    expect(checkImageDraft(draft([sec("Harga terlihat berada di 4.")]), withResolution).ok).toBe(false);
    const tf = checkObservation(JSON.stringify({ ...JSON.parse(JSON.stringify(observation.outcome)), timeframe_label: "lbl-4",
      readable_labels: [...observation.outcome.readable_labels, { id: "lbl-4", text: "4h", kind: "TIMEFRAME", region: null }] }));
    if (!tf.ok) throw new Error("fixture");
    const confirmedTf = { ...ctx, observation: tf.outcome, confirmedLabelIds: ["lbl-4"], qualitative: false };
    expect(checkImageDraft(draft([sec("Harga terlihat berada di 4.", [ref("obs-1"), ref("lbl-4")])]), confirmedTf).ok).toBe(false);
    // Prices from confirmed PRICE_AXIS/PRICE_TAG labels with the right ref stay accepted.
    expect(checkImageDraft(draft([sec("Harga terlihat berada di 64,250.5.", [ref("obs-1"), ref("lbl-2")])]), { ...ctx, confirmedLabelIds: ["lbl-2"], qualitative: false }).ok).toBe(true);
  });

  it("unconfirmed label numbers are rejected everywhere; confirmed ones need their label ref", () => {
    expect(errs(check(draft([sec("Sumbu harga 64,250.5.")]))).join()).toMatch(/belum dikonfirmasi/);
    expect(errs(check(draft([sec("Ringkas.")], { follow_up: "Apa arti 63,900?" }))).join()).toMatch(/belum dikonfirmasi/);
    expect(errs(check(draft([sec("Sumbu harga 64,250.5.")]), ["lbl-2"])).join()).toMatch(/tanpa label gambar terkonfirmasi/);
    expect(check(draft([sec("Sumbu harga 64,250.5.", [ref("obs-1"), ref("lbl-2")])]), ["lbl-2"]).ok).toBe(true);
    expect(errs(check(draft([sec("Harga 70000 di atas.")]))).join()).toMatch(/tanpa label gambar/);
    expect(errs(check(draft([sec("Ini sinyal beli.")]))).join()).toMatch(/Signal/);
  });

  it("tutor prompt: observation as untrusted data with refs; confirmed labels carry a deterministic value; no bytes", () => {
    const p = buildImagePrompt({ state: INITIAL_STATE, action: "ASK", message: "m", prefs: DEFAULT_PREFERENCES, lessons: [], history: [], context,
      userClaimed: { symbol: null, timeframe: null }, observationId: OBS, observation: observation.outcome, confirmedLabelIds: ["lbl-2"], resolutions: [], qualitative: false });
    const d = JSON.parse(p.input).DATA.image;
    expect(d.confirmed_labels).toEqual([{ evidence_ref: ref("lbl-2"), text: "64,250.5", kind: "PRICE_AXIS", value: 64250.5, value_status: "VALID", provenance: "image_label + user_confirmed" }]);
    expect(d.image_observation_untrusted.readable_labels[2]).toEqual({ evidence_ref: ref("lbl-3"), text: "63,900", kind: "PRICE_AXIS", confirmed_by_user: false });
    expect(p.system).toContain("bukan ground truth");
    expect(p.system).not.toContain("Tidak ada chart pada percakapan ini");
  });
});

describe("ta2-p6 Guide rule stays out of the image tutor prompt (ta3-p4)", () => {
  it("image GUIDE_ME and image answers to a Guide question have no text Guide rule", () => {
    const guide = { mode: "GUIDE" as const, learning_state: "AWAITING_ANSWER" as const, pending: { mode: "GUIDE" as const, question: "Apa bedanya wick dan close?", step: 1 }, suspended_pending: null };
    for (const [state, action] of [[INITIAL_STATE, "GUIDE_ME"], [guide, "ASK"]] as const) {
      const p = buildImagePrompt({ state, action, message: "m", prefs: DEFAULT_PREFERENCES, lessons: [], history: [], context,
        userClaimed: { symbol: null, timeframe: null }, observationId: OBS, observation: observation.outcome, confirmedLabelIds: [], resolutions: [], qualitative: false });
      expect(p.system).not.toContain("PERTANYAAN PANDUAN");
    }
    expect(IMAGE_PROMPT_VERSION).toBe("ta3-p19");
  });
});

describe("tutor image ta3-p4 rules (D-61 TA3 review)", () => {
  it("UNKNOWN overrides the original claim; snapshot time is not upload/live time; one question only in follow_up", () => {
    const p = buildImagePrompt({ state: INITIAL_STATE, action: "ASK", message: "m", prefs: DEFAULT_PREFERENCES, lessons: [], history: [], context,
      userClaimed: { symbol: "XAUUSD", timeframe: "15m" }, observationId: OBS, observation: observation.outcome, confirmedLabelIds: [], resolutions: [], qualitative: false });
    expect(p.system).toMatch(/hanya bila metadata_resolutions berisi pilihan LABEL atau CLAIM/);
    expect(p.system).toMatch(/UNKNOWN, field itu tidak diketahui: klaim awal user .* tidak berlaku lagi/);
    expect(p.system).toMatch(/'pada cuplikan', bedakan waktu yang tampak pada gambar dari waktu upload, dan jangan menarik kesimpulan tentang kondisi pasar saat ini atau live/);
    expect(p.system).toMatch(/Tanggal atau jam yang terbaca di gambar adalah label belum dikonfirmasi/);
    expect(p.system).toMatch(/Maksimal satu pertanyaan, hanya di follow_up/);
    // price provenance unchanged: numbers only from confirmed PRICE_AXIS/PRICE_TAG labels
    expect(p.system).toContain("kecuali nilai label harga (PRICE_AXIS/PRICE_TAG) di confirmed_labels yang di-cite di section itu");
  });
});

describe("tutor image ta3-p5: conditional axis-label limitation (D-61 mixed-role review)", () => {
  const lbl = (kind: string, text: string) => ({ kind, text, region: null });
  const obsWith = (labels: { kind: string; text: string; region: null }[], o: object = {}) => {
    const r = checkObservation(JSON.stringify({ quality: "CLEAR", symbol_label: null, timeframe_label: null, observations: [{ id: "obs-1", description: "Candle turun.", region: null }],
      readable_labels: labels.map((l, i) => ({ id: `lbl-${i + 1}`, ...l })), uncertainties: [], needs_clarification: false, ...o }));
    if (!r.ok) throw new Error(r.errors.join());
    return r.outcome;
  };
  const sys = (obs: ReturnType<typeof obsWith>, action: Parameters<typeof buildImagePrompt>[0]["action"] = "ASK", state: LearningState = INITIAL_STATE) =>
    buildImagePrompt({ state, action, message: "m", prefs: DEFAULT_PREFERENCES, lessons: [], history: [], context, userClaimed: { symbol: null, timeframe: null },
      observationId: OBS, observation: obs, confirmedLabelIds: [], resolutions: [], qualitative: false }).system;
  const rule = (s: string) => s.match(/\nKETERBATASAN LABEL SUMBU: [^\n]*/)?.[0] ?? null;
  const both = [lbl("SYMBOL", "WETH/USDC"), lbl("TIMEFRAME", "1h"), lbl("PRICE_AXIS", "2300"), lbl("PRICE_TAG", "2257.83"), lbl("TIME_AXIS", "03:00")];

  it("both axis labels present: no rule, system identical to the body without the rule", () => {
    expect(rule(sys(obsWith(both)))).toBeNull();
  });
  it("each missing axis is named; PRICE_TAG is not a price axis and TIMEFRAME is not a time axis", () => {
    const noPrice = rule(sys(obsWith(both.filter((l) => l.kind !== "PRICE_AXIS"))))!; // tag kept
    expect(noPrice).toMatch(/tidak memuat label PRICE_AXIS;/);
    expect(noPrice).toMatch(/label\/skala harga tidak tersedia atau tidak terbaca/);
    expect(noPrice).not.toMatch(/TIME_AXIS;|skala harga dan waktu/);
    const noTime = rule(sys(obsWith(both.filter((l) => l.kind !== "TIME_AXIS"))))!; // timeframe kept
    expect(noTime).toMatch(/tidak memuat label TIME_AXIS;.*label\/skala waktu tidak tersedia/);
    const none = rule(sys(obsWith([lbl("SYMBOL", "WETH/USDC"), lbl("TIMEFRAME", "1h"), lbl("PRICE_TAG", "2257.83")])))!; // cropped-like
    expect(none).toMatch(/PRICE_AXIS maupun TIME_AXIS;.*label\/skala harga dan waktu tidak tersedia.*level harga dan waktu candle tidak dapat dipastikan/);
    const blur = rule(sys(obsWith([], { quality: "PARTIAL", uncertainties: ["Teks buram."], needs_clarification: true })))!;
    expect(blur).toBe(none); // an observation without any label gets the same limitation (both axes)
    for (const r of [noPrice, noTime, none])
      expect(r).toMatch(/Jangan menyimpulkan bahwa sumbu tidak ada atau gambar terpotong\. Penjelasan kualitatif tetap boleh, tanpa menebak angka\. Bila user meminta penjelasan umum chart atau menanyakan level harga atau waktu, follow_up boleh berisi satu permintaan screenshot .*Untuk pertanyaan spesifik lain \(mis\. arti label atau istilah\), jawab pertanyaannya tanpa permintaan screenshot\.$/);
  });
  it("only for a plain explanation/question: Guide/Practice/Check and answers to a pending lesson question are unchanged", () => {
    const cropped = obsWith([lbl("SYMBOL", "WETH/USDC")]);
    for (const a of ["ASK", "EXPLAIN_CHART", "EXPLAIN_DIRECTLY"] as const) expect(rule(sys(cropped, a))).not.toBeNull();
    for (const a of ["GUIDE_ME", "PRACTICE", "CHECK_ANALYSIS"] as const) expect(rule(sys(cropped, a))).toBeNull();
    const guide = { mode: "GUIDE" as const, learning_state: "AWAITING_ANSWER" as const, pending: { mode: "GUIDE" as const, question: "Apa arti candle merah?", step: 1 }, suspended_pending: null };
    expect(rule(sys(cropped, "ASK", guide))).toBeNull();
  });
});

describe("METADATA state and RESOLVE request", () => {
  const conflicts = [{ field: "symbol" as const, claimed: "ETHUSDT", label_id: "lbl-1", label_text: "BTCUSDT", observation_id: OBS }];
  const binding = { snapshot_id: SNAP, context_id: "ctx_img_11111111" };

  it("conflict suspends a lesson question, stores origin, and only RESOLVE/EXIT may follow", () => {
    const guide: LearningState = { mode: "GUIDE", learning_state: "AWAITING_ANSWER", pending: { mode: "GUIDE", question: "Q?", step: 2 }, suspended_pending: null };
    const o = metadataOutcome(guide, { action: "ASK", message: "apa ini?" }, conflicts, binding);
    expect(LearningState.safeParse(o.next).success).toBe(true);
    // The interrupted learning state travels with the METADATA pending; it is not turned into a suspended question.
    expect(o.next).toMatchObject({ mode: "QUESTION", learning_state: "NEEDS_CONTEXT", pending: { kind: "METADATA", mode: "QUESTION", origin: { action: "ASK" } }, suspended_pending: null });
    expect(() => checkRequest(o.next, "ASK", "x")).toThrow(/metadata/);
    expect(() => checkRequest(o.next, "EXIT_GUIDE", "")).not.toThrow();
    expect(() => checkRequest(INITIAL_STATE, "RESOLVE_IMAGE_METADATA", "")).toThrow();
    expect(resolvedBaseState(o.next)).toEqual(guide); // exactly the state before the interruption
    // QUESTION/EXPLAIN_CHART modes and origin/conflicts are METADATA-only.
    expect(LearningState.safeParse({ ...o.next, pending: { mode: "QUESTION", question: "q", step: 0 } }).success).toBe(false);
  });

  it("RESOLVE hash: canonical order; another choice or observation is a different request; text hash unchanged", () => {
    const base = { client_turn_id: crypto.randomUUID(), expected_state_version: 0, action: "RESOLVE_IMAGE_METADATA", message: "", preferences_revision: 0,
      contexts: [{ source_type: "UPLOADED_IMAGE", attachment_id: SNAP }] };
    const h = (choices: object[], observation_id = OBS) => requestHashOf(TurnRequest.parse({ ...base, resolution: { observation_id, choices } }));
    const two = [{ field: "timeframe", choice: "UNKNOWN" }, { field: "symbol", choice: "LABEL" }];
    expect(h(two)).toBe(h([...two].reverse()));
    expect(h([{ field: "symbol", choice: "LABEL" }])).not.toBe(h([{ field: "symbol", choice: "CLAIM" }]));
    expect(h([{ field: "symbol", choice: "LABEL" }])).not.toBe(h([{ field: "symbol", choice: "LABEL" }], SNAP));
    expect(requestHashOf(TurnRequest.parse({ ...base, action: "ASK", message: "m", contexts: [] }))).toBe(requestHashOf({ action: "ASK", message: "m", contexts: [] }));
  });
});

describe("INVALID output capture (synthetic evals only, opt-in)", () => {
  it("off by default; on: sanitized and bounded on INVALID calls only, never in the error message", async () => {
    const { generate, INVALID_OUTPUT_MAX } = await import("@/mentor/core/generate");
    const { loadConfig } = await import("@/mentor/core/config");
    const bad = `{"x": "sk-proj-${"a".repeat(30)} lbl-10 ${"y".repeat(5000)}"}`;
    const provider: Provider = async (r) => ({ text: bad, inputTokens: 1, outputTokens: 1, diag: { model: r.model } as never });
    const check = () => ({ ok: false as const, errors: ["Angka 10 tanpa label gambar terkonfirmasi"] });
    const req = { system: "s", input: "i", jsonSchema: {} };
    const off = await generate(provider, loadConfig({}), req, check);
    expect(off.calls.map((c) => c.invalid_output)).toEqual([undefined, undefined]);
    const on = await generate(provider, { ...loadConfig({}), captureInvalidOutput: true }, req, check);
    expect(on.ok).toBe(false);
    for (const c of on.calls) {
      expect(c.invalid_output!.length).toBeLessThanOrEqual(INVALID_OUTPUT_MAX);
      expect(c.invalid_output).toContain("lbl-10");
      expect(c.invalid_output).not.toMatch(/sk-proj-a{10}/);
    }
    if (!on.ok) expect(on.message).not.toContain("lbl-10");
  });
});

describe("D-93 metadata comparison: compatible claims skip the question, real differences still ask", () => {
  it.each([
    ["BTC", "Bitcoin / TetherUS", true], // Smartin b8180a71: base asset only, more complete label, not a confirmation
    ["Bitcoin / TetherUS", "BTC", true], ["btc/usdt", "Bitcoin / TetherUS", true], ["BINANCE:BTCUSDT", "BTCUSDT", true], ["ETH", "Ethereum / TetherUS", true],
    // Codex review of f34b3b5: an instrument marker blocks the base-only match, in both directions.
    ["BTC", "BTC/USDT.P", false], ["BTC/USDT.P", "BTC", false], ["BTC", "Bitcoin / TetherUS Perpetual", false], ["Bitcoin / TetherUS Perpetual", "BTC", false],
    ["BTC", "BTC/USDTPERP", false], ["BTC/USDT", "BTC/USDT.P", false], ["BTC/USDT.P", "BTC/USDTP", false],
    // Base/quote boundaries are kept; joined text is never evidence of the same pair.
    ["BTC/USDT", "BT/CUSDT", false], ["BT/CUSDT", "BTC/USDT", false], ["BTCUSDT", "Bitcoin / TetherUS", false], ["btc/usdt", "BTCUSDT", false],
    ["BTC/USD", "Bitcoin / TetherUS", false], ["BTCUSD", "BTCUSDT", false], ["BTCUSDT.P", "BTCUSDT", false], ["BTCUSDT", "Bitcoin / TetherUS Perpetual", false],
    ["BINANCE:BTCUSDT", "COINBASE:BTCUSDT", false], ["ETH", "Bitcoin / TetherUS", false], ["BTC", "BTCUSDT", false], ["XAU", "Gold", false], ["BTC", "Bitcoins / TetherUS", false],
  ])("symbol %s vs label %s → compatible %s", (claim, label, ok) => expect(symbolsCompatible(claim, label)).toBe(ok));

  it.each([
    ["1H", "1h", true], ["60m", "1h", true], ["60min", "1H", true], ["240m", "4h", true], ["1D", "1d", true], ["1W", "1w", true], ["15m", "15m", true], ["60", "60", true],
    ["1m", "1M", false], ["15M", "15m", false], ["1M", "1mo", true], ["60", "1h", false], ["1D", "24h", false], ["4h", "1h", false], ["1jam", "1h", false],
  ])("timeframe %s vs label %s → equal %s", (claim, label, ok) => expect(timeframesEqual(claim, label)).toBe(ok));
});

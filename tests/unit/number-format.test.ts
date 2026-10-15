// NUMBER_FORMAT_POLICY (real-chart number format handoff): one shared reading for label values (compile) and answer tokens
// (validator). Indonesian TradingView labels ("4.150,920", "55,93800") resolve; "19.098" / "1,234" are AMBIGUOUS and never
// certify a price; digits-only TIMEFRAME "15" is metadata (exact text as evidence, no price value). Synthetic observation.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ImageContext, ImageObservation, labelNumber, numberTokens, readNumber, safeEnvelope, type ImageTurnInfo } from "@/mentor/contracts/context";
import { INITIAL_STATE } from "@/mentor/contracts/turn";
import { checkImageDraft } from "@/mentor/core/validate";
import { buildImagePrompt, buildObserverPrompt } from "@/mentor/core/compile";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";
import { generate, type ModelConfig } from "@/mentor/core/generate";
import type { Provider } from "@/mentor/providers/gemini";

const region = { x: 0.1, y: 0.1, w: 0.1, h: 0.1 };
const observation = ImageObservation.parse({ quality: "CLEAR", symbol_label: "lbl-4", timeframe_label: "lbl-3", needs_clarification: false, uncertainties: [],
  observations: [{ id: "obs-1", description: "Candle naik bertahap.", region }],
  readable_labels: [
    { id: "lbl-1", kind: "PRICE_TAG", text: "4.150,920", region }, { id: "lbl-2", kind: "PRICE_AXIS", text: "19.098", region },
    { id: "lbl-3", kind: "TIMEFRAME", text: "15", region }, { id: "lbl-4", kind: "SYMBOL", text: "1000", region },
    { id: "lbl-5", kind: "PRICE_AXIS", text: "4.100,000", region }, { id: "lbl-6", kind: "TIME_AXIS", text: "15:00", region },
    { id: "lbl-7", kind: "PRICE_AXIS", text: "1.1233", region }, { id: "lbl-8", kind: "PRICE_TAG", text: "-1.1233", region },
    { id: "lbl-9", kind: "PRICE_TAG", text: "\u22120,5", region }] });
const snapshotId = "00000000-0000-4000-8000-000000000001", observationId = "00000000-0000-4000-8000-000000000002";
const context = ImageContext.parse({ context_id: "ctx_img_00000000", snapshot_id: snapshotId, source_type: "UPLOADED_IMAGE", symbol: null, timeframe: null,
  captured_at: "2026-10-15T00:00:00.000Z", market_time: null, timezone: null, data_status: "UNKNOWN" });
const ctx = context.context_id;
const draft = (sections: { kind: string; text: string; refs: string[]; context_ids?: string[] }[], extra: Record<string, unknown> = {}) => JSON.stringify({
  turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, annotation_proposals: [], uncertainties: [],
  sections: sections.map((s) => ({ kind: s.kind, text: s.text, context_ids: s.context_ids ?? [ctx], evidence_refs: s.refs })),
  evidence_refs: sections.flatMap((s) => s.refs), ...extra });
const check = (text: string, confirmedLabelIds: string[]) =>
  checkImageDraft(text, { state: INITIAL_STATE, action: "EXPLAIN_CHART", lessonIds: [], context, observationId, observation, confirmedLabelIds, qualitative: false });
const errors = (r: ReturnType<typeof check>) => (r.ok ? [] : r.errors);
const prompt = (confirmedLabelIds: string[]) => buildImagePrompt({ state: INITIAL_STATE, action: "EXPLAIN_CHART", message: "Jelaskan chart ini.", prefs: DEFAULT_PREFERENCES,
  lessons: [], history: [], context, userClaimed: { symbol: null, timeframe: null }, observationId, observation, confirmedLabelIds, resolutions: [], qualitative: false });

describe("NUMBER_FORMAT_POLICY: shared strict reading", () => {
  it("contract table: US and ID grammars, ambiguity is reported, malformed grouping and non-finite are INVALID", () => {
    const table: [string, unknown][] = [
      ["4.150,920", { status: "VALID", value: 4150.92 }], ["55,93800", { status: "VALID", value: 55.938 }], ["1.1233", { status: "VALID", value: 1.1233 }],
      ["64,250.5", { status: "VALID", value: 64250.5 }], ["19098", { status: "VALID", value: 19098 }], ["1.234,56", { status: "VALID", value: 1234.56 }],
      ["1,234.56", { status: "VALID", value: 1234.56 }], ["19.098", { status: "AMBIGUOUS", values: [19.098, 19098] }], ["1,234", { status: "AMBIGUOUS", values: [1234, 1.234] }],
      ["1.23.4", { status: "INVALID" }], ["1,23,4", { status: "INVALID" }], ["1.2345,6", { status: "INVALID" }], ["12a", { status: "INVALID" }],
      ["9".repeat(400), { status: "INVALID" }], ["4h", { status: "INVALID" }],
    ];
    for (const [raw, want] of table) expect(readNumber(raw), raw).toEqual(want);
    // only price kinds get a value; digits-only metadata never does
    expect([labelNumber({ kind: "PRICE_TAG", text: "4.150,920" }), labelNumber({ kind: "PRICE_AXIS", text: "19.098" }), labelNumber({ kind: "TIMEFRAME", text: "15" }),
      labelNumber({ kind: "SYMBOL", text: "1000" })]).toEqual([4150.92, null, null, null]);
  });

  it("answer tokens are whole numbers with lexical boundaries (sentence punctuation is not part of a token)", () => {
    expect(numberTokens("Tag 4.150,920. Lalu 55,93800, dan 1.1233; jam 15:00.")).toEqual(["4.150,920", "55,93800", "1.1233", "15", "00"]);
  });

  // External review of 288395c: the sign was dropped by the tokenizer (-1.1233 read as 1.1233).
  it("signs are kept (ASCII +/- and U+2212), never swapped or dropped; a hyphen after a word/number or a list bullet is no sign", () => {
    expect(numberTokens("Harga -1.1233, +2 dan \u22120,5; rentang 1.12-1.13 (ta3-p8)\n- 4.150,920")).toEqual(["-1.1233", "+2", "\u22120,5", "1.12", "1.13", "3", "8", "4.150,920"]);
    expect([readNumber("-1.1233"), readNumber("\u22121.1233"), readNumber("-4.150,920"), readNumber("+2")]).toEqual([
      { status: "VALID", value: -1.1233 }, { status: "VALID", value: -1.1233 }, { status: "VALID", value: -4150.92 }, { status: "VALID", value: 2 }]);
    for (const t of numberTokens("-1.1233 \u22121.1233 +1.1233")) expect(readNumber(t).status, t).toBe("VALID"); // tokenizer and parser agree
  });

  // External review of 01e6a3d: a sign right after a letter or comma was dropped (no space before the minus).
  it("an attached sign is kept after letters and commas; U+2212 is kept even after a digit; ASCII range after a digit stays a range", () => {
    expect(["Harga\u22121.1233", "Harga-1.1233", "Harga,-1.1233", "Harga,\u22121.1233"].map(numberTokens)).toEqual([["\u22121.1233"], ["-1.1233"], ["-1.1233"], ["\u22121.1233"]]);
    expect(numberTokens("2\u22121.1233")).toEqual(["2", "\u22121.1233"]);
    expect(numberTokens("Rentang 1.12-1.13; ta3-p8")).toEqual(["1.12", "1.13", "3", "8"]);
  });
});

describe("compile and validator use the same decision", () => {
  it("confirmed_labels value/value_status equal the stored evidence numeric for every label", () => {
    const ids = ["lbl-1", "lbl-2", "lbl-3", "lbl-4", "lbl-7"];
    const d = JSON.parse(prompt(ids).input).DATA.image.confirmed_labels as { evidence_ref: string; text: string; value: number | null; value_status: string }[];
    expect(d.map((l) => [l.evidence_ref, l.text, l.value, l.value_status])).toEqual([["img:lbl-1", "4.150,920", 4150.92, "VALID"], ["img:lbl-2", "19.098", null, "AMBIGUOUS"],
      ["img:lbl-3", "15", null, "NOT_PRICE"], ["img:lbl-4", "1000", null, "NOT_PRICE"], ["img:lbl-7", "1.1233", 1.1233, "VALID"]]);
    const r = check(draft([{ kind: "OBSERVATION", text: "Pada cuplikan, candle naik bertahap.", refs: ["img:obs-1", ...ids.slice(0, 4).map((i) => `img:${i}`)] }, { kind: "SUMMARY", text: "Label pada cuplikan.", refs: ["img:lbl-7"] }], { evidence_refs: ["img:obs-1"] }), ids);
    expect(errors(r)).toEqual([]);
    if (!r.ok) return;
    const ev = r.outcome.image!.evidence.filter((e) => e.kind === "LABEL");
    expect(ev.map((e) => [e.evidence_ref.split(":").at(-1), e.numeric])).toEqual(d.map((l) => [l.evidence_ref.slice(4), l.value]));
  });

  it("an Indonesian price passes only as a confirmed+cited PRICE label; the equivalent US spelling too; nothing else certifies it", () => {
    const say = (text: string, refs = ["img:lbl-1"]) => draft([{ kind: "SUMMARY", text, refs }]);
    expect(errors(check(say("Price tag 4.150,920 pada cuplikan, bukan harga live."), ["lbl-1"]))).toEqual([]);
    expect(errors(check(say("Price tag 4,150.92 pada cuplikan."), ["lbl-1"]))).toEqual([]);
    expect(errors(check(say("Price tag 4.150,920 pada cuplikan."), []))).toContain("Angka 4.150,920 tanpa label gambar terkonfirmasi"); // not confirmed
    expect(errors(check(say("Price tag 4.150,920 pada cuplikan.", ["img:obs-1"]), ["lbl-1"]))).toContain("Angka 4.150,920 tanpa label gambar terkonfirmasi"); // not cited
    // the whole token is read: no fragment ("4.150" / "920") of a longer number can match the confirmed value
    expect(errors(check(say("Harga 4.150,9201 pada cuplikan."), ["lbl-1"]))).toContain("Angka 4.150,9201 tanpa label gambar terkonfirmasi");
  });

  it("an ambiguous price never certifies a number, even confirmed+cited; an unconfirmed Indonesian label stays forbidden in any spelling", () => {
    expect(errors(check(draft([{ kind: "SUMMARY", text: "Sumbu menunjukkan 19.098 pada cuplikan.", refs: ["img:lbl-2"] }]), ["lbl-2"])))
      .toContain("Angka 19.098 formatnya ambigu");
    expect(errors(check(draft([{ kind: "SUMMARY", text: "Sumbu menunjukkan 19098 pada cuplikan.", refs: ["img:lbl-2"] }]), ["lbl-2"])))
      .toContain("Angka 19098 tanpa label gambar terkonfirmasi"); // no guessed reading
    // unconfirmed "4.100,000" (= 4100) written in a scenario as "4100" or ambiguous "4,100": both refused
    for (const t of ["4100", "4,100"])
      expect(errors(check(draft([{ kind: "SCENARIO", text: `Contoh hipotetis: jika harga mencapai ${t}.`, refs: [], context_ids: [] }]), ["lbl-1"]))).toContain(`Angka ${t} berasal dari label gambar yang belum dikonfirmasi`);
  });

  it("TIMEFRAME \"15\": exact text as confirmed evidence with full ref, no price value; qualitative narrative valid; bare 15 still refused", () => {
    const qual = check(draft([{ kind: "SUMMARY", text: "Timeframe pada label yang kamu konfirmasi dipakai sebagai konteks cuplikan.", refs: ["img:lbl-3"] }]), ["lbl-3"]);
    expect(qual.ok).toBe(true);
    if (!qual.ok) return;
    expect(qual.outcome.image!.evidence.find((e) => e.evidence_ref.endsWith(":lbl-3"))).toMatchObject({
      evidence_ref: `img:${snapshotId}:${observationId}:lbl-3`, kind: "LABEL", text: "15", numeric: null, confirmed: true });
    for (const [text, refs, conf] of [["Harga 15 pada cuplikan.", ["img:lbl-3"], ["lbl-3"]], ["Timeframe 15 pada cuplikan.", ["img:lbl-3"], ["lbl-3"]],
      ["Symbol 1000 pada cuplikan.", ["img:lbl-4"], ["lbl-4"]]] as const)
      expect(errors(check(draft([{ kind: "SUMMARY", text, refs: [...refs] }]), [...conf])).join(" "), text).toMatch(/Angka (15|1000) tanpa label gambar terkonfirmasi/);
  });

  it("sign provenance: +1.1233 never certifies -1.1233 (ASCII or U+2212); a confirmed -1.1233 certifies only the negative; unconfirmed negatives stay forbidden", () => {
    const say = (text: string, refs: string[]) => draft([{ kind: "SUMMARY", text, refs }]);
    for (const t of ["-1.1233", "\u22121.1233"]) expect(errors(check(say(`Harga ${t} pada cuplikan.`, ["img:lbl-7"]), ["lbl-7"])), t).toContain(`Angka ${t} tanpa label gambar terkonfirmasi`);
    expect(errors(check(say("Harga +1.1233 pada cuplikan.", ["img:lbl-7"]), ["lbl-7"]))).toEqual([]);
    for (const t of ["Harga\u22121.1233", "Harga-1.1233", "Harga,-1.1233", "Harga,\u22121.1233"]) // no space before the minus
      expect(errors(check(say(`${t} pada cuplikan.`, ["img:lbl-7"]), ["lbl-7"])).join(" "), t).toMatch(/Angka [-\u2212]1\.1233 tanpa label gambar terkonfirmasi/);
    expect(errors(check(say("Ringkasan pada cuplikan:\n- 1.1233 adalah label sumbu yang kamu konfirmasi.", ["img:lbl-7"]), ["lbl-7"]))).toEqual([]); // bullet
    for (const t of ["-1.1233", "\u22121.1233"]) expect(errors(check(say(`Tag ${t} pada cuplikan.`, ["img:lbl-8"]), ["lbl-8"])), t).toEqual([]);
    expect(errors(check(say("Tag 1.1233 pada cuplikan.", ["img:lbl-8"]), ["lbl-8"]))).toContain("Angka 1.1233 tanpa label gambar terkonfirmasi");
    expect(errors(check(say("Tag \u22120,5 pada cuplikan.", ["img:lbl-9"]), ["lbl-9"]))).toEqual([]); // U+2212 label reads -0.5
    // unconfirmed -1.1233 (lbl-8) in SCENARIO, LEARNING_NOTE and follow_up: refused in any sign spelling
    for (const t of ["-1.1233", "\u22121.1233"]) {
      expect(errors(check(draft([{ kind: "SCENARIO", text: `Contoh hipotetis: jika harga ${t}.`, refs: [], context_ids: [] }]), ["lbl-1"]))).toContain(`Angka ${t} berasal dari label gambar yang belum dikonfirmasi`);
      expect(errors(check(draft([{ kind: "LEARNING_NOTE", text: `Catatan: ${t}.`, refs: [], context_ids: [] }]), ["lbl-1"]))).toContain(`Angka ${t} berasal dari label gambar yang belum dikonfirmasi`);
      expect(errors(check(draft([{ kind: "SUMMARY", text: "Pada cuplikan, candle naik.", refs: ["img:obs-1"] }], { follow_up: `Apakah ${t} penting?` }), ["lbl-1"])))
        .toContain(`Angka ${t} berasal dari label gambar yang belum dikonfirmasi`);
    }
  });

  it("refs, context and confirmation rules are unchanged by the number policy", () => {
    expect(errors(check(draft([{ kind: "SUMMARY", text: "Price tag 4.150,920.", refs: ["img:lbl-99"] }]), ["lbl-1"]))).toContain("evidence_ref tidak dikenal: img:lbl-99");
    expect(errors(check(draft([{ kind: "SUMMARY", text: "Price tag 4.150,920.", refs: ["img:lbl-1"], context_ids: ["ctx_text"] }]), ["lbl-1"])).join(" ")).toMatch(/context_id tidak dikenal: ctx_text/);
    expect(errors(check(draft([{ kind: "SUMMARY", text: "Jam 15:00 pada cuplikan.", refs: ["img:lbl-6"] }]), ["lbl-6"])).join(" ")).toMatch(/Angka 15 /); // TIME_AXIS never certifies
  });
});

describe("prompt: conditional rule, observer byte-identical, stored values not reinterpreted", () => {
  it("FORMAT ANGKA LABEL appears only for an unresolved confirmed price or digits-only metadata", () => {
    expect(prompt(["lbl-1", "lbl-7"]).system).not.toContain("FORMAT ANGKA LABEL");
    expect(prompt([]).system).not.toContain("FORMAT ANGKA LABEL");
    expect(prompt(["lbl-2"]).system).toMatch(/FORMAT ANGKA LABEL: confirmed_labels dengan value_status AMBIGUOUS/);
    expect(prompt(["lbl-3"]).system).toMatch(/FORMAT ANGKA LABEL: Label SYMBOL\/TIMEFRAME yang hanya berisi angka/);
  });

  it("observer request is pinned: ta3-o3 (changed deliberately in this batch; ta3-o2 was df5ae02d… at a65e6e9)", () => {
    const o = buildObserverPrompt();
    expect(createHash("sha256").update(o.system + "\n" + o.input).digest("hex")).toBe(OBSERVER_SHA);
  });

  it("a stored envelope keeps its numeric values on read (no silent reinterpretation of old turns)", () => {
    const old: ImageTurnInfo = { observation_id: observationId, quality: "CLEAR", resolutions: [], evidence: [
      { evidence_ref: `img:${snapshotId}:${observationId}:lbl-3`, context_id: ctx, snapshot_id: snapshotId, observation_id: observationId, kind: "LABEL", text: "15", numeric: 15, confirmed: true }] };
    expect(safeEnvelope({ image: old }).image.evidence[0].numeric).toBe(15);
  });
});
const OBSERVER_SHA = "33d8dd45ddad3490f153941351f46f451039702a50e52c37398f851b960abe94";

// REAL_IMAGE_EVAL stage 1 (R01#1): CONFIRM was rejected ("Angka 15"; repair "-7"/"-2"). SYNTHETIC reproduction of that error
// pattern (the real invalid text was not stored): prompt ta3-p9 keeps refs out of prose for primary AND repair; the validator is
// unchanged. A string in a prompt does not prove the model complies — only a live retest can.
describe("ta3-p9: refs only in evidence_refs; numeric timeframe stays qualitative (R01-like, synthetic)", () => {
  const r01 = ImageObservation.parse({ quality: "CLEAR", symbol_label: "lbl-1", timeframe_label: "lbl-2", needs_clarification: false, uncertainties: [],
    observations: [{ id: "obs-1", description: "Candle naik tajam di sisi kanan.", region }],
    readable_labels: [{ id: "lbl-1", kind: "SYMBOL", text: "EUR/USD", region }, { id: "lbl-2", kind: "TIMEFRAME", text: "15", region },
      ...["1.1250", "1.1240", "1.1230"].map((text, i) => ({ id: `lbl-${i + 3}`, kind: "PRICE_AXIS" as const, text, region })),
      { id: "lbl-6", kind: "PRICE_TAG", text: "1.1236", region }, { id: "lbl-7", kind: "PRICE_TAG", text: "1.1233", region }] });
  const ids = ["lbl-7", "lbl-2"];
  const ctxCheck = { state: INITIAL_STATE, action: "ASK" as const, lessonIds: [], context, observationId, observation: r01, confirmedLabelIds: ids, qualitative: false };
  const p = buildImagePrompt({ state: INITIAL_STATE, action: "ASK", message: "Apa arti label harga dan timeframe yang saya konfirmasi pada cuplikan ini?", prefs: DEFAULT_PREFERENCES,
    lessons: [], history: [], context, userClaimed: { symbol: null, timeframe: null }, observationId, observation: r01, confirmedLabelIds: ids, resolutions: [], qualitative: false });
  const answer = (text: string, refs = ["img:lbl-7", "img:lbl-2"]) => JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, annotation_proposals: [],
    uncertainties: [], sections: [{ kind: "SUMMARY", text, context_ids: [ctx], evidence_refs: refs }], evidence_refs: refs });

  it("the system prompt (shared by primary and repair) separates structured refs from prose; numeric-metadata rule says fill evidence_refs", () => {
    expect(p.system).toContain("hanya ditulis sebagai nilai di array evidence_refs, tidak pernah di text, follow_up atau uncertainties");
    expect(p.system).toMatch(/FORMAT ANGKA LABEL: Label SYMBOL\/TIMEFRAME yang hanya berisi angka .* isi evidence_refs section itu dengan ref labelnya \(bukan di teks\)/);
    expect(p.system).not.toContain("cite evidence_ref labelnya");
  });

  it("primary with digits/ref ids in prose → INVALID; repair carries the same system + errors; a qualitative answer with refs is accepted with full provenance", async () => {
    const seen: { system: string; input: string }[] = [];
    const steps = [answer("Timeframe 15 (lbl-2) dan price tag 1.1233 (img:lbl-7) pada cuplikan."),
      answer("Label timeframe yang kamu konfirmasi dan price tag 1.1233 pada cuplikan, bukan harga live.")];
    const provider: Provider = async (q) => { seen.push({ system: q.system, input: q.input }); return { text: steps.shift()!, inputTokens: 10, outputTokens: 5 }; };
    const cfg: ModelConfig = { primaryModel: "luna", fallbackModel: "x", fallbackEnabled: false, attemptDeadlineMs: 30_000, primaryTimeoutMs: 20_000, minSecondCallMs: 0, maxOutputTokens: 2400 };
    const r = await generate(provider, cfg, { system: p.system, input: p.input, jsonSchema: {} }, (t) => checkImageDraft(t, ctxCheck));
    expect(r.calls.map((c) => [c.purpose, c.outcome])).toEqual([["PRIMARY", "INVALID"], ["REPAIR", "OK"]]);
    expect(seen[1].system).toBe(seen[0].system);
    for (const e of ["Angka 15 tanpa label gambar terkonfirmasi", "Angka -2 tanpa label gambar terkonfirmasi", "Angka -7 tanpa label gambar terkonfirmasi"]) expect(seen[1].input).toContain(e);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.outcome.image!.evidence.filter((e) => e.kind === "LABEL").map((e) => [e.evidence_ref, e.text, e.numeric, e.confirmed])).toEqual([
      [`img:${snapshotId}:${observationId}:lbl-7`, "1.1233", 1.1233, true], [`img:${snapshotId}:${observationId}:lbl-2`, "15", null, true]]);
  });

  it("invariants stay rejected: bare 15, ref ids in prose, unconfirmed/uncited price, foreign ref, wrong context", () => {
    const errs = (t: string) => { const c = checkImageDraft(t, ctxCheck); return c.ok ? [] : c.errors; };
    expect(errs(answer("Timeframe 15 pada cuplikan."))).toContain("Angka 15 tanpa label gambar terkonfirmasi");
    expect(errs(answer("Lihat lbl-7 dan lbl-2 pada cuplikan."))).toEqual(expect.arrayContaining(["Angka -7 tanpa label gambar terkonfirmasi", "Angka -2 tanpa label gambar terkonfirmasi"]));
    expect(errs(answer("Sumbu 1.1250 pada cuplikan.")).join(" ")).toMatch(/Angka 1\.1250 berasal dari label gambar yang belum dikonfirmasi/);
    expect(errs(answer("Price tag 1.1233 pada cuplikan.", ["img:lbl-2"]))).toContain("Angka 1.1233 tanpa label gambar terkonfirmasi");
    expect(errs(answer("Price tag pada cuplikan.", ["img:lbl-99"]))).toContain("evidence_ref tidak dikenal: img:lbl-99");
    expect(errs(JSON.stringify({ ...JSON.parse(answer("Price tag pada cuplikan.")), sections: [{ kind: "SUMMARY", text: "Price tag pada cuplikan.", context_ids: ["ctx_text"], evidence_refs: ["img:lbl-7"] }] })).join(" "))
      .toMatch(/context_id tidak dikenal: ctx_text/);
  });
});

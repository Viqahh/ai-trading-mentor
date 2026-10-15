// D-61 audit finding 1: price estimates in observer descriptions must never become user-visible evidence. Uses the actual
// T3-CLEAR#1 OpenAI output (observation + tutor content) from the immutable smoke report; the report itself is only read.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ImageContext, ImageObservation, maskReading, safeEnvelope, safeObservation, UNLABELED_NUMBER, type ImageTurnInfo } from "@/mentor/contracts/context";
import { INITIAL_STATE } from "@/mentor/contracts/turn";
import { checkImageDraft } from "@/mentor/core/validate";
import { buildImagePrompt } from "@/mentor/core/compile";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";

const REPORT = JSON.parse(readFileSync("evals/reviews/ta3/ta3-2026-10-12T06-57-32-183Z-live.json", "utf8"));
const unit = REPORT.results[0];
const observation = ImageObservation.parse(unit.observation);
const content = unit.stages[0].content;
const ref0 = content.sections.find((s: { kind: string }) => s.kind === "OBSERVATION").evidence_refs[0] as string;
const [, snapshotId, observationId] = ref0.split(":");
const context = ImageContext.parse({ context_id: `ctx_img_${snapshotId.slice(0, 8)}`, snapshot_id: snapshotId, source_type: "UPLOADED_IMAGE", symbol: null,
  timeframe: null, captured_at: "2026-10-12T06:57:09.000Z", market_time: null, timezone: null, data_status: "UNKNOWN" });
/** The tutor's actual draft, re-validated as the app would; its refs in the ta3-p6 citation form (img:<id>). */
const cite = (refs: string[]) => refs.map((r) => `img:${r.split(":").at(-1)}`);
const sections0 = content.sections.map((s: { evidence_refs: string[] }) => ({ ...s, evidence_refs: cite(s.evidence_refs) }));
const draft = (o: Record<string, unknown> = {}) => JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, sections: sections0, follow_up: content.follow_up,
  evidence_refs: cite(content.evidence_refs), annotation_proposals: [], uncertainties: content.uncertainties, ...o });
const check = (text: string, confirmedLabelIds: string[] = []) =>
  checkImageDraft(text, { state: INITIAL_STATE, action: "EXPLAIN_CHART", lessonIds: [], context, observationId, observation, confirmedLabelIds, qualitative: false });
const digits = /\d/;

describe("image evidence never shows unlabelled price estimates (actual T3-CLEAR output)", () => {
  it("the actual observation carries estimates that the actual tutor cites (the leak the audit found)", () => {
    expect(observation.observations.find((x) => x.id === "obs-2")!.description).toMatch(/sekitar 2345 menuju sekitar 2300/);
    expect(observation.observations.find((x) => x.id === "obs-4")!.description).toMatch(/sekitar 2260/);
    expect(content.sections.flatMap((s: { evidence_refs: string[] }) => s.evidence_refs)).toEqual(expect.arrayContaining([expect.stringMatching(/:obs-2$/), expect.stringMatching(/:obs-4$/)]));
  });

  it("new turn: cited observation evidence keeps the qualitative reading, numbers masked, numeric null", () => {
    const r = check(draft());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const obs = r.outcome.image!.evidence.filter((e) => e.kind === "OBSERVATION");
    expect(obs.map((e) => e.evidence_ref.split(":").at(-1))).toEqual(["obs-1", "obs-2", "obs-3", "obs-4"]);
    for (const e of obs) expect([digits.test(e.text), e.numeric, e.confirmed]).toEqual([false, null, false]);
    expect(obs[1].text).toBe(`Di sisi kiri, candle merah panjang turun dari sekitar ${UNLABELED_NUMBER} menuju sekitar ${UNLABELED_NUMBER}.`);
    expect(obs[3].text).toContain("candle terakhir memiliki ekor atas yang panjang"); // qualitative evidence kept
  });

  it("confirmed price label path unchanged: exact value with user provenance, cited and allowed in the section", () => {
    const tag = observation.readable_labels.find((l) => l.kind === "PRICE_TAG")!;
    const tagRef = `img:${snapshotId}:${observationId}:${tag.id}`;
    const sections = [...sections0, { kind: "OBSERVATION", text: `Label harga yang kamu konfirmasi: ${tag.text}.`, context_ids: [context.context_id], evidence_refs: [`img:${tag.id}`] }];
    const r = check(draft({ sections }), [tag.id]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.outcome.image!.evidence.find((e) => e.evidence_ref === tagRef)).toMatchObject({ kind: "LABEL", text: "2257.83", numeric: 2257.83, confirmed: true });
    // the same value as an unconfirmed label is still refused in tutor text
    expect(check(draft({ sections })).ok).toBe(false);
  });

  it("restore/replay of an envelope stored before the fix: observation evidence masked on read, labels untouched", () => {
    const raw = (id: string) => ({ evidence_ref: `img:${snapshotId}:${observationId}:${id}`, context_id: context.context_id, snapshot_id: snapshotId, observation_id: observationId });
    const old: ImageTurnInfo = { observation_id: observationId, quality: "CLEAR", resolutions: [], evidence: [
      { ...raw("obs-2"), kind: "OBSERVATION", text: observation.observations[1].description, numeric: null, confirmed: false },
      { ...raw("lbl-10"), kind: "LABEL", text: "2257.83", numeric: 2257.83, confirmed: true }] };
    const stored: { content: unknown; image?: ImageTurnInfo } = { content, image: old };
    const env = safeEnvelope(stored);
    expect(env.image!.evidence[0].text).not.toMatch(digits);
    expect(env.image!.evidence[0].text).toContain("candle merah panjang turun");
    expect(env.image!.evidence[1]).toEqual(old.evidence[1]);
    expect(safeEnvelope(null)).toBeNull();
    const text: { content: unknown; image?: ImageTurnInfo } = { content };
    expect(safeEnvelope(text)).toEqual({ content }); // text turns unchanged
    const restored = safeObservation(observation);
    expect(restored.observations.every((x) => !digits.test(x.description))).toBe(true);
    expect(restored.readable_labels).toEqual(observation.readable_labels); // labels keep their confirmation path
  });

  it("mask covers decimals, thousands separators and times; leaves words alone", () => {
    expect(maskReading("dari 64,250.5 ke 2.300,5 pukul 15:00, tiga candle")).toBe(`dari ${UNLABELED_NUMBER} ke ${UNLABELED_NUMBER} pukul ${UNLABELED_NUMBER}, tiga candle`);
  });
});

// D-61 cloud smoke (turn 3c4c2572, CONFIRM 2257.83): Luna garbled the two UUIDs of the long ref in primary AND repair, so the
// turn failed OUTPUT_INVALID (same error in the image turn's primary). Refs below are the stored validation_errors verbatim.
describe("short image refs (ta3-p6): copyable citation, full provenance stored", () => {
  const SNAP = "dc22767a-d98b-43aa-a8fc-d02d87128855", OBS = "d752a2fa-e36a-4579-a620-21a345a3a948";
  const ctx = ImageContext.parse({ ...context, context_id: "ctx_img_dc22767a", snapshot_id: SNAP });
  const tag = observation.readable_labels.find((l) => l.kind === "PRICE_TAG")!;
  const confirm = (refs: string[]) => checkImageDraft(JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, evidence_refs: refs,
    annotation_proposals: [], uncertainties: [], sections: [{ kind: "OBSERVATION", text: `Label harga yang kamu konfirmasi: ${tag.text}.`, context_ids: [ctx.context_id], evidence_refs: refs }] }),
  { state: INITIAL_STATE, action: "ASK", lessonIds: [], context: ctx, observationId: OBS, observation, confirmedLabelIds: [tag.id], qualitative: false });

  it("the prompt shows only short refs, no snapshot/observation UUID to copy", () => {
    const p = buildImagePrompt({ state: INITIAL_STATE, action: "ASK", message: "apa maksudnya price tag itu?", prefs: DEFAULT_PREFERENCES, lessons: [], history: [],
      context: ctx, userClaimed: { symbol: null, timeframe: null }, observationId: OBS, observation, confirmedLabelIds: [tag.id], resolutions: [], qualitative: false });
    const refs = [...p.input.matchAll(/"evidence_ref":"([^"]+)"/g)].map((m) => m[1]);
    expect(refs.length).toBe(observation.observations.length + observation.readable_labels.length + 1);
    for (const r of refs) expect(r).toMatch(/^img:(obs|lbl)-\d+$/);
    expect(p.input).not.toContain(OBS);
    expect(JSON.parse(p.input).DATA.image.confirmed_labels).toEqual([expect.objectContaining({ evidence_ref: `img:${tag.id}`, value: 2257.83 })]);
  });

  it("the smoke's garbled refs stay rejected; the short ref validates and is stored with this turn's full provenance", () => {
    for (const bad of [`img:dc22767a-d98b-43aa-a8fc-d02d-871a3a948:${tag.id}`, `img:${SNAP}:d752a2fa-e36a-4579-a620-21a3a948:${tag.id}`])
      expect(confirm([bad]).ok).toBe(false);
    const r = confirm([`img:${tag.id}`]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const stored = `img:${SNAP}:${OBS}:${tag.id}`;
    expect([r.outcome.content.evidence_refs, r.outcome.content.sections[0].evidence_refs]).toEqual([[stored], [stored]]);
    expect(r.outcome.image!.evidence).toEqual([expect.objectContaining({ evidence_ref: stored, snapshot_id: SNAP, observation_id: OBS, kind: "LABEL", numeric: 2257.83, confirmed: true })]);
  });
});

// D-61 TA5 quality checks (T5-CONFIRM#1/#3, ta3-p6): the tutor cited valid image refs but left context_ids empty
// ("Ref gambar harus memakai context gambar"). IMAGE_CONTEXT_POLICY fills this turn's image context for such sections;
// nothing else is relaxed. Where "10"/"4" came from in #3 is not known (its output was not stored).
describe("image context normalization (fill-empty-image-context-v1)", () => {
  const SNAP = "dc22767a-d98b-43aa-a8fc-d02d87128855", OBS = "d752a2fa-e36a-4579-a620-21a345a3a948";
  const ctx = ImageContext.parse({ ...context, context_id: "ctx_img_dc22767a", snapshot_id: SNAP });
  const tag = observation.readable_labels.find((l) => l.kind === "PRICE_TAG")!;
  const run = (sections: { kind: string; text: string; context_ids: string[]; evidence_refs: string[] }[], confirmed = [tag.id]) =>
    checkImageDraft(JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, annotation_proposals: [], uncertainties: [],
      evidence_refs: [...new Set(sections.flatMap((s) => s.evidence_refs))], sections }),
    { state: INITIAL_STATE, action: "ASK", lessonIds: [], context: ctx, observationId: OBS, observation, confirmedLabelIds: confirmed, qualitative: false });
  const errs = (r: ReturnType<typeof run>) => (r.ok ? [] : r.errors).join(" | ");

  it("empty context_ids + a valid ref of this turn: the image context is filled by the server; provenance stays full", () => {
    const r = run([{ kind: "OBSERVATION", text: `Price tag pada cuplikan menunjukkan ${tag.text}.`, context_ids: [], evidence_refs: [`img:${tag.id}`, "img:obs-1"] },
      { kind: "SUMMARY", text: "Ini label pada gambar, bukan harga live.", context_ids: [], evidence_refs: [] }]);
    expect(r.ok, errs(r)).toBe(true);
    if (!r.ok) return;
    expect(r.outcome.content.sections.map((s) => s.context_ids)).toEqual([[ctx.context_id], []]); // only the section that cites the image
    expect(r.outcome.content.sections[0].evidence_refs).toEqual([`img:${SNAP}:${OBS}:${tag.id}`, `img:${SNAP}:${OBS}:obs-1`]);
    expect(r.outcome.image!.evidence.find((e) => e.kind === "LABEL")).toMatchObject({ snapshot_id: SNAP, observation_id: OBS, numeric: 2257.83, confirmed: true });
  });

  it("explicit wrong context, foreign or garbled refs, and unsupported numbers 10/4 stay rejected", () => {
    expect(errs(run([{ kind: "OBSERVATION", text: "Candle turun.", context_ids: ["ctx_text"], evidence_refs: ["img:obs-1"] }]))).toMatch(/context_id tidak dikenal: ctx_text/);
    expect(errs(run([{ kind: "OBSERVATION", text: "Candle turun.", context_ids: ["ctx_img_other"], evidence_refs: ["img:obs-1"] }]))).toMatch(/context_id tidak dikenal/);
    for (const bad of [`img:${SNAP}:${OBS}:obs-1`, "img:obs-99", `img:dc22767a-d98b-43aa-a8fc-d02d-871a3a948:${tag.id}`]) {
      const e = errs(run([{ kind: "OBSERVATION", text: "Candle turun.", context_ids: [], evidence_refs: [bad] }]));
      expect(e).toMatch(/evidence_ref tidak dikenal/); // no context is filled for a ref that is not this turn's
      expect(e).toMatch(/OBSERVATION wajib context dan ref gambar/);
    }
    for (const text of ["Label lbl-10 dan obs-4 terlihat.", "Ada 10 candle dan 4 sumbu.", `Price tag ${tag.text}, candle ke-10.`]) {
      const e = errs(run([{ kind: "OBSERVATION", text, context_ids: [], evidence_refs: [`img:${tag.id}`, "img:obs-4"] }]));
      // price-number-auto-v3: "lbl-10" / "ke-10" read as -10 (attached sign after a letter); either way unsupported → rejected
      expect(e, text).toMatch(/Angka -?10 tanpa label gambar terkonfirmasi/);
    }
    expect(errs(run([{ kind: "OBSERVATION", text: `Price tag ${tag.text}.`, context_ids: [], evidence_refs: [`img:${tag.id}`] }], []))).toMatch(/2257\.83/); // unconfirmed
  });

  it("T5-CONFIRM#1/#2 stored results (validated before the policy) re-validate to identical content and evidence", () => {
    for (const f of ["T5-CONFIRM_1", "T5-CONFIRM_2"]) {
      const u = JSON.parse(readFileSync(`evals/reviews/ta3/units/5b2d7aab-4d88-4ca7-8a76-f6e3024e07b0-${f}.json`, "utf8")).result;
      const st = u.stages.find((s: { stage: string }) => s.stage === "CONFIRM");
      const [, snap, obsId] = (st.image.evidence[0].evidence_ref as string).split(":");
      const c = ImageContext.parse({ ...context, context_id: `ctx_img_${snap.slice(0, 8)}`, snapshot_id: snap });
      const short = (rs: string[]) => rs.map((r) => `img:${r.split(":").at(-1)}`);
      const confirmed = st.image.evidence.filter((e: { kind: string; confirmed: boolean }) => e.kind === "LABEL" && e.confirmed)
        .map((e: { evidence_ref: string }) => e.evidence_ref.split(":").at(-1));
      const r = checkImageDraft(JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: st.content.follow_up, annotation_proposals: [],
        uncertainties: st.content.uncertainties, evidence_refs: short(st.content.evidence_refs),
        sections: st.content.sections.map((s: { evidence_refs: string[] }) => ({ ...s, evidence_refs: short(s.evidence_refs) })) }),
      { state: INITIAL_STATE, action: "ASK", lessonIds: [], context: c, observationId: obsId, observation: ImageObservation.parse(u.observation), confirmedLabelIds: confirmed, qualitative: false });
      expect(r.ok, f).toBe(true);
      if (!r.ok) continue;
      expect([r.outcome.content.sections, r.outcome.image!.evidence], f).toEqual([st.content.sections, st.image.evidence]);
    }
  });
});

// TA5 pilot T1 (turn 444960dd): the tester confirmed TIMEFRAME lbl-2 "1h" and asked about it; four tutor outputs were
// refused "Angka 1 tanpa label gambar terkonfirmasi" (texts not stored). Only price labels certify numbers, so the
// confirmed label's own text could never be written. A cited, confirmed SYMBOL/TIMEFRAME label may now be quoted as is.
describe("confirmed TIMEFRAME/SYMBOL label quoted as written", () => {
  const SNAP = "30ab785c-7e46-4378-9481-c3d19dd88eda", OBS = "cc6b6928-c09d-4eda-a331-f579bd27d55d";
  const ctx = ImageContext.parse({ ...context, context_id: "ctx_img_30ab785c", snapshot_id: SNAP });
  const tf = observation.readable_labels.find((l) => l.kind === "TIMEFRAME")!;
  const run = (text: string, refs: string[], confirmed = [tf.id], kind = "SUMMARY") => checkImageDraft(JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null,
    follow_up: null, annotation_proposals: [], uncertainties: [], evidence_refs: refs, sections: [{ kind, text, context_ids: [ctx.context_id], evidence_refs: refs }] }),
  { state: INITIAL_STATE, action: "ASK", lessonIds: [], context: ctx, observationId: OBS, observation, confirmedLabelIds: confirmed, qualitative: false });
  const errs = (r: ReturnType<typeof run>) => (r.ok ? "" : r.errors.join(" | "));

  it("the confirmed, cited label text passes in SUMMARY/OBSERVATION/INTERPRETATION; provenance is the label", () => {
    expect(tf.text).toBe("1h");
    for (const kind of ["SUMMARY", "OBSERVATION", "INTERPRETATION"]) {
      const r = run("Timeframe 1h berarti setiap candle merangkum pergerakan harga selama satu jam.", [`img:${tf.id}`], [tf.id], kind);
      expect(r.ok, `${kind}: ${errs(r)}`).toBe(true);
      if (r.ok) expect(r.outcome.image!.evidence).toEqual([expect.objectContaining({ kind: "LABEL", text: "1h", confirmed: true, evidence_ref: `img:${SNAP}:${OBS}:${tf.id}` })]);
    }
    const sym = observation.readable_labels.find((l) => l.kind === "SYMBOL")!;
    const both = run(`Simbol ${sym.text} dengan timeframe 1h.`, [`img:${sym.id}`, `img:${tf.id}`], [sym.id, tf.id]);
    expect(both.ok, errs(both)).toBe(true);
  });

  it("still refused: not cited, not confirmed, other spellings, and the digit used as a price", () => {
    expect(errs(run("Timeframe 1h berarti satu jam.", []))).toMatch(/Angka 1 tanpa label/); // not cited
    expect(errs(run("Timeframe 1h berarti satu jam.", [`img:${tf.id}`], []))).toMatch(/Angka 1 (berasal dari label gambar yang belum dikonfirmasi|tanpa label)/);
    expect(errs(run("Setiap candle mewakili 1 jam.", [`img:${tf.id}`]))).toMatch(/Angka 1 tanpa label/);
    expect(errs(run("Harga terlihat berada di 1.", [`img:${tf.id}`]))).toMatch(/Angka 1 tanpa label/); // D-59: metadata never certifies a price
    expect(errs(run("Harga 1h1 atau 11h.", [`img:${tf.id}`]))).toMatch(/Angka/); // only the exact token
    expect(errs(run("Timeframe 1h.5 berarti apa?", [`img:${tf.id}`]))).toMatch(/Angka/);
    expect(errs(run("Timeframe 1h berarti satu jam.", ["img:lbl-99"]))).toMatch(/evidence_ref tidak dikenal/); // foreign ref
    const tag = observation.readable_labels.find((l) => l.kind === "PRICE_TAG")!;
    expect(run(`Timeframe 1h; price tag ${tag.text}.`, [`img:${tf.id}`, `img:${tag.id}`], [tf.id, tag.id]).ok).toBe(true); // valid price still certified
  });
});

// External review of 4c1e852 (docs/reviews/TA5-TIMEFRAME-FIX-EXTERNAL-REVIEW.md): v1 exempted every confirmed non-price label,
// so OTHER/TIME_AXIS — and any purely numeric metadata — could "certify" a price. v2: only letter-bearing SYMBOL/TIMEFRAME.
describe("metadata quote boundary (quote-confirmed-meta-label-v2, reviewer's reproducer)", () => {
  const ctx = ImageContext.parse({ context_id: "ctx_img_30ab785c", snapshot_id: "30ab785c-7e46-4378-9481-c3d19dd88eda", source_type: "UPLOADED_IMAGE", symbol: null,
    timeframe: null, captured_at: "2026-10-14T12:00:00Z", market_time: null, timezone: null, data_status: "UNKNOWN" });
  const run = (kind: "OTHER" | "TIME_AXIS" | "SYMBOL" | "TIMEFRAME", label: string, text: string) => {
    const obs = ImageObservation.parse({ quality: "CLEAR", symbol_label: kind === "SYMBOL" ? "lbl-1" : null, timeframe_label: kind === "TIMEFRAME" ? "lbl-1" : null,
      observations: [{ id: "obs-1", description: "Candle merah terlihat.", region: { x: 0.1, y: 0.1, w: 0.1, h: 0.1 } }],
      readable_labels: [{ id: "lbl-1", kind, text: label, region: { x: 0.1, y: 0.1, w: 0.1, h: 0.1 } }], uncertainties: [], needs_clarification: false });
    return checkImageDraft(JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, annotation_proposals: [], uncertainties: [],
      evidence_refs: ["img:lbl-1"], sections: [{ kind: "SUMMARY", text, context_ids: [ctx.context_id], evidence_refs: ["img:lbl-1"] }] }),
    { state: INITIAL_STATE, action: "ASK", lessonIds: [], context: ctx, observationId: "cc6b6928-c09d-4eda-a331-f579bd27d55d", observation: obs, confirmedLabelIds: ["lbl-1"], qualitative: false });
  };
  it("allows a cited confirmed TIMEFRAME 1h; refuses it as a bare price 1", () => {
    expect(run("TIMEFRAME", "1h", "Timeframe 1h berarti satu jam.").ok).toBe(true);
    expect(run("TIMEFRAME", "1h", "Harga berada di 1.").ok).toBe(false);
  });
  for (const kind of ["OTHER", "TIME_AXIS", "SYMBOL"] as const)
    it(`a numeric ${kind} label never certifies a price`, () => {
      const r = run(kind, "9999", "Harga pada cuplikan adalah 9999.");
      expect(r.ok ? "ACCEPTED" : r.errors.join(" | ")).toMatch(/Angka 9999 tanpa label gambar terkonfirmasi/);
    });
  it("a numeric TIMEFRAME label is not quotable either", () => expect(run("TIMEFRAME", "15", "Timeframe 15.").ok).toBe(false));
});

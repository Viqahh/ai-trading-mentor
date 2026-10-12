// D-61 audit finding 1: price estimates in observer descriptions must never become user-visible evidence. Uses the actual
// T3-CLEAR#1 OpenAI output (observation + tutor content) from the immutable smoke report; the report itself is only read.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ImageContext, ImageObservation, maskReading, safeEnvelope, safeObservation, UNLABELED_NUMBER, type ImageTurnInfo } from "@/mentor/contracts/context";
import { INITIAL_STATE } from "@/mentor/contracts/turn";
import { checkImageDraft } from "@/mentor/core/validate";

const REPORT = JSON.parse(readFileSync("evals/reviews/ta3/ta3-2026-10-12T06-57-32-183Z-live.json", "utf8"));
const unit = REPORT.results[0];
const observation = ImageObservation.parse(unit.observation);
const content = unit.stages[0].content;
const ref0 = content.sections.find((s: { kind: string }) => s.kind === "OBSERVATION").evidence_refs[0] as string;
const [, snapshotId, observationId] = ref0.split(":");
const context = ImageContext.parse({ context_id: `ctx_img_${snapshotId.slice(0, 8)}`, snapshot_id: snapshotId, source_type: "UPLOADED_IMAGE", symbol: null,
  timeframe: null, captured_at: "2026-10-12T06:57:09.000Z", market_time: null, timezone: null, data_status: "UNKNOWN" });
/** The tutor's actual draft, re-validated as the app would. */
const draft = (o: Record<string, unknown> = {}) => JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, sections: content.sections, follow_up: content.follow_up,
  evidence_refs: content.evidence_refs, annotation_proposals: [], uncertainties: content.uncertainties, ...o });
const check = (text: string, confirmedLabelIds: string[] = []) =>
  checkImageDraft(text, { state: INITIAL_STATE, action: "EXPLAIN_CHART", lessonIds: [], context, observationId, observation, confirmedLabelIds });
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
    const sections = [...content.sections, { kind: "OBSERVATION", text: `Label harga yang kamu konfirmasi: ${tag.text}.`, context_ids: [context.context_id], evidence_refs: [tagRef] }];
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

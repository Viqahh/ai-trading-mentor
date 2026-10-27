// ta3-o3 / ta3-p10 (REAL_IMAGE_EVAL R06/R08): one main chart panel per explanation; label kinds for bid/ask vs spread/OHLC/volume.
// Prompt strings + payload + the unchanged validator. Synthetic observations only: this proves plumbing and rules, never that a
// real model complies (that needs an approved live run).
import { describe, expect, it } from "vitest";
import { ImageContext, ImageObservation } from "@/mentor/contracts/context";
import { INITIAL_STATE } from "@/mentor/contracts/turn";
import { buildImagePrompt, buildObserverPrompt, IMAGE_PROMPT_VERSION, OBSERVER_VERSION } from "@/mentor/core/compile";
import { checkImageDraft } from "@/mentor/core/validate";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";

const region = { x: 0.1, y: 0.1, w: 0.1, h: 0.1 };
const snapshotId = "00000000-0000-4000-8000-000000000001", observationId = "00000000-0000-4000-8000-000000000002";
const context = ImageContext.parse({ context_id: "ctx_img_00000000", snapshot_id: snapshotId, source_type: "UPLOADED_IMAGE", symbol: null, timeframe: null,
  captured_at: "2026-10-15T00:00:00.000Z", market_time: null, timezone: null, data_status: "UNKNOWN" });
const obs = (o: Partial<ImageObservation> & Pick<ImageObservation, "readable_labels" | "observations">) => ImageObservation.parse({
  quality: "CLEAR", symbol_label: null, timeframe_label: null, needs_clarification: false, uncertainties: [], ...o });
const prompt = (observation: ImageObservation, confirmedLabelIds: string[] = []) => buildImagePrompt({ state: INITIAL_STATE, action: "ASK", message: "Jelaskan chart ini.",
  prefs: DEFAULT_PREFERENCES, lessons: [], history: [], context, userClaimed: { symbol: null, timeframe: null }, observationId, observation, confirmedLabelIds, resolutions: [], qualitative: false });
const check = (observation: ImageObservation, d: object, confirmedLabelIds: string[] = []) =>
  checkImageDraft(JSON.stringify(d), { state: INITIAL_STATE, action: "ASK", lessonIds: [], context, observationId, observation, confirmedLabelIds, qualitative: false });
const draft = (sections: { kind: string; text: string; refs: string[] }[], follow_up: string | null = null) => ({ turn_intent: "NEW_QUESTION", assessment: null,
  follow_up, annotation_proposals: [], uncertainties: [], evidence_refs: [], sections: sections.map((s) => ({ kind: s.kind, text: s.text, context_ids: [context.context_id], evidence_refs: s.refs })) });
const PANEL_RULE = "Bila uncertainties menyebut beberapa panel chart utama: jangan menganalisis, membandingkan atau menggabungkan panel; follow_up adalah satu permintaan agar user memilih atau mengirim satu panel chart.";

describe("ta3-o3 observer rules", () => {
  const sys = buildObserverPrompt().system;
  it("versions bumped for the changed prompts only", () => expect([OBSERVER_VERSION, IMAGE_PROMPT_VERSION]).toEqual(["ta3-o4", "ta3-p16"]));
  it("several main chart panels → needs_clarification + uncertainty; indicator/volume panels are not main panels", () => {
    expect(sys).toContain("Bila gambar memuat lebih dari satu panel chart harga utama");
    expect(sys).toContain("needs_clarification true dan tulis di uncertainties bahwa gambar memuat beberapa panel chart utama");
    expect(sys).toContain("Panel indikator atau volume di bawah satu chart bukan panel chart utama.");
  });
  it("label kinds: PRICE_AXIS only on the price scale; bid/ask box prices PRICE_TAG; spread/OHLC/volume header OTHER", () => {
    expect(sys).toContain("PRICE_AXIS (hanya angka yang berada pada skala sumbu harga)");
    expect(sys).toContain("termasuk angka harga di dalam kotak bid/ask atau jual/beli");
    expect(sys).toContain("Spread, nilai OHLC/perubahan di header dan volume header bukan PRICE_AXIS/PRICE_TAG: gunakan OTHER.");
  });
});

describe("tutor data and validator (ta3-p10)", () => {
  const oneWithIndicator = obs({ observations: [{ id: "obs-1", description: "Satu chart candle naik bertahap.", region },
    { id: "obs-2", description: "Panel indikator RSI di bawah chart yang sama.", region }], readable_labels: [{ id: "lbl-1", kind: "INDICATOR", text: "RSI 14", region }] });
  const twoPanels = obs({ needs_clarification: true, uncertainties: ["Gambar memuat dua panel chart harga utama berdampingan; satu panel perlu dipilih."],
    observations: [{ id: "obs-1", description: "Panel kiri: candle turun lalu naik.", region }, { id: "obs-2", description: "Panel kanan: candle naik lalu turun.", region }],
    readable_labels: [] });

  it("one chart + indicator panel: no clarification branch; ordinary explanation accepted", () => {
    const p = prompt(oneWithIndicator);
    expect(p.system).not.toContain("PEMBACA GAMBAR MEMINTA KLARIFIKASI");
    expect(JSON.parse(p.input).DATA.image.observer_needs_clarification).toBe(false);
    expect(check(oneWithIndicator, draft([{ kind: "OBSERVATION", text: "Pada cuplikan, candle naik bertahap dengan panel indikator di bawahnya.", refs: ["img:obs-1", "img:obs-2"] }])).ok).toBe(true);
  });

  it("two main panels: the tutor receives the flag and the uncertainty text (regions are not in the tutor payload) and the single-panel rule", () => {
    const p = prompt(twoPanels);
    const d = JSON.parse(p.input).DATA.image;
    expect(d.observer_needs_clarification).toBe(true);
    expect(d.image_observation_untrusted.uncertainties).toEqual(["Gambar memuat dua panel chart harga utama berdampingan; satu panel perlu dipilih."]);
    expect(JSON.stringify(d.image_observation_untrusted.observations)).not.toContain("region");
    expect(p.system).toContain(PANEL_RULE);
    const ask = check(twoPanels, draft([{ kind: "OBSERVATION", text: "Pada cuplikan ada dua panel chart utama, jadi belum bisa dijelaskan sebagai satu chart.", refs: ["img:obs-1", "img:obs-2"] }],
      "Panel mana yang ingin kamu bahas? Kirim satu panel chart saja."));
    expect(ask.ok).toBe(true);
  });

  const header = obs({ observations: [{ id: "obs-1", description: "Header dengan kotak jual/beli.", region }],
    readable_labels: [{ id: "lbl-1", kind: "PRICE_TAG", text: "4.150,910", region }, { id: "lbl-2", kind: "OTHER", text: "53,0", region }, { id: "lbl-3", kind: "PRICE_TAG", text: "4.151,440", region }] });
  const say = (text: string, refs: string[]) => draft([{ kind: "SUMMARY", text, refs }]);
  it("spread (OTHER) never certifies a number even when confirmed and cited; a confirmed+cited bid/ask PRICE_TAG does", () => {
    const spread = check(header, say("Spread 53,0 pada cuplikan.", ["img:lbl-2"]), ["lbl-2"]);
    expect(spread.ok ? [] : spread.errors).toContain("Angka 53,0 tanpa label gambar terkonfirmasi");
    expect(check(header, say("Kotak jual menunjukkan 4.150,910 pada cuplikan.", ["img:lbl-1"]), ["lbl-1"]).ok).toBe(true);
  });
  it("prices without confirmation stay forbidden (uncited, unconfirmed, anywhere)", () => {
    const e = (r: ReturnType<typeof check>) => (r.ok ? [] : r.errors);
    expect(e(check(header, say("Kotak beli 4.151,440 pada cuplikan.", ["img:lbl-3"]), []))).toContain("Angka 4.151,440 berasal dari label gambar yang belum dikonfirmasi");
    expect(e(check(header, say("Kotak jual 4.150,910 pada cuplikan.", ["img:obs-1"]), ["lbl-1"]))).toContain("Angka 4.150,910 tanpa label gambar terkonfirmasi");
    expect(e(check(header, { ...say("Pada cuplikan.", ["img:obs-1"]), follow_up: "Apakah 4.151,440 penting?" }, ["lbl-1"])))
      .toContain("Angka 4.151,440 berasal dari label gambar yang belum dikonfirmasi");
  });
});

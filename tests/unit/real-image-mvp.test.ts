// D-66 real-image MVP: images other than the REVIEWED clear fixture are explained qualitatively. Reproducers of the Codex review
// of ab288a4 (synthetic answers, not real model output). Text and clear keep the old behaviour.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ImageContext, ImageObservation } from "@/mentor/contracts/context";
import { INITIAL_STATE } from "@/mentor/contracts/turn";
import { checkImageDraft } from "@/mentor/core/validate";
import { checkConfirmation, type ImageSelector } from "@/mentor/image-turn";
import { CLEAR_FIXTURE, pngSha256, priceConfirmable, reviewedImageSha256 } from "@/mentor/context/reviewed-image";
import { allowedImageSha256 } from "@/mentor/core/local-live";
import { generate, type ModelConfig } from "@/mentor/core/generate";
import type { Provider } from "@/mentor/providers/gemini";

const region = { x: 0.1, y: 0.1, w: 0.1, h: 0.1 };
const snapshotId = "00000000-0000-4000-8000-000000000001", observationId = "00000000-0000-4000-8000-000000000002";
const context = ImageContext.parse({ context_id: "ctx_img_00000000", snapshot_id: snapshotId, source_type: "UPLOADED_IMAGE", symbol: null, timeframe: null,
  captured_at: "2026-10-15T00:00:00.000Z", market_time: null, timezone: null, data_status: "UNKNOWN" });
// R06-like header: bid/ask PRICE_TAG, spread misread as PRICE_AXIS (the observer's kind is never verified)
const observation = ImageObservation.parse({ quality: "PARTIAL", symbol_label: "lbl-1", timeframe_label: "lbl-2", needs_clarification: false, uncertainties: [],
  observations: [{ id: "obs-1", description: "Candle turun lalu naik.", region }],
  readable_labels: [{ id: "lbl-1", kind: "SYMBOL", text: "Emas / Dollar A.S.", region }, { id: "lbl-2", kind: "TIMEFRAME", text: "1D", region },
    { id: "lbl-3", kind: "PRICE_TAG", text: "4.150,910", region }, { id: "lbl-4", kind: "PRICE_AXIS", text: "53,0", region }] });
const draft = (kind: string, text: string, extra: Record<string, unknown> = {}) => JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null,
  annotation_proposals: [], uncertainties: [], evidence_refs: [],
  sections: [{ kind: "OBSERVATION", text: "Pada cuplikan, candle turun lalu naik.", context_ids: [context.context_id], evidence_refs: ["img:obs-1"] },
    ...(kind ? [{ kind, text, context_ids: kind === "SUMMARY" ? [context.context_id] : [], evidence_refs: kind === "SUMMARY" ? ["img:obs-1"] : [] }] : [])], ...extra });
const check = (d: string, qualitative: boolean, confirmedLabelIds: string[] = []) => {
  const r = checkImageDraft(d, { state: INITIAL_STATE, action: "ASK", lessonIds: [], context, observationId, observation, confirmedLabelIds, qualitative });
  return r.ok ? [] : r.errors;
};
const PRICE = "Harga pada cuplikan adalah 9999.";

describe("D-66 output guard (Codex reproducer table)", () => {
  const where: [string, string][] = [["SUMMARY", draft("SUMMARY", PRICE)], ["SCENARIO", draft("SCENARIO", PRICE)], ["LEARNING_NOTE", draft("LEARNING_NOTE", PRICE)],
    ["INVALIDATION", draft("INVALIDATION", PRICE)], ["follow_up", draft("", "", { follow_up: "Apakah 9999 penting?" })], ["uncertainties", draft("", "", { uncertainties: [PRICE] })]];
  it("qualitative image: a number in any prose location is rejected", () => {
    for (const [name, d] of where) expect(check(d, true), name).toContain("Angka 9999 tidak boleh ditulis: gambar ini hanya dijelaskan secara kualitatif");
  });
  it("reviewed image (clear) keeps the old rule: only the priced sections are guarded", () => {
    expect(where.map(([n, d]) => [n, check(d, false).length > 0])).toEqual([["SUMMARY", true], ["SCENARIO", false], ["LEARNING_NOTE", false], ["INVALIDATION", false],
      ["follow_up", false], ["uncertainties", false]]);
  });
  it("a qualitative answer with valid refs (and confirmed metadata) is accepted", () => {
    expect(check(draft("", ""), true, ["lbl-1", "lbl-2"])).toEqual([]);
    expect(check(draft("", "", { follow_up: "Bisa kirim satu panel chart saja?" }), true)).toEqual([]);
  });
  it("digits of confirmed metadata are not quoted either (structured facts in the UI instead)", () => {
    expect(check(draft("SUMMARY", "Timeframe 1D pada cuplikan."), true, ["lbl-2"]).join(" ")).toMatch(/Angka 1 tidak boleh ditulis/);
  });
});

describe("D-66 confirmation guard (server-side, shared by app and runner)", () => {
  const sel = (label_ids: string[]): ImageSelector => ({ source_type: "UPLOADED_IMAGE", attachment_id: snapshotId, user_symbol: null, user_timeframe: null,
    confirmed: { observation_id: "o1", label_ids } });
  const obs = { id: "o1", payload: observation };
  it("misread spread (PRICE_AXIS) or a bid/ask PRICE_TAG cannot be confirmed on a non-reviewed image; metadata can", () => {
    for (const ids of [["lbl-4"], ["lbl-3"], ["lbl-1", "lbl-4"]])
      expect(() => checkConfirmation(sel(ids), obs, false), ids.join()).toThrow(/tidak bisa dikonfirmasi sebagai harga/);
    expect(() => checkConfirmation(sel(["lbl-1", "lbl-2"]), obs, false)).not.toThrow();
  });
  it("on the reviewed image prices stay confirmable", () => expect(() => checkConfirmation(sel(["lbl-3"]), obs, true)).not.toThrow());
});

describe("D-66 hash contract (one neutral helper; upload = runner = permit)", () => {
  const raw = readFileSync(CLEAR_FIXTURE);
  it("the reviewed hash is the processImage PNG hash; the raw file hash is not reviewed; missing → false", async () => {
    const reviewed = await reviewedImageSha256();
    expect(await pngSha256("image/png", raw)).toBe(reviewed); // runner snapshots hash fixtures this way
    expect(await allowedImageSha256()).toBe(reviewed); // the live permit uses the same helper
    expect(await priceConfirmable(reviewed)).toBe(true);
    expect(await priceConfirmable(createHash("sha256").update(raw).digest("hex"))).toBe(false);
    for (const x of [null, undefined, ""]) expect(await priceConfirmable(x)).toBe(false);
  });
});

// Codex review of df3e136: the qualitative guard must catch every Unicode numeric character, not only ASCII price tokens.
describe("D-66 v2: non-ASCII numerals are rejected in qualitative mode (every prose location, primary and repair)", () => {
  const FORMS: [string, string][] = [["ASCII", "9999"], ["fullwidth", "\uFF19\uFF19\uFF19\uFF19"], ["Arabic-Indic", "\u0669\u0669\u0669\u0669"],
    ["Extended Arabic-Indic", "\u06F9\u06F9\u06F9\u06F9"], ["Devanagari", "\u096F\u096F\u096F\u096F"], ["superscript", "\u00B2"], ["Roman numeral", "\u216B"]];
  const at = (where: string, text: string) => where === "follow_up" ? draft("", "", { follow_up: `Apakah ${text} penting?` })
    : where === "uncertainties" ? draft("", "", { uncertainties: [text] }) : draft(where, text);
  it("each numeral form is rejected in SUMMARY, SCENARIO, LEARNING_NOTE, INVALIDATION, follow_up and uncertainties", () => {
    for (const [name, n] of FORMS) for (const where of ["SUMMARY", "SCENARIO", "LEARNING_NOTE", "INVALIDATION", "follow_up", "uncertainties"])
      expect(check(at(where, `Harga pada cuplikan ${n}.`), true).some((e) => e.includes("tidak boleh ditulis: gambar ini hanya dijelaskan secara kualitatif")), `${name} @ ${where}`).toBe(true);
  });
  it("primary and repair with Unicode numerals both fail; a numeral-free repair passes (same validator through generate)", async () => {
    const cfg: ModelConfig = { primaryModel: "luna", fallbackModel: "x", fallbackEnabled: false, attemptDeadlineMs: 30_000, primaryTimeoutMs: 20_000, minSecondCallMs: 0, maxOutputTokens: 2400 };
    const run = async (answers: string[]) => {
      const p: Provider = async () => ({ text: answers.shift()!, inputTokens: 10, outputTokens: 5 });
      return generate(p, cfg, { system: "S", input: "{}", jsonSchema: {} }, (t) => {
        const r = checkImageDraft(t, { state: INITIAL_STATE, action: "ASK", lessonIds: [], context, observationId, observation, confirmedLabelIds: [], qualitative: true });
        return r;
      });
    };
    const bad = await run([at("SCENARIO", "Harga \uFF19\uFF19\uFF19\uFF19."), at("uncertainties", "Level \u0669\u0669.")]);
    expect([bad.ok, bad.calls.map((c) => c.outcome)]).toEqual([false, ["INVALID", "INVALID"]]);
    const fixed = await run([at("follow_up", "\u216B"), draft("", "")]);
    expect([fixed.ok, fixed.calls.map((c) => c.outcome)]).toEqual([true, ["INVALID", "OK"]]);
  });
  it("clear/text behaviour unchanged: the reviewed image still allows non-ASCII text outside priced sections", () => {
    expect(check(at("SCENARIO", "Contoh \uFF19\uFF19."), false)).toEqual([]);
  });
});

// D-97: Production beta turn b1d2d8b4 (18 Nov 2026, fixtures/ta3/clear.png). The observer read SYMBOL "WETH/USDC" and
// TIMEFRAME "1h", but the tutor answered that neither could be determined and asked nothing, so the reading never reached
// the user. "Read but unconfirmed" must be told apart from "unreadable", without turning either into a verified fact.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ImageContext, ImageObservation, type MetadataResolution } from "@/mentor/contracts/context";
import { INITIAL_STATE } from "@/mentor/contracts/turn";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";
import { buildImagePrompt } from "@/mentor/core/compile";
import { checkImageDraft } from "@/mentor/core/validate";
import { unconfirmedMetaText } from "@/mentor/ui/ImageUI";

const STORED = JSON.parse(readFileSync("evals/reviews/ta3/beta-b1d2d8b4-observation.json", "utf8"));
const observation = ImageObservation.parse(STORED.observation);
const snapshotId = "be9c6758-577d-4cfd-97c4-dd9d12b41db2", observationId = "5445702a-99d2-437e-ba20-ff4417cd38cf";
const context = ImageContext.parse({ context_id: `ctx_img_${snapshotId.slice(0, 8)}`, snapshot_id: snapshotId, source_type: "UPLOADED_IMAGE",
  symbol: null, timeframe: null, captured_at: "2026-11-18T02:51:41.427Z", market_time: null, timezone: null, data_status: "UNKNOWN" });
const ASKED = "Dari gambar chart ini saja, sebutkan simbol, timeframe, label harga pada sumbu, harga terakhir yang tertera, dan jumlah candle yang terlihat.";
const res = (field: "symbol" | "timeframe", choice: "LABEL" | "CLAIM" | "UNKNOWN", value: string | null): MetadataResolution =>
  ({ field, choice, value, observation_id: observationId, turn_id: "t" });
const prompt = (o: { confirmedLabelIds?: string[]; resolutions?: MetadataResolution[]; userClaimed?: { symbol: string | null; timeframe: string | null } } = {}) => buildImagePrompt({
  state: INITIAL_STATE, action: "ASK", message: ASKED, prefs: DEFAULT_PREFERENCES, lessons: [], history: [], context,
  userClaimed: { symbol: null, timeframe: null }, observationId, observation, confirmedLabelIds: [], resolutions: [], qualitative: false, ...o });
const view = (o: { confirmed?: boolean; resolutions?: { field: "symbol" | "timeframe"; effective: boolean }[] } = {}) => ({
  snapshot_id: snapshotId, attachment: { available: true } as never, user_claimed: null, price_confirmable: true,
  observations: [{ id: observationId, payload: observation, active: true }],
  resolutions: (o.resolutions ?? []).map((r) => ({ ...r, choice: "LABEL" as const, value: "WETH/USDC", turn_id: "t", observation_id: observationId })),
});

describe("the stored reading of turn b1d2d8b4", () => {
  it("did read symbol and timeframe, and the user had confirmed nothing", () => {
    expect(observation.quality).toBe("CLEAR");
    const text = (id: string | null) => observation.readable_labels.find((l) => l.id === id)?.text;
    expect([text(observation.symbol_label), text(observation.timeframe_label)]).toEqual(["WETH/USDC", "1h"]);
  });
});

describe("prompt", () => {
  it("tells the tutor the candidates are read-but-unconfirmed, forbids 'unreadable', and asks for one confirmation step", () => {
    const s = prompt().system;
    expect(s).toContain("KANDIDAT SYMBOL DAN TIMEFRAME BELUM DIKONFIRMASI");
    expect(s).toContain("img:lbl-1 dan img:lbl-2");
    expect(s).toMatch(/Jangan menulis bahwa symbol dan timeframe tidak terbaca/);
    expect(s).toContain("Periksa label");
    expect(s).toMatch(/Jangan menganggapnya terverifikasi/); // still not a fact
    expect(s).toMatch(/tanpa menyalin teks atau angka labelnya/); // the app prints the exact text, not the model
  });

  it("is silent once the user confirmed the labels, or a resolution settles the field", () => {
    expect(prompt({ confirmedLabelIds: ["lbl-1", "lbl-2"] }).system).not.toContain("BELUM DIKONFIRMASI:");
    const resolved = [res("symbol", "LABEL", "WETH/USDC"), res("timeframe", "UNKNOWN", null)];
    expect(prompt({ resolutions: resolved }).system).not.toContain("BELUM DIKONFIRMASI:");
  });

  it("does not ask again for metadata the user already wrote, and a resolution still outranks that claim", () => {
    const claimed = { symbol: "XAUUSD", timeframe: null };
    const s = prompt({ userClaimed: claimed }).system;
    expect(s).toContain("KANDIDAT TIMEFRAME BELUM DIKONFIRMASI"); // timeframe is still open
    expect(s).not.toContain("KANDIDAT SYMBOL");
    // UNKNOWN settles symbol as unknown; the dropped claim does not reopen the invitation either
    expect(prompt({ userClaimed: claimed, resolutions: [res("symbol", "UNKNOWN", null)] }).system).not.toContain("KANDIDAT SYMBOL");
  });

  it("names only the field that is still open", () => {
    const s = prompt({ resolutions: [res("symbol", "CLAIM", "XAUUSD")] }).system;
    expect(s).toContain("KANDIDAT TIMEFRAME BELUM DIKONFIRMASI");
    expect(s).toContain("(img:lbl-2)");
  });
});

describe("validator keeps the price and provenance rules while the candidate is unconfirmed", () => {
  const draft = (o: Record<string, unknown>) => JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, annotation_proposals: [],
    uncertainties: [], evidence_refs: [], follow_up: null, sections: [], ...o });
  const check = (text: string, confirmedLabelIds: string[] = []) => checkImageDraft(text,
    { state: INITIAL_STATE, action: "ASK", lessonIds: [], context, observationId, observation, confirmedLabelIds, qualitative: false });
  const section = (text: string, refs: string[]) => ({ kind: "SUMMARY", text, context_ids: [context.context_id], evidence_refs: refs });

  it("refuses the unconfirmed price tag and the unconfirmed timeframe digits, cited or not", () => {
    const r = check(draft({ sections: [section("Harga terakhir pada label adalah 2257,83.", ["img:lbl-12"])] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toMatch(/belum dikonfirmasi|tanpa label gambar terkonfirmasi/);
    const t = check(draft({ sections: [section("Timeframe terbaca 1h pada label.", ["img:lbl-2"])] }));
    expect(t.ok).toBe(false);
  });

  it("accepts the qualitative wording the new rule asks for: cite the label, write no value", () => {
    const r = check(draft({ sections: [section("Pembacaan gambar memuat label symbol dan timeframe, tetapi keduanya belum kamu konfirmasi, jadi belum dipakai sebagai fakta.", ["img:lbl-1", "img:lbl-2"])],
      follow_up: "Mau konfirmasi label symbol dan timeframe lewat Periksa label?" }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.outcome.image!.evidence.map((e) => [e.text, e.confirmed])).toEqual([["WETH/USDC", false], ["1h", false]]);
  });

  it("quotes the confirmed symbol only after the user confirms it", () => {
    const d = draft({ sections: [section("Label WETH/USDC yang kamu konfirmasi dipakai sebagai symbol.", ["img:lbl-1"])] });
    expect(check(d).ok).toBe(false); // unconfirmed: the text is not quotable
    expect(check(d, ["lbl-1"]).ok).toBe(true);
  });
});

describe("the new ban leaves the user's own metadata alone", () => {
  const draft = (text: string, refs: string[] = []) => JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, annotation_proposals: [],
    uncertainties: [], evidence_refs: [], follow_up: null,
    sections: [{ kind: "SUMMARY", text, context_ids: [context.context_id], evidence_refs: refs }] });
  const check = (text: string, o: Partial<Parameters<typeof checkImageDraft>[1]> = {}) => checkImageDraft(text,
    { state: INITIAL_STATE, action: "ASK", lessonIds: [], context, observationId, observation, confirmedLabelIds: [], qualitative: false, ...o });

  it("a LABEL resolution lets the answer name the value the user chose", () => {
    expect(check(draft("Symbol WETH/USDC yang kamu pilih dari label dipakai sebagai identitas chart.")).ok).toBe(false);
    expect(check(draft("Symbol WETH/USDC yang kamu pilih dari label dipakai sebagai identitas chart."),
      { resolutions: [res("symbol", "LABEL", "WETH/USDC")] }).ok).toBe(true);
  });

  it("a CLAIM resolution and a plain user claim keep their attribution", () => {
    expect(check(draft("Aset WETH/USDC yang kamu sebut dipakai sebagai konteks."),
      { resolutions: [res("symbol", "CLAIM", "WETH/USDC")] }).ok).toBe(true);
    expect(check(draft("Aset WETH/USDC yang kamu sebut dipakai sebagai konteks."),
      { userClaimed: { symbol: "WETH/USDC", timeframe: null } }).ok).toBe(true);
  });

  it("UNKNOWN keeps the field unknown but never makes the rejected text unsayable", () => {
    const r = check(draft("Symbol chart ini belum diketahui, jadi penjelasannya tetap visual."),
      { resolutions: [res("symbol", "UNKNOWN", null)] });
    expect(r.ok).toBe(true);
    // the label text itself is still not an established fact for a field nobody settled
    expect(check(draft("Timeframe pada label adalah WETH/USDC."), { resolutions: [res("symbol", "UNKNOWN", null)] }).ok).toBe(false);
  });

  it("a resolution supersedes the first claim, UNKNOWN and a replacing CLAIM alike", () => {
    const userClaimed = { symbol: "WETH/USDC", timeframe: null }; // the user first claimed what the label also reads
    const d = draft("Symbol WETH/USDC dipakai sebagai identitas chart ini.");
    expect(check(d, { userClaimed }).ok).toBe(true); // their own claim, no resolution yet
    expect(check(d, { userClaimed, resolutions: [res("symbol", "UNKNOWN", null)] }).ok).toBe(false); // settled as unknown
    expect(check(d, { userClaimed, resolutions: [res("symbol", "CLAIM", "XAUUSD")] }).ok).toBe(false); // replaced by another value
    expect(check(draft("Aset XAUUSD yang kamu sebut dipakai sebagai konteks."),
      { userClaimed, resolutions: [res("symbol", "CLAIM", "XAUUSD")] }).ok).toBe(true); // the value now in force
  });

  it("the ban does not fire on a longer word that merely contains the label text", () => {
    expect(check(draft("Pembacaan ini bukan tentang WETH/USDCX atau aset lain.")).ok).toBe(true);
  });
});

describe("UI shows the candidates under the answer, with the one step", () => {
  const text = (img: unknown, obsId?: string | null, confirmed?: string[]) => unconfirmedMetaText(img as never, obsId, confirmed);

  it("names both readings as unconfirmed and points at Periksa label", () => {
    expect(text(view(), observationId)).toBe(
      'Terbaca di gambar, belum dikonfirmasi: WETH/USDC · 1h — centang di "Periksa label" lalu kirim, agar dipakai sebagai fakta.');
  });

  it("drops a field once its resolution is effective, and says nothing when both are settled", () => {
    expect(text(view({ resolutions: [{ field: "symbol", effective: true }] }), observationId)).toContain("1h");
    expect(text(view({ resolutions: [{ field: "symbol", effective: true }] }), observationId)).not.toContain("WETH/USDC");
    expect(text(view({ resolutions: [{ field: "symbol", effective: true }, { field: "timeframe", effective: true }] }), observationId)).toBeNull();
  });

  it("drops a field the user already wrote, while no resolution replaces that claim", () => {
    expect(text({ ...view(), user_claimed: { symbol: "XAUUSD", timeframe: null } }, observationId)).toBe(
      'Terbaca di gambar, belum dikonfirmasi: 1h — centang di "Periksa label" lalu kirim, agar dipakai sebagai fakta.');
  });

  it("names the reading this answer used, not another observation that reuses the same label ids", () => {
    const relabel = (t: string) => ({ ...observation, readable_labels: observation.readable_labels.map((l) => (l.id === "lbl-1" ? { ...l, text: t } : l)) });
    const img = { ...view(), observations: [{ id: observationId, payload: observation, active: false }, { id: "obs-2", payload: relabel("XAUUSD"), active: true }] };
    expect(text(img, observationId)).toContain("WETH/USDC");
    expect(text(img, observationId)).not.toContain("XAUUSD");
    expect(text(img, "obs-2")).toContain("XAUUSD"); // the newer answer quotes its own reading
    expect(text(img, "obs-gone")).toBeNull(); // provenance unprovable → offer nothing
  });

  it("says nothing without an image or a reading", () => {
    expect(text(undefined, observationId)).toBeNull();
    expect(text({ ...view(), observations: [] }, observationId)).toBeNull();
  });
});

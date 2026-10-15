import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { processImage } from "./image";

/**
 * Real-image MVP (D-66): only the owner-REVIEWED test image fixtures/ta3/clear.png may have its labels confirmed as prices.
 * Any other image is QUALITATIVE: no price confirmation, no number tokens in any prose of the answer. Decided server-side from
 * the image hash, never from a file name, a client flag or the request.
 * Hash contract: sha256 of the processImage PNG — what an upload stores (attachment sha256 = snapshot fixture_hash). The runner
 * hashes its fixtures the same way; the raw clear.png file hash differs.
 */
export const IMAGE_OUTPUT_POLICY = "real-image-qualitative-v2"; // v2: the no-number guard covers every Unicode numeric character (v1: ASCII digits)
export const CLEAR_FIXTURE = "fixtures/ta3/clear.png";
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
export const pngSha256 = async (mime: string, bytes: Buffer) => sha((await processImage(mime, bytes)).data);

let clearSha: Promise<string> | null = null;
/** The REVIEWED clear fixture as the upload path stores it; the file must still match its manifest. */
export const reviewedImageSha256 = () => (clearSha ??= (async () => {
  const raw = readFileSync(CLEAR_FIXTURE);
  const m = JSON.parse(readFileSync("fixtures/ta3/manifest.json", "utf8"));
  if (sha(raw) !== m.fixtures.find((f: { id: string }) => f.id === "clear")?.sha256) throw new Error("clear.png tidak cocok dengan manifest");
  return pngSha256("image/png", raw);
})());
/** Prices may be confirmed only for the reviewed image; a missing hash is never confirmable. */
export const priceConfirmable = async (imageSha256: string | null | undefined) => Boolean(imageSha256) && imageSha256 === await reviewedImageSha256();

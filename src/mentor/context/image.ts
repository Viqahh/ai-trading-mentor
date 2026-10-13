import sharp, { type Metadata, type OutputInfo } from "sharp";
import { MentorError } from "../contracts/errors";

// TA3 §3.2. The browser's mime is not trusted: signature, full decode and a metadata-free re-encode.
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** Vercel Functions cap request/response bodies at 4.5 MB: hosted runs use 4 MiB, below it (D-61 preview). */
export const HOSTED_IMAGE_BYTES = 4 * 1024 * 1024;
/** Effective upload/stored-image cap: 5 MiB locally, 4 MiB on Vercel; MENTOR_MAX_UPLOAD_BYTES may only lower it. */
export const uploadCap = (env: Record<string, string | undefined> = process.env) =>
  Math.min(env.VERCEL ? HOSTED_IMAGE_BYTES : MAX_IMAGE_BYTES, Number(env.MENTOR_MAX_UPLOAD_BYTES) || Infinity);
export const mb = (n: number) => `${Number((n / 1024 / 1024).toFixed(1))} MB`;
export const MAX_SIDE = 4096;
export const MAX_PIXELS = 16_777_216;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SIGNATURE: Record<ImageType, (b: Buffer) => boolean> = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b.subarray(0, 8).equals(PNG),
  "image/webp": (b) => b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP",
};

const tooLarge = (cap = uploadCap()) => new MentorError("FILE_TOO_LARGE", `Gambar melebihi ${mb(cap)}.`);
const unreadable = (why: string) => new MentorError("IMAGE_UNREADABLE", `Gambar tidak dapat dibaca: ${why}.`);

/** Reads a body stream, aborting as soon as it passes `cap` bytes, whatever Content-Length claimed. */
export async function readCapped(body: ReadableStream<Uint8Array> | null, cap = uploadCap()): Promise<Buffer> {
  if (!body) return Buffer.alloc(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > cap) {
      await reader.cancel().catch(() => {});
      throw tooLarge(cap);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, size);
}

export type ProcessedImage = { data: Buffer; mime: "image/png"; width: number; height: number };

export async function processImage(mime: string, input: Buffer, cap = uploadCap()): Promise<ProcessedImage> {
  if (!(IMAGE_TYPES as readonly string[]).includes(mime) || !SIGNATURE[mime as ImageType](input))
    throw new MentorError("UNSUPPORTED_MEDIA", "Hanya JPEG, PNG atau WebP yang didukung.");
  const open = () => sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "error" });
  let meta: Metadata;
  try {
    meta = await open().metadata();
  } catch {
    throw unreadable("file rusak atau terlalu besar");
  }
  if ((meta.pages ?? 1) > 1) throw unreadable("gambar animasi/multi-halaman tidak didukung");
  if (!meta.width || !meta.height || meta.width > MAX_SIDE || meta.height > MAX_SIDE || meta.width * meta.height > MAX_PIXELS)
    throw unreadable(`dimensi di luar batas ${MAX_SIDE}px / 16 MP`);
  let out: { data: Buffer; info: OutputInfo };
  try {
    // ponytail: PNG re-encode (lossless, drops EXIF/GPS/ICC by default); measure size before switching to WebP/JPEG.
    out = await open().autoOrient().png().toBuffer({ resolveWithObject: true });
  } catch {
    throw unreadable("decode gagal");
  }
  if (out.data.length > cap) throw tooLarge(cap); // stored bytes are served back by the content route: same cap
  return { data: out.data, mime: "image/png", width: out.info.width, height: out.info.height };
}

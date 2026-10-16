// TA3 part 1: upload validation, handler CSRF/content rules, image contracts and idempotency hash. No provider, no DB.
import { createHash } from "node:crypto";
import { crc32 } from "node:zlib";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContextSelector, ImageObservation } from "@/mentor/contracts/context";
import { MentorError } from "@/mentor/contracts/errors";
import { MAX_IMAGE_BYTES, processImage, readCapped } from "@/mentor/context/image";

const session = vi.hoisted(() => ({ user: "u1" as string | null }));
vi.mock("@/mentor/storage/supabase", () => ({ adminDb: () => ({ rpc: async () => ({ data: { outcome: "OK" }, error: null }) }), sessionUserId: async () => session.user })); // rpc = M1 rate limiter
const { route } = await import("@/app/api/mentor/handler");
const { requestHashOf } = await import("@/mentor/service");

const png = (w = 40, h = 30) => sharp({ create: { width: w, height: h, channels: 3, background: "#336" } }).png().toBuffer();
const code = async (p: Promise<unknown>) => p.then(() => "OK", (e) => (e instanceof MentorError ? e.code : Promise.reject(e)));
/** Valid PNG whose IHDR claims other dimensions (CRC fixed): a decompression-bomb/oversize header. */
async function withIhdr(w: number, h: number) {
  const b = Buffer.from(await png(8, 8));
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  b.writeUInt32BE(crc32(b.subarray(12, 29)), 29);
  return b;
}

describe("processImage", () => {
  it("rejects types outside JPEG/PNG/WebP and content-type ≠ magic bytes (415)", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const gif = Buffer.from("GIF89a\x01\x00\x01\x00\x00\x00\x00;", "latin1");
    expect(await code(processImage("image/png", svg))).toBe("UNSUPPORTED_MEDIA");
    expect(await code(processImage("image/gif", gif))).toBe("UNSUPPORTED_MEDIA");
    expect(await code(processImage("text/html", Buffer.from("<html>")))).toBe("UNSUPPORTED_MEDIA");
    expect(await code(processImage("image/jpeg", await png()))).toBe("UNSUPPORTED_MEDIA");
    expect(await code(processImage("image/png", Buffer.alloc(0)))).toBe("UNSUPPORTED_MEDIA");
  });

  it("rejects animation, oversize/bomb headers and corrupt bytes (422)", async () => {
    const frame = (c: string) => sharp({ create: { width: 10, height: 10, channels: 3, background: c } }).png().toBuffer();
    const anim = await sharp([await frame("#f00"), await frame("#0f0")], { join: { animated: true } }).webp({ loop: 0 }).toBuffer();
    expect(await code(processImage("image/webp", anim))).toBe("IMAGE_UNREADABLE");
    expect(await code(processImage("image/png", await withIhdr(4097, 10)))).toBe("IMAGE_UNREADABLE");
    expect(await code(processImage("image/png", await withIhdr(40_000, 40_000)))).toBe("IMAGE_UNREADABLE"); // 1.6 GP bomb header
    const corrupt = Buffer.concat([(await png()).subarray(0, 40), Buffer.alloc(200, 7)]);
    expect(await code(processImage("image/png", corrupt))).toBe("IMAGE_UNREADABLE");
  });

  it("re-encodes to PNG: orientation applied, EXIF/GPS dropped, polyglot tail removed", async () => {
    const jpeg = await sharp({ create: { width: 40, height: 20, channels: 3, background: "#363" } })
      .jpeg().withMetadata({ orientation: 6 }).withExif({ IFD0: { Copyright: "secret-gps-tag" } }).toBuffer();
    expect(jpeg.includes("secret-gps-tag")).toBe(true);
    const out = await processImage("image/jpeg", jpeg);
    expect([out.mime, out.width, out.height]).toEqual(["image/png", 20, 40]);
    expect(out.data.includes("secret-gps-tag")).toBe(false);
    expect((await sharp(out.data).metadata()).exif).toBeUndefined();

    const polyglot = Buffer.concat([await png(), Buffer.from("<html><script>alert(1)</script></html>")]);
    const clean = await processImage("image/png", polyglot);
    expect(clean.data.includes("<script>")).toBe(false);
    expect(clean.data.subarray(0, 4).toString("latin1")).toBe("\x89PNG");
  });
});

describe("readCapped", () => {
  it("stops reading once the stream passes 5 MiB, whatever the header said", async () => {
    let pulled = 0;
    const chunk = new Uint8Array(1024 * 1024);
    const stream = new ReadableStream<Uint8Array>({ pull: (c) => void (pulled++, c.enqueue(chunk)) }); // endless
    expect(await code(readCapped(stream))).toBe("FILE_TOO_LARGE");
    expect(pulled).toBeLessThanOrEqual(7);
    const ok = await readCapped(new Response(new Uint8Array(MAX_IMAGE_BYTES)).body);
    expect(ok.length).toBe(MAX_IMAGE_BYTES);
  });
});

describe("route accept:image (CSRF, content type, size, session)", () => {
  const ORIGIN = "http://127.0.0.1:3000";
  const handler = route(async ({ body }) => ({ size: (body as { data: Buffer }).data.length }), { accept: "image" });
  const call = async (init: { origin?: string | null; type?: string; body?: BodyInit; length?: string }) => {
    const headers = new Headers({ host: "127.0.0.1:3000" });
    if (init.origin !== null) headers.set("origin", init.origin ?? ORIGIN);
    if (init.type) headers.set("content-type", init.type);
    if (init.length) headers.set("content-length", init.length);
    const req = new Request(`${ORIGIN}/api/mentor/conversations/x/attachments`, { method: "POST", headers, body: init.body ?? (await png()), duplex: "half" } as RequestInit);
    const res = await handler(req, { params: Promise.resolve({ id: "x" }) });
    return { status: res.status, body: await res.json() };
  };
  beforeEach(() => {
    vi.stubEnv("MENTOR_APP_ORIGIN", ORIGIN);
    vi.stubEnv("MENTOR_IMAGE_ENABLED", "true");
    session.user = "u1";
  });
  afterEach(() => vi.unstubAllEnvs());

  it("accepts an exact image type from the configured origin", async () => {
    expect(await call({ type: "image/png" })).toMatchObject({ status: 200 });
  });

  it("403 without Origin, with another Origin, or when MENTOR_APP_ORIGIN is unset", async () => {
    expect((await call({ origin: null, type: "image/png" })).status).toBe(403);
    expect((await call({ origin: "http://localhost:3000", type: "image/png" })).status).toBe(403);
    vi.stubEnv("MENTOR_APP_ORIGIN", "");
    expect((await call({ type: "image/png" })).status).toBe(403);
  });

  it("feature flag off → FEATURE_UNAVAILABLE", async () => {
    vi.stubEnv("MENTOR_IMAGE_ENABLED", "false");
    expect((await call({ type: "image/png" })).body.code).toBe("FEATURE_UNAVAILABLE");
  });

  it("text/plain, multipart and parameterized types → 415", async () => {
    for (const type of ["text/plain", "multipart/form-data; boundary=x", "image/png; charset=utf-8", "image/gif"])
      expect((await call({ type })).status, type).toBe(415);
  });

  it("413 from Content-Length precheck and from the counted stream (no header)", async () => {
    expect((await call({ type: "image/png", length: String(MAX_IMAGE_BYTES + 1) })).status).toBe(413);
    const big = new ReadableStream<Uint8Array>({ pull: (c) => c.enqueue(new Uint8Array(1024 * 1024)) });
    expect((await call({ type: "image/png", body: big })).status).toBe(413);
  });

  it("no session → 401; JSON routes still refuse non-JSON bodies", async () => {
    session.user = null;
    expect((await call({ type: "image/png" })).status).toBe(401);
    session.user = "u1";
    const json = route(async () => ({ ok: true }));
    const req = new Request(`${ORIGIN}/api/mentor/snapshots`, { method: "POST", headers: { "content-type": "image/png" }, body: await png() });
    expect((await json(req, { params: Promise.resolve({}) })).status).toBe(400);
  });
});

describe("image contracts", () => {
  const att = "11111111-1111-4111-8111-111111111111";
  const obs = "22222222-2222-4222-8222-222222222222";

  it("selector is strict: attachment uuid required, extra keys and bad claims rejected", () => {
    expect(ContextSelector.safeParse({ source_type: "UPLOADED_IMAGE" }).success).toBe(false);
    expect(ContextSelector.safeParse({ source_type: "UPLOADED_IMAGE", attachment_id: att, symbol: "BTC" }).success).toBe(false);
    expect(ContextSelector.safeParse({ source_type: "UPLOADED_IMAGE", attachment_id: att, user_symbol: "BTC USDT" }).success).toBe(false);
    expect(ContextSelector.parse({ source_type: "UPLOADED_IMAGE", attachment_id: att })).toEqual({
      source_type: "UPLOADED_IMAGE", attachment_id: att, user_symbol: null, user_timeframe: null, confirmed: null,
    });
    expect(ContextSelector.safeParse({ source_type: "UPLOADED_IMAGE", attachment_id: att, confirmed: { observation_id: obs, label_ids: [] } }).success).toBe(false);
  });

  it("request hash: TEXT/PLATFORM encoding unchanged; image hash covers claims and canonical confirmed labels", () => {
    const legacy = createHash("sha256").update(JSON.stringify(["ASK", "m", ["TEXT_ONLY"]])).digest("hex");
    expect(requestHashOf({ action: "ASK", message: "m", contexts: [{ source_type: "TEXT_ONLY" }] })).toBe(legacy);
    const img = (o: object = {}) => requestHashOf({ action: "ASK", message: "m", contexts: [ContextSelector.parse({ source_type: "UPLOADED_IMAGE", attachment_id: att, ...o })] });
    expect(img()).not.toBe(img({ user_symbol: "BTCUSDT" }));
    expect(img({ confirmed: { observation_id: obs, label_ids: ["lbl-2", "lbl-1", "lbl-2"] } }))
      .toBe(img({ confirmed: { observation_id: obs, label_ids: ["lbl-1", "lbl-2"] } }));
    expect(img({ confirmed: { observation_id: obs, label_ids: ["lbl-1"] } })).not.toBe(img({ confirmed: { observation_id: att, label_ids: ["lbl-1"] } }));
  });

  it("observation: region inside the image, sequential ids, quality consistency", () => {
    const base = {
      quality: "CLEAR", symbol_label: "lbl-1", timeframe_label: null,
      observations: [{ id: "obs-1", description: "Harga naik bertahap.", region: { x: 0.1, y: 0.2, w: 0.5, h: 0.5 } }],
      readable_labels: [{ id: "lbl-1", text: "BTCUSDT", kind: "SYMBOL", region: null }, { id: "lbl-2", text: "64,250.5", kind: "PRICE_AXIS", region: null }],
      uncertainties: [], needs_clarification: false,
    };
    expect(ImageObservation.safeParse(base).success).toBe(true);
    const bad = (o: object) => ImageObservation.safeParse({ ...base, ...o }).success;
    expect(bad({ observations: [{ ...base.observations[0], region: { x: 0.6, y: 0, w: 0.5, h: 0.1 } }] })).toBe(false); // x+w > 1
    expect(bad({ observations: [{ ...base.observations[0], region: { x: 0, y: 0.7, w: 0.1, h: 0.4 } }] })).toBe(false); // y+h > 1
    expect(bad({ observations: [{ ...base.observations[0], id: "obs-2" }] })).toBe(false);
    expect(bad({ symbol_label: "lbl-9" })).toBe(false);
    expect(bad({ symbol_label: "lbl-2" })).toBe(false); // PRICE_AXIS is not a SYMBOL label
    expect(bad({ timeframe_label: "lbl-2" })).toBe(false);
    expect(bad({ timeframe_label: "lbl-1" })).toBe(false); // SYMBOL is not a TIMEFRAME label
    const tf = { ...base, timeframe_label: "lbl-3", readable_labels: [...base.readable_labels, { id: "lbl-3", text: "1h", kind: "TIMEFRAME", region: null }] };
    expect(ImageObservation.safeParse(tf).success).toBe(true);
    expect(ImageObservation.safeParse({ ...tf, symbol_label: null, timeframe_label: null }).success).toBe(true);
    expect(bad({ quality: "NOT_A_CHART" })).toBe(false);
    expect(bad({ quality: "UNREADABLE" })).toBe(false); // numeric label on an unreadable image
    expect(bad({ needs_clarification: true })).toBe(false);
  });
});

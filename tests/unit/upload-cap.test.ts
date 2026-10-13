// Effective upload cap (D-61 hosted preview): 4 MiB on Vercel (Function bodies are capped at 4.5 MB), 5 MiB locally;
// enforced by Content-Length and by the stream counter in the upload route, before the session or any storage.
import { afterEach, describe, expect, it } from "vitest";
import { HOSTED_IMAGE_BYTES, MAX_IMAGE_BYTES, uploadCap } from "@/mentor/context/image";
import { route } from "@/app/api/mentor/handler";

const saved = { ...process.env };
afterEach(() => { process.env = { ...saved }; });
const post = (body: BodyInit, headers: Record<string, string>) => route(async () => ({ ok: true }), { accept: "image" })(
  new Request("https://mentor-git-x.vercel.app/api/x", { method: "POST", body, headers: { origin: "https://mentor-git-x.vercel.app", host: "mentor-git-x.vercel.app", "content-type": "image/png", ...headers },
    duplex: "half" } as RequestInit), { params: Promise.resolve({}) });

describe("upload origin", () => {
  it("MENTOR_APP_ORIGIN=vercel-deployment accepts only this deployment's own URL", async () => {
    Object.assign(process.env, { VERCEL: "1", VERCEL_URL: "mentor-git-x.vercel.app", MENTOR_APP_ORIGIN: "vercel-deployment", MENTOR_IMAGE_ENABLED: "true" });
    const big = new Uint8Array(HOSTED_IMAGE_BYTES + 1);
    expect((await post(big, { "content-length": String(big.length) })).status).toBe(413); // origin accepted, size refused
    process.env.VERCEL_URL = "other-deployment.vercel.app";
    expect((await post(big, { "content-length": String(big.length) })).status).toBe(403);
  });
});

describe("upload cap", () => {
  it("5 MiB locally, 4 MiB on Vercel; MENTOR_MAX_UPLOAD_BYTES can only lower it", () => {
    expect(uploadCap({})).toBe(MAX_IMAGE_BYTES);
    expect(uploadCap({ VERCEL: "1" })).toBe(HOSTED_IMAGE_BYTES);
    expect(uploadCap({ VERCEL: "1", MENTOR_MAX_UPLOAD_BYTES: String(10 * 1024 * 1024) })).toBe(HOSTED_IMAGE_BYTES);
    expect(uploadCap({ MENTOR_MAX_UPLOAD_BYTES: "1048576" })).toBe(1048576);
    expect(HOSTED_IMAGE_BYTES).toBeLessThan(4.5e6);
  });
  it("on Vercel the route refuses > 4 MiB by Content-Length and by the streamed size (no length), before the session", async () => {
    Object.assign(process.env, { VERCEL: "1", MENTOR_APP_ORIGIN: "https://mentor-git-x.vercel.app", MENTOR_IMAGE_ENABLED: "true" });
    const big = new Uint8Array(HOSTED_IMAGE_BYTES + 1);
    const byLength = await post(big, { "content-length": String(big.length) });
    expect([byLength.status, (await byLength.json()).message]).toEqual([413, "Gambar melebihi 4 MB."]);
    const stream = new ReadableStream({ start(c) { c.enqueue(big.subarray(0, 3_000_000)); c.enqueue(big.subarray(3_000_000)); c.close(); } });
    const byStream = await post(stream, {});
    expect([byStream.status, (await byStream.json()).code]).toEqual([413, "FILE_TOO_LARGE"]);
    // Under the cap the request reaches the session step (outside Next, cookies() is unavailable, so that step errors here).
    const small = await post(new Uint8Array(1000), { "content-length": "1000" });
    expect(small.status).not.toBe(413);
  });
});

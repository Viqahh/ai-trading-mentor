// D-91 (hosted two-session check, 27 Oct): GET /api/mentor/snapshots/<own image snapshot id> was a 500 — getSnapshot filtered the
// owner, then parsed every payload as a historical chart. Real local Postgres; the image snapshot comes from a real image turn
// (test provider), not a hand-made row. route() maps MentorError NOT_FOUND → 404 and any other throw → 500. Snapshots are immutable
// (trigger), so the damaged-historical-payload case is a unit test with a stub client (tests/unit/snapshot-get.test.ts).
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MentorError } from "@/mentor/contracts/errors";
import { loadConfig } from "@/mentor/core/config";
import { testDoubleProvider } from "@/mentor/providers/test-double";
import { createConversation, createSnapshot, getAttachmentContent, getConversation, getSnapshot, IMAGE_LIMITS, runTurn, uploadAttachment } from "@/mentor/service";
import { FIXTURE_ID } from "@/mentor/context/historical";

process.loadEnvFile(".env.local");
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const cfg = { ...loadConfig({}), dailyTurnLimit: 1000, dailyImageLimit: 1000, imageEnabled: true, useTestProvider: true };
const deps = { provider: testDoubleProvider, cfg, requestId: crypto.randomUUID(), log: () => {} };
const rejected = (p: Promise<unknown>) => p.then(() => null, (e) => e);
let A = "", B = "", conv = "", hist = "", img = "";

beforeAll(async () => {
  const fresh = async (tag: string) => (await db.auth.admin.createUser({ email: `snap-${tag}-${crypto.randomUUID()}@example.test`, email_confirm: true })).data.user!.id;
  [A, B] = [await fresh("a"), await fresh("b")];
  conv = (await createConversation(db, A)).conversation_id;
  hist = (await createSnapshot(db, A, { conversation_id: conv, fixture_id: FIXTURE_ID })).context.snapshot_id;
  const data = await sharp({ create: { width: 64, height: 40, channels: 3, background: { r: 40, g: 90, b: 120 } } }).png().toBuffer();
  img = (await uploadAttachment(db, A, conv, { mime: "image/png", data }, { ...IMAGE_LIMITS, dailyUploads: 10_000 })).attachment_id;
  const { state_version } = (await db.from("mentor_conversations").select("state_version").eq("id", conv).single()).data!;
  await runTurn(db, A, conv, { client_turn_id: crypto.randomUUID(), expected_state_version: state_version, action: "ASK", message: "Apa yang terlihat?",
    contexts: [{ source_type: "UPLOADED_IMAGE", attachment_id: img }], preferences_revision: 0 }, deps);
});
afterAll(async () => { for (const id of [A, B]) await db.auth.admin.deleteUser(id); });

describe("historical snapshot reader vs image snapshots", () => {
  it("own historical snapshot still opens (200)", async () => {
    expect((await getSnapshot(db, A, hist)).context).toMatchObject({ snapshot_id: hist, source_type: "PLATFORM_DATA" });
  });
  it("own image snapshot: the row exists and is an image, yet the historical reader answers NOT_FOUND (404), not a parse error (500)", async () => {
    const row = (await db.from("mentor_snapshots").select("payload").eq("id", img).eq("owner_id", A).single()).data!;
    expect(row.payload.context.source_type).toBe("UPLOADED_IMAGE"); // made by the real image turn
    const e = await rejected(getSnapshot(db, A, img));
    expect(e).toBeInstanceOf(MentorError);
    expect([e.code, e.message]).toEqual(["NOT_FOUND", "Snapshot tidak ditemukan."]);
  });
  it("other account, random id, invalid id: the same neutral NOT_FOUND, nothing of the data in the error", async () => {
    for (const [who, id] of [[B, hist], [B, img], [A, crypto.randomUUID()], [A, "not-a-uuid"]] as const) {
      const e = await rejected(getSnapshot(db, who, id));
      expect(e).toBeInstanceOf(MentorError);
      expect([e.code, e.message]).toEqual(["NOT_FOUND", "Snapshot tidak ditemukan."]);
      expect(JSON.stringify(e)).not.toContain(conv);
    }
  });
  it("an image id sent as a historical chart selector in a turn is NOT_FOUND too (it was the same 500 path)", async () => {
    const { state_version } = (await db.from("mentor_conversations").select("state_version").eq("id", conv).single()).data!;
    const e = await rejected(runTurn(db, A, conv, { client_turn_id: crypto.randomUUID(), expected_state_version: state_version, action: "ASK", message: "x",
      contexts: [{ source_type: "PLATFORM_DATA", snapshot_id: img, context_id: `ctx_img_${img.slice(0, 8)}` }], preferences_revision: 0 }, deps));
    expect(e).toBeInstanceOf(MentorError);
    expect(e.code).toBe("NOT_FOUND");
  });
  it("the image itself is still read through its own endpoints: conversation images and attachment content", async () => {
    const c = await getConversation(db, A, conv, null, 100, cfg);
    expect(c.images.map((i: { snapshot_id: string }) => i.snapshot_id)).toContain(img);
    const r = await getAttachmentContent(db, A, img);
    expect([r.status, r.headers.get("content-type")]).toEqual([200, "image/png"]);
    expect((await rejected(getAttachmentContent(db, B, img))).code).toBe("NOT_FOUND");
  });
});

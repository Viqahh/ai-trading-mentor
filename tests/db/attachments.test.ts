// TA3 part 1 against the local Supabase stack: real concurrent transactions through PostgREST, ownership via the service.
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { MentorError } from "@/mentor/contracts/errors";
import { createConversation, deleteAttachment, getAttachmentContent, IMAGE_LIMITS, uploadAttachment } from "@/mentor/service";

process.loadEnvFile(".env.local");
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const db = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
let A = "";
let B = "";
const OBS = { observer_version: "ta3-o1", observation_schema_version: 1, model_requested: "m1" };

const png = (seed: number, w = 64, h = 48) =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r: seed % 256, g: (seed * 7) % 256, b: 90 } } }).png().toBuffer();
const code = async (p: Promise<unknown>) => p.then(() => "OK", (e) => (e instanceof MentorError ? e.code : Promise.reject(e)));
const rpc = async (fn: string, args: object) => {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- loose RPC rows in tests
};
const claim = (owner: string, conv: string, att: string, o: Record<string, unknown> = {}) => rpc("mentor_claim_turn", {
  p_owner: owner, p_conversation: conv, p_client_turn_id: crypto.randomUUID(), p_request_hash: "h", p_action: "ASK", p_message: "m",
  p_context_refs: [{ source_type: "UPLOADED_IMAGE", snapshot_id: att }], p_expected_state_version: 0, p_preferences_revision: 0,
  p_knowledge_version: "k", p_prompt_version: "p", p_schema_version: 1, p_needs_provider: false, p_daily_limit: 1000, p_lease_seconds: 75,
  p_image: { attachment_id: att, user_claimed: { symbol: null, timeframe: null }, observer: OBS, daily_image_limit: 1000 }, ...o,
});
const globalBytes = async () => {
  const { data, error } = await db.from("mentor_attachments").select("byte_size").not("bytes", "is", null);
  if (error) throw new Error(error.message);
  return data.reduce((s, r) => s + r.byte_size, 0);
};
const roomy = { ...IMAGE_LIMITS, dailyUploads: 10_000 };

beforeAll(async () => {
  const { data } = await db.auth.admin.listUsers();
  A = data.users.find((u) => u.email === process.env.DEV_USER_A_EMAIL)!.id;
  B = data.users.find((u) => u.email === process.env.DEV_USER_B_EMAIL)!.id;
  await db.from("mentor_usage_daily").update({ uploads: 0 }).in("user_id", [A, B]);
});

describe("TA3 attachments (Supabase integration)", () => {
  it("browser roles cannot read attachments or call the image RPCs", async () => {
    const anon = createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    for (const t of ["mentor_attachments", "mentor_image_observations", "mentor_image_resolutions"]) expect((await anon.from(t).select("*")).error, t).not.toBeNull();
    expect((await anon.rpc("mentor_expire_attachments")).error).not.toBeNull();
    expect((await anon.rpc("mentor_delete_attachment", { p_owner: A, p_attachment: crypto.randomUUID() })).error).not.toBeNull();
  });

  it("upload → content round trip; sha256 = stored bytes; B gets 404 everywhere; deleted/expired content → 404", async () => {
    const conv = await createConversation(db, A);
    const up = await uploadAttachment(db, A, conv.conversation_id, { mime: "image/png", data: await png(1) }, roomy);
    expect(up).toMatchObject({ status: "DRAFT", mime: "image/png", width: 64, height: 48 });
    const res = await getAttachmentContent(db, A, up.attachment_id);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.length).toBe(up.byte_size);
    const { data: row } = await db.from("mentor_attachments").select("sha256").eq("id", up.attachment_id).single();
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(row!.sha256);

    expect(await code(uploadAttachment(db, B, conv.conversation_id, { mime: "image/png", data: await png(2) }, roomy))).toBe("NOT_FOUND");
    expect(await code(getAttachmentContent(db, B, up.attachment_id))).toBe("NOT_FOUND");
    expect(await code(deleteAttachment(db, B, up.attachment_id))).toBe("NOT_FOUND");
    expect(await code(getAttachmentContent(db, A, "not-a-uuid"))).toBe("NOT_FOUND");

    await db.from("mentor_attachments").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", up.attachment_id);
    expect(await code(getAttachmentContent(db, A, up.attachment_id))).toBe("NOT_FOUND");
    expect(await deleteAttachment(db, A, up.attachment_id)).toEqual({ deleted: true, status: "REMOVED" });
    expect(await code(deleteAttachment(db, A, up.attachment_id))).toBe("NOT_FOUND");
  });

  it("two users upload in parallel near the global cap: never both, total stays within the cap", async () => {
    const [ia, ib] = [await png(11), await png(12)];
    const size = (await sharp(ia).png().toBuffer()).length; // re-encode of a PNG from sharp is stable
    for (let round = 0; round < 3; round++) {
      const [ca, cb] = [await createConversation(db, A), await createConversation(db, B)]; // fresh: no draft to replace
      const cap = (await globalBytes()) + Math.floor(size * 1.5); // room for one more image, not two
      const limits = { ...roomy, globalBytes: cap };
      const results = await Promise.all([
        code(uploadAttachment(db, A, ca.conversation_id, { mime: "image/png", data: ia }, limits)),
        code(uploadAttachment(db, B, cb.conversation_id, { mime: "image/png", data: ib }, limits)),
      ]);
      expect(results.filter((r) => r === "OK").length, JSON.stringify(results)).toBeLessThanOrEqual(1);
      expect(results.filter((r) => r === "IMAGE_STORAGE_FULL").length).toBeGreaterThanOrEqual(1);
      expect(await globalBytes()).toBeLessThanOrEqual(cap);
      for (const c of [ca, cb]) await db.from("mentor_conversations").delete().eq("id", c.conversation_id);
    }
  });

  it("Send vs DELETE of a draft in parallel: either SENT + TURN_ACTIVE, or removed + NOT_FOUND", async () => {
    for (let i = 0; i < 4; i++) {
      const conv = await createConversation(db, A);
      const up = await uploadAttachment(db, A, conv.conversation_id, { mime: "image/png", data: await png(20 + i) }, roomy);
      const [c, d] = await Promise.all([
        claim(A, conv.conversation_id, up.attachment_id),
        rpc("mentor_delete_attachment", { p_owner: A, p_attachment: up.attachment_id }),
      ]);
      const { data: row } = await db.from("mentor_attachments").select("status").eq("id", up.attachment_id).maybeSingle();
      const { count } = await db.from("mentor_snapshots").select("id", { count: "exact", head: true }).eq("id", up.attachment_id);
      if (c.outcome === "CLAIMED") {
        expect(d.outcome).toBe("TURN_ACTIVE");
        expect([row?.status, count]).toEqual(["SENT", 1]);
      } else {
        expect([c.outcome, d.outcome, d.status, row, count]).toEqual(["NOT_FOUND", "OK", "REMOVED", null, 0]);
      }
      await db.from("mentor_conversations").delete().eq("id", conv.conversation_id);
    }
  });

  it("claim, delete, replacement, observation save and cleanup on one conversation in parallel: no deadlock, consistent end state", async () => {
    const conv = await createConversation(db, A);
    const first = await uploadAttachment(db, A, conv.conversation_id, { mime: "image/png", data: await png(30) }, roomy);
    const t = await claim(A, conv.conversation_id, first.attachment_id);
    expect(t.outcome).toBe("CLAIMED");
    const second = await uploadAttachment(db, A, conv.conversation_id, { mime: "image/png", data: await png(31) }, roomy);
    await db.from("mentor_attachments").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", first.attachment_id);
    const results = await Promise.allSettled([
      rpc("mentor_save_observation", { p_owner: A, p_turn: t.turn.id, p_attempt_token: t.turn.attempt_token, p_snapshot: first.attachment_id,
        p_identity: { ...OBS, model_resolved: "m1" }, p_payload: { quality: "CLEAR" } }),
      rpc("mentor_delete_attachment", { p_owner: A, p_attachment: first.attachment_id }),
      rpc("mentor_delete_attachment", { p_owner: A, p_attachment: second.attachment_id }),
      uploadAttachment(db, A, conv.conversation_id, { mime: "image/png", data: await png(32) }, roomy),
      rpc("mentor_expire_attachments", {}),
      claim(A, conv.conversation_id, second.attachment_id),
    ]);
    const errors = results.filter((r) => r.status === "rejected").map((r) => String((r as PromiseRejectedResult).reason));
    expect(errors).toEqual([]);
    // The PENDING turn keeps its (expired) image out of cleanup and DELETE; its late save sees it expired.
    const [save, delFirst] = results.map((r) => (r as PromiseFulfilledResult<Record<string, unknown>>).value);
    expect(save.outcome).toBe("CONTEXT_UNAVAILABLE");
    expect(delFirst.outcome).toBe("TURN_ACTIVE");
    const { data: drafts } = await db.from("mentor_attachments").select("id").eq("conversation_id", conv.conversation_id).eq("status", "DRAFT");
    expect(drafts!.length).toBeLessThanOrEqual(1);
    await db.from("mentor_conversations").delete().eq("id", conv.conversation_id);
  });
});

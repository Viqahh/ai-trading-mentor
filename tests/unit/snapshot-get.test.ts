// D-91: the historical snapshot reader rejects an image snapshot as NOT_FOUND but never hides a damaged historical payload.
// Stub client returning one stored row (mentor_snapshots is immutable in the database, so a broken row cannot be made there).
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { MentorError } from "@/mentor/contracts/errors";
import { getSnapshot } from "@/mentor/service";

const stub = (payload: unknown) => {
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { payload }, error: null }) };
  return { from: () => q } as unknown as SupabaseClient;
};
const id = "00000000-0000-4000-8000-000000000001";

describe("getSnapshot payload kinds", () => {
  it("an image snapshot payload → NOT_FOUND (route 404), no parse error", async () => {
    const e = await getSnapshot(stub({ context: { source_type: "UPLOADED_IMAGE" } }), id, id).catch((x) => x);
    expect(e).toBeInstanceOf(MentorError);
    expect(e.code).toBe("NOT_FOUND");
  });
  it.each([["historical without candles", { context: { source_type: "PLATFORM_DATA" }, candles: [] }], ["no context at all", { fixture_id: "x" }], ["null payload", null]])(
    "a damaged non-image payload (%s) stays a parse error (route 500), never NOT_FOUND", async (_, payload) => {
      expect(await getSnapshot(stub(payload), id, id).catch((x) => x)).toBeInstanceOf(ZodError);
    });
});

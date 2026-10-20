import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { historicalAccess } from "@/mentor/context/historical-access";
import { FIXTURE_ID, makeSnapshot } from "@/mentor/context/historical";
import { createSnapshot, getSnapshot, runTurn } from "@/mentor/service";
import { INITIAL_STATE } from "@/mentor/contracts/turn";
import { loadConfig } from "@/mentor/core/config";

const owner = crypto.randomUUID(), other = crypto.randomUUID(), conversation = crypto.randomUUID();
const preview = {
  NODE_ENV: "production", VERCEL_ENV: "preview", VERCEL_PROJECT_ID: "prj_preview", MENTOR_PREVIEW_PROJECT_ID: "prj_preview",
  MENTOR_HISTORICAL_PREVIEW_ENABLED: "true", MENTOR_HISTORICAL_PREVIEW_USERS: owner,
};
const enable = () => { for (const [key, value] of Object.entries(preview)) vi.stubEnv(key, value); };
afterEach(() => vi.unstubAllEnvs());
const request = { conversation_id: conversation, fixture_id: FIXTURE_ID };
function mockDb(rows: unknown[]) {
  const fetch = vi.fn(async (url: RequestInfo | URL) => {
    if (!String(url).includes("/rest/v1/")) throw new Error("Unexpected network request");
    return new Response(JSON.stringify(rows.shift() ?? []), { headers: { "content-type": "application/json" } });
  });
  return { db: createClient("http://127.0.0.1:54321", "test-service-key", { global: { fetch }, auth: { persistSession: false } }), fetch };
}

describe("private Preview historical chart display", () => {
  it("keeps local development and tests; never opens hosted development or Production via the local path", () => {
    expect(historicalAccess(null, { NODE_ENV: "development" })).toBe(true);
    expect(historicalAccess(null, { NODE_ENV: "test" })).toBe(true);
    expect(historicalAccess(owner, { ...preview, NODE_ENV: "development", VERCEL_ENV: "production" })).toBe(false);
    expect(historicalAccess(owner, { ...preview, VERCEL_ENV: undefined })).toBe(false);
  });
  it.each([
    ["off", { MENTOR_HISTORICAL_PREVIEW_ENABLED: undefined }],
    ["wrong flag", { MENTOR_HISTORICAL_PREVIEW_ENABLED: "1" }],
    ["Production", { VERCEL_ENV: "production" }],
    ["missing project", { VERCEL_PROJECT_ID: undefined }],
    ["wrong project", { VERCEL_PROJECT_ID: "prj_other" }],
    ["missing target", { MENTOR_PREVIEW_PROJECT_ID: undefined }],
    ["empty users", { MENTOR_HISTORICAL_PREVIEW_USERS: "" }],
    ["malformed users", { MENTOR_HISTORICAL_PREVIEW_USERS: `${owner},invalid` }],
  ])("fails closed: %s", (_label, change) => expect(historicalAccess(owner, { ...preview, ...change })).toBe(false));
  it("requires the authenticated allowlisted UUID and does not depend on AI flags or keys", () => {
    expect(historicalAccess(null, preview)).toBe(false);
    expect(historicalAccess(other, preview)).toBe(false);
    expect(historicalAccess(owner, { ...preview, MENTOR_HISTORICAL_PREVIEW_USERS: ` ${owner.toUpperCase()}, ${other} `,
      MENTOR_PREVIEW_LIVE: "off", OPENAI_API_KEY: "", MENTOR_TEST_PROVIDER: "0" })).toBe(true);
  });
  it("denies create/read/factory before database work when the account is not permitted", async () => {
    enable();
    const { db, fetch } = mockDb([]);
    expect(() => makeSnapshot(conversation, other)).toThrow(/Preview privat/);
    await expect(createSnapshot(db, other, request)).rejects.toMatchObject({ code: "FEATURE_UNAVAILABLE" });
    await expect(getSnapshot(db, other, crypto.randomUUID())).rejects.toMatchObject({ code: "FEATURE_UNAVAILABLE" });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("creates and reads the unchanged historical snapshot under owner and conversation filters", async () => {
    enable();
    const snapshot = makeSnapshot(conversation, owner);
    const { db, fetch } = mockDb([[{ id: conversation }], { payload: snapshot }, [{ payload: snapshot }]]);
    const created = await createSnapshot(db, owner, request);
    expect(created).toEqual(snapshot);
    expect(created.context).toMatchObject({ data_status: "HISTORICAL", timezone: "UTC", market_time: "2026-05-12T15:00:00Z" });
    expect(created.review_scope).toBe("LOCAL_DEVELOPMENT_ONLY"); // original review provenance is never upgraded
    expect(created.candles).toHaveLength(16);
    expect(await getSnapshot(db, owner, snapshot.context.snapshot_id, conversation)).toEqual(snapshot);
    for (const call of [fetch.mock.calls[0], fetch.mock.calls[2]]) {
      expect(new URL(String(call[0])).searchParams.get("owner_id")).toBe(`eq.${owner}`);
    }
    expect(new URL(String(fetch.mock.calls[2][0])).searchParams.get("conversation_id")).toBe(`eq.${conversation}`);
  });
  it("still rejects foreign conversations and foreign snapshots even for an allowlisted account", async () => {
    enable();
    const { db, fetch } = mockDb([[], []]);
    await expect(createSnapshot(db, owner, request)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getSnapshot(db, owner, crypto.randomUUID(), conversation)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(fetch).toHaveBeenCalledTimes(2); // no insert
  });
  it("display access never authorizes a chart model call or claims a turn", async () => {
    enable();
    const snapshot = makeSnapshot(conversation, owner);
    const { db, fetch } = mockDb([[{ id: conversation, state: INITIAL_STATE, state_version: 0 }], [], [{ payload: snapshot }]]);
    const provider = vi.fn();
    await expect(runTurn(db, owner, conversation, {
      client_turn_id: crypto.randomUUID(), expected_state_version: 0, preferences_revision: 0, action: "EXPLAIN_CHART", message: "",
      contexts: [{ source_type: "PLATFORM_DATA", context_id: snapshot.context.context_id, snapshot_id: snapshot.context.snapshot_id }],
    }, { provider, cfg: loadConfig({}), requestId: crypto.randomUUID() })).rejects.toMatchObject({ code: "FEATURE_UNAVAILABLE" });
    expect(provider).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch.mock.calls.map(([url]) => String(url)).join()).not.toContain("/rpc/");
  });
});

import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { createConversation, createSnapshot, getConversation, getPreferences, runTurn } from "@/mentor/service";
import { loadConfig } from "@/mentor/core/config";
import { productionLive } from "@/mentor/core/production-live";
import { FIXTURE_ID } from "@/mentor/context/historical";
import { testDoubleProvider } from "@/mentor/providers/test-double";

// Real local Postgres + real service. D-85: owner (dev user A) and supervisor (dev user B) share one Production scope.
process.loadEnvFile(".env.local");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("Production budget tests require the isolated local Supabase stack.");
const realFetch = globalThis.fetch;
const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false }, global: { fetch: realFetch } });

it("owner and supervisor share one durable Production total in parallel; consent per account; kill switch/expiry stop both; chats stay apart", async () => {
  const { data: users, error: usersError } = await db.auth.admin.listUsers();
  expect(usersError).toBeNull();
  const owner = users.users.find(u => u.email === process.env.DEV_USER_A_EMAIL)!.id;
  const sup = users.users.find(u => u.email === process.env.DEV_USER_B_EMAIL)!.id;
  const found = await db.from("mentor_ai_scopes").select("prefix").eq("prefix", "OWNER-PRODUCTION");
  expect(found.error).toBeNull();
  if (found.data?.length) throw new Error("Existing Production scope found; refusing to overwrite it for a test.");
  const inserted = await db.from("mentor_conversations").insert([{ owner_id: owner, state: {} }, { owner_id: owner, state: {} }, { owner_id: sup, state: {} }]).select("id");
  expect(inserted.error).toBeNull(); const convs = inserted.data!.map((c) => c.id);
  const created = await db.from("mentor_ai_scopes").insert({ prefix: "OWNER-PRODUCTION", enabled: true, scope_http: 12,
    scope_generations: 125, flow_http: {}, max_usd: 5, production_owner_id: owner, production_member_ids: [sup],
    production_activated_at: new Date(Date.now() - 1000).toISOString(), production_expires_at: new Date(Date.now() + 86400000).toISOString(), production_phase: "smoke" });
  expect(created.error).toBeNull();
  const reserve = (who: string, conv: string) => db.rpc("mentor_production_reserve", { p_owner: who, p_id: crypto.randomUUID(), p_http: "COUNT",
    p_unit: "OWNER-PRODUCTION-TEXT#1", p_run_id: conv, p_model: "gpt-6-luna", p_reserved: 0.001, p_need_requests: 1, p_need_usd: 0.001,
    p_max_requests: 250, p_max_generations: 125, p_max_cost: 5, p_detail: {} });
  // The exact named payload of the pre-D-85 client (572d93d), resolved by PostgREST to the compatibility signature.
  const oldReserve = (who: string, conv: string) => db.rpc("mentor_production_reserve", { p_owner: who, p_id: crypto.randomUUID(), p_http: "COUNT",
    p_unit: "OWNER-PRODUCTION-TEXT#1", p_run_id: conv, p_phase: "smoke", p_model: "gpt-6-luna", p_reserved: 0.001, p_need_requests: 1,
    p_need_usd: 0.001, p_max_requests: 250, p_max_generations: 125, p_max_cost: 5, p_smoke_requests: 1, p_smoke_cost: 0.001, p_detail: {} });
  const read = (who: string) => db.rpc("mentor_production_state", { p_owner: who });
  const consent = (who: string) => db.rpc("mentor_production_consent", { p_owner: who });
  try {
    expect((await consent(owner)).data).toBe("OK");
    expect((await reserve(sup, convs[2])).data).toBe("CONSENT"); // the owner's consent is not the supervisor's
    expect((await reserve(owner, convs[0])).data).toBe("OK");
    expect((await reserve(owner, convs[1])).data).toBe("OK"); // usage from before the supervisor joined
    expect((await consent(sup)).data).toBe("OK");
    expect((await read(owner)).data).toMatchObject({ phase: "owner", enabled: true }); // what the old client checks
    // Parallel: supervisor, owner (new payload) and owner through the old client payload with a smoke cap of 1 (ignored).
    const results = await Promise.all(Array.from({ length: 25 }, (_, i) => i % 3 === 2 ? reserve(sup, convs[2]) : i % 3 === 1 ? oldReserve(owner, convs[1]) : reserve(owner, convs[0])));
    expect(results.every(r => r.error === null)).toBe(true);
    expect(results.filter(r => r.data === "OK")).toHaveLength(10); // 12 total − 2 earlier, across both accounts
    expect(results.filter(r => r.data === "REQUESTS")).toHaveLength(15);
    expect((await read(owner)).data).toMatchObject({ http: 12, committed: 0.012 });
    expect((await read(sup)).data).toMatchObject({ http: 12, committed: 0.012 });
    expect((await reserve(sup, convs[0])).data).toBe("OWNER"); // nobody spends through another account's conversation
    await db.from("mentor_ai_scopes").update({ enabled: false }).eq("prefix", "OWNER-PRODUCTION");
    expect([(await reserve(owner, convs[0])).data, (await reserve(sup, convs[2])).data]).toEqual(["DISABLED", "DISABLED"]);
    await db.from("mentor_ai_scopes").update({ enabled: true, production_expires_at: new Date(Date.now() - 1000).toISOString() }).eq("prefix", "OWNER-PRODUCTION");
    expect([(await reserve(owner, convs[0])).data, (await reserve(sup, convs[2])).data]).toEqual(["DISABLED", "DISABLED"]);
    expect((await read(owner)).data.http).toBe(12);

    // Real service → Production permit → SDK/HTTP mock → real DB budget/claim/finish. No test-provider flag.
    await db.from("mentor_ai_scopes").update({ enabled: true, scope_http: 250,
      production_expires_at: new Date(Date.now() + 86400000).toISOString() }).eq("prefix", "OWNER-PRODUCTION");
    const env = { NODE_ENV: "production", VERCEL_ENV: "production", VERCEL_PROJECT_ID: "prod", VERCEL_URL: "mentor.vercel.app",
      MENTOR_PRODUCTION_PROJECT_ID: "prod", MENTOR_PRODUCTION_OWNER_ID: owner, MENTOR_PRODUCTION_MEMBER_IDS: sup, MENTOR_PRODUCTION_SUPABASE_REF: "abcdefghijklmnopqrst",
      NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co", MENTOR_APP_ORIGIN: "https://mentor.vercel.app",
      MENTOR_PRODUCTION_LIVE: "on", MENTOR_PRIMARY_MODEL: "gpt-6-luna", MENTOR_OBSERVER_MODEL: "gpt-6-sol",
      MENTOR_HISTORICAL_PRODUCTION_ENABLED: "true", MENTOR_IMAGE_ENABLED: "true", MENTOR_TEST_PROVIDER: "0", OPENAI_API_KEY: "sk-test-not-real" };
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
    vi.stubGlobal("fetch", vi.fn(async (address: unknown, init?: RequestInit) => {
      if (!String(address).startsWith("https://api.openai.com/")) throw new Error("Unexpected mock network destination");
      const body = JSON.parse(String(init?.body));
      const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { "content-type": "application/json" } });
      if (String(address).endsWith("/input_tokens")) return json({ object: "response.input_tokens", input_tokens: 1000 });
      const draft = await testDoubleProvider({ system: body.instructions ?? "", input: body.input[0].content[0].text,
        model: body.model, jsonSchema: {}, maxOutputTokens: 2400, timeoutMs: 1000 });
      return json({ id: "r", object: "response", created_at: 1, status: "completed", model: body.model, error: null, incomplete_details: null,
        output: [{ type: "message", id: "m", status: "completed", role: "assistant", content: [{ type: "output_text", text: draft.text, annotations: [] }] }],
        usage: { input_tokens: 1000, output_tokens: 200, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1200 } });
    }));
    const turn = async (who: string) => {
      const c = await createConversation(db, who), prefs = await getPreferences(db, who);
      convs.push(c.conversation_id);
      const snapshot = await createSnapshot(db, who, { conversation_id: c.conversation_id, fixture_id: FIXTURE_ID });
      const envelope = await runTurn(db, who, c.conversation_id, { client_turn_id: crypto.randomUUID(), expected_state_version: 0,
        preferences_revision: prefs.revision, action: "EXPLAIN_CHART", message: "", contexts: [{ source_type: "PLATFORM_DATA",
          context_id: snapshot.context.context_id, snapshot_id: snapshot.context.snapshot_id }] },
      { cfg: { ...loadConfig(env), dailyTurnLimit: 1000, dailyImageLimit: 1000, requireResolvedModel: true }, provider: null, live: productionLive(env, db), requestId: crypto.randomUUID(), log: () => {} });
      expect(envelope.status).toBe("COMPLETED");
      expect((await db.from("mentor_ai_requests").select("http,runner").eq("run_id", c.conversation_id)).data)
        .toEqual(expect.arrayContaining([{ http: "COUNT", runner: "production" }, { http: "GENERATE", runner: "production" }]));
      return c.conversation_id;
    };
    const ownerConv = await turn(owner), supConv = await turn(sup);
    expect((await read(sup)).data.http).toBe((await read(owner)).data.http); // one total for both
    await expect(getConversation(db, sup, ownerConv, null)).rejects.toMatchObject({ code: "NOT_FOUND" }); // chats stay per account
    await expect(getConversation(db, owner, supConv, null)).rejects.toMatchObject({ code: "NOT_FOUND" });
  } finally {
    vi.unstubAllGlobals(); vi.unstubAllEnvs();
    // Remove only what this test created, so the guard above stays meaningful and the test can run again.
    const ids = ((await db.from("mentor_ai_requests").select("id").in("run_id", convs)).data ?? []).map((r) => r.id);
    await db.from("mentor_ai_usage").delete().in("request_id", ids);
    await db.from("mentor_ai_requests").delete().in("id", ids);
    await db.from("mentor_production_consents").delete().in("user_id", [owner, sup]);
    await db.from("mentor_ai_scopes").delete().eq("prefix", "OWNER-PRODUCTION");
    await db.from("mentor_conversations").delete().in("id", convs);
  }
});

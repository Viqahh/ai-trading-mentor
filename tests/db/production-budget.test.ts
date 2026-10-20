import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { createConversation, createSnapshot, getPreferences, runTurn } from "@/mentor/service";
import { loadConfig } from "@/mentor/core/config";
import { productionLive } from "@/mentor/core/production-live";
import { FIXTURE_ID } from "@/mentor/context/historical";
import { testDoubleProvider } from "@/mentor/providers/test-double";

process.loadEnvFile(".env.local");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("Production budget tests require the isolated local Supabase stack.");
const realFetch = globalThis.fetch;
const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false }, global: { fetch: realFetch } });

it("parallel functions across conversations share a durable Production cap; revocation and expiry stop existing providers", async () => {
  const { data: users, error: usersError } = await db.auth.admin.listUsers();
  expect(usersError).toBeNull();
  const owner = users.users.find(u => u.email === process.env.DEV_USER_A_EMAIL)!.id;
  const found = await db.from("mentor_ai_scopes").select("prefix").eq("prefix", "OWNER-PRODUCTION");
  expect(found.error).toBeNull();
  if (found.data?.length) throw new Error("Existing Production scope found; refusing to overwrite it for a test.");
  const inserted = await db.from("mentor_conversations").insert([{ owner_id: owner, state: {} }, { owner_id: owner, state: {} }]).select("id");
  expect(inserted.error).toBeNull(); const conversations = inserted.data!;
  const created = await db.from("mentor_ai_scopes").insert({ prefix: "OWNER-PRODUCTION", enabled: true, scope_http: 12,
    scope_generations: 125, flow_http: {}, max_usd: 5, consented_at: new Date().toISOString(), production_owner_id: owner,
    production_activated_at: new Date(Date.now() - 1000).toISOString(), production_expires_at: new Date(Date.now() + 86400000).toISOString(), production_phase: "owner" });
  expect(created.error).toBeNull();
  const reserve = (i = 0) => db.rpc("mentor_production_reserve", { p_owner: owner, p_id: crypto.randomUUID(), p_http: "COUNT",
    p_unit: "OWNER-PRODUCTION-TEXT#1", p_run_id: conversations[i % 2].id, p_phase: "owner", p_model: "gpt-6-luna",
    p_reserved: 0.001, p_need_requests: 1, p_need_usd: 0.001, p_max_requests: 250, p_max_generations: 125,
    p_max_cost: 5, p_smoke_requests: 40, p_smoke_cost: 1, p_detail: {} });
  try {
    const results = await Promise.all(Array.from({ length: 25 }, (_, i) => reserve(i)));
    expect(results.every(r => r.error === null)).toBe(true);
    expect(results.filter(r => r.data === "OK")).toHaveLength(12);
    expect(results.filter(r => r.data === "REQUESTS")).toHaveLength(13);
    const read = () => db.rpc("mentor_production_state", { p_owner: owner });
    expect((await read()).data).toMatchObject({ http: 12, committed: 0.012 });
    await db.from("mentor_ai_scopes").update({ enabled: false }).eq("prefix", "OWNER-PRODUCTION");
    expect((await reserve()).data).toBe("DISABLED");
    await db.from("mentor_ai_scopes").update({ enabled: true, production_expires_at: new Date(Date.now() - 1000).toISOString() }).eq("prefix", "OWNER-PRODUCTION");
    expect((await reserve()).data).toBe("DISABLED");
    expect((await read()).data.http).toBe(12);

    // Real service → Production permit → SDK/HTTP mock → real DB budget/claim/finish. No test-provider flag.
    await db.from("mentor_ai_scopes").update({ enabled: true, scope_http: 250, production_phase: "smoke",
      production_expires_at: new Date(Date.now() + 86400000).toISOString() }).eq("prefix", "OWNER-PRODUCTION");
    const env = { NODE_ENV: "production", VERCEL_ENV: "production", VERCEL_PROJECT_ID: "prod", VERCEL_URL: "mentor.vercel.app",
      MENTOR_PRODUCTION_PROJECT_ID: "prod", MENTOR_PRODUCTION_OWNER_ID: owner, MENTOR_PRODUCTION_SUPABASE_REF: "abcdefghijklmnopqrst",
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
    const c = await createConversation(db, owner), prefs = await getPreferences(db, owner);
    const snapshot = await createSnapshot(db, owner, { conversation_id: c.conversation_id, fixture_id: FIXTURE_ID });
    const envelope = await runTurn(db, owner, c.conversation_id, { client_turn_id: crypto.randomUUID(), expected_state_version: 0,
      preferences_revision: prefs.revision, action: "EXPLAIN_CHART", message: "", contexts: [{ source_type: "PLATFORM_DATA",
        context_id: snapshot.context.context_id, snapshot_id: snapshot.context.snapshot_id }] },
    { cfg: { ...loadConfig(env), dailyTurnLimit: 1000, dailyImageLimit: 1000, requireResolvedModel: true }, provider: null, live: productionLive(env, db), requestId: crypto.randomUUID(), log: () => {} });
    expect(envelope.status).toBe("COMPLETED");
    expect(envelope.contexts[0].snapshot_id).toBe(snapshot.context.snapshot_id);
    expect((await db.from("mentor_ai_requests").select("http,runner").eq("run_id", c.conversation_id)).data)
      .toEqual(expect.arrayContaining([{ http: "COUNT", runner: "production-smoke" }, { http: "GENERATE", runner: "production-smoke" }]));
  } finally {
    vi.unstubAllGlobals(); vi.unstubAllEnvs();
    await db.from("mentor_ai_scopes").update({ enabled: false }).eq("prefix", "OWNER-PRODUCTION");
  }
});

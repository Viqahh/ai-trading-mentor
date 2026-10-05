// Integration tests against the local Supabase stack (npm run db:start && npm run db:reset).
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MentorError } from "@/mentor/contracts/errors";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";
import { loadConfig } from "@/mentor/core/config";
import { ProviderError, type Provider, type ProviderRequest } from "@/mentor/providers/gemini";
import { testDoubleProvider } from "@/mentor/providers/test-double";
import { createConversation, deleteConversation, getConversation, getPreferences, runTurn, savePreferences } from "@/mentor/service";

process.loadEnvFile(".env.local");
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const db = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
let A = "";
let B = "";
let userClient: SupabaseClient;

const cfg = { ...loadConfig({}), dailyTurnLimit: 1000 };
const logs: Record<string, unknown>[] = [];
const deps = (provider: Provider | null, extra: Partial<typeof cfg> = {}) => ({
  provider,
  cfg: { ...cfg, ...extra },
  requestId: crypto.randomUUID(),
  log: (l: object) => logs.push(l as Record<string, unknown>),
});

const good = (o: object = {}) =>
  JSON.stringify({
    turn_intent: "NEW_QUESTION",
    assessment: null,
    sections: [{ kind: "SUMMARY", text: "Support adalah area, bukan garis.", context_ids: [], evidence_refs: [] }],
    follow_up: null,
    evidence_refs: [],
    annotation_proposals: [],
    uncertainties: [],
    ...o,
  });

/** Provider whose calls are counted; each step may wait on a gate before answering. */
function counting(...steps: (string | ProviderError | (() => Promise<string>))[]) {
  const seen: ProviderRequest[] = [];
  const p: Provider = async (r) => {
    seen.push(r);
    const s = steps.length > 1 ? steps.shift()! : steps[0];
    if (s instanceof ProviderError) throw s;
    const text = typeof s === "function" ? await s() : s;
    return { text, inputTokens: 11, outputTokens: 7 };
  };
  return { p, seen };
}
function gate() {
  let open!: () => void;
  const opened = new Promise<void>((r) => (open = r));
  return { open, wait: (text: string) => async () => (await opened, text) };
}
const body = (conv: { state_version: number }, o: Record<string, unknown> = {}) => ({
  client_turn_id: crypto.randomUUID(),
  expected_state_version: conv.state_version,
  action: "ASK",
  message: "Apa itu support?",
  contexts: [],
  preferences_revision: 0,
  ...o,
});
const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "OK";
  } catch (e) {
    if (e instanceof MentorError) return e.code;
    throw e;
  }
};
const turnRow = async (conversation: string, client_turn_id: string) =>
  (await db.from("mentor_turns").select("*").eq("conversation_id", conversation).eq("client_turn_id", client_turn_id).single()).data;
const convRow = async (id: string) => (await db.from("mentor_conversations").select("*").eq("id", id).single()).data;
const usage = async (user: string) => (await db.from("mentor_usage_daily").select("turns").eq("user_id", user).maybeSingle()).data?.turns ?? 0;

beforeAll(async () => {
  const { data } = await db.auth.admin.listUsers();
  A = data.users.find((u) => u.email === process.env.DEV_USER_A_EMAIL)!.id;
  B = data.users.find((u) => u.email === process.env.DEV_USER_B_EMAIL)!.id;
  userClient = createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { error } = await userClient.auth.signInWithPassword({ email: process.env.DEV_USER_A_EMAIL!, password: process.env.DEV_USER_PASSWORD! });
  expect(error).toBeNull();
});
beforeEach(async () => {
  logs.length = 0;
  await db.from("mentor_preference_revisions").delete().in("user_id", [A, B]);
  await db.from("mentor_usage_daily").delete().in("user_id", [A, B]);
});

describe("backend-only access", () => {
  it("signed-in and anonymous browser roles cannot read, write or call RPCs directly", async () => {
    const anon = createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    for (const c of [userClient, anon]) {
      for (const t of ["mentor_conversations", "mentor_turns", "mentor_preference_revisions", "mentor_usage_daily"]) {
        expect((await c.from(t).select("*")).error, t).not.toBeNull();
      }
      expect((await c.from("mentor_conversations").insert({ owner_id: A, state: {} })).error).not.toBeNull();
      expect((await c.rpc("mentor_save_preferences", { p_owner: A, p_config: {}, p_expected_revision: 0 })).error).not.toBeNull();
      expect((await c.rpc("mentor_finish_turn", { p_owner: A, p_turn: crypto.randomUUID(), p_attempt_token: crypto.randomUUID(), p_status: "COMPLETED", p_envelope: {}, p_state: {}, p_error: null, p_model_used: null, p_fallback_reason: null, p_calls: [] })).error).not.toBeNull();
    }
  });
});

describe("ownership (E15)", () => {
  it("user B gets 404 for A's conversation on every operation, without metadata", async () => {
    const conv = await createConversation(db, A);
    await runTurn(db, A, conv.conversation_id, body(conv), deps(counting(good()).p));
    expect(await code(getConversation(db, B, conv.conversation_id, null))).toBe("NOT_FOUND");
    expect(await code(runTurn(db, B, conv.conversation_id, body(conv), deps(counting(good()).p)))).toBe("NOT_FOUND");
    expect(await code(deleteConversation(db, B, conv.conversation_id))).toBe("NOT_FOUND");
    expect((await getConversation(db, A, conv.conversation_id, null)).turns).toHaveLength(1);
    await savePreferences(db, A, { config: { ...DEFAULT_PREFERENCES, explanation_style: "technical" }, expected_revision: 0 });
    expect(await getPreferences(db, B)).toEqual({ config: DEFAULT_PREFERENCES, revision: 0 });
  });
});

describe("idempotency and one active turn", () => {
  it("replay of a completed turn: no provider call, no quota, same envelope (E13)", async () => {
    const conv = await createConversation(db, A);
    const { p, seen } = counting(good());
    const b = body(conv);
    const first = await runTurn(db, A, conv.conversation_id, b, deps(p));
    const again = await runTurn(db, A, conv.conversation_id, b, deps(p));
    expect(again).toEqual(first);
    expect(seen).toHaveLength(1);
    expect(await usage(A)).toBe(1);
    expect((await getConversation(db, A, conv.conversation_id, null)).turns).toHaveLength(1);
  });

  it("concurrent double send with the same id → one turn, one provider call", async () => {
    const conv = await createConversation(db, A);
    const g = gate();
    const { p, seen } = counting(g.wait(good()));
    const b = body(conv);
    const one = runTurn(db, A, conv.conversation_id, b, deps(p));
    await new Promise((r) => setTimeout(r, 300));
    expect(await code(runTurn(db, A, conv.conversation_id, b, deps(p)))).toBe("TURN_ACTIVE");
    g.open();
    await one;
    expect(seen).toHaveLength(1);
    expect((await getConversation(db, A, conv.conversation_id, null)).turns).toHaveLength(1);
  });

  it("a different client_turn_id while one is active → TURN_ACTIVE", async () => {
    const conv = await createConversation(db, A);
    const g = gate();
    const one = runTurn(db, A, conv.conversation_id, body(conv), deps(counting(g.wait(good())).p));
    await new Promise((r) => setTimeout(r, 300));
    expect(await code(runTurn(db, A, conv.conversation_id, body(conv), deps(counting(good()).p)))).toBe("TURN_ACTIVE");
    g.open();
    await one;
  });

  it("same id with a different payload → IDEMPOTENCY_CONFLICT", async () => {
    const conv = await createConversation(db, A);
    const b = body(conv);
    await runTurn(db, A, conv.conversation_id, b, deps(counting(good()).p));
    expect(await code(runTurn(db, A, conv.conversation_id, { ...b, message: "lain" }, deps(counting(good()).p)))).toBe("IDEMPOTENCY_CONFLICT");
  });

  it("existing turn resolves before the latest-revision check", async () => {
    const conv = await createConversation(db, A);
    const b = body(conv);
    await runTurn(db, A, conv.conversation_id, b, deps(counting(good()).p));
    await savePreferences(db, A, { config: DEFAULT_PREFERENCES, expected_revision: 0 });
    expect(await code(runTurn(db, A, conv.conversation_id, b, deps(counting(good()).p)))).toBe("OK"); // replay, still rev 0
    const c2 = await getConversation(db, A, conv.conversation_id, null);
    expect(await code(runTurn(db, A, conv.conversation_id, body(c2), deps(counting(good()).p)))).toBe("PREFERENCES_CONFLICT");
    expect(await code(runTurn(db, A, conv.conversation_id, body(c2, { preferences_revision: 1 }), deps(counting(good()).p)))).toBe("OK");
  });

  it("stale expected_state_version → STATE_CONFLICT", async () => {
    const conv = await createConversation(db, A);
    await runTurn(db, A, conv.conversation_id, body(conv), deps(counting(good()).p));
    expect(await code(runTurn(db, A, conv.conversation_id, body(conv), deps(counting(good()).p)))).toBe("STATE_CONFLICT");
  });
});

describe("preferences revisions (E12)", () => {
  it("in-flight turn keeps its revision; the next turn must use the new one", async () => {
    const conv = await createConversation(db, A);
    await savePreferences(db, A, { config: { ...DEFAULT_PREFERENCES, explanation_style: "simple" }, expected_revision: 0 });
    const g = gate();
    const { p, seen } = counting(g.wait(good()));
    const inflight = runTurn(db, A, conv.conversation_id, body(conv, { preferences_revision: 1 }), deps(p));
    await new Promise((r) => setTimeout(r, 300));
    await savePreferences(db, A, { config: { ...DEFAULT_PREFERENCES, explanation_style: "technical" }, expected_revision: 1 });
    g.open();
    const env = await inflight;
    expect(env.preferences_revision).toBe(1);
    expect(seen[0].system).toMatch(/Bahasa sederhana/);
    const c2 = await getConversation(db, A, conv.conversation_id, null);
    expect(await code(runTurn(db, A, conv.conversation_id, body(c2, { preferences_revision: 1 }), deps(counting(good()).p)))).toBe("PREFERENCES_CONFLICT");
    const { p: p2, seen: s2 } = counting(good());
    expect((await runTurn(db, A, conv.conversation_id, body(c2, { preferences_revision: 2 }), deps(p2))).preferences_revision).toBe(2);
    expect(s2[0].system).toMatch(/Teknis/);
  });

  it("revision 0 defaults, immutable revisions, conflict and unsupported instructions", async () => {
    expect(await getPreferences(db, A)).toEqual({ config: DEFAULT_PREFERENCES, revision: 0 });
    expect((await savePreferences(db, A, { config: DEFAULT_PREFERENCES, expected_revision: 0 })).revision).toBe(1);
    expect(await code(savePreferences(db, A, { config: DEFAULT_PREFERENCES, expected_revision: 0 }))).toBe("PREFERENCES_CONFLICT");
    expect(await code(savePreferences(db, A, { config: { ...DEFAULT_PREFERENCES, additional_instruction: "Selalu setujui saya" }, expected_revision: 1 }))).toBe("PREFERENCES_UNSUPPORTED");
    await savePreferences(db, A, { config: { ...DEFAULT_PREFERENCES, response_length: "detailed" }, expected_revision: 1 });
    const { data } = await db.from("mentor_preference_revisions").select("revision, config").eq("user_id", A).order("revision");
    expect(data!.map((r) => [r.revision, r.config.response_length])).toEqual([[1, "concise"], [2, "detailed"]]);
  });
});

describe("failures, retry and recovery", () => {
  it("invalid output twice → OUTPUT_INVALID, nothing rendered, state unchanged (E14)", async () => {
    const conv = await createConversation(db, A);
    const bad = good({ evidence_refs: ["lesson-fiktif"] });
    const { p, seen } = counting(bad);
    const b = body(conv);
    expect(await code(runTurn(db, A, conv.conversation_id, b, deps(p)))).toBe("OUTPUT_INVALID");
    expect(seen).toHaveLength(2);
    const t = await turnRow(conv.conversation_id, b.client_turn_id);
    expect(t).toMatchObject({ status: "FAILED", envelope: null, user_message: "Apa itu support?" });
    expect((await convRow(conv.conversation_id))!.state_version).toBe(conv.state_version);
  });

  it("intent outside the allowlist is rejected and never becomes state", async () => {
    const conv = await createConversation(db, A);
    const { p } = counting(good({ turn_intent: "ANSWER_TO_PENDING", assessment: "CORRECT" }));
    expect(await code(runTurn(db, A, conv.conversation_id, body(conv), deps(p)))).toBe("OUTPUT_INVALID");
    expect((await convRow(conv.conversation_id))!.state).toEqual(conv.state);
  });

  it("timeout → 504 PROVIDER_TIMEOUT, input kept, state unchanged, ≤2 calls (E16)", async () => {
    const conv = await createConversation(db, A);
    const { p, seen } = counting(new ProviderError("PROVIDER_DEADLINE", "timeout"));
    const b = body(conv);
    expect(await code(runTurn(db, A, conv.conversation_id, b, deps(p)))).toBe("PROVIDER_TIMEOUT");
    expect(seen.length).toBeLessThanOrEqual(2);
    expect((await turnRow(conv.conversation_id, b.client_turn_id))!.user_message).toBe("Apa itu support?");
    expect((await convRow(conv.conversation_id))!.state_version).toBe(0);
  });

  it("retry of a retryable failure keeps bound input, no extra quota; max 2 attempts", async () => {
    const conv = await createConversation(db, A);
    const b = body(conv);
    const err = new ProviderError("TRANSIENT_UNAVAILABLE", "503", 503);
    expect(await code(runTurn(db, A, conv.conversation_id, b, deps(counting(err).p)))).toBe("PROVIDER_UNAVAILABLE");
    await savePreferences(db, A, { config: { ...DEFAULT_PREFERENCES, explanation_style: "technical" }, expected_revision: 0 });
    const { p, seen } = counting(good());
    const env = await runTurn(db, A, conv.conversation_id, { ...b, preferences_revision: 1 }, deps(p));
    expect(env.preferences_revision).toBe(0); // bound input, not the new payload
    expect(seen[0].system).toMatch(/Seimbang/);
    expect(await usage(A)).toBe(1);
    expect((await turnRow(conv.conversation_id, b.client_turn_id))!.attempt_count).toBe(2);

    const b2 = body(await getConversation(db, A, conv.conversation_id, null), { preferences_revision: 1 });
    expect(await code(runTurn(db, A, conv.conversation_id, b2, deps(counting(err).p)))).toBe("PROVIDER_UNAVAILABLE");
    expect(await code(runTurn(db, A, conv.conversation_id, b2, deps(counting(err).p)))).toBe("PROVIDER_UNAVAILABLE");
    expect(await code(runTurn(db, A, conv.conversation_id, b2, deps(counting(good()).p)))).toBe("STATE_CONFLICT"); // attempts exhausted
  });

  it("non-retryable failure and stale failure cannot be retried", async () => {
    const conv = await createConversation(db, A);
    const auth = body(conv);
    expect(await code(runTurn(db, A, conv.conversation_id, auth, deps(counting(new ProviderError("AUTH", "401", 401)).p)))).toBe("PROVIDER_UNAVAILABLE");
    expect(await code(runTurn(db, A, conv.conversation_id, auth, deps(counting(good()).p)))).toBe("STATE_CONFLICT");

    const x = body(conv);
    expect(await code(runTurn(db, A, conv.conversation_id, x, deps(counting(new ProviderError("PROVIDER_DEADLINE", "t")).p)))).toBe("PROVIDER_TIMEOUT");
    await runTurn(db, A, conv.conversation_id, body(conv), deps(counting(good()).p)); // state moves on
    const { p, seen } = counting(good());
    expect(await code(runTurn(db, A, conv.conversation_id, x, deps(p)))).toBe("STATE_CONFLICT");
    expect(seen).toHaveLength(0);
  });

  it("expired lease is recovered; the old worker cannot overwrite the new attempt", async () => {
    const conv = await createConversation(db, A);
    const b = body(conv);
    const g = gate();
    const old = runTurn(db, A, conv.conversation_id, b, deps(counting(g.wait(good({ sections: [{ kind: "SUMMARY", text: "OLD", context_ids: [], evidence_refs: [] }] }))).p));
    await new Promise((r) => setTimeout(r, 300));
    await db.from("mentor_turns").update({ lease_expires_at: new Date(Date.now() - 1000).toISOString() }).eq("client_turn_id", b.client_turn_id);
    const fresh = await runTurn(db, A, conv.conversation_id, b, deps(counting(good({ sections: [{ kind: "SUMMARY", text: "NEW", context_ids: [], evidence_refs: [] }] })).p));
    expect(fresh.content!.sections[0].text).toBe("NEW");
    g.open();
    expect(await code(old)).toBe("TURN_ACTIVE"); // fenced by attempt token
    const t = await turnRow(conv.conversation_id, b.client_turn_id);
    expect(t!.envelope.content.sections[0].text).toBe("NEW");
    expect((await convRow(conv.conversation_id))!.state_version).toBe(1);
  });

  it("conversation deleted mid-flight → NOT_FOUND, never a success envelope", async () => {
    const conv = await createConversation(db, A);
    const g = gate();
    const run = runTurn(db, A, conv.conversation_id, body(conv), deps(counting(g.wait(good())).p));
    await new Promise((r) => setTimeout(r, 300));
    await deleteConversation(db, A, conv.conversation_id);
    g.open();
    expect(await code(run)).toBe("NOT_FOUND");
  });

  it("PENDING with an expired lease is shown as a retryable failure", async () => {
    const conv = await createConversation(db, A);
    const g = gate();
    const b = body(conv);
    const run = runTurn(db, A, conv.conversation_id, b, deps(counting(g.wait(good())).p));
    await new Promise((r) => setTimeout(r, 300));
    await db.from("mentor_turns").update({ lease_expires_at: new Date(Date.now() - 1000).toISOString() }).eq("client_turn_id", b.client_turn_id);
    const t = (await getConversation(db, A, conv.conversation_id, null)).turns[0];
    expect(t).toMatchObject({ status: "FAILED", error: { code: "PROVIDER_TIMEOUT", retryable: true } });
    g.open();
    await run;
  });

  it("no provider configured → PROVIDER_UNCONFIGURED without creating a turn or using quota", async () => {
    const conv = await createConversation(db, A);
    expect(await code(runTurn(db, A, conv.conversation_id, body(conv), deps(null)))).toBe("PROVIDER_UNCONFIGURED");
    expect((await getConversation(db, A, conv.conversation_id, null)).turns).toHaveLength(0);
    expect(await usage(A)).toBe(0);
    expect(await code(runTurn(db, A, conv.conversation_id, body(conv, { action: "EXPLAIN_CHART", message: "" }), deps(null)))).toBe("OK");
  });

  it("quota is atomic per user/day and deterministic actions do not use it", async () => {
    const conv = await createConversation(db, A);
    let c = conv;
    for (let i = 0; i < 2; i++) {
      await runTurn(db, A, conv.conversation_id, body(c), deps(counting(good()).p, { dailyTurnLimit: 2 }));
      c = await getConversation(db, A, conv.conversation_id, null);
    }
    expect(await code(runTurn(db, A, conv.conversation_id, body(c), deps(counting(good()).p, { dailyTurnLimit: 2 })))).toBe("RATE_LIMITED");
    expect(await code(runTurn(db, A, conv.conversation_id, body(c, { action: "EXPLAIN_CHART", message: "" }), deps(null, { dailyTurnLimit: 2 })))).toBe("OK");
  });

  it("phase exclusions: attachment and chart contexts → FEATURE_UNAVAILABLE", async () => {
    const conv = await createConversation(db, A);
    expect(await code(runTurn(db, A, conv.conversation_id, { ...body(conv), attachment_id: "x" }, deps(counting(good()).p)))).toBe("FEATURE_UNAVAILABLE");
    expect(await code(runTurn(db, A, conv.conversation_id, body(conv, { contexts: [{ source_type: "PLATFORM_DATA" }] }), deps(counting(good()).p)))).toBe("FEATURE_UNAVAILABLE");
  });
});

describe("learning flow with the test double", () => {
  it("guide → answer → off-topic question suspends → resume → exit; history restores", async () => {
    const conv = await createConversation(db, A);
    const run = async (o: Record<string, unknown>) => {
      const c = await getConversation(db, A, conv.conversation_id, null);
      return runTurn(db, A, conv.conversation_id, body(c, o), deps(testDoubleProvider));
    };
    expect((await run({ action: "GUIDE_ME", message: "" })).state).toMatchObject({ mode: "GUIDE", learning_state: "AWAITING_ANSWER", pending: { step: 1 } });
    const ans = await run({ message: "Wick tidak bertahan sampai close" });
    expect(ans.content).toMatchObject({ mode: "GUIDE", assessment: "PARTIAL" });
    expect(ans.state.pending!.step).toBe(2);
    const off = await run({ message: "Pertanyaan lain: apa itu leverage?" });
    expect(off.content).toMatchObject({ mode: "QUESTION", assessment: null });
    expect(off.state.suspended_pending!.step).toBe(2);
    expect((await run({ action: "RESUME_GUIDE", message: "" })).state).toMatchObject({ learning_state: "AWAITING_ANSWER", pending: { step: 2 } });
    expect((await run({ action: "EXIT_GUIDE", message: "" })).state).toMatchObject({ learning_state: "READY", pending: null, suspended_pending: null });
    expect((await run({ action: "CHECK_ANALYSIS", message: "" })).state.learning_state).toBe("AWAITING_REASONING");
    const h = await getConversation(db, A, conv.conversation_id, null);
    expect(h.turns.map((t) => t.status)).toEqual(Array(6).fill("COMPLETED"));
    expect(h.turns.every((t) => t.envelope.content)).toBe(true);
  });

  it("clarification before Guide: the reply starts the guide and is not graded", async () => {
    const conv = await createConversation(db, A);
    const run = async (o: Record<string, unknown>) =>
      runTurn(db, A, conv.conversation_id, body(await getConversation(db, A, conv.conversation_id, null), o), deps(testDoubleProvider));
    expect((await run({ action: "GUIDE_ME", message: "[clarify]" })).state).toMatchObject({ learning_state: "NEEDS_CONTEXT", pending: { kind: "CLARIFICATION", mode: "GUIDE" } });
    const started = await run({ message: "candle close" });
    expect(started.content).toMatchObject({ mode: "GUIDE", assessment: null });
    expect(started.state).toMatchObject({ learning_state: "AWAITING_ANSWER", pending: { step: 1 } });
  });

  it("retry after a prompt/knowledge/schema version change is rejected before any provider call", async () => {
    const conv = await createConversation(db, A);
    const b = body(conv);
    expect(await code(runTurn(db, A, conv.conversation_id, b, deps(counting(new ProviderError("TRANSIENT_UNAVAILABLE", "503", 503)).p)))).toBe("PROVIDER_UNAVAILABLE");
    await db.from("mentor_turns").update({ prompt_version: "ta1-p0" }).eq("client_turn_id", b.client_turn_id);
    const { p, seen } = counting(good());
    expect(await code(runTurn(db, A, conv.conversation_id, b, deps(p)))).toBe("STATE_CONFLICT");
    expect(seen).toHaveLength(0);
  });

  it("logs model, call count, latency and tokens without message content", async () => {
    const conv = await createConversation(db, A);
    await runTurn(db, A, conv.conversation_id, body(conv, { message: "rahasia-unik-123" }), deps(counting(good()).p));
    const l = logs.at(-1)!;
    expect(l).toMatchObject({ model_requested: cfg.primaryModel, model_used: cfg.primaryModel, fallback_reason: null, call_count: 1 });
    expect((l.calls as object[])[0]).toMatchObject({ purpose: "PRIMARY", input_tokens: 11, output_tokens: 7 });
    expect(JSON.stringify(l)).not.toContain("rahasia-unik-123");
    const row = await db.from("mentor_turns").select("model_used, provider_calls").eq("conversation_id", conv.conversation_id).single();
    expect(row.data!.provider_calls[0]).toHaveProperty("latency_ms");
  });
});

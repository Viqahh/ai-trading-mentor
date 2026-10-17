// TA6 M1 against the local Supabase stack: rate limiter (atomic, windows, cleanup), turn slots across conversations and
// deployments (parallel claims, lease expiry, release on error, global cap), two-account ownership and RLS with real JWTs.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { readdirSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MentorError } from "@/mentor/contracts/errors";
import { loadConfig } from "@/mentor/core/config";
import { ProviderError, type Provider } from "@/mentor/providers/gemini";
import { testDoubleProvider } from "@/mentor/providers/test-double";
import { createConversation, createSnapshot, deleteAttachment, getAttachmentContent, getSnapshot, IMAGE_LIMITS, runTurn, uploadAttachment } from "@/mentor/service";
import { FIXTURE_ID } from "@/mentor/context/historical";
import { rateCheck, rateKeys } from "@/mentor/core/rate-limit";

process.loadEnvFile(".env.local");
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const db = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
let A = "", B = "", devA = "", devB = ""; // A/B: fresh users owned by this file (slots/ownership); devA/devB: seeded users for JWT/RLS
let jwtA: SupabaseClient, jwtB: SupabaseClient;

const cfg = { ...loadConfig({}), dailyTurnLimit: 1000, dailyImageLimit: 1000, imageEnabled: true, useTestProvider: true };
const deps = (provider: Provider) => ({ provider, cfg, requestId: crypto.randomUUID(), log: () => {} });
const answer = JSON.stringify({ turn_intent: "NEW_QUESTION", assessment: null, follow_up: null, evidence_refs: [], annotation_proposals: [], uncertainties: [],
  sections: [{ kind: "SUMMARY", text: "Support adalah area, bukan garis.", context_ids: [], evidence_refs: [] }] });
function counted(wait?: Promise<void>, fail = false) {
  let calls = 0;
  const p: Provider = async () => {
    calls++;
    if (wait) await wait;
    if (fail) throw new ProviderError("TRANSIENT_UNAVAILABLE", "test outage", 503);
    return { text: answer, inputTokens: 1, outputTokens: 1 };
  };
  return { p, calls: () => calls };
}
const gate = () => { let open!: () => void; const opened = new Promise<void>((r) => (open = r)); return { open, opened }; };
const ask = async (user: string) => {
  const c = await createConversation(db, user);
  return { conv: c.conversation_id, body: { client_turn_id: crypto.randomUUID(), expected_state_version: c.state_version, action: "ASK", message: "Apa itu support?", contexts: [], preferences_revision: 0 } };
};
const err = async (p: Promise<unknown>) => p.then(() => null, (e) => (e instanceof MentorError ? e : Promise.reject(e)));
const quota = async (user: string) => (await db.from("mentor_usage_daily").select("turns").eq("user_id", user).maybeSingle()).data?.turns ?? 0;
const limits = (max_user: number, max_global: number) => db.from("mentor_turn_limits").update({ max_user, max_global }).eq("id", true);
const clearPending = () => db.from("mentor_turns").update({ status: "FAILED", attempt_token: null, lease_expires_at: null }).eq("status", "PENDING").in("owner_id", [A, B]);

beforeAll(async () => {
  const { data } = await db.auth.admin.listUsers();
  devA = data.users.find((u) => u.email === process.env.DEV_USER_A_EMAIL)!.id;
  devB = data.users.find((u) => u.email === process.env.DEV_USER_B_EMAIL)!.id;
  // slots count every live PENDING turn of a user: other test files may still hold slots of the seeded users
  const fresh = async (tag: string) => (await db.auth.admin.createUser({ email: `m1-${tag}-${crypto.randomUUID()}@example.test`, email_confirm: true })).data.user!.id;
  [A, B] = [await fresh("a"), await fresh("b")];
  const signed = async (email: string) => {
    const c = createClient(URL, ANON, { auth: { persistSession: false } });
    expect((await c.auth.signInWithPassword({ email, password: process.env.DEV_USER_PASSWORD! })).error).toBeNull();
    return c;
  };
  [jwtA, jwtB] = [await signed(process.env.DEV_USER_A_EMAIL!), await signed(process.env.DEV_USER_B_EMAIL!)];
  await clearPending();
});

afterAll(async () => { for (const id of [A, B]) await db.auth.admin.deleteUser(id); });

describe("M1 rate limiter (mentor_rate_hit)", () => {
  const hit = (key: string, window_s: number, max: number) => db.rpc("mentor_rate_hit", { p_rules: [{ key, window_s, max }] }).then((r) => r.data);
  it("20 parallel hits on one key with max 6 → exactly 6 OK; refusals carry Retry-After within the window", async () => {
    const key = `test:${crypto.randomUUID()}`;
    const out = await Promise.all(Array.from({ length: 20 }, () => hit(key, 60, 6)));
    expect(out.filter((o) => o.outcome === "OK").length).toBe(6);
    for (const o of out.filter((o) => o.outcome === "RATE_LIMITED")) {
      expect(o.retry_after).toBeGreaterThanOrEqual(1);
      expect(o.retry_after).toBeLessThanOrEqual(60);
    }
  });
  it("a new window starts from zero (fixed window); a refused hit still counts", async () => {
    const key = `test:${crypto.randomUUID()}`;
    await new Promise((r) => setTimeout(r, 1000 - (Date.now() % 1000) + 50)); // start of a 1 s window
    expect([(await hit(key, 1, 1)).outcome, (await hit(key, 1, 1)).outcome]).toEqual(["OK", "RATE_LIMITED"]);
    await new Promise((r) => setTimeout(r, 1100));
    expect((await hit(key, 1, 1)).outcome).toBe("OK");
  });
  it("cleanup removes windows older than two hours only", async () => {
    const old = `test:old:${crypto.randomUUID()}`, fresh = `test:fresh:${crypto.randomUUID()}`;
    await db.from("mentor_rate_counters").insert([{ key: old, window_start: new Date(Date.now() - 3 * 3600_000).toISOString(), n: 1 }, { key: fresh, window_start: new Date().toISOString(), n: 1 }]);
    expect((await db.rpc("mentor_rate_cleanup")).data).toBeGreaterThanOrEqual(1);
    const left = (await db.from("mentor_rate_counters").select("key").in("key", [old, fresh])).data!.map((r) => r.key);
    expect(left).toEqual([fresh]);
  });
});

describe("M1 review F1: a refusal at a narrow scope never spends a broader scope's admission", () => {
  const counter = async (key: string) => (await db.from("mentor_rate_counters").select("n").eq("key", key)).data!.reduce((n, r) => n + r.n, 0);
  const keyOf = (cls: "turn", scope: string) => rateKeys(cls, crypto.randomUUID(), "198.51.100.1").find((r) => r.key.startsWith(`${scope}:`))!.key;
  const outcome = (user: string, ip: string) => rateCheck(db, "turn", user, ip).then(() => "OK", (e: MentorError) => `${e.code}`);
  it("attacker A (IP X) sends 60 → 6 OK, 54 refused; global and IP grow by 6 only; B on another IP and C on the same IP still pass", async () => {
    const left = 60_000 - (Date.now() % 60_000);
    if (left < 5000) await new Promise((r) => setTimeout(r, left + 500)); // 60 hits stay inside one minute window
    const ipX = `203.0.113.${Math.floor(Math.random() * 200)}`, ipY = `198.51.100.${Math.floor(Math.random() * 200)}`;
    const globalKey = keyOf("turn", "global"), ipKey = rateKeys("turn", "x", ipX).find((r) => r.key.startsWith("ip:"))!.key;
    const g0 = await counter(globalKey), i0 = await counter(ipKey);
    const A = crypto.randomUUID();
    const out: string[] = [];
    for (let i = 0; i < 60; i++) out.push(await outcome(A, ipX));
    expect([out.filter((o) => o === "OK").length, out.filter((o) => o === "RATE_LIMITED").length]).toEqual([6, 54]);
    expect([(await counter(globalKey)) - g0, (await counter(ipKey)) - i0]).toEqual([6, 6]);
    expect(await outcome(crypto.randomUUID(), ipY)).toBe("OK"); // unrelated user, other IP
    expect(await outcome(crypto.randomUUID(), ipX)).toBe("OK"); // other account on the attacker's IP keeps the IP allowance
  });
  it("30 parallel requests of one user: exactly 6 pass; broader counters move by 6", async () => {
    const globalKey = keyOf("turn", "global");
    const g0 = await counter(globalKey);
    const U = crypto.randomUUID(), ip = `192.0.2.${Math.floor(Math.random() * 200)}`;
    const out = await Promise.all(Array.from({ length: 30 }, () => outcome(U, ip)));
    expect(out.filter((o) => o === "OK").length).toBe(6);
    expect((await counter(globalKey)) - g0).toBeLessThanOrEqual(6 + 2); // + at most a concurrent test elsewhere
  });
  it("hour, IP and global rules still refuse when they are the scope that is full (gate order: narrow → broad)", async () => {
    const hit = (rules: { key: string; window_s: number; max: number }[]) => db.rpc("mentor_rate_hit", { p_rules: rules }).then((r) => r.data);
    const k = () => `test:${crypto.randomUUID()}`;
    const [user, hour, ip, global] = [k(), k(), k(), k()];
    const rules = (m: [number, number, number, number]) => [{ key: user, window_s: 60, max: m[0] }, { key: hour, window_s: 3600, max: m[1] }, { key: ip, window_s: 60, max: m[2] }, { key: global, window_s: 60, max: m[3] }];
    expect((await hit(rules([9, 9, 9, 1]))).outcome).toBe("OK");
    expect(await hit(rules([9, 9, 9, 1]))).toMatchObject({ outcome: "RATE_LIMITED", scope: "test" }); // global full
    expect([await counter(user), await counter(hour), await counter(ip), await counter(global)]).toEqual([1, 1, 1, 2]); // narrower undone
    const [u2, h2] = [k(), k()];
    const hourRules = [{ key: u2, window_s: 60, max: 9 }, { key: h2, window_s: 3600, max: 1 }, { key: global, window_s: 60, max: 99 }];
    expect((await hit(hourRules)).outcome).toBe("OK");
    expect((await hit(hourRules)).outcome).toBe("RATE_LIMITED"); // hour full
    expect([await counter(u2), await counter(global)]).toEqual([1, 3]); // global untouched by the refusal
    const ipRules = [{ key: k(), window_s: 60, max: 9 }, { key: ip, window_s: 60, max: 1 }];
    expect((await hit(ipRules)).outcome).toBe("RATE_LIMITED"); // IP already at 1
  });
});

describe("M1 turn slots (trigger mentor_turn_slot)", () => {
  it("three parallel claims of one user in three conversations → two run, one refused before quota/provider; the slot frees on finish", async () => {
    await clearPending();
    const g = gate();
    const prov = counted(g.opened);
    const q0 = await quota(A);
    const turns = await Promise.all([ask(A), ask(A), ask(A)]);
    const runs = turns.map((t) => err(runTurn(db, A, t.conv, t.body, deps(prov.p))));
    const refused = await Promise.race(runs.map((r, i) => r.then((e) => (e ? i : -1))));
    expect(refused).toBeGreaterThanOrEqual(0);
    const e = await runs[refused];
    expect([e!.code, e!.retryAfter]).toEqual(["RATE_LIMITED", 5]);
    expect((await db.from("mentor_turns").select("id").eq("conversation_id", turns[refused].conv)).data).toEqual([]); // claim rolled back
    g.open();
    expect((await Promise.all(runs)).filter((x) => x === null).length).toBe(2);
    expect([prov.calls(), (await quota(A)) - q0]).toEqual([2, 2]);
    const again = await ask(A); // slots are free again
    expect(await err(runTurn(db, A, again.conv, again.body, deps(counted().p)))).toBeNull();
  });

  it("an expired lease holds no slot; a provider failure frees its slot", async () => {
    await clearPending();
    const g = gate();
    const held = await Promise.all([ask(A), ask(A)]);
    const runs = held.map((t) => err(runTurn(db, A, t.conv, t.body, deps(counted(g.opened).p))));
    await new Promise((r) => setTimeout(r, 300));
    await db.from("mentor_turns").update({ lease_expires_at: new Date(Date.now() - 1000).toISOString() }).in("conversation_id", held.map((t) => t.conv));
    const third = await ask(A);
    expect(await err(runTurn(db, A, third.conv, third.body, deps(counted().p)))).toBeNull();
    g.open();
    await Promise.all(runs); // fenced workers end without writing
    await clearPending();
    const broken = await ask(A);
    expect((await err(runTurn(db, A, broken.conv, broken.body, deps(counted(undefined, true).p))))?.code).toBe("PROVIDER_UNAVAILABLE");
    const after = await Promise.all([ask(A), ask(A)]);
    const g2 = gate();
    const two = after.map((t) => err(runTurn(db, A, t.conv, t.body, deps(counted(g2.opened).p))));
    await new Promise((r) => setTimeout(r, 300));
    g2.open();
    expect(await Promise.all(two)).toEqual([null, null]); // the failed turn did not keep a slot
  });

  it("global cap is shared by every user (and every deployment on this database)", async () => {
    await clearPending();
    await limits(2, 1);
    try {
      const g = gate();
      const a = await ask(A);
      const run = err(runTurn(db, A, a.conv, a.body, deps(counted(g.opened).p)));
      await new Promise((r) => setTimeout(r, 300));
      const b = await ask(B);
      const prov = counted();
      const e = await err(runTurn(db, B, b.conv, b.body, deps(prov.p)));
      expect([e?.code, e?.message, prov.calls()]).toEqual(["RATE_LIMITED", "Mentor sedang sibuk. Coba lagi sebentar lagi.", 0]);
      g.open();
      expect(await run).toBeNull();
    } finally {
      await limits(2, 10);
    }
  });
});

describe("M1 ownership: account B against account A's data (no rows changed, no provider call)", () => {
  const png = (v: number) => sharp({ create: { width: 64, height: 40, channels: 3, background: { r: v, g: 30, b: 60 } } }).png().toBuffer();
  const roomy = { ...IMAGE_LIMITS, dailyUploads: 10_000 };
  it("image of A in B's conversation, A's observation in B's confirmation, retry of A's turn, A's snapshot and attachment", async () => {
    await clearPending();
    const ca = await createConversation(db, A);
    const upA = await uploadAttachment(db, A, ca.conversation_id, { mime: "image/png", data: await png(11) }, roomy);
    const tA = { client_turn_id: crypto.randomUUID(), expected_state_version: ca.state_version, action: "ASK", message: "Apa yang terlihat?",
      contexts: [{ source_type: "UPLOADED_IMAGE", attachment_id: upA.attachment_id }], preferences_revision: 0 };
    const envA = await runTurn(db, A, ca.conversation_id, tA, deps(testDoubleProvider));
    const obsA = envA.image!.observation_id;
    const before = (await db.from("mentor_turns").select("id, status, attempt_count").eq("owner_id", A)).data;

    const cb = await createConversation(db, B);
    const prov = counted();
    const bodyB = (contexts: unknown[]) => ({ client_turn_id: crypto.randomUUID(), expected_state_version: cb.state_version, action: "ASK", message: "x", contexts, preferences_revision: 0 });
    expect((await err(runTurn(db, B, cb.conversation_id, bodyB([{ source_type: "UPLOADED_IMAGE", attachment_id: upA.attachment_id }]), deps(prov.p))))?.code)
      .toMatch(/NOT_FOUND|CONTEXT_UNAVAILABLE/);
    const upB = await uploadAttachment(db, B, cb.conversation_id, { mime: "image/png", data: await png(12) }, roomy);
    expect((await err(runTurn(db, B, cb.conversation_id,
      bodyB([{ source_type: "UPLOADED_IMAGE", attachment_id: upB.attachment_id, confirmed: { observation_id: obsA, label_ids: ["lbl-1"] } }]), deps(prov.p))))?.code)
      .toBe("CONTEXT_CHANGED");
    expect((await err(runTurn(db, B, ca.conversation_id, tA, deps(prov.p))))?.code).toBe("NOT_FOUND"); // retry of A's turn
    const snap = await createSnapshot(db, A, { conversation_id: ca.conversation_id, fixture_id: FIXTURE_ID });
    expect((await err(getSnapshot(db, B, snap.context.snapshot_id)))?.code).toBe("NOT_FOUND");
    expect((await err(getAttachmentContent(db, B, upA.attachment_id)))?.code).toBe("NOT_FOUND");
    expect((await err(deleteAttachment(db, B, upA.attachment_id)))?.code).toBe("NOT_FOUND");
    expect(prov.calls()).toBe(0);
    expect((await db.from("mentor_turns").select("id, status, attempt_count").eq("owner_id", A)).data).toEqual(before);
    expect((await db.from("mentor_turns").select("id").eq("owner_id", B).eq("conversation_id", cb.conversation_id)).data).toEqual([]);
  });
});

describe("M1 RLS with real JWTs (user A, user B) and anon", () => {
  // table → one real column and a value of its type, so update/delete reach the privilege check (not a 22P02/PGRST204 error)
  const uuid = "00000000-0000-4000-8000-000000000000";
  const TABLES: Record<string, [string, unknown]> = {
    mentor_ai_requests: ["id", uuid], mentor_ai_scopes: ["prefix", "x"], mentor_ai_usage: ["request_id", uuid], mentor_attachments: ["id", uuid],
    mentor_conversations: ["id", uuid], mentor_image_observations: ["id", uuid], mentor_image_resolutions: ["id", uuid], mentor_preference_revisions: ["user_id", uuid],
    mentor_rate_counters: ["key", "x"], mentor_snapshots: ["id", uuid], mentor_turn_limits: ["id", true], mentor_turns: ["id", uuid], mentor_usage_daily: ["user_id", uuid] };
  // every public.mentor_* function with its real parameter names (from the migrations), all passed as null
  const RPCS = new Map<string, Record<string, null>>();
  for (const f of readdirSync("supabase/migrations").sort())
    for (const m of readFileSync(`supabase/migrations/${f}`, "utf8").matchAll(/create (?:or replace )?function public\.(mentor_[a-z_]+)\(([^)]*)\)\s*returns\s+(?!trigger)/g))
      RPCS.set(m[1], Object.fromEntries(m[2].split(",").map((x) => x.trim().split(/\s+/)[0]).filter(Boolean).map((n) => [n, null])));
  it("every mentor table refuses select/insert/update/delete and every RPC refuses execution (42501) for each browser identity", async () => {
    const anon = createClient(URL, ANON, { auth: { persistSession: false } });
    expect((await jwtA.auth.getUser()).data.user?.id).toBe(devA); // a real, valid user JWT, not the anon key
    expect((await jwtB.auth.getUser()).data.user?.id).toBe(devB);
    expect(RPCS.size).toBeGreaterThanOrEqual(14);
    for (const [who, c] of [["A", jwtA], ["B", jwtB], ["anon", anon]] as const) {
      for (const [t, [col, v]] of Object.entries(TABLES)) {
        expect((await c.from(t).select("*").limit(1)).error?.code, `${who} select ${t}`).toBe("42501");
        expect((await c.from(t).insert({ [col]: v })).error?.code, `${who} insert ${t}`).toBe("42501");
        expect((await c.from(t).update({ [col]: v }).eq(col, v)).error?.code, `${who} update ${t}`).toBe("42501");
        expect((await c.from(t).delete().eq(col, v)).error?.code, `${who} delete ${t}`).toBe("42501");
      }
      for (const [f, args] of RPCS) expect((await c.rpc(f, args)).error?.code, `${who} rpc ${f}`).toBe("42501");
    }
  });
});

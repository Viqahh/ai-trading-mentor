// TA6 M1 load test against a LOCAL `next dev` server with the test provider (no AI; the test provider is off in production builds): real HTTP, session cookies, Postgres limiter
// and turn slots. Measures the app + local DB, not Vercel or OpenAI capacity.
// Run: start `next dev` (MENTOR_TEST_PROVIDER=1, MENTOR_IMAGE_ENABLED=true, MENTOR_APP_ORIGIN=<base>), then
//   npx tsx scripts/load-test.ts http://127.0.0.1:3200 > <report.json>
// Creates temporary local users (random in-memory passwords, never printed) and deletes them (cascade) at the end.
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import sharp from "sharp";

process.loadEnvFile(".env.local");
const BASE = process.argv[2] ?? "http://127.0.0.1:3200";
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(URL_) || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(BASE)) throw new Error("local stack only");
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

type User = { id: string; cookie: string };
async function makeUser(i: number, run: string): Promise<User> {
  const email = `load-${run}-${i}@example.test`, password = crypto.randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const jar = new Map<string, string>();
  const sb = createServerClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (l) => l.forEach((c) => jar.set(c.name, c.value)) } });
  const s = await sb.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  return { id: data.user.id, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") };
}

type Hit = { status: number; ms: number; retryAfter: string | null; conv?: string };
async function call(u: User, path: string, init: RequestInit = {}): Promise<Hit & { body: any }> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const t0 = performance.now();
  const r = await fetch(BASE + path, { ...init, headers: { cookie: u.cookie, ...(init.headers ?? {}) } });
  const body = await r.json().catch(() => null);
  return { status: r.status, ms: performance.now() - t0, retryAfter: r.headers.get("retry-after"), body };
}
const json = (b: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify(b) });
async function newConv(u: User) {
  const r = await call(u, "/api/mentor/conversations", json({}));
  if (r.status !== 200) throw new Error(`conversation create ${r.status} ${r.body?.code}`); // setup must not be rate limited silently
  return r.body as { conversation_id: string; state_version: number };
}
async function turn(u: User, message: string): Promise<Hit> {
  const c = await newConv(u);
  const h = await call(u, `/api/mentor/conversations/${c.conversation_id}/turns`, json({ client_turn_id: crypto.randomUUID(), expected_state_version: c.state_version,
    action: "ASK", message, contexts: [], preferences_revision: 0 }));
  return { ...h, conv: c.conversation_id };
}
const q = (v: number[], p: number) => { const s = [...v].sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]) : null; };
function summary(name: string, hits: Hit[], extra: object = {}) {
  const by: Record<string, number[]> = {};
  for (const h of hits) (by[h.status] ??= []).push(h.ms);
  return { scenario: name, requests: hits.length, ...extra,
    by_status: Object.fromEntries(Object.entries(by).map(([s, ms]) => [s, { n: ms.length, p50_ms: q(ms, 0.5), p95_ms: q(ms, 0.95) }])),
    retry_after: [...new Set(hits.filter((h) => h.status === 429).map((h) => h.retryAfter))] };
}
const turnsIn = async (convs: string[]) => {
  const { data, error } = await admin.from("mentor_turns").select("conversation_id").in("conversation_id", convs.filter(Boolean));
  if (error) throw new Error(error.message);
  return data.map((r) => r.conversation_id);
};
const aiRequests = async () => (await admin.from("mentor_ai_requests").select("id", { count: "exact", head: true })).count ?? 0;
const quotaOf = async (ids: string[]) => ((await admin.from("mentor_usage_daily").select("turns").in("user_id", ids)).data ?? []).reduce((n, r) => n + r.turns, 0);
/** Refused turns must leave nothing behind: no turn row in their conversation (claim never ran or rolled back). */
async function noTrace(hits: Hit[]) {
  const refused = hits.filter((h) => h.status === 429).map((h) => h.conv!);
  const left = await turnsIn(refused);
  return { refused: refused.length, refused_with_turn_row: left.length };
}

(async () => {
  const run = Date.now().toString(36);
  const users = await Promise.all(Array.from({ length: 25 }, (_, i) => makeUser(i, run)));
  // warm-up (dev server compiles each route on first use; not measured)
  const w = await newConv(users[24]);
  await turn(users[24], "Apa itu support?");
  await call(users[24], `/api/mentor/conversations/${w.conversation_id}?limit=1`);
  await call(users[24], `/api/mentor/conversations/${w.conversation_id}/attachments`, { method: "POST", headers: { "content-type": "image/png", origin: BASE },
    body: new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: "#000" } }).png().toBuffer()) });
  const ai0 = await aiRequests();
  const out: object[] = [];
  try {
    // (a) 10 users, one normal turn each, all at once
    const a = await Promise.all(users.slice(0, 10).map((u) => turn(u, "Apa itu support?")));
    out.push(summary("a: 10 users x 1 turn, concurrent", a, await noTrace(a)));
    // (b) one user, 5 slow turns in 5 conversations at once → 2 slots
    const b = await Promise.all(Array.from({ length: 5 }, () => turn(users[10], "[slow] Apa itu resistance?")));
    out.push(summary("b: 1 user x 5 slow turns across conversations (slots per user = 2)", b, await noTrace(b)));
    // (c) overload: 13 users, one slow turn each, at once → global slots = 10
    const c = await Promise.all(users.slice(11, 24).map((u) => turn(u, "[slow] Apa itu trend?")));
    out.push(summary("c: 13 users x 1 slow turn (global slots = 10)", c, await noTrace(c)));
    // (d) polling burst: one user 150 GETs at once vs. read limit 120/min; plus normal polling (one GET per 2 s) by another user
    const pc = await newConv(users[0]);
    const d = await Promise.all(Array.from({ length: 150 }, () => call(users[0], `/api/mentor/conversations/${pc.conversation_id}?limit=1`)));
    out.push(summary("d: 150 concurrent GET conversation, one user (read 120/min)", d));
    const pc2 = await newConv(users[1]);
    const normal: Hit[] = [];
    for (let i = 0; i < 5; i++) { normal.push(await call(users[1], `/api/mentor/conversations/${pc2.conversation_id}?limit=1`)); await new Promise((r) => setTimeout(r, 2000)); }
    out.push(summary("d2: normal UI polling (5 GETs, 2 s apart)", normal));
    // (e) uploads: one user, 8 small images at once vs. upload 5/min
    const png = await sharp({ create: { width: 64, height: 40, channels: 3, background: "#246" } }).png().toBuffer();
    const uc = await newConv(users[2]);
    const e = await Promise.all(Array.from({ length: 8 }, () => call(users[2], `/api/mentor/conversations/${uc.conversation_id}/attachments`,
      { method: "POST", headers: { "content-type": "image/png", origin: BASE }, body: new Uint8Array(png) })));
    out.push(summary("e: 8 concurrent uploads, one user (upload 5/min; one draft per conversation)", e));
    // (g) review F1, cross-scope: attacker sends 20 turns back to back (user 6/min); the shared global counter may only grow by
    // what was admitted, and an unrelated user still gets through
    const gKey = "global:turn:60:all";
    const win = () => new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString();
    const gNow = async (w: string) => (await admin.from("mentor_rate_counters").select("n").eq("key", gKey).eq("window_start", w)).data?.[0]?.n ?? 0;
    const left = 60_000 - (Date.now() % 60_000);
    if (left < 20_000) await new Promise((r) => setTimeout(r, left + 500));
    const w0 = win();
    const g0 = await gNow(w0);
    const g: Hit[] = [];
    for (let i = 0; i < 20; i++) g.push(await turn(users[4], "Apa itu spread?"));
    const victim = await turn(users[5], "Apa itu spread?");
    out.push(summary("g: attacker 20 sequential turns, then an unrelated user (review F1)", [...g, victim],
      { attacker_ok: g.filter((h) => h.status === 200).length, victim_status: victim.status, same_window: win() === w0, global_counter_delta: (await gNow(w0)) - g0, ...(await noTrace(g)) }));
    // (f) fixed-window edge: one user, 6 turns just before a minute boundary and 6 just after (user turn 6/min)
    const wait = 60_000 - (Date.now() % 60_000) - 2500;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const f1 = await Promise.all(Array.from({ length: 6 }, () => turn(users[3], "Apa itu pip?")));
    await new Promise((r) => setTimeout(r, Math.max(0, 60_000 - (Date.now() % 60_000) + 200)));
    const f2 = await Promise.all(Array.from({ length: 7 }, () => turn(users[3], "Apa itu lot?")));
    out.push(summary("f: window edge — 6 turns before + 7 after a minute boundary (user 6/min)", [...f1, ...f2],
      { before_ok: f1.filter((h) => h.status === 200).length, after_ok: f2.filter((h) => h.status === 200).length, ...(await noTrace([...f1, ...f2])) }));
    const ok = [a, b, c, g, [victim], f1, f2].flat().filter((h) => h.status === 200).length;
    out.push({ invariant: "no AI request rows and quota only for accepted turns", ai_requests_delta: (await aiRequests()) - ai0,
      accepted_turns: ok, quota_used: (await quotaOf(users.slice(0, 24).map((u) => u.id))) });
  } finally {
    for (const u of users) await admin.auth.admin.deleteUser(u.id);
  }
  console.log(JSON.stringify({ base: BASE, at: new Date().toISOString(), results: out }, null, 2));
})();

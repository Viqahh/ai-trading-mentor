// Executes the real migration on PGlite (in-process Postgres) with a stubbed auth schema.
// Covers SQL logic without Docker; tests/db covers the full Supabase stack (PostgREST, Auth).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { PROMPT_VERSION } from "@/mentor/core/compile";
import { makeSnapshot } from "@/mentor/context/historical";
import type { HistoricalSnapshot } from "@/mentor/contracts/context";

const pg = new PGlite();
const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const uuid = () => crypto.randomUUID();
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loose RPC result rows in tests
type Rec = Record<string, any>;

async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  return (await pg.query<T>(sql, params)).rows[0];
}
const claim = async (o: Record<string, unknown>) =>
  (
    await one<{ r: Rec }>(
      `select public.mentor_claim_turn($1,$2,$3,$4,'ASK','m','[]'::jsonb,$5,$6,$9,$10,$11,$7,$8,45,null,null,$12::jsonb) as r`,
      [o.owner ?? A, o.conv, o.id, o.hash ?? "h", o.sv ?? 0, o.rev ?? 0, o.needs ?? true, o.limit ?? 100, o.kv ?? "k", o.pv ?? "p", o.sch ?? 1,
        o.prov === undefined ? null : JSON.stringify(o.prov)],
    )
  ).r;
const finish = async (o: Record<string, unknown>) =>
  (
    await one<{ r: Rec }>(
      `select public.mentor_finish_turn($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,'m',null,'[]'::jsonb) as r`,
      [o.owner ?? A, o.turn, o.token, o.status ?? "COMPLETED", JSON.stringify(o.envelope ?? { ok: 1 }), JSON.stringify({ s: 1 }), o.error ? JSON.stringify(o.error) : null],
    )
  ).r;
const newConv = async (owner = A) => (await one<{ id: string }>(`insert into mentor_conversations (owner_id, state) values ($1, '{}') returning id`, [owner])).id;
const sv = async (id: string) => (await one<{ v: number }>(`select state_version v from mentor_conversations where id=$1`, [id])).v;

beforeAll(async () => {
  await pg.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create table auth.users (id uuid primary key);
    insert into auth.users values ('${A}'), ('${B}');
    grant usage on schema public to anon, authenticated, service_role;
    -- mimic Supabase default privileges so the migration's revokes are meaningful
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  `);
  for (const f of readdirSync("supabase/migrations").sort()) await pg.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  // These SQL tests leave live PENDING turns of one user on purpose; turn slots (M1) are tested in tests/db/m1-limits.test.ts.
  await pg.exec("update public.mentor_turn_limits set max_user = 1000, max_global = 1000");
});

describe("migration SQL (PGlite)", () => {
  it("browser roles have no table or function access; service_role does", async () => {
    for (const role of ["anon", "authenticated"]) {
      await pg.exec(`set role ${role}`);
      await expect(pg.query("select * from public.mentor_turns")).rejects.toThrow(/permission denied/);
      await expect(pg.query(`select public.mentor_save_preferences('${A}', '{}'::jsonb, 0)`)).rejects.toThrow(/permission denied/);
      await pg.exec("reset role");
    }
    await pg.exec("set role service_role");
    await expect(pg.query("select count(*) from public.mentor_turns")).resolves.toBeTruthy();
    await pg.exec("reset role");
  });

  it("claim → finish; replay; payload mismatch; ownership", async () => {
    const conv = await newConv();
    const id = uuid();
    expect((await claim({ conv, id, owner: B })).outcome).toBe("NOT_FOUND");
    const c = await claim({ conv, id });
    expect(c.outcome).toBe("CLAIMED");
    expect((await finish({ turn: c.turn.id, token: c.turn.attempt_token })).outcome).toBe("OK");
    expect(await sv(conv)).toBe(1);
    const r = await claim({ conv, id, rev: 99, sv: 0 }); // existing turn resolved before revision/state checks
    expect(r.outcome).toBe("REPLAY");
    expect(r.turn.envelope).toEqual({ ok: 1, state_version: 1 });
    expect((await claim({ conv, id, hash: "other" })).outcome).toBe("IDEMPOTENCY_CONFLICT");
    expect((await one<{ n: number }>("select turns n from mentor_usage_daily where user_id=$1", [A])).n).toBe(1);
  });

  it("one active turn per conversation, any client_turn_id; unique index backs it up", async () => {
    const conv = await newConv();
    const c = await claim({ conv, id: uuid() });
    expect(c.outcome).toBe("CLAIMED");
    expect((await claim({ conv, id: uuid() })).outcome).toBe("TURN_ACTIVE");
    expect((await claim({ conv, id: c.turn.client_turn_id })).outcome).toBe("TURN_ACTIVE");
    await expect(
      pg.query(
        `insert into mentor_turns (conversation_id, owner_id, client_turn_id, request_hash, action, user_message, context_refs, base_state_version, preferences_revision, knowledge_version, prompt_version, response_schema_version, status)
         values ($1,$2,$3,'h','ASK','m','[]',0,0,'k','p',1,'PENDING')`,
        [conv, A, uuid()],
      ),
    ).rejects.toThrow(/duplicate key/);
  });

  it("expired lease is recovered and the old token is fenced", async () => {
    const conv = await newConv();
    const id = uuid();
    const old = await claim({ conv, id });
    await pg.query("update mentor_turns set lease_expires_at = now() - interval '1 second' where id=$1", [old.turn.id]);
    const fresh = await claim({ conv, id });
    expect(fresh.outcome).toBe("CLAIMED");
    expect(fresh.turn.attempt_count).toBe(2);
    expect(fresh.turn.attempt_token).not.toBe(old.turn.attempt_token);
    expect((await finish({ turn: old.turn.id, token: old.turn.attempt_token })).outcome).toBe("STALE_ATTEMPT");
    expect((await finish({ turn: fresh.turn.id, token: fresh.turn.attempt_token })).outcome).toBe("OK");
    expect(await sv(conv)).toBe(1);
  });

  it("retry rules: retryable + attempts < 2 + not stale; failure never advances state", async () => {
    const conv = await newConv();
    const id = uuid();
    const t1 = await claim({ conv, id });
    await finish({ turn: t1.turn.id, token: t1.turn.attempt_token, status: "FAILED", error: { code: "X", retryable: true } });
    expect(await sv(conv)).toBe(0);
    const t2 = await claim({ conv, id, rev: 5 }); // retry ignores new payload revision; keeps bound input
    expect(t2.outcome).toBe("CLAIMED");
    expect(t2.turn.preferences_revision).toBe(0);
    await finish({ turn: t2.turn.id, token: t2.turn.attempt_token, status: "FAILED", error: { code: "X", retryable: true } });
    expect((await claim({ conv, id })).outcome).toBe("NOT_RETRYABLE"); // 2 attempts used

    const n = uuid();
    const t3 = await claim({ conv, id: n });
    await finish({ turn: t3.turn.id, token: t3.turn.attempt_token, status: "FAILED", error: { code: "AUTH", retryable: false } });
    expect((await claim({ conv, id: n })).outcome).toBe("NOT_RETRYABLE");

    const s = uuid();
    const t4 = await claim({ conv, id: s });
    await finish({ turn: t4.turn.id, token: t4.turn.attempt_token, status: "FAILED", error: { code: "X", retryable: true } });
    const t5 = await claim({ conv, id: uuid() });
    await finish({ turn: t5.turn.id, token: t5.turn.attempt_token });
    expect((await claim({ conv, id: s, sv: 1 })).outcome).toBe("STALE");
  });

  it("retry with changed prompt/knowledge/schema version is rejected before re-claim", async () => {
    const conv = await newConv();
    for (const changed of [{ pv: "p2" }, { kv: "k2" }, { sch: 2 }]) {
      const id = uuid();
      const t = await claim({ conv, id });
      await finish({ turn: t.turn.id, token: t.turn.attempt_token, status: "FAILED", error: { code: "X", retryable: true } });
      expect((await claim({ conv, id, ...changed })).outcome).toBe("VERSION_CHANGED");
      const row = await one<{ status: string; attempt_count: number }>("select status, attempt_count from mentor_turns where id=$1", [t.turn.id]);
      expect(row).toEqual({ status: "FAILED", attempt_count: 1 });
      expect((await claim({ conv, id })).outcome).toBe("CLAIMED"); // same versions still retry
      const again = await one<{ attempt_token: string }>("select attempt_token from mentor_turns where id=$1", [t.turn.id]);
      await finish({ turn: t.turn.id, token: again.attempt_token, status: "FAILED", error: { code: "X", retryable: false } });
    }
  });

  it("D-61: a retry under another provider/model/config, or of a turn claimed before provider binding, is rejected", async () => {
    const conv = await newConv();
    const OPENAI = { provider: "openai", model: "gpt-6-luna", reasoning_effort: "low", max_output_tokens: 2400, fallback_model: null };
    for (const [first, retry] of [[null, OPENAI], [OPENAI, { ...OPENAI, model: "other" }], [OPENAI, { ...OPENAI, provider: "test-double" }],
      [OPENAI, { ...OPENAI, max_output_tokens: 1200 }]] as const) {
      const id = uuid();
      const t = await claim({ conv, id, prov: first ?? undefined });
      expect(t.turn.provider_config).toEqual(first);
      await finish({ turn: t.turn.id, token: t.turn.attempt_token, status: "FAILED", error: { code: "PROVIDER_UNAVAILABLE", retryable: true } });
      expect((await claim({ conv, id, prov: retry })).outcome).toBe("VERSION_CHANGED");
      expect(await one("select status, attempt_count from mentor_turns where id=$1", [t.turn.id])).toEqual({ status: "FAILED", attempt_count: 1 });
      if (first) {
        const again = await claim({ conv, id, prov: first }); // same identity still retries
        expect(again.outcome).toBe("CLAIMED");
        await finish({ turn: t.turn.id, token: again.turn.attempt_token, status: "FAILED", error: { code: "X", retryable: false } });
      }
    }
  });

  it.each(["ta1-p1", "ta1-p2", "ta1-p3", "ta2-p1", "ta2-p2", "ta2-p3", "ta2-p4", "ta2-p5", "ta2-p6", "ta2-p7", "ta2-p8", "ta2-p9", "ta2-p10", "ta2-p11", "ta2-p12", "ta2-p13", "ta2-p14", "ta2-p15"])("a failed %s turn is rejected under the current prompt version (ta2-p10) before re-claim", async (old) => {
    expect(PROMPT_VERSION).toBe("ta2-p16");
    const conv = await newConv();
    const id = uuid();
    const t = await claim({ conv, id, pv: old });
    await finish({ turn: t.turn.id, token: t.turn.attempt_token, status: "FAILED", error: { code: "PROVIDER_TIMEOUT", retryable: true } });
    // service.runTurn passes PROMPT_VERSION and only calls the provider after outcome CLAIMED
    expect((await claim({ conv, id, pv: PROMPT_VERSION })).outcome).toBe("VERSION_CHANGED");
    expect(await one("select status, attempt_count, attempt_token from mentor_turns where id=$1", [t.turn.id])).toEqual({ status: "FAILED", attempt_count: 1, attempt_token: null });
  });

  it("revision/state checks for new turns, atomic quota, deterministic turns skip quota", async () => {
    const conv = await newConv(B);
    expect((await claim({ owner: B, conv, id: uuid(), rev: 1 })).outcome).toBe("PREFERENCES_CONFLICT");
    expect((await claim({ owner: B, conv, id: uuid(), sv: 3 })).outcome).toBe("STATE_CONFLICT");
    const c = await claim({ owner: B, conv, id: uuid(), limit: 1 });
    await finish({ owner: B, turn: c.turn.id, token: c.turn.attempt_token });
    expect((await claim({ owner: B, conv, id: uuid(), sv: 1, limit: 1 })).outcome).toBe("RATE_LIMITED");
    expect((await claim({ owner: B, conv, id: uuid(), sv: 1, limit: 1, needs: false })).outcome).toBe("CLAIMED");
  });

  it("preferences: immutable revisions with optimistic concurrency", async () => {
    const save = async (exp: number) => (await one<{ r: Rec }>(`select public.mentor_save_preferences($1, '{"a":1}'::jsonb, $2) as r`, [B, exp])).r;
    expect(await save(0)).toEqual({ outcome: "OK", revision: 1 });
    expect((await save(0)).outcome).toBe("PREFERENCES_CONFLICT");
    expect(await save(1)).toEqual({ outcome: "OK", revision: 2 });
  });
});
async function insertSnapshot(conv: string, owner=A) {
  const s=makeSnapshot(conv);
  await pg.query(`insert into mentor_snapshots(id,owner_id,conversation_id,context_id,fixture_id,fixture_hash,payload) values ($1,$2,$3,$4,$5,$6,$7::jsonb)`,
    [s.context.snapshot_id,owner,conv,s.context.context_id,s.fixture_id,s.fixture_hash,JSON.stringify(s)]);
  return s;
}
async function chartClaim(conv: string, s: HistoricalSnapshot|null, o: Record<string,unknown>={}) {
  return (await one<{r:Rec}>(`select mentor_claim_turn($1,$2,$3,$4,$5,'m',$6::jsonb,$7,0,'k','p',2,true,1000,45) r`,
    [o.owner??A,conv,o.id??uuid(),o.hash??'h',o.action??'ASK',JSON.stringify(s?[s.context]:[]),o.sv??0])).r;
}
describe('TA2 snapshot SQL',()=> {
  it('browser denied; service may read but cannot update; owner trigger also rejects update',async()=> {
    const conv=await newConv();const s=await insertSnapshot(conv);
    for(const role of ['anon','authenticated']){await pg.exec(`set role ${role}`);await expect(pg.query('select * from mentor_snapshots')).rejects.toThrow(/permission denied/);await pg.exec('reset role');}
    await pg.exec('set role service_role');await expect(pg.query('select * from mentor_snapshots')).resolves.toBeTruthy();
    await expect(pg.query('update mentor_snapshots set fixture_id=fixture_id')).rejects.toThrow(/permission denied/);await pg.exec('reset role');
    await expect(pg.query('update mentor_snapshots set payload=payload where id=$1',[s.context.snapshot_id])).rejects.toThrow(/immutable/);
  });
  it('foreign owner, payload identity and duplicate capture are constrained',async()=> {
    const conv=await newConv();const s=await insertSnapshot(conv);
    await expect(insertSnapshot(await newConv(),B)).rejects.toThrow(/foreign key/);
    await expect(insertSnapshot(conv)).rejects.toThrow(/duplicate key/);
    const x=makeSnapshot(await newConv());await expect(pg.query(`insert into mentor_snapshots(id,owner_id,conversation_id,context_id,fixture_id,fixture_hash,payload) values ($1,$2,$3,$4,'f','h','{}')`,
      [x.context.snapshot_id,A,conv,x.context.context_id])).rejects.toThrow(/check constraint/);
    expect(s.candles).toHaveLength(16);
  });
  it('snapshot from another conversation or owner is refused before quota',async()=> {
    const first=await newConv(),second=await newConv();const s=await insertSnapshot(first);
    const before=await one('select turns from mentor_usage_daily where user_id=$1',[A]);
    expect((await chartClaim(second,s)).outcome).toBe('NOT_FOUND');
    expect((await chartClaim(first,s,{owner:B})).outcome).toBe('NOT_FOUND');
    expect(await one('select turns from mentor_usage_daily where user_id=$1',[A])).toEqual(before);
  });
  it('tampered context metadata rejected, valid snapshot id persisted',async()=> {
    const conv=await newConv();const s=await insertSnapshot(conv);const x=structuredClone(s);x.context.market_time='2026-01-01T00:00:00Z';
    expect((await chartClaim(conv,x)).outcome).toBe('CONTEXT_UNAVAILABLE');
    const r=await chartClaim(conv,s);expect(r.outcome).toBe('CLAIMED');expect(r.turn.snapshot_id).toBe(s.context.snapshot_id);
  });
  it('pending binding rejects different or missing snapshot, EXIT remains possible',async()=> {
    const conv=await newConv();const s=await insertSnapshot(conv);
    await pg.query(`update mentor_conversations set state=$2::jsonb where id=$1`,[conv,JSON.stringify({pending:{context_binding:s.context},suspended_pending:null})]);
    expect((await chartClaim(conv,null)).outcome).toBe('CONTEXT_CHANGED');
    const other=await insertSnapshot(await newConv());expect((await chartClaim(conv,other)).outcome).toBe('NOT_FOUND');
    expect((await chartClaim(conv,null,{action:'EXIT_GUIDE'})).outcome).toBe('CLAIMED');
  });
  it('replay preserves source; retry cannot change bound context even with same hash',async()=> {
    const conv=await newConv();const s=await insertSnapshot(conv);const id=uuid();const r=await chartClaim(conv,s,{id});
    await finish({turn:r.turn.id,token:r.turn.attempt_token,status:'FAILED',error:{code:'X',retryable:true}});
    expect((await chartClaim(conv,null,{id})).outcome).toBe('IDEMPOTENCY_CONFLICT');
    const again=await chartClaim(conv,s,{id});expect(again.outcome).toBe('CLAIMED');
    await finish({turn:again.turn.id,token:again.turn.attempt_token,envelope:{contexts:[s.context]}});
    const replay=await chartClaim(conv,null,{id,sv:99});expect(replay.outcome).toBe('REPLAY');expect(replay.turn.envelope.contexts).toEqual([s.context]);
  });
  it('conversation delete cascades snapshots and their turns, other conversation survives',async()=> {
    const conv=await newConv(),other=await newConv();const s=await insertSnapshot(conv),kept=await insertSnapshot(other);
    await chartClaim(conv,s);await pg.query('delete from mentor_conversations where id=$1',[conv]);
    expect((await one<{n:number}>('select count(*)::int n from mentor_snapshots where id=$1',[s.context.snapshot_id])).n).toBe(0);
    expect((await one<{n:number}>('select count(*)::int n from mentor_turns where conversation_id=$1',[conv])).n).toBe(0);
    expect((await one<{n:number}>('select count(*)::int n from mentor_snapshots where id=$1',[kept.context.snapshot_id])).n).toBe(1);
  });
});

describe("TA3 image SQL (PGlite)", () => {
  const OBS = { observer_version: "ta3-o1", observation_schema_version: 1, provider: "test-double", model_requested: "m1" };
  const newUser = async () => (await one<{ id: string }>("insert into auth.users values (gen_random_uuid()) returning id")).id;
  const draft = async (owner: string, conv: string, size = 100, caps: { user?: number; global?: number; daily?: number } = {}) =>
    (await one<{ r: Rec }>("select public.mentor_put_draft($1,$2,$3,'image/png',10,10,$4,$5,$6,86400) as r",
      [owner, conv, Buffer.alloc(size, 7).toString("base64"), caps.user ?? 1e9, caps.global ?? 1e12, caps.daily ?? 100])).r;
  const imgClaim = async (o: Rec) =>
    (await one<{ r: Rec }>(
      `select public.mentor_claim_turn($1,$2,$3,$4,$5,'m',$6::jsonb,$7,$8,'k','p',1,$9,100,75,$10::jsonb) as r`,
      [o.owner, o.conv, o.id ?? uuid(), o.hash ?? "h", o.action ?? "ASK", JSON.stringify([{ source_type: "UPLOADED_IMAGE", snapshot_id: o.att }]),
        o.sv ?? 0, o.rev ?? 0, o.needs ?? true,
        JSON.stringify({ attachment_id: o.att, user_claimed: o.claimed ?? { symbol: "BTCUSDT", timeframe: null }, observer: o.observer ?? OBS, daily_image_limit: o.imgLimit ?? 10 })],
    )).r;
  const att = async (id: string) => one<Rec>("select status, sent_at, expires_at, bytes is not null as has_bytes from mentor_attachments where id=$1", [id]);
  const snapCount = async (id: string) => (await one<{ n: number }>("select count(*)::int n from mentor_snapshots where id=$1", [id])).n;
  const quota = async (owner: string) => (await one<Rec>("select turns, images, uploads from mentor_usage_daily where user_id=$1", [owner])) ?? null;
  const save = async (o: Rec) =>
    (await one<{ r: Rec }>("select public.mentor_save_observation($1,$2,$3,$4,$5::jsonb,'{\"quality\":\"CLEAR\"}'::jsonb) as r",
      [o.owner, o.turn, o.token, o.snap, JSON.stringify({ ...OBS, model_resolved: "m1", ...o.identity })])).r;
  const del = async (owner: string, id: string) => (await one<{ r: Rec }>("select public.mentor_delete_attachment($1,$2) as r", [owner, id])).r;
  const expire = async () => (await one<{ r: Rec }>("select public.mentor_expire_attachments() as r")).r;
  const ago = (id: string) => pg.query("update mentor_attachments set expires_at = now() - interval '1 second' where id=$1", [id]);

  it("put_draft: one draft per conversation, sha computed in SQL, browser roles denied", async () => {
    const u = await newUser(), conv = await newConv(u);
    const d = await draft(u, conv, 64);
    expect(d.outcome).toBe("OK");
    expect(d.attachment.sha256).toBe(createHash("sha256").update(Buffer.alloc(64, 7)).digest("hex"));
    expect(d.attachment.bytes).toBeUndefined();
    const d2 = await draft(u, conv, 80);
    expect((await one<{ n: number }>("select count(*)::int n from mentor_attachments where conversation_id=$1", [conv])).n).toBe(1);
    expect((await att(d2.attachment.id)).status).toBe("DRAFT");
    expect((await draft(B, conv)).outcome).toBe("NOT_FOUND");
    for (const role of ["anon", "authenticated"]) {
      await pg.exec(`set role ${role}`);
      await expect(pg.query("select * from mentor_attachments")).rejects.toThrow(/permission denied/);
      await expect(pg.query("select public.mentor_expire_attachments()")).rejects.toThrow(/permission denied/);
      await pg.exec("reset role");
    }
  });

  it("put_draft caps: per user, global, replacement counted after the old draft is removed, daily uploads", async () => {
    const u = await newUser(), c1 = await newConv(u), c2 = await newConv(u), c3 = await newConv(u);
    expect((await draft(u, c1, 100, { user: 250 })).outcome).toBe("OK");
    expect((await draft(u, c2, 100, { user: 250 })).outcome).toBe("OK");
    expect((await draft(u, c3, 100, { user: 250 })).outcome).toBe("STORAGE_FULL");
    expect((await draft(u, c1, 150, { user: 250 })).outcome).toBe("OK"); // 100 (c2) + 150 replaces c1's 100
    expect((await draft(u, c1, 151, { user: 250 })).outcome).toBe("STORAGE_FULL");
    const global = (await one<{ n: number }>("select coalesce(sum(byte_size),0)::int n from mentor_attachments where bytes is not null")).n;
    const v = await newUser(), cv = await newConv(v);
    expect((await draft(v, cv, 100, { global: global + 99 })).outcome).toBe("STORAGE_FULL");
    expect((await draft(v, cv, 100, { global: global + 100 })).outcome).toBe("OK");
    const before = await quota(u);
    expect((await draft(u, c3, 10, { daily: before.uploads })).outcome).toBe("RATE_LIMITED");
    expect(await quota(u)).toEqual(before);
  });

  it("first Send: snapshot + SENT + quota in one claim; payload satisfies the snapshot constraint", async () => {
    const u = await newUser(), conv = await newConv(u);
    const a = (await draft(u, conv)).attachment;
    const c = await imgClaim({ owner: u, conv, att: a.id });
    expect(c.outcome).toBe("CLAIMED");
    const snap = await one<Rec>("select * from mentor_snapshots where id=$1", [a.id]);
    expect(snap.fixture_id).toBe(`upload:${a.id}`);
    expect(snap.fixture_hash).toBe(a.sha256);
    expect(snap.payload.context).toMatchObject({ context_id: `ctx_img_${a.id.slice(0, 8)}`, snapshot_id: a.id, source_type: "UPLOADED_IMAGE",
      symbol: null, timeframe: null, market_time: null, timezone: null, data_status: "UNKNOWN" });
    expect(snap.payload.context.captured_at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    expect(snap.payload.user_claimed).toEqual({ symbol: "BTCUSDT", timeframe: null });
    expect(c.turn.context_refs).toEqual([snap.payload.context]);
    expect(c.turn.snapshot_id).toBe(a.id);
    expect(c.turn.observer_config).toEqual(OBS);
    const s = await att(a.id);
    expect(s.status).toBe("SENT");
    expect(new Date(s.expires_at).getTime() - Date.now()).toBeGreaterThan(29 * 86400e3);
    expect(await quota(u)).toMatchObject({ turns: 1, images: 1 });
    await finish({ owner: u, turn: c.turn.id, token: c.turn.attempt_token });

    // Follow-up on the same image: existing snapshot, claims from the first Send stay frozen.
    const f = await imgClaim({ owner: u, conv, att: a.id, sv: 1, claimed: { symbol: "ETHUSDT", timeframe: "1h" } });
    expect(f.outcome).toBe("CLAIMED");
    expect(f.turn.context_refs).toEqual([snap.payload.context]);
    expect((await one<Rec>("select payload from mentor_snapshots where id=$1", [a.id])).payload.user_claimed.symbol).toBe("BTCUSDT");
    expect(await quota(u)).toMatchObject({ turns: 2, images: 2 });
  });

  it("failed claims and replay create no snapshot, mark nothing SENT and use no quota", async () => {
    const u = await newUser(), conv = await newConv(u);
    const a = (await draft(u, conv)).attachment;
    const busy = await claim({ owner: u, conv, id: uuid() }); // text turn holds the conversation
    const unchanged = async () => {
      expect(await snapCount(a.id)).toBe(0);
      expect((await att(a.id)).status).toBe("DRAFT");
      expect(await quota(u)).toMatchObject({ turns: 1, images: 0 });
    };
    expect((await imgClaim({ owner: u, conv, att: a.id })).outcome).toBe("TURN_ACTIVE");
    await unchanged();
    await finish({ owner: u, turn: busy.turn.id, token: busy.turn.attempt_token });
    expect((await imgClaim({ owner: u, conv, att: a.id, sv: 1, rev: 5 })).outcome).toBe("PREFERENCES_CONFLICT");
    expect((await imgClaim({ owner: u, conv, att: a.id, sv: 0 })).outcome).toBe("STATE_CONFLICT");
    expect((await imgClaim({ owner: u, conv, att: a.id, sv: 1, id: busy.turn.client_turn_id, hash: "other" })).outcome).toBe("IDEMPOTENCY_CONFLICT");
    expect((await imgClaim({ owner: u, conv, att: a.id, sv: 1, id: busy.turn.client_turn_id })).outcome).toBe("REPLAY");
    await pg.query("update mentor_usage_daily set images = 3 where user_id=$1", [u]);
    expect((await imgClaim({ owner: u, conv, att: a.id, sv: 1, imgLimit: 3 })).outcome).toBe("RATE_LIMITED");
    await pg.query("update mentor_usage_daily set images = 0 where user_id=$1", [u]);
    const other = uuid();
    await pg.query(`update mentor_conversations set state=$2::jsonb where id=$1`,
      [conv, JSON.stringify({ pending: { context_binding: { context_id: `ctx_img_${other.slice(0, 8)}`, snapshot_id: other } }, suspended_pending: null })]);
    expect((await imgClaim({ owner: u, conv, att: a.id, sv: 1 })).outcome).toBe("CONTEXT_CHANGED");
    await unchanged();
  });

  it("ownership and availability: foreign/other-conversation attachment → NOT_FOUND; expired/deleted → CONTEXT_UNAVAILABLE", async () => {
    const u = await newUser(), v = await newUser(), conv = await newConv(u), conv2 = await newConv(u), vconv = await newConv(v);
    const foreign = (await draft(v, vconv)).attachment;
    const elsewhere = (await draft(u, conv2)).attachment;
    expect((await imgClaim({ owner: u, conv, att: foreign.id })).outcome).toBe("NOT_FOUND");
    expect((await imgClaim({ owner: u, conv, att: elsewhere.id })).outcome).toBe("NOT_FOUND");
    expect((await imgClaim({ owner: u, conv, att: uuid() })).outcome).toBe("NOT_FOUND");
    const a = (await draft(u, conv)).attachment;
    await ago(a.id);
    expect((await imgClaim({ owner: u, conv, att: a.id })).outcome).toBe("CONTEXT_UNAVAILABLE");
    expect(await snapCount(a.id)).toBe(0);
    expect(await quota(u)).toMatchObject({ turns: 0, images: 0 });
  });

  it("retry: expired image → CONTEXT_UNAVAILABLE without claim; observer config change → VERSION_CHANGED; else re-claim without quota", async () => {
    const u = await newUser(), conv = await newConv(u);
    const a = (await draft(u, conv)).attachment;
    const id = uuid();
    const c = await imgClaim({ owner: u, conv, att: a.id, id });
    await finish({ owner: u, turn: c.turn.id, token: c.turn.attempt_token, status: "FAILED", error: { code: "PROVIDER_TIMEOUT", retryable: true } });
    const keep = (await att(a.id)).expires_at;
    await ago(a.id);
    expect((await imgClaim({ owner: u, conv, att: a.id, id })).outcome).toBe("CONTEXT_UNAVAILABLE");
    expect((await one<Rec>("select status, attempt_count from mentor_turns where id=$1", [c.turn.id]))).toEqual({ status: "FAILED", attempt_count: 1 });
    await pg.query("update mentor_attachments set expires_at=$2 where id=$1", [a.id, keep]);
    expect((await imgClaim({ owner: u, conv, att: a.id, id, observer: { ...OBS, model_requested: "m2" } })).outcome).toBe("VERSION_CHANGED");
    expect((await imgClaim({ owner: u, conv, att: a.id, id, observer: { ...OBS, observer_version: "ta3-o2" } })).outcome).toBe("VERSION_CHANGED");
    expect((await imgClaim({ owner: u, conv, att: a.id, id, observer: { ...OBS, provider: "openai" } })).outcome).toBe("VERSION_CHANGED");
    const r = await imgClaim({ owner: u, conv, att: a.id, id, claimed: { symbol: "XRP", timeframe: null } }); // claims frozen; hash is the guard
    expect(r.outcome).toBe("CLAIMED");
    expect(r.turn.attempt_count).toBe(2);
    expect(await quota(u)).toMatchObject({ turns: 1, images: 1 });
    expect(await snapCount(a.id)).toBe(1);
  });

  it("snapshot constraint rejects inconsistent image payloads and still accepts TA2 snapshots", async () => {
    const u = await newUser(), conv = await newConv(u);
    const id = uuid();
    const ctx = { context_id: `ctx_img_${id.slice(0, 8)}`, snapshot_id: id, source_type: "UPLOADED_IMAGE", symbol: null, timeframe: null,
      captured_at: "2026-10-10T00:00:00.000Z", market_time: null, timezone: null, data_status: "UNKNOWN" };
    const ins = (p: Rec, fixture = `upload:${id}`) =>
      pg.query("insert into mentor_snapshots (id, owner_id, conversation_id, context_id, fixture_id, fixture_hash, payload) values ($1,$2,$3,$4,$5,'h',$6::jsonb)",
        [id, u, conv, ctx.context_id, fixture, JSON.stringify({ context: ctx, fixture_id: fixture, fixture_hash: "h", attachment_id: id, ...p })]);
    await expect(ins({ context: { ...ctx, symbol: "BTCUSDT" } })).rejects.toThrow(/check constraint/);
    await expect(ins({ context: { ...ctx, data_status: "HISTORICAL" } })).rejects.toThrow(/check constraint/);
    await expect(ins({ attachment_id: uuid() })).rejects.toThrow(/check constraint/);
    await expect(ins({}, "upload:other")).rejects.toThrow(/check constraint/);
    await ins({});
    expect((await insertSnapshot(await newConv())).context.source_type).toBe("PLATFORM_DATA");
  });

  it("delete and replacement vs Send, both orders", async () => {
    const u = await newUser(), conv = await newConv(u);
    // DELETE first: the claim no longer finds the draft.
    const a = (await draft(u, conv)).attachment;
    expect((await del(u, a.id)).status).toBe("REMOVED");
    expect((await imgClaim({ owner: u, conv, att: a.id })).outcome).toBe("NOT_FOUND");
    // Replacement first: the old draft id is gone.
    const b = (await draft(u, conv)).attachment;
    await draft(u, conv);
    expect((await imgClaim({ owner: u, conv, att: b.id })).outcome).toBe("NOT_FOUND");
    // Send first: DELETE waits for the turn, replacement only adds a new DRAFT.
    const c = (await one<Rec>("select id from mentor_attachments where conversation_id=$1 and status='DRAFT'", [conv]));
    const t = await imgClaim({ owner: u, conv, att: c.id });
    expect(t.outcome).toBe("CLAIMED");
    expect((await del(u, c.id)).outcome).toBe("TURN_ACTIVE");
    expect((await draft(u, conv)).outcome).toBe("OK");
    expect((await att(c.id)).status).toBe("SENT");
    expect((await del(B, c.id)).outcome).toBe("NOT_FOUND");
    expect((await save({ owner: u, turn: t.turn.id, token: t.turn.attempt_token, snap: c.id })).outcome).toBe("OK");
    await finish({ owner: u, turn: t.turn.id, token: t.turn.attempt_token });
    expect((await del(u, c.id)).status).toBe("DELETED");
    expect(await att(c.id)).toMatchObject({ status: "DELETED", has_bytes: false });
    expect(await snapCount(c.id)).toBe(1); // history keeps the snapshot without bytes
    expect((await one<{ n: number }>("select count(*)::int n from mentor_image_observations where snapshot_id=$1", [c.id])).n).toBe(0);
    expect((await del(u, c.id)).outcome).toBe("NOT_FOUND");
    expect((await imgClaim({ owner: u, conv, att: c.id, sv: 1 })).outcome).toBe("CONTEXT_UNAVAILABLE");
  });

  it("cleanup: expired drafts removed, expired SENT → EXPIRED, image of a live PENDING turn skipped; idempotent", async () => {
    const u = await newUser(), c1 = await newConv(u), c2 = await newConv(u), c3 = await newConv(u);
    await expire(); // settle rows left by earlier tests
    const d = (await draft(u, c1)).attachment;
    const s = (await draft(u, c2)).attachment;
    const done = await imgClaim({ owner: u, conv: c2, att: s.id });
    await save({ owner: u, turn: done.turn.id, token: done.turn.attempt_token, snap: s.id });
    await finish({ owner: u, turn: done.turn.id, token: done.turn.attempt_token });
    const p = (await draft(u, c3)).attachment;
    await imgClaim({ owner: u, conv: c3, att: p.id }); // stays PENDING
    for (const id of [d.id, s.id, p.id]) await ago(id);
    expect(await expire()).toEqual({ outcome: "OK", drafts_removed: 1, sent_expired: 1 });
    expect(await one("select 1 from mentor_attachments where id=$1", [d.id])).toBeUndefined();
    expect(await att(s.id)).toMatchObject({ status: "EXPIRED", has_bytes: false });
    expect((await one<{ n: number }>("select count(*)::int n from mentor_image_observations where snapshot_id=$1", [s.id])).n).toBe(0);
    expect((await att(p.id)).status).toBe("SENT");
    expect(await expire()).toEqual({ outcome: "OK", drafts_removed: 0, sent_expired: 0 });
  });

  it("observation save is fenced: stale token, other snapshot, model mismatch, config change, deleted image; same identity → one row", async () => {
    const u = await newUser(), conv = await newConv(u);
    const a = (await draft(u, conv)).attachment;
    const id = uuid();
    const old = await imgClaim({ owner: u, conv, att: a.id, id });
    await pg.query("update mentor_turns set lease_expires_at = now() - interval '1 second' where id=$1", [old.turn.id]);
    const cur = await imgClaim({ owner: u, conv, att: a.id, id }); // lease recovered → attempt 2
    const count = async () => (await one<{ n: number }>("select count(*)::int n from mentor_image_observations where snapshot_id=$1", [a.id])).n;
    expect((await save({ owner: u, turn: old.turn.id, token: old.turn.attempt_token, snap: a.id })).outcome).toBe("STALE_ATTEMPT");
    expect((await save({ owner: u, turn: cur.turn.id, token: cur.turn.attempt_token, snap: uuid() })).outcome).toBe("STALE_ATTEMPT");
    expect((await save({ owner: B, turn: cur.turn.id, token: cur.turn.attempt_token, snap: a.id })).outcome).toBe("STALE_ATTEMPT");
    expect((await save({ owner: u, turn: cur.turn.id, token: cur.turn.attempt_token, snap: a.id, identity: { model_resolved: "m9" } })).outcome).toBe("MODEL_MISMATCH");
    expect((await save({ owner: u, turn: cur.turn.id, token: cur.turn.attempt_token, snap: a.id, identity: { model_requested: "m2", model_resolved: "m2" } })).outcome).toBe("VERSION_CHANGED");
    expect((await save({ owner: u, turn: cur.turn.id, token: cur.turn.attempt_token, snap: a.id, identity: { provider: "openai" } })).outcome).toBe("VERSION_CHANGED");
    expect(await count()).toBe(0);
    const first = await save({ owner: u, turn: cur.turn.id, token: cur.turn.attempt_token, snap: a.id });
    const second = await save({ owner: u, turn: cur.turn.id, token: cur.turn.attempt_token, snap: a.id });
    expect(first.outcome).toBe("OK");
    expect(second.observation.id).toBe(first.observation.id);
    expect(first.observation.image_sha256).toBe(a.sha256);
    expect(await count()).toBe(1);
    await expect(pg.query("update mentor_image_observations set payload='{}' where id=$1", [first.observation.id])).rejects.toThrow(/immutable/);
    // The cache identity includes the provider: another provider's reading is a separate row, never the same one.
    const copy = (prov: string) => pg.query(`insert into mentor_image_observations (owner_id, snapshot_id, image_sha256, observer_version, observation_schema_version,
      provider, model_requested, model_resolved, turn_id, payload) select owner_id, snapshot_id, image_sha256, observer_version, observation_schema_version,
      $2, model_requested, model_resolved, turn_id, payload from mentor_image_observations where id=$1`, [first.observation.id, prov]);
    await copy("openai");
    await expect(copy("test-double")).rejects.toThrow(/duplicate key/);
    await pg.query("delete from mentor_image_observations where snapshot_id=$1 and provider='openai'", [a.id]);
    // Worker whose lease ran out: the image can be deleted; its late save and finish are both fenced.
    await pg.query("update mentor_turns set lease_expires_at = now() - interval '1 second' where id=$1", [cur.turn.id]);
    expect((await del(u, a.id)).status).toBe("DELETED");
    expect((await save({ owner: u, turn: cur.turn.id, token: cur.turn.attempt_token, snap: a.id })).outcome).toBe("STALE_ATTEMPT");
    expect((await finish({ owner: u, turn: cur.turn.id, token: cur.turn.attempt_token })).outcome).toBe("STALE_ATTEMPT");
    expect(await count()).toBe(0);
    expect((await one<Rec>("select status from mentor_turns where id=$1", [cur.turn.id])).status).toBe("PENDING");
    expect(await sv(conv)).toBe(0);
  });

  it("expired lease before any recovery: save and finish → STALE_ATTEMPT; valid lease and the recovered retry still succeed", async () => {
    const u = await newUser(), conv = await newConv(u);
    const a = (await draft(u, conv)).attachment;
    const id = uuid();
    const old = await imgClaim({ owner: u, conv, att: a.id, id });
    await pg.query("update mentor_turns set lease_expires_at = now() - interval '1 second' where id=$1", [old.turn.id]);
    const count = async () => (await one<{ n: number }>("select count(*)::int n from mentor_image_observations where snapshot_id=$1", [a.id])).n;
    expect((await save({ owner: u, turn: old.turn.id, token: old.turn.attempt_token, snap: a.id })).outcome).toBe("STALE_ATTEMPT");
    expect((await finish({ owner: u, turn: old.turn.id, token: old.turn.attempt_token })).outcome).toBe("STALE_ATTEMPT");
    expect((await finish({ owner: u, turn: old.turn.id, token: old.turn.attempt_token, status: "FAILED", error: { code: "X", retryable: true } })).outcome).toBe("STALE_ATTEMPT");
    expect(await count()).toBe(0);
    expect(await sv(conv)).toBe(0);
    expect((await one<Rec>("select status, envelope from mentor_turns where id=$1", [old.turn.id]))).toEqual({ status: "PENDING", envelope: null });
    // Recovery on the next claim → attempt 2 with a live lease: save and finish work.
    const cur = await imgClaim({ owner: u, conv, att: a.id, id });
    expect([cur.outcome, cur.turn.attempt_count]).toEqual(["CLAIMED", 2]);
    expect((await save({ owner: u, turn: cur.turn.id, token: cur.turn.attempt_token, snap: a.id })).outcome).toBe("OK");
    expect((await finish({ owner: u, turn: cur.turn.id, token: cur.turn.attempt_token })).outcome).toBe("OK");
    expect(await count()).toBe(1);
    expect(await sv(conv)).toBe(1);
  });

  it("text turn: finish with a live lease succeeds; the same worker after its lease expired is fenced", async () => {
    const conv = await newConv();
    const live = await claim({ conv, id: uuid() });
    expect((await finish({ turn: live.turn.id, token: live.turn.attempt_token })).outcome).toBe("OK");
    const late = await claim({ conv, id: uuid(), sv: 1 });
    await pg.query("update mentor_turns set lease_expires_at = now() - interval '1 second' where id=$1", [late.turn.id]);
    expect((await finish({ turn: late.turn.id, token: late.turn.attempt_token })).outcome).toBe("STALE_ATTEMPT");
    expect(await sv(conv)).toBe(1);
  });
});

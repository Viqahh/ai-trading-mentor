// Executes the real migration on PGlite (in-process Postgres) with a stubbed auth schema.
// Covers SQL logic without Docker; tests/db covers the full Supabase stack (PostgREST, Auth).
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
      `select public.mentor_claim_turn($1,$2,$3,$4,'ASK','m','[]'::jsonb,$5,$6,$9,$10,$11,$7,$8,45) as r`,
      [o.owner ?? A, o.conv, o.id, o.hash ?? "h", o.sv ?? 0, o.rev ?? 0, o.needs ?? true, o.limit ?? 100, o.kv ?? "k", o.pv ?? "p", o.sch ?? 1],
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

  it.each(["ta1-p1", "ta1-p2", "ta1-p3", "ta2-p1", "ta2-p2", "ta2-p3"])("a failed %s turn is rejected under the current prompt version (ta2-p4) before re-claim", async (old) => {
    expect(PROMPT_VERSION).toBe("ta2-p4");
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

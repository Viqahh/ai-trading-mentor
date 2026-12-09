import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Package A (docs/phases/BETA-A.md) on PGlite with every migration in order: the beta path's atomic reservation, per-account
// action quotas, the monthly ceiling over every spending path, and the old OWNER-PRODUCTION path unchanged next to it.
const pg = new PGlite();
const owner = "11111111-1111-4111-8111-111111111111", sup = "33333333-3333-4333-8333-333333333333";
const guest = "44444444-4444-4444-8444-444444444444", stranger = "55555555-5555-4555-8555-555555555555";
const unverified = "66666666-6666-4666-8666-666666666666";
const conv = { [owner]: crypto.randomUUID(), [sup]: crypto.randomUUID(), [guest]: crypto.randomUUID(), [stranger]: crypto.randomUUID() };
const LIMITS = { TEXT: { day: 2, month: 3 }, IMAGE: { day: 1, month: 2 }, SEARCH: { day: 1, month: 5 }, account_month_usd: 0.5, month_usd: 20 };
const BASE = `create role anon; create role authenticated; create role service_role; create schema auth;
  create table auth.users(id uuid primary key, email_confirmed_at timestamptz); grant usage on schema public to anon, authenticated, service_role;`;

/** A PENDING turn holding a live lease, as mentor_claim_turn leaves it (one active turn per conversation, so each gets its own). */
async function turn(user: string, o: { lease?: string } = {}) {
  const id = crypto.randomUUID(), token = crypto.randomUUID(), c = crypto.randomUUID();
  await pg.query("insert into mentor_conversations(id,owner_id,state) values ($1,$2,'{}')", [c, user]);
  await pg.query(`insert into mentor_turns(id,conversation_id,owner_id,client_turn_id,request_hash,action,user_message,context_refs,base_state_version,
    preferences_revision,knowledge_version,prompt_version,response_schema_version,status,attempt_token,lease_expires_at)
    values ($1,$2,$3,gen_random_uuid(),'h','ASK','q','[]',0,0,'k','p',1,'PENDING',$4,now()+$5::interval)`, [id, c, user, token, o.lease ?? "45 seconds"]);
  return { id, token };
}
type R = { kind?: string; http?: string; provider?: string; unit?: string; reserved?: number; need?: number; limits?: object; id?: string };
async function reserve(user: string, t: { id: string; token: string }, r: R = {}) {
  const kind = r.kind ?? "TEXT", http = r.http ?? (kind === "SEARCH" ? "SEARCH" : "GENERATE");
  const v = [user, t.id, t.token, kind, r.id ?? crypto.randomUUID(), http, r.provider ?? (http === "SEARCH" ? "brave" : "openai"),
    r.unit ?? `BETA-${kind}#1`, "gpt-6-luna", r.reserved ?? 0.001, r.need ?? r.reserved ?? 0.001, JSON.stringify(r.limits ?? LIMITS), "{}"];
  return (await pg.query<{ r: string }>(`select mentor_beta_reserve(${v.map((_, i) => `$${i + 1}`).join(",")}) r`, v)).rows[0].r;
}
const state = async (u: string) => (await pg.query<{ s: Record<string, unknown> & { actions: Record<string, { day: number; month: number }> } }>("select mentor_beta_state($1) s", [u])).rows[0].s;
const usage = (id: string, cost: number | null) => pg.query("select mentor_ai_record_usage($1,'OK',$2,'{}')", [id, cost]);
const ledgerHash = async () => (await pg.query<{ h: string; n: number }>(`select count(*)::int n, md5(string_agg(r.id::text||r.http||r.unit||r.reserved_usd::text||coalesce(u.cost_usd::text,'∅'), ',' order by r.id)) h
  from mentor_ai_requests r left join mentor_ai_usage u on u.request_id=r.id`)).rows[0];
// The old Production client's call, exactly as production-live.ts (8a3953b) sends it.
const oldReserve = (id = crypto.randomUUID(), reserved = 0.01) => pg.query<{ r: string }>(
  "select mentor_production_reserve($1,$2,'GENERATE','OWNER-PRODUCTION-TEXT#1',$3,'gpt-6-luna',$4,1,$4,250,125,5,'{}') r", [owner, id, conv[owner], reserved]);

beforeAll(async () => {
  await pg.exec(BASE + `insert into auth.users values ('${owner}',now()),('${sup}',now()),('${guest}',now()),('${stranger}',now()),('${unverified}',null);`);
  for (const f of readdirSync("supabase/migrations").sort()) await pg.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [u, c] of Object.entries(conv)) await pg.query("insert into mentor_conversations(id,owner_id,state) values ($1,$2,'{}')", [c, u]);
}, 40000);
beforeEach(async () => {
  await pg.exec("begin");
  await pg.query(`insert into mentor_ai_scopes(prefix,enabled,scope_http,scope_generations,flow_http,max_usd,consented_at,production_owner_id,
    production_activated_at,production_expires_at,production_phase,production_member_ids)
    values('OWNER-PRODUCTION',true,250,125,'{}',5,now(),$1,now(),now()+interval '14 days','smoke',array[$2]::uuid[])`, [owner, sup]);
  await pg.query("insert into mentor_production_consents(user_id) values ($1)", [owner]);
  await pg.exec("update mentor_turn_limits set max_user=50, max_global=100"); // many live test turns; slots are tested elsewhere
});
afterEach(async () => { await pg.exec("rollback"); });
afterAll(async () => { await pg.close(); });

/** Beta switched on with a ceiling, the given accounts invited and consented (the activation steps, all owner decisions). */
async function activate(users = [owner, sup, guest], cap = 20) {
  await pg.query("insert into mentor_ai_scopes(prefix,enabled,scope_http,scope_generations,flow_http) values('BETA',true,1,1,'{}')");
  await pg.query("insert into mentor_spend_ceiling(month_cap_usd) values ($1)", [cap]);
  for (const u of users) {
    expect((await pg.query<{ r: string }>("select mentor_beta_add_account($1,'invite') r", [u])).rows[0].r).toBe("OK");
    expect((await pg.query<{ r: string }>("select mentor_beta_consent($1, 'beta-2') r", [u])).rows[0].r).toBe("OK");
  }
}

describe("beta access is closed until each activation step", () => {
  it("no scope row, no ceiling, no membership, no consent: refused before any ledger line", async () => {
    const t = await turn(guest);
    expect(await reserve(guest, t)).toBe("DISABLED");
    await pg.query("insert into mentor_ai_scopes(prefix,enabled,scope_http,scope_generations,flow_http) values('BETA',true,1,1,'{}')");
    expect(await reserve(guest, t)).toBe("MEMBER");
    expect((await pg.query<{ r: string }>("select mentor_beta_consent($1, 'beta-2') r", [guest])).rows[0].r).toBe("MEMBER");
    await pg.query("select mentor_beta_add_account($1,'')", [guest]);
    expect(await reserve(guest, t)).toBe("CONSENT");
    await pg.query("select mentor_beta_consent($1, 'beta-2')", [guest]);
    expect(await reserve(guest, t)).toBe("CEILING_UNSET"); // the spending limit is never defaulted
    await pg.query("insert into mentor_spend_ceiling(month_cap_usd) values (20)");
    expect(await reserve(guest, t)).toBe("OK");
    await pg.exec("update mentor_ai_scopes set enabled=false where prefix='BETA'");
    expect(await reserve(guest, await turn(guest))).toBe("DISABLED"); // kill switch
    await pg.exec("update mentor_ai_scopes set enabled=true, beta_ends_at=now()-interval '1 second' where prefix='BETA'");
    expect(await reserve(guest, await turn(guest))).toBe("DISABLED"); // end date
    await pg.exec("update mentor_beta_accounts set status='paused' where user_id='" + guest + "'");
    await pg.exec("update mentor_ai_scopes set beta_ends_at=null where prefix='BETA'");
    expect(await reserve(guest, await turn(guest))).toBe("MEMBER"); // one account paused
    expect((await ledgerHash()).n).toBe(1);
  });
  it("only verified accounts, at most 7 active; consent is per account", async () => {
    expect((await pg.query<{ r: string }>("select mentor_beta_add_account($1,'') r", [unverified])).rows[0].r).toBe("NOT_VERIFIED");
    await activate([owner, sup, guest]);
    expect((await state(stranger)).member).toBe(false);
    expect((await state(guest)).consented_at).not.toBeNull();
    expect((await state(stranger)).consented_at).toBeNull();
    for (let i = 0; i < 4; i++) {
      const id = crypto.randomUUID();
      await pg.query("insert into auth.users values ($1,now())", [id]);
      expect((await pg.query<{ r: string }>("select mentor_beta_add_account($1,'') r", [id])).rows[0].r).toBe("OK");
    }
    expect((await pg.query<{ r: string }>("select mentor_beta_add_account($1,'') r", [stranger])).rows[0].r).toBe("FULL");
  });
  it("invalid kind, provider or unit pairs are refused", async () => {
    await activate();
    const t = await turn(guest);
    expect(await reserve(guest, t, { kind: "TEXT", http: "SEARCH" })).toBe("INVALID");
    expect(await reserve(guest, t, { kind: "SEARCH", provider: "openai" })).toBe("INVALID");
    expect(await reserve(guest, t, { kind: "TEXT", provider: "brave" })).toBe("INVALID");
    expect(await reserve(guest, t, { kind: "IMAGE", unit: "BETA-TEXT#1" })).toBe("INVALID");
    expect(await reserve(guest, t, { kind: "TEXT", unit: "OWNER-PRODUCTION-TEXT#1" })).toBe("INVALID");
  });
});

describe("the worker: owner, turn and a live attempt", () => {
  it("another account's turn, a finished turn, an old token after a re-claim and an expired lease are refused", async () => {
    await activate();
    const t = await turn(guest);
    expect(await reserve(owner, t)).toBe("OWNER");
    expect(await reserve(guest, t, { http: "COUNT", reserved: 0 })).toBe("OK"); // worker 1 claims the action
    // The lease runs out and the next claim recovers the turn with a new attempt token (worker 2).
    const t2 = crypto.randomUUID();
    await pg.query("update mentor_turns set attempt_token=$2, lease_expires_at=now()+interval '45 seconds' where id=$1", [t.id, t2]);
    expect(await reserve(guest, t)).toBe("STALE_ATTEMPT"); // worker 1 resumes: refused before HTTP
    expect(await reserve(guest, { id: t.id, token: t2 })).toBe("OK"); // worker 2 continues the same action
    expect((await state(guest)).actions.TEXT).toEqual({ day: 1, month: 1 }); // the retry did not take a second action
    await pg.query("update mentor_turns set lease_expires_at=now()-interval '1 second' where id=$1", [t.id]);
    expect(await reserve(guest, { id: t.id, token: t2 })).toBe("STALE_ATTEMPT"); // expired lease
    await pg.query("update mentor_turns set status='COMPLETED', lease_expires_at=now()+interval '1 minute' where id=$1", [t.id]);
    expect(await reserve(guest, { id: t.id, token: t2 })).toBe("STALE_ATTEMPT"); // finished turn
    expect((await pg.query<{ n: number }>("select count(*)::int n from mentor_beta_actions")).rows[0].n).toBe(1);
  });
});

describe("quota is per user action; every internal call is still a cost", () => {
  it("observer + tutor + repair of one image = 1 image action, 0 text; all calls are ledgered with owner and action", async () => {
    await activate();
    const t = await turn(guest);
    for (const http of ["COUNT", "GENERATE", "COUNT", "GENERATE", "COUNT", "GENERATE"]) expect(await reserve(guest, t, { kind: "IMAGE", http, reserved: http === "COUNT" ? 0 : 0.02 })).toBe("OK");
    const s = await state(guest);
    expect([s.actions.IMAGE, s.actions.TEXT]).toEqual([{ day: 1, month: 1 }, { day: 0, month: 0 }]);
    expect(Number(s.account_month_usd)).toBeCloseTo(0.06, 9);
    const rows = (await pg.query<{ owner_id: string; provider: string; action: number }>("select owner_id, provider, count(distinct action_id)::int action from mentor_ai_requests group by 1,2")).rows;
    expect(rows).toEqual([{ owner_id: guest, provider: "openai", action: 1 }]);
    expect(await reserve(guest, await turn(guest), { kind: "IMAGE" })).toBe("QUOTA_DAY"); // IMAGE day 1
  });
  it("each account has its own quota; one account at its limit does not stop another", async () => {
    await activate();
    for (let i = 0; i < 2; i++) expect(await reserve(guest, await turn(guest))).toBe("OK");
    expect(await reserve(guest, await turn(guest))).toBe("QUOTA_DAY");
    expect(await reserve(sup, await turn(sup))).toBe("OK");
    expect(await reserve(owner, await turn(owner))).toBe("OK");
  });
  it("a free COUNT alone does not consume; a pending action still holds its place while its lease is live (no parallel pass)", async () => {
    await activate();
    const limits = { ...LIMITS, TEXT: { day: 1, month: 3 } };
    const a = await turn(guest);
    expect(await reserve(guest, a, { http: "COUNT", reserved: 0, limits })).toBe("OK");
    expect((await state(guest)).actions.TEXT.day).toBe(0); // not consumed
    expect(await reserve(guest, await turn(guest), { limits })).toBe("QUOTA_DAY"); // but held while turn a is live
    await pg.query("update mentor_turns set status='FAILED', lease_expires_at=null where id=$1", [a.id]); // a failed before any paid call
    expect(await reserve(guest, await turn(guest), { limits })).toBe("OK"); // its place is free again
  });
  describe("review of c66c937: an action not consumed yet takes its place again when it resumes", () => {
    const limits = { ...LIMITS, TEXT: { day: 1, month: 3 } };
    const reclaim = async (t: { id: string }) => { const token = crypto.randomUUID();
      await pg.query("update mentor_turns set status='PENDING', attempt_token=$2, lease_expires_at=now()+interval '45 seconds' where id=$1", [t.id, token]); return { id: t.id, token }; };
    const consumed = async () => (await state(guest)).actions.TEXT;
    it("repro: A COUNT, lease runs out, B uses the day's place, A resumes → refused; consumed stays 1", async () => {
      await activate();
      const a = await turn(guest);
      expect(await reserve(guest, a, { http: "COUNT", reserved: 0, limits })).toBe("OK");
      await pg.query("update mentor_turns set lease_expires_at=now()-interval '1 second' where id=$1", [a.id]); // A's worker died
      expect(await reserve(guest, await turn(guest), { limits })).toBe("OK"); // B takes the released place
      const a2 = await reclaim(a);
      expect(await reserve(guest, a2, { limits })).toBe("QUOTA_DAY");
      expect(await reserve(guest, a2, { http: "COUNT", reserved: 0, limits })).toBe("QUOTA_DAY");
      expect(await consumed()).toEqual({ day: 1, month: 1 });
    });
    it("control: A resumes while its place is still free → OK, still one action", async () => {
      await activate();
      const a = await turn(guest);
      expect(await reserve(guest, a, { http: "COUNT", reserved: 0, limits })).toBe("OK");
      await pg.query("update mentor_turns set lease_expires_at=now()-interval '1 second' where id=$1", [a.id]);
      expect(await reserve(guest, await reclaim(a), { limits })).toBe("OK");
      expect(await consumed()).toEqual({ day: 1, month: 1 });
      expect((await pg.query<{ n: number }>("select count(*)::int n from mentor_beta_actions")).rows[0].n).toBe(1);
    });
    it("control: a consumed action retried after a re-claim continues without a second quota, even at the limit", async () => {
      await activate();
      const a = await turn(guest);
      expect(await reserve(guest, a, { limits })).toBe("OK"); // consumed: the day's place
      await pg.query("update mentor_turns set lease_expires_at=now()-interval '1 second' where id=$1", [a.id]);
      const a2 = await reclaim(a);
      expect(await reserve(guest, a2, { http: "COUNT", reserved: 0, limits })).toBe("OK"); // repair of the same action
      expect(await reserve(guest, a2, { limits })).toBe("OK");
      expect(await consumed()).toEqual({ day: 1, month: 1 });
      expect(await reserve(guest, await turn(guest), { limits })).toBe("QUOTA_DAY"); // a new action is still refused
    });
    it("day and month change: an unconsumed action resumed later counts in the new window; a consumed one stays in its own", async () => {
      await activate();
      const a = await turn(guest), b = await turn(guest);
      expect(await reserve(guest, a, { http: "COUNT", reserved: 0, limits })).toBe("OK"); // not consumed
      await pg.query("update mentor_turns set lease_expires_at=now()-interval '1 second' where id=$1", [a.id]); // its place is released
      expect(await reserve(guest, b, { limits })).toBe("OK"); // consumed
      // Both were claimed in the previous month (and day).
      await pg.query("update mentor_beta_actions set claimed_at = date_trunc('month', now()) - interval '1 day'");
      await pg.query("update mentor_ai_requests set at = date_trunc('month', now()) - interval '1 day'");
      expect(await consumed()).toEqual({ day: 0, month: 0 });
      expect(await reserve(guest, await reclaim(b), { limits })).toBe("OK"); // consumed: continues in its own month
      expect(await consumed()).toEqual({ day: 0, month: 0 });
      expect(await reserve(guest, await reclaim(a), { limits })).toBe("OK"); // unconsumed: takes today's place
      expect(await consumed()).toEqual({ day: 1, month: 1 });
      expect(await reserve(guest, await turn(guest), { limits })).toBe("QUOTA_DAY");
      const lastMonth = await pg.query<{ n: number }>("select count(*)::int n from mentor_beta_actions where claimed_at < date_trunc('month', now())");
      expect(lastMonth.rows[0].n).toBe(1); // b stays where it was consumed
    });
  });
  it("crash after a paid reservation: uncertain, counted as consumed and at the reserved cost, never released", async () => {
    await activate();
    const limits = { ...LIMITS, TEXT: { day: 1, month: 3 } };
    const a = await turn(guest);
    expect(await reserve(guest, a, { reserved: 0.002, limits })).toBe("OK"); // GENERATE reserved, worker died: no usage row
    await pg.query("update mentor_turns set status='FAILED', lease_expires_at=null where id=$1", [a.id]);
    const s = await state(guest);
    expect([s.actions.TEXT.day, s.uncertain, Number(s.account_month_usd)]).toEqual([1, 1, 0.002]);
    expect(await reserve(guest, await turn(guest), { limits })).toBe("QUOTA_DAY");
  });
  it("Brave: a SEARCH is its own action and cost; a failed search keeps its reservation", async () => {
    await activate();
    const t = await turn(guest), id = crypto.randomUUID();
    expect(await reserve(guest, t, { kind: "SEARCH", id, reserved: 0.005 })).toBe("OK");
    expect(await reserve(guest, t)).toBe("OK"); // the synthesis of the same turn: a TEXT action
    await usage(id, null); // Brave failed: cost unknown
    const s = await state(guest);
    expect([s.actions.SEARCH.day, s.actions.TEXT.day, Number(s.account_month_usd), s.uncertain]).toEqual([1, 1, 0.006, 1]);
    expect(await reserve(guest, await turn(guest), { kind: "SEARCH", reserved: 0.005 })).toBe("QUOTA_DAY");
    expect((await pg.query<{ provider: string }>("select provider from mentor_ai_requests where id=$1", [id])).rows[0].provider).toBe("brave");
  });
  it("deleting the conversation gives no quota or cost back", async () => {
    await activate();
    for (let i = 0; i < 2; i++) expect(await reserve(guest, await turn(guest), { reserved: 0.01 })).toBe("OK");
    await pg.query("delete from mentor_conversations where owner_id=$1", [guest]); // the turns go with them (cascade)
    expect((await pg.query<{ n: number }>("select count(*)::int n from mentor_turns where owner_id=$1", [guest])).rows[0].n).toBe(0);
    const s = await state(guest);
    expect([s.actions.TEXT.day, Number(s.account_month_usd)]).toEqual([2, 0.02]);
    expect(await reserve(guest, await turn(guest))).toBe("QUOTA_DAY");
  });
});

describe("costs: per account and one monthly ceiling over every path", () => {
  it("the account's month cost is checked with the call's need", async () => {
    await activate();
    expect(await reserve(guest, await turn(guest), { reserved: 0.4 })).toBe("OK");
    expect(await reserve(guest, await turn(guest), { reserved: 0.2 })).toBe("ACCOUNT_COST");
    expect(await reserve(sup, await turn(sup), { reserved: 0.2 })).toBe("OK");
  });
  it("the ceiling counts every scope and provider of the month, the old path included, and binds the old path too", async () => {
    await activate([guest], 0.05);
    expect((await oldReserve(undefined, 0.03)).rows[0].r).toBe("OK"); // OWNER-PRODUCTION spend this month
    expect(await reserve(guest, await turn(guest), { kind: "SEARCH", reserved: 0.005 })).toBe("OK");
    expect(await reserve(guest, await turn(guest), { reserved: 0.02 })).toBe("CEILING"); // 0.035 + 0.02 > 0.05
    await pg.exec("savepoint old");
    await expect(oldReserve(undefined, 0.02)).rejects.toThrow(/mentor_spend_ceiling/); // old RPC: refused by the DB guard
    await pg.exec("rollback to savepoint old");
    // The old client turns any RPC error into BudgetRefusal("UNAVAILABLE"): refused before the HTTP (production-live.test).
    expect((await pg.query<{ n: number }>("select count(*)::int n from mentor_ai_requests where unit like 'OWNER-PRODUCTION-%'")).rows[0].n).toBe(1);
    const lowered = { ...LIMITS, month_usd: 0.036 }; // the approval's own cap also binds
    expect(await reserve(guest, await turn(guest), { reserved: 0.002, limits: lowered })).toBe("CEILING");
  });
  it("an imported history row is counted but never refused", async () => {
    await activate([guest], 0.01);
    await pg.query("select mentor_ai_import($1::jsonb,'[]'::jsonb)", [JSON.stringify([{ id: crypto.randomUUID(), http: "GENERATE", unit: "X#1", run_id: "r", runner: "eval", model: "m", reserved_usd: 0.5 }])]);
    expect(await reserve(guest, await turn(guest))).toBe("CEILING");
  });
  it("a new month opens a new window; earlier rows and actions stay exactly as they were", async () => {
    await activate([guest]);
    const old = await turn(guest);
    expect(await reserve(guest, old, { reserved: 0.4 })).toBe("OK");
    expect(await reserve(guest, await turn(guest))).toBe("OK");
    // Move everything of this account to the previous month, as time passing would.
    await pg.query("update mentor_ai_requests set at = date_trunc('month', now()) - interval '1 day' where owner_id=$1", [guest]);
    await pg.query("update mentor_beta_actions set claimed_at = date_trunc('month', now()) - interval '1 day' where user_id=$1", [guest]);
    const before = await ledgerHash();
    const s = await state(guest);
    expect([s.actions.TEXT.month, Number(s.account_month_usd), Number(s.month_spend)]).toEqual([0, 0, 0]);
    expect(await reserve(guest, await turn(guest), { reserved: 0.4 })).toBe("OK"); // the new month's quota and account cost
    const after = await ledgerHash();
    expect(after.n).toBe(before.n + 1);
    expect((await pg.query<{ n: number }>("select count(*)::int n from mentor_beta_actions where claimed_at < date_trunc('month', now())")).rows[0].n).toBe(2);
  });
});

describe("old code against the new schema", () => {
  it("old Production reservations: owner_id/action_id empty, provider openai, state and usage identical", async () => {
    const id = crypto.randomUUID();
    expect((await oldReserve(id, 0.01)).rows[0].r).toBe("OK");
    await usage(id, 0.004);
    const row = (await pg.query("select owner_id, action_id, provider, http, unit from mentor_ai_requests where id=$1", [id])).rows[0];
    expect(row).toEqual({ owner_id: null, action_id: null, provider: "openai", http: "GENERATE", unit: "OWNER-PRODUCTION-TEXT#1" });
    expect((await pg.query("select mentor_production_state($1) s", [owner])).rows[0]).toMatchObject({ s: { http: 1, generations: 1, committed: 0.004 } });
  });
  it("beta and SEARCH rows do not change the old state; without a ceiling row the old path is unchanged", async () => {
    await activate([guest]);
    await pg.exec("delete from mentor_spend_ceiling");
    expect((await oldReserve(undefined, 4.9)).rows[0].r).toBe("OK"); // no ceiling row: only the old caps apply
    await pg.query("insert into mentor_spend_ceiling(month_cap_usd) values (20)");
    expect(await reserve(guest, await turn(guest), { kind: "SEARCH", reserved: 0.005 })).toBe("OK");
    expect(await reserve(guest, await turn(guest))).toBe("OK");
    expect((await pg.query("select mentor_production_state($1) s", [owner])).rows[0]).toMatchObject({ s: { http: 1, generations: 1, committed: 4.9 } });
  });
  it("the old ledger keeps its rows: the migration adds columns and nothing else", async () => {
    const cols = (await pg.query<{ column_name: string; is_nullable: string; column_default: string | null }>(
      "select column_name, is_nullable, column_default from information_schema.columns where table_name='mentor_ai_requests' and column_name in ('owner_id','provider','action_id') order by 1")).rows;
    expect(cols).toEqual([{ column_name: "action_id", is_nullable: "YES", column_default: null }, { column_name: "owner_id", is_nullable: "YES", column_default: null },
      { column_name: "provider", is_nullable: "NO", column_default: "'openai'::text" }]);
    const grants = (await pg.query<{ g: boolean }>("select has_function_privilege('anon','mentor_beta_reserve(uuid,uuid,uuid,text,uuid,text,text,text,text,numeric,numeric,jsonb,jsonb)','execute') g")).rows[0].g;
    expect(grants).toBe(false);
    expect((await pg.query<{ g: boolean }>("select has_table_privilege('authenticated','mentor_beta_actions','select') g")).rows[0].g).toBe(false);
  });
});

describe("the reviewed activation SQL (docs/phases/beta-activation.sql), block 1", () => {
  it("creates the beta scope switched off, the USD5 ceiling and the two current accounts; nothing can be spent yet; old rows unchanged", async () => {
    const [ownerId, supId] = ["af9690ad-486a-4069-8163-40fb2a052447", "245dc373-7bf0-4b26-8124-70e8b8c8ebe1"];
    await pg.query("insert into auth.users values ($1,now()),($2,now())", [ownerId, supId]);
    expect((await oldReserve(undefined, 0.01)).rows[0].r).toBe("OK"); // an existing old-path row
    const before = await ledgerHash();
    const sql = readFileSync("docs/phases/beta-activation.sql", "utf8");
    const block = sql.slice(sql.indexOf("begin;") + "begin;".length, sql.indexOf("commit;"));
    await pg.exec(block); // inside this test's transaction (rolled back afterwards)
    expect((await pg.query("select enabled, beta_ends_at from mentor_ai_scopes where prefix='BETA'")).rows).toEqual([{ enabled: false, beta_ends_at: null }]);
    expect((await pg.query("select month_cap_usd::float cap, enabled from mentor_spend_ceiling")).rows).toEqual([{ cap: 5, enabled: true }]);
    for (const id of [ownerId, supId]) expect(await state(id)).toMatchObject({ member: true, enabled: false, consented_at: null, ceiling_usd: 5 });
    await pg.query("insert into mentor_conversations(id,owner_id,state) values (gen_random_uuid(),$1,'{}')", [ownerId]);
    await pg.query("select mentor_beta_consent($1, 'beta-2')", [ownerId]);
    const c = (await pg.query<{ id: string }>("select id from mentor_conversations where owner_id=$1", [ownerId])).rows[0].id;
    const t = { id: crypto.randomUUID(), token: crypto.randomUUID() };
    await pg.query(`insert into mentor_turns(id,conversation_id,owner_id,client_turn_id,request_hash,action,user_message,context_refs,base_state_version,
      preferences_revision,knowledge_version,prompt_version,response_schema_version,status,attempt_token,lease_expires_at)
      values ($1,$2,$3,gen_random_uuid(),'h','ASK','q','[]',0,0,'k','p',1,'PENDING',$4,now()+interval '45 seconds')`, [t.id, c, ownerId, t.token]);
    expect(await reserve(ownerId, t)).toBe("DISABLED"); // still off until block 3 and the flag
    expect(await ledgerHash()).toEqual(before);
  });
});

describe("activation SQL block 1 is all or nothing", () => {
  const sql = readFileSync("docs/phases/beta-activation.sql", "utf8");
  const block = sql.slice(sql.indexOf("begin;") + "begin;".length, sql.indexOf("commit;"));
  const [ownerId, supId] = ["af9690ad-486a-4069-8163-40fb2a052447", "245dc373-7bf0-4b26-8124-70e8b8c8ebe1"];
  const count = async (q: string) => (await pg.query<{ n: number }>(q)).rows[0].n;
  it.each([
    ["the supervisor is not verified", "insert into auth.users values ('" + ownerId + "',now()),('" + supId + "',null)", /supervisor = NOT_VERIFIED/, 0],
    ["the owner does not exist", "insert into auth.users values ('" + supId + "',now())", /owner = NOT_VERIFIED/, 0],
    ["the owner is already a member", "insert into auth.users values ('" + ownerId + "',now()),('" + supId + "',now()); insert into mentor_beta_accounts(user_id) values ('" + ownerId + "')", /owner = EXISTS/, 1],
  ])("%s: the block raises and leaves no scope, ceiling or new account", async (_label, arrange, why, accountsBefore) => {
    await pg.exec(arrange as string);
    const before = await ledgerHash();
    await pg.exec("savepoint block1");
    await expect(pg.exec(block)).rejects.toThrow(why as RegExp);
    await pg.exec("rollback to savepoint block1"); // what COMMIT does after an error in the same transaction
    expect(await count("select count(*)::int n from mentor_ai_scopes where prefix='BETA'")).toBe(0);
    expect(await count("select count(*)::int n from mentor_spend_ceiling")).toBe(0);
    expect(await count("select count(*)::int n from mentor_beta_accounts")).toBe(accountsBefore);
    expect(await ledgerHash()).toEqual(before);
  });
  it("control: both verified → scope off, ceiling USD5, both accounts", async () => {
    await pg.query("insert into auth.users values ($1,now()),($2,now())", [ownerId, supId]);
    await pg.exec(block);
    expect(await count("select count(*)::int n from mentor_beta_accounts")).toBe(2);
    expect((await pg.query("select enabled from mentor_ai_scopes where prefix='BETA'")).rows[0]).toEqual({ enabled: false });
  });
});

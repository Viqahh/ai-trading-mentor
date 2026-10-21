import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

const pg = new PGlite();
const owner = "11111111-1111-4111-8111-111111111111", other = "22222222-2222-4222-8222-222222222222";
const first = crypto.randomUUID(), second = crypto.randomUUID(), foreign = crypto.randomUUID();
const defaults = () => [owner, crypto.randomUUID(), "COUNT", "OWNER-PRODUCTION-TEXT#1", first, "owner", "gpt-6-luna", 0.01, 2, 0.02, 250, 125, 5, 40, 1, "{}"];
async function reserve(changes: Record<number, unknown> = {}) {
  const values = defaults(); for (const [k, v] of Object.entries(changes)) values[Number(k)] = v as string;
  return (await pg.query<{ r: string }>(`select mentor_production_reserve(${values.map((_, i) => "$" + (i + 1)).join(",")}) r`, values)).rows[0].r;
}
const state = async () => (await pg.query<{ s: { http: number; committed: number; smoke_http: number } }>("select mentor_production_state($1) s", [owner])).rows[0].s;

beforeAll(async () => {
  await pg.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
    create table auth.users(id uuid primary key); insert into auth.users values ('${owner}'), ('${other}');
    grant usage on schema public to anon, authenticated, service_role;`);
  for (const f of readdirSync("supabase/migrations").sort()) await pg.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  await pg.query("insert into mentor_conversations(id,owner_id,state) values ($1,$2,'{}'),($3,$2,'{}'),($4,$5,'{}')", [first, owner, second, foreign, other]);
}, 40000);
beforeEach(async () => {
  await pg.exec("begin");
  await pg.query(`insert into mentor_ai_scopes(prefix,enabled,scope_http,scope_generations,flow_http,max_usd,consented_at,
    production_owner_id,production_activated_at,production_expires_at,production_phase)
    values('OWNER-PRODUCTION',true,250,125,'{}',5,now(),$1,now(),now()+interval '14 days','owner')`, [owner]);
});
afterEach(async () => { await pg.exec("rollback"); });
afterAll(async () => { await pg.close(); });

describe("Production budget with real additive SQL", () => {
  it("continues the same smoke ledger past 60 HTTP, stops at 80, and preserves activation", async () => {
    await pg.exec("update mentor_ai_scopes set production_phase='smoke' where prefix='OWNER-PRODUCTION'");
    const before = (await pg.query("select production_activated_at,production_expires_at,consented_at from mentor_ai_scopes where prefix='OWNER-PRODUCTION'")).rows[0];
    for (let i = 0; i < 58; i++) expect(await reserve({ 5: "smoke", 13: 60 })).toBe("OK");
    expect((await state()).smoke_http).toBe(58);
    for (let i = 0; i < 11; i++) {
      expect(await reserve({ 5: "smoke", 13: 80 })).toBe("OK");
      expect(await reserve({ 2: "GENERATE", 5: "smoke", 8: 1, 13: 80 })).toBe("OK");
    }
    expect(await reserve({ 5: "smoke", 13: 80 })).toBe("SMOKE");
    expect(await state()).toMatchObject({ http: 80, smoke_http: 80 });
    expect((await pg.query("select production_activated_at,production_expires_at,consented_at from mentor_ai_scopes where prefix='OWNER-PRODUCTION'")).rows[0]).toEqual(before);
  });
  it("rejects smoke limits above 80 HTTP or USD1 without a ledger write", async () => {
    expect(await reserve({ 5: "smoke", 13: 81 })).toBe("INVALID");
    expect(await reserve({ 5: "smoke", 13: 80, 14: 1.01 })).toBe("INVALID");
    expect((await state()).http).toBe(0);
  });
  it("pins mentor function lookup without elevating privileges", async () => {
    const { rows } = await pg.query<{ name: string; config: string[] | null; elevated: boolean }>(`select p.proname as name, p.proconfig as config, p.prosecdef as elevated
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'mentor_%'`);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.config, row.name).toContain('search_path=""');
      expect(row.elevated, row.name).toBe(false);
    }
  });
  it("does not resolve budget helpers through the caller's schema", async () => {
    await pg.exec(`create schema caller;
      create function caller.hashtext(text) returns integer language plpgsql as $$begin raise exception 'caller helper executed'; end$$;
      set local search_path=caller,pg_catalog,public;`);
    expect(await reserve()).toBe("OK");
    expect((await state()).http).toBe(1);
  });
  it("shares one budget across conversations and never resets it on a new conversation", async () => {
    expect(await reserve()).toBe("OK");
    expect(await reserve({ 4: second })).toBe("OK");
    expect(await state()).toMatchObject({ http: 2, committed: 0.02 });
    await pg.exec("update mentor_ai_scopes set scope_http=2 where prefix='OWNER-PRODUCTION'");
    expect(await reserve({ 4: second })).toBe("REQUESTS");
    expect((await state()).http).toBe(2);
  });
  it.each([
    ["kill switch", "enabled=false", "DISABLED"],
    ["expired", "production_expires_at=now()-interval '1 second'", "DISABLED"],
    ["not started", "production_activated_at=now()+interval '1 hour'", "DISABLED"],
    ["over 14 days", "production_expires_at=now()+interval '15 days'", "DISABLED"],
    ["no consent", "consented_at=null", "CONSENT"],
    ["smoke phase changed after provider creation", "production_phase='smoke'", "PHASE"],
  ])("rechecks %s before every HTTP, with no ledger line", async (_label, change, result) => {
    await pg.exec(`update mentor_ai_scopes set ${change} where prefix='OWNER-PRODUCTION'`);
    expect(await reserve()).toBe(result);
    expect((await state()).http).toBe(0);
  });
  it("rejects another account, foreign conversation, unknown unit and invalid limits", async () => {
    expect(await reserve({ 0: other })).toBe("OWNER");
    expect(await reserve({ 4: foreign })).toBe("OWNER");
    expect(await reserve({ 3: "CLOUD-PREVIEW-TEXT#1" })).toBe("UNIT");
    expect(await reserve({ 10: 251 })).toBe("INVALID");
    expect(await reserve({ 7: -1 })).toBe("INVALID");
    expect((await state()).http).toBe(0);
  });
  it("checks room for COUNT plus GENERATE, actual generations and unknown-usage reservations", async () => {
    await pg.exec("update mentor_ai_scopes set scope_http=1 where prefix='OWNER-PRODUCTION'");
    expect(await reserve()).toBe("REQUESTS");
    await pg.exec("update mentor_ai_scopes set scope_http=250,scope_generations=1 where prefix='OWNER-PRODUCTION'");
    expect(await reserve({ 2: "GENERATE", 8: 1 })).toBe("OK");
    expect(await reserve()).toBe("GENERATIONS");
    expect((await state()).committed).toBe(0.01);
    await pg.exec("update mentor_ai_scopes set scope_generations=125,max_usd=0.02 where prefix='OWNER-PRODUCTION'");
    expect(await reserve()).toBe("COST");
  });
  it("enforces smoke caps inside the total and retains smoke spending after promotion", async () => {
    await pg.exec("update mentor_ai_scopes set production_phase='smoke' where prefix='OWNER-PRODUCTION'");
    expect(await reserve({ 5: "smoke", 13: 2 })).toBe("OK");
    expect(await reserve({ 5: "smoke", 13: 2 })).toBe("SMOKE");
    expect(await reserve({ 5: "smoke", 14: 0.015 })).toBe("SMOKE");
    await pg.exec("update mentor_ai_scopes set production_phase='owner' where prefix='OWNER-PRODUCTION'");
    expect(await reserve({ 4: second })).toBe("OK");
    expect(await state()).toMatchObject({ http: 2, smoke_http: 1, committed: 0.02 });
  });
  it("duplicate request ids do not send again; recorded usage is immutable and replaces only its reservation", async () => {
    const id = crypto.randomUUID();
    expect(await reserve({ 1: id, 7: 0.5, 9: 0.5 })).toBe("OK");
    expect(await reserve({ 1: id })).toBe("DUPLICATE");
    await pg.query("select mentor_ai_record_usage($1,'OK',0.1,'{}')", [id]);
    await pg.query("select mentor_ai_record_usage($1,'OK',0,'{}')", [id]);
    expect(await state()).toMatchObject({ http: 1, committed: 0.1 });
  });
  it("keeps old Preview conversation binding and denies browser roles access to new RPCs", async () => {
    await pg.exec("insert into mentor_ai_scopes(prefix,enabled,scope_http,scope_generations,flow_http) values('OLD',true,14,7,'{\"TEXT\":4}')");
    const q = `select mentor_ai_reserve($1,'COUNT','OLD-TEXT#1','OLD',$2,'test','gpt-6-luna',0.01,1,0.01,10000,10000,'{}') r`;
    expect((await pg.query<{ r: string }>(q, [crypto.randomUUID(), first])).rows[0].r).toBe("OK");
    expect((await pg.query<{ r: string }>(q, [crypto.randomUUID(), second])).rows[0].r).toBe("BOUND");
    for (const role of ["anon", "authenticated"]) {
      await pg.exec("savepoint browser_role"); await pg.exec(`set local role ${role}`);
      await expect(pg.query("select mentor_production_state($1)", [owner])).rejects.toThrow(/permission denied/);
      await pg.exec("rollback to savepoint browser_role");
    }
  });
});

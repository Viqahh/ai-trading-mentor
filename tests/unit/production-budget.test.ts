import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Real additive SQL on PGlite (all migrations in order). D-85: owner + supervisor share one Production scope and ledger;
// consent per account; the smoke sub-cap is retired.
const pg = new PGlite();
const owner = "11111111-1111-4111-8111-111111111111", other = "22222222-2222-4222-8222-222222222222";
const sup = "33333333-3333-4333-8333-333333333333";
const first = crypto.randomUUID(), second = crypto.randomUUID(), foreign = crypto.randomUUID(), supConv = crypto.randomUUID();
// p_owner, p_id, p_http, p_unit, p_run_id, p_model, p_reserved, p_need_requests, p_need_usd, p_max_requests, p_max_generations, p_max_cost, p_detail
const defaults = () => [owner, crypto.randomUUID(), "COUNT", "OWNER-PRODUCTION-TEXT#1", first, "gpt-6-luna", 0.01, 2, 0.02, 250, 125, 5, "{}"];
async function reserve(changes: Record<number, unknown> = {}) {
  const values = defaults(); for (const [k, v] of Object.entries(changes)) values[Number(k)] = v as string;
  return (await pg.query<{ r: string }>(`select mentor_production_reserve(${values.map((_, i) => "$" + (i + 1)).join(",")}) r`, values)).rows[0].r;
}
const asSup = (changes: Record<number, unknown> = {}) => reserve({ 0: sup, 4: supConv, ...changes });
type St = { http: number; generations: number; committed: number; consented_at: string | null } | null;
const state = async (u = owner) => (await pg.query<{ s: St }>("select mentor_production_state($1) s", [u])).rows[0].s;
const consent = async (u: string) => (await pg.query<{ r: string }>("select mentor_production_consent($1) r", [u])).rows[0].r;
const http = async () => Number((await pg.query<{ n: number }>("select count(*)::int n from mentor_ai_requests")).rows[0].n);
const BASE = `create role anon; create role authenticated; create role service_role; create schema auth;
  create table auth.users(id uuid primary key); grant usage on schema public to anon, authenticated, service_role;`;
const migrations = readdirSync("supabase/migrations").sort();

beforeAll(async () => {
  await pg.exec(BASE + `insert into auth.users values ('${owner}'), ('${other}'), ('${sup}');`);
  for (const f of migrations) await pg.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  await pg.query("insert into mentor_conversations(id,owner_id,state) values ($1,$2,'{}'),($3,$2,'{}'),($4,$5,'{}'),($6,$7,'{}')",
    [first, owner, second, foreign, other, supConv, sup]);
}, 40000);
beforeEach(async () => {
  await pg.exec("begin");
  await pg.query(`insert into mentor_ai_scopes(prefix,enabled,scope_http,scope_generations,flow_http,max_usd,consented_at,
    production_owner_id,production_activated_at,production_expires_at,production_phase,production_member_ids)
    values('OWNER-PRODUCTION',true,250,125,'{}',5,now(),$1,now(),now()+interval '14 days','smoke',array[$2]::uuid[])`, [owner, sup]);
  await pg.query("insert into mentor_production_consents(user_id) values ($1)", [owner]);
});
afterEach(async () => { await pg.exec("rollback"); });
afterAll(async () => { await pg.close(); });

describe("Production budget with real additive SQL", () => {
  it("owner and supervisor share one total, including usage from before the change; a new conversation adds nothing", async () => {
    for (let i = 0; i < 3; i++) expect(await reserve()).toBe("OK"); // earlier owner usage
    expect(await consent(sup)).toBe("OK");
    expect(await state(sup)).toMatchObject({ http: 3, committed: 0.03 }); // the supervisor sees the same spent total
    expect(await asSup()).toBe("OK");
    expect(await reserve({ 4: second })).toBe("OK");
    expect(await state(owner)).toMatchObject({ http: 5, committed: 0.05 });
    await pg.exec("update mentor_ai_scopes set scope_http=6 where prefix='OWNER-PRODUCTION'");
    expect(await asSup({ 7: 1 })).toBe("OK");
    expect(await reserve({ 4: second, 7: 1 })).toBe("REQUESTS"); // the shared total is exhausted for both
    expect(await asSup({ 7: 1 })).toBe("REQUESTS");
    expect(await http()).toBe(6);
  });
  it("the retired smoke sub-cap no longer stops either account; new lines are runner production", async () => {
    await pg.exec("insert into mentor_ai_requests(id,http,unit,run_id,runner,model,reserved_usd) select gen_random_uuid(),'COUNT','OWNER-PRODUCTION-TEXT#1',$$x$$,'production-smoke','gpt-6-luna',0.001 from generate_series(1,80)");
    expect(await consent(sup)).toBe("OK");
    expect(await reserve({ 6: 0.001, 8: 0.001 })).toBe("OK"); // past the old 80-HTTP smoke ceiling
    expect(await asSup({ 6: 0.001, 8: 0.001 })).toBe("OK");
    expect((await pg.query("select distinct runner from mentor_ai_requests where runner <> 'production-smoke'")).rows).toEqual([{ runner: "production" }]);
  });
  // Review of 726c9a0: the deployment built before D-85 (572d93d) must keep working during rollout and after a rollback.
  const oldReserve = (who: string, conv: string, phase = "smoke", smoke: [number, number] = [80, 1], http = "COUNT", id = crypto.randomUUID()) =>
    pg.query<{ r: string }>("select mentor_production_reserve($1,$2,$3,'OWNER-PRODUCTION-TEXT#1',$4,$5,'gpt-6-luna',0.001,2,0.002,250,125,5,$6,$7,'{}') r",
      [who, id, http, conv, phase, smoke[0], smoke[1]]).then((q) => q.rows[0].r);
  it("the pre-D-85 client payload still works after migration, through the same total-only policy (no smoke revival)", async () => {
    const s = await state(owner);
    expect(s).toMatchObject({ phase: "owner", enabled: true }); // the old client requires phase in (smoke, owner); 'owner' skips its smoke cap
    expect(s!.consented_at).not.toBeNull(); // the owner's own consent, as the old client reads it
    await pg.exec("insert into mentor_ai_requests(id,http,unit,run_id,runner,model,reserved_usd) select gen_random_uuid(),'COUNT','OWNER-PRODUCTION-TEXT#1',$$x$$,'production-smoke','gpt-6-luna',0.001 from generate_series(1,80)");
    expect(await oldReserve(owner, first)).toBe("OK"); // p_phase 'smoke' + smoke cap 80 are ignored: 80 earlier smoke HTTP do not stop it
    expect(await oldReserve(owner, first, "owner", [1, 0.001])).toBe("OK"); // any smoke figures are ignored
    expect(await reserve({ 6: 0.001, 8: 0.002 })).toBe("OK"); // the new client shares the same ledger
    expect(await state(owner)).toMatchObject({ http: 83 }); // 80 earlier + 3, nothing added or reset
    await pg.exec("update mentor_ai_scopes set scope_http=83 where prefix='OWNER-PRODUCTION'");
    expect([await oldReserve(owner, first), await reserve()]).toEqual(["REQUESTS", "REQUESTS"]); // one total for both clients
    await pg.exec("update mentor_ai_scopes set scope_http=250 where prefix='OWNER-PRODUCTION'");
    const dup = crypto.randomUUID();
    expect(await oldReserve(owner, first, "smoke", [80, 1], "COUNT", dup)).toBe("OK");
    expect(await oldReserve(owner, first, "smoke", [80, 1], "COUNT", dup)).toBe("DUPLICATE");
    expect(await oldReserve(sup, supConv)).toBe("CONSENT"); // membership and per-account consent come from the delegate
    expect(await oldReserve(other, foreign)).toBe("MEMBER");
    await pg.exec("update mentor_ai_scopes set enabled=false where prefix='OWNER-PRODUCTION'");
    expect(await oldReserve(owner, first)).toBe("DISABLED");
    expect(await http()).toBe(84);
  });
  it("consent is per account: the owner's consent is not inherited; a supervisor consent records only the supervisor", async () => {
    expect((await state(sup))!.consented_at).toBeNull();
    expect(await asSup()).toBe("CONSENT");
    expect(await consent(sup)).toBe("OK");
    expect(await consent(sup)).toBe("OK"); // idempotent, timestamp kept
    expect((await pg.query("select user_id from mentor_production_consents order by user_id")).rows).toEqual([{ user_id: owner }, { user_id: sup }]);
    expect(await asSup()).toBe("OK");
  });
  it("a third account (no membership) is refused before any ledger line, and cannot consent", async () => {
    expect(await state(other)).toBeNull();
    expect(await reserve({ 0: other, 4: foreign })).toBe("MEMBER");
    expect(await consent(other)).toBe("MEMBER");
    expect((await pg.query("select count(*)::int n from mentor_production_consents where user_id=$1", [other])).rows[0]).toEqual({ n: 0 });
    await pg.exec("update mentor_ai_scopes set production_member_ids='{}' where prefix='OWNER-PRODUCTION'");
    expect(await consent(sup)).toBe("MEMBER"); // removing the member closes access at once
    expect(await http()).toBe(0);
  });
  it("migration keeps the owner's earlier consent as the owner's own record and grants no one else", async () => {
    const pre = new PGlite();
    try {
      await pre.exec(BASE + `insert into auth.users values ('${owner}'), ('${sup}');`);
      const at = migrations.indexOf("20261024000001_production_two_accounts.sql");
      for (const f of migrations.slice(0, at)) await pre.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
      await pre.query(`insert into mentor_ai_scopes(prefix,enabled,scope_http,scope_generations,flow_http,max_usd,consented_at,
        production_owner_id,production_activated_at,production_expires_at,production_phase)
        values('OWNER-PRODUCTION',true,250,125,'{}',5,'2026-10-21T11:27:22.34Z',$1,now(),now()+interval '14 days','smoke')`, [owner]);
      for (const f of migrations.slice(at)) await pre.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
      expect((await pre.query("select user_id, consented_at from mentor_production_consents")).rows)
        .toEqual([{ user_id: owner, consented_at: new Date("2026-10-21T11:27:22.34Z") }]);
      expect((await pre.query("select production_member_ids from mentor_ai_scopes")).rows).toEqual([{ production_member_ids: [] }]);
    } finally { await pre.close(); }
  }, 40000);
  it("pins mentor function lookup without elevating privileges", async () => {
    const { rows } = await pg.query<{ name: string; config: string[] | null; elevated: boolean }>(`select p.proname as name, p.proconfig as config, p.prosecdef as elevated
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'mentor_%'`);
    expect(rows.length).toBeGreaterThan(0);
    // D-99: exactly two admin RPCs run as the owner (no app write grant on beta accounts); every other function is invoker.
    const DEFINER = ["mentor_beta_admin_apply", "mentor_beta_admin_list", "mentor_beta_self_enroll", "mentor_request_account_deletion", "mentor_my_account_request"];
    for (const row of rows) {
      expect(row.config, row.name).toContain('search_path=""');
      expect(row.elevated, row.name).toBe(DEFINER.includes(row.name));
    }
  });
  it("does not resolve budget helpers through the caller's schema", async () => {
    await pg.exec(`create schema caller;
      create function caller.hashtext(text) returns integer language plpgsql as $$begin raise exception 'caller helper executed'; end$$;
      set local search_path=caller,pg_catalog,public;`);
    expect(await reserve()).toBe("OK");
    expect((await state())!.http).toBe(1);
  });
  it.each([
    ["kill switch", "enabled=false", "DISABLED"],
    ["expired", "production_expires_at=now()-interval '1 second'", "DISABLED"],
    ["not started", "production_activated_at=now()+interval '1 hour'", "DISABLED"],
    ["over 21 days", "production_expires_at=production_activated_at+interval '21 days 1 second'", "DISABLED"],
  ])("rechecks %s before every HTTP of both accounts, with no ledger line", async (_label, change, result) => {
    await consent(sup);
    await pg.exec(`update mentor_ai_scopes set ${change} where prefix='OWNER-PRODUCTION'`);
    expect(await reserve()).toBe(result);
    expect(await asSup()).toBe(result);
    expect(await consent(other)).toBe("MEMBER");
    expect(await http()).toBe(0);
  });
  it("D-95: an expiry up to 21 days from activation is active for both accounts; the usage and limits stay as they were", async () => {
    await consent(sup);
    expect(await reserve()).toBe("OK");
    const before = await state();
    // As in Production: activated 14 days ago, expiry moved on by an explicit update, activation untouched.
    await pg.exec(`update mentor_ai_scopes set production_activated_at=now()-interval '14 days', production_expires_at=now()+interval '7 days' where prefix='OWNER-PRODUCTION'`);
    const after = await state();
    expect(after).toMatchObject({ enabled: true, http: before!.http, generations: before!.generations, committed: before!.committed, max_http: 250, max_generations: 125, max_usd: 5 });
    expect(await reserve()).toBe("OK");
    expect(await asSup()).toBe("OK");
  });
  it("D-95: nothing extends by itself: a passed expiry stays off within the 21 days, and the limit does not move the expiry", async () => {
    await pg.exec(`update mentor_ai_scopes set production_activated_at=now()-interval '14 days', production_expires_at=now()-interval '1 second' where prefix='OWNER-PRODUCTION'`);
    expect(await state()).toMatchObject({ enabled: false });
    expect(await reserve()).toBe("DISABLED");
    const { rows } = await pg.query<{ past: boolean }>("select production_expires_at < now() past from mentor_ai_scopes where prefix='OWNER-PRODUCTION'");
    expect(rows[0].past).toBe(true);
    expect(await http()).toBe(0);
  });
  it("rejects a foreign conversation, unknown unit and invalid limits", async () => {
    expect(await reserve({ 4: foreign })).toBe("OWNER");
    expect(await reserve({ 4: supConv })).toBe("OWNER"); // the owner cannot spend through the supervisor's conversation
    expect(await reserve({ 3: "CLOUD-PREVIEW-TEXT#1" })).toBe("UNIT");
    expect(await reserve({ 9: 251 })).toBe("INVALID");
    expect(await reserve({ 6: -1 })).toBe("INVALID");
    expect(await reserve({ 11: 5.01 })).toBe("INVALID");
    expect(await http()).toBe(0);
  });
  it("checks room for COUNT plus GENERATE, actual generations and unknown-usage reservations", async () => {
    await pg.exec("update mentor_ai_scopes set scope_http=1 where prefix='OWNER-PRODUCTION'");
    expect(await reserve()).toBe("REQUESTS");
    await pg.exec("update mentor_ai_scopes set scope_http=250,scope_generations=1 where prefix='OWNER-PRODUCTION'");
    expect(await reserve({ 2: "GENERATE", 7: 1 })).toBe("OK");
    expect(await reserve()).toBe("GENERATIONS");
    expect((await state())!.committed).toBe(0.01);
    await pg.exec("update mentor_ai_scopes set scope_generations=125,max_usd=0.02 where prefix='OWNER-PRODUCTION'");
    expect(await reserve()).toBe("COST");
  });
  it("duplicate request ids do not send again; recorded usage is immutable and replaces only its reservation", async () => {
    const id = crypto.randomUUID();
    expect(await reserve({ 1: id, 6: 0.5, 8: 0.5 })).toBe("OK");
    expect(await reserve({ 1: id })).toBe("DUPLICATE");
    await pg.query("select mentor_ai_record_usage($1,'OK',0.1,'{}')", [id]);
    await pg.query("select mentor_ai_record_usage($1,'OK',0,'{}')", [id]);
    expect(await state()).toMatchObject({ http: 1, committed: 0.1 });
  });
  it("D-96: a free COUNT adds nothing to committed but still uses the HTTP limit; old rows and unknown costs keep their reservation", async () => {
    // A row from before D-96: reservation 0.024, cost empty.
    const old = crypto.randomUUID();
    expect(await reserve({ 1: old, 6: 0.024, 8: 0.05 })).toBe("OK");
    await pg.query("select mentor_ai_record_usage($1,'OK',null,'{}')", [old]);
    expect(await state()).toMatchObject({ http: 1, generations: 0, committed: 0.024 });
    const free = crypto.randomUUID();
    expect(await reserve({ 1: free, 6: 0, 8: 0.01 })).toBe("OK");
    await pg.query("select mentor_ai_record_usage($1,'OK',0,'{}')", [free]);
    expect(await state()).toMatchObject({ http: 2, generations: 0, committed: 0.024 }); // old reservation kept; free COUNT adds 0
    const unknown = crypto.randomUUID();
    expect(await reserve({ 1: unknown, 2: "GENERATE", 6: 0.003, 7: 1, 8: 0.003 })).toBe("OK");
    await pg.query("select mentor_ai_record_usage($1,'FAILED',null,'{}')", [unknown]);
    expect(await state()).toMatchObject({ http: 3, committed: 0.027 }); // an empty cost is not zero
    await pg.exec("update mentor_ai_scopes set scope_http=3 where prefix='OWNER-PRODUCTION'");
    expect(await reserve({ 6: 0, 7: 1, 8: 0 })).toBe("REQUESTS"); // free, and still refused by the HTTP limit
    await pg.exec("update mentor_ai_scopes set scope_http=250,enabled=false where prefix='OWNER-PRODUCTION'");
    expect(await reserve({ 6: 0, 7: 1, 8: 0 })).toBe("DISABLED"); // kill switch
    await pg.exec("update mentor_ai_scopes set enabled=true,production_expires_at=now()-interval '1 second' where prefix='OWNER-PRODUCTION'");
    expect(await reserve({ 6: 0, 7: 1, 8: 0 })).toBe("DISABLED"); // expiry
    await pg.exec("update mentor_ai_scopes set production_expires_at=now()+interval '1 day',scope_generations=1 where prefix='OWNER-PRODUCTION'");
    expect(await reserve({ 6: 0, 8: 0.01 })).toBe("GENERATIONS"); // a COUNT reserving a generation still counts it
    expect(await http()).toBe(3);
  });
  it("keeps old Preview conversation binding and denies browser roles the Production RPCs and consents", async () => {
    await pg.exec("insert into mentor_ai_scopes(prefix,enabled,scope_http,scope_generations,flow_http) values('OLD',true,14,7,'{\"TEXT\":4}')");
    const q = `select mentor_ai_reserve($1,'COUNT','OLD-TEXT#1','OLD',$2,'test','gpt-6-luna',0.01,1,0.01,10000,10000,'{}') r`;
    expect((await pg.query<{ r: string }>(q, [crypto.randomUUID(), first])).rows[0].r).toBe("OK");
    expect((await pg.query<{ r: string }>(q, [crypto.randomUUID(), second])).rows[0].r).toBe("BOUND");
    for (const role of ["anon", "authenticated"]) {
      for (const sql of ["select mentor_production_state($1)", "select mentor_production_consent($1)", "select * from mentor_production_consents where user_id=$1",
        "select mentor_production_reserve($1,gen_random_uuid(),'COUNT','OWNER-PRODUCTION-TEXT#1',gen_random_uuid(),'gpt-6-luna',0.01,2,0.02,250,125,5,'{}')",
        "select mentor_production_reserve($1,gen_random_uuid(),'COUNT','OWNER-PRODUCTION-TEXT#1',gen_random_uuid(),'owner','gpt-6-luna',0.01,2,0.02,250,125,5,40,1,'{}')"]) {
        await pg.exec("savepoint browser_role"); await pg.exec(`set local role ${role}`);
        await expect(pg.query(sql, [owner])).rejects.toThrow(/permission denied/);
        await pg.exec("rollback to savepoint browser_role");
      }
    }
  });
});

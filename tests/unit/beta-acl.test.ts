import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Gate 2b: function ACLs as in Production. The migrations run as `admin`, a non-superuser owner like Supabase's postgres,
// with Supabase's default privileges (EXECUTE on new functions and ALL on new tables to anon, authenticated, service_role;
// PUBLIC EXECUTE is Postgres' own default). PGlite's superuser would bypass every check, so each call here sets a role.
const owner = "11111111-1111-4111-8111-111111111111", sup = "33333333-3333-4333-8333-333333333333";
const conv = crypto.randomUUID();
const FIX = "20261110000001_beta_acl_fix.sql";
const BASE = `create role anon; create role authenticated; create role service_role bypassrls; create role admin login bypassrls;
  create schema auth; create table auth.users(id uuid primary key, email_confirmed_at timestamptz);
  grant usage on schema auth to admin; grant select, references on auth.users to admin;
  grant all on schema public to admin; grant usage on schema public to anon, authenticated, service_role;
  alter default privileges for role admin in schema public grant execute on functions to anon, authenticated, service_role;
  alter default privileges for role admin in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges for role admin in schema public grant all on sequences to anon, authenticated, service_role;`;

async function migrated(skip?: string) {
  const db = new PGlite();
  await db.exec(BASE + `insert into auth.users values ('${owner}',now()),('${sup}',now());`);
  await db.exec("set role admin");
  for (const f of readdirSync("supabase/migrations").sort()) if (f !== skip) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  await db.exec("reset role");
  return db;
}
const acl = async (db: PGlite, fn: string) => (await db.query<{ r: string; x: boolean }>(
  `select r, case when r = 'PUBLIC' then exists (select 1 from aclexplode((select proacl from pg_proc where oid = $1::regprocedure)) a where a.grantee = 0)
     else has_function_privilege(r, $1::regprocedure, 'execute') end x
   from unnest(array['PUBLIC','anon','authenticated','service_role','admin']) r`, [fn])).rows.reduce((o, { r, x }) => ({ ...o, [r]: x }), {});
const GUARD = "public.mentor_ceiling_guard()", ADD = "public.mentor_beta_add_account(uuid,text)";

describe("before the fix (migrations up to 20261108000001): the ACLs seen in Production on 2026-11-10", () => {
  let db: PGlite;
  beforeAll(async () => { db = await migrated(FIX); }, 40000);
  afterAll(async () => { await db.close(); });
  it("the trigger function is executable by PUBLIC, anon and authenticated; add_account by service_role", async () => {
    expect(await acl(db, GUARD)).toEqual({ PUBLIC: true, anon: true, authenticated: true, service_role: true, admin: true });
    expect(await acl(db, ADD)).toEqual({ PUBLIC: false, anon: false, authenticated: false, service_role: true, admin: true });
  });
});

describe("after 20261110000001", () => {
  let db: PGlite;
  // The old client's call, exactly as production-live.ts (8a3953b) sends it, as the server's role.
  const oldReserve = (reserved: number) => db.query<{ r: string }>(
    "select mentor_production_reserve($1,gen_random_uuid(),'GENERATE','OWNER-PRODUCTION-TEXT#1',$2,'gpt-6-luna',$3,1,$3,250,125,5,'{}') r", [owner, conv, reserved]);
  beforeAll(async () => {
    db = await migrated();
    await db.query("insert into mentor_conversations(id,owner_id,state) values ($1,$2,'{}')", [conv, owner]);
  }, 40000);
  beforeEach(async () => {
    await db.exec("begin");
    await db.query(`insert into mentor_ai_scopes(prefix,enabled,scope_http,scope_generations,flow_http,max_usd,consented_at,production_owner_id,
      production_activated_at,production_expires_at,production_phase,production_member_ids)
      values('OWNER-PRODUCTION',true,250,125,'{}',5,now(),$1,now(),now()+interval '14 days','smoke',array[$2]::uuid[])`, [owner, sup]);
    await db.query("insert into mentor_production_consents(user_id) values ($1)", [owner]);
  });
  afterEach(async () => { await db.exec("rollback"); });
  afterAll(async () => { await db.close(); });

  it("the trigger function: service_role (and the owner) only, like the old trigger functions", async () => {
    expect(await acl(db, GUARD)).toEqual({ PUBLIC: false, anon: false, authenticated: false, service_role: true, admin: true });
    expect(await acl(db, "public.mentor_turn_slot()")).toEqual({ PUBLIC: false, anon: false, authenticated: false, service_role: true, admin: true });
  });

  it("add_account: no app role; the owner role still runs it", async () => {
    expect(await acl(db, ADD)).toEqual({ PUBLIC: false, anon: false, authenticated: false, service_role: false, admin: true });
    await db.exec("set local role service_role");
    await db.exec("savepoint s");
    await expect(db.query("select mentor_beta_add_account($1,'x')", [owner])).rejects.toThrow(/permission denied for function mentor_beta_add_account/);
    await db.exec("rollback to savepoint s");
  });

  it("activation block 1 as the owner role (not superuser): scope off, ceiling USD5, both accounts", async () => {
    const [ownerId, supId] = ["af9690ad-486a-4069-8163-40fb2a052447", "245dc373-7bf0-4b26-8124-70e8b8c8ebe1"];
    await db.query("insert into auth.users values ($1,now()),($2,now())", [ownerId, supId]);
    const sql = readFileSync("docs/phases/beta-activation.sql", "utf8");
    await db.exec("set local role admin");
    await db.exec(sql.slice(sql.indexOf("begin;") + "begin;".length, sql.indexOf("commit;")));
    expect((await db.query("select current_user u, (select rolsuper from pg_roles where rolname = current_user) s")).rows[0]).toEqual({ u: "admin", s: false });
    expect((await db.query("select user_id, note, status from mentor_beta_accounts order by note")).rows).toEqual([
      { user_id: ownerId, note: "owner", status: "active" }, { user_id: supId, note: "supervisor", status: "active" }]);
    expect((await db.query("select enabled from mentor_ai_scopes where prefix='BETA'")).rows).toEqual([{ enabled: false }]);
    expect((await db.query("select month_cap_usd::float cap, enabled from mentor_spend_ceiling")).rows).toEqual([{ cap: 5, enabled: true }]);
  });

  it("no ceiling row: the old reservation runs as service_role, only its own caps apply", async () => {
    await db.exec("set local role service_role");
    expect((await oldReserve(4.9)).rows[0].r).toBe("OK");
  });

  it("ceiling on: the trigger refuses a reservation past it, for service_role and for a writer without EXECUTE on the guard", async () => {
    await db.query("insert into mentor_spend_ceiling(month_cap_usd) values (0.05)");
    await db.exec("create role writer bypassrls; grant select, insert on mentor_ai_requests to writer; grant select on mentor_ai_usage, mentor_spend_ceiling to writer");
    await db.exec("set local role service_role");
    expect((await oldReserve(0.04)).rows[0].r).toBe("OK"); // under the ceiling
    await db.exec("savepoint s");
    await expect(oldReserve(0.02)).rejects.toThrow(/mentor_spend_ceiling/);
    await db.exec("rollback to savepoint s");
    await db.exec("set local role writer");
    expect(await acl(db, GUARD)).toMatchObject({ PUBLIC: false });
    expect((await db.query<{ x: boolean }>("select has_function_privilege('writer', 'public.mentor_ceiling_guard()', 'execute') x")).rows[0].x).toBe(false);
    await db.exec("savepoint w");
    await expect(db.query("insert into mentor_ai_requests(id,http,unit,run_id,runner,model,reserved_usd,detail) values (gen_random_uuid(),'GENERATE','X#1','r','t','m',0.02,'{}')"))
      .rejects.toThrow(/mentor_spend_ceiling/); // the guard fires although writer may not call it
    await db.exec("rollback to savepoint w");
  });
});

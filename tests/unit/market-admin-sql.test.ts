import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// D-99 migration on PGlite with Supabase-like roles (migrations as the non-superuser owner `admin`, calls as service_role).
const BASE = `create role anon; create role authenticated; create role service_role bypassrls; create role admin login bypassrls;
  create schema auth; create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role; grant execute on function auth.uid() to admin, anon, authenticated, service_role;
  grant usage on schema auth to admin; grant select, references on auth.users to admin;
  grant all on schema public to admin; grant usage on schema public to anon, authenticated, service_role;
  alter default privileges for role admin in schema public grant execute on functions to anon, authenticated, service_role;
  alter default privileges for role admin in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges for role admin in schema public grant all on sequences to anon, authenticated, service_role;`;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = id(1), USER = id(2);
let db: PGlite;
const as = async <T,>(role: string, sub: string | null, sql: string, args: unknown[] = []) => {
  await db.exec(`set role ${role}`);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [sub ?? ""]);
  try { return (await db.query<T>(sql, args)).rows; } finally { await db.exec("reset role"); }
};
const asApp = <T,>(sql: string, args: unknown[] = []) => as<T>("service_role", null, sql, args);
/** The admin's own session: role authenticated with the JWT subject; the RPC has no identity parameter. */
const apply = async (op: string, email: string, sub = ADMIN) => (await as<{ r: string }>("authenticated", sub, "select mentor_beta_admin_apply($1,$2) r", [op, email]))[0].r;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(BASE);
  await db.exec("set role admin");
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  await db.exec("reset role");
  const users = Array.from({ length: 10 }, (_, i) => `('${id(i + 1)}','u${i + 1}@example.test',${i === 9 ? "null" : "now()"})`).join(",");
  await db.exec(`insert into auth.users values ${users}; insert into mentor_beta_admins(user_id) values ('${ADMIN}');`);
}, 60000);
afterAll(async () => { await db.close(); });

describe("beta admin RPCs", () => {
  it("a non-admin session is refused before any write; service_role cannot act as anyone; tables stay closed", async () => {
    expect(await apply("ADD", "u2@example.test", USER)).toBe("FORBIDDEN");
    expect((await as<{ r: { outcome: string } }>("authenticated", USER, "select mentor_beta_admin_list() r"))[0].r.outcome).toBe("FORBIDDEN");
    await expect(asApp("select mentor_beta_admin_apply('ADD','u2@example.test')")).rejects.toThrow(/permission denied/);
    await expect(as("anon", ADMIN, "select mentor_beta_admin_apply('ADD','u2@example.test')")).rejects.toThrow(/permission denied/);
    await expect(as("authenticated", ADMIN, "select mentor_beta_admin_apply($1,'ADD','u2@example.test')", [ADMIN])).rejects.toThrow(/does not exist/); // no identity parameter
    await expect(asApp("insert into mentor_beta_admins values ($1)", [USER])).rejects.toThrow(/permission denied/);
    await expect(asApp("update mentor_beta_accounts set status='active'")).rejects.toThrow(/permission denied/);
    await expect(asApp("select mentor_beta_add_account($1,'x')", [USER])).rejects.toThrow(/permission denied/);
    const audit = (await db.query<{ outcome: string }>("select outcome from mentor_beta_admin_audit where admin_id=$1", [USER])).rows;
    expect(audit).toEqual([]); // refused before any write
  });
  it("adds verified accounts up to 7 active, pause/resume respect the cap, consent is not granted", async () => {
    expect(await apply("ADD", "u10@example.test")).toBe("NOT_VERIFIED");
    expect(await apply("ADD", "nobody@example.test")).toBe("NOT_VERIFIED");
    for (let i = 1; i <= 7; i++) expect(await apply("ADD", ` U${i}@example.test `)).toBe("OK");
    expect(await apply("ADD", "u1@example.test")).toBe("EXISTS");
    expect(await apply("ADD", "u8@example.test")).toBe("FULL");
    expect(await apply("PAUSE", "u2@example.test")).toBe("OK");
    expect(await apply("PAUSE", "u2@example.test")).toBe("NOT_ACTIVE");
    expect(await apply("ADD", "u8@example.test")).toBe("OK");
    expect(await apply("RESUME", "u2@example.test")).toBe("FULL");
    expect(await apply("RESUME", "u3@example.test")).toBe("NOT_PAUSED");
    const list = (await as<{ r: { outcome: string; active: number; accounts: { email: string; status: string; consented: boolean }[] } }>("authenticated", ADMIN, "select mentor_beta_admin_list() r"))[0].r;
    expect(Number((await db.query<{ n: number }>("select count(*)::int n from mentor_beta_admin_audit where admin_id=$1", [ADMIN])).rows[0].n)).toBe(16); // every admin call above, refusals included
    expect(list).toMatchObject({ outcome: "OK", active: 7 });
    expect(list.accounts.find((a) => a.email === "u2@example.test")).toMatchObject({ status: "paused", consented: false });
    expect(list.accounts.every((a) => !a.consented)).toBe(true);
    const state = (await asApp<{ r: { member: boolean; consented_at: string | null } }>("select mentor_beta_state($1) r", [id(2)]))[0].r;
    expect(state).toMatchObject({ member: false, consented_at: null });
  });
  it("ACL: admin RPCs for authenticated only; market counters for service_role only", async () => {
    for (const fn of ["mentor_beta_admin_apply(text,text)", "mentor_beta_admin_list()"]) {
      const r = (await db.query<{ a: boolean; u: boolean; s: boolean }>(`select has_function_privilege('anon','public.${fn}','execute') a,
        has_function_privilege('authenticated','public.${fn}','execute') u, has_function_privilege('service_role','public.${fn}','execute') s`)).rows[0];
      expect(r).toEqual({ a: false, u: true, s: false });
    }
    for (const fn of ["mentor_market_take(text,int,int,int)", "mentor_market_block(text,int)"]) {
      const r = (await db.query<{ a: boolean; u: boolean; s: boolean }>(`select has_function_privilege('anon','public.${fn}','execute') a,
        has_function_privilege('authenticated','public.${fn}','execute') u, has_function_privilege('service_role','public.${fn}','execute') s`)).rows[0];
      expect(r).toEqual({ a: false, u: false, s: true });
    }
  });
});

describe("market provider limits", () => {
  const take = async (credits: number, minute = 4, day = 6) => (await asApp<{ r: string }>("select mentor_market_take('twelvedata',$1,$2,$3) r", [credits, minute, day]))[0].r;
  it("minute and day caps, atomic refusal, cool-down after 429", async () => {
    expect(await take(2)).toBe("OK");
    expect(await take(2)).toBe("OK");
    expect(await take(2)).toBe("MINUTE"); // nothing counted on refusal
    expect(await take(2, 100)).toBe("OK");
    expect(await take(2, 100)).toBe("DAY");
    expect((await asApp<{ r: string }>("select mentor_market_take('other',1,9,9) r"))[0].r).toBe("INVALID");
    expect((await asApp<{ r: string }>("select mentor_market_block('binance',120) r"))[0].r).toBe("OK");
    expect((await asApp<{ r: string }>("select mentor_market_take('binance',2,600,50000) r"))[0].r).toBe("BLOCKED");
    const g = (await db.query<{ a: boolean; u: boolean }>("select has_table_privilege('anon','public.mentor_market_usage','insert') a, has_table_privilege('authenticated','public.mentor_market_cache','select') u")).rows[0];
    expect(g).toEqual({ a: false, u: false });
  });
  it("cache accepts only public provider keys", async () => {
    await asApp("insert into mentor_market_cache values ('binance:BTCUSDT:H1','{}',now(),now())");
    for (const k of ["binance:BTCUSDT:D1", "twelvedata:XAU/USD:H4", "binance:BTCUSDT:M15"]) await asApp(`insert into mentor_market_cache values ('${k}','{}',now(),now())`);
    await expect(asApp("insert into mentor_market_cache values ('binance:BTCUSDT:W1','{}',now(),now())")).rejects.toThrow(/check constraint/);
    await expect(asApp("insert into mentor_market_cache values ('user:123:H1','{}',now(),now())")).rejects.toThrow(/check constraint/);
  });
});

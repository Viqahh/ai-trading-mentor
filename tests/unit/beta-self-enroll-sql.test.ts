import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// D-103 self-enrolment on PGlite with Supabase-like roles (same harness as market-admin-sql.test.ts).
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
let db: PGlite;
const as = async <T,>(role: string, sub: string | null, sql: string) => {
  await db.exec(`set role ${role}`);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [sub ?? ""]);
  try { return (await db.query<T>(sql)).rows; } finally { await db.exec("reset role"); }
};
const enrol = async (n: number) => (await as<{ r: string }>("authenticated", id(n), "select mentor_beta_self_enroll() r"))[0].r;
const active = async () => Number((await db.query<{ n: number }>("select count(*)::int n from mentor_beta_accounts where status='active'")).rows[0].n);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(BASE);
  await db.exec("set role admin");
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  await db.exec("reset role");
  const users = Array.from({ length: 12 }, (_, i) => `('${id(i + 1)}','u${i + 1}@example.test',${i === 11 ? "null" : "now()"})`).join(",");
  await db.exec(`insert into auth.users values ${users};
    insert into mentor_ai_scopes (prefix, enabled, scope_http, scope_generations, flow_http) values ('BETA', true, 1, 1, '{}') on conflict (prefix) do update set enabled = true;
    insert into mentor_beta_accounts (user_id, note) values ('${id(1)}', 'owner'), ('${id(2)}', 'supervisor');
    insert into mentor_beta_accounts (user_id, status, note) values ('${id(3)}', 'paused', 'paused earlier');`);
}, 60000);
afterAll(async () => { await db.close(); });

describe("mentor_beta_self_enroll", () => {
  it("is closed until the owner switches it on (migration alone changes nothing)", async () => {
    expect(await enrol(4)).toBe("CLOSED");
    expect(await active()).toBe(2);
  });
  it("only authenticated with a JWT may call it; no identity parameter; service_role and anon refused", async () => {
    await db.exec("update mentor_ai_scopes set beta_self_enroll = true where prefix = 'BETA'");
    await expect(as("service_role", null, "select mentor_beta_self_enroll()")).rejects.toThrow(/permission denied/);
    await expect(as("anon", id(4), "select mentor_beta_self_enroll()")).rejects.toThrow(/permission denied/);
    await expect(as("authenticated", id(4), `select mentor_beta_self_enroll('${id(5)}')`)).rejects.toThrow(/does not exist/);
    expect((await as<{ r: string }>("authenticated", null, "select mentor_beta_self_enroll() r"))[0].r).toBe("FORBIDDEN");
    const g = (await db.query<{ s: boolean }>("select has_function_privilege('service_role','public.mentor_beta_self_enroll()','execute') s")).rows[0];
    expect(g.s).toBe(false);
  });
  it("verified accounts fill the slots up to 7 active (existing accounts count), idempotent, then FULL", async () => {
    expect(await enrol(12)).toBe("NOT_VERIFIED");
    for (const n of [4, 5, 6, 7, 8]) expect(await enrol(n)).toBe("OK");
    expect(await active()).toBe(7);
    expect(await enrol(4)).toBe("ACTIVE"); // same account again: no second row, no change
    expect(await enrol(9)).toBe("FULL");
    expect(Number((await db.query<{ n: number }>(`select count(*)::int n from mentor_beta_accounts where user_id='${id(9)}'`)).rows[0].n)).toBe(0); // nothing promised
  });
  it("a paused account is never reactivated by itself, even when a slot frees up", async () => {
    await db.exec(`update mentor_beta_accounts set status='paused' where user_id='${id(8)}'`);
    expect(await enrol(3)).toBe("PAUSED");
    expect(await enrol(8)).toBe("PAUSED");
    expect(await enrol(9)).toBe("OK"); // the freed slot goes to a new verified account
    expect(await active()).toBe(7);
  });
  it("does not open beta tables to signed-in users", async () => {
    await expect(as("authenticated", id(4), "select * from mentor_beta_accounts")).rejects.toThrow(/permission denied/);
    await expect(as("authenticated", id(4), "update mentor_beta_accounts set status='active'")).rejects.toThrow(/permission denied/);
  });
});

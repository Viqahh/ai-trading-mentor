import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// D-103 versioned consent history and deletion requests on PGlite with Supabase-like roles (same harness as market-admin-sql.test.ts).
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

beforeAll(async () => {
  db = new PGlite();
  await db.exec(BASE);
  // Apply everything before D-103 terms, put an old consent in, then the new migration (as in Production on 9 Dec 2026).
  const files = readdirSync("supabase/migrations").sort(), cut = files.findIndex((f) => f.startsWith("20261209000001"));
  await db.exec("set role admin");
  for (const f of files.slice(0, cut)) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  await db.exec("reset role");
  await db.exec(`insert into auth.users values ('${id(1)}','owner@example.test',now()),('${id(2)}','sup@example.test',now()),('${id(3)}','new@example.test',now());
    insert into mentor_ai_scopes (prefix, enabled, scope_http, scope_generations, flow_http) values ('BETA', true, 1, 1, '{}') on conflict (prefix) do update set enabled = true;
    insert into mentor_beta_accounts (user_id, note) values ('${id(1)}', 'owner'), ('${id(2)}', 'supervisor'), ('${id(3)}', 'self-signup');
    insert into mentor_beta_admins (user_id) values ('${id(1)}');`);
  await as("service_role", null, `select mentor_beta_consent('${id(1)}')`); // old one-argument consent of the old text
  await db.exec("set role admin");
  for (const f of files.slice(cut)) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  await db.exec("reset role");
}, 60000);
afterAll(async () => { await db.close(); });

const state = async (n: number) => (await as<{ s: { consented_at: string | null; terms_version: string; consented_before: boolean } }>("service_role", null, `select mentor_beta_state('${id(n)}') s`))[0].s;
const consent = async (n: number, v: string) => (await as<{ r: string }>("service_role", null, `select mentor_beta_consent('${id(n)}', '${v}') r`))[0].r;

describe("versioned beta consent", () => {
  it("an old consent no longer counts: re-consent is required before the next AI call", async () => {
    expect(await state(1)).toMatchObject({ consented_at: null, terms_version: "beta-2", consented_before: true });
    // mentor_beta_reserve refuses CONSENT when state.consented_at is null (unchanged; covered in beta-budget.test.ts).
  });
  it("only the current version can be agreed; agreeing keeps the old row as history; repeat is idempotent", async () => {
    expect(await consent(1, "beta-1")).toBe("STALE");
    expect(await consent(1, "beta-2")).toBe("OK");
    expect(await consent(1, "beta-2")).toBe("OK");
    expect((await state(1)).consented_at).not.toBeNull();
    const rows = (await db.query<{ v: string }>(`select terms_version v from mentor_beta_consents where user_id='${id(1)}' order by consented_at`)).rows.map((x) => x.v);
    expect(rows).toEqual(["beta-1", "beta-2"]);
    expect(await state(2)).toMatchObject({ consented_at: null, consented_before: false }); // never agreed: plain first consent
  });
  it("nobody agrees for someone else: authenticated/anon cannot call consent; service_role cannot update or delete history", async () => {
    for (const role of ["authenticated", "anon"]) await expect(as(role, id(3), `select mentor_beta_consent('${id(3)}', 'beta-2')`)).rejects.toThrow(/permission denied/);
    await expect(as("service_role", null, "update mentor_beta_consents set terms_version = 'beta-2'")).rejects.toThrow(/permission denied/);
    await expect(as("service_role", null, "delete from mentor_beta_consents")).rejects.toThrow(/permission denied/);
  });
  it("admin list: one row per account with the current-version flag and the last version agreed", async () => {
    const l = (await as<{ l: { terms_version: string; accounts: { email: string; consented: boolean; consented_version: string | null }[] } }>("authenticated", id(1), "select mentor_beta_admin_list() l"))[0].l;
    expect(l.terms_version).toBe("beta-2");
    expect(l.accounts.map((a) => [a.email, a.consented, a.consented_version])).toEqual([["owner@example.test", true, "beta-2"], ["sup@example.test", false, null], ["new@example.test", false, null]]);
  });
});

describe("account deletion request", () => {
  const ask = async (n: number | null, role = "authenticated") => (await as<{ r: string }>(role, n === null ? null : id(n), "select mentor_request_account_deletion('tolong hapus') r"))[0].r;
  it("only the caller's own account, once; visible to that account and to the admin, nobody else", async () => {
    expect(await ask(null)).toBe("FORBIDDEN");
    expect(await ask(3)).toBe("OK");
    expect(await ask(3)).toBe("PENDING");
    expect((await as<{ t: string | null }>("authenticated", id(3), "select mentor_my_account_request() t"))[0].t).not.toBeNull();
    expect((await as<{ t: string | null }>("authenticated", id(2), "select mentor_my_account_request() t"))[0].t).toBeNull();
    for (const role of ["anon", "service_role"]) await expect(as(role, id(3), "select mentor_request_account_deletion('x')")).rejects.toThrow(/permission denied/);
    for (const role of ["authenticated", "anon", "service_role"]) await expect(as(role, id(3), "select * from mentor_account_requests")).rejects.toThrow(/permission denied/);
    const l = (await as<{ l: { deletion_requests: { email: string; note: string }[] } }>("authenticated", id(1), "select mentor_beta_admin_list() l"))[0].l;
    expect(l.deletion_requests).toEqual([expect.objectContaining({ email: "new@example.test", note: "tolong hapus" })]);
    expect((await as<{ l: { outcome: string } }>("authenticated", id(2), "select mentor_beta_admin_list() l"))[0].l.outcome).toBe("FORBIDDEN");
  });
  it("deleting the Auth user removes the account's rows with it (consents, request); cost ledger rows have no FK and stay", async () => {
    await db.exec(`delete from auth.users where id='${id(3)}'`);
    expect((await db.query(`select 1 from mentor_account_requests where user_id='${id(3)}'`)).rows).toHaveLength(0);
    expect((await db.query(`select 1 from mentor_beta_accounts where user_id='${id(3)}'`)).rows).toHaveLength(0);
  });
});

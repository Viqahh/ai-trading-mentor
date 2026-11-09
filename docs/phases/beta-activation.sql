-- D-97 invited beta: reviewed admin SQL for Production activation (docs/phases/BETA-A.md, "Paket aktivasi").
-- Not a migration and not run by any tool. Each block runs once, by hand, only after the owner's go for that step,
-- in one transaction, after the read-only checks above it. Nothing here touches existing ledger rows.

-- 0. Read-only preflight (run before each block): migration applied, no beta rows yet, the old path unchanged.
select version from supabase_migrations.schema_migrations where version = '20261108000001';
select (select count(*) from public.mentor_ai_scopes where prefix = 'BETA') beta_scope,
       (select count(*) from public.mentor_spend_ceiling) ceiling_rows,
       (select count(*) from public.mentor_beta_accounts) beta_accounts,
       public.mentor_month_spend() month_spend;

-- 1. Beta scope switched OFF, the monthly ceiling, and the two current accounts. No spending is possible yet:
--    the scope is disabled (and MENTOR_BETA_ACCESS is still off).
begin;
insert into public.mentor_ai_scopes (prefix, enabled, scope_http, scope_generations, flow_http, beta_ends_at)
  values ('BETA', false, 1, 1, '{}', null);                  -- no automatic expiry; kill switch = enabled
insert into public.mentor_spend_ceiling (month_cap_usd) values (5); -- USD5 per month, OpenAI + Brave, every scope
-- Any result other than OK raises, so the whole block (scope, ceiling, accounts) rolls back and COMMIT ends nothing.
do $$
declare r text;
begin
  r := public.mentor_beta_add_account('af9690ad-486a-4069-8163-40fb2a052447', 'owner');
  if r is distinct from 'OK' then raise exception 'beta activation block 1: owner = %', r; end if;
  r := public.mentor_beta_add_account('245dc373-7bf0-4b26-8124-70e8b8c8ebe1', 'supervisor');
  if r is distinct from 'OK' then raise exception 'beta activation block 1: supervisor = %', r; end if;
end $$;
commit;

-- 2. Each invited account, only after its e-mail is verified (NOT_VERIFIED / EXISTS / FULL raise and add nothing). At most 5.
-- do $$ declare r text; begin r := public.mentor_beta_add_account('<auth user id>', 'invite <n>');
--   if r is distinct from 'OK' then raise exception 'beta invite = %', r; end if; end $$;

-- 3. Switch on, together with MENTOR_BETA_ACCESS=on in a new deployment.
-- update public.mentor_ai_scopes set enabled = true where prefix = 'BETA';

-- Verification after each step (read-only).
select public.mentor_beta_state('af9690ad-486a-4069-8163-40fb2a052447') owner_state,
       public.mentor_beta_state('245dc373-7bf0-4b26-8124-70e8b8c8ebe1') supervisor_state;

-- Rollback, lightest first (each one statement):
-- update public.mentor_beta_accounts set status = 'paused' where user_id = '<id>';  -- one account
-- update public.mentor_ai_scopes set enabled = false where prefix = 'BETA';           -- every beta account
-- The ceiling row stays: it keeps binding every ledger insert, the old path included.

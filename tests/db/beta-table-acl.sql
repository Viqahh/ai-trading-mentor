-- Gate 4 prep: table ACL of the four beta tables on the local Supabase stack, with its real roles (postgres = non-superuser
-- owner, service_role = the app). One transaction, rolled back. Block 1 of docs/phases/beta-activation.sql is spliced in
-- at "-- BLOCK 1" by the runner:
--   { sed -n '1,/^-- BLOCK 1/p' tests/db/beta-table-acl.sql
--     sed -n '/^begin;/,/^commit;/{/^begin;/d;/^commit;/d;p;}' docs/phases/beta-activation.sql
--     sed -n '/^-- BLOCK 1/,$p' tests/db/beta-table-acl.sql; } | docker exec -i supabase_db_ai-trading-mentor psql -U postgres -v ON_ERROR_STOP=1 -tAq
\set owner '''af9690ad-486a-4069-8163-40fb2a052447'''
\set sup '''245dc373-7bf0-4b26-8124-70e8b8c8ebe1'''
begin;
select current_user = 'postgres' and not rolsuper as "postgres, not superuser" from pg_roles where rolname = current_user;
-- q must fail with permission denied, as the current role
create function pg_temp.denied(q text) returns text language plpgsql as $$
begin execute q; raise exception 'NOT DENIED for %: %', current_user, q;
exception when insufficient_privilege then return 'denied';
  when others then if sqlerrm like 'NOT DENIED%' then raise; end if;
    raise exception 'NOT DENIED for %: % (passed the privilege check, then: %)', current_user, q, sqlerrm; end $$;
create function pg_temp.is(got text, want text, what text) returns text language plpgsql as $$
begin if got is distinct from want then raise exception '%: got %, want %', what, got, want; end if; return what || ' = ' || got; end $$;
insert into auth.users (id, email_confirmed_at) values (:owner, now()), (:sup, now()) on conflict (id) do update set email_confirmed_at = now();
-- BLOCK 1
select pg_temp.is((select count(*)::text from public.mentor_beta_accounts where user_id in (:owner, :sup) and status = 'active'), '2', 'block 1 as postgres: accounts');
select pg_temp.is((select month_cap_usd::text from public.mentor_spend_ceiling), '5', 'block 1: ceiling');
select pg_temp.is((select enabled::text from public.mentor_ai_scopes where prefix = 'BETA'), 'false', 'block 1: BETA scope');

-- Fixture as postgres: scope on, ceiling just above this month's spend, one live PENDING turn of the owner.
update public.mentor_ai_scopes set enabled = true where prefix = 'BETA';
update public.mentor_spend_ceiling set month_cap_usd = public.mentor_month_spend() + 0.05;
insert into public.mentor_conversations (id, owner_id, state) values ('a0000000-0000-4000-8000-00000000000c', :owner, '{}');
insert into public.mentor_turns (id, conversation_id, owner_id, client_turn_id, request_hash, action, user_message, context_refs,
  base_state_version, preferences_revision, knowledge_version, prompt_version, response_schema_version, status, attempt_token, lease_expires_at)
  values ('a0000000-0000-4000-8000-00000000000d', 'a0000000-0000-4000-8000-00000000000c', :owner, gen_random_uuid(), 'h', 'ASK', 'q', '[]',
  0, 0, 'k', 'p', 1, 'PENDING', 'a0000000-0000-4000-8000-0000000000a1', now() + interval '45 seconds');
create function pg_temp.reserve(token uuid, http text, usd numeric) returns text language sql as $$
  select public.mentor_beta_reserve('af9690ad-486a-4069-8163-40fb2a052447', 'a0000000-0000-4000-8000-00000000000d', token, 'TEXT',
    gen_random_uuid(), http, 'openai', 'BETA-TEXT#1', 'gpt-6-luna', usd, usd,
    '{"TEXT":{"day":5,"month":5},"IMAGE":{"day":1,"month":1},"SEARCH":{"day":1,"month":1},"account_month_usd":1,"month_usd":1000000}', '{}') $$;

set role service_role;
select pg_temp.is(public.mentor_beta_consent(:owner, 'beta-2'), 'OK', 'service_role: consent (insert)');
select pg_temp.is(public.mentor_beta_consent(:owner, 'beta-2'), 'OK', 'service_role: consent again (on conflict)');
select pg_temp.is(pg_temp.reserve('a0000000-0000-4000-8000-0000000000a1', 'COUNT', 0), 'OK', 'service_role: new action, free COUNT (insert action)');
reset role;
update public.mentor_turns set attempt_token = 'a0000000-0000-4000-8000-0000000000a2' where id = 'a0000000-0000-4000-8000-00000000000d'; -- a retry attempt
set role service_role;
select pg_temp.is(pg_temp.reserve('a0000000-0000-4000-8000-0000000000a2', 'GENERATE', 0.01), 'OK', 'service_role: retry of the unconsumed action (update claimed_at)');
select pg_temp.is(pg_temp.reserve('a0000000-0000-4000-8000-0000000000a2', 'GENERATE', 0.01), 'OK', 'service_role: consumed action continues');
select pg_temp.is(pg_temp.reserve('a0000000-0000-4000-8000-0000000000a2', 'GENERATE', 0.04), 'CEILING', 'service_role: beta reserve past the ceiling');
select pg_temp.is((select count(*)::text from public.mentor_beta_actions where turn_id = 'a0000000-0000-4000-8000-00000000000d'), '1', 'service_role: one action row');
do $$ begin
  insert into public.mentor_ai_requests (id, http, unit, run_id, runner, model, reserved_usd, detail)
    values (gen_random_uuid(), 'GENERATE', 'X#1', 'r', 't', 'm', 0.04, '{}');
  raise exception 'trigger let a write past the ceiling through';
exception when sqlstate 'P0001' then
  if sqlerrm <> 'mentor_spend_ceiling' then raise; end if;
end $$;
select 'service_role: ceiling trigger refuses a direct ledger insert past the ceiling';

select pg_temp.denied(format('insert into public.mentor_beta_accounts (user_id) values (%L)', gen_random_uuid())) "service_role insert account";
select pg_temp.denied('update public.mentor_beta_accounts set status = ''paused''') "update account";
select pg_temp.denied('delete from public.mentor_beta_accounts') "delete account";
select pg_temp.denied('insert into public.mentor_spend_ceiling (id, month_cap_usd) values (false, 1)') "insert ceiling";
select pg_temp.denied('update public.mentor_spend_ceiling set month_cap_usd = 1000') "update ceiling";
select pg_temp.denied('update public.mentor_spend_ceiling set enabled = false') "disable ceiling";
select pg_temp.denied('delete from public.mentor_spend_ceiling') "delete ceiling";
select pg_temp.denied('truncate public.mentor_spend_ceiling') "truncate ceiling";
select pg_temp.denied(format('select public.mentor_beta_add_account(%L, %L)', gen_random_uuid(), 'x')) "add_account";
select pg_temp.denied('update public.mentor_beta_consents set consented_at = now()') "update consent";
select pg_temp.denied('delete from public.mentor_beta_consents') "delete consent";
select pg_temp.denied('update public.mentor_beta_actions set user_id = gen_random_uuid()') "update action user_id";
select pg_temp.denied('update public.mentor_beta_actions set kind = ''IMAGE''') "update action kind";
select pg_temp.denied('delete from public.mentor_beta_actions') "delete action";
select pg_temp.denied('truncate public.mentor_beta_actions') "truncate action";

set role anon;
select pg_temp.denied('select 1 from public.mentor_beta_accounts') "anon", pg_temp.denied('select 1 from public.mentor_spend_ceiling'),
  pg_temp.denied('select 1 from public.mentor_beta_consents'), pg_temp.denied('select 1 from public.mentor_beta_actions');
set role authenticated;
select pg_temp.denied('select 1 from public.mentor_beta_accounts') "authenticated", pg_temp.denied('select 1 from public.mentor_spend_ceiling'),
  pg_temp.denied('select 1 from public.mentor_beta_consents'), pg_temp.denied('select 1 from public.mentor_beta_actions'),
  pg_temp.denied('insert into public.mentor_beta_consents (user_id) values (gen_random_uuid())');
reset role;
-- postgres keeps admin writes
update public.mentor_spend_ceiling set month_cap_usd = 5;
update public.mentor_beta_accounts set status = 'paused' where user_id = :sup;
delete from public.mentor_beta_actions where turn_id = 'a0000000-0000-4000-8000-00000000000d';
select 'postgres: admin update/delete still allowed';
rollback;
select 'ALL PASS (rolled back)';

-- D-103 versioned beta terms and account-deletion requests.
-- Part 1, terms. Consent becomes insert-only history keyed by (account, terms version): agreeing to a new
-- version adds a row and keeps the old ones. The required version lives on the BETA scope; mentor_beta_state reports a
-- consent only for that version, so mentor_beta_reserve (unchanged) refuses every AI call with CONSENT until the account
-- agrees again. service_role keeps exactly its earlier rights (select + insert on consents; no update or delete).

alter table public.mentor_beta_consents add column if not exists terms_version text not null default 'beta-1';
alter table public.mentor_beta_consents drop constraint if exists mentor_beta_consents_pkey;
alter table public.mentor_beta_consents add primary key (user_id, terms_version);
alter table public.mentor_beta_consents alter column terms_version drop default;

-- Existing consent rows are to the pre-D-103 text ('beta-1'). The scope requires the version this release shows,
-- src/mentor/contracts/pilot.ts BETA_TERMS_VERSION 'beta-2' (the existing BETA row too): every account agrees again.
-- A later text change = a new migration that updates this default and the BETA row together with the constant.
alter table public.mentor_ai_scopes add column if not exists beta_terms_version text not null default 'beta-2';

create or replace function public.mentor_beta_state(p_user uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with month as (select date_trunc('month', now() at time zone 'utc') at time zone 'utc' m,
                        date_trunc('day', now() at time zone 'utc') at time zone 'utc' d),
  req as (select s.beta_terms_version v from public.mentor_ai_scopes s where s.prefix = 'BETA'),
  consumed as (
    select a.kind, a.claimed_at from public.mentor_beta_actions a
     where a.user_id = p_user and a.claimed_at >= (select m from month)
       and exists (select 1 from public.mentor_ai_requests r where r.action_id = a.id and r.http in ('GENERATE', 'SEARCH')))
  select jsonb_build_object(
    'member', exists (select 1 from public.mentor_beta_accounts b where b.user_id = p_user and b.status = 'active'),
    'consented_at', (select c.consented_at from public.mentor_beta_consents c where c.user_id = p_user and c.terms_version = (select v from req)),
    'terms_version', (select v from req),
    'consented_before', exists (select 1 from public.mentor_beta_consents c where c.user_id = p_user),
    'enabled', coalesce((select s.enabled and (s.beta_ends_at is null or s.beta_ends_at > now()) from public.mentor_ai_scopes s where s.prefix = 'BETA'), false),
    'ends_at', (select s.beta_ends_at from public.mentor_ai_scopes s where s.prefix = 'BETA'),
    'ceiling_usd', (select c.month_cap_usd from public.mentor_spend_ceiling c where c.id and c.enabled),
    'month_spend', public.mentor_month_spend(),
    'account_month_usd', (select coalesce(sum(coalesce(u.cost_usd, r.reserved_usd)), 0) from public.mentor_ai_requests r
       left join public.mentor_ai_usage u on u.request_id = r.id where r.owner_id = p_user and r.at >= (select m from month)),
    'actions', jsonb_build_object(
      'TEXT', jsonb_build_object('day', (select count(*) from consumed where kind = 'TEXT' and claimed_at >= (select d from month)), 'month', (select count(*) from consumed where kind = 'TEXT')),
      'IMAGE', jsonb_build_object('day', (select count(*) from consumed where kind = 'IMAGE' and claimed_at >= (select d from month)), 'month', (select count(*) from consumed where kind = 'IMAGE')),
      'SEARCH', jsonb_build_object('day', (select count(*) from consumed where kind = 'SEARCH' and claimed_at >= (select d from month)), 'month', (select count(*) from consumed where kind = 'SEARCH'))),
    'uncertain', (select count(*) from public.mentor_ai_requests r where r.owner_id = p_user
       and not exists (select 1 from public.mentor_ai_usage u where u.request_id = r.id)));
$$;

-- Consent of one active member to the version the server showed. A different version than the scope requires is STALE
-- (the page was older than the terms), so nobody agrees to text they did not see.
drop function if exists public.mentor_beta_consent(uuid);
create or replace function public.mentor_beta_consent(p_owner uuid, p_terms text) returns text
language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select 1 from public.mentor_beta_accounts where user_id = p_owner and status = 'active') then return 'MEMBER'; end if;
  if p_terms is distinct from (select s.beta_terms_version from public.mentor_ai_scopes s where s.prefix = 'BETA') then return 'STALE'; end if;
  insert into public.mentor_beta_consents (user_id, terms_version) values (p_owner, p_terms) on conflict do nothing;
  return 'OK';
end $$;
revoke execute on function public.mentor_beta_consent(uuid, text) from public, anon, authenticated;
grant execute on function public.mentor_beta_consent(uuid, text) to service_role;
revoke execute on function public.mentor_beta_state(uuid) from public, anon, authenticated;
grant execute on function public.mentor_beta_state(uuid) to service_role;


-- Part 2, deletion requests. A signed-in account asks for its own deletion (identity from auth.uid(), no parameter); the
-- operator deletes it manually (Supabase Auth → user; rows cascade). One open request per account. No role but the
-- definer functions can read or write the table.
create table if not exists public.mentor_account_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind = 'DELETE'),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create unique index if not exists mentor_account_requests_open on public.mentor_account_requests (user_id, kind);
alter table public.mentor_account_requests enable row level security;
revoke all on public.mentor_account_requests from public, anon, authenticated, service_role;

create or replace function public.mentor_request_account_deletion(p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then return 'FORBIDDEN'; end if;
  insert into public.mentor_account_requests (user_id, kind, note) values (me, 'DELETE', left(coalesce(p_note, ''), 500))
    on conflict (user_id, kind) do nothing;
  return case when found then 'OK' else 'PENDING' end;
end $$;

create or replace function public.mentor_my_account_request() returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
begin
  return (select r.created_at from public.mentor_account_requests r where r.user_id = auth.uid() and r.kind = 'DELETE');
end $$;
revoke execute on function public.mentor_request_account_deletion(text), public.mentor_my_account_request() from public, anon, service_role;
grant execute on function public.mentor_request_account_deletion(text), public.mentor_my_account_request() to authenticated;

-- Admin list: one row per account; "consented" means the current version, plus the latest version agreed.
create or replace function public.mentor_beta_admin_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p_admin uuid := auth.uid(); v text := (select s.beta_terms_version from public.mentor_ai_scopes s where s.prefix = 'BETA');
begin
  if p_admin is null or not exists (select 1 from public.mentor_beta_admins where user_id = p_admin) then return jsonb_build_object('outcome', 'FORBIDDEN'); end if;
  return jsonb_build_object('outcome', 'OK', 'cap', 7, 'terms_version', v,
    'active', (select count(*) from public.mentor_beta_accounts where status = 'active'),
    'accounts', coalesce((select jsonb_agg(jsonb_build_object('user_id', b.user_id, 'email', u.email, 'status', b.status, 'added_at', b.added_at,
        'consented', exists (select 1 from public.mentor_beta_consents c where c.user_id = b.user_id and c.terms_version = v),
        'consented_version', (select c.terms_version from public.mentor_beta_consents c where c.user_id = b.user_id order by c.consented_at desc limit 1)) order by b.added_at)
      from public.mentor_beta_accounts b join auth.users u on u.id = b.user_id), '[]'::jsonb),
    'deletion_requests', coalesce((select jsonb_agg(jsonb_build_object('email', u.email, 'requested_at', r.created_at, 'note', r.note) order by r.created_at)
      from public.mentor_account_requests r join auth.users u on u.id = r.user_id), '[]'::jsonb));
end $$;

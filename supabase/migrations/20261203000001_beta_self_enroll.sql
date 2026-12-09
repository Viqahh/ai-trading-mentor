-- D-103 Luna AI beta: verified accounts take a beta slot themselves (max 7 active, shared with admin ADD/RESUME).
-- Additive only. Off by default: nothing changes until the owner sets mentor_ai_scopes.beta_self_enroll = true for 'BETA'.
-- The caller is auth.uid() of the user's own JWT (same pattern as the admin RPCs); no identity parameter, execute for
-- `authenticated` only, so neither the anon key nor the service-role key can enrol anyone. service_role gains nothing.

alter table public.mentor_ai_scopes add column if not exists beta_self_enroll boolean not null default false;

-- OK = slot taken now; ACTIVE / PAUSED = existing row, never changed here (a paused account is not reactivated);
-- FULL = 7 active; CLOSED = beta off, ended or self-enrolment off; NOT_VERIFIED = e-mail not confirmed; FORBIDDEN = no JWT.
-- The advisory lock is the one admin ADD/RESUME take, so concurrent sign-ins and admin actions cannot exceed 7.
create or replace function public.mentor_beta_self_enroll() returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); st text;
begin
  if me is null then return 'FORBIDDEN'; end if;
  if not coalesce((select s.enabled and s.beta_self_enroll and (s.beta_ends_at is null or s.beta_ends_at > now())
                     from public.mentor_ai_scopes s where s.prefix = 'BETA'), false) then return 'CLOSED'; end if;
  if not exists (select 1 from auth.users where id = me and email_confirmed_at is not null) then return 'NOT_VERIFIED'; end if;
  perform pg_advisory_xact_lock(hashtext('mentor_beta_accounts'));
  select status into st from public.mentor_beta_accounts where user_id = me;
  if st is not null then return upper(st); end if;
  if (select count(*) from public.mentor_beta_accounts where status = 'active') >= 7 then return 'FULL'; end if;
  insert into public.mentor_beta_accounts (user_id, note) values (me, 'self-signup');
  return 'OK';
end $$;

revoke execute on function public.mentor_beta_self_enroll() from public, anon, service_role;
grant execute on function public.mentor_beta_self_enroll() to authenticated;

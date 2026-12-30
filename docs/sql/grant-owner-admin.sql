-- Luna AI: give the owner account access to /admin (D-99 mechanism, second gate).
-- Gate 1 (already done): Vercel env MENTOR_BETA_ADMIN_IDS = owner UUID (Production).
-- Gate 2 (this script): a row in public.mentor_beta_admins. Only the owner runs it, in Supabase Dashboard → SQL Editor
-- of project mpimwcjehdbgzlpbwgbo. Idempotent; adds exactly one row (the beta account noted 'owner'); no other rights change.
begin;

do $$
declare n int;
begin
  select count(*) into n from public.mentor_beta_accounts where note = 'owner' and status = 'active';
  if n <> 1 then raise exception 'expected exactly one active owner account, found %', n; end if;
end $$;

insert into public.mentor_beta_admins (user_id)
select user_id from public.mentor_beta_accounts where note = 'owner' and status = 'active'
on conflict (user_id) do nothing;

-- Check: exactly one admin, and it is the owner account.
select count(*) as admins,
       bool_and(a.user_id = o.user_id) as is_owner
from public.mentor_beta_admins a
cross join (select user_id from public.mentor_beta_accounts where note = 'owner') o;

commit;

-- After running: sign in as the owner on https://ai-trading-mentor-production.vercel.app/admin/beta
-- (no redeploy needed; the env gate is already deployed). Remove access: delete from public.mentor_beta_admins where user_id = '<uuid>';

-- TA6 M1 (docs/phases/TA6-M1.md): per-path rate limits and turn concurrency. Additive: two tables, three functions, one trigger.
-- One Postgres serves every Preview deployment of this project, so both limits are shared across deployments and survive a
-- redeploy (nothing is kept in function memory).

-- Fixed-window counters. key = "<scope>:<route>:<id>" (user uuid, sha256 of the trusted client IP, or "all"); never a raw IP.
create table public.mentor_rate_counters (
  key text not null,
  window_start timestamptz not null,
  n int not null,
  primary key (key, window_start)
);
alter table public.mentor_rate_counters enable row level security;
revoke all on public.mentor_rate_counters from public, anon, authenticated;
grant select, insert, update, delete on public.mentor_rate_counters to service_role;

-- Counts one request against every rule; the row upsert locks per key, so parallel hits never exceed a limit unseen.
-- A refused request is counted too (a hammering client stays limited). p_rules = [{key, window_s, max}].
create function public.mentor_rate_hit(p_rules jsonb) returns jsonb language plpgsql as $$
declare
  r jsonb;
  w int;
  start timestamptz;
  cnt int;
  wait int := 0;
begin
  for r in select * from jsonb_array_elements(p_rules) loop
    w := (r->>'window_s')::int;
    start := to_timestamp(floor(extract(epoch from now()) / w) * w);
    insert into public.mentor_rate_counters as c (key, window_start, n) values (r->>'key', start, 1)
      on conflict (key, window_start) do update set n = c.n + 1
      returning n into cnt;
    if cnt > (r->>'max')::int then
      wait := greatest(wait, ceil(extract(epoch from (start + make_interval(secs => w) - now())))::int);
    end if;
  end loop;
  return case when wait > 0 then jsonb_build_object('outcome', 'RATE_LIMITED', 'retry_after', greatest(wait, 1))
    else jsonb_build_object('outcome', 'OK') end;
end $$;

-- Bounded store: windows are at most one hour; anything older than two hours is garbage (IP hashes included).
create function public.mentor_rate_cleanup() returns int language sql as $$
  with d as (delete from public.mentor_rate_counters where window_start < now() - interval '2 hours' returning 1) select count(*)::int from d;
$$;

-- Turn slots: at most max_user live PENDING turns per user across conversations, max_global per project. Enforced when a
-- turn becomes PENDING (first claim or retry), inside the claim's transaction: a refusal rolls the whole claim back
-- (no turn, no quota, no provider call). Expired leases do not hold a slot; finishing (COMPLETED/FAILED) frees it.
create table public.mentor_turn_limits (
  id boolean primary key default true check (id),
  max_user int not null check (max_user > 0),
  max_global int not null check (max_global > 0)
);
insert into public.mentor_turn_limits values (true, 2, 10);
alter table public.mentor_turn_limits enable row level security;
revoke all on public.mentor_turn_limits from public, anon, authenticated;
grant select, update on public.mentor_turn_limits to service_role;

create function public.mentor_turn_slot() returns trigger language plpgsql as $$
declare
  lim public.mentor_turn_limits;
begin
  if new.status <> 'PENDING' or (tg_op = 'UPDATE' and old.status = 'PENDING' and old.attempt_token is not distinct from new.attempt_token) then
    return new;
  end if;
  -- ponytail: one project-wide lock serialises slot checks (short, no I/O); per-user locks if claim throughput ever matters.
  perform pg_advisory_xact_lock(hashtextextended('mentor_turn_slot', 0));
  select * into lim from public.mentor_turn_limits;
  if (select count(*) from public.mentor_turns t where t.owner_id = new.owner_id and t.id <> new.id
        and t.status = 'PENDING' and t.lease_expires_at > now()) >= lim.max_user then
    raise exception 'MENTOR_SLOT_USER';
  end if;
  if (select count(*) from public.mentor_turns t where t.id <> new.id and t.status = 'PENDING' and t.lease_expires_at > now()) >= lim.max_global then
    raise exception 'MENTOR_SLOT_GLOBAL';
  end if;
  return new;
end $$;
create trigger mentor_turn_slot before insert or update of status, attempt_token on public.mentor_turns
  for each row execute function public.mentor_turn_slot();

revoke execute on function public.mentor_rate_hit, public.mentor_rate_cleanup, public.mentor_turn_slot from public, anon, authenticated;
grant execute on function public.mentor_rate_hit, public.mentor_rate_cleanup to service_role;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    execute $q$select cron.schedule('mentor-rate-cleanup', '43 * * * *', 'select public.mentor_rate_cleanup()')$q$;
  end if;
end $$;

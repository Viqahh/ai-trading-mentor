-- TA6 M1 review F1 (Codex, 9095e42): a request refused by a narrow rule (user/IP) still incremented the broader rules (IP,
-- global), so one account's refused retries used up the shared global admission and blocked unrelated users.
-- Rules are evaluated in the given order (narrow → broad) as gates: the first rule over its limit refuses; it keeps its own
-- count (the refused client stays limited at that scope), the narrower rules already counted for this request are undone,
-- and broader rules are never touched. Row locks are taken in the same key order by every caller (no deadlock) and held
-- until the end of the RPC's transaction, so parallel requests cannot pass a limit unseen. Same signature as before.
create or replace function public.mentor_rate_hit(p_rules jsonb) returns jsonb language plpgsql as $$
declare
  r jsonb;
  w int;
  start timestamptz;
  cnt int;
  counted jsonb := '[]'::jsonb;
  c jsonb;
begin
  for r in select * from jsonb_array_elements(p_rules) loop
    w := (r->>'window_s')::int;
    start := to_timestamp(floor(extract(epoch from now()) / w) * w);
    insert into public.mentor_rate_counters as k (key, window_start, n) values (r->>'key', start, 1)
      on conflict (key, window_start) do update set n = k.n + 1
      returning n into cnt;
    if cnt > (r->>'max')::int then
      for c in select * from jsonb_array_elements(counted) loop
        update public.mentor_rate_counters set n = n - 1 where key = c->>'key' and window_start = (c->>'start')::timestamptz;
      end loop;
      return jsonb_build_object('outcome', 'RATE_LIMITED', 'scope', split_part(r->>'key', ':', 1),
        'retry_after', greatest(1, ceil(extract(epoch from (start + make_interval(secs => w) - now())))::int));
    end if;
    counted := counted || jsonb_build_array(jsonb_build_object('key', r->>'key', 'start', start));
  end loop;
  return jsonb_build_object('outcome', 'OK');
end $$;
revoke execute on function public.mentor_rate_hit from public, anon, authenticated;
grant execute on function public.mentor_rate_hit to service_role;

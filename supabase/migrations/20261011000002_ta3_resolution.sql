-- TA3 §4.6 metadata resolution: rows are written by the current attempt of the RESOLVE turn, before the tutor runs,
-- with the same fence as mentor_save_observation (PENDING + attempt_token + live lease + snapshot). Values are
-- derived from the immutable snapshot/observation, so a retry re-inserting is a no-op (unique turn_id, field).
-- A resolution is effective for later turns only once its RESOLVE turn is COMPLETED.
create function public.mentor_save_resolution(
  p_owner uuid, p_turn uuid, p_attempt_token uuid, p_snapshot uuid, p_observation uuid, p_rows jsonb
) returns jsonb language plpgsql as $$
declare
  conv_id uuid;
  t public.mentor_turns;
  a public.mentor_attachments;
begin
  select conversation_id into conv_id from public.mentor_turns where id = p_turn and owner_id = p_owner;
  if not found then return jsonb_build_object('outcome', 'STALE_ATTEMPT'); end if;
  perform 1 from public.mentor_conversations where id = conv_id for update;
  select * into t from public.mentor_turns where id = p_turn for update;
  if t.status <> 'PENDING' or t.attempt_token is distinct from p_attempt_token or t.snapshot_id is distinct from p_snapshot
     or t.lease_expires_at is null or t.lease_expires_at <= now() or t.action <> 'RESOLVE_IMAGE_METADATA' then
    return jsonb_build_object('outcome', 'STALE_ATTEMPT');
  end if;
  select * into a from public.mentor_attachments where id = p_snapshot and owner_id = p_owner for update;
  if not found or a.status <> 'SENT' or a.bytes is null or a.expires_at <= now() then
    return jsonb_build_object('outcome', 'CONTEXT_UNAVAILABLE');
  end if;
  if not exists (select 1 from public.mentor_image_observations where id = p_observation and snapshot_id = p_snapshot and owner_id = p_owner) then
    return jsonb_build_object('outcome', 'CONTEXT_CHANGED');
  end if;
  insert into public.mentor_image_resolutions (owner_id, snapshot_id, observation_id, turn_id, field, choice, value)
  select p_owner, p_snapshot, p_observation, p_turn, r->>'field', r->>'choice', r->>'value' from jsonb_array_elements(p_rows) r
  on conflict (turn_id, field) do nothing;
  return jsonb_build_object('outcome', 'OK', 'rows',
    (select coalesce(jsonb_agg(to_jsonb(x) order by x.field), '[]') from public.mentor_image_resolutions x where x.turn_id = p_turn));
end $$;

revoke execute on function public.mentor_save_resolution from public, anon, authenticated;
grant execute on function public.mentor_save_resolution to service_role;

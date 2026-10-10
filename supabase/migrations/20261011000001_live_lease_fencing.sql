-- A worker whose lease has expired loses write authority even before the next claim recovers the turn:
-- finish and observation save require a live lease in addition to PENDING + current attempt_token.
-- Same functions as 20261004000001 (finish) and 20261010000001 (save_observation) plus the lease check.
create or replace function public.mentor_finish_turn(
  p_owner uuid, p_turn uuid, p_attempt_token uuid, p_status text,
  p_envelope jsonb, p_state jsonb, p_error jsonb,
  p_model_used text, p_fallback_reason text, p_calls jsonb
) returns jsonb language plpgsql as $$
declare
  conv_id uuid;
  conv public.mentor_conversations;
  t public.mentor_turns;
  new_version int;
begin
  select conversation_id into conv_id from public.mentor_turns where id = p_turn and owner_id = p_owner;
  if not found then return jsonb_build_object('outcome', 'NOT_FOUND'); end if;
  select * into conv from public.mentor_conversations where id = conv_id for update; -- same lock order as claim
  select * into t from public.mentor_turns where id = p_turn for update;
  if t.status <> 'PENDING' or t.attempt_token is distinct from p_attempt_token
     or t.lease_expires_at is null or t.lease_expires_at <= now() then
    return jsonb_build_object('outcome', 'STALE_ATTEMPT');
  end if;

  if p_status = 'FAILED' then
    update public.mentor_turns
       set status = 'FAILED', error = p_error, attempt_token = null, lease_expires_at = null,
           model_used = p_model_used, fallback_used = p_fallback_reason is not null, fallback_reason = p_fallback_reason,
           provider_calls = provider_calls || p_calls
     where id = p_turn;
    return jsonb_build_object('outcome', 'OK');
  end if;

  if conv.state_version <> t.base_state_version then
    update public.mentor_turns
       set status = 'FAILED', attempt_token = null, lease_expires_at = null, provider_calls = provider_calls || p_calls,
           error = jsonb_build_object('code', 'STATE_CONFLICT', 'message', 'State berubah selama attempt.', 'retryable', false)
     where id = p_turn;
    return jsonb_build_object('outcome', 'STATE_CONFLICT');
  end if;

  new_version := conv.state_version + 1;
  update public.mentor_conversations set state = p_state, state_version = new_version, updated_at = now() where id = conv_id;
  update public.mentor_turns
     set status = p_status, envelope = p_envelope || jsonb_build_object('state_version', new_version),
         error = null, attempt_token = null, lease_expires_at = null, completed_at = now(),
         model_used = p_model_used, fallback_used = p_fallback_reason is not null, fallback_reason = p_fallback_reason,
         provider_calls = provider_calls || p_calls
   where id = p_turn;
  return jsonb_build_object('outcome', 'OK', 'state_version', new_version);
end $$;

create or replace function public.mentor_save_observation(
  p_owner uuid, p_turn uuid, p_attempt_token uuid, p_snapshot uuid, p_identity jsonb, p_payload jsonb
) returns jsonb language plpgsql as $$
declare
  conv_id uuid;
  t public.mentor_turns;
  a public.mentor_attachments;
  o public.mentor_image_observations;
begin
  select conversation_id into conv_id from public.mentor_turns where id = p_turn and owner_id = p_owner;
  if not found then return jsonb_build_object('outcome', 'STALE_ATTEMPT'); end if;
  perform 1 from public.mentor_conversations where id = conv_id for update;
  select * into t from public.mentor_turns where id = p_turn for update;
  if t.status <> 'PENDING' or t.attempt_token is distinct from p_attempt_token or t.snapshot_id is distinct from p_snapshot
     or t.lease_expires_at is null or t.lease_expires_at <= now() then
    return jsonb_build_object('outcome', 'STALE_ATTEMPT');
  end if;
  if t.observer_config is distinct from (p_identity - 'model_resolved') then
    return jsonb_build_object('outcome', 'VERSION_CHANGED');
  end if;
  if p_identity->>'model_resolved' is distinct from p_identity->>'model_requested' then
    return jsonb_build_object('outcome', 'MODEL_MISMATCH');
  end if;
  select * into a from public.mentor_attachments where id = p_snapshot and owner_id = p_owner for update;
  if not found or a.status <> 'SENT' or a.bytes is null or a.expires_at <= now() then
    return jsonb_build_object('outcome', 'CONTEXT_UNAVAILABLE');
  end if;
  insert into public.mentor_image_observations (owner_id, snapshot_id, image_sha256, observer_version, observation_schema_version,
    model_requested, model_resolved, turn_id, payload)
  values (p_owner, p_snapshot, a.sha256, p_identity->>'observer_version', (p_identity->>'observation_schema_version')::int,
    p_identity->>'model_requested', p_identity->>'model_resolved', p_turn, p_payload)
  on conflict (snapshot_id, image_sha256, observer_version, observation_schema_version, model_requested) do nothing;
  select * into o from public.mentor_image_observations
   where snapshot_id = p_snapshot and image_sha256 = a.sha256 and observer_version = p_identity->>'observer_version'
     and observation_schema_version = (p_identity->>'observation_schema_version')::int and model_requested = p_identity->>'model_requested';
  return jsonb_build_object('outcome', 'OK', 'observation', to_jsonb(o));
end $$;

-- create or replace keeps grants, but re-assert them explicitly.
revoke execute on function public.mentor_finish_turn, public.mentor_save_observation from public, anon, authenticated;
grant execute on function public.mentor_finish_turn, public.mentor_save_observation to service_role;

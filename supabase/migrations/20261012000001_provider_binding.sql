-- D-61 provider binding (OpenAI migration). A turn's output depends on the provider/model/config, not only on the
-- prompt/knowledge/schema versions: the provider identity is stored with the first claim and a retry under another one is
-- refused (VERSION_CHANGED). Older turns keep null, so a failed Gemini-era turn is never re-run on OpenAI.
-- Image observations are cached per provider as well: rows from before this migration get provider 'legacy' and are never
-- compatible with 'openai' or 'test-double'. Additive; no data rewritten except the new column's backfill value.
alter table public.mentor_turns add column provider_config jsonb;

alter table public.mentor_image_observations add column provider text not null default 'legacy';
alter table public.mentor_image_observations alter column provider drop default;
alter table public.mentor_image_observations drop constraint mentor_image_observations_snapshot_id_image_sha256_observer_key;
alter table public.mentor_image_observations add constraint mentor_image_observations_identity_key
  unique (snapshot_id, image_sha256, observer_version, observation_schema_version, provider, model_requested);

-- Same function as 20261011000003 plus p_provider (compared on retry, stored on insert).
drop function public.mentor_claim_turn(uuid, uuid, uuid, text, text, text, jsonb, int, int, text, text, int, boolean, int, int, jsonb, jsonb);
create function public.mentor_claim_turn(
  p_owner uuid, p_conversation uuid, p_client_turn_id uuid, p_request_hash text,
  p_action text, p_message text, p_context_refs jsonb,
  p_expected_state_version int, p_preferences_revision int,
  p_knowledge_version text, p_prompt_version text, p_schema_version int,
  p_needs_provider boolean, p_daily_limit int, p_lease_seconds int, p_image jsonb default null,
  p_request jsonb default null, p_provider jsonb default null
) returns jsonb language plpgsql as $$
declare
  conv public.mentor_conversations;
  t public.mentor_turns;
  latest int;
  ctx jsonb;
  snap public.mentor_snapshots;
  bound jsonb;
  sid uuid;
  img uuid := (p_image->>'attachment_id')::uuid;
  a public.mentor_attachments;
  first_send boolean := false;
  payload jsonb;
begin
  select * into conv from public.mentor_conversations where id = p_conversation and owner_id = p_owner for update;
  if not found then return jsonb_build_object('outcome', 'NOT_FOUND'); end if;

  update public.mentor_turns
     set status = 'FAILED', attempt_token = null, lease_expires_at = null,
         error = jsonb_build_object('code', 'PROVIDER_TIMEOUT', 'message', 'Attempt kedaluwarsa.', 'retryable', true)
   where conversation_id = p_conversation and status = 'PENDING' and lease_expires_at < now();

  select * into t from public.mentor_turns where conversation_id = p_conversation and client_turn_id = p_client_turn_id for update;
  if found then
    if t.request_hash <> p_request_hash then return jsonb_build_object('outcome', 'IDEMPOTENCY_CONFLICT'); end if;
    if t.status in ('COMPLETED', 'NEEDS_CONTEXT', 'OUT_OF_SCOPE') then
      return jsonb_build_object('outcome', 'REPLAY', 'turn', to_jsonb(t));
    end if;
    if t.status = 'PENDING' then return jsonb_build_object('outcome', 'TURN_ACTIVE'); end if;
    if not coalesce((t.error ->> 'retryable')::boolean, false) or t.attempt_count >= 2 then
      return jsonb_build_object('outcome', 'NOT_RETRYABLE');
    end if;
    if conv.state_version <> t.base_state_version then return jsonb_build_object('outcome', 'STALE'); end if;
    if t.knowledge_version <> p_knowledge_version or t.prompt_version <> p_prompt_version
       or t.response_schema_version <> p_schema_version
       or t.observer_config is distinct from p_image->'observer'
       or t.provider_config is distinct from p_provider then
      return jsonb_build_object('outcome', 'VERSION_CHANGED');
    end if;
    if t.action <> p_action or t.user_message <> p_message then return jsonb_build_object('outcome', 'IDEMPOTENCY_CONFLICT'); end if;

    if img is null then
      if t.context_refs is distinct from p_context_refs then return jsonb_build_object('outcome', 'IDEMPOTENCY_CONFLICT'); end if;
      ctx := p_context_refs->0;
      if ctx->>'source_type' = 'PLATFORM_DATA' then
        select * into snap from public.mentor_snapshots where id=(ctx->>'snapshot_id')::uuid and conversation_id=p_conversation and owner_id=p_owner;
        if not found then return jsonb_build_object('outcome','NOT_FOUND'); end if;
        if ctx is distinct from snap.payload->'context' then return jsonb_build_object('outcome','CONTEXT_UNAVAILABLE'); end if;
      end if;
    else
      if t.snapshot_id is distinct from img then return jsonb_build_object('outcome', 'IDEMPOTENCY_CONFLICT'); end if;
      select * into a from public.mentor_attachments where id = img for update;
      if not found or a.owner_id <> p_owner or a.conversation_id <> p_conversation or a.status <> 'SENT'
         or a.bytes is null or a.expires_at <= now() then
        return jsonb_build_object('outcome', 'CONTEXT_UNAVAILABLE');
      end if;
      select * into snap from public.mentor_snapshots where id = img and conversation_id = p_conversation and owner_id = p_owner;
      if not found or t.context_refs->0 is distinct from snap.payload->'context' then
        return jsonb_build_object('outcome', 'CONTEXT_UNAVAILABLE');
      end if;
      ctx := snap.payload->'context';
    end if;
    bound := case when p_action='RESUME_GUIDE' then conv.state->'suspended_pending'->'context_binding'
      when p_action in ('ASK','EXPLAIN_DIRECTLY') then conv.state->'pending'->'context_binding' else null end;
    if bound is not null and bound <> 'null'::jsonb and
       (bound->>'snapshot_id' is distinct from ctx->>'snapshot_id' or bound->>'context_id' is distinct from ctx->>'context_id') then
      return jsonb_build_object('outcome','CONTEXT_CHANGED');
    end if;
    if exists (select 1 from public.mentor_turns where conversation_id = p_conversation and status = 'PENDING') then
      return jsonb_build_object('outcome', 'TURN_ACTIVE');
    end if;
    update public.mentor_turns
       set status = 'PENDING', attempt_count = attempt_count + 1, attempt_token = gen_random_uuid(),
           lease_expires_at = now() + make_interval(secs => p_lease_seconds), error = null
     where id = t.id returning * into t;
    return jsonb_build_object('outcome', 'CLAIMED', 'turn', to_jsonb(t), 'state', conv.state, 'state_version', conv.state_version);
  end if;

  if exists (select 1 from public.mentor_turns where conversation_id = p_conversation and status = 'PENDING') then
    return jsonb_build_object('outcome', 'TURN_ACTIVE');
  end if;
  select coalesce(max(revision), 0) into latest from public.mentor_preference_revisions where user_id = p_owner;
  if p_preferences_revision <> latest then
    return jsonb_build_object('outcome', 'PREFERENCES_CONFLICT', 'latest', latest);
  end if;
  if conv.state_version <> p_expected_state_version then
    return jsonb_build_object('outcome', 'STATE_CONFLICT', 'state_version', conv.state_version);
  end if;

  sid := null;
  if img is null then
    ctx := p_context_refs->0;
    if ctx->>'source_type' = 'PLATFORM_DATA' then
      select * into snap from public.mentor_snapshots where id=(ctx->>'snapshot_id')::uuid and conversation_id=p_conversation and owner_id=p_owner;
      if not found then return jsonb_build_object('outcome','NOT_FOUND'); end if;
      if ctx is distinct from snap.payload->'context' then return jsonb_build_object('outcome','CONTEXT_UNAVAILABLE'); end if;
      sid := snap.id;
    end if;
  else
    -- snapshot_id = attachment_id is known before the first Send, so binding is checked before touching the attachment.
    ctx := jsonb_build_object('snapshot_id', img::text, 'context_id', 'ctx_img_' || left(img::text, 8));
  end if;
  bound := case when p_action='RESUME_GUIDE' then conv.state->'suspended_pending'->'context_binding'
    when p_action in ('ASK','EXPLAIN_DIRECTLY') then conv.state->'pending'->'context_binding' else null end;
  if bound is not null and bound <> 'null'::jsonb and
     (bound->>'snapshot_id' is distinct from ctx->>'snapshot_id' or bound->>'context_id' is distinct from ctx->>'context_id') then
    return jsonb_build_object('outcome','CONTEXT_CHANGED');
  end if;

  if img is not null then
    select * into a from public.mentor_attachments where id = img for update;
    if not found or a.owner_id <> p_owner or a.conversation_id <> p_conversation then
      return jsonb_build_object('outcome', 'NOT_FOUND');
    end if;
    if a.status = 'DRAFT' and a.expires_at > now() then
      first_send := true;
    elsif a.status = 'SENT' and a.bytes is not null and a.expires_at > now() then
      select * into snap from public.mentor_snapshots where id = img and conversation_id = p_conversation and owner_id = p_owner;
      if not found then return jsonb_build_object('outcome', 'CONTEXT_UNAVAILABLE'); end if;
      ctx := snap.payload->'context';
    else
      return jsonb_build_object('outcome', 'CONTEXT_UNAVAILABLE');
    end if;
    sid := img;
  end if;

  if p_needs_provider then
    insert into public.mentor_usage_daily as u (user_id, day, turns, images)
      values (p_owner, current_date, 1, case when img is null then 0 else 1 end)
      on conflict (user_id, day) do update set turns = u.turns + 1, images = u.images + case when img is null then 0 else 1 end
      where u.turns < p_daily_limit and (img is null or u.images < (p_image->>'daily_image_limit')::int);
    if not found then return jsonb_build_object('outcome', 'RATE_LIMITED'); end if;
  end if;

  -- All checks passed: only now does the first Send freeze the snapshot and mark the attachment SENT.
  if first_send then
    payload := jsonb_build_object(
      'context', jsonb_build_object(
        'context_id', 'ctx_img_' || left(img::text, 8), 'snapshot_id', img::text, 'source_type', 'UPLOADED_IMAGE',
        'symbol', null, 'timeframe', null,
        'captured_at', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'market_time', null, 'timezone', null, 'data_status', 'UNKNOWN'),
      'fixture_id', 'upload:' || img::text, 'fixture_hash', a.sha256,
      'attachment_id', img::text, 'mime', a.mime, 'width', a.width, 'height', a.height,
      'user_claimed', coalesce(p_image->'user_claimed', jsonb_build_object('symbol', null, 'timeframe', null)));
    insert into public.mentor_snapshots (id, owner_id, conversation_id, context_id, fixture_id, fixture_hash, payload)
      values (img, p_owner, p_conversation, payload->'context'->>'context_id', 'upload:' || img::text, a.sha256, payload);
    update public.mentor_attachments set status = 'SENT', sent_at = now(), expires_at = now() + interval '30 days' where id = img;
    ctx := payload->'context';
  end if;

  insert into public.mentor_turns (
    conversation_id, owner_id, client_turn_id, request_hash, action, user_message, context_refs, snapshot_id,
    base_state_version, preferences_revision, knowledge_version, prompt_version, response_schema_version,
    status, attempt_token, lease_expires_at, observer_config, request_input, provider_config
  ) values (
    p_conversation, p_owner, p_client_turn_id, p_request_hash, p_action, p_message,
    case when img is null then p_context_refs else jsonb_build_array(ctx) end, sid,
    conv.state_version, p_preferences_revision, p_knowledge_version, p_prompt_version, p_schema_version,
    'PENDING', gen_random_uuid(), now() + make_interval(secs => p_lease_seconds), p_image->'observer', p_request, p_provider
  ) returning * into t;
  return jsonb_build_object('outcome', 'CLAIMED', 'turn', to_jsonb(t), 'state', conv.state, 'state_version', conv.state_version);
end $$;

revoke execute on function public.mentor_claim_turn from public, anon, authenticated;
grant execute on function public.mentor_claim_turn to service_role;

-- Same function as 20261011000001 plus the provider column (from the fenced identity, which equals the turn's observer_config).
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
  if p_identity->>'provider' is null then return jsonb_build_object('outcome', 'VERSION_CHANGED'); end if;
  insert into public.mentor_image_observations (owner_id, snapshot_id, image_sha256, observer_version, observation_schema_version,
    provider, model_requested, model_resolved, turn_id, payload)
  values (p_owner, p_snapshot, a.sha256, p_identity->>'observer_version', (p_identity->>'observation_schema_version')::int,
    p_identity->>'provider', p_identity->>'model_requested', p_identity->>'model_resolved', p_turn, p_payload)
  on conflict (snapshot_id, image_sha256, observer_version, observation_schema_version, provider, model_requested) do nothing;
  select * into o from public.mentor_image_observations
   where snapshot_id = p_snapshot and image_sha256 = a.sha256 and observer_version = p_identity->>'observer_version'
     and observation_schema_version = (p_identity->>'observation_schema_version')::int
     and provider = p_identity->>'provider' and model_requested = p_identity->>'model_requested';
  return jsonb_build_object('outcome', 'OK', 'observation', to_jsonb(o));
end $$;

revoke execute on function public.mentor_save_observation from public, anon, authenticated;
grant execute on function public.mentor_save_observation to service_role;

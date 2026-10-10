-- TA3 part 1 (additive): uploaded images, image snapshots, observations/resolutions, image quota.
-- Lock order everywhere: conversation → turn → attachment → snapshot; mentor_put_draft adds one global
-- advisory lock after the conversation lock. No transaction stays open while a provider runs.

create table public.mentor_attachments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  conversation_id uuid not null,
  status text not null check (status in ('DRAFT', 'SENT', 'EXPIRED', 'DELETED')),
  mime text not null check (mime in ('image/png', 'image/jpeg', 'image/webp')),
  bytes bytea,
  byte_size int not null check (byte_size between 1 and 5242880),
  width int not null check (width between 1 and 4096),
  height int not null check (height between 1 and 4096),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  sent_at timestamptz,
  foreign key (conversation_id, owner_id) references public.mentor_conversations (id, owner_id) on delete cascade,
  check (width * height <= 16777216),
  check ((bytes is null) = (status in ('EXPIRED', 'DELETED'))),
  check (bytes is null or octet_length(bytes) = byte_size)
);
create unique index mentor_one_draft on public.mentor_attachments (conversation_id) where status = 'DRAFT';
create index on public.mentor_attachments (owner_id) where bytes is not null;
create index on public.mentor_attachments (expires_at) where status in ('DRAFT', 'SENT');

create function public.mentor_no_update() returns trigger language plpgsql as $$
begin raise exception '% rows are immutable', tg_table_name; end $$;

create table public.mentor_image_observations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  snapshot_id uuid not null references public.mentor_snapshots (id) on delete cascade,
  image_sha256 text not null,
  observer_version text not null,
  observation_schema_version int not null,
  model_requested text not null,
  model_resolved text not null check (model_resolved = model_requested), -- MODEL_MISMATCH guard (D-55)
  turn_id uuid not null references public.mentor_turns (id) on delete cascade,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  unique (snapshot_id, image_sha256, observer_version, observation_schema_version, model_requested)
);

-- Created now; written only when the metadata-resolution flow is implemented (TA3 §4.6).
create table public.mentor_image_resolutions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  snapshot_id uuid not null references public.mentor_snapshots (id) on delete cascade,
  observation_id uuid not null references public.mentor_image_observations (id) on delete cascade,
  turn_id uuid not null references public.mentor_turns (id) on delete cascade,
  field text not null check (field in ('symbol', 'timeframe')),
  choice text not null check (choice in ('LABEL', 'CLAIM', 'UNKNOWN')),
  value text,
  created_at timestamptz not null default now(),
  unique (turn_id, field),
  check ((choice = 'UNKNOWN') = (value is null))
);

create trigger mentor_observation_immutable before update on public.mentor_image_observations
  for each row execute function public.mentor_no_update();
create trigger mentor_resolution_immutable before update on public.mentor_image_resolutions
  for each row execute function public.mentor_no_update();

alter table public.mentor_attachments enable row level security;
alter table public.mentor_image_observations enable row level security;
alter table public.mentor_image_resolutions enable row level security;
revoke all on public.mentor_attachments, public.mentor_image_observations, public.mentor_image_resolutions
  from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.mentor_attachments to service_role;
grant select, insert, delete on public.mentor_image_observations, public.mentor_image_resolutions to service_role;

alter table public.mentor_usage_daily add column images int not null default 0, add column uploads int not null default 0;
-- Observer config (version/schema/model) is bound to the turn; a retry with another config → VERSION_CHANGED.
alter table public.mentor_turns add column observer_config jsonb;

-- Image snapshots: snapshot_id = attachment_id, built in SQL from the attachment row. TA2 rows unchanged.
alter table public.mentor_snapshots drop constraint mentor_snapshots_check;
alter table public.mentor_snapshots add constraint mentor_snapshots_payload_check check (coalesce(
  payload->'context'->>'snapshot_id' = id::text and payload->'context'->>'context_id' = context_id
  and payload->>'fixture_id' = fixture_id and payload->>'fixture_hash' = fixture_hash
  and (
    (payload->'context'->>'source_type' = 'PLATFORM_DATA' and payload->'context'->>'data_status' = 'HISTORICAL')
    or (payload->'context'->>'source_type' = 'UPLOADED_IMAGE' and payload->'context'->>'data_status' = 'UNKNOWN'
        and fixture_id = 'upload:' || id::text and payload->>'attachment_id' = id::text
        and payload->'context'->>'symbol' is null and payload->'context'->>'timeframe' is null
        and payload->'context'->>'market_time' is null)
  ), false));

-- Store a validated, re-encoded image as the conversation's single DRAFT (replacing an older draft).
-- Caps are checked on the totals after the replacement, under one global lock so concurrent uploads by
-- different users cannot both pass the global cap.
create function public.mentor_put_draft(
  p_owner uuid, p_conversation uuid, p_data text, p_mime text, p_width int, p_height int,
  p_user_cap bigint, p_global_cap bigint, p_daily_uploads int, p_ttl_seconds int
) returns jsonb language plpgsql as $$
declare
  raw bytea := decode(p_data, 'base64');
  size int := octet_length(raw);
  user_total bigint;
  global_total bigint;
  a public.mentor_attachments;
begin
  perform 1 from public.mentor_conversations where id = p_conversation and owner_id = p_owner for update;
  if not found then return jsonb_build_object('outcome', 'NOT_FOUND'); end if;
  -- ponytail: one global lock serializes all uploads; per-shard counters if upload throughput ever matters.
  perform pg_advisory_xact_lock(hashtext('mentor_image_bytes'));
  select coalesce(sum(byte_size) filter (where owner_id = p_owner), 0), coalesce(sum(byte_size), 0)
    into user_total, global_total
    from public.mentor_attachments
   where bytes is not null and not (conversation_id = p_conversation and status = 'DRAFT');
  if user_total + size > p_user_cap or global_total + size > p_global_cap then
    return jsonb_build_object('outcome', 'STORAGE_FULL');
  end if;
  insert into public.mentor_usage_daily as u (user_id, day, turns, uploads) values (p_owner, current_date, 0, 1)
    on conflict (user_id, day) do update set uploads = u.uploads + 1 where u.uploads < p_daily_uploads;
  if not found then return jsonb_build_object('outcome', 'RATE_LIMITED'); end if;

  delete from public.mentor_attachments where conversation_id = p_conversation and status = 'DRAFT';
  insert into public.mentor_attachments (owner_id, conversation_id, status, mime, bytes, byte_size, width, height, sha256, expires_at)
  values (p_owner, p_conversation, 'DRAFT', p_mime, raw, size, p_width, p_height, encode(sha256(raw), 'hex'),
          now() + make_interval(secs => p_ttl_seconds))
  returning * into a;
  return jsonb_build_object('outcome', 'OK', 'attachment', to_jsonb(a) - 'bytes');
end $$;

create function public.mentor_delete_attachment(p_owner uuid, p_attachment uuid) returns jsonb language plpgsql as $$
declare
  conv_id uuid;
  a public.mentor_attachments;
begin
  select conversation_id into conv_id from public.mentor_attachments where id = p_attachment and owner_id = p_owner;
  if not found then return jsonb_build_object('outcome', 'NOT_FOUND'); end if;
  perform 1 from public.mentor_conversations where id = conv_id for update;
  select * into a from public.mentor_attachments where id = p_attachment and owner_id = p_owner for update;
  if not found or a.status not in ('DRAFT', 'SENT') then return jsonb_build_object('outcome', 'NOT_FOUND'); end if;
  if a.status = 'DRAFT' then
    delete from public.mentor_attachments where id = a.id;
    return jsonb_build_object('outcome', 'OK', 'status', 'REMOVED');
  end if;
  if exists (select 1 from public.mentor_turns where snapshot_id = a.id and status = 'PENDING' and lease_expires_at >= now()) then
    return jsonb_build_object('outcome', 'TURN_ACTIVE');
  end if;
  update public.mentor_attachments set status = 'DELETED', bytes = null where id = a.id;
  delete from public.mentor_image_observations where snapshot_id = a.id; -- resolutions cascade
  return jsonb_build_object('outcome', 'OK', 'status', 'DELETED');
end $$;

-- Expire drafts/sent images past expires_at. SKIP LOCKED: never waits on (or deadlocks with) a claim/delete.
create function public.mentor_expire_attachments() returns jsonb language plpgsql as $$
declare
  a public.mentor_attachments;
  removed int := 0;
  expired int := 0;
begin
  for a in
    select * from public.mentor_attachments x
     where x.status in ('DRAFT', 'SENT') and x.expires_at < now()
       and not exists (select 1 from public.mentor_turns t where t.snapshot_id = x.id and t.status = 'PENDING' and t.lease_expires_at >= now())
       for update skip locked
  loop
    if a.status = 'DRAFT' then
      delete from public.mentor_attachments where id = a.id;
      removed := removed + 1;
    else
      update public.mentor_attachments set status = 'EXPIRED', bytes = null where id = a.id;
      delete from public.mentor_image_observations where snapshot_id = a.id;
      expired := expired + 1;
    end if;
  end loop;
  return jsonb_build_object('outcome', 'OK', 'drafts_removed', removed, 'sent_expired', expired);
end $$;

-- Fenced observation save: only the current attempt of a PENDING turn, only while the image is retained.
create function public.mentor_save_observation(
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
  if t.status <> 'PENDING' or t.attempt_token is distinct from p_attempt_token or t.snapshot_id is distinct from p_snapshot then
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

-- Claim with UPLOADED_IMAGE support (p_image = {attachment_id, user_claimed, observer, daily_image_limit}; null otherwise).
-- TEXT/PLATFORM behaviour is the 20261006000001 function unchanged. Every non-CLAIMED outcome returns before
-- any write except lease recovery, so a failed claim or replay creates no snapshot, marks nothing SENT, uses no quota.
drop function public.mentor_claim_turn(uuid, uuid, uuid, text, text, text, jsonb, int, int, text, text, int, boolean, int, int);
create function public.mentor_claim_turn(
  p_owner uuid, p_conversation uuid, p_client_turn_id uuid, p_request_hash text,
  p_action text, p_message text, p_context_refs jsonb,
  p_expected_state_version int, p_preferences_revision int,
  p_knowledge_version text, p_prompt_version text, p_schema_version int,
  p_needs_provider boolean, p_daily_limit int, p_lease_seconds int, p_image jsonb default null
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
       or t.observer_config is distinct from p_image->'observer' then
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
    status, attempt_token, lease_expires_at, observer_config
  ) values (
    p_conversation, p_owner, p_client_turn_id, p_request_hash, p_action, p_message,
    case when img is null then p_context_refs else jsonb_build_array(ctx) end, sid,
    conv.state_version, p_preferences_revision, p_knowledge_version, p_prompt_version, p_schema_version,
    'PENDING', gen_random_uuid(), now() + make_interval(secs => p_lease_seconds), p_image->'observer'
  ) returning * into t;
  return jsonb_build_object('outcome', 'CLAIMED', 'turn', to_jsonb(t), 'state', conv.state, 'state_version', conv.state_version);
end $$;

revoke execute on function public.mentor_claim_turn, public.mentor_put_draft, public.mentor_delete_attachment,
  public.mentor_expire_attachments, public.mentor_save_observation, public.mentor_no_update
  from public, anon, authenticated;
grant execute on function public.mentor_claim_turn, public.mentor_put_draft, public.mentor_delete_attachment,
  public.mentor_expire_attachments, public.mentor_save_observation to service_role;

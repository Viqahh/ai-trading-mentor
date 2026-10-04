-- TA1 mentor persistence. Backend-only: browser roles get no table or function access.
-- The Next.js server verifies the session, then calls these functions with service_role and an explicit owner id.

create table public.mentor_preference_revisions (
  user_id uuid not null references auth.users (id) on delete cascade,
  revision int not null check (revision >= 1),
  config jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, revision)
);

create table public.mentor_conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  title text,
  state jsonb not null,
  state_version int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.mentor_conversations (owner_id);

create table public.mentor_turns (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.mentor_conversations (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  client_turn_id uuid not null,
  request_hash text not null,
  action text not null,
  user_message text not null,
  context_refs jsonb not null,
  base_state_version int not null,
  preferences_revision int not null,
  knowledge_version text not null,
  prompt_version text not null,
  response_schema_version int not null,
  status text not null check (status in ('PENDING', 'COMPLETED', 'NEEDS_CONTEXT', 'OUT_OF_SCOPE', 'FAILED')),
  attempt_count int not null default 1,
  attempt_token uuid,
  lease_expires_at timestamptz,
  model_used text,
  fallback_used boolean not null default false,
  fallback_reason text,
  provider_calls jsonb not null default '[]',
  envelope jsonb,
  error jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (conversation_id, client_turn_id)
);
-- At most one active turn per conversation, whatever its client_turn_id.
create unique index mentor_one_active_turn on public.mentor_turns (conversation_id) where status = 'PENDING';
create index on public.mentor_turns (conversation_id, created_at);

create table public.mentor_usage_daily (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  turns int not null,
  primary key (user_id, day)
);

alter table public.mentor_preference_revisions enable row level security;
alter table public.mentor_conversations enable row level security;
alter table public.mentor_turns enable row level security;
alter table public.mentor_usage_daily enable row level security;
-- No policies: RLS denies anon/authenticated even if a grant reappears.
revoke all on public.mentor_preference_revisions, public.mentor_conversations, public.mentor_turns, public.mentor_usage_daily
  from anon, authenticated;

-- Claim a turn. Order: ownership → existing turn (replay/retry) → active-turn guard → revision → state → quota.
create function public.mentor_claim_turn(
  p_owner uuid, p_conversation uuid, p_client_turn_id uuid, p_request_hash text,
  p_action text, p_message text, p_context_refs jsonb,
  p_expected_state_version int, p_preferences_revision int,
  p_knowledge_version text, p_prompt_version text, p_schema_version int,
  p_needs_provider boolean, p_daily_limit int, p_lease_seconds int
) returns jsonb language plpgsql as $$
declare
  conv public.mentor_conversations;
  t public.mentor_turns;
  latest int;
begin
  select * into conv from public.mentor_conversations where id = p_conversation and owner_id = p_owner for update;
  if not found then return jsonb_build_object('outcome', 'NOT_FOUND'); end if;

  -- Recover attempts whose worker died: expired lease → FAILED, retryable.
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
    if exists (select 1 from public.mentor_turns where conversation_id = p_conversation and status = 'PENDING') then
      return jsonb_build_object('outcome', 'TURN_ACTIVE');
    end if;
    -- Retry keeps the bound input (message, preferences_revision, versions); new token fences the old worker.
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
  if p_needs_provider then
    insert into public.mentor_usage_daily as u (user_id, day, turns) values (p_owner, current_date, 1)
      on conflict (user_id, day) do update set turns = u.turns + 1 where u.turns < p_daily_limit;
    if not found then return jsonb_build_object('outcome', 'RATE_LIMITED'); end if;
  end if;

  insert into public.mentor_turns (
    conversation_id, owner_id, client_turn_id, request_hash, action, user_message, context_refs,
    base_state_version, preferences_revision, knowledge_version, prompt_version, response_schema_version,
    status, attempt_token, lease_expires_at
  ) values (
    p_conversation, p_owner, p_client_turn_id, p_request_hash, p_action, p_message, p_context_refs,
    conv.state_version, p_preferences_revision, p_knowledge_version, p_prompt_version, p_schema_version,
    'PENDING', gen_random_uuid(), now() + make_interval(secs => p_lease_seconds)
  ) returning * into t;
  return jsonb_build_object('outcome', 'CLAIMED', 'turn', to_jsonb(t), 'state', conv.state, 'state_version', conv.state_version);
end $$;

-- Finish an attempt. Only the holder of the current attempt token can write.
create function public.mentor_finish_turn(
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
  if t.status <> 'PENDING' or t.attempt_token is distinct from p_attempt_token then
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

-- Immutable revisions; optimistic concurrency on the latest one.
create function public.mentor_save_preferences(p_owner uuid, p_config jsonb, p_expected_revision int)
returns jsonb language plpgsql as $$
declare latest int;
begin
  perform pg_advisory_xact_lock(hashtext('mentor_prefs:' || p_owner::text));
  select coalesce(max(revision), 0) into latest from public.mentor_preference_revisions where user_id = p_owner;
  if latest <> p_expected_revision then
    return jsonb_build_object('outcome', 'PREFERENCES_CONFLICT', 'latest', latest);
  end if;
  insert into public.mentor_preference_revisions (user_id, revision, config) values (p_owner, latest + 1, p_config);
  return jsonb_build_object('outcome', 'OK', 'revision', latest + 1);
end $$;

revoke execute on function public.mentor_claim_turn, public.mentor_finish_turn, public.mentor_save_preferences
  from public, anon, authenticated;
grant execute on function public.mentor_claim_turn, public.mentor_finish_turn, public.mentor_save_preferences to service_role;

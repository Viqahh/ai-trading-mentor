-- TA2 additive historical snapshots. Existing conversations/turns remain intact.
alter table public.mentor_conversations add constraint mentor_conversation_owner_unique unique (id, owner_id);
create table public.mentor_snapshots (
  id uuid primary key, owner_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null, context_id text not null, fixture_id text not null, fixture_hash text not null,
  payload jsonb not null, created_at timestamptz not null default now(),
  foreign key (conversation_id, owner_id) references public.mentor_conversations(id, owner_id) on delete cascade,
  unique (id, conversation_id, owner_id), unique (conversation_id, fixture_id, fixture_hash),
  check (coalesce(payload->'context'->>'snapshot_id'=id::text and payload->'context'->>'context_id'=context_id
    and payload->>'fixture_id'=fixture_id and payload->>'fixture_hash'=fixture_hash
    and payload->'context'->>'source_type'='PLATFORM_DATA' and payload->'context'->>'data_status'='HISTORICAL', false))
);
alter table public.mentor_snapshots enable row level security;
revoke all on public.mentor_snapshots from public, anon, authenticated, service_role;
grant select, insert, delete on public.mentor_snapshots to service_role;
create function public.mentor_snapshot_no_update() returns trigger language plpgsql as $$
begin raise exception 'historical snapshots are immutable'; end $$;
create trigger mentor_snapshot_immutable before update on public.mentor_snapshots for each row execute function public.mentor_snapshot_no_update();
revoke execute on function public.mentor_snapshot_no_update from public, anon, authenticated;
alter table public.mentor_turns add column snapshot_id uuid;
alter table public.mentor_turns add constraint mentor_turn_snapshot_owned foreign key (snapshot_id, conversation_id, owner_id)
  references public.mentor_snapshots(id, conversation_id, owner_id) on delete cascade;

create or replace function public.mentor_claim_turn(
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
  ctx jsonb;
  snap public.mentor_snapshots;
  bound jsonb;
  sid uuid;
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
       or t.response_schema_version <> p_schema_version then
      return jsonb_build_object('outcome', 'VERSION_CHANGED');
    end if;
    if t.context_refs is distinct from p_context_refs or t.action <> p_action or t.user_message <> p_message then return jsonb_build_object('outcome','IDEMPOTENCY_CONFLICT'); end if;

  ctx := p_context_refs->0;
  sid := null;
  if ctx->>'source_type' = 'PLATFORM_DATA' then
    select * into snap from public.mentor_snapshots where id=(ctx->>'snapshot_id')::uuid and conversation_id=p_conversation and owner_id=p_owner;
    if not found then return jsonb_build_object('outcome','NOT_FOUND'); end if;
    if ctx is distinct from snap.payload->'context' then return jsonb_build_object('outcome','CONTEXT_UNAVAILABLE'); end if;
    sid := snap.id;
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

  ctx := p_context_refs->0;
  sid := null;
  if ctx->>'source_type' = 'PLATFORM_DATA' then
    select * into snap from public.mentor_snapshots where id=(ctx->>'snapshot_id')::uuid and conversation_id=p_conversation and owner_id=p_owner;
    if not found then return jsonb_build_object('outcome','NOT_FOUND'); end if;
    if ctx is distinct from snap.payload->'context' then return jsonb_build_object('outcome','CONTEXT_UNAVAILABLE'); end if;
    sid := snap.id;
  end if;
  bound := case when p_action='RESUME_GUIDE' then conv.state->'suspended_pending'->'context_binding'
    when p_action in ('ASK','EXPLAIN_DIRECTLY') then conv.state->'pending'->'context_binding' else null end;
  if bound is not null and bound <> 'null'::jsonb and
     (bound->>'snapshot_id' is distinct from ctx->>'snapshot_id' or bound->>'context_id' is distinct from ctx->>'context_id') then
    return jsonb_build_object('outcome','CONTEXT_CHANGED');
  end if;
  if p_needs_provider then
    insert into public.mentor_usage_daily as u (user_id, day, turns) values (p_owner, current_date, 1)
      on conflict (user_id, day) do update set turns = u.turns + 1 where u.turns < p_daily_limit;
    if not found then return jsonb_build_object('outcome', 'RATE_LIMITED'); end if;
  end if;

  insert into public.mentor_turns (
    conversation_id, owner_id, client_turn_id, request_hash, action, user_message, context_refs, snapshot_id,
    base_state_version, preferences_revision, knowledge_version, prompt_version, response_schema_version,
    status, attempt_token, lease_expires_at
  ) values (
    p_conversation, p_owner, p_client_turn_id, p_request_hash, p_action, p_message, p_context_refs, sid,
    conv.state_version, p_preferences_revision, p_knowledge_version, p_prompt_version, p_schema_version,
    'PENDING', gen_random_uuid(), now() + make_interval(secs => p_lease_seconds)
  ) returning * into t;
  return jsonb_build_object('outcome', 'CLAIMED', 'turn', to_jsonb(t), 'state', conv.state, 'state_version', conv.state_version);
end $$;

-- create or replace keeps grants, but re-assert them explicitly.
revoke execute on function public.mentor_claim_turn from public, anon, authenticated;
grant execute on function public.mentor_claim_turn to service_role;

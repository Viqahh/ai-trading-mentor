-- D-61 preview: explicit service_role table grants for the TA1 tables. The local stack granted them implicitly through
-- default privileges; new Supabase cloud projects do not, so the server (service_role only) got "permission denied for
-- table mentor_preference_revisions". Same privileges the local stack had; anon/authenticated still get none.
-- Append-only/immutability stays enforced by the existing triggers and RLS.
grant select, insert, update, delete
  on public.mentor_conversations, public.mentor_preference_revisions, public.mentor_turns, public.mentor_usage_daily
  to service_role;

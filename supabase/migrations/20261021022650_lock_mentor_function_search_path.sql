-- Production advisor review: pin name resolution on backend-only mentor RPCs/triggers.
-- No SECURITY DEFINER, table privilege, policy, ownership, or function body changes.
alter function public.mentor_ai_import(jsonb,jsonb) set search_path = '';
alter function public.mentor_ai_record_usage(uuid,text,numeric,jsonb) set search_path = '';
alter function public.mentor_ai_reserve(uuid,text,text,text,text,text,text,numeric,integer,numeric,integer,numeric,jsonb) set search_path = '';
alter function public.mentor_ai_state(text,text) set search_path = '';
alter function public.mentor_claim_turn(uuid,uuid,uuid,text,text,text,jsonb,integer,integer,text,text,integer,boolean,integer,integer,jsonb,jsonb,jsonb) set search_path = '';
alter function public.mentor_delete_attachment(uuid,uuid) set search_path = '';
alter function public.mentor_expire_attachments() set search_path = '';
alter function public.mentor_finish_turn(uuid,uuid,uuid,text,jsonb,jsonb,jsonb,text,text,jsonb) set search_path = '';
alter function public.mentor_no_update() set search_path = '';
alter function public.mentor_production_reserve(uuid,uuid,text,text,uuid,text,text,numeric,integer,numeric,integer,integer,numeric,integer,numeric,jsonb) set search_path = '';
alter function public.mentor_production_state(uuid) set search_path = '';
alter function public.mentor_put_draft(uuid,uuid,text,text,integer,integer,bigint,bigint,integer,integer) set search_path = '';
alter function public.mentor_rate_cleanup() set search_path = '';
alter function public.mentor_rate_hit(jsonb) set search_path = '';
alter function public.mentor_save_observation(uuid,uuid,uuid,uuid,jsonb,jsonb) set search_path = '';
alter function public.mentor_save_preferences(uuid,jsonb,integer) set search_path = '';
alter function public.mentor_save_resolution(uuid,uuid,uuid,uuid,uuid,jsonb) set search_path = '';
alter function public.mentor_snapshot_no_update() set search_path = '';
alter function public.mentor_turn_slot() set search_path = '';

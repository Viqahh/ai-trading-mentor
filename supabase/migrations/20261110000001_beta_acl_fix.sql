-- Gate 2b (D-97): 20261108000001 is applied as-is; this only revokes two Supabase default grants it left open
-- (Production 2026-11-10: the default ACL of public functions gives EXECUTE to PUBLIC, anon, authenticated and service_role).

-- The ceiling trigger function: like the old trigger functions, execute for service_role only. A trigger fires without
-- an EXECUTE check on its function, so every insert into the ledger stays guarded.
revoke execute on function public.mentor_ceiling_guard() from public, anon, authenticated;
grant execute on function public.mentor_ceiling_guard() to service_role;

-- Adding a beta account is admin SQL only (docs/phases/beta-activation.sql, run by the owner role postgres); the app never calls it.
revoke execute on function public.mentor_beta_add_account(uuid, text) from public, anon, authenticated, service_role;

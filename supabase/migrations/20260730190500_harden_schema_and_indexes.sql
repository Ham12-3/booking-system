-- Harden the auth trigger function and add indexes for common host lookups.
revoke all on function public.handle_new_user() from public, anon, authenticated;

create index if not exists availability_rules_host_id_idx on public.availability_rules (host_id);
create index if not exists blackout_dates_host_id_idx on public.blackout_dates (host_id);
create index if not exists ai_action_drafts_host_id_idx on public.ai_action_drafts (host_id);

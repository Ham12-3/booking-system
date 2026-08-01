create table public.availability_date_exceptions (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  date date not null,
  reason text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (host_id, date)
);

create index availability_date_exceptions_host_date_idx
  on public.availability_date_exceptions (host_id, date);

create trigger availability_date_exceptions_touch
  before update on public.availability_date_exceptions
  for each row execute procedure public.touch_updated_at();

alter table public.availability_date_exceptions enable row level security;

create policy "hosts manage date exceptions"
  on public.availability_date_exceptions
  for all
  to authenticated
  using ((select auth.uid()) = host_id)
  with check ((select auth.uid()) = host_id);

revoke all on table public.availability_date_exceptions from anon, authenticated;

alter table public.ai_action_drafts
  drop constraint if exists ai_action_drafts_action_type_check;

alter table public.ai_action_drafts
  add constraint ai_action_drafts_action_type_check
  check (action_type in (
    'create_event_type',
    'update_availability',
    'set_date_availability',
    'close_date',
    'create_booking'
  ));

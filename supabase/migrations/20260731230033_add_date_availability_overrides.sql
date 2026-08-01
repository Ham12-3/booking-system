create table public.availability_date_overrides (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  date date not null,
  start_time time not null,
  end_time time not null,
  created_at timestamptz not null default now(),
  check (end_time > start_time),
  unique (host_id, date, start_time, end_time)
);

create index availability_date_overrides_host_date_idx on public.availability_date_overrides (host_id, date);

alter table public.availability_date_overrides enable row level security;
create policy "hosts manage date availability" on public.availability_date_overrides for all to authenticated using ((select auth.uid()) = host_id) with check ((select auth.uid()) = host_id);
revoke all on table public.availability_date_overrides from anon, authenticated;

create extension if not exists pgcrypto;

create type public.event_kind as enum ('one_to_one', 'group');
create type public.booking_status as enum ('pending', 'confirmed', 'cancelled');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  handle text not null unique check (handle ~ '^[a-z0-9-]{3,40}$'),
  full_name text not null default '',
  timezone text not null default 'Europe/London',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.calendar_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  provider text not null check (provider = 'google'),
  calendar_id text not null default 'primary',
  encrypted_refresh_token text not null,
  status text not null default 'connected' check (status in ('connected', 'reconnect_required')),
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.event_types (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9-]{3,80}$'),
  title text not null check (char_length(title) between 1 and 120),
  description text not null default '',
  kind public.event_kind not null default 'one_to_one',
  location text not null default '',
  duration_minutes integer not null default 30 check (duration_minutes between 5 and 480),
  slot_interval_minutes integer not null default 30 check (slot_interval_minutes between 5 and 480),
  buffer_before_minutes integer not null default 0 check (buffer_before_minutes between 0 and 120),
  buffer_after_minutes integer not null default 0 check (buffer_after_minutes between 0 and 120),
  minimum_notice_minutes integer not null default 120 check (minimum_notice_minutes between 0 and 43200),
  booking_horizon_days integer not null default 60 check (booking_horizon_days between 1 and 365),
  group_capacity integer not null default 10 check (group_capacity between 2 and 500),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (host_id, slug)
);

create table public.availability_rules (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  check (end_time > start_time)
);

create table public.blackout_dates (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text not null default '',
  check (ends_at > starts_at)
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  event_type_id uuid not null references public.event_types(id) on delete restrict,
  host_id uuid not null references public.profiles(id) on delete restrict,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  invitee_name text not null check (char_length(invitee_name) between 1 and 120),
  invitee_email text not null,
  invitee_note text not null default '',
  invitee_timezone text not null,
  status public.booking_status not null default 'pending',
  management_token_hash text not null unique,
  google_event_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  cancelled_at timestamptz,
  check (ends_at > starts_at)
);
create index bookings_event_slot_idx on public.bookings (event_type_id, starts_at) where status in ('pending', 'confirmed');
create index bookings_host_time_idx on public.bookings (host_id, starts_at) where status in ('pending', 'confirmed');

create table public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  kind text not null check (kind in ('confirmation', 'rescheduled', 'cancelled', 'reminder')),
  provider_id text,
  sent_at timestamptz not null default now(),
  unique (booking_id, kind)
);

create table public.ai_action_drafts (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  action_type text not null check (action_type in ('create_event_type', 'update_availability', 'create_booking')),
  payload jsonb not null,
  expires_at timestamptz not null default now() + interval '30 minutes',
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles for each row execute procedure public.touch_updated_at();
create trigger connections_touch before update on public.calendar_connections for each row execute procedure public.touch_updated_at();
create trigger events_touch before update on public.event_types for each row execute procedure public.touch_updated_at();
create trigger bookings_touch before update on public.bookings for each row execute procedure public.touch_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  generated_handle text;
begin
  generated_handle := lower(regexp_replace(coalesce(new.raw_user_meta_data->>'user_name', split_part(new.email, '@', 1)), '[^a-zA-Z0-9]+', '-', 'g'));
  generated_handle := trim(both '-' from generated_handle);
  insert into public.profiles (id, handle, full_name)
  values (new.id, left(coalesce(nullif(generated_handle, ''), 'host') || '-' || substr(new.id::text, 1, 8), 40), coalesce(new.raw_user_meta_data->>'full_name', ''));
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

-- Called only from the server using the secret service key. It serializes each
-- event type while capacity is checked, preventing concurrent slot oversells.
create or replace function public.reserve_booking(
  p_event_type_id uuid,
  p_starts_at timestamptz,
  p_invitee_name text,
  p_invitee_email text,
  p_invitee_note text,
  p_invitee_timezone text,
  p_management_token_hash text
)
returns public.bookings
language plpgsql
security invoker
set search_path = public
as $$
declare
  event_row public.event_types;
  active_count integer;
  booking_row public.bookings;
begin
  select * into event_row from public.event_types where id = p_event_type_id and is_published for update;
  if not found then raise exception 'Event type is unavailable'; end if;
  if p_starts_at < now() + make_interval(mins => event_row.minimum_notice_minutes)
    or p_starts_at > now() + make_interval(days => event_row.booking_horizon_days) then
    raise exception 'Requested time is outside the booking window';
  end if;
  if mod(floor(extract(epoch from p_starts_at) / 60)::integer, event_row.slot_interval_minutes) <> 0 then
    raise exception 'Requested time is not aligned to the event interval';
  end if;
  select count(*) into active_count from public.bookings
    where event_type_id = p_event_type_id and starts_at = p_starts_at and status in ('pending', 'confirmed');
  if (event_row.kind = 'one_to_one' and active_count > 0)
    or (event_row.kind = 'group' and active_count >= event_row.group_capacity) then
    raise exception 'The selected time is no longer available';
  end if;
  insert into public.bookings (
    event_type_id, host_id, starts_at, ends_at, invitee_name, invitee_email,
    invitee_note, invitee_timezone, management_token_hash
  ) values (
    event_row.id, event_row.host_id, p_starts_at,
    p_starts_at + make_interval(mins => event_row.duration_minutes),
    p_invitee_name, lower(p_invitee_email), p_invitee_note, p_invitee_timezone, p_management_token_hash
  ) returning * into booking_row;
  return booking_row;
end;
$$;
revoke all on function public.reserve_booking(uuid, timestamptz, text, text, text, text, text) from public;
grant execute on function public.reserve_booking(uuid, timestamptz, text, text, text, text, text) to service_role;

alter table public.profiles enable row level security;
alter table public.calendar_connections enable row level security;
alter table public.event_types enable row level security;
alter table public.availability_rules enable row level security;
alter table public.blackout_dates enable row level security;
alter table public.bookings enable row level security;
alter table public.notification_deliveries enable row level security;
alter table public.ai_action_drafts enable row level security;

create policy "hosts view their profile" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "hosts update their profile" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "hosts add calendar connection" on public.calendar_connections for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "hosts update calendar connection" on public.calendar_connections for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "hosts remove calendar connection" on public.calendar_connections for delete to authenticated using ((select auth.uid()) = user_id);
create policy "hosts manage event types" on public.event_types for all to authenticated using ((select auth.uid()) = host_id) with check ((select auth.uid()) = host_id);
create policy "hosts manage availability" on public.availability_rules for all to authenticated using ((select auth.uid()) = host_id) with check ((select auth.uid()) = host_id);
create policy "hosts manage blackouts" on public.blackout_dates for all to authenticated using ((select auth.uid()) = host_id) with check ((select auth.uid()) = host_id);
create policy "hosts view bookings" on public.bookings for select to authenticated using ((select auth.uid()) = host_id);
create policy "hosts view notifications" on public.notification_deliveries for select to authenticated using (exists (select 1 from public.bookings b where b.id = booking_id and b.host_id = (select auth.uid())));
create policy "hosts manage AI drafts" on public.ai_action_drafts for all to authenticated using ((select auth.uid()) = host_id) with check ((select auth.uid()) = host_id);

-- Tempo routes all application data through server handlers. Do not grant anon or
-- authenticated roles direct Data API access; the secret server key is never sent
-- to browsers. RLS remains enabled as defence in depth for future scoped access.
revoke all on all tables in schema public from anon, authenticated;

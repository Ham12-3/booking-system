alter table public.event_types
  add column if not exists create_google_meet boolean not null default true;

alter table public.bookings
  add column if not exists meeting_url text;

-- Tempo uses Google Cloud directly for host identity. Supabase remains the database.
alter table public.profiles drop constraint if exists profiles_id_fkey;
alter table public.profiles add column if not exists google_subject text;
create unique index if not exists profiles_google_subject_idx on public.profiles (google_subject) where google_subject is not null;

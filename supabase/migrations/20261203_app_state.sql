-- Preferências e cronômetros compartilhados entre site, app Android e app Windows. RLS por dono + 2FA (aal2).
create table if not exists public.app_state (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key text not null check (char_length(key) <= 60),
  value text check (char_length(value) <= 500000),
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.app_state enable row level security;
drop policy if exists dono_tudo on public.app_state;
drop policy if exists exige_2fa on public.app_state;
create policy dono_tudo on public.app_state for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy exige_2fa on public.app_state as restrictive for all to authenticated using (((select auth.jwt()) ->> 'aal') = 'aal2') with check (((select auth.jwt()) ->> 'aal') = 'aal2');

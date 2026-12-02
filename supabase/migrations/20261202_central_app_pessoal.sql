-- Central — app pessoal tudo-em-um (02/12/2026).
-- Treino, tempo, notícias, foco, push, GitHub, finanças, escola, hábitos, notas, atalhos,
-- sessões, assistente e alarme. Mesmo padrão: RLS por user_id + política restritiva que exige 2FA (aal2).

-- ajustes gerais (cidade do clima, contas do GitHub, resumo da manhã, assistente)
alter table public.app_settings
  add column if not exists city text check (city is null or char_length(city) <= 80),
  add column if not exists latitude double precision check (latitude is null or latitude between -90 and 90),
  add column if not exists longitude double precision check (longitude is null or longitude between -180 and 180),
  add column if not exists timezone text not null default 'America/Sao_Paulo' check (char_length(timezone) <= 60),
  add column if not exists gh_accounts text[] not null default '{}',
  add column if not exists morning_enabled boolean not null default true,
  add column if not exists morning_hour smallint not null default 7 check (morning_hour between 0 and 23),
  add column if not exists morning_sent_on date,
  add column if not exists ai_daily_limit smallint not null default 30 check (ai_daily_limit between 0 and 500),
  add column if not exists ai_include_money boolean not null default false,
  add column if not exists focus_minutes smallint not null default 25 check (focus_minutes between 5 and 120),
  add column if not exists break_minutes smallint not null default 5 check (break_minutes between 1 and 60);

-- lembretes: horário exato (para o push), repetição e controle de envio
alter table public.reminders
  add column if not exists remind_at timestamptz,
  add column if not exists repeat text not null default 'none' check (repeat in ('none','daily','weekly','monthly')),
  add column if not exists pushed_at timestamptz,
  add column if not exists source text check (source is null or char_length(source) <= 40);
create index if not exists reminders_push_idx on public.reminders(remind_at) where done_at is null and pushed_at is null;

-- ===== treino =====
create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  muscle text not null check (char_length(muscle) <= 40),
  equipment text check (equipment is null or char_length(equipment) <= 40),
  video_url text check (video_url is null or char_length(video_url) <= 400),
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now()
);
create table if not exists public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  weekdays smallint[] not null default '{}',
  created_at timestamptz not null default now()
);
create table if not exists public.workout_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  workout_id uuid not null references public.workouts(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  sets smallint not null default 3 check (sets between 1 and 20),
  reps text not null default '10' check (char_length(reps) <= 20),
  position smallint not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists public.workout_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  workout_id uuid references public.workouts(id) on delete set null,
  done_on date not null default current_date,
  set_no smallint not null default 1 check (set_no between 1 and 50),
  weight_kg numeric check (weight_kg is null or weight_kg between 0 and 1000),
  reps smallint check (reps is null or reps between 0 and 500),
  created_at timestamptz not null default now()
);
create index if not exists workout_logs_ex_idx on public.workout_logs(user_id, exercise_id, done_on);

-- ===== notícias =====
create table if not exists public.news_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  url text not null check (char_length(url) between 8 and 400),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ===== push (Web Push) =====
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  device text check (device is null or char_length(device) <= 120),
  created_at timestamptz not null default now()
);

-- ===== foco =====
create table if not exists public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  started_at timestamptz not null default now(),
  minutes smallint not null check (minutes between 1 and 600),
  label text check (label is null or char_length(label) <= 120),
  project_id uuid references public.projects(id) on delete set null,
  gh_project_id uuid,
  school_task_id uuid,
  subject_id uuid,
  created_at timestamptz not null default now()
);

-- ===== projetos do GitHub (detector de GitHub Pages + monitor) =====
create table if not exists public.gh_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  account text not null check (char_length(account) <= 60),
  repo text not null check (char_length(repo) <= 120),
  description text check (description is null or char_length(description) <= 400),
  language text check (language is null or char_length(language) <= 40),
  repo_url text check (repo_url is null or char_length(repo_url) <= 300),
  pages_url text check (pages_url is null or char_length(pages_url) <= 300),
  pushed_at timestamptz,
  is_new boolean not null default true,
  hidden boolean not null default false,
  online boolean,
  status integer,
  ms integer,
  checked_at timestamptz,
  down_notified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, account, repo)
);

-- ===== finanças pessoais =====
create table if not exists public.fin_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  happened_on date not null default current_date,
  kind text not null check (kind in ('entrada','gasto')),
  amount numeric not null check (amount > 0 and amount < 10000000),
  category text not null check (char_length(category) between 1 and 40),
  description text check (description is null or char_length(description) <= 200),
  payment_id uuid references public.payments(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists fin_transactions_payment_uq on public.fin_transactions(payment_id) where payment_id is not null;
create table if not exists public.fin_budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category text not null check (char_length(category) between 1 and 40),
  monthly_limit numeric not null check (monthly_limit > 0),
  created_at timestamptz not null default now(),
  unique (user_id, category)
);

-- ===== escola =====
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  color smallint not null default 1 check (color between 1 and 7),
  created_at timestamptz not null default now()
);
create table if not exists public.school_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  kind text not null default 'trabalho' check (kind in ('trabalho','prova','tarefa','apresentacao')),
  due_on date,
  status text not null default 'a_fazer' check (status in ('a_fazer','fazendo','entregue')),
  grade numeric check (grade is null or grade between 0 and 100),
  notes text check (notes is null or char_length(notes) <= 2000),
  reminder_id uuid references public.reminders(id) on delete set null,
  delivered_at timestamptz,
  created_at timestamptz not null default now()
);

-- ===== hábitos e metas =====
create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  auto text check (auto is null or auto in ('treino','foco','escola')),
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  habit_id uuid not null references public.habits(id) on delete cascade,
  day date not null default current_date,
  created_at timestamptz not null default now(),
  unique (habit_id, day)
);
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  target numeric not null default 1 check (target > 0),
  progress numeric not null default 0 check (progress >= 0),
  unit text check (unit is null or char_length(unit) <= 20),
  due_on date,
  done_at timestamptz,
  created_at timestamptz not null default now()
);

-- ===== notas, links e atalhos =====
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  body text not null default '' check (char_length(body) <= 50000),
  tags text[] not null default '{}',
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists notes_updated_at on public.notes;
create trigger notes_updated_at before update on public.notes for each row execute function public.set_updated_at();
create table if not exists public.saved_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  url text not null check (char_length(url) between 4 and 600),
  category text check (category is null or char_length(category) <= 40),
  created_at timestamptz not null default now()
);
create table if not exists public.shortcuts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  url text not null check (char_length(url) between 4 and 600),
  icon text check (icon is null or char_length(icon) <= 8),
  category text check (category is null or char_length(category) <= 40),
  position smallint not null default 0,
  created_at timestamptz not null default now()
);

-- ===== segurança =====
create table if not exists public.login_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  device text check (device is null or char_length(device) <= 200),
  created_at timestamptz not null default now()
);

-- ===== assistente =====
create table if not exists public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null check (char_length(content) <= 8000),
  created_at timestamptz not null default now()
);
create index if not exists assistant_messages_user_idx on public.assistant_messages(user_id, created_at desc);

-- ===== alarmes (app Android) =====
create table if not exists public.alarms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 60),
  hour smallint not null check (hour between 0 and 23),
  minute smallint not null check (minute between 0 and 59),
  weekdays smallint[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- índices por dono
do $$
declare t text;
begin
  foreach t in array array['exercises','workouts','workout_items','workout_logs','news_sources','push_subscriptions','focus_sessions','gh_projects',
    'fin_transactions','fin_budgets','subjects','school_tasks','habits','habit_logs','goals','notes','saved_links','shortcuts','login_events','assistant_messages','alarms'] loop
    execute format('create index if not exists %I on public.%I(user_id)', t || '_user_idx', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists dono_tudo on public.%I', t);
    execute format('drop policy if exists exige_2fa on public.%I', t);
    execute format('create policy dono_tudo on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('create policy exige_2fa on public.%I as restrictive for all to authenticated using (((select auth.jwt()) ->> ''aal'') = ''aal2'') with check (((select auth.jwt()) ->> ''aal'') = ''aal2'')', t);
  end loop;
end $$;
create index if not exists workout_items_workout_idx on public.workout_items(workout_id);
create index if not exists workout_items_exercise_idx on public.workout_items(exercise_id);
create index if not exists workout_logs_workout_idx on public.workout_logs(workout_id);
create index if not exists focus_sessions_project_idx on public.focus_sessions(project_id);
create index if not exists school_tasks_subject_idx on public.school_tasks(subject_id);
create index if not exists school_tasks_reminder_idx on public.school_tasks(reminder_id);
create index if not exists habit_logs_habit_idx on public.habit_logs(habit_id);

-- versão mínima aceita pelos apps instalados (Windows/Android). Leitura pública, escrita só pelo painel.
create table if not exists public.app_config (
  id smallint primary key default 1 check (id = 1),
  min_version text not null default '1.0.0',
  latest_version text not null default '1.0.0',
  updated_at timestamptz not null default now()
);
insert into public.app_config (id) values (1) on conflict do nothing;
alter table public.app_config enable row level security;
drop policy if exists leitura on public.app_config;
create policy leitura on public.app_config for select to anon, authenticated using (true);

-- segredos do servidor (chaves VAPID do push e segredo do agendador) ficam no Supabase Vault.
-- Só o service_role (Edge Functions) lê e grava, por estas funções. As chaves VAPID são criadas pela
-- própria Edge Function central-cron na primeira chamada; ninguém precisa copiar chave nenhuma.
create or replace function public.central_secret(secret_name text)
returns text language sql security definer set search_path = '' stable as $$
  select decrypted_secret from vault.decrypted_secrets where name = secret_name limit 1
$$;
revoke all on function public.central_secret(text) from public, anon, authenticated;
grant execute on function public.central_secret(text) to service_role;

create or replace function public.central_secret_set(secret_name text, secret_value text)
returns void language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  select id into sid from vault.secrets where name = secret_name;
  if sid is null then perform vault.create_secret(secret_value, secret_name);
  else perform vault.update_secret(sid, secret_value); end if;
end $$;
revoke all on function public.central_secret_set(text, text) from public, anon, authenticated;
grant execute on function public.central_secret_set(text, text) to service_role;

-- chave pública do push (pública por natureza): o app lê para inscrever o aparelho
create or replace function public.central_vapid_public()
returns text language sql security definer set search_path = '' stable as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'central_vapid_public' limit 1
$$;
revoke all on function public.central_vapid_public() from public, anon;
grant execute on function public.central_vapid_public() to authenticated;

-- agendador: a cada 5 minutos chama a Edge Function central-cron (lembretes, resumo da manhã, sites)
create extension if not exists pg_cron;
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'central_cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'central_cron_secret');
  end if;
end $$;
select cron.unschedule('central-cron') where exists (select 1 from cron.job where jobname = 'central-cron');
select cron.schedule('central-cron', '*/5 * * * *', $cron$
  select net.http_post(
    url := 'https://llpbtrobjfszgzlvdogr.supabase.co/functions/v1/central-cron',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-central-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'central_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000)
$cron$);

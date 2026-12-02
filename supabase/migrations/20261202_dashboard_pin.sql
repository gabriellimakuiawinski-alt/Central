-- PIN de 8 dígitos para abrir o Dashboard (02/12/2026, pedido do usuário).
--
-- Como funciona:
-- * O PIN protege a mesma chave de dados do cofre (DK) que a senha e a chave de recuperação.
--   A DK é cifrada no aparelho com uma chave derivada de PBKDF2(PIN) + uma "parte do servidor"
--   (32 bytes aleatórios) e guardada em vault_keys.wrapped_key_pin.
-- * A parte do servidor fica em vault_pin, tabela que o navegador NÃO consegue ler (RLS sem política).
--   Ela só é entregue por central_pin_unlock quando o PIN confere (hash bcrypt), e as tentativas
--   erradas são contadas no servidor: 5 erros bloqueiam por um tempo que dobra a cada erro;
--   10 erros apagam o PIN (aí só senha da conta, biometria ou chave de recuperação abrem).
--   Assim, 8 dígitos não podem ser testados à força com o que fica no navegador ou no backup.

alter table public.vault_keys
  add column if not exists pin_salt text,
  add column if not exists wrapped_key_pin text;

create table if not exists public.vault_pin (
  user_id uuid primary key references auth.users (id) on delete cascade,
  pin_hash text not null,
  share bytea not null,
  failed int not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.vault_pin enable row level security;
-- sem políticas: só as funções abaixo (security definer) mexem nesta tabela
revoke all on table public.vault_pin from anon, authenticated;

create or replace function public.central_pin_set(p_pin text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  sh bytea := extensions.gen_random_bytes(32);
begin
  if uid is null or coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then raise exception 'not allowed'; end if;
  if p_pin is null or p_pin !~ '^[0-9]{8}$' then raise exception 'O PIN precisa ter 8 números.'; end if;
  insert into public.vault_pin (user_id, pin_hash, share)
    values (uid, extensions.crypt(p_pin, extensions.gen_salt('bf', 10)), sh)
  on conflict (user_id) do update
    set pin_hash = excluded.pin_hash, share = excluded.share, failed = 0, locked_until = null, updated_at = now();
  return encode(sh, 'base64');
end $$;

create or replace function public.central_pin_unlock(p_pin text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  r public.vault_pin%rowtype;
  n int;
  lu timestamptz;
begin
  if uid is null or coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then raise exception 'not allowed'; end if;
  select * into r from public.vault_pin where user_id = uid for update;
  if not found then return jsonb_build_object('ok', false, 'missing', true); end if;
  if r.locked_until is not null and r.locked_until > now() then
    return jsonb_build_object('ok', false, 'failed', r.failed, 'locked_until', r.locked_until);
  end if;
  if p_pin ~ '^[0-9]{8}$' and r.pin_hash = extensions.crypt(p_pin, r.pin_hash) then
    update public.vault_pin set failed = 0, locked_until = null where user_id = uid;
    return jsonb_build_object('ok', true, 'share', encode(r.share, 'base64'));
  end if;
  n := r.failed + 1;
  if n >= 10 then
    delete from public.vault_pin where user_id = uid;
    update public.vault_keys set pin_salt = null, wrapped_key_pin = null where user_id = uid;
    return jsonb_build_object('ok', false, 'erased', true, 'failed', n);
  end if;
  lu := case when n >= 5 then now() + make_interval(mins => 5 * (2 ^ (n - 5))::int) end;
  update public.vault_pin set failed = n, locked_until = lu where user_id = uid;
  return jsonb_build_object('ok', false, 'failed', n, 'locked_until', lu);
end $$;

revoke all on function public.central_pin_set(text) from public, anon;
revoke all on function public.central_pin_unlock(text) from public, anon;
grant execute on function public.central_pin_set(text) to authenticated;
grant execute on function public.central_pin_unlock(text) to authenticated;

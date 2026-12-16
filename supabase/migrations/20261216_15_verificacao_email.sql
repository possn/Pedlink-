-- v28 (pedido do Pedro, 2026-12-16): verificação por código enviado para o email
-- institucional, na inscrição e depois de 30 em 30 dias. Exigida pelo servidor: sem
-- verificação válida, a conta não acede a casos (as funções de acesso devolvem falso).

alter table public.perfis add column if not exists verificado_em timestamptz;

create or replace function private.antes_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- auth.uid() nulo = SQL Editor / service role (administração direta)
  if (select auth.uid()) is not null and not private.is_admin() then
    new.papel := old.papel; new.is_admin := old.is_admin;
    new.aprovado := old.aprovado; new.ativo := old.ativo; new.email := old.email;
    new.pediatria_geral := old.pediatria_geral; new.subespecialidades := old.subespecialidades;
    -- MGF pode mudar de unidade (transferência); pediatra também pode atualizar serviço
  end if;
  -- a data da verificação por email só é alterada por public.marcar_verificado()
  if coalesce(current_setting('pedlink.verificacao', true), '') <> '1' then
    new.verificado_em := old.verificado_em;
  end if;
  new.id := old.id; new.created_at := old.created_at;
  return new;
end $$;

-- regista a verificação só se a sessão atual foi aberta há pouco com um código/ligação do email
create or replace function public.marcar_verificado() returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare ok boolean;
begin
  if (select auth.uid()) is null then raise exception 'Sem sessão'; end if;
  select exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) x
     where x ->> 'method' in ('otp', 'magiclink', 'email/signup', 'recovery', 'invite')
       and to_timestamp((x ->> 'timestamp')::double precision) > now() - interval '20 minutes'
  ) into ok;
  if not ok then raise exception 'Verificação por email não confirmada' using errcode = 'P0001'; end if;
  perform set_config('pedlink.verificacao', '1', true);
  update public.perfis set verificado_em = now() where id = (select auth.uid());
  perform set_config('pedlink.verificacao', '', true);
  return now();
end $$;
revoke all on function public.marcar_verificado() from public, anon;
grant execute on function public.marcar_verificado() to authenticated;

-- funções de acesso: exigem verificação nos últimos 30 dias
create or replace function private.perfil_ativo() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfis p
                 where p.id = (select auth.uid()) and p.aprovado and p.ativo and p.verificado_em > now() - interval '30 days');
$$;
create or replace function private.is_pediatra() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfis p
                 where p.id = (select auth.uid()) and p.aprovado and p.ativo and p.verificado_em > now() - interval '30 days'
                   and (p.papel = 'pediatra' or p.is_admin));
$$;
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfis p
                 where p.id = (select auth.uid()) and p.aprovado and p.ativo and p.verificado_em > now() - interval '30 days' and p.is_admin);
$$;
create or replace function private.is_pediatra_geral() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfis p
                 where p.id = (select auth.uid()) and p.aprovado and p.ativo and p.verificado_em > now() - interval '30 days'
                   and ((p.papel = 'pediatra' and p.pediatria_geral) or p.is_admin));
$$;

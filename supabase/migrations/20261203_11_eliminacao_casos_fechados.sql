-- v25: os casos fechados são eliminados automaticamente 15 dias após o fecho (decisão do Pedro, 2026-12-03).
-- Antes de apagar, guarda-se um registo estatístico ANÓNIMO (sem código, sem texto livre, só o mês)
-- para os indicadores do projeto.

create table if not exists public.estatisticas_casos (
  id                 uuid primary key default gen_random_uuid(),
  mes                date not null,              -- 1.º dia do mês de submissão
  aces               text,
  unidade            text,
  unidade_tipo       text,
  prioridade         text,
  idade_valor        integer,
  idade_unidade      text,
  sexo               text,
  subespecialidade   text,
  desfecho           text,
  horas_1a_resposta  numeric,
  dias_ate_fecho     numeric,
  utilidade          smallint,
  mudou_conduta      boolean,
  evitou_ref         text,
  encaminhamentos    jsonb not null default '[]',  -- [{area, horas_resposta}]
  arquivado_em       timestamptz not null default now()
);
alter table public.estatisticas_casos enable row level security;
grant select on public.estatisticas_casos to authenticated;
drop policy if exists estatisticas_ler on public.estatisticas_casos;
create policy estatisticas_ler on public.estatisticas_casos for select to authenticated using ((select private.is_pediatra()));

alter table public.casos add column if not exists aviso_eliminacao boolean not null default false;

-- arquivo anónimo ao apagar um caso fechado (qualquer que seja a via)
create or replace function private.arquivar_caso() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u record; a record;
begin
  if old.estado <> 'fechado' then return old; end if;
  select un.nome, un.tipo, ac.nome as aces into u
    from public.unidades un left join public.aces ac on ac.id = un.aces_id where un.id = old.unidade_id;
  select utilidade, mudou_conduta, evitou_ref into a from public.avaliacoes where caso_id = old.id;
  insert into public.estatisticas_casos (mes, aces, unidade, unidade_tipo, prioridade, idade_valor, idade_unidade, sexo,
    subespecialidade, desfecho, horas_1a_resposta, dias_ate_fecho, utilidade, mudou_conduta, evitou_ref, encaminhamentos)
  values (date_trunc('month', old.created_at at time zone 'Europe/Lisbon')::date, u.aces, u.nome, u.tipo, old.prioridade,
    old.idade_valor, old.idade_unidade, old.sexo, old.subespecialidade, old.desfecho,
    round((extract(epoch from (old.primeira_resposta_em - old.created_at)) / 3600)::numeric, 1),
    round((extract(epoch from (old.fechado_em - old.created_at)) / 86400)::numeric, 1),
    a.utilidade, a.mudou_conduta, a.evitou_ref,
    coalesce((select jsonb_agg(jsonb_build_object('area', e.area,
        'horas_resposta', round((extract(epoch from (e.respondido_em - e.created_at)) / 3600)::numeric, 1)))
      from public.encaminhamentos e where e.caso_id = old.id), '[]'::jsonb));
  return old;
end $$;
drop trigger if exists casos_arquivar on public.casos;
create trigger casos_arquivar before delete on public.casos
  for each row execute function private.arquivar_caso();

-- "Dados de teste" apaga também o arquivo estatístico (recomeço limpo)
create or replace function public.apagar_todos_casos()
returns integer language plpgsql security definer set search_path = public, private as $$
declare n integer;
begin
  if not private.is_admin() then raise exception 'Apenas administradores'; end if;
  delete from public.notificacoes where caso_id is not null;
  delete from public.anexos;
  delete from public.comentarios;
  delete from public.casos;
  get diagnostics n = row_count;
  delete from public.estatisticas_casos;
  alter sequence public.casos_seq restart with 1;
  return n;
end $$;
revoke all on function public.apagar_todos_casos() from public, anon;
grant execute on function public.apagar_todos_casos() to authenticated;

-- aviso 3 dias antes da eliminação (MGF e pediatra responsável)
create or replace function private.avisar_eliminacao() returns integer
language plpgsql security definer set search_path = '' as $$
declare c record; n integer := 0;
begin
  for c in select * from public.casos
            where estado = 'fechado' and not aviso_eliminacao and fechado_em < now() - interval '12 days'
  loop
    insert into public.notificacoes (user_id, caso_id, texto, link)
    select x.uid, c.id,
           'Caso ' || c.codigo || ' será eliminado dentro de 3 dias. Registe a resposta no processo clínico'
           || case when x.uid = c.criado_por and not exists (select 1 from public.avaliacoes a where a.caso_id = c.id)
                   then ' e avalie a resposta.' else '.' end,
           '#/caso/' || c.id
      from (select c.criado_por as uid union select c.pediatra_id) x
     where x.uid is not null;
    update public.casos set aviso_eliminacao = true where id = c.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- pedido diário à Edge Function "limpeza" (apaga imagens no Storage e depois os casos)
create or replace function private.pedir_limpeza() returns void
language plpgsql security definer set search_path = '' as $$
declare seg text;
begin
  select valor into seg from private.config where chave = 'push_segredo';
  perform net.http_post(
    url := 'https://zkbnhyzxuymcowfepsdz.supabase.co/functions/v1/limpeza',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-pedlink-segredo', seg),
    timeout_milliseconds := 60000
  );
end $$;

do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname in ('pedlink-aviso-eliminacao', 'pedlink-eliminar-fechados');
  perform cron.schedule('pedlink-aviso-eliminacao', '0 9 * * *', 'select private.avisar_eliminacao()');
  perform cron.schedule('pedlink-eliminar-fechados', '15 3 * * *', 'select private.pedir_limpeza()');
exception when others then
  raise notice 'pg_cron indisponível (%)', sqlerrm;
end $$;

-- termos: secção 6 (conservação)
update public.conteudos
   set corpo = replace(corpo,
     'Os casos encerrados mantêm-se disponíveis para consulta e avaliação do projeto durante 5 anos, sendo depois eliminados.',
     'Os casos fechados são eliminados automaticamente 15 dias após o fecho (incluindo imagens e mensagens); 3 dias antes, o médico de família e o pediatra responsável são avisados para registarem a resposta no processo clínico do doente. Para avaliação do projeto conserva-se apenas um registo estatístico anónimo (mês, unidade, prioridade, idade, sexo, desfecho, tempos e avaliação), sem código do caso nem texto clínico.'),
       updated_at = now()
 where chave = 'privacidade';

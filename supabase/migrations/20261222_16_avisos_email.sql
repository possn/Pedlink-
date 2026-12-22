-- v30 (sugestões da equipa, 2026-12-22):
-- 1) avisos por email aos pediatras (ligados por defeito) quando recebem um caso novo,
--    um encaminhamento ou a atribuição de um caso; o envio é feito pela função "push".
-- 2) o desfecho "Enviar ao Serviço de Urgência" deixa de ser opção (a app não é para urgências);
--    os casos antigos com esse desfecho mantêm-no.

alter table public.perfis add column if not exists email_avisos boolean not null default true;

-- aviso quando um pediatra é designado responsável por outra pessoa
create or replace function private.aviso_atribuicao() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.pediatra_id is not null
     and new.pediatra_id is distinct from old.pediatra_id
     and new.pediatra_id is distinct from (select auth.uid())
     -- o encaminhamento para um colega já envia o seu próprio aviso
     and not exists (select 1 from public.encaminhamentos e
                      where e.caso_id = new.id and e.para_id = new.pediatra_id
                        and e.created_at > now() - interval '10 seconds') then
    insert into public.notificacoes (user_id, caso_id, texto, link)
    values (new.pediatra_id, new.id,
            'Caso ' || new.codigo || ' (' || new.prioridade || ') foi-lhe atribuído como pediatra responsável',
            '#/caso/' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists casos_aviso_atribuicao on public.casos;
create trigger casos_aviso_atribuicao after update of pediatra_id on public.casos
  for each row execute function private.aviso_atribuicao();

-- novo desfecho "urgência" já não é aceite (os valores antigos ficam)
create or replace function private.desfecho_valido() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.desfecho = 'referenciar_urgencia'
     and (tg_op = 'INSERT' or old.desfecho is distinct from 'referenciar_urgencia') then
    raise exception 'O desfecho "Enviar ao Serviço de Urgência" já não está disponível: situações urgentes não são discutidas na app.';
  end if;
  return new;
end $$;
drop trigger if exists casos_desfecho_valido on public.casos;
create trigger casos_desfecho_valido before insert or update of desfecho on public.casos
  for each row execute function private.desfecho_valido();

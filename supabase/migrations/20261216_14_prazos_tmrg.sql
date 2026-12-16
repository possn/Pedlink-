-- v27 (decisão do Pedro, 2026-12-16): prazos de resposta
--   muito prioritário 30 dias, prioritário 60 dias, normal 120 dias.
-- A chave interna 'urgente' mantém-se; o nome mostrado passa a "Muito prioritário".
-- Tem de coincidir com PRAZO_H em js/app.js.
create or replace function private.prazo_horas(p text) returns integer
language sql immutable set search_path = '' as $$
  select case p when 'urgente' then 720 when 'prioritario' then 1440 else 2880 end
$$;

-- casos ainda sem resposta voltam a ser avaliados com os novos prazos
update public.casos set atraso_notificado = false
 where primeira_resposta_em is null and estado <> 'fechado' and atraso_notificado
   and created_at + make_interval(hours => private.prazo_horas(prioridade)) > now();

-- textos das notificações: nome da prioridade em português
create or replace function private.texto_notificacao() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.texto := replace(replace(new.texto, '(urgente)', '(muito prioritário)'), '(prioritario)', '(prioritário)');
  return new;
end $$;
drop trigger if exists notificacoes_texto on public.notificacoes;
create trigger notificacoes_texto before insert on public.notificacoes
  for each row execute function private.texto_notificacao();

-- instruções editadas pelo administrador (se existirem)
update public.conteudos
   set corpo = replace(corpo, 'urgente 48 horas, prioritário 7 dias, normal 30 dias', 'muito prioritário 30 dias, prioritário 60 dias, normal 120 dias'),
       updated_at = now()
 where chave = 'instrucoes' and corpo like '%urgente 48 horas%';

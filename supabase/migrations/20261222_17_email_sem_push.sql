-- v30: os avisos por email também têm de sair para quem não ativou as notificações no telemóvel
-- (era precisamente esse o objetivo). Antes, a função só era chamada se houvesse subscrição push.
create or replace function private.enviar_push() returns trigger
language plpgsql security definer set search_path = '' as $$
declare seg text;
begin
  if not exists (select 1 from public.push_subscricoes s where s.user_id = new.user_id)
     and not (new.texto ~ '^(Novo caso |Caso \S+ \([^)]*\) (encaminhado para |foi-lhe atribuído))'
              and exists (select 1 from public.perfis p
                           where p.id = new.user_id and p.papel = 'pediatra' and p.email_avisos and p.ativo)) then
    return new;
  end if;
  select valor into seg from private.config where chave = 'push_segredo';
  begin
    perform net.http_post(
      url := 'https://zkbnhyzxuymcowfepsdz.supabase.co/functions/v1/push',
      body := jsonb_build_object('id', new.id),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-pedlink-segredo', seg)
    );
  exception when others then
    raise warning 'push não enviado: %', sqlerrm;  -- nunca impede a notificação na app
  end;
  return new;
end $$;

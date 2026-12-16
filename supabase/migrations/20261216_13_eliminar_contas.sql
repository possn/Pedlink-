-- v26: administradores podem eliminar contas antigas.
-- Mensagens, imagens e encaminhamentos de quem sai ficam nos casos (autor passa a "Colega");
-- casos criados pela pessoa impedem a eliminação até serem fechados e eliminados (15 dias após o fecho).

alter table public.comentarios alter column autor_id drop not null;
alter table public.comentarios drop constraint if exists comentarios_autor_id_fkey;
alter table public.comentarios add constraint comentarios_autor_id_fkey
  foreign key (autor_id) references public.perfis(id) on delete set null;
alter table public.anexos alter column autor_id drop not null;
alter table public.anexos drop constraint if exists anexos_autor_id_fkey;
alter table public.anexos add constraint anexos_autor_id_fkey
  foreign key (autor_id) references public.perfis(id) on delete set null;
alter table public.encaminhamentos alter column criado_por drop not null;
alter table public.encaminhamentos drop constraint if exists encaminhamentos_criado_por_fkey;
alter table public.encaminhamentos add constraint encaminhamentos_criado_por_fkey
  foreign key (criado_por) references public.perfis(id) on delete set null;

create or replace function public.eliminar_utilizador(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_nome text; v_admin text; n int;
begin
  if not private.is_admin() then raise exception 'Apenas administradores'; end if;
  if p_id = (select auth.uid()) then raise exception 'Não pode eliminar a sua própria conta'; end if;
  select nome into v_nome from public.perfis where id = p_id;
  if v_nome is null then raise exception 'Conta não encontrada'; end if;
  select count(*) into n from public.casos where criado_por = p_id;
  if n > 0 then
    raise exception 'Esta conta ainda tem % caso(s) na app. Os casos são eliminados 15 dias após o fecho; depois disso já pode eliminar a conta. Entretanto pode desativá-la.', n
      using errcode = 'P0001';
  end if;
  select nome into v_admin from public.perfis where id = (select auth.uid());
  delete from auth.users where id = p_id;      -- perfil, subscrições, notificações e avaliações em cascata
  delete from public.perfis where id = p_id;   -- perfil sem utilizador associado
  insert into public.notificacoes (user_id, texto, link)
  select p.id, 'Conta de ' || v_nome || ' eliminada por ' || coalesce(v_admin, 'administrador') || '.', '#/admin/utilizadores'
    from public.perfis p where p.is_admin and p.ativo and p.id <> (select auth.uid());
end $$;
revoke all on function public.eliminar_utilizador(uuid) from public, anon;
grant execute on function public.eliminar_utilizador(uuid) to authenticated;

do $$ begin
  raise notice 'pode apagar auth.users: %', has_table_privilege('auth.users', 'DELETE');
end $$;

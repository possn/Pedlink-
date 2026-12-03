-- A Edge Function "limpeza" usa o papel service_role, que nos projetos Supabase recentes
-- não tem permissões por defeito nas tabelas públicas.
grant usage on schema public to service_role;
grant select, delete on public.casos to service_role;

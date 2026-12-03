// Elimina os casos fechados há mais de 15 dias: primeiro as imagens no Storage, depois o caso
// (mensagens, anexos, avaliações, encaminhamentos e notificações são apagados em cascata;
// um trigger guarda antes um registo estatístico anónimo).
// Chamada diariamente pela base de dados (pg_cron -> private.pedir_limpeza) com um segredo partilhado.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const SEGREDO = Deno.env.get('PUSH_SEGREDO') ?? '';
const DIAS = 15;
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST' || !SEGREDO || req.headers.get('x-pedlink-segredo') !== SEGREDO) {
    return new Response('forbidden', { status: 403 });
  }
  const limite = new Date(Date.now() - DIAS * 86400000).toISOString();
  const { data: casos, error } = await sb.from('casos').select('id').eq('estado', 'fechado').lt('fechado_em', limite).limit(200);
  if (error) return json({ erro: 'consulta' }, 500);
  if (!casos?.length) return json({ apagados: 0 });

  let apagados = 0, imagens = 0;
  for (const { id } of casos) {
    // todas as imagens da pasta do caso (com ou sem registo em public.anexos)
    const { data: objs, error: e1 } = await sb.storage.from('anexos').list(id, { limit: 1000 });
    if (e1) { console.error('listar imagens falhou'); continue; }
    const paths = (objs ?? []).map((o) => `${id}/${o.name}`);
    if (paths.length) {
      const { error: e2 } = await sb.storage.from('anexos').remove(paths);
      if (e2) { console.error('apagar imagens falhou'); continue; } // não apaga o caso sem apagar as imagens
      imagens += paths.length;
    }
    const { error: e3 } = await sb.from('casos').delete().eq('id', id).eq('estado', 'fechado');
    if (e3) { console.error('apagar caso falhou'); continue; }
    apagados++;
  }
  return json({ apagados, imagens });
});

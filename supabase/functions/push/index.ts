// Envia as notificações do PedLink para os telemóveis (Web Push).
// Chamada pela base de dados (trigger em public.notificacoes) com um segredo partilhado.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import nodemailer from 'npm:nodemailer@6.9.16';

const SEGREDO = Deno.env.get('PUSH_SEGREDO') ?? '';
webpush.setVapidDetails('mailto:pedlinkhff@gmail.com', Deno.env.get('VAPID_PUBLIC')!, Deno.env.get('VAPID_PRIVATE')!);
// Avisos por email aos pediatras (pedido da equipa, v30). A palavra-passe de aplicação do Gmail
// fica no segredo SMTP_PASS das Edge Functions; sem ele, os emails simplesmente não são enviados.
const SMTP_USER = Deno.env.get('SMTP_USER') || 'pedlinkhff@gmail.com';
const SMTP_PASS = (Deno.env.get('SMTP_PASS') ?? '').replace(/\s/g, '');
const APP_URL = 'https://possn.github.io/Pedlink-/';
const correio = SMTP_PASS ? nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: SMTP_USER, pass: SMTP_PASS } }) : null;
// só casos novos, encaminhamentos e atribuições geram email
const PARA_EMAIL = /^(Novo caso |Caso \S+ \([^)]*\) (encaminhado para |foi-lhe atribuído))/;

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method !== 'POST' || !SEGREDO || req.headers.get('x-pedlink-segredo') !== SEGREDO) {
    return new Response('forbidden', { status: 403 });
  }
  const { id } = await req.json().catch(() => ({}));
  if (!id) return new Response('sem id', { status: 400 });

  const { data: n, error } = await sb.from('notificacoes').select('id, user_id, texto, link').eq('id', id).maybeSingle();
  if (error || !n) return new Response('notificação não encontrada', { status: 404 });
  const { data: subs } = await sb.from('push_subscricoes').select('id, endpoint, p256dh, auth').eq('user_id', n.user_id);

  // No ecrã bloqueado não mostrar texto clínico: "Novo caso PL-… (prioridade): motivo" -> só código e prioridade.
  const corpo = String(n.texto).replace(/^(Novo caso [^:]+):[\s\S]*$/, '$1').slice(0, 180);
  const payload = JSON.stringify({ title: 'PedLink', body: corpo, url: n.link || '#/notificacoes', tag: n.link || undefined });
  let enviados = 0;
  await Promise.all((subs ?? []).map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400, urgency: 'high' });
      enviados++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await sb.from('push_subscricoes').delete().eq('id', s.id); // subscrição expirada
      else console.error('push falhou', code);
    }
  }));
  let email: boolean | string = correio ? false : 'sem SMTP_PASS';
  if (correio && PARA_EMAIL.test(String(n.texto))) {
    const { data: p } = await sb.from('perfis').select('email, papel, email_avisos, ativo').eq('id', n.user_id).maybeSingle();
    if (!(p?.email && p.papel === 'pediatra' && p.email_avisos && p.ativo)) email = 'destinatário sem avisos por email';
    else {
      const url = APP_URL + (n.link || '#/notificacoes');
      try {
        await correio.sendMail({
          from: `"PedLink" <${SMTP_USER}>`, to: p.email, subject: 'PedLink: ' + corpo,
          text: `${corpo}.\n\nAbra o caso na app: ${url}\n\nPor confidencialidade, a informação clínica só está disponível na app.\nPode desligar estes emails em "O meu perfil".`,
          html: `<p>${corpo.replace(/[<>&]/g, '')}.</p><p><a href="${url}">Abrir o caso no PedLink</a></p><p style="color:#666;font-size:12px">Por confidencialidade, a informação clínica só está disponível na app. Pode desligar estes emails em "O meu perfil".</p>`,
        });
        email = true;
      } catch (e) { email = 'falhou: ' + String((e as Error).message || e).replace(/\S+@\S+/g, '[email]').slice(0, 100); console.error('email falhou', email); }
    }
  }
  return new Response(JSON.stringify({ enviados, email }), { headers: { 'Content-Type': 'application/json' } });
});

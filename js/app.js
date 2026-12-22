import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

// ---------------------------------------------------------------------------
// Constantes
// ---------------------------------------------------------------------------
const ESTADOS = {
  novo: 'Novo',
  em_analise: 'Em análise',
  subespecialidade: 'Discussão com subespecialidade',
  respondido: 'Respondido na app',
  reuniao_agendada: 'Reunião agendada',
  fechado: 'Fechado',
};
const PRIORIDADES = { urgente: 'Muito prioritário', prioritario: 'Prioritário', normal: 'Normal' };
const PRIO_ORDEM = { urgente: 0, prioritario: 1, normal: 2 };
// Prazo da 1.ª resposta da pediatria (horas) — igual a private.prazo_horas() na base de dados
const PRAZO_H = { urgente: 720, prioritario: 1440, normal: 2880 };
const PRAZO_TXT = { urgente: '30 dias', prioritario: '60 dias', normal: '120 dias' };
function prazoCaso(c) {
  const limite = new Date(new Date(c.created_at).getTime() + PRAZO_H[c.prioridade] * 3600000);
  const pendente = !c.primeira_resposta_em && c.estado !== 'fechado';
  const atraso = pendente ? (Date.now() - limite) / 3600000 : 0;
  return { limite, pendente, atrasado: pendente && atraso > 0, atrasoTxt: atraso >= 48 ? Math.floor(atraso / 24) + ' dias' : Math.max(1, Math.round(atraso)) + ' h' };
}
const DESFECHOS = {
  referenciar: 'Referenciar à consulta hospitalar',
  nao_referenciar: 'Não referenciar',
  seguimento_mgf: 'Manter seguimento em MGF com orientação',
  referenciar_urgencia: 'Enviar ao Serviço de Urgência',
};
const AREAS = ['Geral', 'Alergologia', 'Cardiologia', 'Cirurgia pediátrica', 'Desenvolvimento', 'Endocrinologia',
  'Gastroenterologia', 'Hematologia', 'Infecciologia', 'Nefrologia', 'Neonatologia', 'Neurologia', 'Nutrição',
  'Oncologia', 'Ortopedia', 'Pneumologia', 'Reumatologia', 'Saúde mental / Pedopsiquiatria', 'Adolescência', 'Outra'];
const SUBESP = AREAS.filter(a => !['Geral', 'Outra'].includes(a));
const TIPOS_UNIDADE = ['USF', 'UCSP', 'UCC', 'USP', 'URAP', 'Hospital', 'Outra'];

// ---------------------------------------------------------------------------
// Utilitários
// ---------------------------------------------------------------------------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtData = (d) => d ? new Date(d).toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
const fmtDataHora = (d) => d ? new Date(d).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const idadeTxt = (c) => `${c.idade_valor} ${c.idade_valor === 1 ? { dias: 'dia', semanas: 'semana', meses: 'mês', anos: 'ano' }[c.idade_unidade] : c.idade_unidade}`;
const sexoTxt = (s) => ({ F: 'Feminino', M: 'Masculino', Indeterminado: 'Indeterminado' }[s] || s);
const unidadeTxt = (u) => u ? `${u.tipo && !u.nome.startsWith(u.tipo) ? u.tipo + ' ' : ''}${u.nome}` : '—';
const toLocalInput = (d) => { if (!d) return ''; const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };

function icon(name) {
  const p = {
    casos: '<path d="M4 5h16v14H4z"/><path d="M8 9h8M8 13h5"/>',
    novo: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    docs: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>',
    sino: '<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    admin: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    perfil: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="3"/><path d="M6.5 18.5c1.5-2 3.4-3 5.5-3s4 1 5.5 3"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    sair: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
    voltar: '<path d="M15 6l-6 6 6 6"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    escudo: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
    cal: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
    grupo: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.6c2.6.1 4.6 1.8 5.3 4.9"/>',
    predio: '<path d="M4 21V5l8-2v18M12 8h8v13M2 21h20"/><path d="M7 8h2M7 12h2M7 16h2M15 12h2M15 16h2"/>',
    email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    grafico: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    lixo: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    copiar: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
    enviar: '<path d="M5 12h13M13 6l6 6-6 6"/>',
    cadeado: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  }[name] || '';
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

let toastTimer;
function toast(msg, isErr = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'show' + (isErr ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, isErr ? 6000 : 3000);
}

function erroMsg(e) {
  const m = e?.message || String(e);
  if (/Invalid login credentials/i.test(m)) return 'Email ou palavra-passe incorretos.';
  if (/Email not confirmed/i.test(m)) return 'Ainda não confirmou o email. Verifique a caixa de correio.';
  if (/User already registered/i.test(m)) return 'Já existe uma conta com este email.';
  if (/Password should be at least/i.test(m)) return 'A palavra-passe deve ter pelo menos 8 caracteres.';
  if (/rate limit|security purposes/i.test(m)) return 'Demasiadas tentativas. Aguarde um minuto e tente de novo.';
  if (/Error sending/i.test(m)) return 'Não foi possível enviar o email. Tente daqui a alguns minutos.';
  if (/Signups not allowed for otp|User not found/i.test(m)) return 'Não existe conta com este email.';
  if (/Verificação por email não confirmada/i.test(m)) return 'O código não foi confirmado. Peça um novo código.';
  if (/row-level security/i.test(m)) return 'Sem permissão para esta ação.';
  if (/Database error saving new user/i.test(m)) return 'Registo permitido apenas com email institucional (@…min-saude.pt).';
  return m;
}

// ---------------------------------------------------------------------------
// Proteção de dados: deteção de identificadores no texto livre
// (o servidor aplica as mesmas regras de bloqueio; aqui damos feedback imediato)
// ---------------------------------------------------------------------------
function verificarTexto(t) {
  const bloqueios = [], avisos = [];
  if (!t) return { bloqueios, avisos };
  if (/(^|[^0-9])[0-9]{3}[ .-]?[0-9]{3}[ .-]?[0-9]{3}([^0-9]|$)/.test(t)) bloqueios.push('número de 9 dígitos (nº de utente, NIF ou telefone)');
  else if (/[0-9]{8,}/.test(t)) bloqueios.push('número identificativo longo');
  if (/[0-9]{8}\s?[0-9]\s?[a-z]{2}[0-9]/i.test(t)) bloqueios.push('número de Cartão de Cidadão');
  if (/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(t)) bloqueios.push('endereço de email');
  if (/(n\.?º|nº|numero|número)\s*(de\s*)?(utente|sns|processo|cc|bi)\s*[:=]?\s*[0-9]/i.test(t)) bloqueios.push('número de utente/processo');
  if (/\b\d{1,2}[\/.-]\d{1,2}[\/.-](19|20)\d{2}\b/.test(t)) avisos.push('data completa (se for a data de nascimento, retire-a; datas de exames podem ficar como mês/ano)');
  if (/\b(nasc(eu|ido|ida|imento)|d\.?\s?n\.?)\b/i.test(t) && /\b(19|20)\d{2}\b/.test(t)) avisos.push('referência a data de nascimento');
  if (/\b(rua|avenida|av\.|travessa|largo|lote|c[oó]digo postal)\b/i.test(t)) avisos.push('possível morada');
  if (/\b(chama-se|de nome|nome:|o\s+\w+\s+tem\s+\d)/i.test(t)) avisos.push('possível nome próprio');
  if (/\b(sr\.?|sra\.?|dona|d\.)\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+/.test(t)) avisos.push('possível nome de familiar');
  return { bloqueios, avisos };
}

// Ditado por voz (Web Speech API: Safari iOS 14.5+, Chrome, Edge)
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let ditado = null; // { rec, alvo, btn, base, ouviu, timer, inicio }
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function botaoDitar(alvoId) {
  return SR ? `<button type="button" class="btn secondary small mic" data-ditar="${alvoId}">${icon('mic')} <span>Ditar</span></button>` : '';
}
function limparDitado(txt) {
  txt = txt.replace(/\s*\b(ponto final|ponto)\b/gi, '.').replace(/\s*\bvírgula\b/gi, ',').replace(/\s*\b(nova linha|parágrafo)\b\s*/gi, '\n');
  return txt.replace(/([.!?]\s+|\n)(\p{Ll})/gu, (m, p1, l) => p1 + l.toUpperCase());
}
function juntarDitado(antes, txt) {
  txt = limparDitado(txt.trim());
  if (!txt) return antes;
  const sep = !antes || /[\s\n]$/.test(antes) ? '' : ' ';
  if (!antes || /[.!?\n]\s*$/.test(antes)) txt = txt.charAt(0).toUpperCase() + txt.slice(1);
  return antes + sep + txt;
}
// Um único motor de reconhecimento, em modo contínuo, para todo o formulário.
// No Safari iOS só a primeira ativação da página é fiável; por isso, ao mudar de campo,
// o motor NÃO é parado: o texto que vai chegando passa simplesmente a ser escrito no campo novo.
let motor = null, motorAtivo = false, motorParando = false, pausaTimer = null, ultimoFull = '', ultimoN = 0;
// Diagnóstico no iPhone (v13): 1.º campo "início → microfone → voz → texto"; 2.º campo "início → microfone" e nada mais.
// Ou seja, o Safari iOS não volta a reconhecer quando se reutiliza o mesmo motor. Agora:
//  1) cada arranque usa um motor NOVO, e só depois de o anterior ter terminado;
//  2) no iPhone, "Parar" apenas pausa (o motor continua aberto ~45 s, a ignorar o que ouve),
//     para que o campo seguinte continue no mesmo motor sem reiniciar.
function uiDitado(d, estado) {
  d.btn.classList.toggle('on', estado !== 'off'); d.btn.classList.toggle('ouvir', estado === 'ouvir');
  d.btn.querySelector('span').textContent = estado === 'off' ? 'Ditar' : 'Parar';
}
function traco(d, ev) {
  if (!d) return;
  d.trace.push(ev);
  let el = d.alvo.parentElement.querySelector('.ditlog');
  if (!el) { el = document.createElement('div'); el.className = 'ditlog'; d.alvo.insertAdjacentElement('afterend', el); }
  el.textContent = 'Ditado: ' + d.trace.slice(-9).join(' → ');
}
function pararMotor() {
  clearTimeout(pausaTimer); pausaTimer = null;
  if (motor && motorAtivo && !motorParando) { motorParando = true; try { motor.stop(); } catch { /* ignore */ } }
}
function pararDitado(aviso, pausa = false) {
  if (!ditado) { if (!pausa) pararMotor(); return; }
  const d = ditado; ditado = null;
  clearTimeout(d.timer);
  if (pausa && motorAtivo && !motorParando) {
    clearTimeout(pausaTimer); pausaTimer = setTimeout(pararMotor, 45000);
    traco(d, 'pausa');
  } else { pararMotor(); traco(d, 'parado'); }
  uiDitado(d, 'off');
  if (aviso) toast(aviso, true);
}
const AVISO_TECLADO = IOS
  ? 'O ditado não respondeu. No iPhone use o microfone 🎤 do teclado: toque no campo e depois no 🎤 junto à barra de espaço.'
  : 'O ditado não respondeu. Verifique a permissão do microfone ou escreva o texto.';
function criarMotor() {
  const rec = new SR();
  rec.lang = 'pt-PT';
  rec.continuous = true;
  rec.interimResults = true;  // o Safari iOS por vezes só entrega resultados intermédios
  const meu = () => rec === motor;
  rec.onstart = () => { if (!meu()) return; ultimoFull = ''; ultimoN = 0; traco(ditado, 'início'); };
  rec.onaudiostart = () => { if (!meu()) return; if (ditado) uiDitado(ditado, 'ouvir'); traco(ditado, 'microfone'); };
  rec.onsoundstart = () => { if (meu()) traco(ditado, 'som'); };
  rec.onspeechstart = () => { if (meu()) traco(ditado, 'voz'); };
  rec.onnomatch = () => { if (meu()) traco(ditado, 'não percebido'); };
  rec.onresult = (ev) => {
    if (!meu()) return;
    const partes = [];
    for (let i = 0; i < ev.results.length; i++) partes.push(ev.results[i][0].transcript.trim());
    const full = partes.join(' ');
    ultimoFull = full; ultimoN = ev.results.length;
    const d = ditado;
    if (!d) return; // em pausa: ignora
    if (!d.ouviu) traco(d, 'texto');
    d.ouviu = true; clearTimeout(d.timer);
    const seg = d.prefixo && full.startsWith(d.prefixo) ? full.slice(d.prefixo.length) : partes.slice(d.desde).join(' ');
    d.alvo.value = juntarDitado(d.base, seg).slice(0, d.alvo.maxLength > 0 ? d.alvo.maxLength : undefined);
    d.alvo.dispatchEvent(new Event('input', { bubbles: true }));
  };
  rec.onerror = (ev) => {
    if (!meu()) return;
    const d = ditado;
    traco(d, 'erro ' + ev.error);
    if (!d) return;
    if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
      pararDitado(IOS && (navigator.standalone || matchMedia('(display-mode: standalone)').matches)
        ? 'O ditado da app não funciona na app do ecrã principal do iPhone. Use o microfone 🎤 do teclado, ou abra o PedLink no Safari.'
        : 'Sem permissão para microfone/reconhecimento de voz. Autorize nas Definições (Safari › Microfone) ou use o 🎤 do teclado.');
    } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
      pararDitado('Ditado interrompido (' + ev.error + '). ' + (IOS ? 'Pode usar o 🎤 do teclado.' : ''));
    }
  };
  rec.onend = () => {
    if (!meu()) return;
    motorAtivo = false; motorParando = false; clearTimeout(pausaTimer); pausaTimer = null;
    const d = ditado;
    traco(d, 'fim');
    if (!d) return;
    if (d.arrancou && !d.ouviu && Date.now() - d.inicio > 9000) return pararDitado(AVISO_TECLADO);
    setTimeout(arrancarMotor, 250); // terminou (silêncio ou mudança de campo): novo motor no campo atual
  };
  return rec;
}
function arrancarMotor() {
  const d = ditado;
  if (!d || motorAtivo) return;
  d.base = d.alvo.value; d.prefixo = ''; d.desde = 0; d.arrancou = true;
  motor = criarMotor(); motorAtivo = true; motorParando = false;
  try { motor.start(); }
  catch (err) { motorAtivo = false; traco(d, 'falhou ' + (err.name || '')); pararDitado('Não foi possível iniciar o ditado. ' + (IOS ? 'Use o 🎤 do teclado.' : '')); }
}
function ligarDitado(root) {
  if (!SR) return;
  $$('[data-ditar]', root).forEach(btn => btn.onclick = () => {
    const alvo = document.getElementById(btn.dataset.ditar);
    if (ditado && ditado.btn === btn) return pararDitado(null, IOS);
    if (ditado) { clearTimeout(ditado.timer); uiDitado(ditado, 'off'); traco(ditado, 'mudou'); }
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); // teclado aberto compete pelo microfone
    clearTimeout(pausaTimer); pausaTimer = null;
    const d = { alvo, btn, ouviu: false, inicio: Date.now(), trace: [], base: alvo.value, prefixo: ultimoFull, desde: ultimoN, arrancou: false };
    ditado = d;
    uiDitado(d, motorAtivo && !motorParando ? 'ouvir' : 'on');
    d.timer = setTimeout(() => { if (ditado === d && !d.ouviu) pararDitado(AVISO_TECLADO); }, 12000);
    if (motorAtivo && !motorParando) traco(d, 'mesmo motor');            // continua no motor já aberto
    else if (motorAtivo) {                                                // a terminar: arranca o novo quando acabar
      traco(d, 'à espera');
      setTimeout(() => { if (ditado === d && !d.arrancou) { motorAtivo = false; motorParando = false; arrancarMotor(); } }, 1200);
    } else arrancarMotor();
  });
}

// Reprocessa imagens num canvas: remove EXIF/GPS/metadados e reduz tamanho
async function anonimizarImagem(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new Error('Formato de imagem não suportado neste dispositivo. Tire a fotografia em JPG ou faça captura de ecrã.'); }
  const max = 2000;
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return await new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Falha ao processar imagem')), 'image/jpeg', 0.85));
}

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
const app = $('#app');
const st = { session: null, perfil: null, unidades: [], aces: [], naoLidas: 0 };
const isPed = () => st.perfil && (st.perfil.papel === 'pediatra' || st.perfil.is_admin);
const isAdmin = () => !!st.perfil?.is_admin;
const isPedGeral = () => !!st.perfil && (st.perfil.is_admin || (st.perfil.papel === 'pediatra' && st.perfil.pediatria_geral !== false));
const subespTxt = (p) => p?.papel === 'pediatra' && p.subespecialidades?.length ? p.subespecialidades.join(', ') : '';

if (!SUPABASE_URL || !SUPABASE_KEY) {
  app.innerHTML = `<div class="auth"><div class="card"><div class="logo"><img src="icons/logo.svg" alt=""><b>PedLink</b></div>
    <div class="alert warn">A app ainda não está ligada à base de dados. Preencha <code>js/config.js</code> com o URL e a chave pública do projeto Supabase.</div></div></div>`;
  throw new Error('config em falta');
}

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
});

async function carregarUnidades() {
  const [{ data: aces }, { data: unid }] = await Promise.all([
    sb.from('aces').select('*').order('nome'),
    sb.from('unidades').select('*, aces(nome, uls)').order('nome'),
  ]);
  st.aces = aces || [];
  st.unidades = unid || [];
}

async function carregarPerfil() {
  const { data, error } = await sb.from('perfis').select('*, unidades(id, nome, tipo, aces(nome))').eq('id', st.session.user.id).maybeSingle();
  if (error) throw error;
  st.perfil = data;
}

function opcoesUnidades(selecionada, { apenasAtivas = true, vazio = 'Selecione a unidade…', hospitais = false } = {}) {
  let html = `<option value="">${esc(vazio)}</option>`;
  for (const a of st.aces) {
    const us = st.unidades.filter(u => u.aces_id === a.id && (!apenasAtivas || u.ativo || u.id === selecionada)
      && ((u.tipo === 'Hospital') === hospitais));
    if (!us.length) continue;
    html += `<optgroup label="${esc(a.nome)}">` + us.map(u =>
      `<option value="${u.id}" ${u.id === selecionada ? 'selected' : ''}>${esc(unidadeTxt(u))}${u.centro_saude ? ' — ' + esc(u.centro_saude) : ''}</option>`).join('') + '</optgroup>';
  }
  return html;
}

function opcoesHospitais(selecionado) {
  const hs = st.unidades.filter(u => u.tipo === 'Hospital' && u.ativo);
  return hs.map(u => `<option value="${u.id}" ${u.id === selecionado || (!selecionado && hs[0] === u) ? 'selected' : ''}>${esc(u.nome)}</option>`).join('')
    + `<option value="outro" ${hs.length === 0 ? 'selected' : ''}>Outro hospital…</option>`;
}

// ---------------------------------------------------------------------------
// Autenticação
// ---------------------------------------------------------------------------
function ecraAuth(modo = 'entrar', aviso = '') {
  app.innerHTML = `
  <div class="auth"><div class="card">
    <div class="logo"><img src="icons/logo.svg" alt=""><div><b>PedLink</b><div class="muted small">Pediatria em rede com os Cuidados de Saúde Primários</div></div></div>
    <div class="tabs" role="tablist">
      <button data-m="entrar" class="${modo === 'entrar' ? 'active' : ''}">Entrar</button>
      <button data-m="registar" class="${modo === 'registar' ? 'active' : ''}">Criar conta</button>
      <button data-m="recuperar" class="${modo === 'recuperar' ? 'active' : ''}">Recuperar acesso</button>
    </div>
    ${aviso ? `<div class="alert info">${aviso}</div>` : ''}
    <div id="authform"></div>
  </div></div>`;
  $$('.tabs button', app).forEach(b => b.onclick = () => ecraAuth(b.dataset.m));
  const f = $('#authform');

  if (modo === 'entrar') {
    f.innerHTML = `<form id="fl" method="post" action="#">
      <div class="field"><label for="em">Email institucional</label><input id="em" name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" required value="${esc(lerLocal('pedlink-email'))}"></div>
      <div class="field"><label for="pw">Palavra-passe</label><input id="pw" name="password" type="password" autocomplete="current-password" required></div>
      <button class="btn" style="width:100%">Entrar</button></form>`;
    $('#fl').onsubmit = async (e) => {
      e.preventDefault();
      const btn = e.submitter; btn.disabled = true;
      const email = $('#em').value.trim(), password = $('#pw').value;
      const { error } = await sb.auth.signInWithPassword({ email, password });
      btn.disabled = false;
      if (error && /Email not confirmed/i.test(error.message || '')) {
        await sb.auth.resend({ type: 'signup', email }).catch(() => {});
        return ecraCodigo(email, 'signup', 'A sua conta ainda não foi confirmada. Enviámos um código para o seu email.');
      }
      if (error) return toast(erroMsg(error), true);
      guardarLocal('pedlink-email', email);
      guardarCredencial(email, password);
    };
  }

  if (modo === 'registar') {
    f.innerHTML = `<form id="fr" method="post" action="#">
      <div class="field"><label for="rn">Nome profissional</label><input id="rn" required maxlength="120" placeholder="Dr.ª Ana Silva"></div>
      <div class="field"><label for="re">Email institucional <span class="hint">(@…min-saude.pt)</span></label><input id="re" name="email" type="email" required autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false"></div>
      <div class="field"><label for="rp">Palavra-passe <span class="hint">(mín. 8 caracteres)</span></label><input id="rp" name="new-password" type="password" minlength="8" required autocomplete="new-password"></div>
      <div class="field"><label>Perfil</label>
        <div class="seg">
          <label><input type="radio" name="papel" value="mgf" checked> Medicina Geral e Familiar</label>
          <label><input type="radio" name="papel" value="pediatra"> Pediatria hospitalar</label>
        </div></div>
      <div class="field" id="campoUnid"><label for="ru">Unidade de saúde</label><select id="ru" required>${opcoesUnidades(null)}</select>
        <div class="muted small">Não encontra a sua unidade? Escolha a mais próxima e peça ao administrador para a corrigir.</div></div>
      <div id="campoServ" hidden>
        <div class="field"><label for="rh">Hospital</label><select id="rh">${opcoesHospitais(null)}</select></div>
        <div class="field" id="campoOutroH" hidden><label for="rho">Nome do hospital</label><input id="rho" maxlength="120"></div>
        <div class="field"><label for="rs">Serviço / área <span class="hint">(opcional)</span></label><input id="rs" maxlength="120" placeholder="Pediatria, Neonatologia, Cardiologia Pediátrica…"></div>
      </div>
      <label class="check small" style="margin-bottom:12px"><input type="checkbox" required> Comprometo-me a não introduzir dados que identifiquem doentes. Os termos completos são apresentados no primeiro acesso.</label>
      <div class="alert info small">A conta fica pendente até ser aprovada por um administrador do projeto.</div>
      <button class="btn" style="width:100%">Criar conta</button></form>`;
    const sync = () => {
      const ped = $('input[name=papel]:checked').value === 'pediatra';
      $('#campoUnid').hidden = ped; $('#ru').required = !ped;
      $('#campoServ').hidden = !ped;
      $('#campoOutroH').hidden = !(ped && $('#rh').value === 'outro'); $('#rho').required = ped && $('#rh').value === 'outro';
    };
    $('#rh').onchange = sync;
    $$('input[name=papel]').forEach(r => r.onchange = sync);
    $('#fr').onsubmit = async (e) => {
      e.preventDefault();
      const btn = e.submitter; btn.disabled = true;
      try {
        const email = $('#re').value.trim().toLowerCase();
        const { data: ok } = await sb.rpc('email_permitido', { e: email });
        if (ok === false) throw new Error('Registo permitido apenas com email institucional (@…min-saude.pt).');
        const papel = $('input[name=papel]:checked').value;
        const hId = papel === 'pediatra' && $('#rh').value && $('#rh').value !== 'outro' ? $('#rh').value : null;
        const hNome = papel !== 'pediatra' ? '' : hId ? unidadeTxt(st.unidades.find(u => u.id === hId)) : $('#rho').value.trim();
        const serv = papel === 'pediatra' ? [$('#rs').value.trim(), hNome].filter(Boolean).join(' · ') : null;
        const { error } = await sb.auth.signUp({
          email, password: $('#rp').value,
          options: {
            emailRedirectTo: location.origin + location.pathname,
            data: { nome: $('#rn').value.trim(), papel, unidade_id: papel === 'mgf' ? $('#ru').value : hId, servico: serv },
          },
        });
        if (error) throw error;
        { const { data: sess } = await sb.auth.getSession(); if (sess?.session) { arrancar(); return; } }
        ecraCodigo(email, 'signup', 'Conta criada. Enviámos um código de 6 dígitos para o seu email institucional: introduza-o para confirmar que o email é seu.');
      } catch (err) { toast(erroMsg(err), true); btn.disabled = false; }
    };
  }

  if (modo === 'recuperar') {
    f.innerHTML = `<form id="fp"><div class="field"><label for="pe">Email institucional</label><input id="pe" type="email" required></div>
      <button class="btn" style="width:100%">Enviar ligação de recuperação</button></form>`;
    $('#fp').onsubmit = async (e) => {
      e.preventDefault();
      const { error } = await sb.auth.resetPasswordForEmail($('#pe').value.trim(), { redirectTo: location.origin + location.pathname + '#/nova-password' });
      if (error) return toast(erroMsg(error), true);
      ecraAuth('entrar', 'Se o email estiver registado, receberá uma ligação para definir nova palavra-passe.');
    };
  }
}

function ecraNovaPassword() {
  app.innerHTML = `<div class="auth"><div class="card"><div class="logo"><img src="icons/logo.svg" alt=""><b>PedLink</b></div>
    <h2>Definir nova palavra-passe</h2>
    <form id="fn"><div class="field"><label for="np">Nova palavra-passe</label><input id="np" name="new-password" type="password" minlength="8" required autocomplete="new-password"></div>
    <button class="btn">Guardar</button></form></div></div>`;
  $('#fn').onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await sb.auth.updateUser({ password: $('#np').value });
    await sb.rpc('marcar_verificado').then(() => {}, () => {});
    if (error) return toast(erroMsg(error), true);
    toast('Palavra-passe atualizada.');
    location.hash = '#/casos'; arrancar();
  };
}

// ---------------------------------------------------------------------------
// Verificação por código enviado para o email (na inscrição e de 30 em 30 dias).
// O servidor exige-a: sem verificação válida as regras de acesso não deixam ver casos.
// ---------------------------------------------------------------------------
const DIAS_VERIFICACAO = 30;
function verificacaoValida(p) {
  return !!p?.verificado_em && Date.now() - new Date(p.verificado_em).getTime() < (DIAS_VERIFICACAO * 86400000 - 60000);
}
async function enviarCodigo(email, tipo) {
  const { error } = tipo === 'signup'
    ? await sb.auth.resend({ type: 'signup', email })
    : await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error) throw error;
  guardarLocal('pedlink-codigo-' + email, String(Date.now()));
}
async function pedirCodigoMensal() {
  const email = st.perfil?.email || st.session?.user?.email;
  const ultimo = Number(lerLocal('pedlink-codigo-' + email) || 0);
  let aviso = st.perfil?.verificado_em
    ? `Por segurança, de ${DIAS_VERIFICACAO} em ${DIAS_VERIFICACAO} dias confirmamos que é mesmo o(a) titular da conta. Enviámos um código de 6 dígitos para o seu email institucional.`
    : 'Para proteger os casos, confirmamos o acesso com um código enviado para o seu email institucional. Enviámos agora um código de 6 dígitos.';
  if (Date.now() - ultimo > 15 * 60000) {
    try { await enviarCodigo(email, 'email'); }
    catch (e) { aviso = 'Não foi possível enviar o código agora (' + erroMsg(e) + '). Toque em "Enviar novo código" daqui a um minuto.'; }
  } else aviso = 'Já lhe enviámos um código há menos de 15 minutos: use o último email recebido (veja também o Spam).';
  ecraCodigo(email, 'email', aviso);
}
function ecraCodigo(email, tipo, aviso) {
  app.innerHTML = `<div class="auth"><div class="card"><div class="logo"><img src="icons/logo.svg" alt=""><b>PedLink</b></div>
    <h2>Código de verificação</h2>
    <div class="alert info small">${esc(aviso)}<br><span class="muted">Enviado para <b>${esc(email)}</b>. Pode demorar 1 a 2 minutos; veja também o Spam.</span></div>
    <form id="fcod">
      <div class="field"><label for="cod">Código</label>
        <input id="cod" name="one-time-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,8}" maxlength="8" required placeholder="000000" style="font-size:1.6rem;letter-spacing:.3em;text-align:center"></div>
      <button class="btn" style="width:100%">Confirmar</button>
    </form>
    <div class="actions" style="margin-top:12px"><button class="btn secondary small" id="codRe">Enviar novo código</button><button class="btn secondary small" id="codSair">Sair</button></div>
  </div></div>`;
  $('#cod').focus();
  $('#fcod').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.submitter; btn.disabled = true;
    const token = $('#cod').value.replace(/\D/g, '');
    const { error } = await sb.auth.verifyOtp({ email, token, type: tipo === 'signup' ? 'signup' : 'email' });
    if (error) { btn.disabled = false; return toast(/expired|invalid/i.test(error.message || '') ? 'Código errado ou expirado. Confirme ou peça um novo.' : erroMsg(error), true); }
    const { error: e2 } = await sb.rpc('marcar_verificado');
    if (e2) { btn.disabled = false; return toast(erroMsg(e2), true); }
    toast('Email confirmado.');
    arrancar();
  };
  $('#codRe').onclick = async (e) => {
    e.target.disabled = true;
    try { await enviarCodigo(email, tipo); toast('Novo código enviado.'); }
    catch (err) { toast(erroMsg(err), true); }
    setTimeout(() => { e.target.disabled = false; }, 60000);
  };
  $('#codSair').onclick = () => sair();
}

function ecraPendente() {
  const p = st.perfil;
  app.innerHTML = `<div class="auth"><div class="card"><div class="logo"><img src="icons/logo.svg" alt=""><b>PedLink</b></div>
    ${!p ? `<div class="alert err">Não foi encontrado o seu perfil. Contacte o administrador do projeto.${st.perfilErro ? `<br><span class="small">Detalhe técnico: ${esc(st.perfilErro)}</span>` : ''}</div>`
      : !p.ativo ? `<div class="alert err">A sua conta foi desativada. Contacte o administrador do projeto.</div>`
      : `<div class="alert info">Olá, ${esc(p.nome)}. O seu pedido de acesso como <b>${p.papel === 'pediatra' ? 'pediatra' : 'MGF'}</b> aguarda aprovação de um administrador. Receberá acesso assim que for aprovado.</div>`}
    <div class="actions"><button class="btn secondary" id="rec">Verificar novamente</button><button class="btn secondary" id="out">Sair</button></div>
  </div></div>`;
  $('#rec').onclick = async (e) => {
    e.target.disabled = true; e.target.textContent = 'A verificar…';
    await arrancar();
    if (!st.perfil?.aprovado || !st.perfil?.ativo) toast('Ainda sem aprovação (' + new Date().toLocaleTimeString('pt-PT') + ').', true);
  };
  $('#out').onclick = () => sair();
}

// ---------------------------------------------------------------------------
// Estrutura principal (menu lateral)
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Palavra-passe: mostrar/ocultar e gravação no gestor de palavras-passe do dispositivo
// (Porta-chaves do iPhone / Google). A app nunca guarda a palavra-passe.
// ---------------------------------------------------------------------------
function lerLocal(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } }
function guardarLocal(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } }
async function guardarCredencial(id, password) {
  try { if (window.PasswordCredential) await navigator.credentials.store(new PasswordCredential({ id, password, name: id })); } catch { /* ignore */ }
}
const OLHO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const OLHO_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A9.9 9.9 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7c1.7 0 3.2-.5 4.5-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
function ligarOlhos(root = document) {
  root.querySelectorAll?.('input[type="password"]:not([data-olho])').forEach(inp => {
    inp.dataset.olho = '1';
    const w = document.createElement('div'); w.className = 'pwwrap';
    inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'olho'; b.innerHTML = OLHO; b.setAttribute('aria-label', 'Mostrar palavra-passe');
    b.onclick = () => {
      const ver = inp.type === 'password';
      inp.type = ver ? 'text' : 'password';
      b.innerHTML = ver ? OLHO_X : OLHO; b.setAttribute('aria-label', ver ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe');
      inp.focus({ preventScroll: true });
    };
    w.appendChild(b);
    // antes de submeter volta a ocultar, para o gestor de palavras-passe reconhecer o campo
    inp.form?.addEventListener('submit', () => { inp.type = 'password'; b.innerHTML = OLHO; }, true);
  });
}
new MutationObserver(() => ligarOlhos()).observe(document.body, { childList: true, subtree: true });

async function sair(msg) {
  try { await desativarPush(); } catch { /* ignore */ }
  try { await sb.auth.signOut({ scope: 'local' }); } catch { /* ignore */ }
  st.session = null; st.perfil = null;
  history.replaceState(null, '', location.pathname);
  ecraAuth('entrar', msg || 'Sessão terminada. Outra pessoa pode agora entrar ou criar conta.');
}

function shell() {
  const p = st.perfil;
  app.innerHTML = `
  <div class="shell" id="shell">
    <div class="scrim" id="scrim"></div>
    <aside class="sidebar" aria-label="Menu">
      <a class="brand" href="#/casos"><img src="icons/logo.svg" alt="">PedLink</a>
      <nav class="nav">
        <a href="#/casos" data-r="casos">${icon('casos')} Casos</a>
        <a href="#/novo" data-r="novo">${icon('novo')} Novo caso</a>
        <a href="#/instrucoes" data-r="instrucoes">${icon('info')} Como funciona</a>
        <a href="#/projeto" data-r="projeto">${icon('docs')} Projeto e critérios</a>
        <a href="#/privacidade" data-r="privacidade">${icon('escudo')} Privacidade e termos</a>
        <a href="#/notificacoes" data-r="notificacoes">${icon('sino')} Notificações <span class="count" id="nCount" hidden></span></a>
        ${isAdmin() ? `<a href="#/admin" data-r="admin">${icon('admin')} Administração</a>` : ''}
        <div class="sep"></div>
        <a href="#/perfil" data-r="perfil">${icon('perfil')} O meu perfil</a>
        <a href="#" id="sairNav">${icon('sair')} Sair</a>
      </nav>
      <div class="who"><b>${esc(p.nome)}</b><br><span class="muted">${isPed() ? 'Pediatria' + (p.servico ? ' · ' + esc(p.servico) : '') : esc(unidadeTxt(p.unidades))}${p.is_admin ? ' · admin' : ''}</span><div class="muted" style="font-size:.72rem;margin-top:4px">versão 30</div></div>
    </aside>
    <div>
      <header class="topbar"><button class="iconbtn" id="menuBtn" aria-label="Abrir menu">${icon('menu')}</button>
        <a class="brand" href="#/casos"><img src="icons/logo.svg" alt="">PedLink</a></header>
      <main class="main" id="view"></main>
    </div>
  </div>`;
  $('#sairNav').onclick = (e) => { e.preventDefault(); sair(); };
  $('#menuBtn').onclick = () => $('#shell').classList.add('open');
  $('#scrim').onclick = () => $('#shell').classList.remove('open');
  atualizarContador();
}

async function atualizarContador() {
  if (!st.perfil) return;
  const { count } = await sb.from('notificacoes').select('id', { count: 'exact', head: true }).eq('lida', false);
  st.naoLidas = count || 0;
  const el = $('#nCount');
  if (el) { el.hidden = !st.naoLidas; el.textContent = st.naoLidas; }
  if ('setAppBadge' in navigator) (st.naoLidas ? navigator.setAppBadge(st.naoLidas) : navigator.clearAppBadge()).catch(() => {});
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------
async function route() {
  if (!st.perfil) return;
  const h = location.hash.replace(/^#\/?/, '') || 'casos';
  const [r, id, sub] = h.split('/');
  $('#shell')?.classList.remove('open');
  pararDitado();
  $$('.nav a').forEach(a => a.classList.toggle('active', a.dataset.r === r || (r === 'caso' && a.dataset.r === 'casos')));
  const v = $('#view');
  v.innerHTML = '<p class="muted">A carregar…</p>';
  window.scrollTo(0, 0);
  try {
    if (r === 'casos') await vistaCasos(v);
    else if (r === 'novo') await vistaFormCaso(v, null);
    else if (r === 'caso' && sub === 'editar') await vistaFormCaso(v, id);
    else if (r === 'caso') await vistaCaso(v, id);
    else if (r === 'projeto') await vistaProjeto(v);
    else if (r === 'privacidade') await vistaPrivacidade(v);
    else if (r === 'instrucoes') await vistaInstrucoes(v);
    else if (r === 'notificacoes') await vistaNotificacoes(v);
    else if (r === 'admin' && isAdmin()) await vistaAdmin(v, id || 'utilizadores');
    else if (r === 'perfil') await vistaPerfil(v);
    else location.hash = '#/casos';
  } catch (e) {
    console.error(e);
    v.innerHTML = `<div class="alert err">Erro: ${esc(erroMsg(e))}</div>`;
  }
  atualizarContador();
}

// ---------------------------------------------------------------------------
// Lista de casos
// ---------------------------------------------------------------------------
const filtros = { estado: 'abertos', prioridade: '', aces: '', unidade: '', meus: false, q: '', ambito: 'meus' };

async function vistaCasos(v) {
  const { data, error } = await sb.from('casos')
    .select('id, codigo, idade_valor, idade_unidade, sexo, prioridade, area, motivo, estado, desfecho, reuniao_em, primeira_resposta_em, created_at, updated_at, criado_por, pediatra_id, unidade_id, unidades(nome, tipo, aces_id, aces(nome)), pediatra:perfis!casos_pediatra_id_fkey(nome)')
    .order('created_at', { ascending: false }).limit(500);
  if (error) throw error;
  const casos = data || [];
  const ped = isPed();

  const abertos = casos.filter(c => c.estado !== 'fechado');
  const stats = ped ? `
    <div class="stats">
      <div class="stat"><b>${abertos.filter(c => c.estado === 'novo').length}</b><span>Novos por analisar</span></div>
      <div class="stat"><b style="color:var(--urg)">${abertos.filter(c => c.prioridade === 'urgente').length}</b><span>Muito prioritários em aberto</span></div>
      <div class="stat"><b style="color:${abertos.some(c => prazoCaso(c).atrasado) ? 'var(--urg)' : 'inherit'}">${abertos.filter(c => prazoCaso(c).atrasado).length}</b><span>Fora do prazo</span></div>
      <div class="stat"><b>${casos.filter(c => c.reuniao_em && new Date(c.reuniao_em) > new Date()).length}</b><span>Reuniões agendadas</span></div>
    </div>` : `
    <div class="stats">
      <div class="stat"><b>${abertos.filter(c => c.criado_por === st.perfil.id).length}</b><span>Os meus casos em aberto</span></div>
      <div class="stat"><b>${casos.filter(c => c.criado_por === st.perfil.id && ['respondido', 'reuniao_agendada'].includes(c.estado)).length}</b><span>Com resposta / reunião</span></div>
      <div class="stat"><b>${casos.filter(c => c.reuniao_em && new Date(c.reuniao_em) > new Date()).length}</b><span>Reuniões agendadas</span></div>
    </div>`;

  const unidFiltro = st.unidades.filter(u => u.tipo !== 'Hospital' && (u.ativo || u.id === filtros.unidade));
  const acesOpts = `<option value="">Todos os ACES</option>` + st.aces.filter(a => a.id === filtros.aces || unidFiltro.some(u => u.aces_id === a.id)).map(a => `<option value="${a.id}" ${filtros.aces === a.id ? 'selected' : ''}>${esc(a.nome)}</option>`).join('');
  const unidOpts = `<option value="">${filtros.aces ? 'Todas as unidades deste ACES' : 'Todas as unidades'}</option>` + st.aces
    .filter(a => !filtros.aces || a.id === filtros.aces)
    .map(a => { const us = unidFiltro.filter(u => u.aces_id === a.id); return us.length ? `<optgroup label="${esc(a.nome)}">${us
      .map(u => `<option value="${u.id}" ${filtros.unidade === u.id ? 'selected' : ''}>${esc(u.tipo + ' ' + u.nome)}</option>`).join('')}</optgroup>` : ''; }).join('');

  v.innerHTML = `
    <div class="row" style="align-items:center;margin-bottom:12px"><h1 style="margin:0">Casos</h1>
      <div style="flex:0 0 auto"><a class="btn" href="#/novo">${icon('novo')} Novo caso</a></div></div>
    ${stats}
    <div id="pushBanner"></div>
    <div class="filters">
      ${!ped ? `<select id="fAmbito"><option value="meus" ${filtros.ambito === 'meus' ? 'selected' : ''}>Os meus casos</option><option value="unidade" ${filtros.ambito === 'unidade' ? 'selected' : ''}>Toda a minha unidade</option></select>` : ''}
      <select id="fEstado"><option value="abertos">Em aberto</option><option value="atrasados" ${filtros.estado === 'atrasados' ? 'selected' : ''}>Fora do prazo</option><option value="">Todos os estados</option>
        ${Object.entries(ESTADOS).map(([k, t]) => `<option value="${k}" ${filtros.estado === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <select id="fPrio"><option value="">Todas as prioridades</option>${Object.entries(PRIORIDADES).map(([k, t]) => `<option value="${k}" ${filtros.prioridade === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
      ${ped ? `<select id="fAces">${acesOpts}</select><select id="fUnid">${unidOpts}</select>
        <label class="check" style="align-self:center"><input type="checkbox" id="fMeus" ${filtros.meus ? 'checked' : ''}> Atribuídos a mim</label>` : ''}
      <input id="fQ" type="search" placeholder="Pesquisar código ou motivo" value="${esc(filtros.q)}">
    </div>
    <div class="cases" id="lista"></div>`;
  if ((isAdmin() || ped) && PUSH_OK && Notification.permission === 'default' && localStorageGet('pushBanner') !== 'x') {
    $('#pushBanner').innerHTML = `<div class="alert info small row" style="align-items:center;margin-bottom:12px"><span style="flex:1 1 200px">${icon('sino')} Ative as <b>notificações no telemóvel</b> para saber logo de casos novos e prazos.</span>
      <span style="flex:0 0 auto" class="actions"><a class="btn small" href="#/perfil">Ativar</a><button class="btn secondary small" id="pbX">Agora não</button></span></div>`;
    $('#pbX').onclick = () => { localStorageSet('pushBanner', 'x'); $('#pushBanner').innerHTML = ''; };
  }
  if (filtros.estado === 'abertos') $('#fEstado').value = 'abertos';
  else if (!filtros.estado) $('#fEstado').value = '';

  const desenhar = () => {
    const q = filtros.q.trim().toLowerCase();
    const lista = casos.filter(c =>
      (ped || filtros.ambito === 'unidade' || c.criado_por === st.perfil.id) &&
      (filtros.estado === 'abertos' ? c.estado !== 'fechado' : filtros.estado === 'atrasados' ? prazoCaso(c).atrasado : !filtros.estado || c.estado === filtros.estado) &&
      (!filtros.prioridade || c.prioridade === filtros.prioridade) &&
      (!filtros.aces || c.unidades?.aces_id === filtros.aces) &&
      (!filtros.unidade || c.unidade_id === filtros.unidade) &&
      (!filtros.meus || c.pediatra_id === st.perfil.id) &&
      (!q || c.codigo.toLowerCase().includes(q) || c.motivo.toLowerCase().includes(q) || (c.area || '').toLowerCase().includes(q))
    ).sort((a, b) => (a.estado === 'fechado') - (b.estado === 'fechado') || prazoCaso(b).atrasado - prazoCaso(a).atrasado || PRIO_ORDEM[a.prioridade] - PRIO_ORDEM[b.prioridade] || new Date(a.created_at) - new Date(b.created_at));
    $('#lista').innerHTML = lista.length ? lista.map(c => `
      <a class="case ${c.prioridade} ${prazoCaso(c).atrasado ? 'atrasado' : ''}" href="#/caso/${c.id}">
        <div class="top"><span class="code">${esc(c.codigo)}</span>
          <span class="badge p-${c.prioridade}">${PRIORIDADES[c.prioridade]}</span>
          <span class="badge e-${c.estado}">${ESTADOS[c.estado]}</span>
          ${prazoCaso(c).atrasado ? `<span class="badge atraso">Fora do prazo · ${prazoCaso(c).atrasoTxt}</span>` : ''}
          ${c.desfecho ? `<span class="badge">${esc(DESFECHOS[c.desfecho])}</span>` : ''}
          ${c.area ? `<span class="badge">${esc(c.area)}</span>` : ''}</div>
        <div class="motivo">${esc(c.motivo)}</div>
        <div class="meta">${esc(idadeTxt(c))} · ${esc(sexoTxt(c.sexo))} · ${esc(unidadeTxt(c.unidades))}${c.unidades?.aces ? ' (' + esc(c.unidades.aces.nome) + ')' : ''} · ${fmtData(c.created_at)}
          ${c.pediatra ? ' · Pediatra: ' + esc(c.pediatra.nome) : ''}${c.reuniao_em ? ' · Reunião ' + fmtDataHora(c.reuniao_em) : ''}</div>
      </a>`).join('') : `<div class="empty">Sem casos para estes filtros.${!ped ? '<br><a href="#/novo">Criar um novo caso</a>' : ''}</div>`;
  };
  desenhar();
  const bind = (id, k, prop = 'value') => { const el = $(id); if (el) el.oninput = el.onchange = () => { filtros[k] = el[prop]; if (k === 'aces') { filtros.unidade = ''; vistaCasos(v); return; } desenhar(); }; };
  bind('#fEstado', 'estado'); bind('#fPrio', 'prioridade'); bind('#fAces', 'aces'); bind('#fUnid', 'unidade');
  bind('#fMeus', 'meus', 'checked'); bind('#fQ', 'q'); bind('#fAmbito', 'ambito');
}

// ---------------------------------------------------------------------------
// Criar / editar caso
// ---------------------------------------------------------------------------
async function vistaFormCaso(v, id) {
  let c = { idade_valor: '', idade_unidade: 'anos', sexo: '', prioridade: 'normal', area: '', motivo: '', historia: '', exame_objetivo: '', exames: '', terapeutica: '', pergunta: '', unidade_id: st.perfil.unidade_id };
  if (id) {
    const { data, error } = await sb.from('casos').select('*').eq('id', id).single();
    if (error) throw error;
    if (data.estado !== 'novo' && !isPed()) { v.innerHTML = '<div class="alert warn">Este caso já está em análise e não pode ser editado. Use a conversa do caso para acrescentar informação.</div>'; return; }
    c = data;
  }
  const campoTexto = (k, label, hint, rows = 4, req = false, max = 6000) => `
    <div class="field"><div class="labelrow"><label for="c_${k}">${label}${hint ? ` <span class="hint">${hint}</span>` : ''}</label>${botaoDitar('c_' + k)}</div>
      <textarea id="c_${k}" data-k="${k}" rows="${rows}" maxlength="${max}" ${req ? 'required' : ''}>${esc(c[k])}</textarea><div class="fielderr" id="e_${k}"></div></div>`;

  v.innerHTML = `
    <a href="${id ? '#/caso/' + id : '#/casos'}" class="muted small" style="text-decoration:none">${icon('voltar')} Voltar</a>
    <h1>${id ? 'Editar caso ' + esc(c.codigo) : 'Novo caso para discussão'}</h1>
    <div class="alert warn">${icon('cadeado')} <b>Não identifique o doente.</b> Não escreva nome, número de utente, NIF, número de processo, data de nascimento completa, morada, escola ou contactos. Use a idade e descreva só o clinicamente relevante.<br><b>Até aos 3 anos, indique a idade exata em meses</b> (ex.: 18 meses, não "1 ano"); no 1.º mês, em dias ou semanas.</div>
    <form id="fc" class="card" novalidate>
      <h2>Identificação mínima</h2>
      <div class="grid2">
        <div class="field"><label for="c_idade">Idade</label>
          <div class="row" style="gap:8px"><input id="c_idade" type="number" min="0" max="216" required value="${esc(c.idade_valor)}" style="flex:1 1 80px">
          <select id="c_idade_u" style="flex:1 1 110px">${['dias', 'semanas', 'meses', 'anos'].map(u => `<option ${c.idade_unidade === u ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
          <div class="fielderr" id="idadeAviso" hidden>Abaixo dos 3 anos indique a idade em meses (ex.: 2 anos e 4 meses = 28 meses).</div></div>
        <div class="field"><label>Sexo</label><div class="seg">
          ${['F', 'M', 'Indeterminado'].map(s => `<label><input type="radio" name="sexo" value="${s}" ${c.sexo === s ? 'checked' : ''} required> ${sexoTxt(s)}</label>`).join('')}</div></div>
      </div>
      <div>
        <div class="field"><label>Prioridade</label><div class="seg">
          ${Object.entries(PRIORIDADES).map(([k, t]) => `<label><input type="radio" name="prio" value="${k}" ${c.prioridade === k ? 'checked' : ''}> ${t}</label>`).join('')}</div>
          <div class="muted small" style="margin-top:4px">Situações emergentes devem seguir para o Serviço de Urgência, não para a app.</div></div>
      </div>
      ${(isPed() || !st.perfil.unidade_id) ? `<div class="field"><label for="c_unid">Unidade de origem</label><select id="c_unid" required>${opcoesUnidades(c.unidade_id)}</select></div>` : ''}
      <h2 style="margin-top:8px">Caso clínico</h2>
      ${SR ? `<div class="alert info small">${icon('mic')} Pode <b>ditar</b> em vez de escrever: toque em "Ditar" ao lado de cada campo e fale (no iPhone também pode usar o 🎤 do teclado). O texto é convertido pelo reconhecimento de voz do telemóvel/browser, por isso não dite nomes nem números identificativos.</div>` : ''}
      <div class="field"><div class="labelrow"><label for="c_motivo">Motivo da discussão <span class="hint">(1 linha)</span></label>${botaoDitar('c_motivo')}</div>
        <input id="c_motivo" data-k="motivo" maxlength="300" required value="${esc(c.motivo)}" placeholder="Ex.: Sopro cardíaco em criança assintomática"><div class="fielderr" id="e_motivo"></div></div>
      ${campoTexto('historia', 'História clínica', '(antecedentes, evolução, curva de crescimento)', 6, false, 8000)}
      ${campoTexto('exame_objetivo', 'Exame objetivo', '', 3, false, 4000)}
      ${campoTexto('exames', 'Exames complementares', '(resultados e datas aproximadas: mês/ano)', 4)}
      ${campoTexto('terapeutica', 'Terapêutica atual / já tentada', '', 2, false, 2000)}
      ${campoTexto('pergunta', 'Pergunta concreta ao pediatra', '(o que precisa de saber?)', 3, true, 2000)}
      <div id="avisos"></div>
      ${!id ? `<div class="field"><label for="c_img">Imagens <span class="hint">(opcional: fotografias de lesões, ECG, relatórios — JPG/PNG; os metadados são removidos)</span></label>
        <input id="c_img" type="file" accept="image/*" multiple>
        <div class="muted small">Garanta que nenhuma imagem mostra o rosto, nome, etiqueta ou número do doente.</div></div>` : ''}
      <label class="check"><input type="checkbox" id="c_conf" required> Confirmo que este caso não contém dados que permitam identificar o doente.</label>
      <div class="actions" style="margin-top:16px"><button class="btn" id="gravar">${id ? 'Guardar alterações' : 'Submeter caso'}</button>
        <a class="btn secondary" href="${id ? '#/caso/' + id : '#/casos'}">Cancelar</a></div>
    </form>`;

  const campos = ['motivo', 'historia', 'exame_objetivo', 'exames', 'terapeutica', 'pergunta'];
  const validar = () => {
    let bloq = false; const todosAvisos = new Set();
    for (const k of campos) {
      const { bloqueios, avisos } = verificarTexto($(`#c_${k}`).value);
      $(`#e_${k}`).textContent = bloqueios.length ? 'Remova: ' + bloqueios.join(', ') + '.' : '';
      if (bloqueios.length) bloq = true;
      avisos.forEach(a => todosAvisos.add(a));
    }
    $('#avisos').innerHTML = todosAvisos.size ? `<div class="alert warn"><b>Verifique:</b> o texto parece conter ${[...todosAvisos].join('; ')}.</div>` : '';
    return !bloq;
  };
  campos.forEach(k => $(`#c_${k}`).addEventListener('input', validar));
  ligarDitado(v);
  const verIdade = () => { const n = Number($('#c_idade').value); $('#idadeAviso').hidden = !($('#c_idade_u').value === 'anos' && $('#c_idade').value !== '' && n < 3); };
  $('#c_idade').addEventListener('input', verIdade); $('#c_idade_u').addEventListener('change', verIdade); verIdade();
  validar();

  $('#fc').onsubmit = async (e) => {
    e.preventDefault();
    pararDitado();
    const f = e.target;
    if (!validar()) return toast('Existem dados identificativos a remover.', true);
    if (!f.checkValidity()) { f.reportValidity(); return; }
    const btn = $('#gravar'); btn.disabled = true;
    const row = {
      idade_valor: parseInt($('#c_idade').value, 10), idade_unidade: $('#c_idade_u').value,
      sexo: $('input[name=sexo]:checked')?.value, prioridade: $('input[name=prio]:checked')?.value || 'normal',
      motivo: $('#c_motivo').value.trim(), historia: $('#c_historia').value.trim() || null,
      exame_objetivo: $('#c_exame_objetivo').value.trim() || null, exames: $('#c_exames').value.trim() || null,
      terapeutica: $('#c_terapeutica').value.trim() || null, pergunta: $('#c_pergunta').value.trim(),
    };
    if ($('#c_unid')) row.unidade_id = $('#c_unid').value || null;
    try {
      let casoId = id;
      if (id) {
        const { error } = await sb.from('casos').update(row).eq('id', id);
        if (error) throw error;
      } else {
        const { data, error } = await sb.from('casos').insert(row).select('id').single();
        if (error) throw error;
        casoId = data.id;
        const files = [...($('#c_img')?.files || [])];
        for (const file of files) await carregarAnexo(casoId, file);
      }
      toast(id ? 'Caso atualizado.' : 'Caso submetido. A equipa de pediatria foi notificada.');
      location.hash = '#/caso/' + casoId;
    } catch (err) { toast(erroMsg(err), true); btn.disabled = false; }
  };
}

async function carregarAnexo(casoId, file) {
  if (!/^image\//.test(file.type) && !/\.(hei[cf]|jpe?g|png|webp)$/i.test(file.name)) throw new Error('Apenas imagens (fotografias).');
  if (file.size > 25 * 1024 * 1024) throw new Error('Imagem demasiado grande (máx. 25 MB).');
  const blob = await anonimizarImagem(file);
  const path = `${casoId}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from('anexos').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  const { error: e2 } = await sb.from('anexos').insert({ caso_id: casoId, path });
  if (e2) throw e2;
}

// ---------------------------------------------------------------------------
// Detalhe do caso
// ---------------------------------------------------------------------------
async function vistaCaso(v, id) {
  const [{ data: c, error }, { data: coms }, { data: anx }, { data: pediatras }, { data: aval }, { data: encs }] = await Promise.all([
    sb.from('casos').select('*, unidades(nome, tipo, centro_saude, aces(nome, uls)), criador:perfis!casos_criado_por_fkey(nome), pediatra:perfis!casos_pediatra_id_fkey(nome, servico)').eq('id', id).maybeSingle(),
    sb.from('comentarios').select('*, autor:perfis(nome, papel, pediatria_geral, subespecialidades)').eq('caso_id', id).order('created_at'),
    sb.from('anexos').select('*').eq('caso_id', id).order('created_at'),
    isPed() ? sb.from('perfis').select('id, nome, pediatria_geral, subespecialidades').in('papel', ['pediatra']).eq('aprovado', true).eq('ativo', true).order('nome') : Promise.resolve({ data: [] }),
    sb.from('avaliacoes').select('*').eq('caso_id', id).maybeSingle(),
    isPed() ? sb.from('encaminhamentos').select('*, para:perfis!encaminhamentos_para_id_fkey(nome), autor:perfis!encaminhamentos_criado_por_fkey(nome), resp:perfis!encaminhamentos_respondido_por_fkey(nome)').eq('caso_id', id).order('created_at') : Promise.resolve({ data: [] }),
  ]);
  if (error) throw error;
  if (!c) { v.innerHTML = '<div class="alert err">Caso não encontrado ou sem permissão.</div>'; return; }
  const ped = isPed(), pedAny = ped;
  const meu = c.criado_por === st.perfil.id;

  // marcar notificações deste caso como lidas
  sb.from('notificacoes').update({ lida: true }).eq('caso_id', id).eq('lida', false).then(() => atualizarContador());

  const urls = {};
  if (anx?.length) {
    const { data: signed } = await sb.storage.from('anexos').createSignedUrls(anx.map(a => a.path), 3600);
    (signed || []).forEach(s => { urls[s.path] = s.signedUrl; });
  }

  const linha = (t, val) => val ? `<dt>${t}</dt><dd>${esc(val)}</dd>` : '';
  v.innerHTML = `
    <a href="#/casos" class="muted small" style="text-decoration:none">${icon('voltar')} Casos</a>
    <div class="row" style="align-items:center;margin:6px 0 14px">
      <div><h1 style="margin:0">${esc(c.codigo)} · ${esc(c.motivo)}</h1>
        <div class="top" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
          <span class="badge p-${c.prioridade}">${PRIORIDADES[c.prioridade]}</span>
          <span class="badge e-${c.estado}">${ESTADOS[c.estado]}</span>
          ${c.desfecho ? `<span class="badge">${esc(DESFECHOS[c.desfecho])}</span>` : ''}</div></div>
      ${(meu && c.estado === 'novo') || ped ? `<div style="flex:0 0 auto" class="actions">
        <a class="btn secondary small" href="#/caso/${c.id}/editar">Editar</a>
        ${(meu && c.estado === 'novo') || isAdmin() ? '<button class="btn secondary small" id="apagar">Apagar</button>' : ''}</div>` : ''}
    </div>
    ${cartaoCodigo(c, meu, ped)}
    ${cartaoEliminacao(c, meu, ped)}
    ${cartaoAvaliacao(c, meu, aval)}
    <div class="cols">
      <div>
        <section class="card"><h2>Caso clínico</h2>
          <dl class="dl">
            <dt>Idade / sexo</dt><dd>${esc(idadeTxt(c))} · ${esc(sexoTxt(c.sexo))}</dd>
            <dt>Origem</dt><dd>${esc(unidadeTxt(c.unidades))}${c.unidades?.centro_saude ? ' — ' + esc(c.unidades.centro_saude) : ''}${c.unidades?.aces ? '\n' + esc(c.unidades.aces.nome) : ''}</dd>
            <dt>Médico(a) MGF</dt><dd>${esc(c.criador?.nome || 'Colega da unidade')}</dd>
            <dt>Submetido</dt><dd>${fmtDataHora(c.created_at)}</dd>
            ${linha('Área sugerida', c.area)}
            ${linha('História clínica', c.historia)}
            ${linha('Exame objetivo', c.exame_objetivo)}
            ${linha('Exames', c.exames)}
            ${linha('Terapêutica', c.terapeutica)}
          </dl>
          <h3 style="margin-top:14px">Pergunta</h3><div class="answer" style="background:var(--info-soft)">${esc(c.pergunta)}</div>
        </section>
        ${(anx?.length || ped || meu) ? `<section class="card"><h2>Imagens</h2>
          ${anx?.length ? `<div class="gallery">${anx.map(a => `<a href="${esc(urls[a.path] || '#')}" target="_blank" rel="noopener"><img src="${esc(urls[a.path] || '')}" alt="Imagem do caso" loading="lazy"></a>`).join('')}</div>` : '<p class="muted">Sem imagens.</p>'}
          ${c.estado !== 'fechado' ? `<div class="field" style="margin-top:12px"><label for="addImg">Adicionar imagem <span class="hint">(metadados removidos automaticamente)</span></label><input type="file" id="addImg" accept="image/*" multiple></div>` : ''}
        </section>` : ''}
        <section class="card"><h2>Conversa</h2>
          <div class="thread">${(coms || []).map(m => `
            <div class="msg ${m.interno ? 'interno' : ''} ${m.autor_id === st.perfil.id ? 'mine' : ''}">
              <div class="h"><b>${esc(m.autor?.nome || 'Colega')}</b><span>${!m.autor ? 'conta eliminada' : m.autor.papel === 'pediatra' ? (m.autor.pediatria_geral === false && subespTxt(m.autor) ? esc(subespTxt(m.autor)) : 'Pediatria') : 'MGF'}</span><span>${fmtDataHora(m.created_at)}</span>${m.interno ? '<span class="badge e-subespecialidade">Nota interna da pediatria</span>' : ''}</div>
              <div class="t">${esc(m.texto)}</div></div>`).join('') || '<p class="muted">Ainda sem mensagens.</p>'}</div>
          <form id="fm">
            <div class="field"><div class="labelrow"><span></span>${botaoDitar('mTxt')}</div><textarea id="mTxt" rows="3" maxlength="4000" required placeholder="${pedAny ? 'Mensagem para o médico de família, ou nota interna' : 'Escreva uma mensagem ou acrescente informação'}"></textarea><div class="fielderr" id="mErr"></div></div>
            <div class="row" style="align-items:center">
              ${pedAny ? '<label class="check" style="flex:1 1 auto"><input type="checkbox" id="mInt"> Nota interna (só pediatras)</label>' : '<span></span>'}
              <div style="flex:0 0 auto"><button class="btn">Enviar</button></div></div>
          </form>
        </section>
      </div>
      <div>
        <section class="card"><h2>Resposta da pediatria</h2>
          ${c.pediatra ? `<p class="small muted">Responsável: <b>${esc(c.pediatra.nome)}</b>${c.pediatra.servico ? ' · ' + esc(c.pediatra.servico) : ''}</p>` : ''}
          ${c.subespecialidade ? `<p class="small">Discutido com: <b>${esc(c.subespecialidade)}</b></p>` : ''}
          ${(() => { const pz = prazoCaso(c); return !pz.pendente ? '' : pz.atrasado
            ? `<div class="alert err small"><b>Fora do prazo</b> há ${pz.atrasoTxt}. Prazo de resposta para prioridade ${PRIORIDADES[c.prioridade].toLowerCase()}: ${PRAZO_TXT[c.prioridade]} (até ${fmtDataHora(pz.limite)}).</div>`
            : `<p class="small muted">Prazo de resposta: até <b>${fmtDataHora(pz.limite)}</b> (${PRAZO_TXT[c.prioridade]}).</p>`; })()}
          ${c.reuniao_em ? `<div class="alert info"><b>Reunião:</b> ${fmtDataHora(c.reuniao_em)}${c.reuniao_local ? '<br>' + esc(c.reuniao_local) : ''}
            <div class="actions" style="margin-top:8px"><a class="btn secondary small" href="${icsUrl(c)}" download="PedLink-${esc(c.codigo)}.ics">${icon('cal')} Adicionar ao calendário</a>
            <a class="btn secondary small" href="${googleCalUrl(c)}" target="_blank" rel="noopener">Google Calendar</a></div></div>` : ''}
          ${c.resposta ? `<div class="answer">${esc(c.resposta)}</div>` : '<p class="muted">Ainda sem resposta.</p>'}
          ${c.desfecho ? `<p style="margin-top:12px"><b>Desfecho:</b> ${esc(DESFECHOS[c.desfecho])}${c.desfecho_nota ? '<br>' + esc(c.desfecho_nota) : ''}</p>` : ''}
        </section>
        ${pedAny ? cartaoEncaminhamentos(c, encs || [], pediatras || [], ped) : ''}
        ${ped ? `<section class="card"><h2>Gestão do caso</h2>
          <form id="fg">
            <div class="field"><label for="gEst">Estado</label><select id="gEst">${Object.entries(ESTADOS).map(([k, t]) => `<option value="${k}" ${c.estado === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
            <div class="field"><label for="gPed">Pediatra responsável</label><select id="gPed"><option value="">—</option>${(pediatras || []).map(p => `<option value="${p.id}" ${c.pediatra_id === p.id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select>
              ${c.pediatra_id !== st.perfil.id ? '<button type="button" class="linkbtn small" id="gMim">Atribuir a mim</button>' : ''}</div>
            <div class="field"><label for="gSub">Subespecialidade consultada</label><input id="gSub" maxlength="120" list="areasList" value="${esc(c.subespecialidade)}"><datalist id="areasList">${AREAS.map(a => `<option>${a}</option>`).join('')}</datalist></div>
            <div class="field"><div class="labelrow"><label for="gResp">Resposta ao MGF <span class="hint">(visível ao médico de família)</span></label>${botaoDitar('gResp')}</div><textarea id="gResp" rows="5" maxlength="8000">${esc(c.resposta)}</textarea><div class="fielderr" id="gErr"></div></div>
            <div class="grid2">
              <div class="field"><label for="gReu">Reunião presencial</label><input id="gReu" type="datetime-local" value="${toLocalInput(c.reuniao_em)}"></div>
              <div class="field"><label for="gLoc">Local / ligação</label><input id="gLoc" maxlength="300" value="${esc(c.reuniao_local)}" placeholder="Sala, USF ou link Teams"></div>
            </div>
            <div class="field"><label for="gDes">Desfecho</label><select id="gDes"><option value="">— (em aberto)</option>${Object.entries(DESFECHOS).filter(([k]) => k !== 'referenciar_urgencia' || c.desfecho === k).map(([k, t]) => `<option value="${k}" ${c.desfecho === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
              <div class="alert info small" id="gDesRef" hidden style="margin-top:8px">O MGF fará a referenciação formal via <b>CTH</b> indicando o código <b>${esc(c.codigo)}</b>. Associe o pedido a este caso pelo código.</div></div>
            <div class="field"><label for="gDesN">Nota do desfecho <span class="hint">(ex.: consulta de Cardiologia Pediátrica, prioridade)</span></label><input id="gDesN" maxlength="500" value="${esc(c.desfecho_nota)}"></div>
            <button class="btn">Guardar</button>
          </form></section>` : ''}
      </div>
    </div>`;

  ligarDitado(v);
  ligarAvaliacao(v, c, aval);
  if (pedAny) ligarEncaminhamentos(v, c, pediatras || []);
  $('#apagar')?.addEventListener('click', async () => {
    if (!confirm('Apagar definitivamente este caso?')) return;
    if (anx?.length) await sb.storage.from('anexos').remove(anx.map(a => a.path));
    const { error } = await sb.from('casos').delete().eq('id', id);
    if (error) return toast(erroMsg(error), true);
    toast('Caso apagado.'); location.hash = '#/casos';
  });

  $('#addImg')?.addEventListener('change', async (e) => {
    try { for (const f of e.target.files) await carregarAnexo(id, f); toast('Imagem adicionada.'); route(); }
    catch (err) { toast(erroMsg(err), true); }
  });

  $('#fm').onsubmit = async (e) => {
    e.preventDefault();
    pararDitado();
    const texto = $('#mTxt').value.trim();
    const { bloqueios } = verificarTexto(texto);
    if (bloqueios.length) { $('#mErr').textContent = 'Remova: ' + bloqueios.join(', ') + '.'; return; }
    if (!texto) return;
    const interno = !!$('#mInt')?.checked;
    const { error } = await sb.from('comentarios').insert({ caso_id: id, texto, interno, autor_id: st.perfil.id });
    if (error) return toast(erroMsg(error), true);
    route();
  };

  $$('[data-copiar]', v).forEach(b => b.onclick = () => copiarTexto(b.dataset.copiar, b));
  if (ped) {
    const avisoRef = () => { $('#gDesRef').hidden = !['referenciar'].includes($('#gDes').value); };
    $('#gDes').addEventListener('change', avisoRef); avisoRef();
    $('#gMim')?.addEventListener('click', () => { $('#gPed').value = st.perfil.id; if ($('#gEst').value === 'novo') $('#gEst').value = 'em_analise'; });
    $('#gReu').addEventListener('change', () => { if ($('#gReu').value && !['fechado'].includes($('#gEst').value)) $('#gEst').value = 'reuniao_agendada'; });
    $('#gDes').addEventListener('change', () => { if ($('#gDes').value) $('#gEst').value = 'fechado'; });
    $('#fg').onsubmit = async (e) => {
      e.preventDefault();
      pararDitado();
      const resp = $('#gResp').value.trim();
      const b = [...verificarTexto(resp).bloqueios, ...verificarTexto($('#gDesN').value).bloqueios];
      if (b.length) { $('#gErr').textContent = 'Remova: ' + b.join(', ') + '.'; return; }
      let estado = $('#gEst').value;
      if (resp && resp !== (c.resposta || '') && ['novo', 'em_analise', 'subespecialidade'].includes(estado)) estado = 'respondido';
      const upd = {
        estado, pediatra_id: $('#gPed').value || null, subespecialidade: $('#gSub').value.trim() || null,
        resposta: resp || null, reuniao_em: $('#gReu').value ? new Date($('#gReu').value).toISOString() : null,
        reuniao_local: $('#gLoc').value.trim() || null, desfecho: $('#gDes').value || null, desfecho_nota: $('#gDesN').value.trim() || null,
      };
      if (!upd.pediatra_id && estado !== 'novo') upd.pediatra_id = st.perfil.id;
      const { error } = await sb.from('casos').update(upd).eq('id', id);
      if (error) return toast(erroMsg(error), true);
      toast('Caso atualizado. O médico de família foi notificado.');
      route();
    };
  }
}

// ---------------------------------------------------------------------------
// Projeto e critérios de referenciação
// ---------------------------------------------------------------------------
async function vistaProjeto(v) {
  const [{ data: cont }, { data: docs, error }] = await Promise.all([
    sb.from('conteudos').select('*').eq('chave', 'projeto').maybeSingle(),
    sb.from('documentos').select('*').order('categoria').order('ordem').order('titulo'),
  ]);
  if (error) throw error;
  const cats = {};
  (docs || []).forEach(d => (cats[d.categoria] ||= []).push(d));

  v.innerHTML = `
    <h1>Projeto e critérios de referenciação</h1>
    <section class="card"><h2>${esc(cont?.titulo || 'O projeto')}</h2>
      <div class="prose" id="projTxt">${esc(cont?.corpo || '')}</div>
      ${isAdmin() ? `<div class="actions"><button class="btn secondary small" id="editProj">Editar texto</button></div>` : ''}
    </section>
    <section class="card"><h2>Documentos</h2>
      ${Object.keys(cats).length ? Object.entries(cats).map(([cat, ds]) => `<h3 style="margin-top:10px">${esc(cat)}</h3>` + ds.map(d => `
        <div class="doc"><div class="pdf">PDF</div>
          <div class="info"><b>${esc(d.titulo)}</b>${d.descricao ? `<span class="muted small">${esc(d.descricao)}</span>` : ''}</div>
          <button class="btn secondary small" data-abrir="${esc(d.path)}">Abrir</button>
          ${isAdmin() ? `<button class="btn secondary small" data-apagar="${d.id}" data-path="${esc(d.path)}">Remover</button>` : ''}
        </div>`).join('')).join('') : '<p class="muted">Ainda não foram carregados documentos.</p>'}
    </section>
    ${isAdmin() ? `<section class="card"><h2>Carregar PDF</h2>
      <form id="fd"><div class="grid2">
        <div class="field"><label for="dT">Título</label><input id="dT" required maxlength="200" placeholder="Critérios de referenciação — Cardiologia Pediátrica"></div>
        <div class="field"><label for="dC">Categoria</label><input id="dC" required maxlength="100" value="Critérios de referenciação" list="catList">
          <datalist id="catList">${[...new Set(['Critérios de referenciação', 'Protocolos', 'Documentos do projeto', ...Object.keys(cats)])].map(x => `<option>${esc(x)}</option>`).join('')}</datalist></div></div>
        <div class="field"><label for="dD">Descrição <span class="hint">(opcional)</span></label><input id="dD" maxlength="300"></div>
        <div class="field"><label for="dF">Ficheiro PDF <span class="hint">(máx. 20 MB)</span></label><input id="dF" type="file" accept="application/pdf" required></div>
        <button class="btn">Carregar</button></form></section>` : ''}`;

  $$('[data-abrir]', v).forEach(b => b.onclick = async () => {
    const w = window.open('', '_blank');
    const { data, error } = await sb.storage.from('documentos').createSignedUrl(b.dataset.abrir, 3600);
    if (error) { w?.close(); return toast(erroMsg(error), true); }
    if (w) w.location = data.signedUrl; else location.href = data.signedUrl;
  });

  if (!isAdmin()) return;
  $('#editProj').onclick = () => {
    $('#projTxt').outerHTML = `<form id="fpj"><div class="field"><input id="pjT" value="${esc(cont?.titulo || 'O projeto PedLink')}" maxlength="200"></div>
      <div class="field"><textarea id="pjB" rows="16">${esc(cont?.corpo || '')}</textarea></div>
      <div class="actions"><button class="btn">Guardar</button></div></form>`;
    $('#editProj').remove();
    $('#fpj').onsubmit = async (e) => {
      e.preventDefault();
      const { error } = await sb.from('conteudos').upsert({ chave: 'projeto', titulo: $('#pjT').value.trim(), corpo: $('#pjB').value, updated_at: new Date().toISOString() });
      if (error) return toast(erroMsg(error), true);
      toast('Texto atualizado.'); route();
    };
  };
  $$('[data-apagar]', v).forEach(b => b.onclick = async () => {
    if (!confirm('Remover este documento?')) return;
    await sb.storage.from('documentos').remove([b.dataset.path]);
    const { error } = await sb.from('documentos').delete().eq('id', b.dataset.apagar);
    if (error) return toast(erroMsg(error), true);
    toast('Documento removido.'); route();
  });
  $('#fd').onsubmit = async (e) => {
    e.preventDefault();
    const file = $('#dF').files[0];
    if (!file || file.type !== 'application/pdf') return toast('Escolha um ficheiro PDF.', true);
    const btn = e.submitter; btn.disabled = true;
    const path = `${crypto.randomUUID()}.pdf`;
    const { error } = await sb.storage.from('documentos').upload(path, file, { contentType: 'application/pdf' });
    if (error) { btn.disabled = false; return toast(erroMsg(error), true); }
    const { error: e2 } = await sb.from('documentos').insert({ titulo: $('#dT').value.trim(), categoria: $('#dC').value.trim(), descricao: $('#dD').value.trim() || null, path });
    if (e2) { btn.disabled = false; return toast(erroMsg(e2), true); }
    toast('Documento carregado.'); route();
  };
}

// ---------------------------------------------------------------------------
// Notificações
// ---------------------------------------------------------------------------
async function vistaNotificacoes(v) {
  const { data, error } = await sb.from('notificacoes').select('*').order('created_at', { ascending: false }).limit(100);
  if (error) throw error;
  v.innerHTML = `<div class="row" style="align-items:center"><h1 style="margin:0">Notificações</h1>
    <div style="flex:0 0 auto"><button class="btn secondary small" id="todasLidas">Marcar todas como lidas</button></div></div>
    <section class="card" style="margin-top:14px">${(data || []).map(n => `
      <a class="notif ${n.lida ? 'read' : 'unread'}" href="${esc(n.link || '#/casos')}" data-id="${n.id}"><span class="dot"></span>
        <div><b>${esc(n.texto)}</b><div class="muted small">${fmtDataHora(n.created_at)}</div></div></a>`).join('') || '<p class="muted">Sem notificações.</p>'}</section>`;
  $('#todasLidas').onclick = async () => { await sb.from('notificacoes').update({ lida: true }).eq('lida', false); route(); };
  $$('.notif', v).forEach(a => a.addEventListener('click', () => { sb.from('notificacoes').update({ lida: true }).eq('id', a.dataset.id).then(() => atualizarContador()); }));
}

// ---------------------------------------------------------------------------
// Perfil
// ---------------------------------------------------------------------------
async function vistaPerfil(v) {
  const p = st.perfil;
  v.innerHTML = `<h1>O meu perfil</h1>
    <form class="card" id="fpf">
      <div class="field"><label>Email</label><input value="${esc(p.email)}" disabled></div>
      <div class="field"><label for="pfN">Nome profissional</label><input id="pfN" value="${esc(p.nome)}" required maxlength="120"></div>
      ${p.papel === 'mgf' ? `<div class="field"><label for="pfU">Unidade de saúde</label><select id="pfU" required>${opcoesUnidades(p.unidade_id)}</select></div>`
      : `<div class="field"><label for="pfH">Hospital</label><select id="pfH"><option value="">—</option>${opcoesHospitais(p.unidade_id).replace(/<option value="outro"[^>]*>[^<]*<\/option>/, '')}</select></div>
         <div class="field"><label for="pfS">Hospital / serviço <span class="hint">(texto mostrado aos colegas)</span></label><input id="pfS" value="${esc(p.servico)}" maxlength="120"></div>
         <p class="small muted">${p.pediatria_geral === false ? 'Subespecialista' : 'Pediatria geral (recebe casos novos)'}${subespTxt(p) ? ' · Subespecialidades: <b>' + esc(subespTxt(p)) + '</b>' : ''}. Definido pelo administrador.</p>`}
      <div class="field"><label for="pfT">Contacto profissional <span class="hint">(opcional, visível aos colegas pediatras)</span></label><input id="pfT" value="${esc(p.telefone_prof)}" maxlength="60"></div>
      <button class="btn">Guardar</button>
    </form>
    <form class="card" id="fpw"><h2>Alterar palavra-passe</h2>
      <div class="field"><label for="pwN">Nova palavra-passe</label><input id="pwN" name="new-password" type="password" minlength="8" required autocomplete="new-password"></div>
      <button class="btn secondary">Alterar</button></form>
    <section class="card" id="pushCard"></section>
    <section class="card"><h2>Sessão</h2><p class="muted small">Termine a sessão para outra pessoa poder usar este dispositivo.</p>
      <button class="btn danger" id="pfSair">${icon('sair')} Sair da conta</button></section>
    <section class="card"><h2>Aspeto</h2><div class="seg" id="tema">
      ${[['', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']].map(([k, t]) => `<label><input type="radio" name="tema" value="${k}" ${(localStorageGet('tema') || '') === k ? 'checked' : ''}> ${t}</label>`).join('')}</div></section>`;
  $('#fpf').onsubmit = async (e) => {
    e.preventDefault();
    const upd = { nome: $('#pfN').value.trim(), telefone_prof: $('#pfT').value.trim() || null };
    if ($('#pfU')) upd.unidade_id = $('#pfU').value; if ($('#pfS')) upd.servico = $('#pfS').value.trim() || null; if ($('#pfH')) upd.unidade_id = $('#pfH').value || null;
    const { error } = await sb.from('perfis').update(upd).eq('id', p.id);
    if (error) return toast(erroMsg(error), true);
    await carregarPerfil(); shell(); route(); toast('Perfil atualizado.');
  };
  $('#fpw').onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await sb.auth.updateUser({ password: $('#pwN').value });
    if (error) return toast(erroMsg(error), true);
    e.target.reset(); toast('Palavra-passe alterada.');
  };
  $('#pfSair').onclick = () => sair();
  cartaoPush($('#pushCard'));
  $$('input[name=tema]').forEach(r => r.onchange = () => { localStorageSet('tema', r.value); aplicarTema(); });
}

function localStorageGet(k) { try { return localStorage.getItem('pedlink.' + k); } catch { return null; } }
function localStorageSet(k, val) { try { localStorage.setItem('pedlink.' + k, val); } catch { /* ignore */ } }
function aplicarTema() { const t = localStorageGet('tema'); if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }

// ---------------------------------------------------------------------------
// Administração
// ---------------------------------------------------------------------------
async function vistaAdmin(v, tab) {
  const { count: pend } = await sb.from('perfis').select('id', { count: 'exact', head: true }).eq('aprovado', false);
  const TABS = [
    ['utilizadores', 'Utilizadores', 'grupo', pend ? `${pend} pendente(s)` : 'Contas e permissões'],
    ['unidades', 'ACES e unidades', 'predio', 'USF, UCSP e hospital'],
    ['emails', 'Emails autorizados', 'email', 'Exceções ao domínio'],
    ['estatisticas', 'Estatísticas', 'grafico', 'Indicadores e Excel'],
    ['testes', 'Dados de teste', 'lixo', 'Apagar casos de teste'],
  ];
  v.innerHTML = `<h1>Administração</h1>
    <nav class="admtabs">${TABS.map(([k, t, ic, sub]) => `<a href="#/admin/${k}" class="${tab === k ? 'active' : ''} ${k === 'utilizadores' && pend ? 'alerta' : ''}">
      <span class="ic">${icon(ic)}</span><span><b>${t}</b><small>${sub}</small></span></a>`).join('')}</nav><div id="adm"></div>`;
  const a = $('#adm');
  if (tab === 'utilizadores') return adminUtilizadores(a);
  if (tab === 'unidades') return adminUnidades(a);
  if (tab === 'emails') return adminEmails(a);
  if (tab === 'estatisticas') return adminEstatisticas(a);
  if (tab === 'testes') return adminTestes(a);
}

async function adminTestes(a) {
  const { count } = await sb.from('casos').select('id', { count: 'exact', head: true });
  a.innerHTML = `<section class="card"><h2>Apagar casos de teste</h2>
    <p>Existem <b>${count ?? 0}</b> caso(s) na plataforma. Esta ação apaga <b>todos</b> os casos, mensagens, imagens e notificações associadas, e recomeça a numeração em PL-${new Date().getFullYear()}-0001.</p>
    <div class="alert warn">Use apenas na fase de testes, antes de abrir a plataforma aos colegas. Não pode ser desfeito. Utilizadores, unidades e documentos não são apagados.</div>
    <div class="field"><label for="tConf">Para confirmar escreva APAGAR</label><input id="tConf" autocomplete="off" autocapitalize="characters"></div>
    <button class="btn danger" id="tApagar" disabled>Apagar todos os casos</button></section>`;
  const inp = $('#tConf'), btn = $('#tApagar');
  inp.oninput = () => { btn.disabled = inp.value.trim().toUpperCase() !== 'APAGAR'; };
  btn.onclick = async () => {
    btn.disabled = true; btn.textContent = 'A apagar…';
    try {
      const { data: anx, error: e1 } = await sb.from('anexos').select('path');
      if (e1) throw e1;
      const paths = (anx || []).map(x => x.path);
      for (let i = 0; i < paths.length; i += 100) {
        const { error } = await sb.storage.from('anexos').remove(paths.slice(i, i + 100));
        if (error) throw error;
      }
      const { data: n, error: e2 } = await sb.rpc('apagar_todos_casos');
      if (e2) throw e2;
      toast(`${n} caso(s) apagado(s). A numeração recomeça em 0001.`);
      adminTestes(a);
    } catch (err) {
      toast('Não foi possível apagar: ' + (err.message || err), true);
      btn.textContent = 'Apagar todos os casos'; btn.disabled = false;
    }
  };
}

async function adminUtilizadores(a) {
  const { data, error } = await sb.from('perfis').select('*, unidades(nome, tipo)').order('aprovado').order('created_at', { ascending: false });
  if (error) throw error;
  const pend = data.filter(p => !p.aprovado);
  const iniciais = (n) => (n || '?').split(/\s+/).filter(Boolean).map(x => x[0]).filter(ch => /\p{Lu}/u.test(ch)).slice(0, 2).join('') || (n || '?')[0].toUpperCase();
  const cartao = (p) => {
    const eu = p.id === st.perfil.id;
    const estado = !p.aprovado ? '<span class="badge p-prioritario">Pendente</span>' : p.ativo ? '<span class="badge p-normal">Ativo</span>' : '<span class="badge">Inativo</span>';
    return `<article class="ucard ${!p.aprovado ? 'pendente' : ''} ${!p.ativo && p.aprovado ? 'inativo' : ''}">
      <header><span class="avatar ${p.papel}">${esc(iniciais(p.nome))}</span>
        <div class="who2"><b>${esc(p.nome)}${eu ? ' <span class="muted small">(eu)</span>' : ''}</b><span class="small muted">${esc(p.email)}</span></div>
        <div class="badges">${estado}${p.is_admin ? '<span class="badge admin">Admin</span>' : ''}</div></header>
      <div class="small meta2">${p.papel === 'mgf' ? 'MGF · ' + esc(unidadeTxt(p.unidades) || 'sem unidade') : (p.pediatria_geral === false ? 'Subespecialista' : 'Pediatria geral') + (subespTxt(p) ? ' · ' + esc(subespTxt(p)) : '') + (p.servico ? ' · ' + esc(p.servico) : '')} · registo ${fmtData(p.created_at)}</div>
      <div class="ctrls">
        <select data-papel="${p.id}" ${eu ? 'disabled' : ''} aria-label="Perfil"><option value="mgf" ${p.papel === 'mgf' ? 'selected' : ''}>MGF</option><option value="pediatra" ${p.papel === 'pediatra' ? 'selected' : ''}>Pediatria</option></select>
        <label class="switch ${eu ? 'dis' : ''}"><input type="checkbox" data-admin="${p.id}" ${p.is_admin ? 'checked' : ''} ${eu ? 'disabled' : ''}><span></span> Administrador</label>
      </div>
      ${p.papel === 'pediatra' ? `<div class="subesp">
        <label class="switch"><input type="checkbox" data-geral="${p.id}" ${p.pediatria_geral !== false ? 'checked' : ''}><span></span> Pediatria geral (recebe casos novos)</label>
        <details ${!p.pediatria_geral && !(p.subespecialidades || []).length ? 'open' : ''}><summary class="small">Subespecialidades: <b>${esc(subespTxt(p) || 'nenhuma')}</b></summary>
          <div class="chips">${SUBESP.map(x => `<label><input type="checkbox" data-sub="${p.id}" value="${esc(x)}" ${(p.subespecialidades || []).includes(x) ? 'checked' : ''}> ${esc(x)}</label>`).join('')}</div>
          <button class="btn small" data-gsub="${p.id}">Guardar subespecialidades</button></details>
        ${p.pediatria_geral === false && !(p.subespecialidades || []).length ? '<div class="small" style="color:var(--urg)">Sem Pediatria geral nem subespecialidade: não recebe casos.</div>' : ''}</div>` : ''}
      ${!eu || !p.aprovado ? `<div class="actions">
        ${!p.aprovado ? `<button class="btn small" data-aprovar="${p.id}">Aprovar acesso</button>` : ''}
        ${!eu ? `<button class="btn secondary small" data-ativo="${p.id}" data-v="${!p.ativo}">${p.ativo ? 'Desativar' : 'Reativar'}</button>
        <button class="btn secondary small perigo" data-elim="${p.id}" data-nome="${esc(p.nome)}">${icon('lixo')} Eliminar conta</button>` : ''}</div>` : ''}
    </article>`;
  };
  const ativos = data.filter(p => p.aprovado);
  a.innerHTML = `
    ${pend.length ? `<h2 class="sec">Pedidos de acesso <span class="badge p-prioritario">${pend.length}</span></h2><div class="ugrid">${pend.map(cartao).join('')}</div>` : ''}
    <h2 class="sec">Utilizadores <span class="muted small">${ativos.length} · ${ativos.filter(p => p.papel === 'pediatra').length} pediatria · ${ativos.filter(p => p.papel === 'mgf').length} MGF · ${ativos.filter(p => p.is_admin).length} admin</span></h2>
    <div class="ugrid">${ativos.map(cartao).join('')}</div>`;
  const upd = async (id, obj) => { const { error } = await sb.from('perfis').update(obj).eq('id', id); if (error) toast(erroMsg(error), true); else { toast('Atualizado.'); route(); } };
  $$('[data-aprovar]', a).forEach(b => b.onclick = () => upd(b.dataset.aprovar, { aprovado: true, ativo: true }));
  $$('[data-ativo]', a).forEach(b => b.onclick = () => upd(b.dataset.ativo, { ativo: b.dataset.v === 'true' }));
  $$('[data-elim]', a).forEach(b => b.onclick = async () => {
    if (!confirm(`Eliminar definitivamente a conta de ${b.dataset.nome}?\n\nA pessoa deixa de conseguir entrar e o perfil é apagado. As mensagens que escreveu ficam nos casos como "Colega". Não pode ser desfeito.`)) return;
    b.disabled = true;
    const { error } = await sb.rpc('eliminar_utilizador', { p_id: b.dataset.elim });
    b.disabled = false;
    if (error) return toast(erroMsg(error), true);
    toast('Conta eliminada.'); route();
  });
  $$('[data-papel]', a).forEach(s => s.onchange = () => upd(s.dataset.papel, { papel: s.value }));
  $$('[data-admin]', a).forEach(c => c.onchange = () => upd(c.dataset.admin, { is_admin: c.checked }));
  $$('[data-geral]', a).forEach(c => c.onchange = () => upd(c.dataset.geral, { pediatria_geral: c.checked }));
  $$('[data-gsub]', a).forEach(b => b.onclick = () => upd(b.dataset.gsub, { subespecialidades: $$(`[data-sub="${b.dataset.gsub}"]:checked`, a).map(x => x.value) }));
}

async function adminUnidades(a) {
  await carregarUnidades();
  a.innerHTML = `
    <section class="card"><h2>Novo ACES / ULS</h2>
      <form id="fa" class="row"><div><label for="aN">Nome do ACES</label><input id="aN" required maxlength="150" placeholder="ACES Lisboa Norte"></div>
        <div><label for="aU">ULS <span class="hint">(opcional)</span></label><input id="aU" maxlength="150" placeholder="ULS Santa Maria"></div>
        <div style="flex:0 0 auto"><button class="btn">Adicionar</button></div></form></section>
    <section class="card"><h2>Nova unidade funcional</h2>
      <form id="fu"><div class="grid2">
        <div class="field"><label for="uA">ACES</label><select id="uA" required><option value="">—</option>${st.aces.map(x => `<option value="${x.id}">${esc(x.nome)}</option>`).join('')}</select></div>
        <div class="field"><label for="uT">Tipo</label><select id="uT">${TIPOS_UNIDADE.map(t => `<option>${t}</option>`).join('')}</select></div>
        <div class="field"><label for="uN">Nome da unidade</label><input id="uN" required maxlength="150" placeholder="USF Exemplo"></div>
        <div class="field"><label for="uC">Centro de saúde / polo <span class="hint">(opcional)</span></label><input id="uC" maxlength="150"></div>
      </div><button class="btn">Adicionar unidade</button></form></section>
    ${st.aces.map(x => `<section class="card"><h2>${esc(x.nome)} ${x.uls ? `<span class="muted small">· ${esc(x.uls)}</span>` : ''}</h2>
      <div class="actions" style="margin:-4px 0 10px"><button class="btn secondary small" data-renaces="${x.id}" data-nome="${esc(x.nome)}" data-uls="${esc(x.uls || '')}">Editar ACES</button>
        <button class="btn secondary small" data-delaces="${x.id}">Apagar ACES</button></div>
      <div class="tablewrap"><table class="table"><thead><tr><th>Tipo</th><th>Unidade</th><th>Centro de saúde</th><th>Estado</th><th></th></tr></thead><tbody>
      ${st.unidades.filter(u => u.aces_id === x.id).map(u => `<tr><td>${esc(u.tipo)}</td><td>${esc(u.nome)}</td><td>${esc(u.centro_saude || '')}</td>
        <td>${u.ativo ? '<span class="badge p-normal">Ativa</span>' : '<span class="badge">Inativa</span>'}</td>
        <td><div class="actions" style="margin:0"><button class="btn secondary small" data-editu="${u.id}">Editar</button><button class="btn secondary small" data-togu="${u.id}" data-v="${!u.ativo}">${u.ativo ? 'Desativar' : 'Ativar'}</button></div></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Sem unidades.</td></tr>'}
      </tbody></table></div></section>`).join('')}`;

  const done = (error, msg) => { if (error) toast(erroMsg(error), true); else { toast(msg); route(); } };
  $('#fa').onsubmit = async (e) => { e.preventDefault(); const { error } = await sb.from('aces').insert({ nome: $('#aN').value.trim(), uls: $('#aU').value.trim() || null }); done(error, 'ACES adicionado.'); };
  $('#fu').onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await sb.from('unidades').insert({ aces_id: $('#uA').value, tipo: $('#uT').value, nome: $('#uN').value.trim(), centro_saude: $('#uC').value.trim() || null });
    done(error, 'Unidade adicionada.');
  };
  $$('[data-togu]', a).forEach(b => b.onclick = async () => { const { error } = await sb.from('unidades').update({ ativo: b.dataset.v === 'true' }).eq('id', b.dataset.togu); done(error, 'Atualizado.'); });
  $$('[data-editu]', a).forEach(b => b.onclick = async () => {
    const u = st.unidades.find(x => x.id === b.dataset.editu);
    const nome = prompt('Nome da unidade', u.nome); if (nome === null) return;
    const cs = prompt('Centro de saúde / polo', u.centro_saude || ''); if (cs === null) return;
    const tipo = prompt('Tipo (' + TIPOS_UNIDADE.join(', ') + ')', u.tipo); if (tipo === null) return;
    const { error } = await sb.from('unidades').update({ nome: nome.trim(), centro_saude: cs.trim() || null, tipo: TIPOS_UNIDADE.includes(tipo.trim()) ? tipo.trim() : u.tipo }).eq('id', u.id);
    done(error, 'Unidade atualizada.');
  });
  $$('[data-renaces]', a).forEach(b => b.onclick = async () => {
    const nome = prompt('Nome do ACES', b.dataset.nome); if (nome === null) return;
    const uls = prompt('ULS', b.dataset.uls); if (uls === null) return;
    const { error } = await sb.from('aces').update({ nome: nome.trim(), uls: uls.trim() || null }).eq('id', b.dataset.renaces);
    done(error, 'ACES atualizado.');
  });
  $$('[data-delaces]', a).forEach(b => b.onclick = async () => {
    if (!confirm('Apagar este ACES? Só é possível se não tiver unidades.')) return;
    const { error } = await sb.from('aces').delete().eq('id', b.dataset.delaces);
    done(error ? { message: 'Não é possível apagar: o ACES ainda tem unidades associadas.' } : null, 'ACES apagado.');
  });
}

async function adminEmails(a) {
  const { data } = await sb.from('emails_autorizados').select('*').order('created_at', { ascending: false });
  a.innerHTML = `<section class="card"><h2>Emails autorizados fora do domínio min-saude.pt</h2>
    <p class="muted small">Por defeito só emails @…min-saude.pt podem criar conta. Adicione aqui exceções (ex.: pediatras com email de hospital fora do domínio).</p>
    <form id="fe" class="row"><div><label for="eE">Email</label><input id="eE" type="email" required></div><div><label for="eN">Nota</label><input id="eN" maxlength="200"></div>
      <div style="flex:0 0 auto"><button class="btn">Autorizar</button></div></form>
    <div class="tablewrap" style="margin-top:14px"><table class="table"><tbody>${(data || []).map(x => `<tr><td>${esc(x.email)}</td><td class="muted">${esc(x.nota || '')}</td><td><button class="btn secondary small" data-del="${esc(x.email)}">Remover</button></td></tr>`).join('') || '<tr><td class="muted">Nenhum.</td></tr>'}</tbody></table></div></section>`;
  $('#fe').onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await sb.from('emails_autorizados').insert({ email: $('#eE').value.trim().toLowerCase(), nota: $('#eN').value.trim() || null });
    if (error) return toast(erroMsg(error), true); toast('Email autorizado.'); route();
  };
  $$('[data-del]', a).forEach(b => b.onclick = async () => { await sb.from('emails_autorizados').delete().eq('email', b.dataset.del); route(); });
}

async function adminEstatisticas(a) {
  const [{ data: vivos, error }, { data: avs }, { data: encsV }, { data: arq }] = await Promise.all([
    sb.from('casos').select('id, codigo, idade_valor, idade_unidade, sexo, estado, prioridade, desfecho, subespecialidade, created_at, primeira_resposta_em, fechado_em, unidades(nome, tipo, aces(nome))').order('created_at'),
    sb.from('avaliacoes').select('caso_id, utilidade, mudou_conduta, evitou_ref'),
    sb.from('encaminhamentos').select('caso_id, area, created_at, respondido_em'),
    sb.from('estatisticas_casos').select('*').order('mes'),
  ]);
  if (error) throw error;
  const H = (x, y) => (new Date(y) - new Date(x)) / 3600000;
  const avMap = Object.fromEntries((avs || []).map(x => [x.caso_id, x]));
  // registos normalizados: casos ainda na base + arquivo anónimo dos casos fechados já eliminados
  const regs = [
    ...vivos.map(c => ({
      vivo: true, c, codigo: c.codigo, mes: c.created_at.slice(0, 7), aces: c.unidades?.aces?.nome, unidade: unidadeTxt(c.unidades), tipo: c.unidades?.tipo,
      prioridade: c.prioridade, idade_valor: c.idade_valor, idade_unidade: c.idade_unidade, sexo: c.sexo, estado: c.estado,
      subespecialidade: c.subespecialidade, desfecho: c.desfecho,
      h1: c.primeira_resposta_em ? H(c.created_at, c.primeira_resposta_em) : null,
      dFecho: c.fechado_em ? H(c.created_at, c.fechado_em) / 24 : null,
      aval: avMap[c.id] || null,
      encs: (encsV || []).filter(e => e.caso_id === c.id).map(e => ({ area: e.area, h: e.respondido_em ? H(e.created_at, e.respondido_em) : null })),
      atrasado: prazoCaso(c).atrasado,
    })),
    ...(arq || []).map(x => ({
      vivo: false, codigo: '', mes: x.mes.slice(0, 7), aces: x.aces, unidade: x.unidade_tipo && x.unidade ? `${x.unidade_tipo} ${x.unidade}` : x.unidade, tipo: x.unidade_tipo,
      prioridade: x.prioridade, idade_valor: x.idade_valor, idade_unidade: x.idade_unidade, sexo: x.sexo, estado: 'fechado',
      subespecialidade: x.subespecialidade, desfecho: x.desfecho,
      h1: x.horas_1a_resposta == null ? null : Number(x.horas_1a_resposta), dFecho: x.dias_ate_fecho == null ? null : Number(x.dias_ate_fecho),
      aval: x.utilidade ? { utilidade: x.utilidade, mudou_conduta: x.mudou_conduta, evitou_ref: x.evitou_ref } : null,
      encs: (x.encaminhamentos || []).map(e => ({ area: e.area, h: e.horas_resposta == null ? null : Number(e.horas_resposta) })),
      atrasado: false,
    })),
  ].sort((x, y) => x.mes.localeCompare(y.mes));

  const conta = (arr, f) => arr.reduce((m, x) => { const k = f(x) || '—'; m[k] = (m[k] || 0) + 1; return m; }, {});
  const tabela = (titulo, obj, map = {}, ordenar = true) => `<section class="card"><h2>${titulo}</h2><table class="table"><tbody>${(ordenar ? Object.entries(obj).sort((x, y) => y[1] - x[1]) : Object.entries(obj)).map(([k, n]) => `<tr><td>${esc(map[k] || k)}</td><td style="text-align:right"><b>${n}</b></td></tr>`).join('') || '<tr><td class="muted">Sem dados.</td></tr>'}</tbody></table></section>`;
  const pct = (n, d) => d ? Math.round(100 * n / d) + '%' : '—';
  const respondidos = regs.filter(r => r.h1 != null);
  const noPrazo = respondidos.filter(r => r.h1 <= PRAZO_H[r.prioridade]).length;
  const comDesf = regs.filter(r => r.desfecho);
  const evitadas = comDesf.filter(r => r.desfecho === 'nao_referenciar' || r.desfecho === 'seguimento_mgf').length;
  const atrasados = regs.filter(r => r.atrasado).length;
  const avaliados = regs.filter(r => r.aval).map(r => r.aval);
  const refDecid = avaliados.filter(x => x.evitou_ref !== 'na');
  const encs = regs.flatMap(r => r.encs);
  const casosEnc = regs.filter(r => r.encs.length).length;
  const nArq = (arq || []).length;
  const porPrio = Object.keys(PRIORIDADES).map(k => { const r = respondidos.filter(x => x.prioridade === k); return `<tr><td>${PRIORIDADES[k]} <span class="muted small">(prazo ${PRAZO_TXT[k]})</span></td><td style="text-align:right">${fmtHoras(mediana(r.map(x => x.h1)))}</td><td style="text-align:right">${pct(r.filter(x => x.h1 <= PRAZO_H[k]).length, r.length)}</td></tr>`; }).join('');
  a.innerHTML = `<div class="stats">
      <div class="stat"><b>${regs.length}</b><span>Casos submetidos</span></div>
      <div class="stat"><b>${fmtHoras(mediana(respondidos.map(r => r.h1)))}</b><span>Mediana até 1.ª resposta</span></div>
      <div class="stat"><b>${pct(noPrazo, respondidos.length)}</b><span>Respondidos dentro do prazo</span></div>
      <div class="stat"><b style="color:${atrasados ? 'var(--urg)' : 'inherit'}">${atrasados}</b><span>Fora do prazo agora</span></div>
      <div class="stat"><b>${pct(evitadas, comDesf.length)}</b><span>Resolvidos sem referenciação</span></div>
      <div class="stat"><b>${fmtHoras(mediana(regs.filter(r => r.dFecho != null).map(r => r.dFecho * 24)))}</b><span>Mediana até fecho</span></div></div>
    <p class="small muted">${nArq ? `Inclui ${nArq} caso(s) fechado(s) já eliminado(s), contados a partir do registo estatístico anónimo.` : ''} Os casos fechados são eliminados 15 dias após o fecho; os indicadores mantêm-se.</p>
    <section class="card"><h2>Avaliação pelos MGF</h2>
      <div class="stats" style="margin:0">
        <div class="stat"><b>${pct(avaliados.length, respondidos.length)}</b><span>Respostas avaliadas (${avaliados.length}/${respondidos.length})</span></div>
        <div class="stat"><b>${avaliados.length ? (avaliados.reduce((t, x) => t + x.utilidade, 0) / avaliados.length).toFixed(1).replace('.', ',') : '—'}</b><span>Utilidade média (1 a 5)</span></div>
        <div class="stat"><b>${pct(avaliados.filter(x => x.mudou_conduta).length, avaliados.length)}</b><span>Mudou a conduta do MGF</span></div>
        <div class="stat"><b>${pct(refDecid.filter(x => x.evitou_ref === 'sim').length, refDecid.length)}</b><span>Referenciação/urgência evitada*</span></div></div>
      <p class="small muted" style="margin:10px 0 0">* Entre os casos em que o MGF tencionava referenciar (exclui "não tencionava referenciar").</p></section>
    <section class="card"><h2>Encaminhamentos para subespecialidade</h2>
      <div class="stats" style="margin:0">
        <div class="stat"><b>${pct(casosEnc, regs.length)}</b><span>Casos encaminhados (${casosEnc})</span></div>
        <div class="stat"><b>${fmtHoras(mediana(encs.filter(e => e.h != null).map(e => e.h)))}</b><span>Mediana até resposta do subespecialista</span></div></div>
      <table class="table" style="margin-top:10px"><thead><tr><th>Subespecialidade</th><th style="text-align:right">Pedidos</th><th style="text-align:right">Respondidos</th><th style="text-align:right">Mediana</th></tr></thead><tbody>${
        Object.entries(conta(encs, e => e.area)).sort((x, y) => y[1] - x[1]).map(([k, n]) => { const r = encs.filter(e => e.area === k && e.h != null);
          return `<tr><td>${esc(k)}</td><td style="text-align:right">${n}</td><td style="text-align:right">${r.length}</td><td style="text-align:right">${fmtHoras(mediana(r.map(e => e.h)))}</td></tr>`; }).join('') || '<tr><td colspan="4" class="muted">Sem encaminhamentos.</td></tr>'}</tbody></table></section>
    <section class="card"><h2>Exportar para Excel</h2>
      <p class="small muted">Ficheiro CSV <b>anónimo</b>, sem texto livre: código (só casos ainda ativos), mês, unidade, prioridade, idade, sexo, estado, subespecialidade, desfecho, tempos de resposta e avaliação do MGF. Abre diretamente no Excel.</p>
      <button class="btn" id="expCsv">Exportar ${regs.length} caso(s)</button></section>
    <section class="card"><h2>Tempo até 1.ª resposta por prioridade</h2><table class="table"><thead><tr><th></th><th style="text-align:right">Mediana</th><th style="text-align:right">No prazo</th></tr></thead><tbody>${porPrio}</tbody></table></section>
    <div class="grid2">
      ${tabela('Por mês de submissão', conta(regs, r => r.mes), {}, false)}
      ${tabela('Por desfecho', conta(comDesf, r => r.desfecho), DESFECHOS)}
      ${tabela('Por estado', conta(regs, r => r.vivo ? r.estado : 'fechado'), ESTADOS)}
      ${tabela('Por ACES', conta(regs, r => r.aces))}
      ${tabela('Por unidade', conta(regs, r => r.unidade))}
      ${tabela('Por prioridade', conta(regs, r => r.prioridade), PRIORIDADES)}
    </div>`;
  const num = (x) => x == null ? '' : x.toFixed(1).replace('.', ',');
  const dataPT = (d) => d ? new Date(d).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' }) : '';
  $('#expCsv').onclick = () => exportarCSV(regs.map(r => ({
    codigo: r.codigo || '(eliminado)', mes: r.mes, data_submissao: r.vivo ? dataPT(r.c.created_at) : '',
    aces: r.aces || '', unidade: r.unidade || '', tipo_unidade: r.tipo || '',
    prioridade: PRIORIDADES[r.prioridade] || r.prioridade || '', idade: r.idade_valor ?? '', idade_unidade: r.idade_unidade || '', sexo: r.sexo || '',
    estado: ESTADOS[r.estado] || r.estado, subespecialidade: r.subespecialidade || '', desfecho: r.desfecho ? DESFECHOS[r.desfecho] || r.desfecho : '',
    horas_ate_1a_resposta: num(r.h1), prazo_horas: PRAZO_H[r.prioridade] ?? '',
    dentro_do_prazo: r.h1 == null ? (r.atrasado ? 'não (pendente)' : 'pendente') : r.h1 <= PRAZO_H[r.prioridade] ? 'sim' : 'não',
    dias_ate_fecho: num(r.dFecho),
    encaminhado_para: r.encs.map(e => e.area).join(', '),
    mgf_utilidade: r.aval?.utilidade ?? '', mgf_mudou_conduta: r.aval ? (r.aval.mudou_conduta ? 'sim' : 'não') : '',
    mgf_evitou_referenciacao: r.aval ? { sim: 'sim', nao: 'não', na: 'não tencionava' }[r.aval.evitou_ref] : '',
  })), `PedLink-casos-${new Date().toISOString().slice(0, 10)}.csv`);
}


// ---------------------------------------------------------------------------
// Calendário (.ics e Google Calendar) — sem dados clínicos, só o código do caso
// ---------------------------------------------------------------------------
function icsData(d) { return new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }
function textoCal(c) {
  return { titulo: `PedLink — reunião caso ${c.codigo}`, local: c.reuniao_local || '', desc: `Discussão do caso ${c.codigo} no PedLink: ${location.origin + location.pathname}#/caso/${c.id}` };
}
function icsUrl(c) {
  const t = textoCal(c), ini = new Date(c.reuniao_em), fim = new Date(ini.getTime() + 30 * 60000);
  const e = (x) => String(x).replace(/\\/g, '\\\\').replace(/[,;]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PedLink//PT', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    'UID:' + c.id + '-' + icsData(ini) + '@pedlink', 'DTSTAMP:' + icsData(Date.now()), 'DTSTART:' + icsData(ini), 'DTEND:' + icsData(fim),
    'SUMMARY:' + e(t.titulo), 'LOCATION:' + e(t.local), 'DESCRIPTION:' + e(t.desc),
    'BEGIN:VALARM', 'TRIGGER:-PT30M', 'ACTION:DISPLAY', 'DESCRIPTION:' + e(t.titulo), 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics);
}
function googleCalUrl(c) {
  const t = textoCal(c), ini = new Date(c.reuniao_em), fim = new Date(ini.getTime() + 30 * 60000);
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(t.titulo) + '&dates=' + icsData(ini) + '/' + icsData(fim)
    + '&location=' + encodeURIComponent(t.local) + '&details=' + encodeURIComponent(t.desc);
}

// ---------------------------------------------------------------------------
// Privacidade e termos
// ---------------------------------------------------------------------------
async function textoPrivacidade() {
  const { data } = await sb.from('conteudos').select('titulo, corpo').eq('chave', 'privacidade').maybeSingle();
  return data || { titulo: 'Privacidade e termos de uso', corpo: 'Texto ainda não disponível.' };
}
async function vistaPrivacidade(v) {
  const t = await textoPrivacidade();
  v.innerHTML = `<h1>${esc(t.titulo)}</h1><section class="card"><div class="prose" id="pvTxt">${esc(t.corpo)}</div>
    ${st.perfil?.termos_aceites_em ? `<p class="small muted" style="margin-top:12px">Aceite por si em ${fmtDataHora(st.perfil.termos_aceites_em)}.</p>` : ''}
    ${isAdmin() ? `<div class="actions"><button class="btn secondary small" id="editPv">Editar texto</button></div>` : ''}</section>`;
  if (!isAdmin()) return;
  $('#editPv').onclick = () => {
    $('#pvTxt').outerHTML = `<form id="fpv"><div class="field"><input id="pvT" value="${esc(t.titulo)}" maxlength="200"></div>
      <div class="field"><textarea id="pvB" rows="22">${esc(t.corpo)}</textarea></div>
      <div class="actions"><button class="btn">Guardar</button></div></form>`;
    $('#editPv').remove();
    $('#fpv').onsubmit = async (e) => {
      e.preventDefault();
      const { error } = await sb.from('conteudos').upsert({ chave: 'privacidade', titulo: $('#pvT').value.trim(), corpo: $('#pvB').value, updated_at: new Date().toISOString() });
      if (error) return toast(erroMsg(error), true);
      toast('Texto atualizado.'); route();
    };
  };
}
async function ecraTermos() {
  const t = await textoPrivacidade();
  document.body.innerHTML = `<div class="auth"><div class="card" style="width:min(720px,100%)">
    <div class="brand" style="padding:0 0 12px"><img src="icons/logo.svg" alt="">PedLink</div>
    <h1 style="margin-top:0">${esc(t.titulo)}</h1>
    <p class="muted small">Antes de começar, leia e aceite as regras de utilização.</p>
    <div class="prose termos">${esc(t.corpo)}</div>
    <label class="check" style="margin:14px 0"><input type="checkbox" id="tAc"> <span>Li e aceito. Comprometo-me a <b>não introduzir dados que identifiquem doentes</b>.</span></label>
    <button class="btn" id="tOk" disabled style="width:100%">Continuar</button>
    <div style="text-align:center;margin-top:10px"><button class="linkbtn" id="tSair">Sair</button></div></div></div>`;
  $('#tAc').onchange = () => { $('#tOk').disabled = !$('#tAc').checked; };
  $('#tSair').onclick = () => sair();
  $('#tOk').onclick = async () => {
    $('#tOk').disabled = true;
    const { error } = await sb.from('perfis').update({ termos_aceites_em: new Date().toISOString() }).eq('id', st.perfil.id);
    if (error) { $('#tOk').disabled = false; return toast(erroMsg(error), true); }
    await carregarPerfil();
    if (!st.perfil.termos_aceites_em) st.perfil.termos_aceites_em = new Date().toISOString();
    location.reload();
  };
}

// ---------------------------------------------------------------------------
// Notificações no telemóvel (Web Push)
// ---------------------------------------------------------------------------
const EM_APP = (navigator.standalone === true) || matchMedia('(display-mode: standalone)').matches;
const PUSH_OK = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
function b64urlParaBytes(b64) {
  const pad = '='.repeat((4 - b64.length % 4) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, ch => ch.charCodeAt(0));
}
async function subscricaoAtual() {
  if (!PUSH_OK) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}
async function ativarPush() {
  if (!PUSH_OK) throw new Error(IOS && !EM_APP ? 'No iPhone, as notificações só funcionam com o PedLink instalado no ecrã principal (Partilhar → Adicionar ao ecrã principal) e aberto a partir do ícone.' : 'Este navegador não suporta notificações.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Notificações não autorizadas. Pode autorizar nas Definições do telemóvel › Notificações › PedLink.');
  const { data: cfg } = await sb.from('config_publica').select('valor').eq('chave', 'vapid_public').maybeSingle();
  if (!cfg?.valor) throw new Error('O serviço de notificações ainda não está configurado no servidor.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlParaBytes(cfg.valor) });
  const j = sub.toJSON();
  const { error } = await sb.rpc('registar_push', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_dispositivo: (IOS ? 'iPhone/iPad' : navigator.platform || 'browser').slice(0, 60) });
  if (error) throw error;
}
async function desativarPush() {
  const sub = await subscricaoAtual();
  if (!sub) return;
  try { await sb.from('push_subscricoes').delete().eq('endpoint', sub.endpoint); } catch { /* ignore */ }
  try { await sub.unsubscribe(); } catch { /* ignore */ }
}
async function cartaoPush(el) {
  const sub = await subscricaoAtual().catch(() => null);
  let reg = false;
  if (sub) { const { data } = await sb.from('push_subscricoes').select('id').eq('endpoint', sub.endpoint).maybeSingle(); reg = !!data; }
  const ativo = sub && reg && Notification.permission === 'granted';
  el.innerHTML = `<h2>${icon('sino')} Notificações no telemóvel</h2>
    ${!PUSH_OK ? `<p class="small">${IOS && !EM_APP
      ? 'No iPhone, as notificações só funcionam com o PedLink <b>instalado no ecrã principal</b>: no Safari toque em Partilhar → "Adicionar ao ecrã principal", e depois abra o PedLink a partir desse ícone e volte aqui.'
      : 'Este navegador não suporta notificações.'}</p>`
    : ativo ? `<p class="small"><span class="badge p-normal">Ativas neste dispositivo</span> Recebe aqui os avisos de casos novos, mensagens, prazos ultrapassados${isAdmin() ? ' e pedidos de acesso' : ''}.</p>
      <div class="actions"><button class="btn secondary small" id="pushTeste">Enviar notificação de teste</button><button class="btn secondary small" id="pushOff">Desativar</button></div>`
    : `<p class="small">Receba no telemóvel os avisos de casos novos, mensagens, prazos ultrapassados${isAdmin() ? ' e pedidos de acesso' : ''}, mesmo com a app fechada.</p>
      <button class="btn" id="pushOn">${icon('sino')} Ativar notificações</button>`}
    ${isPed() ? `<label class="small" style="display:flex;gap:8px;align-items:flex-start;margin-top:14px"><input type="checkbox" id="emailAvisos" ${st.perfil.email_avisos !== false ? 'checked' : ''} style="width:auto;margin-top:3px">
      <span><b>Receber também por email</b> os casos novos, encaminhamentos e casos que lhe sejam atribuídos (sem informação clínica, só o código e a ligação).</span></label>` : ''}`;
  $('#emailAvisos', el)?.addEventListener('change', async (e) => {
    const v = e.target.checked;
    const { error } = await sb.from('perfis').update({ email_avisos: v }).eq('id', st.perfil.id);
    if (error) { e.target.checked = !v; return toast(erroMsg(error), true); }
    st.perfil.email_avisos = v; toast(v ? 'Avisos por email ligados.' : 'Avisos por email desligados.');
  });
  $('#pushOn', el)?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try { await ativarPush(); toast('Notificações ativadas neste dispositivo.'); } catch (err) { toast(erroMsg(err), true); }
    cartaoPush(el);
  });
  $('#pushOff', el)?.addEventListener('click', async () => { await desativarPush(); toast('Notificações desativadas.'); cartaoPush(el); });
  $('#pushTeste', el)?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    const { error } = await sb.rpc('notificacao_teste');
    toast(error ? erroMsg(error) : 'Enviada. Deve chegar dentro de segundos.', !!error);
    setTimeout(() => { e.target.disabled = false; }, 3000);
  });
}

// ---------------------------------------------------------------------------
// Indicadores e exportação anónima
// ---------------------------------------------------------------------------
function mediana(arr) { if (!arr.length) return null; const a = [...arr].sort((x, y) => x - y), m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }
function fmtHoras(h) { return h == null ? '—' : h < 48 ? h.toFixed(h < 10 ? 1 : 0).replace('.', ',') + ' h' : (h / 24).toFixed(1).replace('.', ',') + ' dias'; }
async function exportarCSV(linhas, nome) {
  const cab = Object.keys(linhas[0] || { sem_dados: '' });
  const cel = (x) => { const t = x == null ? '' : String(x); return /[;"\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const csv = '﻿' + [cab.join(';'), ...linhas.map(l => cab.map(k => cel(l[k])).join(';'))].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const file = new File([blob], nome, { type: 'text/csv' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: nome }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}


// ---------------------------------------------------------------------------
// Código do caso: ponte entre o PedLink (anónimo) e o processo clínico oficial
// ---------------------------------------------------------------------------
function textoProcesso(c) { return `Caso discutido com a Pediatria hospitalar através do PedLink — código ${c.codigo}.`; }
async function copiarTexto(txt, btn) {
  let ok = false;
  try { await navigator.clipboard.writeText(txt); ok = true; } catch {
    const ta = document.createElement('textarea'); ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); try { ok = document.execCommand('copy'); } catch { /* ignore */ } ta.remove();
  }
  if (ok && btn) { const t = btn.innerHTML; btn.innerHTML = '✓ Copiado'; setTimeout(() => { btn.innerHTML = t; }, 1800); }
  toast(ok ? 'Copiado. Cole no registo da consulta do doente.' : 'Não foi possível copiar: selecione o texto e copie manualmente.', !ok);
}
function cartaoCodigo(c, meu, ped) {
  const ref = c.desfecho === 'referenciar';
  if (meu) {
    const recente = Date.now() - new Date(c.created_at) < 72 * 3600000;
    return `<section class="card codigo ${recente || ref ? 'destaque' : ''}">
      <div class="cod-top"><div><span class="muted small">Código do caso</span><div class="cod">${esc(c.codigo)}</div></div>
        <button class="btn ${recente ? '' : 'secondary'} small" data-copiar="${esc(textoProcesso(c))}">${icon('copiar')} Copiar para o processo</button></div>
      <p class="small" style="margin:8px 0 0">Cole este texto no <b>registo da consulta no processo clínico do doente</b> (SClínico/MIM@UF): <i>"${esc(textoProcesso(c))}"</i> É assim que o caso fica ligado ao doente, sem identificação na app.</p>
      ${ref ? `<div class="alert warn small" style="margin:10px 0 0"><b>Desfecho: referenciar.</b> Faça a referenciação formal pelo circuito habitual (<b>CTH</b>) e escreva o código <b>${esc(c.codigo)}</b> no texto do pedido.
        <button class="btn secondary small" style="margin-top:6px" data-copiar="Referenciação na sequência de discussão PedLink — código ${esc(c.codigo)}.">${icon('copiar')} Copiar texto para a CTH</button></div>` : ''}
    </section>`;
  }
  if (ped) {
    return `<div class="codline small"><span>Código: <b>${esc(c.codigo)}</b></span>
      <button class="btn secondary small" data-copiar="${esc(c.codigo)}">${icon('copiar')} Copiar</button>
      <span class="muted">Precisa de identificar o doente? Peça na Conversa: "envie-me a identificação do ${esc(c.codigo)} por email institucional".</span></div>`;
  }
  return '';
}

const INSTRUCOES_PADRAO = `O código do caso
Cada caso recebe automaticamente um código único, sequencial por ordem de entrada: PL-2026-0001, PL-2026-0002, … Este código é a única ligação entre o PedLink e o doente. A identificação (nome, nº de utente, processo) nunca entra na app.

Médico de família (MGF)
1. Crie o caso em "Novo caso" com dados clínicos anonimizados: idade (até aos 3 anos, em meses), sexo, história, exame objetivo, exames e uma pergunta concreta.
2. Depois de submeter, toque em "Copiar para o processo" e cole o texto no registo da consulta no processo clínico do doente (SClínico/MIM@UF). Assim sabe sempre a que doente corresponde cada código.
3. Acompanhe a resposta na app (recebe notificação). Use a Conversa para esclarecer dúvidas, sempre sem identificar o doente.
4. Se a Pediatria indicar "Referenciar": faça a referenciação formal pelo circuito habitual (CTH) e escreva o código PedLink no texto do pedido (há um botão para copiar).
5. Se o pediatra pedir a identificação antes disso, envie o nº de utente por email institucional (@…min-saude.pt), indicando o código. Nunca na app.
6. Depois de fechado, o caso fica disponível 15 dias e é eliminado automaticamente (recebe um aviso 3 dias antes). Registe a resposta no processo clínico do doente: há um botão "Copiar resposta para o processo". Avalie a resposta antes da eliminação.

Pediatria hospitalar
1. A Pediatria geral recebe os casos novos (notificação no telemóvel): use "Atribuir a mim" e responda dentro do prazo: muito prioritário 30 dias, prioritário 60 dias, normal 120 dias.
2. Se precisar de um subespecialista, use "Encaminhar para subespecialidade": escolha a área (e, se quiser, o colega) e escreva a pergunta. O subespecialista é notificado e passa a ser o responsável pelo caso: responde ao MGF e regista o desfecho. Sem colega escolhido, o primeiro subespecialista a responder fica responsável.
3. Responda na app ou marque reunião (o convite de calendário leva apenas o código).
4. Registe o desfecho. Se "Referenciar à consulta hospitalar", o pedido formal chega via CTH com o código PedLink no texto: associe-o ao caso pelo código.
5. Se precisar de identificar o doente antes (ex.: consultar o processo hospitalar), peça na Conversa "envie-me a identificação do PL-…"; o MGF responde por email institucional.

Acesso
• Ao criar conta confirma o email institucional com um código de 6 dígitos; depois, de 30 em 30 dias, a app volta a pedir um código enviado para o email.

Regras essenciais
• Nunca escreva nome, nº de utente, NIF, nº de processo, data de nascimento completa, morada, escola ou contactos: nem nos campos, nem nas mensagens, nem no ditado, nem nas imagens.
• Situações emergentes seguem para o Serviço de Urgência, não para a app.
• O PedLink não substitui o registo no processo clínico nem a referenciação formal.
• Os casos fechados são eliminados 15 dias após o fecho; para os indicadores fica apenas um registo estatístico anónimo.`;

async function vistaInstrucoes(v) {
  const { data } = await sb.from('conteudos').select('titulo, corpo').eq('chave', 'instrucoes').maybeSingle();
  const t = data || { titulo: 'Como funciona o PedLink', corpo: INSTRUCOES_PADRAO };
  const html = esc(t.corpo).split(/\n{2,}/).map(bloco => {
    const [primeira, ...resto] = bloco.split('\n');
    return resto.length && !/^[\d•]/.test(primeira) ? `<h2>${primeira}</h2><div class="prose">${resto.join('\n')}</div>` : `<div class="prose">${bloco}</div>`;
  }).join('');
  v.innerHTML = `<h1>${esc(t.titulo)}</h1>
    <div class="alert info small">${icon('info')} Resumo: <b>o código do caso (PL-…) é a ponte</b>. Fica no processo clínico oficial do doente e na referenciação CTH; a app só tem dados anonimizados.</div>
    <section class="card instr" id="inTxt">${html}</section>
    ${isAdmin() ? `<div class="actions"><button class="btn secondary small" id="editIn">Editar instruções</button></div>` : ''}`;
  if (!isAdmin()) return;
  $('#editIn').onclick = () => {
    $('#inTxt').outerHTML = `<form id="fin" class="card"><div class="field"><input id="inT" value="${esc(t.titulo)}" maxlength="200"></div>
      <div class="field"><textarea id="inB" rows="24">${esc(t.corpo)}</textarea></div>
      <p class="small muted">Linha em branco separa secções; a primeira linha de cada secção é o título.</p>
      <div class="actions"><button class="btn">Guardar</button></div></form>`;
    $('#editIn').remove();
    $('#fin').onsubmit = async (e) => {
      e.preventDefault();
      const { error } = await sb.from('conteudos').upsert({ chave: 'instrucoes', titulo: $('#inT').value.trim(), corpo: $('#inB').value, updated_at: new Date().toISOString() });
      if (error) return toast(erroMsg(error), true);
      toast('Instruções atualizadas.'); route();
    };
  };
}



// ---------------------------------------------------------------------------
// Encaminhamento para subespecialidade (Pediatria geral -> subespecialista)
// ---------------------------------------------------------------------------
function cartaoEncaminhamentos(c, encs, pediatras, gere) {
  const eu = st.perfil;
  const paraMim = encs.filter(e => !e.respondido_em && (e.para_id === eu.id || (!e.para_id && (eu.subespecialidades || []).includes(e.area))));
  const item = (e) => `<li class="enc ${e.respondido_em ? 'ok' : 'pend'}">
      <div class="enc-h"><b>${esc(e.area)}</b>${e.para ? ` · ${esc(e.para.nome)}` : ''}
        <span class="badge ${e.respondido_em ? 'p-normal' : 'p-prioritario'}">${e.respondido_em ? 'Respondido' : 'Pendente'}</span></div>
      <div class="enc-q">${esc(e.pergunta)}</div>
      <div class="small muted">Encaminhado por ${esc(e.autor?.nome || 'colega')} em ${fmtDataHora(e.created_at)}${e.respondido_em ? ` · respondido por ${esc(e.resp?.nome || 'subespecialista')} em ${fmtDataHora(e.respondido_em)} (${fmtHoras((new Date(e.respondido_em) - new Date(e.created_at)) / 3600000)})` : ''}</div>
      ${!e.respondido_em && e.criado_por === eu.id ? `<button type="button" class="linkbtn small" data-delenc="${e.id}">Cancelar encaminhamento</button>` : ''}</li>`;
  return `<section class="card" id="encCard"><h2>Subespecialidades</h2>
    ${paraMim.length ? `<div class="alert warn small"><b>Caso encaminhado para si (${esc(paraMim.map(e => e.area).join(', '))}).</b> ${c.pediatra_id === eu.id ? 'É agora o(a) responsável pelo caso' : 'Ao responder, passa a ser o(a) responsável pelo caso'}: responda ao MGF em <b>Gestão do caso</b> ou na <b>Conversa</b> e registe o desfecho. Use "Nota interna" para falar só com a Pediatria.</div>` : ''}
    ${encs.length ? `<ul class="enclist">${encs.map(item).join('')}</ul>` : '<p class="muted small">Sem encaminhamentos. Se precisar do apoio de um subespecialista, encaminhe o caso.</p>'}
    ${c.estado !== 'fechado' ? `<button type="button" class="btn secondary small" id="encAbrir">${icon('enviar')} Encaminhar para subespecialidade</button>
    <form id="fenc" hidden style="margin-top:12px">
      <div class="field"><label for="encA">Subespecialidade</label><select id="encA" required><option value="">—</option>${SUBESP.map(a => {
        const n = pediatras.filter(p => (p.subespecialidades || []).includes(a)).length;
        return `<option value="${esc(a)}">${esc(a)}${n ? ` (${n})` : ' (sem colegas registados)'}</option>`; }).join('')}</select></div>
      <div class="field"><label for="encP">Colega <span class="hint">(opcional: sem escolha, todos os da subespecialidade são notificados e o primeiro a responder fica responsável)</span></label><select id="encP"><option value="">Todos da subespecialidade</option></select></div>
      <div class="field"><div class="labelrow"><label for="encQ">Pergunta para o subespecialista</label>${botaoDitar('encQ')}</div><textarea id="encQ" rows="3" maxlength="4000" required placeholder="O que precisa que o subespecialista responda?"></textarea><div class="fielderr" id="encErr"></div></div>
      <div class="actions"><button class="btn">Encaminhar</button><button type="button" class="btn secondary" id="encFechar">Cancelar</button></div>
    </form>` : ''}
  </section>`;
}
function ligarEncaminhamentos(v, c, pediatras) {
  const f = $('#fenc', v);
  $('#encAbrir', v)?.addEventListener('click', () => { f.hidden = false; $('#encAbrir', v).hidden = true; $('#encA', v).focus(); });
  $('#encFechar', v)?.addEventListener('click', () => { pararDitado(); f.hidden = true; $('#encAbrir', v).hidden = false; });
  $('#encA', v)?.addEventListener('change', () => {
    const a = $('#encA', v).value;
    $('#encP', v).innerHTML = '<option value="">Todos da subespecialidade</option>' + pediatras.filter(p => (p.subespecialidades || []).includes(a) && p.id !== st.perfil.id)
      .map(p => `<option value="${p.id}">${esc(p.nome)}</option>`).join('');
  });
  if (f) f.onsubmit = async (e) => {
    e.preventDefault(); pararDitado();
    const q = $('#encQ', v).value.trim();
    const b = verificarTexto(q).bloqueios;
    if (b.length) { $('#encErr', v).textContent = 'Remova: ' + b.join(', ') + '.'; return; }
    const area = $('#encA', v).value, para = $('#encP', v).value || null;
    if (!para && !pediatras.some(p => (p.subespecialidades || []).includes(area)) && !confirm(`Ainda não há colegas de ${area} registados no PedLink. Encaminhar mesmo assim? (ninguém será notificado até um administrador associar um colega a esta subespecialidade)`)) return;
    const { error } = await sb.from('encaminhamentos').insert({ caso_id: c.id, area, para_id: para, pergunta: q });
    if (error) return toast(erroMsg(error), true);
    toast(`Encaminhado para ${area}. ${para ? 'O colega foi notificado e passa a ser o responsável.' : 'Os colegas foram notificados; o primeiro a responder fica responsável.'}`); route();
  };
  $$('[data-delenc]', v).forEach(b => b.onclick = async () => {
    if (!confirm('Cancelar este encaminhamento?')) return;
    const { error } = await sb.from('encaminhamentos').delete().eq('id', b.dataset.delenc);
    if (error) return toast(erroMsg(error), true);
    toast('Encaminhamento cancelado.'); route();
  });
}

// ---------------------------------------------------------------------------
// Eliminação automática 15 dias após o fecho: lembrar de registar a resposta no processo
// ---------------------------------------------------------------------------
const DIAS_ELIMINACAO = 15;
function textoRespostaProcesso(c) {
  const partes = [`Discussão PedLink ${c.codigo} com a Pediatria hospitalar${c.pediatra?.nome ? ` (${c.pediatra.nome})` : ''}.`];
  if (c.resposta) partes.push(`Resposta: ${c.resposta}`);
  if (c.desfecho) partes.push(`Desfecho: ${DESFECHOS[c.desfecho]}${c.desfecho_nota ? ` (${c.desfecho_nota})` : ''}.`);
  return partes.join('\n');
}
function cartaoEliminacao(c, meu, ped) {
  if (c.estado !== 'fechado' || !c.fechado_em || !(meu || ped)) return '';
  const quando = new Date(new Date(c.fechado_em).getTime() + DIAS_ELIMINACAO * 86400000);
  const dias = Math.max(0, Math.ceil((quando - Date.now()) / 86400000));
  return `<div class="alert ${dias <= 3 ? 'err' : 'warn'} small"><b>Caso fechado: será eliminado automaticamente a ${fmtData(quando)}</b> (${dias === 0 ? 'hoje' : `dentro de ${dias} dia${dias === 1 ? '' : 's'}`}), com mensagens e imagens.
    ${meu ? 'Registe a resposta da Pediatria no <b>processo clínico do doente</b> antes disso.' : 'O médico de família foi lembrado de registar a resposta no processo clínico.'}
    ${c.resposta || c.desfecho ? `<div style="margin-top:8px"><button class="btn secondary small" data-copiar="${esc(textoRespostaProcesso(c))}">${icon('copiar')} Copiar resposta para o processo</button></div>` : ''}</div>`;
}

// ---------------------------------------------------------------------------
// Avaliação da resposta pelo MGF (indicador principal de qualidade)
// ---------------------------------------------------------------------------
const AV_REF = { sim: 'Sim, evitou referenciação/urgência', nao: 'Não, foi ou será referenciado', na: 'Não tencionava referenciar' };
function resumoAvaliacao(a) {
  return `<b>Utilidade ${a.utilidade}/5</b> · ${a.mudou_conduta ? 'mudou a conduta' : 'não mudou a conduta'} · ${esc(AV_REF[a.evitou_ref])}`;
}
function cartaoAvaliacao(c, meu, a) {
  if (!c.primeira_resposta_em) return '';
  if (!meu) return a ? `<div class="alert info small">${icon('info')} Avaliação do MGF: ${resumoAvaliacao(a)}</div>` : '';
  if (a) return `<section class="card aval feita" id="avCard"><div class="cod-top"><div><span class="muted small">A sua avaliação da resposta</span><div>${resumoAvaliacao(a)}</div></div>
    <button class="btn secondary small" id="avEditar">Alterar</button></div></section>`;
  return formAvaliacao(a);
}
function formAvaliacao(a) {
  const r = (nome, val, txt, chk) => `<label><input type="radio" name="${nome}" value="${val}" ${chk ? 'checked' : ''} required> ${txt}</label>`;
  return `<form class="card aval" id="avCard">
    <h2 style="margin-bottom:4px">Avalie a resposta da Pediatria</h2>
    <p class="small muted" style="margin-top:0">3 perguntas, 30 segundos. Serve para os indicadores de qualidade do projeto (agregados).</p>
    <div class="field"><label>1. Qual a utilidade da resposta?</label><div class="seg nota">${[1, 2, 3, 4, 5].map(n => r('avU', n, n, a?.utilidade === n)).join('')}</div>
      <div class="small muted" style="display:flex;justify-content:space-between"><span>1 = nada útil</span><span>5 = muito útil</span></div></div>
    <div class="field"><label>2. A resposta mudou a sua conduta?</label><div class="seg">${r('avC', 'true', 'Sim', a?.mudou_conduta === true)}${r('avC', 'false', 'Não', a?.mudou_conduta === false)}</div></div>
    <div class="field"><label>3. Evitou uma referenciação à consulta hospitalar ou ida à urgência?</label><div class="seg">${Object.entries(AV_REF).map(([k, t]) => r('avR', k, t, a?.evitou_ref === k)).join('')}</div></div>
    <button class="btn">Guardar avaliação</button></form>`;
}
function ligarAvaliacao(v, c, a) {
  const ligarForm = () => {
    const f = $('#avCard', v);
    if (!f || f.tagName !== 'FORM') return;
    f.onsubmit = async (e) => {
      e.preventDefault();
      const val = (n) => f.querySelector(`input[name="${n}"]:checked`)?.value;
      const row = { caso_id: c.id, utilidade: Number(val('avU')), mudou_conduta: val('avC') === 'true', evitou_ref: val('avR') };
      const { error } = a ? await sb.from('avaliacoes').update(row).eq('caso_id', c.id) : await sb.from('avaliacoes').insert(row);
      if (error) return toast(erroMsg(error), true);
      toast('Obrigado! Avaliação registada.'); route();
    };
  };
  $('#avEditar', v)?.addEventListener('click', () => { $('#avCard', v).outerHTML = formAvaliacao(a); ligarForm(); });
  ligarForm();
}

// ---------------------------------------------------------------------------
// Fim de sessão por inatividade (só no navegador; a app instalada é pessoal)
// ---------------------------------------------------------------------------
const INATIVO_MIN = 30;
function vigiarInatividade() {
  if (EM_APP) return;
  let ultimo = Date.now();
  const marca = () => { ultimo = Date.now(); };
  ['pointerdown', 'keydown', 'touchstart', 'scroll', 'input'].forEach(ev => addEventListener(ev, marca, { passive: true, capture: true }));
  const verifica = () => {
    if (st.perfil && Date.now() - ultimo > INATIVO_MIN * 60000) {
      ultimo = Date.now();
      sair(`Sessão terminada após ${INATIVO_MIN} minutos sem atividade, para proteger os casos em computadores partilhados.`);
    }
  };
  setInterval(verifica, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') verifica(); });
}

// ---------------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------------
let recuperacao = false;
async function arrancar() {
  aplicarTema();
  const { data: { session } } = await sb.auth.getSession();
  st.session = session;
  await carregarUnidades();
  if (recuperacao || location.hash.startsWith('#/nova-password')) { if (session) return ecraNovaPassword(); }
  const qs = new URLSearchParams(location.search + '&' + location.hash.replace(/^#\/?[^?&]*[?&]?/, ''));
  const errDesc = qs.get('error_description');
  if (errDesc) history.replaceState(null, '', location.pathname + (location.hash.startsWith('#/') ? location.hash.split('?')[0] : ''));
  if (!session) {
    st.perfil = null;
    if (errDesc) return ecraAuth('entrar', /expired|invalid/i.test(errDesc)
      ? 'A ligação de confirmação já não é válida (expirou ou já foi usada). Tente entrar com o email e palavra-passe; se a conta ainda não estiver confirmada, use "Recuperar acesso" para receber nova ligação.'
      : 'Erro na ligação recebida por email: ' + esc(errDesc));
    return ecraAuth();
  }
  st.perfilErro = null;
  try { await carregarPerfil(); } catch (e) { st.perfil = null; st.perfilErro = e?.message || String(e); console.error(e); }
  if (st.perfil && !verificacaoValida(st.perfil)) return pedirCodigoMensal();
  if (!st.perfil || !st.perfil.aprovado || !st.perfil.ativo) return ecraPendente();
  if (!st.perfil.termos_aceites_em) return ecraTermos();
  shell();
  route();
}

sb.auth.onAuthStateChange((evt, session) => {
  if (evt === 'PASSWORD_RECOVERY') { recuperacao = true; st.session = session; ecraNovaPassword(); return; }
  if (evt === 'SIGNED_IN' && (!st.session || st.session.user.id !== session?.user.id)) { st.session = session; setTimeout(arrancar, 0); }
  if (evt === 'SIGNED_OUT' && st.perfil) { st.session = null; st.perfil = null; ecraAuth(); }
});
window.addEventListener('hashchange', () => { if (st.perfil && !location.hash.startsWith('#/nova-password')) route(); });
setInterval(() => { if (document.visibilityState === 'visible') atualizarContador(); }, 60000);
// a verificação expira com a app aberta: volta a pedir o código
setInterval(() => { if (st.perfil && st.session && !verificacaoValida(st.perfil) && !$('#fcod')) arrancar(); }, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && st.perfil && st.session && !verificacaoValida(st.perfil) && !$('#fcod')) arrancar(); });
vigiarInatividade();

arrancar();

// Registro dos módulos do app pessoal. Cada módulo é independente: se as tabelas dele ainda não existem
// no banco (ou dá erro), só ele mostra o aviso e o resto da Central continua funcionando.
import { C, M, e, head, empty, SVG, today } from './ctx.js';
import * as treino from './treino.js';
import * as tempo from './tempo.js';
import * as noticias from './noticias.js';
import * as foco from './foco.js';
import * as projetos from './projetos.js';
import * as financas from './financas.js';
import * as escola from './escola.js';
import * as habitos from './habitos.js';
import * as notas from './notas.js';
import * as atalhos from './atalhos.js';
import * as agenda from './agenda.js';
import * as assistente from './assistente.js';
import * as alarme from './alarme.js';
import * as seguranca from './seguranca.js';
import * as push from './push.js';
import { eventsOn, cached as gcalCached } from './agenda.js';
import { info as newsInfo } from './noticias.js';

const FILES = [treino, tempo, noticias, foco, projetos, financas, escola, habitos, notas, atalhos, agenda, assistente, alarme, seguranca];
export const MODULES = FILES.map((f) => f.mod);
const byId = Object.fromEntries(MODULES.map((m) => [m.id, m]));
const failed = new Map(); // id → mensagem
const GROUPS = ['Núcleo', 'Negócio', 'Vida e estudos', 'IA e nativo'];
// atalhos para telas que já existiam na Central, mostrados no hub junto com os módulos
const CORE = [
  { group: 'Núcleo', name: 'Lembretes', desc: 'Lembretes com horário e notificação', href: '#/lembretes', icon: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>' },
  { group: 'Núcleo', name: 'Ajustes', desc: 'Aparência, tela inicial, notificações e conta', href: '#/ajustes', icon: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>' },
  { group: 'Negócio', lock: true, name: 'Dashboard', desc: 'Visão geral, clientes, projetos, Lead Finder, despesas, finanças e ajustes do Dashboard', href: '#/painel', icon: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>' },
];

export function init(ctx) { Object.assign(C, ctx); }
// ao bloquear ou sair: apaga da memória os dados dos módulos
export function reset() { for (const k of Object.keys(M)) delete M[k]; failed.clear(); }
let newSchema = true;
// o banco já tem a migração do app pessoal? (sem ela, lembretes não têm horário/repetição)
export const hasNewSchema = () => newSchema;
export async function loadAll() {
  failed.clear();
  try { const r = await C.sb.from('reminders').select('remind_at').limit(1); newSchema = !r.error; } catch { newSchema = false; }
  await Promise.all([...MODULES.filter((m) => m.load && (!m.locked || C.unlocked())).map(async (m) => {
    try { await m.load(); }
    catch (err) {
      console.warn('módulo', m.id, err);
      failed.set(m.id, /does not exist|schema cache|relation/i.test(String(err?.message)) ? 'As tabelas deste módulo ainda não foram criadas no banco (migração 20261202_central_app_pessoal.sql).' : String(err?.message || err));
    }
  }), push.loadSubs().catch(() => { M.pushSubs = []; }), push.refreshState()]);
  if (!newSchema) failed.set('tempo', 'A cidade do clima fica nos ajustes novos do banco, que ainda não foram criados (migração 20261202_central_app_pessoal.sql).');
  // arrays sempre definidos, mesmo se o módulo falhou
  for (const k of ['exercises', 'workouts', 'workoutItems', 'workoutLogs', 'newsSources', 'focus', 'ghProjects', 'fin', 'budgets', 'subjects', 'schoolTasks', 'habits', 'habitLogs', 'goals', 'notes', 'links', 'shortcuts', 'chat', 'alarms', 'logins', 'pushSubs']) M[k] ||= [];
}
// tarefas em segundo plano ao abrir o app
export function afterEnter({ fresh }) {
  if (fresh && !failed.has('seguranca')) seguranca.recordLogin();
  if (!failed.has('projetos')) projetos.autoSync();
  agenda.autoRefresh();
  checkAppVersion();
}
// Apps instalados (Windows/Android) mandam a versão no user agent. Se o banco pedir uma versão mínima maior, avisa.
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
async function checkAppVersion() {
  const m = navigator.userAgent.match(/Central(Android|Windows)\/(\d+\.\d+\.\d+)/);
  if (!m) return;
  try {
    const { data } = await C.sb.from('app_config').select('min_version').maybeSingle();
    if (data?.min_version && newer(data.min_version, m[2]))
      C.openModal('Atualize o app', `<div class="stack"><p>Esta versão do app ${m[1] === 'Android' ? 'Android' : 'do Windows'} (${e(m[2])}) é antiga para a Central atual. Baixe a versão nova para continuar sem erros.</p>
        <a class="btn primary block" href="https://github.com/gabriellimakuiawinski-alt/Central/releases/latest" target="_blank" rel="noopener noreferrer">Baixar versão nova</a></div>`);
  } catch { /* sem tabela ainda */ }
}
export const isFailed = (id) => failed.has(id);
// Módulos com dinheiro/dados da conta (locked: true) só carregam depois do desbloqueio.
export const isLocked = (id) => !!byId[id]?.locked;
export async function loadLocked() {
  await Promise.all(MODULES.filter((m) => m.locked && m.load).map(async (m) => {
    try { await m.load(); failed.delete(m.id); } catch (err) { console.warn('módulo', m.id, err); failed.set(m.id, String(err?.message || err)); }
  }));
}
export function lockReset() { for (const m of MODULES.filter((x) => x.locked)) for (const k of m.keys || []) M[k] = []; }

export function view(id, sub) {
  if (!id) return hub();
  if (id === 'busca') return vSearch();
  const m = byId[id];
  if (!m) return empty('Módulo não encontrado.');
  if (failed.has(id)) return head(m.name) + `<div class="notice bad">${e(failed.get(id))}</div><p class="small muted">O restante da Central continua funcionando normalmente.</p>`;
  return m.view(sub);
}
function hub() {
  const lockedNow = !C.unlocked();
  const all = [...MODULES.filter((m) => !m.locked).map((m) => ({ group: m.group, name: m.name, desc: m.desc, href: '#/m/' + m.id, icon: m.icon, bad: failed.has(m.id) })), ...CORE.map((t) => ({ ...t, lock: t.lock && lockedNow }))];
  const r = (t) => `<a class="g-row" href="${t.href}"><span class="g-ic">${SVG(t.icon)}</span><span class="g-main"><span class="g-t">${e(t.name)}</span><span class="g-s">${e(t.desc)}</span></span>${t.lock ? '<span class="g-lock">com senha</span>' : t.bad ? '<span class="badge bad">configurar</span>' : ''}<svg class="g-chev" viewBox="0 0 8 13" aria-hidden="true"><path d="M1.5 1.5 6.5 6.5l-5 5"/></svg></a>`;
  return `<div class="hub"><div class="page-h"><h1>Módulos</h1></div>
    <form class="hub-search" data-form="g-search" role="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" name="q" placeholder="Buscar" value="${e(S.q)}" aria-label="Busca global"></form>
    ${GROUPS.map((g) => { const list = all.filter((t) => t.group === g); return list.length ? `<div class="grp-h"><h2>${g}</h2></div><div class="group">${list.map(r).join('')}</div>` : ''; }).join('')}</div>`;
}
/* ---------- busca global ---------- */
const S = { q: '' };
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function vSearch() {
  const q = norm(S.q.trim());
  const groups = [];
  if (q.length >= 2) {
    const core = C.coreSearch(q);
    if (core.length) groups.push(['Central', core]);
    for (const m of MODULES) {
      if (!m.search || failed.has(m.id) || (m.locked && !C.unlocked())) continue;
      const r = m.search(q);
      if (r.length) groups.push([m.name, r.slice(0, 12)]);
    }
  }
  const total = groups.reduce((a, g) => a + g[1].length, 0);
  return head('Busca') + `<form class="search-bar" data-form="g-search" role="search"><input type="search" name="q" value="${e(S.q)}" placeholder="O que você procura?" autofocus aria-label="Busca global"><button class="btn primary">Buscar</button></form>
    ${q.length < 2 ? empty('Digite pelo menos 2 letras.') : total ? `<p class="small muted">${total} resultado${total > 1 ? 's' : ''} em ${groups.length} lugar${groups.length > 1 ? 'es' : ''}.</p>` + groups.map(([g, list]) => `<div class="section"><h2>${e(g)}</h2></div><div class="stack">${list.map((r) => r.act
      ? `<button class="card item res" data-action="${r.act[0]}" data-id="${e(r.act[1])}"><div><div class="t">${e(r.t)}</div><div class="small muted">${e(r.s)}</div></div></button>`
      : `<a class="card item res" href="${e(r.href)}" ${r.ext ? 'target="_blank" rel="noopener noreferrer"' : ''}><div><div class="t">${e(r.t)}</div><div class="small muted ellip">${e(r.s)}</div></div></a>`).join('')}</div>`).join('') : empty('Nada encontrado.')}`;
}

/* ---------- "Hoje" no painel ---------- */
export function dashToday() {
  const ok = (id) => !failed.has(id) && byId[id]?.dash && (!byId[id].locked || C.unlocked());
  const cards = ['tempo', 'treino', 'agenda', 'escola', 'habitos', 'foco', 'projetos', 'financas'].map((id) => (ok(id) ? safe(() => byId[id].dash()) : '')).filter(Boolean);
  const extra = ['noticias', 'atalhos'].map((id) => (ok(id) ? safe(() => byId[id].dash()) : '')).filter(Boolean);
  if (!cards.length && !extra.length) return '';
  return `<section class="today reveal" style="--i:1"><div class="section" style="margin-top:0"><h2>Hoje</h2><a class="small" href="#/m">todos os módulos</a></div>
    <div class="today-grid">${cards.join('')}</div>${extra.length ? `<div class="today-extra">${extra.join('')}</div>` : ''}</section>`;
}
const safe = (f) => { try { return f(); } catch (err) { console.warn(err); return ''; } };

/* ---------- ações, formulários e mudanças de todos os módulos ---------- */
export const actions = Object.assign({}, ...FILES.map((f) => f.actions || {}), push.actions, {
  'g-search-go': () => { location.hash = '#/m/busca'; },
  'peek-open': (el) => openPeek(el.dataset.id),
  'peek-close': () => closePeek(),
  'home-layout': () => setLayout(homePrefs().layout === 'roda' ? 'grade' : 'roda', false),
  'home-set-layout': (el) => setLayout(el.dataset.v === 'grade' ? 'grade' : 'roda', true),
  'orbit-rot': (el) => { const step = stepDeg(); if (step) rotateTo(Math.round(ROT / step) * step + Number(el.dataset.dir) * step); },
  'home-move': (el) => changeMods((p) => { const i = p.mods.indexOf(el.dataset.id), j = i + Number(el.dataset.dir); if (i < 0 || j < 0 || j >= p.mods.length) return; [p.mods[i], p.mods[j]] = [p.mods[j], p.mods[i]]; }),
  'home-reset': () => changeMods((p) => { p.mods = DEF_MODS.slice(); p.layout = 'roda'; }),
});
export const forms = Object.assign({}, ...FILES.map((f) => f.forms || {}), {
  'g-search': (f, d) => { S.q = String(d.q || ''); if (location.hash !== '#/m/busca') location.hash = '#/m/busca'; else C.route(); },
});
export function onChange(el) {
  if (el.dataset.actionChange === 'home-mod') {
    changeMods((p) => { if (el.checked) { if (p.mods.length < MAX_MODS && !p.mods.includes(el.dataset.id)) p.mods.push(el.dataset.id); } else p.mods = p.mods.filter((id) => id !== el.dataset.id); });
    return true;
  }
  for (const f of [...FILES, push]) if (f.onChange?.(el)) return true; return false; }
export function onInput(el) { for (const f of FILES) if (f.onInput?.(el)) return true; return false; }
export const pushSettingsHTML = () => (newSchema ? push.settingsHTML() : '<div class="card"><p class="muted small" style="margin:0">As notificações ficam disponíveis depois que o banco receber a atualização do app pessoal (migração 20261202_central_app_pessoal.sql).</p></div>');
export const focusChip = foco.chipHTML;
// tabelas extras no "Exportar tudo"
export function dumpTables() {
  return { exercises: M.exercises, workouts: M.workouts, workout_items: M.workoutItems, workout_logs: M.workoutLogs, news_sources: M.newsSources, focus_sessions: M.focus, gh_projects: M.ghProjects,
    fin_transactions: M.fin, fin_budgets: M.budgets, subjects: M.subjects, school_tasks: M.schoolTasks, habits: M.habits, habit_logs: M.habitLogs, goals: M.goals, notes: M.notes, saved_links: M.links,
    shortcuts: M.shortcuts, alarms: M.alarms, assistant_messages: M.chat };
}
// ordem de restauração (pais antes dos filhos)
export const RESTORE_ORDER = ['exercises', 'workouts', 'workout_items', 'workout_logs', 'news_sources', 'gh_projects', 'subjects', 'school_tasks', 'focus_sessions', 'fin_transactions', 'fin_budgets', 'habits', 'habit_logs', 'goals', 'notes', 'saved_links', 'shortcuts', 'alarms', 'assistant_messages'];
export const _today = today;

/* ---------- Início (inspirado no visual Liquid Glass da Apple) ---------- */
const ICONS = {
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  grid: '<circle cx="5" cy="5" r="1.6"/><circle cx="12" cy="5" r="1.6"/><circle cx="19" cy="5" r="1.6"/><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/><circle cx="5" cy="19" r="1.6"/><circle cx="12" cy="19" r="1.6"/><circle cx="19" cy="19" r="1.6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  gridview: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8"/>',
  wheel: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="4.5" r="1.8"/><circle cx="18.5" cy="8.2" r="1.8"/><circle cx="18.5" cy="15.8" r="1.8"/><circle cx="12" cy="19.5" r="1.8"/><circle cx="5.5" cy="15.8" r="1.8"/><circle cx="5.5" cy="8.2" r="1.8"/>',
  spark: '<path d="M12 3l1.8 4.6L18.5 9.5l-4.7 1.9L12 16l-1.8-4.6L5.5 9.5l4.7-1.9z"/><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
};
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
// Próximo compromisso: evento da agenda, lembrete com horário, prazo da escola ou lembrete do dia
function nextUp() {
  const now = new Date(), list = [];
  for (let i = 0; i < 8; i++) {
    const day = new Date(now.getTime() + i * 864e5).toISOString().slice(0, 10);
    for (const ev of eventsOn(day)) {
      const at = ev.allDay ? new Date(ev.start.slice(0, 10) + 'T00:00:00') : new Date(ev.start);
      if (ev.allDay ? ev.start.slice(0, 10) >= today() : at > now) list.push({ kind: 'Agenda', title: ev.title, at, timed: !ev.allDay, href: '#/m/agenda' });
    }
  }
  for (const r of C.reminders() || []) {
    if (r.done_at) continue;
    if (r.remind_at && new Date(r.remind_at) > now) list.push({ kind: 'Lembrete', title: r.title, at: new Date(r.remind_at), timed: true, href: '#/lembretes' });
    else if (!r.remind_at && r.due_on >= today()) list.push({ kind: 'Lembrete', title: r.title, at: new Date(r.due_on + 'T23:00:00'), timed: false, href: '#/lembretes' });
  }
  for (const t of M.schoolTasks || []) {
    if (t.status !== 'entregue' && t.due_on && t.due_on >= today()) list.push({ kind: { prova: 'Prova', apresentacao: 'Apresentação', tarefa: 'Tarefa' }[t.kind] || 'Trabalho', title: t.title, at: new Date(t.due_on + 'T23:30:00'), timed: false, href: '#/m/escola' });
  }
  list.sort((a, b) => a.at - b.at);
  return list[0] || null;
}
function untilText(n) {
  const ms = n.at - Date.now(), days = Math.round((new Date(n.at.toDateString()) - new Date(new Date().toDateString())) / 864e5);
  if (n.timed && days === 0) { const m = Math.max(0, Math.round(ms / 60000)); return m < 60 ? `em ${m} min` : `em ${Math.round(m / 60)} h`; }
  return days === 0 ? 'hoje' : days === 1 ? 'amanhã' : `em ${days} dias`;
}
const CHEV = '<svg class="g-chev" viewBox="0 0 8 13" aria-hidden="true"><path d="M1.5 1.5 6.5 6.5l-5 5"/></svg>';
// linha de lista agrupada (estilo Ajustes do iPhone)
function row(href, icon, title, sub = '', detail = '', cls = '') {
  return `<a class="g-row ${cls}" href="${href}"><span class="g-ic">${SVG(icon)}</span><span class="g-main"><span class="g-t">${e(title)}</span>${sub ? `<span class="g-s">${e(sub)}</span>` : ''}</span>${detail ? `<span class="g-d ${/^[\d:°]/.test(detail) ? 'big' : ''}">${e(detail)}</span>` : ''}${CHEV}</a>`;
}
/* ---------- bolhas do Início: catálogo, preferências, roda ---------- */
const CATALOG = [
  { id: 'tempo', name: 'Tempo', href: '#/m/tempo', icon: '<path d="M7 18a4 4 0 010-8 5.5 5.5 0 0110.6 1.5A3.3 3.3 0 0117 18z"/>' },
  { id: 'agenda', name: 'Agenda', href: '#/m/agenda', icon: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/>' },
  { id: 'noticias', name: 'Notícias', href: '#/m/noticias', icon: '<rect x="4" y="5" width="16" height="14" rx="2.5"/><path d="M8 9h8M8 13h8M8 16h5"/>' },
  { id: 'projetos', name: 'Projetos', href: '#/m/projetos', icon: '<path d="M9 8l-4 4 4 4M15 8l4 4-4 4"/>' },
  { id: 'lembretes', name: 'Lembretes', href: '#/lembretes', icon: '<path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15zM10 20a2 2 0 004 0"/>' },
  { id: 'alarme', name: 'Alarme', href: '#/m/alarme', icon: '<circle cx="12" cy="13" r="7"/><path d="M12 9v4l2.5 1.5M5 4L3 6M19 4l2 2"/>' },
  { id: 'treino', name: 'Treino', href: '#/m/treino', icon: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>' },
  { id: 'escola', name: 'Escola', href: '#/m/escola', icon: '<path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2z"/><path d="M12 6v14"/>' },
  { id: 'foco', name: 'Foco', href: '#/m/foco', icon: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r=".8"/>' },
  { id: 'habitos', name: 'Hábitos', href: '#/m/habitos', icon: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.5l2.6 2.6 4.6-5"/>' },
  { id: 'notas', name: 'Notas', href: '#/m/notas', icon: '<path d="M6 4h9l3 3v13H6z"/><path d="M9 11h6M9 15h6"/>' },
  { id: 'atalhos', name: 'Atalhos', href: '#/m/atalhos', icon: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1"/>' },
];
const catOf = (id) => CATALOG.find((c) => c.id === id);
const DEF_MODS = ['tempo', 'agenda', 'noticias', 'projetos', 'lembretes', 'alarme'];
const MAX_MODS = 8;
const HKEY = 'central.home';
// Preferências da tela inicial (compartilhadas entre aparelhos pelo sync.js): módulos nas bolhas, ordem, jeito de mostrar e giro da roda.
function homePrefs() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(HKEY) || 'null'); } catch { /* sem preferências */ }
  const mods = Array.isArray(p?.mods) ? [...new Set(p.mods.filter((id) => catOf(id)))].slice(0, MAX_MODS) : DEF_MODS.slice();
  return { mods, layout: p?.layout === 'grade' ? 'grade' : 'roda', rot: Number.isFinite(p?.rot) ? p.rot : 0 };
}
function savePrefs(p) { try { localStorage.setItem(HKEY, JSON.stringify(p)); } catch { /* modo privado */ } }
let ROT = homePrefs().rot;
window.addEventListener('central:sync', () => { ROT = homePrefs().rot; });
let enterNext = true; // a entrada animada roda só ao chegar no Início, não a cada redesenho
window.addEventListener('hashchange', () => { enterNext = true; });
const calmMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'calm';

// posição de cada bolha na roda (raio 132 px, a primeira no topo)
const RADIUS = 132;
const posOf = (i, n, rot) => { const a = ((-90 + (i * 360) / n + rot) * Math.PI) / 180; return [Math.cos(a) * RADIUS, Math.sin(a) * RADIUS]; };
function applyRot() {
  const orb = document.querySelector('.orbit[data-layout="roda"]');
  if (!orb) return;
  const els = orb.querySelectorAll('.ob-pos'), n = els.length;
  els.forEach((el, i) => { const [x, y] = posOf(i, n, ROT); el.style.setProperty('--x', x.toFixed(1) + 'px'); el.style.setProperty('--y', y.toFixed(1) + 'px'); });
}
const stepDeg = () => { const n = Number(document.querySelector('.orbit[data-layout="roda"]')?.dataset.n || 0); return n > 1 ? 360 / n : 0; };
let anim = 0;
function persistRot() { ROT = ((ROT % 360) + 360) % 360; const p = homePrefs(); p.rot = ROT; savePrefs(p); }
function rotateTo(target) {
  cancelAnimationFrame(anim);
  const from = ROT;
  if (calmMotion()) { ROT = target; applyRot(); persistRot(); return; }
  const t0 = performance.now(), dur = 520;
  const tick = (now) => {
    const k = Math.min(1, (now - t0) / dur), ease = 1 - Math.pow(1 - k, 3);
    ROT = from + (target - from) * ease; applyRot();
    if (k < 1) anim = requestAnimationFrame(tick); else persistRot();
  };
  anim = requestAnimationFrame(tick);
}
// arrastar para o lado gira a roda (a rolagem vertical da página continua normal: touch-action: pan-y)
let drag = null;
document.addEventListener('pointerdown', (ev) => {
  const orb = ev.target.closest?.('.orbit[data-layout="roda"]');
  if (!orb || ev.target.closest('.rot') || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
  cancelAnimationFrame(anim);
  drag = { orb, id: ev.pointerId, x0: ev.clientX, lx: ev.clientX, t: performance.now(), v: 0, moved: false, rot0: ROT };
});
document.addEventListener('pointermove', (ev) => {
  if (!drag || ev.pointerId !== drag.id) return;
  const dx = ev.clientX - drag.x0;
  if (!drag.moved) {
    if (Math.abs(dx) < 8) return;
    drag.moved = true; drag.orb.classList.add('drag');
    try { drag.orb.setPointerCapture(ev.pointerId); } catch { /* sem captura */ }
  }
  const now = performance.now(), dt = Math.max(now - drag.t, 1);
  drag.v = 0.7 * drag.v + 0.3 * (((ev.clientX - drag.lx) * 0.45) / dt);
  drag.lx = ev.clientX; drag.t = now;
  ROT = drag.rot0 + dx * 0.45;
  applyRot();
});
const endDrag = (ev) => {
  if (!drag || ev.pointerId !== drag.id) return;
  const d = drag; drag = null;
  d.orb.classList.remove('drag');
  if (!d.moved) return;
  const step = stepDeg();
  if (step) rotateTo(Math.round((ROT + d.v * 240) / step) * step);
};
document.addEventListener('pointerup', endDrag);
document.addEventListener('pointercancel', endDrag);
document.addEventListener('keydown', (ev) => {
  if ((ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') || !ev.target.closest?.('.orbit[data-layout="roda"]')) return;
  const step = stepDeg();
  if (!step) return;
  ev.preventDefault();
  rotateTo(Math.round(ROT / step) * step + (ev.key === 'ArrowRight' ? step : -step));
});
// troca roda ⇄ grade; com View Transitions as bolhas "viajam" até o novo lugar
function setLayout(layout, inSettings) {
  const p = homePrefs();
  if (p.layout === layout) return;
  p.layout = layout; savePrefs(p);
  if (document.startViewTransition && !calmMotion() && !inSettings) {
    const root = document.documentElement;
    root.classList.add('vt-layout');
    const t = document.startViewTransition(() => { C.rerender(); });
    t.finished.finally(() => root.classList.remove('vt-layout'));
  } else { enterNext = !inSettings; C.rerender(); }
}
function changeMods(fn) {
  const p = homePrefs();
  fn(p);
  p.mods = p.mods.slice(0, MAX_MODS); p.rot = 0; ROT = 0;
  savePrefs(p); C.rerender();
}

/* ---------- bolhas: dados de cada módulo ---------- */
const hmShort = (d) => `${d.getHours()}h${d.getMinutes() ? pad(d.getMinutes()) : ''}`;
// cada função devolve o texto curto da bolha (sub), o valor da janelinha, o título e o texto
const failedInfo = { sub: '—', value: '—', text: 'Este módulo ainda precisa ser configurado.' };
const DATA = {
  tempo() {
    const wx = tempo.weatherNow();
    if (wx.needCity) return { sub: 'cidade', value: '—', text: 'Escolha sua cidade para ver a previsão.' };
    if (wx.temp != null) return { sub: `${wx.temp}°`, value: `${wx.temp}°`, title: `Tempo${wx.city ? ' em ' + wx.city : ''}`, text: `${wx.text}, máxima de ${wx.max}° e mínima de ${wx.min}°. Chance de chuva: ${wx.rain}%.` };
    return { sub: wx.loading ? '…' : '—', value: '—', text: wx.loading ? 'Carregando a previsão…' : 'Previsão indisponível agora.' };
  },
  agenda() {
    if (!gcalCached()) return { sub: 'conectar', value: '—', title: 'Agenda de hoje', text: 'Conecte o Google Agenda para ver seus compromissos aqui.' };
    const evs = eventsOn(today());
    return { sub: evs.length ? `${evs.length} hoje` : 'livre', value: String(evs.length), title: 'Agenda de hoje', text: evs.length ? evs.slice(0, 4).map((ev) => `${ev.allDay ? 'Dia todo' : hmShort(new Date(ev.start))} ${ev.title}`).join(' · ') : 'Nenhum compromisso hoje.' };
  },
  noticias() {
    const n = newsInfo();
    return { sub: n.count != null ? `${n.count} itens` : n.sources ? `${n.sources} fontes` : 'abrir', value: n.count != null ? String(n.count) : '—', title: 'Notícias',
      text: n.count != null ? `${n.count} manchetes das suas fontes.` : n.sources ? `${n.sources} fonte${n.sources > 1 ? 's' : ''} cadastrada${n.sources > 1 ? 's' : ''}. Abra para ver as manchetes.` : 'Adicione fontes para ver as manchetes.' };
  },
  projetos() {
    const gp = M.ghProjects || [], novos = gp.filter((g) => g.is_new).length;
    return { sub: gp.length ? `${gp.length} sites` : 'abrir', value: String(gp.length), title: 'Projetos pessoais', text: gp.length ? `${gp.length} projeto${gp.length > 1 ? 's' : ''} com GitHub Pages nas suas contas${novos ? `, ${novos} novo${novos > 1 ? 's' : ''}` : ''}.` : 'Nenhum projeto detectado ainda.' };
  },
  lembretes() {
    const open = (C.reminders() || []).filter((r) => !r.done_at).sort((a, b) => String(a.due_on).localeCompare(String(b.due_on)));
    return { sub: open.length ? `${open.length} aberto${open.length > 1 ? 's' : ''}` : 'nenhum', value: String(open.length), title: 'Lembretes', text: open.length ? `${open.length} em aberto. Próximo: ${open[0].title}.` : 'Nenhum lembrete em aberto.' };
  },
  alarme() {
    const list = (M.alarms || []).filter((a) => a.active).sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));
    const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
    const nx = list.find((a) => a.hour * 60 + a.minute >= nowMin) || list[0];
    return nx ? { sub: `${nx.hour}:${pad(nx.minute)}`, value: `${nx.hour}:${pad(nx.minute)}`, title: 'Alarme', text: `${nx.label || 'Alarme'}, ${nx.hour * 60 + nx.minute >= nowMin ? 'hoje' : 'amanhã'} às ${pad(nx.hour)}:${pad(nx.minute)}.` } : { sub: '—', value: '—', title: 'Alarme', text: 'Nenhum alarme salvo.' };
  },
  treino() {
    const tr = treino.todayInfo();
    return tr.names.length ? { sub: tr.doneExercises ? `${tr.doneExercises}/${tr.exercises}` : `${tr.exercises} exerc.`, value: String(tr.exercises), title: 'Treino de hoje', text: `${tr.names.join(' + ')}: ${tr.exercises} exercício${tr.exercises > 1 ? 's' : ''}${tr.doneExercises ? `, ${tr.doneExercises} feito${tr.doneExercises > 1 ? 's' : ''}` : ''}.` } : { sub: 'descanso', value: '—', title: 'Treino de hoje', text: 'Nenhum treino marcado para hoje.' };
  },
  escola() {
    const tk = (M.schoolTasks || []).filter((x) => x.status !== 'entregue' && x.due_on).sort((a, b) => a.due_on.localeCompare(b.due_on))[0];
    if (!tk) return { sub: 'em dia', value: '—', title: 'Escola', text: 'Nenhum prazo em aberto.' };
    const d = Math.round((new Date(tk.due_on + 'T12:00') - new Date(today() + 'T12:00')) / 864e5);
    const when = d < 0 ? 'atrasado' : d === 0 ? 'hoje' : d === 1 ? 'amanhã' : `${d} dias`;
    return { sub: when, value: d < 0 ? '!' : String(Math.max(d, 0)), title: 'Escola', text: `Próximo prazo: ${tk.title} (${when}).` };
  },
  foco() {
    const f = foco.running(), m = foco.todayMinutes();
    return { sub: f ? (f.mode === 'pausa' ? 'pausa' : 'focando') : `${m} min`, value: `${m}m`, title: 'Foco', text: f ? (f.mode === 'pausa' ? 'Você está em pausa.' : 'Sessão de foco em andamento.') : `Tempo focado hoje: ${m} min.` };
  },
  habitos() {
    const hb = habitos.todayInfo();
    return hb.total ? { sub: `${hb.done}/${hb.total}`, value: `${hb.done}/${hb.total}`, title: 'Hábitos', text: `${hb.done} de ${hb.total} hábitos feitos hoje. Nível ${hb.level}.` } : { sub: 'abrir', value: '—', title: 'Hábitos', text: 'Nenhum hábito cadastrado.' };
  },
  notas() { const n = (M.notes || []).length; return { sub: `${n} nota${n === 1 ? '' : 's'}`, value: String(n), title: 'Notas', text: n ? `${n} nota${n > 1 ? 's' : ''} salva${n > 1 ? 's' : ''}.` : 'Nenhuma nota ainda.' }; },
  atalhos() { const n = (M.shortcuts || []).length; return { sub: `${n} link${n === 1 ? '' : 's'}`, value: String(n), title: 'Atalhos', text: n ? `${n} atalho${n > 1 ? 's' : ''} salvo${n > 1 ? 's' : ''}.` : 'Nenhum atalho ainda.' }; },
};
function bubbleData(id) {
  if (failed.has(id)) return failedInfo;
  try { return DATA[id](); } catch (err) { console.warn('bolha', id, err); return failedInfo; }
}
let PEEKS = {};
function closePeek(now) {
  const el = document.getElementById('peek');
  if (!el) return;
  if (now === true || calmMotion()) { el.remove(); return; }
  if (el.classList.contains('out')) return;
  el.classList.add('out');
  setTimeout(() => el.remove(), 180);
}
function openPeek(id) {
  const d = PEEKS[id];
  if (!d) return;
  closePeek(true);
  const el = document.createElement('div');
  el.id = 'peek'; el.className = 'peek';
  el.innerHTML = `<button class="peek-bg" data-action="peek-close" aria-label="Fechar"></button><div class="peek-card" role="dialog" aria-modal="true" aria-label="${e(d.title)}">
    <span class="peek-v ob-${id}">${e(d.value)}</span>
    <span class="peek-m"><b>${e(d.title)}</b><span>${e(d.text)}</span><a class="peek-go" href="${d.href}" data-action="peek-close">Abrir ${e(d.name)}</a></span>
    <button class="peek-x" data-action="peek-close" aria-label="Fechar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`;
  document.body.appendChild(el);
  el.querySelector('.peek-x').focus();
}
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closePeek(); });
window.addEventListener('hashchange', () => closePeek(true));

/* ---------- ajustes da tela inicial (mostrados em Ajustes) ---------- */
export function homeSettingsHTML() {
  const p = homePrefs();
  const order = [...p.mods, ...CATALOG.map((c) => c.id).filter((id) => !p.mods.includes(id))];
  const full = p.mods.length >= MAX_MODS;
  const arrow = (dir) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${dir < 0 ? 'M6 14l6-6 6 6' : 'M6 10l6 6 6-6'}"/></svg>`;
  const rows = order.map((id) => {
    const c = catOf(id), on = p.mods.includes(id), i = p.mods.indexOf(id);
    return `<div class="hm-row ${on ? '' : 'off'}"><span class="hm-ic ob-${id}">${SVG(c.icon)}</span><span class="hm-n">${e(c.name)}</span>
      ${on ? `<button class="hm-mv" data-action="home-move" data-id="${id}" data-dir="-1" aria-label="Subir ${e(c.name)}" ${i === 0 ? 'disabled' : ''}>${arrow(-1)}</button><button class="hm-mv" data-action="home-move" data-id="${id}" data-dir="1" aria-label="Descer ${e(c.name)}" ${i === p.mods.length - 1 ? 'disabled' : ''}>${arrow(1)}</button>` : ''}
      <input class="hm-sw" type="checkbox" role="switch" data-action-change="home-mod" data-id="${id}" ${on ? 'checked' : ''} ${!on && full ? 'disabled' : ''} aria-label="Mostrar ${e(c.name)} na tela inicial"></div>`;
  }).join('');
  return `<div class="card stack">
    <div class="ap-row"><div><div class="t" style="font-weight:600">Como mostrar</div><div class="muted small">Roda gira com o dedo; grade é uma lista organizada.</div></div>
      <div class="tabs"><button class="tab ${p.layout === 'roda' ? 'on' : ''}" data-action="home-set-layout" data-v="roda">Roda</button><button class="tab ${p.layout === 'grade' ? 'on' : ''}" data-action="home-set-layout" data-v="grade">Grade</button></div></div>
    <div><div class="t" style="font-weight:600">Módulos na tela inicial</div><div class="muted small">Escolha até ${MAX_MODS} e use as setas para mudar a ordem. Vale para este aparelho.${full ? ' Limite atingido: desmarque um para adicionar outro.' : ''}</div></div>
    <div class="hm-list">${rows}</div>
    <button class="btn sm" data-action="home-reset">Restaurar padrão</button></div>`;
}

export function home() {
  const st = C.settings() || {};
  const nm = String(st.business_name || '').trim().split(/\s+/)[0] || 'Gabriel';
  const hr = new Date().getHours();
  const greet = hr < 5 ? 'Boa noite' : hr < 12 ? 'Bom dia' : hr < 18 ? 'Boa tarde' : 'Boa noite';
  const light = window.CentralTheme?.get().resolved === 'light';
  const ok = (id) => !failed.has(id);
  const t = today(), tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const date = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const enter = enterNext; enterNext = false;
  const prefs = homePrefs(), n = prefs.mods.length;

  // bolhas (roda ou grade) + botão grande da IA
  PEEKS = {};
  const bubbles = prefs.mods.map((id, i) => {
    const c = catOf(id), d = bubbleData(id), [x, y] = posOf(i, n, ROT);
    PEEKS[id] = { name: c.name, href: c.href, title: d.title || c.name, text: d.text, value: d.value };
    return `<div class="ob-pos" style="--x:${x.toFixed(1)}px;--y:${y.toFixed(1)}px;--i:${i};view-transition-name:ob-${id}"><button class="ob ob-${id}" data-action="peek-open" data-id="${id}" aria-label="${c.name}, ${e(d.sub)}"><span class="ob-hl" aria-hidden="true"></span>${SVG(c.icon)}<span class="ob-n">${c.name}</span><span class="ob-s">${e(d.sub)}</span></button></div>`;
  }).join('');
  const ai = ok('assistente') ? `<div class="ai-pos" style="view-transition-name:ob-ai"><span class="ai-ring" aria-hidden="true"></span><span class="ai-ring r2" aria-hidden="true"></span><button class="ai-big" data-action="ai-open" aria-label="Perguntar à IA"><span class="ob-hl" aria-hidden="true"></span>${SVG(ICONS.spark)}<span>Perguntar à IA</span></button></div>` : '';
  const rot = n > 1 ? `<button class="rot rot-l" data-action="orbit-rot" data-dir="-1" aria-label="Girar a roda para a esquerda">${SVG('<path d="M14 6l-6 6 6 6"/>')}</button><button class="rot rot-r" data-action="orbit-rot" data-dir="1" aria-label="Girar a roda para a direita">${SVG('<path d="M10 6l6 6-6 6"/>')}</button>` : '';
  const orbit = `<div class="orbit" data-layout="${prefs.layout}" data-n="${n}"><span class="orbit-ring" aria-hidden="true"></span>${ai}${bubbles}${rot}</div>`;

  // cartão "Hoje": lembretes de hoje e amanhã (e atrasados), com marcar como feito
  const dayLbl = (r) => (r.due_on < t ? 'Atrasado' : r.due_on === t ? 'Hoje' : 'Amanhã');
  const rem = (C.reminders() || [])
    .filter((r) => r.due_on <= tomorrow && (!r.done_at || ymdOf(r.done_at) === t))
    .sort((a, b) => String(a.due_on).localeCompare(String(b.due_on)) || String(a.remind_at || 'z').localeCompare(String(b.remind_at || 'z')))
    .slice(0, 6);
  const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const remRows = rem.map((r) => {
    const done = !!r.done_at;
    return `<button class="hj-row" data-action="rem-done" data-id="${r.id}" aria-pressed="${done}"><span class="hj-ring ${done ? 'on' : ''}">${done ? CHECK : ''}</span><span class="hj-t"><span class="hj-title ${done ? 'done' : ''}">${e(r.title)}</span><span class="hj-w ${r.due_on < t && !done ? 'late' : ''}">${dayLbl(r)}${r.remind_at ? ', ' + hmShort(new Date(r.remind_at)) : ''}</span></span></button>`;
  }).join('');

  // resumo do dia
  const rows = [];
  const nx = nextUp();
  if (nx) rows.push(row(nx.href, ICONS.bell, nx.title, `${nx.kind} · ${nx.at.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })}`, nx.timed ? hhmm(nx.at) : untilText(nx)));
  if (ok('treino')) {
    const tr = treino.todayInfo();
    rows.push(row('#/m/treino', treino.mod.icon, tr.names.length ? tr.names.join(' + ') : 'Descanso', tr.names.length ? 'Treino de hoje' : 'Nenhum treino marcado hoje', tr.names.length ? (tr.doneExercises ? `${tr.doneExercises}/${tr.exercises}` : `${tr.exercises} exerc.`) : ''));
  }
  if (ok('escola')) {
    const tk = (M.schoolTasks || []).filter((x) => x.status !== 'entregue' && x.due_on).sort((a, b) => a.due_on.localeCompare(b.due_on))[0];
    if (tk) { const d = Math.round((new Date(tk.due_on + 'T12:00') - new Date(t + 'T12:00')) / 864e5); rows.push(row('#/m/escola', byId.escola.icon, tk.title, 'Escola', d < 0 ? 'atrasado' : d === 0 ? 'hoje' : d === 1 ? 'amanhã' : `${d} dias`, d < 0 ? 'g-late' : '')); }
  }
  if (ok('habitos')) { const hb = habitos.todayInfo(); if (hb.total) rows.push(row('#/m/habitos', byId.habitos.icon, 'Hábitos', `Nível ${hb.level}`, `${hb.done} de ${hb.total}`)); }
  if (ok('foco')) { const f = foco.running(), fm = foco.todayMinutes(); rows.push(row('#/m/foco', foco.mod.icon, 'Foco', f ? (f.mode === 'pausa' ? 'Em pausa' : 'Focando agora') : 'Tempo focado hoje', `${fm} min`)); }
  const quick = [['notas', 'Notas'], ['atalhos', 'Atalhos'], ['agenda', 'Agenda'], ['noticias', 'Notícias']].filter(([id]) => ok(id) && !prefs.mods.includes(id));
  const toGrid = prefs.layout === 'roda';
  return `<div class="home${enter ? ' enter' : ''}">
    <header class="h-top">
      <div><div class="eyebrow">${e(date)}</div><h1>${greet}, ${e(nm)}</h1></div>
      <div class="row">
        <button class="iconbtn" data-action="home-layout" aria-label="${toGrid ? 'Mostrar os módulos em grade' : 'Mostrar os módulos em roda'}">${SVG(toGrid ? ICONS.gridview : ICONS.wheel)}</button>
        <button class="iconbtn" data-action="toggle-mode" aria-label="${light ? 'Usar tema escuro' : 'Usar tema claro'}">${SVG(light ? ICONS.moon : ICONS.sun)}</button>
        <a class="h-avatar" href="#/ajustes" aria-label="Ajustes">${e(nm.charAt(0).toUpperCase())}</a>
      </div>
    </header>
    ${orbit}
    <section class="hoje" aria-label="Hoje">
      <div class="hoje-h"><h2>Hoje</h2><a href="#/lembretes">Ver tudo</a></div>
      ${remRows || '<div class="hj-empty">Nada para hoje nem amanhã.</div>'}
    </section>
    <form class="h-search" data-form="g-search" role="search">${SVG(ICONS.search)}<input type="search" name="q" placeholder="Buscar" aria-label="Buscar em notas, tarefas, projetos e lembretes"></form>
    ${rows.length ? `<div class="grp-h"><h2>Resumo</h2></div><div class="group">${rows.join('')}</div>` : ''}
    ${quick.length ? `<div class="grp-h"><h2>Acesso rápido</h2><a href="#/m">Módulos</a></div><div class="group">${quick.map(([id, name]) => row('#/m/' + id, byId[id].icon, name)).join('')}</div>` : ''}
  </div>`;
}
const ymdOf = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

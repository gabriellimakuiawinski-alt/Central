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

const FILES = [treino, tempo, noticias, foco, projetos, financas, escola, habitos, notas, atalhos, agenda, assistente, alarme, seguranca];
export const MODULES = FILES.map((f) => f.mod);
const byId = Object.fromEntries(MODULES.map((m) => [m.id, m]));
const failed = new Map(); // id → mensagem
const GROUPS = ['Núcleo', 'Negócio', 'Vida e estudos', 'IA e nativo'];
// atalhos para telas que já existiam na Central, mostrados no hub junto com os módulos
const CORE = [
  { group: 'Núcleo', name: 'Lembretes', desc: 'Lembretes com horário e notificação', href: '#/lembretes', icon: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>' },
  { group: 'Negócio', lock: true, name: 'Dashboard', desc: 'Visão geral, clientes, projetos, Lead Finder, despesas, finanças e ajustes', href: '#/painel', icon: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>' },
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
  const tile = (t) => `<a class="card mod-tile" href="${t.href}"><span class="ki">${SVG(t.icon)}</span><div><div class="t">${e(t.name)}</div><div class="small muted">${e(t.desc)}</div></div>${t.lock ? '<span class="badge" title="Pede senha ou biometria">protegido</span>' : t.bad ? '<span class="badge bad">configurar</span>' : ''}</a>`;
  const lockedNow = !C.unlocked();
  const all = [...MODULES.filter((m) => !m.locked).map((m) => ({ group: m.group, name: m.name, desc: m.desc, href: '#/m/' + m.id, icon: m.icon, bad: failed.has(m.id), lock: m.locked && lockedNow })), ...CORE.map((t) => ({ ...t, lock: t.lock && lockedNow }))];
  return `<div class="page-h"><h1>Módulos</h1></div>
    <form class="search-bar" data-form="g-search" role="search"><input type="search" name="q" placeholder="Buscar em notas, tarefas, projetos, clientes, leads…" value="${e(S.q)}" aria-label="Busca global"><button class="btn primary">Buscar</button></form>
    ${GROUPS.map((g) => `<div class="section"><h2>${g}</h2></div><div class="mod-grid">${all.filter((t) => t.group === g).map(tile).join('')}</div>`).join('')}`;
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
});
export const forms = Object.assign({}, ...FILES.map((f) => f.forms || {}), {
  'g-search': (f, d) => { S.q = String(d.q || ''); if (location.hash !== '#/m/busca') location.hash = '#/m/busca'; else C.route(); },
});
export function onChange(el) { for (const f of [...FILES, push]) if (f.onChange?.(el)) return true; return false; }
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
function widget(cls, href, icon, title, value, caption) {
  return `<a class="w-card ${cls}" href="${href}"><span class="w-ic">${SVG(icon)}</span><span class="w-t">${e(title)}</span><span class="w-v">${value}</span><span class="w-c">${e(caption)}</span></a>`;
}
export function home() {
  const st = C.settings() || {};
  const nm = String(st.business_name || '').trim().split(/\s+/)[0] || 'Gabriel';
  const hr = new Date().getHours();
  const greet = hr < 5 ? 'Boa noite' : hr < 12 ? 'Bom dia' : hr < 18 ? 'Boa tarde' : 'Boa noite';
  const light = window.CentralTheme?.get().resolved === 'light';
  const pendingToday = (C.reminders() || []).filter((r) => !r.done_at && r.due_on <= today()).length;
  const ok = (id) => !failed.has(id);
  // widgets
  const wx = ok('tempo') ? tempo.weatherNow() : null;
  const wxCard = !wx ? '' : wx.needCity ? widget('w-wx', '#/m/tempo', tempo.mod.icon, 'Tempo', 'Escolher cidade', 'para ver a previsão')
    : wx.temp == null ? widget('w-wx', '#/m/tempo', tempo.mod.icon, wx.city || 'Tempo', wx.loading ? '…' : '—', wx.loading ? 'carregando' : 'previsão indisponível')
    : widget('w-wx', '#/m/tempo', wx.icon, wx.city || 'Tempo', `<span class="num">${wx.temp}°</span>`, `${wx.text} · ${wx.min}° a ${wx.max}° · chuva ${wx.rain}%`);
  const tr = ok('treino') ? treino.todayInfo() : null;
  const trCard = !tr ? '' : widget('w-tr', '#/m/treino', treino.mod.icon, 'Treino', tr.names.length ? e(tr.names.join(' + ')) : 'Descanso',
    tr.names.length ? (tr.doneExercises ? `${tr.doneExercises} de ${tr.exercises} exercícios feitos` : `${tr.exercises} exercícios hoje`) : 'nenhum treino marcado hoje');
  // próximo compromisso
  const n = nextUp();
  const dateBig = n ? n.at.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' }) : new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
  const ring = `<svg class="ring" viewBox="0 0 160 160" aria-hidden="true"><circle cx="80" cy="80" r="74" class="r1"/><circle cx="80" cy="80" r="62" class="r2"/><circle cx="80" cy="80" r="50" class="r3"/></svg>`;
  const hero = `<section class="hero-card">
    <div class="hero-txt"><span class="hero-k">${n ? `Próximo · ${e(n.kind)}` : 'Agenda livre'}</span>
      <span class="hero-d">${e(dateBig.charAt(0).toUpperCase() + dateBig.slice(1))}</span>
      <span class="hero-t">${n ? e(n.title) : 'Nenhum compromisso, prazo ou lembrete pela frente.'}</span>
      <a class="hero-b" href="${n ? n.href : '#/lembretes'}">${n ? 'Ver detalhes' : 'Criar lembrete'}</a></div>
    <div class="hero-ring">${ring}<div class="hero-dot"><b class="num">${n ? (n.timed ? hhmm(n.at) : n.kind === 'Lembrete' ? 'Dia' : 'Prazo') : '—'}</b><small>${n ? untilText(n) : 'tudo em dia'}</small></div></div>
  </section>`;
  // atalhos rápidos
  const f = foco.running(), fm = foco.todayMinutes(), hb = habitos.todayInfo();
  const esc2 = (M.schoolTasks || []).filter((t) => t.status !== 'entregue' && t.due_on && t.due_on <= new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)).length;
  const tiles = [
    ['foco', 'Foco', f ? (f.mode === 'pausa' ? 'em pausa' : 'focando agora') : fm ? `${fm} min hoje` : 'começar', 4],
    ['habitos', 'Hábitos', hb.total ? `${hb.done}/${hb.total} hoje` : 'criar hábitos', 1],
    ['escola', 'Escola', esc2 ? `${esc2} na semana` : 'nada pendente', 2],
    ['agenda', 'Agenda', gcalCached() ? `${eventsOn(today()).length} hoje` : 'conectar', 3],
    ['notas', 'Notas', (M.notes || []).length === 1 ? '1 nota' : `${(M.notes || []).length} notas`, 6],
    ['noticias', 'Notícias', 'manchetes de hoje', 5],
  ].filter(([id]) => ok(id));
  const tileHTML = tiles.map(([id, name, sub, c]) => `<a class="q-tile" href="#/m/${id}" style="--tc:var(--c${c})"><span class="q-blob"></span><span class="q-ic">${SVG(byId[id].icon)}</span><span class="q-n">${name}</span><span class="q-s">${e(sub)}</span></a>`).join('');
  const rem = (C.reminders() || []).filter((r) => !r.done_at && r.due_on <= new Date(Date.now() + 864e5).toISOString().slice(0, 10)).sort((a, b) => a.due_on.localeCompare(b.due_on)).slice(0, 4);
  const extra = ['noticias', 'atalhos'].map((id) => (ok(id) && byId[id]?.dash ? safe(() => byId[id].dash()) : '')).filter(Boolean).join('');
  return `<div class="home">
    <header class="home-top">
      <a class="avatar" href="#/m/habitos" aria-label="Seu nível nos hábitos"><span>${e(nm.charAt(0).toUpperCase())}</span>${hb.total ? `<i class="lv-badge">${hb.level}</i>` : ''}</a>
      <div class="hello"><span>${greet}, ${e(nm)}</span><em>Bem-vindo à Central</em></div>
      <button class="glass-btn" data-action="toggle-mode" aria-label="${light ? 'Usar tema escuro' : 'Usar tema claro'}">${SVG(light ? ICONS.moon : ICONS.sun)}</button>
      <a class="glass-btn" href="#/lembretes" aria-label="Lembretes${pendingToday ? `, ${pendingToday} para hoje` : ''}">${SVG(ICONS.bell)}${pendingToday ? `<i class="dot-badge">${pendingToday}</i>` : ''}</a>
    </header>
    <form class="home-search" data-form="g-search" role="search">
      <label class="pill-input">${SVG(ICONS.search)}<input type="search" name="q" placeholder="Buscar notas, tarefas, projetos…" aria-label="Busca global"></label>
      <a class="glass-btn" href="#/m" aria-label="Todos os módulos">${SVG(ICONS.grid)}</a>
    </form>
    ${ok('assistente') ? `<button class="ai-cta" data-action="ai-open" aria-label="Perguntar à IA">
      <span class="ai-ic">${SVG(ICONS.spark)}</span>
      <span class="ai-txt"><b>Perguntar à IA</b><small>Seu dia, treino, escola, lembretes…</small></span>
      <span class="ai-go">${SVG(ICONS.arrow)}</span></button>` : ''}
    <div class="w-row">${wxCard}${trCard}</div>
    ${hero}
    <div class="q-grid">${tileHTML}</div>
    <div class="section"><h2>Hoje e amanhã</h2><a class="small" href="#/lembretes">lembretes</a></div>
    <div class="stack">${rem.map((r) => `<a class="card item rem-mini" href="#/lembretes"><div><div class="t">${e(r.title)}</div><div class="small muted">${r.due_on < today() ? 'atrasado · ' : ''}${C.fmtDate(r.due_on)}${r.remind_at ? ' · ' + hhmm(new Date(r.remind_at)) : ''}</div></div></a>`).join('') || '<div class="empty">Nada para hoje nem amanhã.</div>'}</div>
    ${extra ? `<div class="today-extra" style="margin-top:14px">${extra}</div>` : ''}
  </div>`;
}

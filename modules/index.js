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

const FILES = [treino, tempo, noticias, foco, projetos, financas, escola, habitos, notas, atalhos, agenda, assistente, alarme, seguranca];
export const MODULES = FILES.map((f) => f.mod);
const byId = Object.fromEntries(MODULES.map((m) => [m.id, m]));
const failed = new Map(); // id → mensagem
const GROUPS = ['Núcleo', 'Negócio', 'Vida e estudos', 'IA e nativo'];
// atalhos para telas que já existiam na Central, mostrados no hub junto com os módulos
const CORE = [
  { group: 'Núcleo', name: 'Lembretes', desc: 'Lembretes com horário e notificação', href: '#/lembretes', icon: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>' },
  { group: 'Negócio', lock: true, name: 'Lead Finder', desc: 'Prospecção de empresas e CRM', href: '#/leads', icon: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>' },
  { group: 'Negócio', lock: true, name: 'Clientes e cobranças', desc: 'Clientes, orçamentos, Pix e mensalidades', href: '#/clientes', icon: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>' },
  { group: 'Negócio', lock: true, name: 'Projetos de clientes', desc: 'Etapas, pagamentos, acessos e monitor', href: '#/projetos', icon: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>' },
  { group: 'Negócio', lock: true, name: 'Despesas', desc: 'Custos dos projetos', href: '#/despesas', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10"/>' },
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
  const all = [...MODULES.map((m) => ({ group: m.group, name: m.name, desc: m.desc, href: '#/m/' + m.id, icon: m.icon, bad: failed.has(m.id), lock: m.locked && lockedNow })), ...CORE.map((t) => ({ ...t, lock: t.lock && lockedNow }))];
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

// Hábitos e metas: marcação diária, sequência de dias seguidos, pontos e níveis simples.
// Hábitos "automáticos" são marcados sozinhos quando você registra treino, conclui um foco ou entrega um trabalho.
import { C, M, rows, ins, upd, del, put, drop, today, addDays, num, nn, e, head, tabs, empty, SVG } from './ctx.js';

const AUTO = { '': 'Manual', treino: 'Ao registrar treino', foco: 'Ao concluir um foco', escola: 'Ao entregar um trabalho' };
const H = { tab: 'hoje' };
const logsOf = (id) => M.habitLogs.filter((l) => l.habit_id === id);
const doneOn = (id, d) => M.habitLogs.some((l) => l.habit_id === id && l.day === d);
export function streak(id) {
  let d = doneOn(id, today()) ? today() : addDays(today(), -1), n = 0;
  while (doneOn(id, d)) { n++; d = addDays(d, -1); }
  return n;
}
function best(id) {
  const days = [...new Set(logsOf(id).map((l) => l.day))].sort();
  let b = 0, cur = 0, prev = null;
  for (const d of days) { cur = prev && addDays(prev, 1) === d ? cur + 1 : 1; b = Math.max(b, cur); prev = d; }
  return b;
}
export function points() {
  const goalsDone = M.goals.filter((g) => g.done_at).length;
  return M.habitLogs.length * 10 + goalsDone * 50 + M.habits.reduce((a, h) => a + Math.floor(best(h.id) / 7) * 25, 0);
}
export const level = (p) => Math.floor(Math.sqrt(p / 60)) + 1;
const nextLevelAt = (lv) => lv * lv * 60;
const BADGES = [
  [(s) => s.logs >= 1, 'Primeiro passo', 'Marcou o primeiro hábito'], [(s) => s.maxStreak >= 7, 'Uma semana', '7 dias seguidos'],
  [(s) => s.maxStreak >= 30, 'Um mês', '30 dias seguidos'], [(s) => s.logs >= 100, 'Cem marcações', '100 hábitos marcados'],
  [(s) => s.goals >= 1, 'Meta batida', 'Concluiu uma meta'], [(s) => s.goals >= 5, 'Colecionador', '5 metas concluídas'],
];
const active = () => M.habits.filter((h) => !h.archived);

export const mod = {
  id: 'habitos', name: 'Hábitos e metas', group: 'Vida e estudos', desc: 'Sequência de dias, pontos e metas',
  icon: '<path d="M12 2l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 17l-6.1 3.4 1.5-6.8L2.2 9l6.9-.7z"/>',
  tables: ['habits', 'habit_logs', 'goals'],
  async load() { [M.habits, M.habitLogs, M.goals] = await Promise.all([rows('habits', 'created_at', true), rows('habit_logs', 'day', false, 6000), rows('goals', 'created_at', true)]); },
  view() {
    const p = points(), lv = level(p), from = nextLevelAt(lv - 1), to = nextLevelAt(lv);
    const hdr = `<div class="card lvl"><div><div class="small muted">Nível</div><b class="num lv">${lv}</b></div><div style="flex:1"><div class="row between small"><span>${p} pontos</span><span class="muted">próximo nível: ${to}</span></div><div class="bar"><i style="--p:${(((p - from) / (to - from)) * 100).toFixed(1)}%"></i></div></div></div>`;
    let body;
    if (H.tab === 'metas') body = vGoals();
    else if (H.tab === 'conquistas') body = vBadges();
    else body = vToday();
    return head('Hábitos e metas', H.tab === 'metas' ? '<button class="btn primary" data-action="hb-new-goal">+ Meta</button>' : '<button class="btn primary" data-action="hb-new">+ Hábito</button>') + hdr + tabs(H.tab, [['hoje', 'Hoje'], ['metas', 'Metas'], ['conquistas', 'Conquistas']], 'hb-tab') + `<div class="mod-body">${body}</div>`;
  },
  dash() {
    const hs = active();
    if (!hs.length) return '';
    const done = hs.filter((h) => doneOn(h.id, today())).length;
    return `<a class="card today-card" href="#/m/habitos"><div class="tc-h">${SVG(mod.icon)}<span>Hábitos</span></div><div class="tc-v num">${done}/${hs.length}</div><div class="small muted">feitos hoje · nível ${level(points())}</div></a>`;
  },
  search(q) { return [...M.habits.filter((h) => h.name.toLowerCase().includes(q)).map((h) => ({ t: h.name, s: 'Hábito', href: '#/m/habitos' })), ...M.goals.filter((g) => g.title.toLowerCase().includes(q)).map((g) => ({ t: g.title, s: 'Meta', href: '#/m/habitos' }))]; },
};
function vToday() {
  const hs = active();
  if (!hs.length) return empty('Crie seu primeiro hábito (ex.: beber água, ler 10 páginas, treinar).');
  const days = Array.from({ length: 35 }, (_, i) => addDays(today(), i - 34));
  return `<div class="stack">${hs.map((h) => {
    const d = doneOn(h.id, today()), s = streak(h.id);
    return `<div class="card habit ${d ? 'done' : ''}"><div class="row between"><div class="row" style="gap:10px"><button class="tick" data-action="hb-toggle" data-id="${h.id}" aria-label="${d ? 'Desmarcar hoje' : 'Marcar hoje'}">${d ? '✓' : ''}</button>
      <div><div class="t">${e(h.name)}</div><div class="small muted">${s ? `${s} dia${s > 1 ? 's' : ''} seguido${s > 1 ? 's' : ''}` : 'comece hoje'}${h.auto ? ' · automático' : ''} · recorde ${best(h.id)}</div></div></div>
      <button class="btn sm" data-action="hb-edit" data-id="${h.id}">Editar</button></div>
      <div class="heat" aria-label="Últimos 35 dias">${days.map((x) => `<i class="${doneOn(h.id, x) ? 'on' : ''} ${x === today() ? 'today' : ''}" title="${C.fmtDate(x)}"></i>`).join('')}</div></div>`;
  }).join('')}</div>`;
}
function vGoals() {
  const open = M.goals.filter((g) => !g.done_at), done = M.goals.filter((g) => g.done_at);
  const card = (g) => { const pct = Math.min(100, (Number(g.progress) / Number(g.target)) * 100);
    return `<div class="card stack goal-c"><div class="row between"><div><div class="t">${e(g.title)}</div><div class="small muted">${+g.progress} de ${+g.target}${g.unit ? ' ' + e(g.unit) : ''}${g.due_on ? ' · até ' + C.fmtDate(g.due_on) : ''}</div></div><button class="btn sm" data-action="hb-edit-goal" data-id="${g.id}">Editar</button></div>
      <div class="bar"><i style="--p:${pct.toFixed(1)}%"></i></div>
      ${g.done_at ? `<div class="small pos">Concluída em ${C.fmtDate(g.done_at)}</div>` : `<div class="row"><button class="btn sm" data-action="hb-prog" data-id="${g.id}" data-d="-1">−1</button><button class="btn sm" data-action="hb-prog" data-id="${g.id}" data-d="1">+1</button><button class="btn sm primary" data-action="hb-goal-done" data-id="${g.id}">Concluir</button></div>`}</div>`; };
  return `<div class="stack">${open.map(card).join('') || empty('Nenhuma meta aberta.')}</div>${done.length ? `<div class="section"><h2>Concluídas</h2></div><div class="stack">${done.map(card).join('')}</div>` : ''}`;
}
function vBadges() {
  const s = { logs: M.habitLogs.length, maxStreak: Math.max(0, ...M.habits.map((h) => best(h.id))), goals: M.goals.filter((g) => g.done_at).length };
  return `<div class="grid g3">${BADGES.map(([ok, n, d]) => `<div class="card badge-c ${ok(s) ? 'on' : ''}"><div class="t">${n}</div><div class="small muted">${d}</div></div>`).join('')}</div>
  <p class="small muted">Pontos: 10 por hábito marcado, 50 por meta concluída e 25 a cada 7 dias seguidos de recorde.</p>`;
}
const formHabit = (h = {}) => `<form data-form="hb-habit" class="stack"><input type="hidden" name="id" value="${e(h.id || '')}"><label>Hábito*<input name="name" required maxlength="80" value="${e(h.name || '')}" placeholder="Ex.: Ler 10 páginas"></label>
  <label>Marcar sozinho<select name="auto">${Object.entries(AUTO).map(([k, n]) => `<option value="${k}" ${(h.auto || '') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  <div class="row"><button class="btn primary">Salvar</button>${h.id ? `<button type="button" class="btn" data-action="hb-archive" data-id="${h.id}">Arquivar</button><button type="button" class="btn danger" data-action="hb-del" data-id="${h.id}">Excluir</button>` : ''}</div></form>`;
const formGoal = (g = {}) => `<form data-form="hb-goal" class="stack"><input type="hidden" name="id" value="${e(g.id || '')}"><label>Meta*<input name="title" required maxlength="120" value="${e(g.title || '')}" placeholder="Ex.: Terminar 3 sites"></label>
  <div class="two"><label>Alvo<input name="target" inputmode="decimal" value="${e(g.target ?? 1)}"></label><label>Unidade<input name="unit" maxlength="20" value="${e(g.unit || '')}" placeholder="sites, livros, kg…"></label></div>
  <div class="two"><label>Progresso<input name="progress" inputmode="decimal" value="${e(g.progress ?? 0)}"></label><label>Prazo<input name="due_on" type="date" value="${e(g.due_on || '')}"></label></div>
  <div class="row"><button class="btn primary">Salvar</button>${g.id ? `<button type="button" class="btn danger" data-action="hb-del-goal" data-id="${g.id}">Excluir</button>` : ''}</div></form>`;

export const actions = {
  'hb-tab': (el) => { H.tab = el.dataset.t; C.route(); },
  'hb-new': () => C.openModal('Novo hábito', formHabit()),
  'hb-edit': (el) => C.openModal('Editar hábito', formHabit(M.habits.find((h) => h.id === el.dataset.id))),
  'hb-toggle': (el) => C.guard(async () => {
    const id = el.dataset.id, l = M.habitLogs.find((x) => x.habit_id === id && x.day === today());
    if (l) { await del('habit_logs', l.id); drop(M.habitLogs, l.id); }
    else M.habitLogs.unshift(await ins('habit_logs', { habit_id: id, day: today() }));
    C.rerender();
  }),
  'hb-archive': (el) => C.guard(async () => { put(M.habits, await upd('habits', el.dataset.id, { archived: true })); C.closeModal(); C.route(); }),
  'hb-del': (el) => C.guard(async () => { if (!(await C.confirmModal('Excluir este hábito e todo o histórico dele?'))) return; await del('habits', el.dataset.id); drop(M.habits, el.dataset.id); M.habitLogs = M.habitLogs.filter((l) => l.habit_id !== el.dataset.id); C.closeModal(); C.route(); }),
  'hb-new-goal': () => C.openModal('Nova meta', formGoal()),
  'hb-edit-goal': (el) => C.openModal('Editar meta', formGoal(M.goals.find((g) => g.id === el.dataset.id))),
  'hb-prog': (el) => C.guard(async () => {
    const g = M.goals.find((x) => x.id === el.dataset.id); if (!g) return;
    const progress = Math.max(0, Number(g.progress) + Number(el.dataset.d));
    const row = await upd('goals', g.id, { progress, done_at: progress >= Number(g.target) ? new Date().toISOString() : null });
    put(M.goals, row); if (row.done_at) C.toast('Meta concluída! +50 pontos'); C.rerender();
  }),
  'hb-goal-done': (el) => C.guard(async () => { const g = M.goals.find((x) => x.id === el.dataset.id); put(M.goals, await upd('goals', g.id, { done_at: new Date().toISOString(), progress: Math.max(Number(g.progress), Number(g.target)) })); C.toast('Meta concluída! +50 pontos'); C.route(); }),
  'hb-del-goal': (el) => C.guard(async () => { if (!(await C.confirmModal('Excluir esta meta?'))) return; await del('goals', el.dataset.id); drop(M.goals, el.dataset.id); C.closeModal(); C.route(); }),
};
export const forms = {
  'hb-habit': async (f, d) => { const obj = { name: d.name.trim(), auto: nn(d.auto) }; put(M.habits, d.id ? await upd('habits', d.id, obj) : await ins('habits', obj)); C.closeModal(); C.route(); },
  'hb-goal': async (f, d) => {
    const target = num(d.target) || 1, progress = Math.max(0, num(d.progress));
    const prev = d.id ? M.goals.find((g) => g.id === d.id) : null;
    const obj = { title: d.title.trim(), target, progress, unit: nn(d.unit), due_on: nn(d.due_on), done_at: progress >= target ? prev?.done_at || new Date().toISOString() : null };
    put(M.goals, d.id ? await upd('goals', d.id, obj) : await ins('goals', obj)); H.tab = 'metas'; C.closeModal(); C.route();
  },
};

export function todayInfo() { const hs = active(); return { total: hs.length, done: hs.filter((h) => doneOn(h.id, today())).length, level: level(points()) }; }

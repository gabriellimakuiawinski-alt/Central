// Escola e tarefas: trabalhos, provas e prazos por matéria. Cada prazo cria um lembrete um dia antes (com push às 18h).
import { C, M, rows, ins, upd, del, put, drop, today, addDays, num, nn, e, head, tabs, empty, dueBadge, upsertReminder, localAt, autoHabit, SVG } from './ctx.js';
import { focusMinutes } from './foco.js';

const KINDS = { trabalho: 'Trabalho', prova: 'Prova', tarefa: 'Tarefa', apresentacao: 'Apresentação' };
const STATUS = [['a_fazer', 'A fazer'], ['fazendo', 'Fazendo'], ['entregue', 'Entregue']];
const E = { tab: 'prazos' };
const subOf = (id) => M.subjects.find((s) => s.id === id);
const fmtH = (m) => (m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)}h${Math.round(m % 60) ? String(Math.round(m % 60)).padStart(2, '0') : ''}`);
const open = () => M.schoolTasks.filter((t) => t.status !== 'entregue').sort((a, b) => (a.due_on || '9999').localeCompare(b.due_on || '9999'));

export const mod = {
  id: 'escola', name: 'Escola e tarefas', group: 'Vida e estudos', desc: 'Trabalhos, provas e prazos por matéria',
  icon: '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/>',
  tables: ['subjects', 'school_tasks'],
  async load() { [M.subjects, M.schoolTasks] = await Promise.all([rows('subjects', 'name', true), rows('school_tasks', 'due_on', true)]); },
  view() {
    const right = '<button class="btn" data-action="es-subjects">Matérias</button><button class="btn primary" data-action="es-new">+ Tarefa</button>';
    let body;
    if (E.tab === 'quadro') body = `<div class="board">${STATUS.map(([k, n]) => `<div class="col"><h3>${n} <span class="muted small">${M.schoolTasks.filter((t) => t.status === k).length}</span></h3>${M.schoolTasks.filter((t) => t.status === k).sort((a, b) => (a.due_on || '9').localeCompare(b.due_on || '9')).slice(0, k === 'entregue' ? 15 : 100).map(taskCard).join('') || '<div class="muted small">—</div>'}</div>`).join('')}</div>`;
    else if (E.tab === 'materias') body = vSubjects();
    else {
      const list = open();
      const late = list.filter((t) => t.due_on && t.due_on < today()), week = list.filter((t) => t.due_on && t.due_on >= today() && t.due_on <= addDays(today(), 7)), later = list.filter((t) => !t.due_on || t.due_on > addDays(today(), 7));
      body = (late.length ? `<div class="section"><h2 class="neg">Atrasados</h2></div><div class="stack">${late.map(taskCard).join('')}</div>` : '') +
        `<div class="section"><h2>Próximos 7 dias</h2></div><div class="stack">${week.map(taskCard).join('') || empty('Nada para os próximos 7 dias.')}</div>` +
        (later.length ? `<div class="section"><h2>Depois</h2></div><div class="stack">${later.map(taskCard).join('')}</div>` : '');
    }
    return head('Escola e tarefas', right) + tabs(E.tab, [['prazos', 'Prazos'], ['quadro', 'Quadro'], ['materias', 'Matérias e notas']], 'es-tab') + `<div class="mod-body">${body}</div>`;
  },
  dash() {
    const list = open().filter((t) => t.due_on && t.due_on <= addDays(today(), 7)).slice(0, 3);
    if (!list.length) return '';
    return `<a class="card today-card ${list.some((t) => t.due_on < today()) ? 'bad' : ''}" href="#/m/escola"><div class="tc-h">${SVG(mod.icon)}<span>Escola</span></div><div class="tc-v">${e(list[0].title)}</div><div class="small muted">${list.map((t) => `${KINDS[t.kind]} ${t.due_on === today() ? 'hoje' : t.due_on === addDays(today(), 1) ? 'amanhã' : C.fmtDate(t.due_on)}`).slice(0, 2).join(' · ')}${list.length > 1 ? ` · +${list.length - 1}` : ''}</div></a>`;
  },
  search(q) { return M.schoolTasks.filter((t) => (t.title + ' ' + (t.notes || '') + ' ' + (subOf(t.subject_id)?.name || '')).toLowerCase().includes(q)).map((t) => ({ t: t.title, s: `${KINDS[t.kind]}${t.subject_id ? ' · ' + subOf(t.subject_id)?.name : ''}${t.due_on ? ' · ' + C.fmtDate(t.due_on) : ''}`, href: '#/m/escola' })); },
};
function taskCard(t) {
  const s = subOf(t.subject_id);
  return `<div class="card item school ${t.status === 'entregue' ? 'done' : ''}" ${s ? `style="--sc:var(--c${s.color})"` : ''}><div><div class="t">${e(t.title)}</div>
    <div class="small muted">${KINDS[t.kind]}${s ? ' · ' + e(s.name) : ''}${t.grade != null ? ' · nota ' + t.grade : ''}</div>
    <div class="row" style="gap:6px;margin-top:4px">${t.status !== 'entregue' ? dueBadge(t.due_on) : `<span class="badge ok">entregue</span>`}</div></div>
    <div class="row">${t.status !== 'entregue' ? `<button class="btn sm" data-action="es-next" data-id="${t.id}">${t.status === 'a_fazer' ? 'Começar' : 'Entregar'}</button>` : ''}<button class="btn sm" data-action="es-edit" data-id="${t.id}">Editar</button></div></div>`;
}
function vSubjects() {
  return `<div class="stack">${M.subjects.map((s) => {
    const ts = M.schoolTasks.filter((t) => t.subject_id === s.id), graded = ts.filter((t) => t.grade != null);
    const avg = graded.length ? graded.reduce((a, t) => a + Number(t.grade), 0) / graded.length : null;
    const fm = focusMinutes((x) => x.subject_id === s.id);
    return `<div class="card item" style="--sc:var(--c${s.color})"><div><div class="t"><i class="dot"></i>${e(s.name)}</div><div class="small muted">${ts.filter((t) => t.status !== 'entregue').length} pendentes · ${ts.filter((t) => t.status === 'entregue').length} entregues${avg != null ? ' · média ' + avg.toFixed(1) : ''}${fm ? ' · estudo ' + fmtH(fm) : ''}</div></div><button class="btn sm" data-action="es-edit-sub" data-id="${s.id}">Editar</button></div>`;
  }).join('') || empty('Cadastre suas matérias para organizar os trabalhos.')}</div>
  <div class="row" style="margin-top:12px"><button class="btn" data-action="es-new-sub">+ Matéria</button></div>`;
}
function formTask(t = {}) {
  return `<form data-form="es-task" class="stack"><input type="hidden" name="id" value="${e(t.id || '')}">
    <label>O quê*<input name="title" required maxlength="200" value="${e(t.title || '')}" placeholder="Ex.: Trabalho de CHSA"></label>
    <div class="two"><label>Tipo<select name="kind">${Object.entries(KINDS).map(([k, n]) => `<option value="${k}" ${t.kind === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>Matéria<select name="subject_id"><option value="">—</option>${M.subjects.map((s) => `<option value="${s.id}" ${t.subject_id === s.id ? 'selected' : ''}>${e(s.name)}</option>`).join('')}</select></label></div>
    <div class="two"><label>Prazo<input name="due_on" type="date" value="${e(t.due_on || '')}"></label><label>Status<select name="status">${STATUS.map(([k, n]) => `<option value="${k}" ${(t.status || 'a_fazer') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <label>Nota (0 a 10, ou 0 a 100)<input name="grade" inputmode="decimal" value="${e(t.grade ?? '')}"></label>
    <label>Anotações<textarea name="notes" rows="3" maxlength="2000">${e(t.notes || '')}</textarea></label>
    <p class="small muted" style="margin:0">Com prazo, a Central cria um lembrete para o dia anterior, às 18h.</p>
    <div class="row"><button class="btn primary">Salvar</button>${t.id ? `<button type="button" class="btn danger" data-action="es-del" data-id="${t.id}">Excluir</button>` : ''}</div></form>`;
}
function formSubject(s = {}) {
  return `<form data-form="es-sub" class="stack"><input type="hidden" name="id" value="${e(s.id || '')}"><label>Nome*<input name="name" required maxlength="60" value="${e(s.name || '')}"></label>
    <div><div class="small muted" style="margin-bottom:6px">Cor</div><div class="row">${[1, 2, 3, 4, 5, 6, 7].map((c) => `<label class="swatch" style="--sc:var(--c${c})"><input type="radio" name="color" value="${c}" ${(s.color || 1) === c ? 'checked' : ''}><i></i></label>`).join('')}</div></div>
    <div class="row"><button class="btn primary">Salvar</button>${s.id ? `<button type="button" class="btn danger" data-action="es-del-sub" data-id="${s.id}">Excluir</button>` : ''}</div></form>`;
}
// Lembrete do prazo: um dia antes às 18h (ou hoje, se o prazo já for amanhã/hoje)
async function syncReminder(t) {
  if (!t.due_on || t.status === 'entregue') {
    if (t.reminder_id) { await C.sb.from('reminders').update({ done_at: new Date().toISOString() }).eq('id', t.reminder_id); C.reminderDone(t.reminder_id); }
    return t;
  }
  let day = addDays(t.due_on, -1);
  if (day < today()) day = today();
  const rem = await upsertReminder(t.reminder_id, { title: `${KINDS[t.kind]}${subOf(t.subject_id) ? ' de ' + subOf(t.subject_id).name : ''}: ${t.title} (${t.due_on === addDays(day, 1) ? 'amanhã' : C.fmtDate(t.due_on)})`, due_on: day, remind_at: localAt(day, 18), source: 'escola' });
  if (rem.id !== t.reminder_id) return upd('school_tasks', t.id, { reminder_id: rem.id });
  return t;
}
export const actions = {
  'es-tab': (el) => { E.tab = el.dataset.t; C.route(); },
  'es-new': () => C.openModal('Nova tarefa', formTask()),
  'es-edit': (el) => C.openModal('Editar tarefa', formTask(M.schoolTasks.find((t) => t.id === el.dataset.id))),
  'es-subjects': () => { E.tab = 'materias'; C.route(); },
  'es-new-sub': () => C.openModal('Nova matéria', formSubject()),
  'es-edit-sub': (el) => C.openModal('Editar matéria', formSubject(subOf(el.dataset.id))),
  'es-next': (el) => C.guard(async () => {
    const t = M.schoolTasks.find((x) => x.id === el.dataset.id); if (!t) return;
    const status = t.status === 'a_fazer' ? 'fazendo' : 'entregue';
    let row = await upd('school_tasks', t.id, { status, delivered_at: status === 'entregue' ? new Date().toISOString() : null });
    if (status === 'entregue') { row = await syncReminder(row); await autoHabit('escola'); C.toast('Entregue!'); }
    put(M.schoolTasks, row); C.route();
  }),
  'es-del': (el) => C.guard(async () => {
    if (!(await C.confirmModal('Excluir esta tarefa?'))) return;
    const t = M.schoolTasks.find((x) => x.id === el.dataset.id);
    await del('school_tasks', el.dataset.id); drop(M.schoolTasks, el.dataset.id);
    if (t?.reminder_id) { await C.sb.from('reminders').delete().eq('id', t.reminder_id); C.reminderDone(t.reminder_id, true); }
    C.closeModal(); C.route();
  }),
  'es-del-sub': (el) => C.guard(async () => { if (!(await C.confirmModal('Excluir esta matéria? As tarefas ficam sem matéria.'))) return; await del('subjects', el.dataset.id); drop(M.subjects, el.dataset.id); M.schoolTasks.forEach((t) => { if (t.subject_id === el.dataset.id) t.subject_id = null; }); C.closeModal(); C.route(); }),
};
export const forms = {
  'es-task': async (f, d) => {
    const prev = d.id ? M.schoolTasks.find((t) => t.id === d.id) : null;
    const g = nn(d.grade) ? num(d.grade) : null;
    if (g != null && (g < 0 || g > 100)) throw new Error('Nota entre 0 e 100.');
    const obj = { title: d.title.trim(), kind: d.kind, subject_id: nn(d.subject_id), due_on: nn(d.due_on), status: d.status, grade: g, notes: nn(d.notes),
      delivered_at: d.status === 'entregue' ? prev?.delivered_at || new Date().toISOString() : null };
    let row = d.id ? await upd('school_tasks', d.id, obj) : await ins('school_tasks', obj);
    row = await syncReminder(row);
    put(M.schoolTasks, row);
    if (obj.status === 'entregue' && prev?.status !== 'entregue') await autoHabit('escola');
    C.closeModal(); C.toast('Salvo'); C.route();
  },
  'es-sub': async (f, d) => {
    const obj = { name: d.name.trim(), color: Math.min(7, Math.max(1, Number(d.color) || 1)) };
    put(M.subjects, d.id ? await upd('subjects', d.id, obj) : await ins('subjects', obj));
    M.subjects.sort((a, b) => a.name.localeCompare(b.name));
    C.closeModal(); C.route();
  },
};

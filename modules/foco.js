// Modo foco: timer Pomodoro ligado a um projeto, matéria ou tarefa. O timer vive neste aparelho
// (localStorage) e a sessão concluída vai para focus_sessions.
import { C, M, rows, ins, del, drop, today, addDays, e, head, empty, autoHabit, SVG, sum } from './ctx.js';
import { claim } from '../sync.js';

const KEY = 'central.focus';
const get = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const set = (v) => { try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch { /* sem armazenamento */ } };
const mins = () => Number(C.settings()?.focus_minutes || 25), brk = () => Number(C.settings()?.break_minutes || 5);
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const fmtH = (m) => (m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)}h${Math.round(m % 60) ? String(Math.round(m % 60)).padStart(2, '0') : ''}`);

// Alvo do foco: "p:<id>" projeto de cliente, "g:<id>" projeto do GitHub, "s:<id>" matéria, "t:<id>" tarefa da escola
function targets() {
  return [
    ['Projetos de clientes', (C.projects() || []).map((p) => ['p:' + p.id, p.name])],
    ['Projetos pessoais (GitHub)', (M.ghProjects || []).filter((g) => !g.hidden).map((g) => ['g:' + g.id, g.repo])],
    ['Matérias', (M.subjects || []).map((s) => ['s:' + s.id, s.name])],
    ['Trabalhos da escola', (M.schoolTasks || []).filter((t) => t.status !== 'entregue').map((t) => ['t:' + t.id, t.title])],
  ].filter(([, l]) => l.length);
}
export function sessionLabel(s) {
  if (s.project_id) return (C.projects() || []).find((p) => p.id === s.project_id)?.name || 'Projeto';
  if (s.gh_project_id) return (M.ghProjects || []).find((g) => g.id === s.gh_project_id)?.repo || 'Projeto';
  if (s.school_task_id) return (M.schoolTasks || []).find((t) => t.id === s.school_task_id)?.title || 'Trabalho';
  if (s.subject_id) return (M.subjects || []).find((t) => t.id === s.subject_id)?.name || 'Matéria';
  return s.label || 'Foco livre';
}
function toRow(t) {
  const [k, id] = String(t.target || '').split(':');
  const row = { label: t.label || null, project_id: null, gh_project_id: null, school_task_id: null, subject_id: null };
  if (k === 'p') row.project_id = id; else if (k === 'g') row.gh_project_id = id; else if (k === 's') row.subject_id = id;
  else if (k === 't') { row.school_task_id = id; row.subject_id = (M.schoolTasks || []).find((x) => x.id === id)?.subject_id || null; }
  return row;
}

async function notify(title, body) {
  try { navigator.vibrate?.([300, 120, 300]); } catch { /* sem vibração */ }
  try {
    if (Notification?.permission === 'granted') { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) return reg.showNotification(title, { body, tag: 'central-foco', icon: 'icons/icon-192.png' }); new Notification(title, { body }); return; }
  } catch { /* sem notificação */ }
  C.toast(title + ' — ' + body);
}
let finishing = false;
async function tick() {
  const t = get();
  const el = document.getElementById('focus-chip');
  if (!t) { if (el) el.hidden = true; return; }
  const left = t.end - Date.now();
  if (el) {
    el.hidden = false;
    el.innerHTML = `<i class="${t.mode === 'pausa' ? 'brk' : ''}"></i><a href="#/m/foco">${t.mode === 'pausa' ? 'Pausa' : 'Foco'}</a><b class="num">${fmt(left)}</b><button class="btn sm" data-action="fc-stop">${t.mode === 'pausa' ? 'Pular' : 'Parar'}</button>`;
  }
  const big = document.getElementById('focus-big');
  if (big) big.textContent = fmt(left);
  if (left > 0 || finishing) return;
  finishing = true;
  try {
    if (t.mode === 'foco') {
      const pause = { ...t, mode: 'pausa', start: Date.now(), end: Date.now() + brk() * 60e3 };
      if (!(await claim(KEY, JSON.stringify(pause)))) { finishing = false; return; } // outro aparelho já salvou
      try { await saveSession(t, t.minutes); } catch (err) { set(t); throw err; }
      notify('Foco concluído', `${t.minutes} min em ${t.name || 'foco'}. Pausa de ${brk()} min.`);
    } else { set(null); notify('Pausa acabou', 'Hora de voltar.'); }
  } catch (err) { console.warn('foco', err); }
  finishing = false;
  if (location.hash.startsWith('#/m/foco')) C.route();
}
async function saveSession(t, minutes) {
  if (!M.focus || minutes < 1) return;
  const row = await ins('focus_sessions', { ...toRow(t), started_at: new Date(t.start).toISOString(), minutes: Math.round(minutes) });
  M.focus.unshift(row);
  await autoHabit('foco');
}
setInterval(tick, 1000);

export const mod = {
  id: 'foco', name: 'Modo foco', group: 'Núcleo', desc: 'Pomodoro com histórico de horas',
  icon: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>',
  tables: ['focus_sessions'],
  async load() { M.focus = await rows('focus_sessions', 'started_at', false, 3000); },
  view() {
    const t = get();
    const weekStart = addDays(today(), -((new Date().getDay() + 6) % 7));
    const week = M.focus.filter((s) => s.started_at.slice(0, 10) >= weekStart);
    const by = new Map();
    for (const s of week) { const k = sessionLabel(s); by.set(k, (by.get(k) || 0) + s.minutes); }
    const days = Array.from({ length: 7 }, (_, i) => { const d = addDays(weekStart, i); return [d, sum(M.focus.filter((s) => s.started_at.slice(0, 10) === d), (s) => s.minutes)]; });
    const max = Math.max(60, ...days.map((d) => d[1]));
    return head('Modo foco') + (t ? `<section class="card focus-run ${t.mode}"><div class="small muted">${t.mode === 'pausa' ? 'Pausa' : 'Focando em'} ${e(t.mode === 'pausa' ? '' : t.name || 'foco livre')}</div>
      <div class="focus-big num" id="focus-big">${fmt(t.end - Date.now())}</div>
      <div class="row" style="justify-content:center">${t.mode === 'foco' ? '<button class="btn" data-action="fc-finish">Concluir agora</button>' : ''}<button class="btn danger" data-action="fc-stop">${t.mode === 'pausa' ? 'Pular pausa' : 'Cancelar'}</button></div></section>` : `
      <form class="card stack" data-form="fc-start"><label>No que vai focar?<select name="target"><option value="">Foco livre</option>${targets().map(([g, l]) => `<optgroup label="${e(g)}">${l.map(([v, n]) => `<option value="${v}">${e(n)}</option>`).join('')}</optgroup>`).join('')}</select></label>
        <label>Descrição (opcional)<input name="label" maxlength="120" placeholder="Ex.: revisar matéria da prova"></label>
        <div class="two"><label>Foco (min)<input name="minutes" type="number" min="5" max="120" value="${mins()}"></label><label>Pausa (min)<input name="brk" type="number" min="1" max="60" value="${brk()}"></label></div>
        <button class="btn primary block">Começar</button>
        ${typeof Notification !== 'undefined' && Notification.permission === 'default' ? '<button type="button" class="btn sm" data-action="fc-perm">Permitir aviso quando o tempo acabar</button>' : ''}</form>`) + `
    <div class="section"><h2>Esta semana · ${fmtH(sum(week, (s) => s.minutes))}</h2></div>
    <div class="card"><div class="bars">${days.map(([d, m]) => `<div class="bar-c"><div class="bar-v" style="--h:${((m / max) * 100).toFixed(1)}%" title="${fmtH(m)}"></div><span class="small muted">${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'][days.findIndex((x) => x[0] === d)]}</span></div>`).join('')}</div>
      ${by.size ? `<div class="stack" style="margin-top:12px">${[...by.entries()].sort((a, b) => b[1] - a[1]).map(([k, m]) => `<div class="row between"><span>${e(k)}</span><b class="num">${fmtH(m)}</b></div>`).join('')}</div>` : ''}</div>
    <div class="section"><h2>Histórico</h2></div>
    <div class="stack">${M.focus.slice(0, 40).map((s) => `<div class="card item"><div><div class="t">${e(sessionLabel(s))}${s.label && (s.project_id || s.subject_id || s.gh_project_id) ? ` <span class="muted small">· ${e(s.label)}</span>` : ''}</div><div class="small muted">${C.fmtTs(s.started_at)} · ${fmtH(s.minutes)}</div></div><button class="btn sm danger" data-action="fc-del" data-id="${s.id}" aria-label="Excluir sessão">✕</button></div>`).join('') || empty('Nenhuma sessão ainda.')}</div>`;
  },
  dash() {
    const m = sum(M.focus.filter((s) => s.started_at.slice(0, 10) === today()), (s) => s.minutes);
    const t = get();
    return `<a class="card today-card" href="#/m/foco"><div class="tc-h">${SVG(mod.icon)}<span>Foco</span></div><div class="tc-v">${t ? (t.mode === 'pausa' ? 'Em pausa' : 'Focando agora') : fmtH(m)}</div><div class="small muted">${t ? e(t.name || 'foco livre') : 'hoje'}</div></a>`;
  },
};
// horas de foco de um alvo (usado por Projetos e Escola)
export const focusMinutes = (pred) => sum((M.focus || []).filter(pred), (s) => s.minutes);

export const actions = {
  'fc-stop': async () => { const t = get(); if (t?.mode === 'foco' && !(await C.confirmModal('Cancelar este foco sem salvar?', 'Cancelar foco'))) return; set(null); tick(); C.route(); },
  'fc-finish': () => C.guard(async () => { const t = get(); if (!t) return; const m = (Date.now() - t.start) / 60e3; if (!(await claim(KEY))) { tick(); C.route(); return C.toast('Esse foco já foi encerrado em outro aparelho', true); } set(null); if (m >= 1) { try { await saveSession(t, m); } catch (err) { set(t); throw err; } } C.toast(`Sessão salva: ${fmtH(m)}`); tick(); C.route(); }),
  'fc-perm': async () => { try { await Notification.requestPermission(); } catch { /* sem suporte */ } C.route(); },
  'fc-del': (el) => C.guard(async () => { if (!(await C.confirmModal('Excluir esta sessão?'))) return; await del('focus_sessions', el.dataset.id); drop(M.focus, el.dataset.id); C.route(); }),
};
export const forms = {
  'fc-start': async (f, d) => {
    const minutes = Math.max(5, Math.min(120, parseInt(d.minutes, 10) || 25)), b = Math.max(1, Math.min(60, parseInt(d.brk, 10) || 5));
    const sel = f.querySelector('select[name=target]');
    const name = d.target ? sel.options[sel.selectedIndex].textContent : (d.label || 'foco livre');
    if (minutes !== mins() || b !== brk()) { try { const { saveSettings } = await import('./ctx.js'); await saveSettings({ focus_minutes: minutes, break_minutes: b }); } catch { /* fica só local */ } }
    set({ mode: 'foco', target: d.target || '', label: (d.label || '').trim() || null, name, minutes, start: Date.now(), end: Date.now() + minutes * 60e3 });
    tick(); C.route();
    // pede permissão de aviso depois de mostrar o timer (sem travar a tela esperando a resposta)
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  },
};
// Ícone flutuante do timer, criado pelo app.js no shell
export const chipHTML = () => '<div id="focus-chip" class="timer focus-chip" hidden></div>';

export const todayMinutes = () => sum((M.focus || []).filter((s) => s.started_at.slice(0, 10) === today()), (s) => s.minutes);
export const running = () => get();

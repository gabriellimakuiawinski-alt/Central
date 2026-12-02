// Treino: catálogo de exercícios, treinos por dia da semana, registro de séries e evolução da carga.
import { C, M, rows, ins, upd, del, put, drop, today, weekday, WEEK, WEEK_FULL, num, nn, e, head, tabs, empty, lineChart, autoHabit, SVG, dayLabel } from './ctx.js';

const MUSCLES = ['Peito', 'Costas', 'Ombros', 'Bíceps', 'Tríceps', 'Pernas', 'Glúteos', 'Panturrilha', 'Abdômen', 'Cardio', 'Corpo todo'];
const EQUIP = ['Peso do corpo', 'Halter', 'Barra', 'Máquina', 'Polia', 'Elástico', 'Kettlebell', 'Esteira/bike', 'Outro'];
// [nome, grupo, equipamento]
const SEED = [
  ['Supino reto', 'Peito', 'Barra'], ['Supino inclinado com halteres', 'Peito', 'Halter'], ['Supino declinado', 'Peito', 'Barra'], ['Crucifixo com halteres', 'Peito', 'Halter'],
  ['Crossover na polia', 'Peito', 'Polia'], ['Flexão de braço', 'Peito', 'Peso do corpo'], ['Peck deck', 'Peito', 'Máquina'],
  ['Puxada frontal', 'Costas', 'Polia'], ['Remada curvada', 'Costas', 'Barra'], ['Remada unilateral com halter', 'Costas', 'Halter'], ['Remada baixa', 'Costas', 'Polia'],
  ['Barra fixa', 'Costas', 'Peso do corpo'], ['Levantamento terra', 'Costas', 'Barra'], ['Pulldown com braço estendido', 'Costas', 'Polia'],
  ['Desenvolvimento com halteres', 'Ombros', 'Halter'], ['Desenvolvimento militar', 'Ombros', 'Barra'], ['Elevação lateral', 'Ombros', 'Halter'], ['Elevação frontal', 'Ombros', 'Halter'],
  ['Crucifixo inverso', 'Ombros', 'Halter'], ['Encolhimento', 'Ombros', 'Halter'],
  ['Rosca direta', 'Bíceps', 'Barra'], ['Rosca alternada', 'Bíceps', 'Halter'], ['Rosca martelo', 'Bíceps', 'Halter'], ['Rosca scott', 'Bíceps', 'Máquina'], ['Rosca na polia', 'Bíceps', 'Polia'],
  ['Tríceps pulley', 'Tríceps', 'Polia'], ['Tríceps testa', 'Tríceps', 'Barra'], ['Tríceps francês', 'Tríceps', 'Halter'], ['Mergulho no banco', 'Tríceps', 'Peso do corpo'], ['Tríceps corda', 'Tríceps', 'Polia'],
  ['Agachamento livre', 'Pernas', 'Barra'], ['Agachamento goblet', 'Pernas', 'Halter'], ['Leg press 45°', 'Pernas', 'Máquina'], ['Cadeira extensora', 'Pernas', 'Máquina'],
  ['Mesa flexora', 'Pernas', 'Máquina'], ['Afundo', 'Pernas', 'Halter'], ['Stiff', 'Pernas', 'Barra'], ['Agachamento búlgaro', 'Pernas', 'Halter'],
  ['Elevação pélvica', 'Glúteos', 'Barra'], ['Cadeira abdutora', 'Glúteos', 'Máquina'], ['Coice na polia', 'Glúteos', 'Polia'],
  ['Panturrilha em pé', 'Panturrilha', 'Máquina'], ['Panturrilha sentado', 'Panturrilha', 'Máquina'],
  ['Abdominal supra', 'Abdômen', 'Peso do corpo'], ['Prancha', 'Abdômen', 'Peso do corpo'], ['Elevação de pernas', 'Abdômen', 'Peso do corpo'], ['Abdominal na polia', 'Abdômen', 'Polia'], ['Abdominal bicicleta', 'Abdômen', 'Peso do corpo'],
  ['Esteira', 'Cardio', 'Esteira/bike'], ['Bicicleta ergométrica', 'Cardio', 'Esteira/bike'], ['Pular corda', 'Cardio', 'Outro'], ['Burpee', 'Corpo todo', 'Peso do corpo'], ['Kettlebell swing', 'Corpo todo', 'Kettlebell'],
];

const T = { tab: 'hoje', fMuscle: '', fEquip: '', q: '', evoEx: '', day: null };
const exOf = (id) => M.exercises.find((x) => x.id === id);
const itemsOf = (wid) => M.workoutItems.filter((i) => i.workout_id === wid).sort((a, b) => a.position - b.position);
const todayWorkouts = () => M.workouts.filter((w) => (w.weekdays || []).includes(weekday()));

export const mod = {
  id: 'treino', name: 'Treino', group: 'Núcleo', desc: 'Exercícios, treinos do dia e evolução da carga',
  icon: '<path d="M6 7v10M18 7v10M3 9v6M21 9v6M6 12h12"/>',
  async load() {
    [M.exercises, M.workouts, M.workoutItems, M.workoutLogs] = await Promise.all([
      rows('exercises', 'name', true), rows('workouts', 'created_at', true), rows('workout_items', 'position', true), rows('workout_logs', 'done_on', false, 4000),
    ]);
  },
  tables: ['exercises', 'workouts', 'workout_items', 'workout_logs'],
  view() {
    const right = `<button class="btn primary" data-action="tr-new-workout">+ Treino</button>`;
    let body;
    if (!M.exercises.length) body = `<div class="card stack"><p style="margin:0">Seu catálogo de exercícios está vazio.</p><button class="btn primary" data-action="tr-seed">Carregar ${SEED.length} exercícios básicos</button><button class="btn" data-action="tr-new-ex">Cadastrar um exercício</button></div>`;
    else if (T.tab === 'treinos') body = vWorkouts();
    else if (T.tab === 'catalogo') body = vCatalog();
    else if (T.tab === 'evolucao') body = vEvolution();
    else body = vToday();
    return head('Treino', right) + tabs(T.tab, [['hoje', 'Hoje'], ['treinos', 'Treinos'], ['catalogo', 'Catálogo'], ['evolucao', 'Evolução']], 'tr-tab') + `<div class="mod-body">${body}</div>`;
  },
  dash() {
    const ws = todayWorkouts();
    const done = M.workoutLogs.some((l) => l.done_on === today());
    return `<a class="card today-card" href="#/m/treino"><div class="tc-h">${SVG(mod.icon)}<span>Treino de hoje</span></div>
      <div class="tc-v">${ws.length ? e(ws.map((w) => w.name).join(' + ')) : 'Descanso'}</div>
      <div class="small muted">${done ? 'Já registrado hoje' : ws.length ? itemsOf(ws[0].id).length + ' exercícios' : 'Nenhum treino marcado para ' + WEEK_FULL[weekday()]}</div></a>`;
  },
  summary() { const ws = todayWorkouts(); return ws.length ? 'Treino: ' + ws.map((w) => w.name).join(' + ') : 'Sem treino marcado hoje'; },
  search(q) {
    return [...M.exercises.filter((x) => x.name.toLowerCase().includes(q)).map((x) => ({ t: x.name, s: 'Exercício · ' + x.muscle, href: '#/m/treino' })),
      ...M.workouts.filter((w) => w.name.toLowerCase().includes(q)).map((w) => ({ t: w.name, s: 'Treino', href: '#/m/treino' }))];
  },
};

function lastLogs(exId) {
  const l = M.workoutLogs.filter((x) => x.exercise_id === exId);
  if (!l.length) return null;
  const d = l[0].done_on;
  return { day: d, sets: l.filter((x) => x.done_on === d).sort((a, b) => a.set_no - b.set_no) };
}
function vToday() {
  const day = T.day || today();
  const wd = weekday(day);
  const ws = M.workouts.filter((w) => (w.weekdays || []).includes(wd));
  const pick = ws.length ? ws : [];
  const logsToday = M.workoutLogs.filter((l) => l.done_on === day);
  const other = M.workouts.filter((w) => !pick.includes(w));
  return `<div class="row between" style="margin-bottom:10px"><div class="muted">${e(WEEK_FULL[wd])} · ${dayLabel(day)}</div>
    ${other.length ? `<select data-action-change="tr-extra" aria-label="Fazer outro treino"><option value="">Fazer outro treino…</option>${other.map((w) => `<option value="${w.id}">${e(w.name)}</option>`).join('')}</select>` : ''}</div>
  ${[...pick, ...(T.extra ? M.workouts.filter((w) => w.id === T.extra && !pick.includes(w)) : [])].map((w) => `<section class="card stack"><div class="row between"><h2 style="margin:0">${e(w.name)}</h2><button class="btn sm" data-action="tr-edit-workout" data-id="${w.id}">Editar</button></div>
    ${itemsOf(w.id).map((it) => {
      const ex = exOf(it.exercise_id); if (!ex) return '';
      const done = logsToday.filter((l) => l.exercise_id === ex.id);
      const last = lastLogs(ex.id);
      const prev = last && last.day !== day ? last.sets : null;
      return `<form class="tr-ex" data-form="tr-log"><input type="hidden" name="exercise_id" value="${ex.id}"><input type="hidden" name="workout_id" value="${w.id}"><input type="hidden" name="day" value="${day}">
        <div class="row between"><div><b>${e(ex.name)}</b> <span class="muted small">${it.sets}×${e(it.reps)}</span></div>${ex.video_url ? `<a class="small" target="_blank" rel="noopener noreferrer" href="${e(C.safeUrl(ex.video_url))}">vídeo</a>` : ''}</div>
        ${prev ? `<div class="small muted">Última vez: ${prev.map((s) => `${s.weight_kg ?? '–'}kg×${s.reps ?? '–'}`).join(' · ')}</div>` : ''}
        ${done.length ? `<div class="small pos">Feito: ${done.sort((a, b) => a.set_no - b.set_no).map((s) => `${s.weight_kg ?? '–'}kg×${s.reps ?? '–'}`).join(' · ')} <button type="button" class="link" data-action="tr-undo" data-ex="${ex.id}" data-day="${day}">desfazer</button></div>` : `
        <div class="tr-sets">${Array.from({ length: it.sets }, (_, i) => `<div class="tr-set"><span class="muted small">${i + 1}ª</span><input name="w${i}" inputmode="decimal" placeholder="kg" value="${e(prev?.[i]?.weight_kg ?? '')}" aria-label="Carga da série ${i + 1}"><input name="r${i}" inputmode="numeric" placeholder="reps" value="${e(prev?.[i]?.reps ?? String(it.reps).replace(/\D.*/, ''))}" aria-label="Repetições da série ${i + 1}"></div>`).join('')}</div>
        <button class="btn sm primary">Registrar</button>`}</form>`;
    }).join('') || empty('Este treino ainda não tem exercícios. Toque em Editar.')}</section>`).join('') || empty(`Nenhum treino marcado para ${WEEK_FULL[wd]}. Crie um em “Treinos” e escolha os dias da semana.`)}`;
}
function vWorkouts() {
  return `<div class="stack">${M.workouts.map((w) => `<div class="card item"><div><div class="t">${e(w.name)}</div><div class="small muted">${(w.weekdays || []).length ? w.weekdays.slice().sort().map((d) => WEEK[d]).join(', ') : 'sem dia fixo'} · ${itemsOf(w.id).length} exercícios</div></div><button class="btn sm" data-action="tr-edit-workout" data-id="${w.id}">Editar</button></div>`).join('') || empty('Nenhum treino criado ainda.')}</div>`;
}
function vCatalog() {
  const q = T.q.toLowerCase();
  const list = M.exercises.filter((x) => (!T.fMuscle || x.muscle === T.fMuscle) && (!T.fEquip || x.equipment === T.fEquip) && (!q || x.name.toLowerCase().includes(q)));
  return `<div class="row" style="flex-wrap:wrap;gap:8px;margin-bottom:12px">
    <input type="search" placeholder="Buscar exercício" value="${e(T.q)}" data-action-change="tr-q" style="flex:1;min-width:160px">
    <select data-action-change="tr-muscle" aria-label="Grupo muscular"><option value="">Todos os grupos</option>${MUSCLES.map((m) => `<option ${T.fMuscle === m ? 'selected' : ''}>${m}</option>`).join('')}</select>
    <select data-action-change="tr-equip" aria-label="Equipamento"><option value="">Todo equipamento</option>${EQUIP.map((m) => `<option ${T.fEquip === m ? 'selected' : ''}>${m}</option>`).join('')}</select>
    <button class="btn primary" data-action="tr-new-ex">+ Exercício</button></div>
  <div class="stack">${list.map((x) => `<div class="card item"><div><div class="t">${e(x.name)}</div><div class="small muted">${e(x.muscle)}${x.equipment ? ' · ' + e(x.equipment) : ''}${x.notes ? ' · ' + e(x.notes) : ''}</div></div><button class="btn sm" data-action="tr-edit-ex" data-id="${x.id}">Editar</button></div>`).join('') || empty('Nada encontrado.')}</div>`;
}
function vEvolution() {
  const used = [...new Set(M.workoutLogs.map((l) => l.exercise_id))].map(exOf).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  if (!used.length) return empty('Registre um treino para ver a evolução da carga.');
  const exId = used.some((x) => x.id === T.evoEx) ? T.evoEx : used[0].id;
  const byDay = new Map();
  for (const l of M.workoutLogs.filter((x) => x.exercise_id === exId && x.weight_kg != null)) byDay.set(l.done_on, Math.max(byDay.get(l.done_on) || 0, Number(l.weight_kg)));
  const pts = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-30).map(([d, y]) => ({ x: d.slice(8, 10) + '/' + d.slice(5, 7), y }));
  const vol = M.workoutLogs.filter((x) => x.exercise_id === exId);
  const best = Math.max(0, ...vol.map((x) => Number(x.weight_kg) || 0));
  return `<select data-action-change="tr-evo" aria-label="Exercício" style="margin-bottom:12px">${used.map((x) => `<option value="${x.id}" ${x.id === exId ? 'selected' : ''}>${e(x.name)}</option>`).join('')}</select>
  <div class="card"><h2>Maior carga por dia</h2>${lineChart(pts, 'kg')}<div class="row" style="gap:18px;margin-top:8px"><div><div class="small muted">Recorde</div><b class="num">${best} kg</b></div><div><div class="small muted">Dias treinados</div><b class="num">${new Set(vol.map((x) => x.done_on)).size}</b></div></div></div>`;
}

function formEx(x = {}) {
  return `<form data-form="tr-ex" class="stack"><input type="hidden" name="id" value="${e(x.id || '')}">
    <label>Nome*<input name="name" required maxlength="120" value="${e(x.name || '')}"></label>
    <div class="two"><label>Grupo muscular<select name="muscle">${MUSCLES.map((m) => `<option ${x.muscle === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
    <label>Equipamento<select name="equipment">${EQUIP.map((m) => `<option ${x.equipment === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label></div>
    <label>Vídeo (link)<input name="video_url" type="url" value="${e(x.video_url || '')}" placeholder="https://youtube.com/…"></label>
    <label>Observações<textarea name="notes" rows="2" maxlength="1000">${e(x.notes || '')}</textarea></label>
    <div class="row"><button class="btn primary">Salvar</button>${x.id ? `<button type="button" class="btn danger" data-action="tr-del-ex" data-id="${x.id}">Excluir</button>` : ''}</div></form>`;
}
function formWorkout(w = {}) {
  const items = w.id ? itemsOf(w.id) : [];
  return `<form data-form="tr-workout" class="stack"><input type="hidden" name="id" value="${e(w.id || '')}">
    <label>Nome*<input name="name" required maxlength="80" value="${e(w.name || '')}" placeholder="Ex.: Treino A — Peito e tríceps"></label>
    <div><div class="small muted" style="margin-bottom:6px">Dias da semana</div><div class="row wd">${WEEK.map((n, i) => `<label class="chip"><input type="checkbox" name="wd${i}" ${(w.weekdays || []).includes(i) ? 'checked' : ''}>${n}</label>`).join('')}</div></div>
    <div class="small muted">Exercícios</div>
    <div class="stack">${items.map((it, k) => `<div class="tr-item"><span>${e(exOf(it.exercise_id)?.name || '?')}</span>
      <input name="sets_${it.id}" inputmode="numeric" value="${it.sets}" aria-label="Séries" title="Séries"> × <input name="reps_${it.id}" value="${e(it.reps)}" aria-label="Repetições" title="Repetições">
      <button type="button" class="iconbtn sm" data-action="tr-move" data-id="${it.id}" data-d="-1" ${k ? '' : 'disabled'} aria-label="Subir">↑</button><button type="button" class="iconbtn sm" data-action="tr-rm-item" data-id="${it.id}" aria-label="Remover">✕</button></div>`).join('') || '<div class="muted small">Salve o treino e depois adicione exercícios.</div>'}</div>
    ${w.id ? `<div class="row"><select name="add_ex" data-action-change="tr-add" style="flex:1" aria-label="Adicionar exercício"><option value="">+ adicionar exercício…</option>${[...new Set(M.exercises.map((x) => x.muscle))].map((m) => `<optgroup label="${e(m)}">${M.exercises.filter((x) => x.muscle === m).map((x) => `<option value="${x.id}">${e(x.name)}</option>`).join('')}</optgroup>`).join('')}</select></div>` : ''}
    <div class="row"><button class="btn primary">Salvar</button>${w.id ? `<button type="button" class="btn danger" data-action="tr-del-workout" data-id="${w.id}">Excluir treino</button>` : ''}</div></form>`;
}

export const actions = {
  'tr-tab': (el) => { T.tab = el.dataset.t; C.route(); },
  'tr-seed': () => C.guard(async () => {
    const r = await ins('exercises', SEED.map(([name, muscle, equipment]) => ({ name, muscle, equipment })));
    M.exercises = [...r, ...M.exercises].sort((a, b) => a.name.localeCompare(b.name));
    C.toast(`${r.length} exercícios adicionados`); C.route();
  }),
  'tr-new-ex': () => C.openModal('Novo exercício', formEx()),
  'tr-edit-ex': (el) => C.openModal('Editar exercício', formEx(exOf(el.dataset.id))),
  'tr-del-ex': (el) => C.guard(async () => {
    if (!(await C.confirmModal('Excluir este exercício? Os registros dele também somem.'))) return;
    await del('exercises', el.dataset.id); drop(M.exercises, el.dataset.id);
    M.workoutItems = M.workoutItems.filter((i) => i.exercise_id !== el.dataset.id); M.workoutLogs = M.workoutLogs.filter((i) => i.exercise_id !== el.dataset.id);
    C.closeModal(); C.route();
  }),
  'tr-new-workout': () => C.openModal('Novo treino', formWorkout()),
  'tr-edit-workout': (el) => C.openModal('Editar treino', formWorkout(M.workouts.find((w) => w.id === el.dataset.id))),
  'tr-del-workout': (el) => C.guard(async () => {
    if (!(await C.confirmModal('Excluir este treino? Os registros de carga continuam.'))) return;
    await del('workouts', el.dataset.id); drop(M.workouts, el.dataset.id); M.workoutItems = M.workoutItems.filter((i) => i.workout_id !== el.dataset.id);
    C.closeModal(); C.route();
  }),
  'tr-rm-item': (el) => C.guard(async () => {
    const it = M.workoutItems.find((i) => i.id === el.dataset.id); if (!it) return;
    await del('workout_items', it.id); drop(M.workoutItems, it.id);
    C.openModal('Editar treino', formWorkout(M.workouts.find((w) => w.id === it.workout_id)));
  }),
  'tr-move': (el) => C.guard(async () => {
    const it = M.workoutItems.find((i) => i.id === el.dataset.id); if (!it) return;
    const list = itemsOf(it.workout_id), k = list.indexOf(it), other = list[k - 1]; if (!other) return;
    const a = await upd('workout_items', it.id, { position: k - 1 }), b = await upd('workout_items', other.id, { position: k });
    // normaliza posições repetidas
    put(M.workoutItems, a); put(M.workoutItems, b);
    C.openModal('Editar treino', formWorkout(M.workouts.find((w) => w.id === it.workout_id)));
  }),
  'tr-undo': (el) => C.guard(async () => {
    const r = await C.sb.from('workout_logs').delete().eq('exercise_id', el.dataset.ex).eq('done_on', el.dataset.day);
    if (r.error) throw r.error;
    M.workoutLogs = M.workoutLogs.filter((l) => !(l.exercise_id === el.dataset.ex && l.done_on === el.dataset.day)); C.route();
  }),
};
export function onChange(el) {
  const k = el.dataset.actionChange;
  if (k === 'tr-q') { T.q = el.value; C.route(); return true; }
  if (k === 'tr-muscle') { T.fMuscle = el.value; C.route(); return true; }
  if (k === 'tr-equip') { T.fEquip = el.value; C.route(); return true; }
  if (k === 'tr-evo') { T.evoEx = el.value; C.route(); return true; }
  if (k === 'tr-add') { if (el.value) el.form.requestSubmit(); return true; }
  if (k === 'tr-extra') { T.extra = el.value || null; C.route(); return true; }
  return false;
}
export const forms = {
  'tr-ex': async (f, d) => {
    const obj = { name: d.name.trim(), muscle: d.muscle, equipment: d.equipment || null, video_url: nn(d.video_url), notes: nn(d.notes) };
    const row = d.id ? await upd('exercises', d.id, obj) : await ins('exercises', obj);
    put(M.exercises, row); M.exercises.sort((a, b) => a.name.localeCompare(b.name));
    C.closeModal(); C.toast('Exercício salvo'); C.route();
  },
  'tr-workout': async (f, d) => {
    const weekdays = WEEK.map((_, i) => (d['wd' + i] ? i : -1)).filter((i) => i >= 0);
    const row = d.id ? await upd('workouts', d.id, { name: d.name.trim(), weekdays }) : await ins('workouts', { name: d.name.trim(), weekdays });
    put(M.workouts, row);
    for (const it of itemsOf(row.id)) {
      const sets = Math.max(1, Math.min(20, parseInt(d['sets_' + it.id], 10) || it.sets)), reps = String(d['reps_' + it.id] || it.reps).slice(0, 20);
      if (sets !== it.sets || reps !== it.reps) put(M.workoutItems, await upd('workout_items', it.id, { sets, reps }));
    }
    if (d.add_ex) {
      put(M.workoutItems, await ins('workout_items', { workout_id: row.id, exercise_id: d.add_ex, sets: 3, reps: '10', position: itemsOf(row.id).length }));
      C.openModal('Editar treino', formWorkout(row)); C.route(); return;
    }
    if (!d.id) { C.openModal('Editar treino', formWorkout(row)); C.toast('Treino criado. Agora adicione os exercícios.'); C.route(); return; }
    C.closeModal(); C.toast('Treino salvo'); C.route();
  },
  'tr-log': async (f, d) => {
    const sets = [];
    for (let i = 0; i < 50; i++) {
      if (!(('w' + i) in d)) break;
      const w = String(d['w' + i]).trim(), r = String(d['r' + i]).trim();
      if (!w && !r) continue;
      sets.push({ exercise_id: d.exercise_id, workout_id: d.workout_id || null, done_on: d.day || today(), set_no: i + 1, weight_kg: w ? num(w) : null, reps: r ? parseInt(r, 10) || null : null });
    }
    if (!sets.length) throw new Error('Preencha pelo menos uma série.');
    const r = await ins('workout_logs', sets);
    M.workoutLogs = [...r, ...M.workoutLogs];
    await autoHabit('treino');
    C.toast('Séries registradas'); C.route();
  },
};

// Resumo para o widget do Início
export function todayInfo() {
  const ws = todayWorkouts();
  const done = (M.workoutLogs || []).filter((l) => l.done_on === today());
  return { names: ws.map((w) => w.name), exercises: ws.reduce((a, w) => a + itemsOf(w.id).length, 0), doneExercises: new Set(done.map((l) => l.exercise_id)).size };
}

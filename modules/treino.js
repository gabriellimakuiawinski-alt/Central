// Treino: exercícios (com fotos da biblioteca), treinos por dia da semana, registro de séries, evolução da carga e importação do Hevy.
import { C, M, rows, ins, upd, del, put, drop, today, weekday, WEEK, WEEK_FULL, num, nn, e, head, tabs, empty, lineChart, autoHabit, SVG, dayLabel } from './ctx.js';
import { norm, parseHevy, planImport } from './hevy.js';

const MUSCLES = ['Peito', 'Costas', 'Ombros', 'Trapézio', 'Bíceps', 'Tríceps', 'Antebraço', 'Pernas', 'Glúteos', 'Panturrilha', 'Abdômen', 'Cardio', 'Corpo todo'];
const EQUIP = ['Peso do corpo', 'Halter', 'Barra', 'Barra W', 'Máquina', 'Polia', 'Elástico', 'Kettlebell', 'Bola suíça', 'Bola medicinal', 'Rolo de espuma', 'Esteira/bike', 'Outro'];
const TIPOS = ['Força', 'Alongamento', 'Cardio', 'Pliometria', 'Powerlifting', 'Levantamento olímpico', 'Strongman'];
// Fotos: free-exercise-db (domínio público). Duas fotos por exercício: 0.jpg (início) e 1.jpg (fim).
const IMG = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';
const img = (id, n = 0, cls = 'ex-th') => `<img class="${cls}" src="${e(IMG + encodeURIComponent(id) + '/' + n + '.jpg')}" alt="" ${cls === 'ex-pic' ? '' : 'loading="lazy" '} decoding="async" referrerpolicy="no-referrer">`;
// foto que não carrega some, sem deixar ícone quebrado (não dá para usar onerror inline por causa da CSP)
document.addEventListener('error', (ev) => { const t = ev.target; if (t?.classList?.contains('ex-th') || t?.classList?.contains('ex-pic')) t.classList.add('bad'); }, true);

const T = { tab: 'hoje', fMuscle: '', fEquip: '', q: '', evoEx: '', day: null, lq: '', lg: '', le: '', lt: '', lshow: 40 };
const exOf = (id) => M.exercises.find((x) => x.id === id);
const itemsOf = (wid) => M.workoutItems.filter((i) => i.workout_id === wid).sort((a, b) => a.position - b.position);
const todayWorkouts = () => M.workouts.filter((w) => (w.weekdays || []).includes(weekday()));

// Biblioteca em português (carrega só quando precisa: é um arquivo grande)
let LIB = null;
async function lib() {
  if (LIB) return LIB;
  const m = await import('./catalogo.js');
  const cat = m.CAT.slice().sort((a, b) => a[1].localeCompare(b[1], 'pt'));
  LIB = { CAT: cat, PASSOS: m.PASSOS, byId: new Map(cat.map((r) => [r[0], r])), idx: cat.map((r) => norm([r[1], r[2], r[3].join(' '), r[5], r[7]].join(' '))) };
  return LIB;
}

export const mod = {
  id: 'treino', name: 'Treino', group: 'Núcleo', desc: 'Exercícios com foto, treinos do dia e evolução da carga',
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
    if (T.tab === 'biblioteca') body = vLibrary();
    else if (!M.exercises.length) body = `<div class="card stack"><p style="margin:0">Você ainda não tem exercícios.</p><button class="btn primary" data-action="tr-go-lib">Abrir a biblioteca (mais de 800 exercícios com foto)</button><button class="btn" data-action="tr-hevy">Importar treinos do Hevy</button><button class="btn" data-action="tr-new-ex">Cadastrar um exercício</button></div>`;
    else if (T.tab === 'treinos') body = vWorkouts();
    else if (T.tab === 'catalogo') body = vCatalog();
    else if (T.tab === 'evolucao') body = vEvolution();
    else body = vToday();
    return head('Treino', right) + tabs(T.tab, [['hoje', 'Hoje'], ['treinos', 'Treinos'], ['catalogo', 'Exercícios'], ['biblioteca', 'Biblioteca'], ['evolucao', 'Evolução']], 'tr-tab') + `<div class="mod-body">${body}</div>`;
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
        <div class="tr-top">${ex.catalog_id ? `<button type="button" class="tr-thumb" data-action="tr-info" data-id="${ex.id}" aria-label="Ver fotos de ${e(ex.name)}">${img(ex.catalog_id)}</button>` : ''}
          <div class="tr-hn"><b>${e(ex.name)}</b> <span class="muted small">${it.sets}×${e(it.reps)}</span></div>${ex.video_url ? `<a class="small" target="_blank" rel="noopener noreferrer" href="${e(C.safeUrl(ex.video_url))}">vídeo</a>` : ''}</div>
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
    <button class="btn primary" data-action="tr-new-ex">+ Exercício</button><button class="btn" data-action="tr-hevy">Importar do Hevy</button></div>
  <div class="stack">${list.map((x) => `<div class="card item">${x.catalog_id ? `<button type="button" class="tr-thumb" data-action="tr-info" data-id="${x.id}" aria-label="Ver fotos de ${e(x.name)}">${img(x.catalog_id)}</button>` : ''}<div class="grow"><div class="t">${e(x.name)}</div><div class="small muted">${e(x.muscle)}${x.equipment ? ' · ' + e(x.equipment) : ''}${x.notes ? ' · ' + e(x.notes) : ''}</div></div><button class="btn sm" data-action="tr-edit-ex" data-id="${x.id}">Editar</button></div>`).join('') || empty('Nada encontrado.')}</div>`;
}

// ---------- biblioteca ----------
function libFiltered() {
  const words = norm(T.lq).split(' ').filter(Boolean);
  return LIB.CAT.filter((r, i) => (!T.lg || r[2] === T.lg) && (!T.le || r[5] === T.le) && (!T.lt || r[7] === T.lt) && words.every((w) => LIB.idx[i].includes(w)));
}
function libRows() {
  const all = libFiltered(), mine = new Set(M.exercises.map((x) => x.catalog_id).filter(Boolean)), part = all.slice(0, T.lshow);
  return `<div class="small muted" style="margin:2px 2px 8px">${all.length} exercício${all.length === 1 ? '' : 's'}</div>
    <div class="stack">${part.map((r) => `<div class="card lib-row" data-action="tr-lib-open" data-id="${e(r[0])}">${r[8] ? img(r[0]) : '<span class="ex-th"></span>'}
      <div class="grow"><div class="t">${e(r[1])}</div><div class="small muted">${e(r[3][0] || r[2])} · ${e(r[5])}</div></div>
      ${mine.has(r[0]) ? '<span class="badge">Adicionado</span>' : `<button class="btn sm" data-action="tr-lib-add" data-id="${e(r[0])}">Adicionar</button>`}</div>`).join('')}</div>
    ${all.length > part.length ? '<button class="btn block" data-action="tr-lib-more" style="margin-top:10px">Mostrar mais</button>' : ''}${all.length ? '' : empty('Nada encontrado. Tente outra palavra, como “supino”, “polia” ou “ombro”.')}`;
}
function vLibrary() {
  if (!LIB) { lib().then(() => { if (T.tab === 'biblioteca') C.route(); }).catch(() => {}); return empty('Carregando a biblioteca…'); }
  return `<div class="row" style="flex-wrap:wrap;gap:8px;margin-bottom:12px">
    <input type="search" placeholder="Buscar na biblioteca (ex.: supino, polia, ombro)" value="${e(T.lq)}" data-action-input="tr-lib-q" style="flex:1 1 100%" aria-label="Buscar na biblioteca">
    <div class="lib-filters"><select data-action-change="tr-lg" aria-label="Grupo muscular"><option value="">Grupo</option>${MUSCLES.map((m) => `<option ${T.lg === m ? 'selected' : ''}>${m}</option>`).join('')}</select>
    <select data-action-change="tr-le" aria-label="Equipamento"><option value="">Equipamento</option>${EQUIP.map((m) => `<option ${T.le === m ? 'selected' : ''}>${m}</option>`).join('')}</select>
    <select data-action-change="tr-lt" aria-label="Tipo"><option value="">Tipo</option>${TIPOS.map((m) => `<option ${T.lt === m ? 'selected' : ''}>${m}</option>`).join('')}</select></div></div>
  <div id="lib-list">${libRows()}</div>
  <p class="small muted" style="margin-top:14px">Fotos e lista de exercícios: free-exercise-db (domínio público). Nomes e textos em português feitos para a Central.</p>`;
}
// janela com fotos, músculos e passo a passo. r = linha da biblioteca; ex = exercício seu (se já existe)
function detailHTML(r, ex) {
  const [id, , grupo, prim, sec, equip, nivel, cat, ni] = r;
  const steps = LIB.PASSOS[id];
  return `<div class="stack">
    ${ni ? `<div class="ex-pics">${img(id, 0, 'ex-pic')}${ni > 1 ? img(id, 1, 'ex-pic') : ''}</div>` : ''}
    <div class="row" style="flex-wrap:wrap;gap:6px"><span class="badge">${e(grupo)}</span><span class="badge">${e(equip)}</span><span class="badge">${e(nivel)}</span><span class="badge">${e(cat)}</span></div>
    <div class="small"><b>Músculos principais:</b> ${prim.length ? e(prim.join(', ')) : '—'}</div>
    ${sec.length ? `<div class="small"><b>Músculos auxiliares:</b> ${e(sec.join(', '))}</div>` : ''}
    ${steps ? `<div><div class="small muted" style="margin-bottom:4px">Como fazer</div><ol class="ex-steps">${steps.map((s) => `<li>${e(s)}</li>`).join('')}</ol></div>` : ''}
    ${ex?.notes ? `<div class="small"><b>Suas observações:</b> ${e(ex.notes)}</div>` : ''}
    ${ex ? `<button class="btn" data-action="tr-edit-ex" data-id="${ex.id}">Editar exercício</button>` : `<button class="btn primary" data-action="tr-lib-add" data-id="${e(id)}" data-close="1">Adicionar aos meus exercícios</button>`}</div>`;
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
  return `<form data-form="tr-ex" class="stack"><input type="hidden" name="id" value="${e(x.id || '')}"><input type="hidden" name="catalog_id" value="${e(x.catalog_id || '')}">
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
    <div class="stack">${items.map((it, k) => { const ex = exOf(it.exercise_id); return `<div class="tr-item">${ex?.catalog_id ? img(ex.catalog_id, 0, 'ex-th sm') : ''}<span>${e(ex?.name || '?')}</span>
      <input name="sets_${it.id}" inputmode="numeric" value="${it.sets}" aria-label="Séries" title="Séries"> × <input name="reps_${it.id}" value="${e(it.reps)}" aria-label="Repetições" title="Repetições">
      <button type="button" class="iconbtn sm" data-action="tr-move" data-id="${it.id}" data-d="-1" ${k ? '' : 'disabled'} aria-label="Subir">↑</button><button type="button" class="iconbtn sm" data-action="tr-rm-item" data-id="${it.id}" aria-label="Remover">✕</button></div>`; }).join('') || '<div class="muted small">Salve o treino e depois adicione exercícios.</div>'}</div>
    ${w.id ? `<div class="row"><select name="add_ex" data-action-change="tr-add" style="flex:1" aria-label="Adicionar exercício"><option value="">+ adicionar exercício…</option>${[...new Set(M.exercises.map((x) => x.muscle))].map((m) => `<optgroup label="${e(m)}">${M.exercises.filter((x) => x.muscle === m).map((x) => `<option value="${x.id}">${e(x.name)}</option>`).join('')}</optgroup>`).join('')}</select></div>
    <button type="button" class="btn" data-action="tr-go-lib">Não achou? Procurar na biblioteca</button>` : ''}
    <div class="row"><button class="btn primary">Salvar</button>${w.id ? `<button type="button" class="btn danger" data-action="tr-del-workout" data-id="${w.id}">Excluir treino</button>` : ''}</div></form>`;
}

// ---------- importar do Hevy ----------
let HV = null; // { parsed, plan } do arquivo escolhido
const fmtDay = (d) => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4);
function hevyModal() {
  HV = null;
  C.openModal('Importar treinos do Hevy', `<div class="stack">
    <p class="small muted" style="margin:0">No Hevy: <b>Perfil → Configurações → Exportar e importar dados → Exportar → Exportar treinos</b>. Depois escolha aqui o arquivo .csv que o app gerou. Nada sai do seu aparelho além do que já vai para o seu banco.</p>
    <label class="btn" style="text-align:center;cursor:pointer">Escolher o arquivo .csv<input type="file" accept=".csv,text/csv" data-action-change="tr-hevy-file" hidden></label>
    <div id="hv-out"></div></div>`);
}
function hevyPreview(plan) {
  const s = plan.stats;
  return `<form data-form="tr-hevy-go" class="stack">
    <div class="card stack" style="background:var(--fill)">
      <div><b>${s.sessions}</b> treinos · <b>${s.sets}</b> séries · de ${fmtDay(s.from)} a ${fmtDay(s.to)}</div>
      <div class="small">Exercícios: <b>${s.existing}</b> já existem, <b>${s.create}</b> serão criados${s.create ? ` (${s.withPhoto} com foto da biblioteca${s.noPhoto.length ? `, ${s.noPhoto.length} sem foto` : ''})` : ''}.</div>
      ${s.noPhoto.length ? `<div class="small muted">Sem foto: ${e(s.noPhoto.join(', '))}</div>` : ''}
      <div class="small muted">Séries que já estão na Central (mesmo exercício, dia e número da série) são puladas, então dá para importar de novo sem duplicar. Carga 0 kg entra como vazia.</div></div>
    ${plan.workouts.length ? `<div><div class="small muted" style="margin-bottom:6px">Criar também estes treinos (o modelo usa a vez mais completa em que você o fez):</div>
      ${plan.workouts.map((w, i) => `<label class="hv-ck"><input type="checkbox" name="wk${i}" ${w.recent && !w.exists ? 'checked' : ''} ${w.exists ? 'disabled' : ''}><span>${e(w.title)} <em class="muted small">· ${w.count}× · último em ${fmtDay(w.last)}${w.weekdays.length ? ' · ' + WEEK_FULL[w.weekdays[0]] : ''}${w.exists ? ' · já existe' : ''}</em></span></label>`).join('')}</div>` : ''}
    <button class="btn primary">Importar</button></form>`;
}
async function runHevyImport(d) {
  const { parsed, plan } = HV;
  const idOf = new Map();
  const toCreate = [];
  for (const [nm, r] of plan.resolved) {
    if (r.ex) { idOf.set(nm, r.ex.id); if (r.link) put(M.exercises, await upd('exercises', r.ex.id, { catalog_id: r.link })); }
    else toCreate.push([nm, r.create]);
  }
  if (toCreate.length) {
    const made = await ins('exercises', toCreate.map(([, c]) => c));
    const byName = new Map(made.map((x) => [x.name, x]));
    for (const [nm, c] of toCreate) { const row = byName.get(c.name); if (row) { idOf.set(nm, row.id); put(M.exercises, row); } }
  }
  const wid = new Map();
  let nWorkouts = 0;
  for (const [i, w] of plan.workouts.entries()) {
    if (!d['wk' + i] || w.exists) continue;
    const row = await ins('workouts', { name: w.title.slice(0, 80), weekdays: w.weekdays });
    wid.set(norm(w.title), row.id); nWorkouts++;
    const items = w.items.filter((x) => idOf.has(x.name)).map((x, k) => ({ workout_id: row.id, exercise_id: idOf.get(x.name), sets: x.sets, reps: String(x.reps).slice(0, 20), position: k }));
    if (items.length) await ins('workout_items', items);
  }
  const have = new Set(M.workoutLogs.map((l) => `${l.exercise_id}|${l.done_on}|${l.set_no}`));
  const out = [];
  for (const s of parsed.sessions) for (const ex of s.exercises) {
    const exercise_id = idOf.get(ex.name); if (!exercise_id) continue;
    for (const st of ex.sets) {
      const k = `${exercise_id}|${s.day}|${st.n}`;
      if (have.has(k)) continue;
      have.add(k);
      out.push({ exercise_id, workout_id: wid.get(norm(s.title)) || null, done_on: s.day, set_no: st.n, weight_kg: st.w, reps: st.r });
    }
  }
  for (let i = 0; i < out.length; i += 400) await ins('workout_logs', out.slice(i, i + 400));
  await mod.load(); // recarrega já na ordem certa (mais recente primeiro)
  return { sets: out.length, skipped: plan.stats.sets - out.length, created: toCreate.length, workouts: nWorkouts };
}

export const actions = {
  'tr-tab': async (el) => { T.tab = el.dataset.t; if (T.tab === 'biblioteca') await lib(); C.route(); },
  'tr-go-lib': async () => { await lib(); T.tab = 'biblioteca'; C.closeModal(); C.route(); },
  'tr-lib-more': () => { T.lshow += 40; const box = document.getElementById('lib-list'); if (box) box.innerHTML = libRows(); },
  'tr-lib-open': async (el) => {
    await lib();
    const r = LIB.byId.get(el.dataset.id); if (!r) return;
    C.openModal(r[1], detailHTML(r, M.exercises.find((x) => x.catalog_id === r[0])));
  },
  'tr-lib-add': (el) => C.guard(async () => {
    await lib();
    const r = LIB.byId.get(el.dataset.id); if (!r) return;
    if (M.exercises.some((x) => x.catalog_id === r[0])) { C.toast('Esse exercício já está na sua lista'); return; }
    const row = await ins('exercises', { name: r[1], muscle: r[2], equipment: r[5], catalog_id: r[0] });
    put(M.exercises, row); M.exercises.sort((a, b) => a.name.localeCompare(b.name));
    if (el.dataset.close) C.closeModal();
    C.toast('Adicionado: ' + r[1]);
    const box = document.getElementById('lib-list');
    if (box && T.tab === 'biblioteca') box.innerHTML = libRows(); else C.route();
  }),
  'tr-info': async (el) => {
    const ex = exOf(el.dataset.id); if (!ex) return;
    if (!ex.catalog_id) return C.openModal(ex.name, formEx(ex));
    await lib();
    const r = LIB.byId.get(ex.catalog_id);
    if (!r) return C.openModal(ex.name, formEx(ex));
    C.openModal(ex.name, detailHTML(r, ex));
  },
  'tr-hevy': () => hevyModal(),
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
  if (k === 'tr-lg') { T.lg = el.value; T.lshow = 40; C.route(); return true; }
  if (k === 'tr-le') { T.le = el.value; T.lshow = 40; C.route(); return true; }
  if (k === 'tr-lt') { T.lt = el.value; T.lshow = 40; C.route(); return true; }
  if (k === 'tr-evo') { T.evoEx = el.value; C.route(); return true; }
  if (k === 'tr-add') { if (el.value) el.form.requestSubmit(); return true; }
  if (k === 'tr-extra') { T.extra = el.value || null; C.route(); return true; }
  if (k === 'tr-hevy-file') {
    const f = el.files?.[0]; el.value = '';
    if (!f) return true;
    C.guard(async () => {
      const out = document.getElementById('hv-out');
      if (out) out.innerHTML = '<div class="muted small">Lendo o arquivo…</div>';
      try {
        const parsed = parseHevy(await f.text());
        const { CAT } = await lib();
        const plan = planImport(parsed, { exercises: M.exercises, workouts: M.workouts, cat: CAT, today: today() });
        HV = { parsed, plan };
        if (out) out.innerHTML = hevyPreview(plan);
      } catch (err) {
        HV = null;
        if (out) out.innerHTML = `<div class="card" style="background:var(--fill)"><b>Não consegui ler o arquivo.</b><div class="small muted">${e(err.message || String(err))}</div></div>`;
      }
    });
    return true;
  }
  return false;
}
// busca na biblioteca enquanto digita, sem perder o foco do campo
export function onInput(el) {
  if (el.dataset.actionInput !== 'tr-lib-q') return false;
  T.lq = el.value; T.lshow = 40;
  const box = document.getElementById('lib-list');
  if (box && LIB) box.innerHTML = libRows();
  return true;
}
export const forms = {
  'tr-ex': async (f, d) => {
    const obj = { name: d.name.trim(), muscle: d.muscle, equipment: d.equipment || null, video_url: nn(d.video_url), notes: nn(d.notes) };
    if (d.catalog_id) obj.catalog_id = d.catalog_id;
    const row = d.id ? await upd('exercises', d.id, obj) : await ins('exercises', obj);
    put(M.exercises, row); M.exercises.sort((a, b) => a.name.localeCompare(b.name));
    C.closeModal(); C.toast('Exercício salvo'); C.route();
  },
  'tr-hevy-go': async (f, d) => {
    if (!HV) throw new Error('Escolha o arquivo primeiro.');
    C.toast('Importando… pode levar alguns segundos');
    const r = await runHevyImport(d);
    HV = null; C.closeModal(); C.route();
    C.toast(`Importado: ${r.sets} séries${r.skipped ? ` (${r.skipped} já existiam)` : ''}, ${r.created} exercícios novos${r.workouts ? `, ${r.workouts} treinos` : ''}`);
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

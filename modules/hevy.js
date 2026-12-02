// Importação do CSV de treinos exportado pelo Hevy (Perfil > Configurações > Exportar e importar dados > Exportar treinos).
// Só lógica (ler o arquivo, casar exercícios, montar o plano); quem grava no banco é o modules/treino.js.

export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

// Nome em português que o Hevy usa → id do exercício na biblioteca (para mostrar a foto certa).
const ALIAS_LIST = [
  ['Agachamento Hack (Máquina)', 'Hack_Squat'],
  ['Elevação Pélvica (Máquina)', 'Barbell_Hip_Thrust'],
  ['Cadeira Flexora (Máquina)', 'Seated_Leg_Curl'],
  ['Cadeira Extensora (Máquina)', 'Leg_Extensions'],
  ['Panturrilha em Pé (Barra)', 'Standing_Barbell_Calf_Raise'],
  ['Levantamento Terra Romeno (Barra)', 'Romanian_Deadlift'],
  ['Desenvolvimento de Ombros Sentado (Máquina)', 'Machine_Shoulder_Military_Press'],
  ['Elevação Lateral (Cabo)', 'Standing_Low-Pulley_Deltoid_Raise'],
  ['Crucifixo Invertido (Máquina)', 'Reverse_Machine_Flyes'],
  ['Encolhimento (Máquina)', 'Leverage_Shrug'],
  ['Face Pull', 'Face_Pull'],
  ['Supino Inclinado (Halter)', 'Incline_Dumbbell_Press'],
  ['Supino Sentado (Máquina)', 'Leverage_Chest_Press'],
  ['Supino Reto (Barra)', 'Barbell_Bench_Press_-_Medium_Grip'],
  ['Supino Declinado (Máquina)', 'Leverage_Decline_Chest_Press'],
  ['Crucifixo (Máquina)', 'Butterfly'],
  ['Voador (Pec Deck)', 'Butterfly'],
  ['Crossover na Polia', 'Cable_Crossover'],
  ['Barra Fixa Assistida (Máquina)', 'Pullups'],
  ['Remada Iso-Lateral (Máquina)', 'Leverage_Iso_Row'],
  ['Puxada Alta (Cabo)', 'Wide-Grip_Lat_Pulldown'],
  ['Remada Sentada com Pegada Aberta (Cabo)', 'Seated_Cable_Rows'],
  ['Rosca Direta (Cabo)', 'Standing_Biceps_Cable_Curl'],
  ['Extensão de Tríceps Acima da Cabeça (Cabo)', 'Cable_Rope_Overhead_Triceps_Extension'],
  ['Tríceps na Polia com Corda', 'Triceps_Pushdown_-_Rope_Attachment'],
  ['Tríceps Pulley', 'Triceps_Pushdown'],
  ['Triceps Testa Polia', 'Cable_Lying_Triceps_Extension'],
];
export const ALIAS = Object.fromEntries(ALIAS_LIST.map(([n, id]) => [norm(n), id]));

const MES = { jan: 1, fev: 2, feb: 2, mar: 3, abr: 4, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, set: 9, sep: 9, out: 10, oct: 10, nov: 11, dez: 12, dec: 12 };
const p2 = (n) => String(n).padStart(2, '0');
// "30 nov 2026, 07:18" (ou 2026-11-30 / 30/11/2026) → "2026-11-30"
export function parseDay(s) {
  const t = norm(s);
  let m = t.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(?:de\s+)?(\d{4})/);
  if (m && MES[m[2]]) return `${m[3]}-${p2(MES[m[2]])}-${p2(m[1])}`;
  m = t.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${p2(m[2])}-${p2(m[1])}`;
  return null;
}
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);

// Leitor de CSV (aspas, aspas duplas, quebra de linha dentro do campo).
export function parseCSV(text) {
  const out = []; let row = [], cur = '', q = false;
  const s = String(text).replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.length > 1 || row[0] !== '') out.push(row); row = []; }
    else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); out.push(row); }
  return out;
}

const toNum = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return String(v ?? '').trim() === '' || !Number.isFinite(n) ? null : n; };

// Lê o CSV do Hevy e agrupa em treinos (um por título + horário de início).
export function parseHevy(text) {
  const table = parseCSV(text);
  if (table.length < 2) throw new Error('O arquivo está vazio.');
  const H = table[0].map((h) => norm(h));
  const col = (n) => H.indexOf(n);
  const need = ['title', 'start_time', 'exercise_title', 'set_index', 'weight_kg', 'reps'];
  if (need.some((n) => col(n) < 0)) throw new Error('Este arquivo não parece ser a exportação de treinos do Hevy (use Exportar treinos, não Exportar medidas).');
  const get = (r, n) => (col(n) < 0 ? '' : r[col(n)] ?? '');
  const map = new Map(); let skipped = 0;
  for (const r of table.slice(1)) {
    const title = String(get(r, 'title')).trim(), name = String(get(r, 'exercise_title')).trim();
    const day = parseDay(get(r, 'start_time'));
    if (!name || !day) { skipped++; continue; }
    let w = toNum(get(r, 'weight_kg')), reps = toNum(get(r, 'reps'));
    if (w === 0) w = null; // 0 kg no Hevy quase sempre é "não preenchi"
    if (w == null && reps == null) { skipped++; continue; }
    if (w != null) w = Math.min(1000, Math.max(0, w));
    if (reps != null) reps = Math.min(500, Math.max(0, Math.round(reps)));
    const key = title + '|' + get(r, 'start_time');
    if (!map.has(key)) map.set(key, { key, title: title || 'Treino', day, start: String(get(r, 'start_time')), exercises: new Map() });
    const s = map.get(key);
    if (!s.exercises.has(name)) s.exercises.set(name, { name, sets: [] });
    const idx = toNum(get(r, 'set_index'));
    const ex = s.exercises.get(name);
    ex.sets.push({ n: idx == null ? ex.sets.length + 1 : Math.min(50, Math.max(1, Math.round(idx) + 1)), w, r: reps });
  }
  const sessions = [...map.values()].map((s) => ({ ...s, exercises: [...s.exercises.values()].map((x) => ({ ...x, sets: x.sets.sort((a, b) => a.n - b.n) })) }))
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
  if (!sessions.length) throw new Error('Não encontrei nenhum treino com séries nesse arquivo.');
  return { sessions, skipped };
}

const RULES = [
  [/crucifixo invertido|elevacao posterior|face pull|desenvolvimento|elevacao lateral|elevacao frontal|ombro|arnold/, 'Ombros'],
  [/encolhimento|trapezio/, 'Trapézio'],
  [/triceps|mergulho|paralelas/, 'Tríceps'],
  [/rosca|biceps/, 'Bíceps'],
  [/antebraco|punho/, 'Antebraço'],
  [/supino|crucifixo|crossover|voador|peck|peitoral|flexao/, 'Peito'],
  [/romeno|stiff|levantamento terra/, 'Pernas'],
  [/puxada|remada|barra fixa|pulldown|serrote|pullover|costas|dorsal/, 'Costas'],
  [/elevacao pelvica|hip thrust|gluteo|coice|abdutora/, 'Glúteos'],
  [/panturrilha|gemeos/, 'Panturrilha'],
  [/agachamento|leg press|extensora|flexora|afundo|passada|adutora|cadeira|perna/, 'Pernas'],
  [/abdominal|prancha|crunch|abdomen/, 'Abdômen'],
  [/esteira|bicicleta|corda|eliptico|corrida|caminhada|cardio/, 'Cardio'],
];
export const guessMuscle = (name) => { const n = norm(name); for (const [re, g] of RULES) if (re.test(n)) return g; return 'Corpo todo'; };
export function guessEquip(name) {
  const n = norm(name), m = n.match(/\(([^)]+)\)/), p = m ? m[1] : n;
  if (/maquina|smith/.test(p)) return 'Máquina';
  if (/barra/.test(p)) return 'Barra';
  if (/halter/.test(p)) return 'Halter';
  if (/cabo|polia|corda/.test(p)) return 'Polia';
  if (/peso (do )?corpo|corporal/.test(p)) return 'Peso do corpo';
  if (/elastic/.test(p)) return 'Elástico';
  if (/kettlebell/.test(p)) return 'Kettlebell';
  return 'Outro';
}
const DIA = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };
const weekdaysOf = (title) => { const m = norm(title).match(/^(domingo|segunda|terca|quarta|quinta|sexta|sabado)/); return m ? [DIA[m[1]]] : []; };
const modeOf = (arr) => {
  const c = new Map(); for (const v of arr) if (v != null) c.set(v, (c.get(v) || 0) + 1);
  let best = null, n = 0; for (const [v, k] of c) if (k > n || (k === n && v > best)) { best = v; n = k; }
  return best;
};

// Junta tudo: para cada exercício do arquivo, o que já existe, o que será criado (com foto da biblioteca, se achar) e os treinos-modelo.
// cat = linhas da biblioteca [id, nome, grupo, …, equipamento, …]; today = "AAAA-MM-DD".
export function planImport(parsed, { exercises, workouts, cat, today }) {
  const byNorm = new Map(exercises.map((x) => [norm(x.name), x]));
  const catById = new Map(cat.map((r) => [r[0], r]));
  const catByNorm = new Map(cat.map((r) => [norm(r[1]), r]));
  const names = [...new Set(parsed.sessions.flatMap((s) => s.exercises.map((x) => x.name)))];
  const resolved = new Map();
  for (const nm of names) {
    const k = norm(nm), row = catById.get(ALIAS[k]) || catByNorm.get(k) || null;
    // 1) mesmo nome; 2) mesmo nome sem o "(equipamento)", se o equipamento do exercício que você já tem combina
    let ex = byNorm.get(k);
    if (!ex && /\(/.test(nm)) {
      const c = byNorm.get(norm(nm.replace(/\s*\([^)]*\)\s*/g, ' ')));
      if (c && (!c.equipment || c.equipment === guessEquip(nm))) ex = c;
    }
    if (ex) resolved.set(nm, { ex, link: !ex.catalog_id && row ? row[0] : null });
    else resolved.set(nm, { create: { name: nm.slice(0, 120), muscle: row ? row[2] : guessMuscle(nm), equipment: guessEquip(nm) !== 'Outro' || !row ? guessEquip(nm) : row[5], catalog_id: row ? row[0] : null } });
  }
  const created = [...resolved.values()].filter((r) => r.create);
  const days = parsed.sessions.map((s) => s.day).sort();
  const stats = {
    sessions: parsed.sessions.length, sets: parsed.sessions.reduce((a, s) => a + s.exercises.reduce((b, x) => b + x.sets.length, 0), 0),
    from: days[0], to: days[days.length - 1], existing: names.length - created.length, create: created.length,
    withPhoto: created.filter((r) => r.create.catalog_id).length,
    noPhoto: [...resolved].filter(([, r]) => r.create && !r.create.catalog_id).map(([n]) => n),
  };
  const have = new Set(workouts.map((w) => norm(w.name)));
  const byTitle = new Map();
  for (const s of parsed.sessions) { // sessões já vêm da mais nova para a mais antiga
    const k = norm(s.title);
    if (!byTitle.has(k)) byTitle.set(k, { title: s.title, count: 0, last: s, best: s });
    const t = byTitle.get(k);
    t.count++;
    if (s.exercises.length > t.best.exercises.length) t.best = s; // modelo = a sessão mais completa (a mais recente, se empatar)
  }
  const tpl = [...byTitle.values()].map((t) => ({
    title: t.title, count: t.count, last: t.last.day, weekdays: weekdaysOf(t.title), exists: have.has(norm(t.title)),
    recent: daysBetween(t.last.day, today) <= 35,
    items: t.best.exercises.map((x) => { const r = modeOf(x.sets.map((z) => z.r)); return { name: x.name, sets: Math.min(20, Math.max(1, x.sets.length)), reps: String(r == null || r > 60 ? 10 : r) }; }),
  }));
  return { resolved, stats, workouts: tpl };
}

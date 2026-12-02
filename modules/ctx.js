// Contexto compartilhado pelos módulos do app pessoal (treino, tempo, escola…).
// O app.js preenche C com os utilitários dele (sb, esc, toast, modais…) no init.
export const C = {};
// Dados carregados de cada módulo (M.exercises, M.notes…)
export const M = {};

export const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => ymd(new Date());
export const addDays = (s, n) => { const d = new Date(String(s).slice(0, 10) + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d); };
export const weekday = (s = today()) => new Date(String(s).slice(0, 10) + 'T12:00:00').getDay(); // 0 = domingo
export const WEEK = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const WEEK_FULL = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export const num = (v) => Number(String(v ?? '').replace(',', '.')) || 0;
export const nn = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());
export const sum = (arr, f) => arr.reduce((a, x) => a + Number(f(x) || 0), 0);
export const e = (s) => C.esc(s);

// Consulta simples: todas as linhas da tabela (RLS já limita ao dono).
export async function rows(table, order = 'created_at', asc = false, limit = 5000) {
  const r = await C.sb.from(table).select('*').order(order, { ascending: asc }).limit(limit);
  if (r.error) throw r.error;
  return r.data || [];
}
export async function ins(table, obj) {
  const r = await C.sb.from(table).insert(obj).select();
  if (r.error) throw r.error;
  return Array.isArray(obj) ? r.data : r.data[0];
}
export async function upd(table, id, obj) {
  const r = await C.sb.from(table).update(obj).eq('id', id).select().single();
  if (r.error) throw r.error;
  return r.data;
}
export async function del(table, id) {
  const r = await C.sb.from(table).delete().eq('id', id);
  if (r.error) throw r.error;
}
// Troca/insere a linha no array local sem recarregar tudo.
export function put(arr, row) {
  const i = arr.findIndex((x) => x.id === row.id);
  if (i >= 0) arr[i] = row; else arr.unshift(row);
  return row;
}
export const drop = (arr, id) => { const i = arr.findIndex((x) => x.id === id); if (i >= 0) arr.splice(i, 1); };

// Chamada a uma Edge Function com a mensagem de erro amigável que ela devolve.
export async function fn(name, body = {}) {
  const { data, error } = await C.sb.functions.invoke(name, { body });
  if (error) {
    let m = error.message;
    try { m = (await error.context.json()).error || m; } catch { /* sem corpo */ }
    throw new Error(m);
  }
  return data;
}

export async function saveSettings(patch) {
  const r = await C.sb.from('app_settings').upsert({ user_id: C.userId(), ...patch }, { onConflict: 'user_id' }).select().single();
  if (r.error) throw r.error;
  C.setSettings(r.data);
  return r.data;
}

// Cabeçalho padrão das telas dos módulos
export const head = (title, right = '', back = '#/m') =>
  `<div class="page-h"><div><a class="small" href="${back}">← ${back === '#/m' ? 'Módulos' : 'Voltar'}</a><h1>${title}</h1></div>${right ? `<div class="row">${right}</div>` : ''}</div>`;
export const tabs = (cur, list, action) => `<div class="tabs mod-tabs">${list.map(([k, n]) => `<button class="tab ${cur === k ? 'on' : ''}" data-action="${action}" data-t="${k}">${n}</button>`).join('')}</div>`;
export const empty = (t) => `<div class="empty">${t}</div>`;
export const dayLabel = (d) => {
  const t = today();
  if (d === t) return 'hoje';
  if (d === addDays(t, 1)) return 'amanhã';
  if (d === addDays(t, -1)) return 'ontem';
  return C.fmtDate(d);
};
export function dueBadge(d) {
  if (!d) return '';
  const t = today();
  if (d < t) return `<span class="badge bad">atrasado · ${C.fmtDate(d)}</span>`;
  if (d === t) return '<span class="badge mid">hoje</span>';
  return `<span class="badge">${dayLabel(d)}</span>`;
}

// Gráfico de linha simples em SVG (sem bibliotecas). pts = [{x: rótulo, y: número}]
export function lineChart(pts, unit = '') {
  if (pts.length < 2) return empty('Registre pelo menos dois dias para ver o gráfico.');
  const W = 640, H = 220, L = 40, R = 14, T = 16, B = 28;
  const ys = pts.map((p) => p.y), min = Math.min(...ys), max = Math.max(...ys), span = max - min || 1;
  const X = (i) => L + (i * (W - L - R)) / (pts.length - 1), Y = (v) => T + (H - T - B) * (1 - (v - min) / span);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
  const step = Math.max(1, Math.ceil(pts.length / 6));
  return `<svg class="mchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico de evolução">
    ${[min, (min + max) / 2, max].map((v) => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--track)"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end" class="ax">${+v.toFixed(1)}${unit}</text>`).join('')}
    <path d="${d}" fill="none" style="stroke:var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    ${pts.map((p, i) => `<circle cx="${X(i)}" cy="${Y(p.y)}" r="3.5" style="fill:var(--accent)"><title>${e(p.x)}: ${p.y}${unit}</title></circle>`).join('')}
    ${pts.map((p, i) => (i % step === 0 || i === pts.length - 1 ? `<text x="${X(i)}" y="${H - 8}" text-anchor="middle" class="ax">${e(p.x)}</text>` : '')).join('')}
  </svg>`;
}

// Cria (ou atualiza) um lembrete ligado a outro módulo. Usa a tabela reminders da Central.
export async function upsertReminder(id, { title, due_on, remind_at = null, source }) {
  const obj = { title: String(title).slice(0, 200), due_on, remind_at, source, pushed_at: null };
  if (id) {
    const r = await C.sb.from('reminders').update(obj).eq('id', id).select().maybeSingle();
    if (!r.error && r.data) { C.reminderChanged(r.data); return r.data; }
  }
  const row = await ins('reminders', obj);
  C.reminderChanged(row);
  return row;
}
// Horário local (fuso do app) virando timestamptz: "2026-12-02" + 18 → ISO
export function localAt(day, hour = 9, minute = 0) {
  const d = new Date(`${day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`);
  return d.toISOString();
}

// Marca automaticamente um hábito "auto" (treino, foco, escola) no dia de hoje.
export async function autoHabit(kind) {
  const h = (M.habits || []).filter((x) => x.auto === kind && !x.archived);
  for (const x of h) {
    if ((M.habitLogs || []).some((l) => l.habit_id === x.id && l.day === today())) continue;
    try { const row = await ins('habit_logs', { habit_id: x.id, day: today() }); M.habitLogs.unshift(row); } catch { /* já marcado */ }
  }
}

export const SVG = (p) => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;

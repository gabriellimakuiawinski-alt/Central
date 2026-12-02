// Tempo: previsão do dia e da semana pela Open-Meteo (gratuita, sem chave), chamada direto do navegador.
import { C, e, head, empty, saveSettings, SVG, WEEK } from './ctx.js';

const W = { data: null, at: 0, loading: false, error: null, results: null };
// Códigos WMO → texto e ícone
const CODES = [
  [[0], 'Céu limpo', 'sun'], [[1], 'Poucas nuvens', 'sun'], [[2], 'Parcialmente nublado', 'cloudsun'], [[3], 'Nublado', 'cloud'],
  [[45, 48], 'Neblina', 'fog'], [[51, 53, 55, 56, 57], 'Garoa', 'rain'], [[61, 63, 65, 66, 67, 80, 81, 82], 'Chuva', 'rain'],
  [[71, 73, 75, 77, 85, 86], 'Neve', 'snow'], [[95, 96, 99], 'Tempestade', 'storm'],
];
const ICONS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  cloudsun: '<path d="M9 4.5V3M4.5 9H3M5.6 5.6l-1-1M14.4 5.6l1-1"/><path d="M6.5 11a3.5 3.5 0 0 1 6.6-1.6"/><path d="M8 20h9a4 4 0 0 0 0-8 5 5 0 0 0-9.6 1.6A3.2 3.2 0 0 0 8 20z"/>',
  cloud: '<path d="M7 19h10a4.5 4.5 0 0 0 .5-9A6 6 0 0 0 6 11.5 3.8 3.8 0 0 0 7 19z"/>',
  fog: '<path d="M4 10h16M3 14h18M6 18h12M7 6h10"/>',
  rain: '<path d="M7 15h10a4.5 4.5 0 0 0 .5-9A6 6 0 0 0 6 7.5 3.8 3.8 0 0 0 7 15z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
  snow: '<path d="M7 14h10a4.5 4.5 0 0 0 .5-9A6 6 0 0 0 6 6.5 3.8 3.8 0 0 0 7 14z"/><path d="M8 18h0M12 20h0M16 18h0"/>',
  storm: '<path d="M7 14h10a4.5 4.5 0 0 0 .5-9A6 6 0 0 0 6 6.5 3.8 3.8 0 0 0 7 14z"/><path d="M12 14l-2 4h4l-2 4"/>',
};
export const describe = (code) => { const c = CODES.find(([l]) => l.includes(Number(code))) || [[], 'Tempo', 'cloud']; return { text: c[1], icon: ICONS[c[2]] }; };

const st = () => C.settings() || {};
async function fetchForecast(force = false) {
  const s = st();
  if (s.latitude == null || s.longitude == null) return null;
  if (!force && W.data && Date.now() - W.at < 30 * 60e3) return W.data;
  try {
    const cached = JSON.parse(sessionStorage.getItem('central.weather') || 'null');
    if (!force && cached && cached.lat === s.latitude && cached.lon === s.longitude && Date.now() - cached.at < 30 * 60e3) { W.data = cached.data; W.at = cached.at; return W.data; }
  } catch { /* sem cache */ }
  const u = new URL('https://api.open-meteo.com/v1/forecast');
  u.search = new URLSearchParams({ latitude: s.latitude, longitude: s.longitude, timezone: s.timezone || 'America/Sao_Paulo', forecast_days: '7',
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',
    hourly: 'temperature_2m,precipitation_probability,weather_code' }).toString();
  const r = await fetch(u);
  if (!r.ok) throw new Error('A previsão do tempo não respondeu (' + r.status + ').');
  W.data = await r.json(); W.at = Date.now();
  try { sessionStorage.setItem('central.weather', JSON.stringify({ lat: s.latitude, lon: s.longitude, at: W.at, data: W.data })); } catch { /* cheio */ }
  return W.data;
}
function load() {
  if (W.loading) return;
  W.loading = true; W.error = null;
  fetchForecast().then(() => { W.loading = false; C.rerender(); }).catch((err) => { W.loading = false; W.error = err.message; C.rerender(); });
}

export const mod = {
  id: 'tempo', name: 'Tempo', group: 'Núcleo', desc: 'Previsão do dia e da semana',
  icon: ICONS.cloudsun,
  view() {
    const s = st();
    if (s.latitude == null) return head('Tempo') + vCity();
    if (!W.data && !W.error) load();
    const d = W.data;
    if (!d) return head('Tempo') + (W.error ? `<div class="notice bad">${e(W.error)}</div>` : '<div class="lf-loading">Buscando a previsão…</div>');
    const cur = d.current, now = describe(cur.weather_code), dl = d.daily;
    const h0 = d.hourly.time.findIndex((t) => t >= cur.time.slice(0, 13));
    const hours = d.hourly.time.slice(Math.max(0, h0), Math.max(0, h0) + 24).map((t, i) => ({ t, temp: d.hourly.temperature_2m[h0 + i], p: d.hourly.precipitation_probability[h0 + i], c: d.hourly.weather_code[h0 + i] }));
    return head(e(s.city || 'Tempo'), '<button class="btn sm" data-action="wx-city">Trocar cidade</button><button class="btn sm" data-action="wx-refresh">Atualizar</button>') + `
    <section class="card wx-now"><div class="wx-ic">${SVG(now.icon)}</div><div><div class="wx-t num">${Math.round(cur.temperature_2m)}°</div><div>${now.text}</div>
      <div class="small muted">Sensação ${Math.round(cur.apparent_temperature)}° · umidade ${cur.relative_humidity_2m}% · vento ${Math.round(cur.wind_speed_10m)} km/h</div>
      <div class="small muted">Hoje: ${Math.round(dl.temperature_2m_min[0])}° a ${Math.round(dl.temperature_2m_max[0])}° · chuva ${dl.precipitation_probability_max[0] ?? 0}% · sol ${dl.sunrise[0].slice(11)}–${dl.sunset[0].slice(11)}</div></div></section>
    <div class="section"><h2>Próximas horas</h2></div>
    <div class="wx-hours">${hours.map((h) => `<div class="wx-h"><span class="small muted">${h.t.slice(11, 13)}h</span>${SVG(describe(h.c).icon)}<b class="num">${Math.round(h.temp)}°</b><span class="small ${h.p >= 50 ? 'warn' : 'muted'}">${h.p ?? 0}%</span></div>`).join('')}</div>
    <div class="section"><h2>Semana</h2></div>
    <div class="stack">${dl.time.map((t, i) => { const w = describe(dl.weather_code[i]); return `<div class="card item wx-day"><div class="row" style="gap:10px">${SVG(w.icon)}<div><div class="t">${i === 0 ? 'Hoje' : WEEK[new Date(t + 'T12:00').getDay()]} <span class="muted small">${t.slice(8)}/${t.slice(5, 7)}</span></div><div class="small muted">${w.text} · chuva ${dl.precipitation_probability_max[i] ?? 0}%</div></div></div><div class="num">${Math.round(dl.temperature_2m_min[i])}° / <b>${Math.round(dl.temperature_2m_max[i])}°</b></div></div>`; }).join('')}</div>
    <p class="small muted">Dados: Open-Meteo.com (CC BY 4.0).</p>`;
  },
  dash() {
    const s = st();
    if (s.latitude == null) return `<a class="card today-card" href="#/m/tempo"><div class="tc-h">${SVG(ICONS.cloudsun)}<span>Tempo</span></div><div class="tc-v">Escolher cidade</div><div class="small muted">Para ver a previsão aqui</div></a>`;
    if (!W.data && !W.error) load();
    const d = W.data;
    if (!d) return `<a class="card today-card" href="#/m/tempo"><div class="tc-h">${SVG(ICONS.cloudsun)}<span>${e(s.city || 'Tempo')}</span></div><div class="tc-v">${W.error ? '—' : '…'}</div><div class="small muted">${W.error ? 'Previsão indisponível' : 'Carregando'}</div></a>`;
    const w = describe(d.current.weather_code);
    return `<a class="card today-card" href="#/m/tempo"><div class="tc-h">${SVG(w.icon)}<span>${e(s.city || 'Tempo')}</span></div><div class="tc-v num">${Math.round(d.current.temperature_2m)}° <span class="small muted">${w.text}</span></div>
      <div class="small muted">${Math.round(d.daily.temperature_2m_min[0])}° a ${Math.round(d.daily.temperature_2m_max[0])}° · chuva ${d.daily.precipitation_probability_max[0] ?? 0}%</div></a>`;
  },
  summary() { const d = W.data; if (!d) return ''; return `${Math.round(d.daily.temperature_2m_min[0])}° a ${Math.round(d.daily.temperature_2m_max[0])}°, ${describe(d.daily.weather_code[0]).text.toLowerCase()}, chuva ${d.daily.precipitation_probability_max[0] ?? 0}%`; },
};
function vCity() {
  return `<form class="card stack" data-form="wx-search"><label>Sua cidade<input name="q" required minlength="2" placeholder="Ex.: São Paulo" value="${e(st().city || '')}"></label><button class="btn primary">Buscar</button></form>
  ${W.results ? `<div class="stack" style="margin-top:12px">${W.results.map((r, i) => `<button class="card item" data-action="wx-pick" data-i="${i}" style="text-align:left"><div><div class="t">${e(r.name)}</div><div class="small muted">${e([r.admin1, r.country].filter(Boolean).join(', '))}</div></div></button>`).join('') || empty('Nenhuma cidade encontrada.')}</div>` : ''}`;
}
export const actions = {
  'wx-city': () => { C.setSettings({ ...st(), latitude: null }); W.results = null; C.route(); },
  'wx-refresh': () => C.guard(async () => { await fetchForecast(true); C.route(); }),
  'wx-pick': (el) => C.guard(async () => {
    const r = W.results[Number(el.dataset.i)]; if (!r) return;
    await saveSettings({ city: r.name, latitude: r.latitude, longitude: r.longitude, timezone: r.timezone || 'America/Sao_Paulo' });
    W.data = null; W.results = null; sessionStorage.removeItem('central.weather'); C.toast('Cidade salva'); C.route();
  }),
};
export const forms = {
  'wx-search': async (f, d) => {
    const u = new URL('https://geocoding-api.open-meteo.com/v1/search');
    u.search = new URLSearchParams({ name: d.q.trim(), count: '8', language: 'pt', format: 'json' }).toString();
    const r = await fetch(u);
    if (!r.ok) throw new Error('A busca de cidades não respondeu.');
    W.results = (await r.json()).results || [];
    C.route();
  },
};

// Resumo para o widget do Início (carrega a previsão se precisar)
export function weatherNow() {
  const s = st();
  if (s.latitude == null) return { needCity: true };
  if (!W.data && !W.error) load();
  const d = W.data;
  if (!d) return { loading: !W.error, error: W.error, city: s.city };
  const w = describe(d.current.weather_code);
  return { city: s.city, temp: Math.round(d.current.temperature_2m), text: w.text, icon: w.icon, min: Math.round(d.daily.temperature_2m_min[0]), max: Math.round(d.daily.temperature_2m_max[0]), rain: d.daily.precipitation_probability_max[0] ?? 0 };
}

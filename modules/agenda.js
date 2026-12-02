// Agenda Google: eventos do Google Calendar no painel (só leitura). O login do Google acontece só no navegador
// (mesmo ID de cliente OAuth do backup no Drive), e os eventos ficam guardados neste aparelho para aparecer
// mesmo quando o acesso expira (o Google libera o acesso por 1 hora; depois é só tocar em “Atualizar”).
import { C, e, head, empty, today, addDays, SVG, WEEK_FULL } from './ctx.js';

const SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';
const CACHE = 'central.gcal.events';
const G = { loading: false, error: null };
const redirect = () => new URL('drive-callback.html', location.href.split('#')[0]).toString();
export function token() {
  try { const t = JSON.parse(sessionStorage.getItem('central.gcal.token') || 'null'); return t && t.exp - 60_000 > Date.now() ? t.token : null; } catch { return null; }
}
function authUrl(clientId) {
  const state = crypto.randomUUID();
  sessionStorage.setItem('central.drive.state', state);
  sessionStorage.setItem('central.oauth.kind', 'gcal');
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.search = new URLSearchParams({ client_id: clientId, redirect_uri: redirect(), response_type: 'token', scope: SCOPE, state, include_granted_scopes: 'true', prompt: 'select_account' }).toString();
  return u.toString();
}
export function cached() { try { return JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch { return null; } }
async function fetchEvents() {
  const tok = token();
  if (!tok) return false;
  G.loading = true; G.error = null;
  try {
    const min = new Date(today() + 'T00:00:00'), max = new Date(addDays(today(), 14) + 'T23:59:59');
    const list = await (await gfetch(tok, 'https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader&maxResults=50')).json();
    const cals = (list.items || []).filter((c) => c.selected !== false && !c.hidden).slice(0, 12);
    const all = [];
    await Promise.all(cals.map(async (c) => {
      const u = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(c.id)}/events`);
      u.search = new URLSearchParams({ timeMin: min.toISOString(), timeMax: max.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '100' }).toString();
      const j = await (await gfetch(tok, u)).json();
      for (const ev of j.items || []) {
        if (ev.status === 'cancelled') continue;
        all.push({ id: ev.id, title: ev.summary || '(sem título)', start: ev.start?.dateTime || ev.start?.date, end: ev.end?.dateTime || ev.end?.date, allDay: !ev.start?.dateTime, where: ev.location || null, link: ev.htmlLink, cal: c.summaryOverride || c.summary, color: c.backgroundColor });
      }
    }));
    all.sort((a, b) => a.start.localeCompare(b.start));
    localStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), events: all }));
    return true;
  } catch (err) { G.error = err.message; return false; } finally { G.loading = false; }
}
async function gfetch(tok, url) {
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + tok } });
  if (r.status === 401) { sessionStorage.removeItem('central.gcal.token'); throw new Error('O acesso ao Google expirou. Toque em Atualizar.'); }
  if (r.status === 403) throw new Error('A Google Calendar API não está ativada no seu projeto do Google Cloud (veja o passo a passo).');
  if (!r.ok) throw new Error('Google Agenda respondeu ' + r.status);
  return r;
}
export const eventsOn = (day) => (cached()?.events || []).filter((ev) => ev.start.slice(0, 10) <= day && (ev.allDay ? ev.end.slice(0, 10) > day : ev.start.slice(0, 10) === day));
const time = (ev) => (ev.allDay ? 'dia todo' : new Date(ev.start).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
// ao abrir o app: se ainda há acesso válido nesta aba, atualiza a agenda em segundo plano
export async function autoRefresh() {
  if (sessionStorage.getItem('central.gcal.error')) { C.toast('Google Agenda não conectou: ' + sessionStorage.getItem('central.gcal.error'), true); sessionStorage.removeItem('central.gcal.error'); }
  const c = cached();
  if (token() && (!c || Date.now() - c.at > 15 * 60e3)) { if (await fetchEvents()) C.rerender(); }
}

export const mod = {
  id: 'agenda', name: 'Agenda Google', group: 'Vida e estudos', desc: 'Eventos do Google Calendar',
  icon: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  view() {
    const st = C.settings() || {};
    const c = cached();
    const right = st.drive_client_id ? `<button class="btn sm" data-action="ag-refresh" ${G.loading ? 'disabled' : ''}>${G.loading ? 'Atualizando…' : token() ? 'Atualizar' : c ? 'Atualizar (entrar no Google)' : 'Conectar Google Agenda'}</button>` : '';
    const newEv = `<a class="btn sm" href="https://calendar.google.com/calendar/render?action=TEMPLATE" target="_blank" rel="noopener noreferrer">+ Evento no Google</a>`;
    if (!st.drive_client_id) return head('Agenda Google') + setup(false);
    const days = Array.from({ length: 14 }, (_, i) => addDays(today(), i));
    return head('Agenda Google', right + newEv) + (G.error ? `<div class="notice bad">${e(G.error)}</div>` : '') +
      (c ? `<p class="small muted">Atualizado em ${C.fmtTs(c.at)}.</p>` + (days.map((d) => { const evs = eventsOn(d); return evs.length ? `<div class="section"><h2>${d === today() ? 'Hoje' : d === addDays(today(), 1) ? 'Amanhã' : WEEK_FULL[new Date(d + 'T12:00').getDay()] + ', ' + C.fmtDate(d)}</h2></div><div class="stack">${evs.map((ev) => `<a class="card item ev" href="${e(C.safeUrl(ev.link))}" target="_blank" rel="noopener noreferrer"><div><div class="t">${e(ev.title)}</div><div class="small muted">${time(ev)}${ev.where ? ' · ' + e(ev.where) : ''} · ${e(ev.cal || '')}</div></div></a>`).join('')}</div>` : ''; }).join('') || empty('Nada nos próximos 14 dias.'))
        : empty('Toque em “Conectar Google Agenda” para ver seus eventos aqui.')) + setup(true);
  },
  dash() {
    const c = cached();
    if (!c) return '';
    const evs = eventsOn(today()).filter((ev) => ev.allDay || new Date(ev.end) > new Date());
    return `<a class="card today-card" href="#/m/agenda"><div class="tc-h">${SVG(mod.icon)}<span>Agenda</span></div><div class="tc-v">${evs.length ? e(evs[0].title) : 'Livre'}</div><div class="small muted">${evs.length ? time(evs[0]) + (evs.length > 1 ? ` · +${evs.length - 1} hoje` : '') : 'nenhum evento até o fim do dia'}</div></a>`;
  },
  summary() { const evs = eventsOn(today()); return evs.length ? 'Agenda: ' + evs.map((ev) => `${time(ev)} ${ev.title}`).join('; ') : 'Agenda: nenhum evento hoje'; },
  search(q) { return (cached()?.events || []).filter((ev) => ev.title.toLowerCase().includes(q)).slice(0, 8).map((ev) => ({ t: ev.title, s: `Agenda · ${C.fmtDate(ev.start)} ${time(ev)}`, href: C.safeUrl(ev.link), ext: true })); },
};
function setup(done) {
  return `<details class="card" ${done ? '' : 'open'} style="margin-top:14px"><summary>${done ? 'Configuração do Google' : 'Como ligar a agenda (uma vez)'}</summary>
    <ol class="small steps-list">
      <li>Use o mesmo projeto do Google Cloud do backup no Drive (Ajustes > Backup). Se ainda não tem, siga aquele passo a passo primeiro.</li>
      <li>Em “APIs e serviços” > “Biblioteca”, ative a <b>Google Calendar API</b>.</li>
      <li>Em “Tela de consentimento OAuth” > “Escopos”, adicione <code>.../auth/calendar.readonly</code> (só leitura).</li>
      <li>Volte aqui e toque em “Conectar Google Agenda”.</li></ol>
    <p class="small muted" style="margin:0">O acesso do Google dura 1 hora por vez. Os eventos ficam salvos neste aparelho e aparecem no painel mesmo depois disso.</p></details>`;
}
export const actions = {
  'ag-refresh': () => C.guard(async () => {
    const st = C.settings() || {};
    if (!token()) { location.href = authUrl(st.drive_client_id); return; }
    C.route(); await fetchEvents(); C.route();
  }),
};

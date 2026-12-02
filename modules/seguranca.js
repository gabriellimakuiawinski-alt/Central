// Segurança e backup: últimos logins, sair de todos os aparelhos e exportar tudo (inclui os módulos novos).
import { C, M, rows, ins, e, head, empty } from './ctx.js';

export function deviceName() {
  const ua = navigator.userAgent;
  const os = /android/i.test(ua) ? 'Android' : /iphone|ipad/i.test(ua) ? 'iPhone/iPad' : /windows/i.test(ua) ? 'Windows' : /mac os/i.test(ua) ? 'Mac' : /linux/i.test(ua) ? 'Linux' : 'Outro';
  const br = /edg\//i.test(ua) ? 'Edge' : /opr\//i.test(ua) ? 'Opera' : /chrome|crios/i.test(ua) ? 'Chrome' : /firefox|fxios/i.test(ua) ? 'Firefox' : /safari/i.test(ua) ? 'Safari' : 'navegador';
  const app = window.Capacitor?.isNativePlatform?.() ? ' · app Android' : window.__TAURI_INTERNALS__ ? ' · app Windows' : matchMedia('(display-mode: standalone)').matches ? ' · app instalado' : '';
  return `${os} · ${br}${app}`.slice(0, 200);
}
export async function recordLogin() {
  try { const row = await ins('login_events', { device: deviceName() }); (M.logins ||= []).unshift(row); } catch (err) { console.warn('login_events', err); }
}

export const mod = {
  id: 'seguranca', name: 'Segurança e backup', group: 'Vida e estudos', locked: true, keys: ['logins'], desc: 'Últimos logins, sair de todos e exportar tudo',
  icon: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  tables: ['login_events'],
  async load() { M.logins = await rows('login_events', 'created_at', false, 50); },
  view() {
    return head('Segurança e backup', '', '#/painel') + `
    <div class="card stack">
      <div class="item"><div><div class="t">Este aparelho</div><div class="small muted">${e(deviceName())}</div></div></div>
      <div class="item"><div><div class="t">Sair de todos os aparelhos</div><div class="muted small">Derruba as sessões abertas em qualquer lugar, inclusive esta. Use se perdeu o celular.</div></div><button class="btn sm danger" data-action="sg-global">Sair de todos</button></div>
      <div class="item"><div><div class="t">Exportar tudo</div><div class="muted small">Arquivo com os dados de todos os módulos (as senhas do cofre continuam criptografadas).</div></div><button class="btn sm" data-action="export">Exportar</button></div>
      <div class="item"><div><div class="t">Mais opções</div><div class="muted small">Biometria, trocar senha, backup no Google Drive e restaurar.</div></div><a class="btn sm" href="#/config">Ajustes do Dashboard</a></div>
    </div>
    <div class="section"><h2>Últimos logins</h2></div>
    <div class="stack">${M.logins.map((l) => `<div class="card item"><div><div class="t">${e(l.device || 'aparelho')}</div><div class="small muted">${C.fmtTs(l.created_at)}</div></div></div>`).join('') || empty('Nenhum login registrado ainda. Os próximos aparecem aqui.')}</div>`;
  },
};
export const actions = {
  'sg-global': () => C.guard(async () => {
    if (!(await C.confirmModal('Sair da Central em TODOS os aparelhos, inclusive este?', 'Sair de todos'))) return;
    await C.sb.auth.signOut({ scope: 'global' });
    location.reload();
  }),
};

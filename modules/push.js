// Notificações (Web Push): inscreve este aparelho para receber lembretes, o resumo da manhã e avisos de site fora do ar,
// mesmo com o app fechado. O envio é feito pela Edge Function central-cron (agendada no banco a cada 5 minutos).
import { C, M, rows, e, saveSettings, fn } from './ctx.js';

const b64ToBytes = (b64) => { const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const P = { endpoint: null, checked: false };

async function currentSub() {
  if (!supported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}
export async function refreshState() {
  try { const s = await currentSub(); P.endpoint = s?.endpoint || null; } catch { P.endpoint = null; }
  P.checked = true;
}
export async function loadSubs() { M.pushSubs = await rows('push_subscriptions'); }

export function settingsHTML() {
  const st = C.settings() || {};
  const mine = P.endpoint && (M.pushSubs || []).some((s) => s.endpoint === P.endpoint);
  const ios = /iphone|ipad/i.test(navigator.userAgent) && !navigator.standalone;
  return `<div class="card stack">
    <div class="item"><div><div class="t">Notificações neste aparelho</div><div class="muted small">${!supported() ? (ios ? 'No iPhone, instale o app na tela inicial (Compartilhar > Adicionar à Tela de Início) para receber notificações.' : 'Este navegador não suporta notificações push.') : Notification.permission === 'denied' ? 'Bloqueadas nas configurações do navegador. Libere as notificações do site para ativar.' : mine ? 'Ativas. Lembretes com horário e o resumo da manhã chegam mesmo com o app fechado.' : 'Desligadas. Ative para receber lembretes com o app fechado.'}</div></div>
      ${supported() && Notification.permission !== 'denied' ? (mine ? '<div class="row"><button class="btn sm" data-action="push-test">Testar</button><button class="btn sm" data-action="push-off">Desligar</button></div>' : '<button class="btn sm primary" data-action="push-on">Ativar</button>') : ''}</div>
    <div class="item"><div><div class="t">Resumo da manhã</div><div class="muted small">Notificação com tempo, treino, compromissos e prazos do dia.</div></div>
      <div class="row"><select data-action-change="push-hour" aria-label="Horário do resumo">${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${Number(st.morning_hour ?? 7) === h ? 'selected' : ''}>${h}h</option>`).join('')}</select>
      <label class="switch"><input type="checkbox" data-action-change="push-morning" ${st.morning_enabled !== false ? 'checked' : ''}><span>${st.morning_enabled !== false ? 'Ligado' : 'Desligado'}</span></label></div></div>
    ${(M.pushSubs || []).length ? `<div class="muted small">Aparelhos inscritos: ${M.pushSubs.map((s) => e(s.device || 'aparelho')).join(', ')}</div>` : ''}</div>`;
}

export const actions = {
  'push-on': () => C.guard(async () => {
    // chave pública do push: lida do banco; na primeira vez a função central-cron cria o par de chaves
    let key = (await C.sb.rpc('central_vapid_public')).data;
    if (!key) key = (await fn('central-cron', { vapid: true }))?.key;
    if (!key) throw new Error('Chave de notificação indisponível. Confira se a função central-cron está publicada.');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Permissão de notificação negada.');
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
    const j = sub.toJSON();
    const ua = navigator.userAgent;
    const device = (/android/i.test(ua) ? 'Android' : /iphone|ipad/i.test(ua) ? 'iPhone' : /windows/i.test(ua) ? 'Windows' : /mac/i.test(ua) ? 'Mac' : 'Navegador') + (/edg\//i.test(ua) ? ' · Edge' : /chrome/i.test(ua) ? ' · Chrome' : /firefox/i.test(ua) ? ' · Firefox' : '');
    const r = await C.sb.from('push_subscriptions').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, device }, { onConflict: 'endpoint' }).select();
    if (r.error) throw r.error;
    await loadSubs(); await refreshState();
    C.toast('Notificações ativadas'); C.route();
  }),
  'push-off': () => C.guard(async () => {
    const sub = await currentSub();
    if (sub) { await C.sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); }
    await loadSubs(); await refreshState(); C.toast('Notificações desligadas'); C.route();
  }),
  'push-test': () => C.guard(async () => {
    const r = await fn('central-cron', { test: true });
    C.toast(r?.sent ? 'Enviado. Deve chegar em instantes.' : 'Nenhum aparelho recebeu. Desligue e ative de novo.', !r?.sent);
  }),
};
export function onChange(el) {
  const k = el.dataset.actionChange;
  if (k === 'push-hour') { C.guard(async () => { await saveSettings({ morning_hour: Number(el.value) }); C.toast('Horário salvo'); }); return true; }
  if (k === 'push-morning') { C.guard(async () => { await saveSettings({ morning_enabled: el.checked }); C.route(); }); return true; }
  return false;
}

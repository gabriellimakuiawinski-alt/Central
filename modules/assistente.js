// Assistente de IA: chat que responde com base nos dados do painel. A IA roda na Edge Function "assistant";
// a chave fica só lá. A voz usa o reconhecimento do próprio navegador. Finanças e clientes só vão junto quando você marca a opção na pergunta.
import { C, M, rows, fn, e, head, empty, saveSettings } from './ctx.js';
import { eventsOn } from './agenda.js';
import { mod as tempo } from './tempo.js';

const A = { sending: false, money: false, used: null, focus: false };
// Conversa por voz: usa o reconhecimento e a fala do próprio navegador (não existe em todo lugar).
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const temVoz = !!SR && 'speechSynthesis' in window;
const V = { on: false, state: '', rec: null, silencios: 0, money: false };
const ESTADOS = { ouvindo: 'Ouvindo… pode falar.', pensando: 'Pensando…', falando: 'Respondendo…' };
const QUICK = ['O que tenho hoje?', 'O que vence esta semana?', 'Qual meu treino de hoje?', 'Me ajuda a planejar a tarde'];
// texto simples com quebras de linha e **negrito**
const fmt = (s) => e(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');

export const mod = {
  id: 'assistente', name: 'Assistente', group: 'IA e nativo', desc: 'Pergunte sobre o seu dia e seus dados',
  icon: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/>',
  tables: ['assistant_messages'],
  async load() { M.chat = (await rows('assistant_messages', 'created_at', false, 60)).reverse(); },
  view() {
    const st = C.settings() || {};
    return head('Assistente', '<button class="btn sm" data-action="ai-settings">Ajustes</button>') + `
    <div class="chat" id="chat-box">${M.chat.map((m) => `<div class="msg ${m.role}">${fmt(m.content)}</div>`).join('') || `<div class="empty">Pergunte sobre treino, agenda, lembretes, escola, hábitos e metas. ${st.ai_include_money ? '' : 'Finanças e clientes só entram quando você marcar a opção abaixo.'}</div>`}
      ${A.sending ? '<div class="msg assistant typing"><i></i><i></i><i></i></div>' : ''}</div>
    ${temVoz ? `<div class="row" style="margin-top:10px;align-items:center"><button type="button" class="btn ${V.on ? 'danger' : ''}" data-action="ai-voice">${V.on ? 'Parar conversa' : 'Conversar por voz'}</button><span class="small muted" role="status">${V.on ? ESTADOS[V.state] || '' : ''}</span></div>` : '<p class="small muted" style="margin-top:8px">Conversa por voz não disponível aqui. Abra a Central no Chrome ou no Edge.</p>'}
    <div class="row chips" style="margin:10px 0">${QUICK.map((q) => `<button class="chip" data-action="ai-quick" data-q="${e(q)}" ${A.sending ? 'disabled' : ''}>${e(q)}</button>`).join('')}</div>
    <form class="chat-in" data-form="ai-send"><textarea name="message" rows="2" maxlength="2000" placeholder="Escreva sua pergunta…" required ${A.sending ? 'disabled' : ''} ${A.focus ? 'autofocus' : ''}></textarea><button class="btn primary" ${A.sending ? 'disabled' : ''}>Enviar</button></form>
    ${!C.unlocked() ? '<p class="small muted" style="margin-top:8px">Finanças e clientes ficam fora das respostas enquanto a área protegida estiver bloqueada.</p>' : st.ai_include_money ? '' : `<label class="switch small" style="margin-top:8px"><input type="checkbox" data-action-change="ai-money" ${A.money ? 'checked' : ''}><span>Incluir finanças e clientes nesta pergunta</span></label>`}
    <p class="small muted">${A.used != null ? `${A.used} de ${st.ai_daily_limit ?? 30} perguntas nas últimas 24 h. ` : ''}As respostas podem errar; confira o que for importante.</p>`;
  },
};
async function send(text) {
  if (A.sending || !text.trim()) return;
  A.sending = true;
  M.chat.push({ role: 'user', content: text.trim(), created_at: new Date().toISOString(), tmp: true });
  C.route(); scrollChat();
  try {
    const calendar = eventsOn(new Date().toISOString().slice(0, 10)).map((ev) => `${ev.allDay ? 'dia todo' : new Date(ev.start).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} ${ev.title}`);
    const r = await fn('assistant', { message: text.trim(), include_money: A.money && C.unlocked(), allow_money: C.unlocked(), calendar, weather: tempo.summary?.() || '' });
    M.chat = M.chat.filter((m) => !m.tmp).concat(r.messages || []);
    A.used = r.used; A.money = false;
    A.sending = false; C.route(); scrollChat();
    return r.reply || '';
  } catch (err) {
    M.chat = M.chat.filter((m) => !m.tmp);
    C.toast(err.message, true);
  }
  A.sending = false; C.route(); scrollChat();
  return null;
}

// frases curtas: o Chrome corta falas longas no meio
function falar(texto) {
  const limpo = String(texto).replace(/\*\*/g, '').replace(/✓/g, 'Feito:').replace(/✗/g, 'Falhou:').replace(/·/g, ',');
  const partes = limpo.split(/\n+|(?<=[^0-9\s][.!?])\s+/).map((p) => p.trim()).filter(Boolean);
  return partes.reduce((fila, p) => fila.then(() => (!V.on ? null : new Promise((ok) => {
    const u = new SpeechSynthesisUtterance(p);
    u.lang = 'pt-BR';
    const t = setTimeout(ok, 4000 + p.length * 120); // alguns navegadores não avisam o fim
    u.onend = u.onerror = () => { clearTimeout(t); ok(); };
    speechSynthesis.speak(u);
  }))), Promise.resolve());
}
function parar(aviso) {
  if (!V.on) return;
  V.on = false;
  V.rec?.abort(); V.rec = null;
  speechSynthesis.cancel();
  if (aviso) C.toast(aviso, true);
  C.route();
}
function ouvir() {
  if (!V.on) return;
  const rec = new SR();
  let dito = '';
  V.rec = rec; V.state = 'ouvindo';
  rec.lang = 'pt-BR'; rec.interimResults = false; rec.continuous = false;
  rec.onresult = (ev) => { dito = Array.from(ev.results).map((r) => r[0].transcript).join(' ').trim(); };
  rec.onerror = (ev) => {
    if (ev.error === 'no-speech' || ev.error === 'aborted') return;
    parar(ev.error === 'not-allowed' ? 'Libere o microfone para conversar por voz.' : 'A voz não funcionou neste aparelho (' + ev.error + ').');
  };
  rec.onend = async () => {
    if (!V.on || V.rec !== rec) return;
    if (!dito) {
      if (++V.silencios >= 2) return parar('Conversa encerrada: não ouvi nada.');
      return ouvir();
    }
    V.silencios = 0; V.state = 'pensando';
    A.money = V.money;
    const resposta = await send(dito);
    if (!V.on || V.rec !== rec) return;
    if (resposta === null) return parar();
    V.state = 'falando'; C.route(); scrollChat();
    await falar(resposta);
    if (V.on && V.rec === rec) ouvir();
  };
  try { rec.start(); } catch { return parar('Não consegui ligar o microfone.'); }
  C.route(); scrollChat();
}
function iniciarVoz() {
  if (!temVoz || V.on || A.sending) return false;
  V.on = true; V.silencios = 0; V.money = A.money;
  // no celular a fala precisa ser liberada por um toque
  speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(''));
  return true;
}
// sair da tela ou minimizar encerra o microfone
window.addEventListener('hashchange', () => { if (V.on && location.hash !== '#/m/assistente') parar(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) parar(); });
const scrollChat = () => requestAnimationFrame(() => { const b = document.getElementById('chat-box'); if (b) b.scrollTop = b.scrollHeight; window.scrollTo(0, document.body.scrollHeight); });
// Painel do Início: sugestões e campo de pergunta. Ao enviar, fecha o painel e a resposta aparece na conversa.
const SHEET_QUICK = ['O que tenho hoje?', 'Qual meu treino de hoje?', 'O que vence esta semana?'];
const sheetHTML = () => `<div class="ai-sheet stack">
  <div class="ai-chips">${SHEET_QUICK.map((q) => `<button type="button" class="chip" data-action="ai-sheet-quick" data-q="${e(q)}">${e(q)}</button>`).join('')}</div>
  <form class="ai-in" data-form="ai-sheet"><input name="message" maxlength="2000" placeholder="Escreva sua pergunta" aria-label="Sua pergunta" autocomplete="off" required><button class="ai-send" aria-label="Enviar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button></form>
  ${temVoz ? '<button type="button" class="btn" data-action="ai-sheet-voice">Conversar por voz</button>' : ''}
  <button type="button" class="link small" data-action="ai-sheet-chat">Ver a conversa inteira</button></div>`;
async function askFromSheet(text) {
  text = String(text || '').trim();
  if (!text) return;
  C.closeModal();
  if (location.hash !== '#/m/assistente') { location.hash = '#/m/assistente'; await new Promise((r) => setTimeout(r, 150)); }
  send(text);
}
const formSettings = (st) => `<form data-form="ai-settings" class="stack">
  <label>Limite de perguntas por 24 horas<input name="ai_daily_limit" type="number" min="0" max="500" value="${e(st.ai_daily_limit ?? 30)}"></label>
  <label class="switch"><input type="checkbox" name="ai_include_money" ${st.ai_include_money ? 'checked' : ''}><span>Sempre incluir finanças e clientes</span></label>
  <p class="small muted" style="margin:0">A IA é o Gemini (chave do Google AI Studio). No plano gratuito, o Google usa o conteúdo enviado para melhorar os produtos dele.</p>
  <div class="row"><button class="btn primary">Salvar</button><button type="button" class="btn danger" data-action="ai-clear">Apagar conversa</button></div></form>`;
export const actions = {
  // botão grande do Início: abre o painel de vidro com sugestões e o campo de pergunta
  'ai-open': () => C.openModal('Perguntar à IA', sheetHTML()),
  'ai-quick': (el) => send(el.dataset.q),
  'ai-sheet-chat': () => { C.closeModal(); location.hash = '#/m/assistente'; },
  'ai-sheet-quick': (el) => askFromSheet(el.dataset.q),
  'ai-voice': () => { if (V.on) parar(); else if (iniciarVoz()) ouvir(); },
  'ai-sheet-voice': async () => {
    if (!iniciarVoz()) return;
    C.closeModal();
    if (location.hash !== '#/m/assistente') { location.hash = '#/m/assistente'; await new Promise((r) => setTimeout(r, 150)); }
    ouvir();
  },
  'ai-settings': () => C.openModal('Assistente', formSettings(C.settings() || {})),
  'ai-clear': () => C.guard(async () => {
    if (!(await C.confirmModal('Apagar todo o histórico da conversa?', 'Apagar'))) return;
    const r = await C.sb.from('assistant_messages').delete().not('id', 'is', null);
    if (r.error) throw r.error;
    M.chat = []; C.route();
  }),
};
export function onChange(el) { if (el.dataset.actionChange !== 'ai-money') return false; A.money = el.checked; return true; }
export const forms = {
  'ai-sheet': async (f, d) => { await askFromSheet(d.message); },
  'ai-send': async (f, d) => { f.reset(); await send(d.message || ''); },
  'ai-settings': async (f, d) => { await saveSettings({ ai_daily_limit: Math.max(0, Math.min(500, parseInt(d.ai_daily_limit, 10) || 0)), ai_include_money: !!d.ai_include_money }); C.closeModal(); C.toast('Salvo'); C.route(); },
};
// Enter envia; Shift+Enter quebra linha
document.addEventListener('keydown', (ev) => {
  const t = ev.target;
  if (ev.key === 'Enter' && !ev.shiftKey && t?.matches?.('form[data-form="ai-send"] textarea')) { ev.preventDefault(); t.form.requestSubmit(); }
});

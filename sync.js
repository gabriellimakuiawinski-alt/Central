// Mantém iguais, entre site, app Android e app Windows, os dados que antes ficavam só no aparelho.
// O localStorage continua como cópia local (abre rápido e funciona sem rede); a tabela app_state é a cópia compartilhada.
// Ficam de fora, de propósito: login, biometria e tokens do Google.
const KEYS = ['central.style', 'central.mode', 'central.motion', 'central.font', 'central.accent', 'central.home', 'central.timer', 'central.focus', 'central.gcal.events', 'central.gh.sync'];
const META = 'central.sync'; // último valor de cada chave que este aparelho e o banco tinham em comum
let sb = null, onRemote = null, timers = [], queue = Promise.resolve();

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* sem armazenamento */ } };
const meta = () => { try { return JSON.parse(read(META)) || {}; } catch { return {}; } };
const remember = (k, v) => write(META, JSON.stringify({ ...meta(), [k]: v }));
// uma operação por vez; falha de rede não derruba o app, a próxima rodada tenta de novo
const serial = (fn) => (queue = queue.then(fn).catch((e) => { console.warn('sincronização', e.message || e); return false; }));

async function send(keys) {
  if (!sb || !keys.length) return;
  const list = keys.map((key) => ({ key, value: read(key) }));
  const { error } = await sb.from('app_state').upsert(list, { onConflict: 'user_id,key' });
  if (error) throw error;
  for (const r of list) remember(r.key, r.value);
}
// envia o que mudou neste aparelho desde a última sincronização
const changed = () => { const m = meta(); return KEYS.filter((k) => k in m && read(k) !== m[k] || !(k in m) && read(k) !== null); };
async function reconcile() {
  if (!sb) return;
  const { data, error } = await sb.from('app_state').select('key,value');
  if (error) throw error;
  const remote = new Map(data.map((r) => [r.key, r.value])), up = [], got = [];
  for (const k of KEYS) {
    const m = meta(), local = read(k), has = remote.has(k), v = has ? remote.get(k) : null;
    if (k in m ? local !== m[k] : !has && local !== null) up.push(k); // mudou aqui (ou ainda não existe no banco)
    else if (has) { if (v !== local) { write(k, v); got.push(k); } remember(k, v); }
  }
  await send(up);
  if (got.length) onRemote?.(got);
}
export const pull = () => serial(reconcile);
const push = () => serial(async () => { const m = meta(); await send(changed().filter((k) => k in m || read(k) !== null)); });

export async function start(client, apply) {
  stop();
  sb = client; onRemote = null;
  await pull(); // antes de desenhar a primeira tela
  onRemote = apply;
  timers = [setInterval(() => { if (changed().length) push(); }, 2000), setInterval(() => { if (!document.hidden) pull(); }, 15000)];
}
export function stop() { timers.forEach(clearInterval); timers = []; sb = null; }
export function forget() { stop(); write(META, null); }
document.addEventListener('visibilitychange', () => { if (!sb) return; document.hidden ? push() : pull(); });
addEventListener('online', () => { if (sb) pull(); });

// Encerra (ou troca) um cronômetro uma única vez entre todos os aparelhos, para a sessão não ser salva em dobro.
// Devolve false quando outro aparelho já fez isso. Se a sincronização estiver indisponível, segue como antes.
export async function claim(key, next = null) {
  if (!sb) return true;
  await push();
  const cur = read(key);
  if (cur === null) return false;
  if (meta()[key] !== cur) return true; // não deu para enviar (sem rede ou sem a tabela)
  const { data, error } = await sb.from('app_state').update({ value: next }).eq('key', key).eq('value', cur).select('key');
  if (error) return true;
  if (!data.length) { await pull(); return false; }
  write(key, next); remember(key, next);
  return true;
}

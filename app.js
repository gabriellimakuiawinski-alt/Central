import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import * as V from './crypto.js';
import * as LF from './leads.js';
import * as X from './extras.js';
import * as MOD from './modules/index.js';
import * as SY from './sync.js';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

/* ============ utilidades ============ */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => ymd(new Date());
const fmtDate = (d) => (d ? new Date(String(d).slice(0, 10) + 'T12:00:00').toLocaleDateString('pt-BR') : '—');
const fmtTs = (t) => new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const sum = (arr, f) => arr.reduce((a, x) => a + Number(f(x) || 0), 0);
const nn = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());
const num = (v) => Number(String(v || '0').replace(',', '.')) || 0;
const safeUrl = (u) => {
  u = String(u || '').trim();
  if (!u) return '#';
  if (/^https?:\/\//i.test(u)) return u;
  if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return '#';
  return 'https://' + u;
};
const friendly = (e) => {
  const m = String(e?.message || e || 'Erro inesperado');
  if (/invalid login/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/not confirmed/i.test(m)) return 'Confirme o e-mail antes de entrar.';
  if (/database error saving new user|signups? not allowed/i.test(m)) return 'Cadastro bloqueado: este app aceita apenas um usuário.';
  if (/already registered/i.test(m)) return 'Este e-mail já tem conta. Use "Entrar".';
  if (/invalid.*(totp|code)|invalid claim/i.test(m)) return 'Código inválido ou expirado.';
  return m;
};

const STAGES = [
  ['demo', 'Demo'], ['demo_mostrada', 'Demo mostrada'], ['pagamento_inicial', 'Pagamento inicial'],
  ['producao', 'Produção'], ['confirmacao', 'Confirmação'], ['pagamento_final', 'Pagamento final'], ['publicacao', 'Publicação'],
];
const STAGE_NAME = Object.fromEntries(STAGES);
const SERVICE_KINDS = { dominio: 'Domínio', hospedagem: 'Hospedagem', github: 'GitHub', banco: 'Banco de dados', email: 'E-mail', demo: 'Demo', site_no_ar: 'Site no ar', outro: 'Outro' };
const PAY_KINDS = { entrada: 'Entrada', saldo: 'Saldo', extra: 'Extra', mensalidade: 'Mensalidade' };

/* ============ estado ============ */
const S = {
  user: null, vaultRow: null, dk: null, loginPassword: null, lastAuthAt: 0,
  clients: [], projects: [], services: [], payments: [], expenses: [], links: [], log: [], settings: null,
  timeEntries: [], reminders: [], checks: [], leadsLite: [], remDone: false,
  period: 'mes', ptab: 'resumo', ctab: 'projetos', doctype: 'orcamento', pfilter: '', booted: false,
};
const clientOf = (id) => S.clients.find((c) => c.id === id);
const projectOf = (id) => S.projects.find((p) => p.id === id);
// Mensalidades não entram no saldo do projeto (o valor do site); entram no faturamento.
const paidOf = (pid) => sum(S.payments.filter((p) => p.project_id === pid && p.paid_at && p.kind !== 'mensalidade'), (p) => p.amount);
const monthlyActive = (p, t = today()) => Number(p.monthly_fee) > 0 && p.monthly_start && p.monthly_start.slice(0, 7) <= t.slice(0, 7) && (!p.monthly_end || p.monthly_end.slice(0, 7) >= t.slice(0, 7));
const leadName = (id) => S.leadsLite.find((l) => l.id === id)?.name || 'lead';
const balanceOf = (pr) => Math.max(0, Number(pr.price) - paidOf(pr.id));
const isDone = (pr) => pr.stage === 'publicacao' && balanceOf(pr) <= 0;

/* ============ UI base ============ */
const root = $('#app');
const setScreen = (html) => { root.innerHTML = html; };
function toast(msg, err = false) {
  const t = $('#toast');
  const d = document.createElement('div');
  if (err) d.className = 'err';
  d.textContent = msg;
  t.appendChild(d);
  const life = err ? 5000 : 2800;
  setTimeout(() => d.classList.add('out'), life - 300); // sai com animação
  setTimeout(() => d.remove(), life);
}
let modalResolver = null, modalGen = 0;
function openModal(title, body) {
  const m = $('#modal');
  modalGen++;
  m.classList.remove('out');
  m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><header><h3>${esc(title)}</h3><button class="icon" data-action="close-modal" aria-label="Fechar">✕</button></header><div>${body}</div></div>`;
  m.hidden = false;
  document.body.classList.add('noscroll');
  m.querySelector('input:not([type=hidden]),select,textarea')?.focus();
}
function closeModal(val = null) {
  const m = $('#modal');
  document.body.classList.remove('noscroll');
  const r = modalResolver;
  modalResolver = null;
  const animate = !m.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches && document.documentElement.dataset.motion !== 'calm';
  const gen = ++modalGen;
  const finish = () => { if (gen !== modalGen) return; m.hidden = true; m.innerHTML = ''; m.classList.remove('out'); };
  if (animate) { m.classList.add('out'); setTimeout(finish, 240); } else finish(); // a janela some com animação; se outra abrir logo em seguida, ela não é apagada
  r?.(val);
}
function askModal(title, body) {
  if (modalResolver) closeModal(null);
  return new Promise((res) => { openModal(title, body); modalResolver = res; });
}
const confirmModal = async (text, label = 'Excluir') =>
  !!(await askModal('Confirmar', `<p>${esc(text)}</p><div class="row"><button class="btn danger" data-action="ask-yes">${esc(label)}</button><button class="btn" data-action="close-modal">Cancelar</button></div>`));
const formObj = (f) => Object.fromEntries(new FormData(f));
async function guard(fn) {
  try { return await fn(); } catch (e) { console.error(e); toast(friendly(e), true); }
}

/* ============ autenticação ============ */
function showLogin(msg = '') {
  setScreen(`<div class="center"><form class="panel auth stack" data-form="login">
    <div><div class="brand-big">Central</div><p class="muted">Clientes, projetos e acessos dos seus sites em um só lugar.</p></div>
    ${msg ? `<p class="notice">${esc(msg)}</p>` : ''}
    <label>E-mail<input name="email" type="email" autocomplete="username" required></label>
    <label>Senha<input name="password" type="password" autocomplete="current-password" required minlength="8"></label>
    <button class="btn primary block">Entrar</button>
    <div class="row between"><button type="button" class="link" data-action="show-forgot">Esqueci a senha</button><button type="button" class="link" data-action="show-signup">Criar conta</button></div>
  </form></div>`);
}
function showForgot() {
  setScreen(`<div class="center"><form class="panel auth stack" data-form="forgot">
    <div><div class="brand-big">Esqueci a senha</div><p class="muted">Digite o e-mail da conta. Enviamos um link para criar uma senha nova.</p></div>
    <label>E-mail<input name="email" type="email" autocomplete="username" required></label>
    <button class="btn primary block">Enviar link</button>
    <button type="button" class="link" data-action="show-login">Voltar</button>
  </form></div>`);
}
function showNewPassword() {
  setScreen(`<div class="center"><form class="panel auth stack" data-form="newpw">
    <div><div class="brand-big">Nova senha</div><p class="muted">Crie uma senha longa (12+ caracteres) e exclusiva. Depois, a Central pode pedir a chave de recuperação do cofre.</p></div>
    <label>Nova senha<input name="pw" type="password" autocomplete="new-password" required minlength="12"></label>
    <label>Repita a senha<input name="pw2" type="password" autocomplete="new-password" required minlength="12"></label>
    <button class="btn primary block">Salvar senha</button>
    <button type="button" class="link" data-action="logout">Cancelar</button>
  </form></div>`);
}
// link do e-mail de recuperação: o Supabase volta para o site com os tokens no endereço (#access_token=...&type=recovery)
async function handleRecoveryLink() {
  const h = new URLSearchParams(location.hash.replace(/^#/, ''));
  if (h.get('error') || h.get('error_code')) {
    history.replaceState(null, '', location.pathname + location.search);
    showLogin('O link de recuperação é inválido ou expirou. Peça um novo em "Esqueci a senha".');
    return true;
  }
  if (h.get('type') !== 'recovery' || !h.get('access_token')) return false;
  const { data, error } = await sb.auth.setSession({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token') || '' });
  history.replaceState(null, '', location.pathname + location.search);
  if (error) throw error;
  S.user = data.user; S.recovering = true;
  await afterSignIn(); // pede o código do 2FA e depois mostra a tela de nova senha
  return true;
}
function showSignup() {
  setScreen(`<div class="center"><form class="panel auth stack" data-form="signup">
    <div><div class="brand-big">Criar conta</div><p class="muted">Só um usuário pode existir. Use uma senha longa (12+ caracteres) e exclusiva.</p></div>
    <label>E-mail<input name="email" type="email" autocomplete="username" required></label>
    <label>Senha<input name="password" type="password" autocomplete="new-password" required minlength="12"></label>
    <label>Repita a senha<input name="password2" type="password" autocomplete="new-password" required minlength="12"></label>
    <button class="btn primary block">Criar conta</button>
    <button type="button" class="link" data-action="show-login">Já tenho conta</button>
  </form></div>`);
}
async function afterSignIn() {
  const { data: aal, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw error;
  if (aal.currentLevel === 'aal2') return afterAal2();
  return showMfa();
}
async function showMfa() {
  const { data: f, error } = await sb.auth.mfa.listFactors();
  if (error) throw error;
  const verified = (f?.totp || []).find((x) => x.status === 'verified');
  if (verified) {
    setScreen(`<div class="center"><form class="panel auth stack" data-form="mfa" data-factor="${esc(verified.id)}">
      <div><div class="brand-big">Verificação</div><p class="muted">Digite o código de 6 dígitos do seu app autenticador.</p></div>
      <label>Código<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>
      <button class="btn primary block">Confirmar</button>
      <button type="button" class="link" data-action="logout">Cancelar</button>
    </form></div>`);
    return;
  }
  for (const x of (f?.all || []).filter((x) => x.status === 'unverified')) await sb.auth.mfa.unenroll({ factorId: x.id });
  const { data, error: e2 } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Central ' + Date.now() });
  if (e2) throw e2;
  setScreen(`<div class="center"><form class="panel auth stack" data-form="mfa" data-factor="${esc(data.id)}">
    <div><div class="brand-big">Ativar 2FA</div><p class="muted">Escaneie o QR code no Google Authenticator, Authy ou Bitwarden. Depois digite o código.</p></div>
    <div class="qr"><img alt="QR code do 2FA" src="${esc(data.totp.qr_code)}"></div>
    <p class="small muted">Sem câmera? Chave manual: <span class="mono">${esc(data.totp.secret)}</span></p>
    <label>Código de 6 dígitos<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>
    <button class="btn primary block">Ativar e entrar</button>
    <button type="button" class="link" data-action="logout">Cancelar</button>
  </form></div>`);
}
async function afterAal2() {
  if (S.recovering) return showNewPassword();
  const { data: row, error } = await sb.from('vault_keys').select('*').maybeSingle();
  if (error) throw error;
  S.vaultRow = row;
  if (!row) {
    if (S.loginPassword) return createVaultFlow(S.loginPassword);
    return showVaultPassword();
  }
  if (S.loginPassword) {
    const pw = S.loginPassword;
    S.loginPassword = null;
    try { S.dk = await V.openWithPassword(row, pw); } catch { return showRecover(pw); }
    S.lastAuthAt = Date.now();
    return enterApp();
  }
  return enterApp(); // sem senha: abre só a parte pessoal; dinheiro e clientes pedem desbloqueio
}
function showVaultPassword() {
  setScreen(`<div class="center"><form class="panel auth stack" data-form="vaultpw">
    <div><div class="brand-big">Criar cofre</div><p class="muted">Digite sua senha da conta para criar o cofre de senhas. Ela protege a chave de criptografia.</p></div>
    <label>Senha da conta<input name="password" type="password" autocomplete="current-password" required></label>
    <button class="btn primary block">Criar cofre</button>
  </form></div>`);
}
async function createVaultFlow(password) {
  const { row, dk, recovery } = await V.createVault(password);
  S.loginPassword = null;
  const { data, error } = await sb.from('vault_keys').insert(row).select().single();
  if (error) throw error;
  S.vaultRow = data;
  S.dk = dk;
  S.lastAuthAt = Date.now();
  setScreen(`<div class="center"><form class="panel auth stack" data-form="recovery-done">
    <div><div class="brand-big">Chave de recuperação</div>
    <p class="muted">Se você esquecer a senha, esta chave é a única forma de abrir as senhas guardadas. Anote em papel ou guarde offline. <b>Ela não será mostrada de novo.</b></p></div>
    <div class="recovery mono">${esc(recovery)}</div>
    <div class="row"><button type="button" class="btn sm" data-action="copy" data-text="${esc(recovery)}">Copiar</button></div>
    <label class="check"><input type="checkbox" name="ok" required> Guardei a chave em local seguro</label>
    <button class="btn primary block">Continuar</button>
  </form></div>`);
}
function showRecover(pw) {
  setScreen(`<div class="center"><form class="panel auth stack" data-form="recover" data-pw="${pw ? '1' : ''}">
    <div><div class="brand-big">Recuperar cofre</div>
    <p class="muted">${pw ? 'Sua senha atual não abre o cofre (provavelmente foi redefinida).' : 'Use a chave de recuperação para voltar a abrir o cofre.'} Digite a chave de recuperação${pw ? '' : ' e a senha atual da conta'}.</p></div>
    <label>Chave de recuperação<textarea name="key" required placeholder="XXXX-XXXX-XXXX-…" autocapitalize="characters" spellcheck="false"></textarea></label>
    ${pw ? `<input type="hidden" name="password" value="${esc(pw)}">` : `<label>Senha atual da conta<input name="password" type="password" autocomplete="current-password" required></label>`}
    <button class="btn primary block">Recuperar</button>
    <button type="button" class="link" data-action="logout">Sair</button>
  </form></div>`);
}
function showLock(auto = false) {
  const bio = !!V.deviceInfo();
  setScreen(`<div class="center"><form class="panel auth stack" data-form="unlock">
    <div><div class="brand-big">Bloqueado</div><p class="muted">${esc(S.user?.email || '')}</p></div>
    ${bio ? `<button type="button" class="btn primary block" data-action="unlock-bio">Desbloquear com biometria</button>` : ''}
    <label>${bio ? 'Ou digite a senha' : 'Senha'}<input name="password" type="password" autocomplete="current-password" ${bio ? '' : 'required'}></label>
    <button class="btn ${bio ? '' : 'primary'} block">Desbloquear com senha</button>
    <div class="row between"><button type="button" class="link" data-action="show-recover">Usar chave de recuperação</button><button type="button" class="link" data-action="logout">Sair</button></div>
  </form></div>`);
  if (auto && bio) setTimeout(() => unlockBio(true), 250);
}
async function unlockBio(silent = false) {
  try {
    S.dk = await V.unlockBiometric();
    S.lastAuthAt = Date.now();
    await afterUnlock();
  } catch (e) {
    if (!silent) toast(hasPin() ? 'Biometria não funcionou. Use o PIN.' : 'Biometria não funcionou. Use a senha.', true);
  }
}
// Depois da senha/biometria: carrega a parte protegida e volta para a tela em que a pessoa estava.
async function afterUnlock() {
  if (!S.booted) return enterApp();
  await Promise.all([loadProtected(), MOD.loadLocked()]);
  route(); bump(); renderTimer(); autoTasks();
}
// Abas do Dashboard (tudo que é de sites e dinheiro, atrás da senha)
function dashTabs(a, id) {
  const cur = a === 'm' ? 'm/' + id : a === 'doc' ? 'projetos' : a;
  const tabs = [['painel', 'Visão geral'], ['clientes', 'Clientes'], ['projetos', 'Projetos'], ['leads', 'Lead Finder'], ['despesas', 'Despesas'], ['m/financas', 'Finanças'], ['m/seguranca', 'Segurança'], ['config', 'Configurar']];
  return `<nav class="dash-tabs" aria-label="Dashboard">${tabs.map(([k, n]) => `<a href="#/${k}" class="${cur === k ? 'on' : ''}">${n}</a>`).join('')}<button class="dash-lock" data-action="lock" title="Bloquear o Dashboard" aria-label="Bloquear o Dashboard"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></button></nav>`;
}
// Rotas que mostram dinheiro, clientes ou ajustes da conta
const PROTECTED_ROUTES = new Set(['painel', 'clientes', 'projetos', 'despesas', 'config', 'doc', 'leads']);
const isProtected = (a, id) => PROTECTED_ROUTES.has(a) || (a === 'm' && MOD.isLocked(id));
let bioTried = 0;
// PIN do Dashboard (8 dígitos, 02/12/2026): substitui a senha da conta para abrir o Dashboard.
// Criado na 1ª vez que o Dashboard é aberto; vale em todos os aparelhos (fica no vault_keys + vault_pin).
const hasPin = () => !!(S.vaultRow?.wrapped_key_pin && S.vaultRow?.pin_salt);
const pinInput = (name, label, auto = false) => `<label>${label}<input name="${name}" class="pin-input" type="password" inputmode="numeric" pattern="[0-9]{8}" minlength="8" maxlength="8" autocomplete="off" required${auto ? ' data-action-input="pin-auto" autofocus' : ''}></label>`;
function checkNewPin(d) {
  const pin = String(d.pin || '').trim();
  if (!V.pinFormatOk(pin)) throw new Error('O PIN precisa ter exatamente 8 números.');
  if (pin !== String(d.pin2 || '').trim()) throw new Error('Os dois PINs não conferem.');
  if (V.pinWeak(pin)) throw new Error('PIN fácil demais (números iguais ou em sequência). Escolha outro.');
  return pin;
}
// Grava um PIN novo protegendo a chave do cofre que já está aberta (S.dk).
async function savePin(pin) {
  if (!S.dk) throw new Error('Desbloqueie o Dashboard primeiro.');
  const { data: share, error } = await sb.rpc('central_pin_set', { p_pin: pin });
  if (error) throw error;
  const patch = await V.wrapWithPin(S.dk, pin, share);
  const r = await sb.from('vault_keys').update(patch).eq('user_id', S.user.id).select().single();
  if (r.error) throw r.error;
  S.vaultRow = r.data;
}
async function clearPinWrap() {
  const r = await sb.from('vault_keys').update({ pin_salt: null, wrapped_key_pin: null }).eq('user_id', S.user.id).select().single();
  if (!r.error) S.vaultRow = r.data;
}
const hhmm = (ts) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
// Confere o PIN no servidor (que conta as tentativas) e devolve a chave do cofre.
async function openWithPinOrThrow(pin) {
  if (!V.pinFormatOk(pin)) throw new Error('Digite os 8 números do PIN.');
  const { data, error } = await sb.rpc('central_pin_unlock', { p_pin: pin });
  if (error) throw error;
  if (!data?.ok) {
    if (data?.erased || data?.missing) {
      await clearPinWrap(); S.pinForgot = false;
      throw new Error(data.erased ? 'PIN errado 10 vezes: ele foi apagado. Confirme com a senha, a biometria ou a chave de recuperação e crie um PIN novo.' : 'PIN não encontrado. Crie um PIN novo.');
    }
    if (data?.locked_until && new Date(data.locked_until) > new Date()) throw new Error(`PIN errado muitas vezes. Tente de novo às ${hhmm(data.locked_until)}.`);
    const left = 5 - (data?.failed || 0);
    throw new Error(`PIN incorreto.${left > 0 ? ` Mais ${left} ${left === 1 ? 'tentativa' : 'tentativas'} antes de bloquear por um tempo.` : ''}`);
  }
  try { return await V.openWithPin(S.vaultRow, pin, data.share); }
  catch { await clearPinWrap(); throw new Error('Este PIN ficou desatualizado. Crie um PIN novo.'); }
}
// Senha da conta OU chave de recuperação (para quem não lembra a senha).
async function openWithSecret(secret) {
  secret = String(secret || '').trim();
  if (!secret) throw new Error('Digite a senha da conta ou a chave de recuperação.');
  try { return await V.openWithPassword(S.vaultRow, secret); } catch { /* tenta como chave de recuperação */ }
  try { return await V.openWithRecovery(S.vaultRow, secret); } catch { /* nenhuma das duas */ }
  throw new Error('Senha ou chave de recuperação incorreta.');
}
function vLocked(a) {
  const bio = !!V.deviceInfo();
  const what = { painel: 'o Dashboard', clientes: 'os clientes', projetos: 'os projetos de clientes', despesas: 'as despesas', config: 'os ajustes do Dashboard', doc: 'os documentos', leads: 'o Lead Finder' }[a] || 'esta área';
  const icon = '<div class="lock-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></div>';
  const back = '<a class="link" href="#/inicio">Voltar ao início</a>';
  // 1ª vez: criar o PIN (confirmando uma única vez com biometria, senha ou chave de recuperação)
  if (!hasPin() && !S.pinForgot) {
    return `<div class="center-in"><form class="card auth stack locked-card" data-form="pin-setup">${icon}
      <div><h2 style="margin:0">Crie seu PIN</h2><p class="muted" style="margin:4px 0 0">Daqui em diante o Dashboard abre com um PIN de 8 números, no lugar da senha da conta. Ele vale em todos os seus aparelhos.</p></div>
      ${pinInput('pin', 'PIN (8 números)', true)}
      ${pinInput('pin2', 'Repita o PIN')}
      <p class="muted small" style="margin:0">Só desta vez, confirme que é você${bio ? ' com a biometria ou' : ' com'} a senha da conta. Se não lembrar a senha, cole a chave de recuperação do cofre.</p>
      ${bio ? '<button type="button" class="btn primary block" data-action="pin-setup-bio">Confirmar com biometria e criar PIN</button>' : ''}
      <label>Senha da conta ou chave de recuperação<input name="secret" type="password" autocomplete="current-password" ${bio ? '' : 'required'}></label>
      <button class="btn ${bio ? '' : 'primary'} block">Criar PIN e abrir</button>
      <div class="row between"><span></span>${back}</div>
    </form></div>`;
  }
  // no celular com biometria, abre o pedido sozinho (no máximo uma vez a cada 20 s)
  if (bio && Date.now() - bioTried > 20000) { bioTried = Date.now(); setTimeout(() => unlockBio(true), 250); }
  // Esqueceu o PIN: senha da conta ou chave de recuperação, e depois cria um PIN novo
  if (S.pinForgot || !hasPin()) {
    return `<div class="center-in"><form class="card auth stack locked-card" data-form="unlock">${icon}
      <div><h2 style="margin:0">Esqueci o PIN</h2><p class="muted" style="margin:4px 0 0">Entre com a senha da conta ou a chave de recuperação do cofre. Depois você cria um PIN novo.</p></div>
      ${bio ? '<button type="button" class="btn primary block" data-action="unlock-bio">Desbloquear com biometria</button>' : ''}
      <label>Senha da conta ou chave de recuperação<input name="password" type="password" autocomplete="current-password" ${bio ? '' : 'required autofocus'}></label>
      <button class="btn ${bio ? '' : 'primary'} block">Desbloquear</button>
      <div class="row between">${hasPin() ? '<button type="button" class="link" data-action="pin-back">Voltar ao PIN</button>' : '<span></span>'}${back}</div>
    </form></div>`;
  }
  return `<div class="center-in"><form class="card auth stack locked-card" data-form="pin-unlock">${icon}
    <div><h2 style="margin:0">Dashboard protegido</h2><p class="muted" style="margin:4px 0 0">Digite seu PIN para ver ${what}.</p></div>
    <input name="pin" class="pin-input" type="password" inputmode="numeric" pattern="[0-9]{8}" minlength="8" maxlength="8" autocomplete="off" required data-action-input="pin-auto" autofocus aria-label="PIN de 8 números" placeholder="••••••••">
    <button class="btn primary block">Desbloquear</button>
    ${bio ? '<button type="button" class="btn block" data-action="unlock-bio">Usar biometria</button>' : ''}
    <div class="row between"><button type="button" class="link" data-action="pin-forgot">Esqueci o PIN</button>${back}</div>
  </form></div>`;
}
// Bloqueia só a parte protegida; os módulos pessoais continuam abertos.
function lock() {
  if (!S.dk) return;
  S.dk = null;
  clearTimeout(idleTimer);
  Object.assign(S, PROTECTED_EMPTY());
  LF.reset();
  MOD.lockReset();
  closeModal();
  if (S.booted) route(); else showLock(false);
}
async function logout() {
  SY.forget();
  try { await sb.auth.signOut(); } catch {}
  await V.disableBiometric();
  Object.assign(S, { user: null, vaultRow: null, dk: null, loginPassword: null, settings: null, reminders: [], booted: false }, PROTECTED_EMPTY());
  LF.reset();
  MOD.reset();
  closeModal();
  showLogin();
}
async function freshAuth() {
  if (S.dk && Date.now() - S.lastAuthAt < 45000) return true;
  if (V.deviceInfo()) {
    try { await V.confirmBiometric(); S.lastAuthAt = Date.now(); return true; } catch { /* cai para senha */ }
  }
  if (hasPin()) {
    const r = await askModal('Confirme seu PIN', `<form data-form="ask" class="stack">${pinInput('pin', 'PIN (8 números)')}<button class="btn primary block">Confirmar</button></form>`);
    if (!r) return false;
    try { await openWithPinOrThrow(String(r.pin || '').trim()); S.lastAuthAt = Date.now(); return true; } catch (e) { toast(friendly(e), true); return false; }
  }
  const r = await askModal('Confirme sua senha', `<form data-form="ask" class="stack"><label>Senha da conta ou chave de recuperação<input name="pw" type="password" autocomplete="current-password" required></label><button class="btn primary block">Confirmar</button></form>`);
  if (!r) return false;
  try { await openWithSecret(r.pw); S.lastAuthAt = Date.now(); return true; } catch (e) { toast(friendly(e), true); return false; }
}

/* a barra de baixo compacta ao rolar (nav-min), a barra de progresso e o voltar ao topo ficam no anim.js */
/* auto-bloqueio */
let idleTimer, hiddenAt = 0;
const bump = () => { clearTimeout(idleTimer); if (S.dk) idleTimer = setTimeout(lock, 5 * 60 * 1000); };
['click', 'keydown', 'touchstart'].forEach((ev) => addEventListener(ev, bump, { passive: true }));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (S.dk && hiddenAt && Date.now() - hiddenAt > 60000) lock();
});

/* ============ dados ============ */
// Dois níveis de acesso (02/12/2026): com a sessão (login + 2FA, que fica salva no aparelho) abrem os módulos pessoais;
// o que envolve dinheiro e clientes só carrega depois do desbloqueio (senha ou biometria), que também abre o cofre.
async function loadOpen() {
  const res = await Promise.all([sb.from('app_settings').select('*').maybeSingle(), sb.from('reminders').select('*').order('due_on', { ascending: true })]);
  for (const r of res) if (r.error) throw r.error;
  S.settings = res[0].data;
  S.reminders = res[1].data || [];
}
async function loadProtected() {
  const q = (t, col = 'created_at') => sb.from(t).select('*').order(col, { ascending: false });
  const res = await Promise.all([
    q('clients'), q('projects'), q('project_services'), q('payments'), q('expenses', 'spent_at'), q('project_links'),
    q('activity_log').limit(500), q('time_entries', 'worked_on'), q('site_checks', 'checked_at').limit(300),
    sb.from('lf_companies').select('id,name,next_action,next_action_at,status').limit(2000),
  ]);
  for (const r of res) if (r.error) throw r.error;
  [S.clients, S.projects, S.services, S.payments, S.expenses, S.links, S.log, S.timeEntries, S.checks, S.leadsLite] = res.map((r) => r.data || []);
  await ensureMonthly();
}
async function loadAll() { await Promise.all([loadOpen(), S.dk ? loadProtected() : null]); }
const PROTECTED_EMPTY = () => ({ clients: [], projects: [], services: [], payments: [], expenses: [], links: [], log: [], timeEntries: [], checks: [], leadsLite: [] });
// Cria as mensalidades que faltam (uma por projeto e mês, do início até o mês atual). Idempotente no banco.
async function ensureMonthly() {
  const cur = today().slice(0, 7), rows = [];
  for (const p of S.projects) {
    if (!(Number(p.monthly_fee) > 0) || !p.monthly_start) continue;
    let [y, m] = p.monthly_start.slice(0, 7).split('-').map(Number);
    const end = p.monthly_end ? p.monthly_end.slice(0, 7) : null;
    for (let i = 0; i < 120; i++) {
      const k = `${y}-${String(m).padStart(2, '0')}`;
      if (k > cur || (end && k > end)) break;
      const ref = k + '-01';
      if (!S.payments.some((x) => x.project_id === p.id && x.kind === 'mensalidade' && x.ref_month === ref))
        rows.push({ project_id: p.id, kind: 'mensalidade', amount: Number(p.monthly_fee), ref_month: ref, due_date: `${k}-${String(p.monthly_day || 10).padStart(2, '0')}` });
      if (++m > 12) { m = 1; y++; }
    }
  }
  if (!rows.length) return;
  const r = await sb.from('payments').upsert(rows, { onConflict: 'project_id,kind,ref_month', ignoreDuplicates: true });
  if (r.error) { console.warn('mensalidades', r.error); return; }
  const p = await sb.from('payments').select('*').order('created_at', { ascending: false });
  if (!p.error) S.payments = p.data || [];
}
async function save(table, id, obj) {
  const r = id ? await sb.from(table).update(obj).eq('id', id).select().single() : await sb.from(table).insert(obj).select().single();
  if (r.error) throw r.error;
  return r.data;
}
async function remove(table, id) {
  const r = await sb.from(table).delete().eq('id', id);
  if (r.error) throw r.error;
}
async function logEvent(client_id, project_id, event) {
  await sb.from('activity_log').insert({ client_id, project_id, event });
}
async function refresh() { await loadAll(); route(); }
const unlocked = () => !!S.dk;

/* ============ shell e rotas ============ */
const ICON = {
  treino: '<path d="M6 7v10M18 7v10M3 9v6M21 9v6M6 12h12"/>',
  escola: '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/>',
  dashboard: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  inicio: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  painel: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  clientes: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  projetos: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  despesas: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5c0-1 1-1.5 2.5-1.5s2.5.6 2.5 1.8c0 2.4-5 1.4-5 3.8 0 1.2 1 1.9 2.5 1.9s2.5-.6 2.5-1.5"/>',
  leads: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/><path d="M12 12l6.4-6.4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-.9-.6-1.3-.6-2.1 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="15" cy="7.5" r="1.2"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.8 2.8L16.5 9.5"/>',
  modulos: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  ajustes: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
};
// outro aparelho mudou algo: aplica o tema e redesenha, sem interromper quem está digitando
function applyRemote(keys) {
  window.CentralTheme.reload();
  dispatchEvent(new Event('central:sync'));
  if (!S.booted) return;
  renderTimer();
  if (!document.activeElement?.matches('input, textarea, select') && !document.querySelector('#modal form')) rerenderKeepScroll();
}
async function enterApp() {
  await SY.start(sb, applyRemote);
  window.CentralTheme.reload();
  dispatchEvent(new Event('central:sync'));
  await Promise.all([loadOpen(), S.dk ? loadProtected() : null, MOD.loadAll()]);
  // barra de baixo: o que mais se usa no dia a dia + Dashboard (tudo de sites/dinheiro, com senha) + todos os módulos
  const items = [['inicio', 'Início', '#/inicio'], ['treino', 'Treino', '#/m/treino'], ['escola', 'Escola', '#/m/escola'], ['dashboard', 'Dashboard', '#/painel'], ['modulos', 'Módulos', '#/m']];
  setScreen(`<div class="shell"><nav class="nav" aria-label="Principal"><div class="brand">Central</div>${items
    .map(([k, n, h]) => `<a href="${h}" data-nav="${k}" aria-label="${n}"><span class="nav-ic"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg></span><span class="nav-l">${n}</span></a>`).join('')}</nav><main id="view"></main><div id="timer" class="timer" hidden></div>${MOD.focusChip()}</div>`);
  S.booted = true;
  if (!location.hash || location.hash === '#' || location.hash === '#/painel') location.hash = '#/inicio';
  route();
  if (S.dk) { bump(); renderTimer(); autoTasks(); }
  MOD.afterEnter({ fresh: S.freshLogin });
  S.freshLogin = false;
}
/* tarefas automáticas ao abrir: backup diário no Drive e verificação diária dos sites */
async function autoTasks() {
  const err = sessionStorage.getItem('central.drive.error');
  if (err) { sessionStorage.removeItem('central.drive.error'); X.driveClearPending(); toast('Google Drive não conectou: ' + err, true); }
  try { if (S.settings?.drive_client_id && X.driveToken() && (X.drivePending() || driveDue())) await driveBackup(false); }
  catch (e) { toast(friendly(e), true); }
  try {
    const last = S.checks[0]?.checked_at;
    if (S.projects.some((p) => p.live_url) && (!last || Date.now() - new Date(last).getTime() > 20 * 3600e3)) await checkSites();
  } catch (e) { console.warn('verificação de sites', e); }
}
const driveDue = () => !!S.settings?.drive_client_id && (!S.settings.drive_last_backup || Date.now() - new Date(S.settings.drive_last_backup).getTime() > 22 * 3600e3);
function rerenderKeepScroll() { const y = scrollY; route(); scrollTo(0, y); }
async function checkSites(ids) {
  const { data, error } = await sb.functions.invoke('site-check', { body: { project_ids: ids || [] } });
  if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch { /* sem corpo */ } throw new Error(m); }
  S.checks = [...(data?.results || []), ...S.checks];
  if (S.booted) rerenderKeepScroll();
  return data?.results || [];
}
function latestChecks() {
  const m = new Map();
  for (const c of S.checks) if (!m.has(c.project_id)) m.set(c.project_id, c);
  for (const pid of [...m.keys()]) if (!projectOf(pid)?.live_url) m.delete(pid);
  return m;
}
/* cronômetro de horas: um por vez, guardado neste aparelho */
function renderTimer() {
  const el = $('#timer');
  if (!el) return;
  const t = X.timerGet();
  if (!t) { el.hidden = true; el.innerHTML = ''; return; }
  const p = projectOf(t.pid);
  el.hidden = false;
  el.innerHTML = `<i></i><a href="#/projetos/${esc(t.pid)}">${esc(p?.name || 'Projeto')}</a><b class="num" id="timer-clock">${X.fmtClock(Date.now() - t.start)}</b><button class="btn sm" data-action="timer-stop">Parar</button>`;
}
setInterval(() => { const t = X.timerGet(), c = $('#timer-clock'); if (t && c) c.textContent = X.fmtClock(Date.now() - t.start); }, 1000);
function route() {
  const view = $('#view');
  if (!view) return;
  const [, a, id, sub] = (location.hash || '#/inicio').split('/');
  const navKey = isProtected(a, id) ? 'dashboard' : a === 'm' && (id === 'treino' || id === 'escola') ? id : a === 'm' || a === 'lembretes' ? 'modulos' : 'inicio';
  document.querySelectorAll('[data-nav]').forEach((n) => { n.classList.toggle('on', n.dataset.nav === navKey); n.classList.toggle('locked', !S.dk && n.dataset.nav === 'dashboard'); });
  if (isProtected(a, id) && !S.dk) { view.innerHTML = vLocked(a === 'm' ? id : a); window.scrollTo(0, 0); return; }
  if (a === 'projetos' && id && id !== S.lastProj) S.ptab = 'resumo';
  if (a === 'clientes' && id && id !== S.lastCli) S.ctab = 'projetos';
  if (a === 'projetos') S.lastProj = id || null;
  if (a === 'clientes') S.lastCli = id || null;
  let html;
  try {
    if (a === 'clientes') html = id ? vClient(id) : vClients();
    else if (a === 'projetos') html = id ? vProject(id) : vProjects();
    else if (a === 'despesas') html = vExpenses();
    else if (a === 'config') html = vSettings();
    else if (a === 'ajustes') html = vGeneral();
    else if (a === 'doc') html = vDoc(id);
    else if (a === 'leads') html = LF.view(id);
    else if (a === 'lembretes') html = vReminders();
    else if (a === 'm') html = MOD.view(id, sub);
    else if (a === 'painel') html = vDashboard();
    else html = MOD.home();
    if (isProtected(a, id)) html = dashTabs(a, id) + html;
  } catch (e) { console.error(e); html = `<div class="empty">Algo deu errado ao montar esta tela.</div>`; }
  view.innerHTML = html;
  window.scrollTo(0, 0);
  const tab = view.querySelector('.dash-tabs a.on'); if (tab) tab.parentElement.scrollLeft = tab.offsetLeft - 16;
  afterRender(view);
}
addEventListener('hashchange', () => (window.centralNav ? window.centralNav(route) : route())); // centralNav (anim.js) faz a transição entre telas

/* ============ painel ============ */
function periodStart(p) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (p === 'semana') d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  else if (p === 'mes') d.setDate(1);
  else if (p === 'ano') d.setMonth(0, 1);
  else return '0000-00-00';
  return ymd(d);
}
function buildAlerts() {
  const t = today(), in7 = ymd(new Date(Date.now() + 7 * 864e5)), in30 = ymd(new Date(Date.now() + 30 * 864e5));
  const label = (pid) => { const p = projectOf(pid); const c = p && clientOf(p.client_id); return p ? `${p.name}${c ? ' · ' + c.name : ''}` : ''; };
  const out = [];
  for (const p of S.payments) {
    if (p.paid_at || !p.due_date) continue;
    if (p.due_date < t) out.push({ lvl: 'bad', href: `#/projetos/${p.project_id}`, txt: `Pagamento atrasado: ${brl(p.amount)} — ${label(p.project_id)} (venceu ${fmtDate(p.due_date)})` });
    else if (p.due_date <= in7) out.push({ lvl: 'warn', href: `#/projetos/${p.project_id}`, txt: `Pagamento vence ${fmtDate(p.due_date)}: ${brl(p.amount)} — ${label(p.project_id)}` });
  }
  for (const pr of S.projects) {
    if (isDone(pr) || !pr.due_date) continue;
    if (pr.due_date < t) out.push({ lvl: 'bad', href: `#/projetos/${pr.id}`, txt: `Prazo vencido (${fmtDate(pr.due_date)}): ${label(pr.id)}` });
    else if (pr.due_date <= in7) out.push({ lvl: 'warn', href: `#/projetos/${pr.id}`, txt: `Prazo chegando (${fmtDate(pr.due_date)}): ${label(pr.id)}` });
  }
  for (const s of S.services) {
    if (!s.expires_at) continue;
    if (s.expires_at < t) out.push({ lvl: 'bad', href: `#/projetos/${s.project_id}`, txt: `Vencido: ${s.label || SERVICE_KINDS[s.kind]} (${fmtDate(s.expires_at)}) — ${label(s.project_id)}` });
    else if (s.expires_at <= in30) out.push({ lvl: 'warn', href: `#/projetos/${s.project_id}`, txt: `Vence em breve: ${s.label || SERVICE_KINDS[s.kind]} (${fmtDate(s.expires_at)}) — ${label(s.project_id)}` });
  }
  for (const [pid, c] of latestChecks()) {
    if (!c.ok) out.push({ lvl: 'bad', href: `#/projetos/${pid}`, txt: `Site com problema: ${label(pid)} — ${c.error || 'sem resposta'}` });
    if (c.domain_expires && c.domain_expires <= in30) out.push({ lvl: c.domain_expires < t ? 'bad' : 'warn', href: `#/projetos/${pid}`, txt: `Domínio vence ${fmtDate(c.domain_expires)} — ${label(pid)}` });
  }
  if (driveDue()) out.push({ lvl: 'warn', href: '#/config', txt: 'Backup do dia no Google Drive ainda não foi enviado. Abra Ajustes > Backup.' });
  return out;
}
/* ---- gráficos interativos (SVG puro, sem bibliotecas) ---- */
const CH = { W: 640, H: 240, L: 14, R: 14, T: 20, B: 30 };
function smoothPath(pts, base) {
  if (pts.length < 2) return '';
  const f = (n) => n.toFixed(1);
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const y1 = Math.min(base, p1[1] + (p2[1] - p0[1]) / 6), y2 = Math.min(base, p2[1] - (p3[1] - p1[1]) / 6);
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)},${f(y1)} ${f(p2[0] - (p3[0] - p1[0]) / 6)},${f(y2)} ${f(p2[0])},${f(p2[1])}`;
  }
  return d;
}
function chartInner() {
  const { W, H, L, R, T, B } = CH, ms = S.chart.months, n = ms.length, base = H - B;
  const on = S.series;
  const max = Math.max(1, ...ms.flatMap((m) => [on.r ? m.r : 0, on.e ? m.e : 0]));
  const step = (W - L - R) / (n - 1);
  const xs = ms.map((_, i) => L + i * step);
  const y = (v) => T + (base - T) * (1 - v / max);
  const ys = { r: ms.map((m) => y(m.r)), e: ms.map((m) => y(m.e)) };
  Object.assign(S.chart, { xs, ys, step });
  const pr = xs.map((x, i) => [x, ys.r[i]]), pe = xs.map((x, i) => [x, ys.e[i]]);
  const lr = smoothPath(pr, base), le = smoothPath(pe, base);
  const grid = [0, 1, 2, 3].map((i) => { const gy = T + ((base - T) * i) / 3; return `<line class="gl" x1="${L}" x2="${W - R}" y1="${gy}" y2="${gy}"/>`; }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Recebido e despesas dos últimos meses">
    <defs><linearGradient id="gAr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--accent);stop-opacity:.45"/><stop offset="1" style="stop-color:var(--accent);stop-opacity:0"/></linearGradient>
    <linearGradient id="gLn" x1="0" x2="1"><stop offset="0" style="stop-color:var(--accent2)"/><stop offset="1" style="stop-color:var(--accent)"/></linearGradient></defs>
    ${grid}
    <rect id="cv-bar" x="0" y="${T - 6}" width="${step * 0.8}" height="${base - T + 6}" rx="${step * 0.4}"/>
    ${on.r ? `<path class="ar" d="${lr}L${xs[n - 1]},${base}L${xs[0]},${base}Z" fill="url(#gAr)"/><path class="ln r" pathLength="1" d="${lr}"/>` : ''}
    ${on.e ? `<path class="ln e" pathLength="1" d="${le}"/>` : ''}
    ${ms.map((m, i) => `<text class="ax" x="${xs[i]}" y="${H - 8}">${esc(m.n)}</text>`).join('')}
    <g class="sc" id="cv-sc"><line id="cv-line" y1="${T - 6}" y2="${base}" stroke-dasharray="3 4"/>
    ${on.r ? '<circle class="dot r" id="cv-dr" r="6"/>' : ''}${on.e ? '<circle class="dot e" id="cv-de" r="5"/>' : ''}</g>
    <rect class="hit" x="0" y="0" width="${W}" height="${H}"/></svg>
    <div class="tip" id="cv-tip"></div>`;
}
function setChartIndex(i) {
  const c = S.chart, svg = $('#chart svg');
  if (!svg || !c.xs) return;
  i = Math.max(0, Math.min(c.months.length - 1, i));
  c.i = i;
  const x = c.xs[i], m = c.months[i];
  $('#cv-bar')?.setAttribute('x', x - c.step * 0.4);
  const line = $('#cv-line'); if (line) { line.setAttribute('x1', x); line.setAttribute('x2', x); }
  for (const [id, k] of [['cv-dr', 'r'], ['cv-de', 'e']]) { const d = $('#' + id); if (d) { d.setAttribute('cx', x); d.setAttribute('cy', c.ys[k][i]); } }
  document.querySelectorAll('#chart .ax').forEach((a, j) => a.classList.toggle('on', j === i));
  const tip = $('#cv-tip');
  tip.innerHTML = `<b>${esc(m.full)}</b>${S.series.r ? `<span><i></i>Recebido ${brl(m.r)}</span>` : ''}${S.series.e ? `<span class="e"><i></i>Despesas ${brl(m.e)}</span>` : ''}`;
  const w = tip.offsetWidth, cw = $('#chart').clientWidth;
  tip.style.left = Math.max(w / 2, Math.min(cw - w / 2, (x / CH.W) * cw)) + 'px';
  const top = Math.min(...['r', 'e'].filter((k) => S.series[k]).map((k) => c.ys[k][i]));
  tip.style.top = Math.max(0, (top / CH.H) * svg.clientHeight - tip.offsetHeight - 6) + 'px';
}
const DONUT_COLORS = [1, 2, 3, 4, 5, 6, 7].map((n) => `var(--c${n})`);
function donutHTML(active) {
  const counts = STAGES.map(([k, n], i) => ({ k, n, c: active.filter((p) => p.stage === k).length, col: DONUT_COLORS[i % DONUT_COLORS.length], i }));
  const total = counts.reduce((a, x) => a + x.c, 0), C = 2 * Math.PI * 58, gap = total > 1 ? 5 : 0;
  let acc = 0;
  const segs = total ? counts.filter((x) => x.c).map((x) => {
    const len = (x.c / total) * C, vis = Math.max(0, len - gap);
    const s = `<circle class="seg" data-seg="${x.i}" data-n="${esc(x.n)}" data-c="${x.c}" cx="80" cy="80" r="58" style="color:${x.col};stroke:${x.col};animation-delay:${x.i * 70}ms" stroke-dasharray="${vis.toFixed(1)} ${(C - vis).toFixed(1)}" stroke-dashoffset="${(-acc).toFixed(1)}"/>`;
    acc += len; return s;
  }).join('') : '';
  return `<div class="donut"><svg viewBox="0 0 160 160" role="img" aria-label="Projetos por etapa"><circle class="trk" cx="80" cy="80" r="58"/>${segs}
    <text class="dn" id="dn-n" x="80" y="84">${total}</text><text class="dl" id="dn-l" x="80" y="102" data-d="em andamento">em andamento</text></svg>
    <div class="dlist">${counts.map((x) => `<a href="#/projetos" data-action="filter-stage" data-stage="${x.k}" data-seg="${x.i}"><i style="background:${x.col};box-shadow:0 0 8px ${x.col}"></i>${esc(x.n)}<span>${x.c}</span></a>`).join('')}</div></div>`;
}
function miniProjects(active) {
  const list = [...active].sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999')).slice(0, 3);
  if (!list.length) return '<div class="empty" style="grid-column:1/-1">Nenhum projeto em andamento.</div>';
  const C = 2 * Math.PI * 32, t = today();
  return list.map((p, i) => {
    const pct = Math.round((Math.max(0, STAGES.findIndex(([k]) => k === p.stage)) / (STAGES.length - 1)) * 100);
    const cl = clientOf(p.client_id);
    let badge = '<span class="badge">Sem prazo</span>';
    if (p.due_date) {
      const d = Math.round((new Date(p.due_date + 'T12:00:00') - new Date(t + 'T12:00:00')) / 864e5);
      badge = d < 0 ? `<span class="badge bad">${-d} dia${d === -1 ? '' : 's'} atrasado</span>` : `<span class="badge ${d <= 7 ? 'mid' : 'ok'}">${d === 0 ? 'Vence hoje' : d + ' dia' + (d === 1 ? '' : 's')}</span>`;
    }
    return `<a class="card pc reveal" style="--i:${i + 4}" href="#/projetos/${p.id}"><div class="ring"><svg viewBox="0 0 78 78"><defs><linearGradient id="gRing${i}" x1="0" x2="1"><stop offset="0" style="stop-color:var(--accent2)"/><stop offset="1" style="stop-color:var(--accent)"/></linearGradient></defs><circle class="t" cx="39" cy="39" r="32"/><circle class="p" cx="39" cy="39" r="32" stroke="url(#gRing${i})" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - pct / 100)).toFixed(1)}" style="--c:${C.toFixed(1)}"/></svg><b>${pct}%</b></div>
      <div class="nm">${esc(p.name)}</div><div class="cl">${esc(cl?.name || '')} · ${esc(STAGES.find(([k]) => k === p.stage)?.[1] || '')}</div>${badge}</a>`;
  }).join('');
}
/* ---- lembretes ---- */
const CLOSED_LEAD = ['venda_concluida', 'perdido', 'nao_contatar'];
function remWho(r) {
  if (r.project_id) { const p = projectOf(r.project_id); return p ? `<a href="#/projetos/${p.id}">${esc(p.name)}</a>` : ''; }
  if (r.client_id) { const c = clientOf(r.client_id); return c ? `<a href="#/clientes/${c.id}">${esc(c.name)}</a>` : ''; }
  if (r.company_id) return `<a href="#/leads/${r.company_id}">${esc(leadName(r.company_id))}</a>`;
  return '';
}
function dueBadge(d) {
  const t = today();
  if (d < t) return `<span class="badge bad">atrasado · ${fmtDate(d)}</span>`;
  if (d === t) return '<span class="badge mid">hoje</span>';
  const n = Math.round((new Date(d + 'T12:00:00') - new Date(t + 'T12:00:00')) / 864e5);
  return `<span class="badge">${n === 1 ? 'amanhã' : fmtDate(d)}</span>`;
}
function reminderCard(r) {
  const who = remWho(r);
  return `<div class="card rem-item ${r.done_at ? 'done' : ''}"><button class="tick" data-action="rem-done" data-id="${r.id}" aria-label="${r.done_at ? 'Reabrir' : 'Marcar como feito'}">${r.done_at ? '✓' : ''}</button>
    <div class="rem-b"><div class="t">${esc(r.title)}</div><div class="small muted">${r.done_at ? 'feito em ' + fmtDate(r.done_at) : dueBadge(r.due_on)}${r.remind_at && !r.done_at ? ' · ' + new Date(r.remind_at).toTimeString().slice(0, 5) : ''}${r.repeat && r.repeat !== 'none' ? ' · repete' : ''}${who ? ' · ' + who : ''}</div></div>
    <button class="btn sm" data-action="rem-edit" data-id="${r.id}">Editar</button></div>`;
}
function leadDueCard(l) {
  return `<a class="card rem-item" href="#/leads/${l.id}"><span class="tick lead" aria-hidden="true">L</span><div class="rem-b"><div class="t">${esc(l.next_action || 'Retomar contato')}</div><div class="small muted">${dueBadge(l.next_action_at)} · lead ${esc(l.name)}</div></div></a>`;
}
const pendingReminders = () => S.reminders.filter((r) => !r.done_at).sort((a, b) => a.due_on.localeCompare(b.due_on));
const leadsWithAction = () => S.leadsLite.filter((l) => l.next_action_at && !CLOSED_LEAD.includes(l.status)).sort((a, b) => a.next_action_at.localeCompare(b.next_action_at));
function vReminders() {
  const pend = pendingReminders(), leads = leadsWithAction(), done = S.reminders.filter((r) => r.done_at).sort((a, b) => b.done_at.localeCompare(a.done_at)).slice(0, 30);
  return `<div class="page-h"><div><a class="small" href="#/inicio">← Início</a><h1>Lembretes</h1></div><button class="btn primary" data-action="new-reminder">+ Lembrete</button></div>
  <div class="stack">${pend.map(reminderCard).join('') || '<div class="empty">Nenhum lembrete pendente.</div>'}</div>
  <div class="section"><h2>Próximas ações dos leads</h2><a class="small" href="#/leads">Lead Finder</a></div>
  <div class="stack">${leads.map(leadDueCard).join('') || '<div class="empty">Nenhum lead com próxima ação marcada. Use “Próxima ação / lembrete” na ficha do lead.</div>'}</div>
  <div class="section"><h2>Feitos</h2><button class="link" data-action="rem-toggle-done">${S.remDone ? 'esconder' : 'mostrar'}</button></div>
  ${S.remDone ? `<div class="stack">${done.map(reminderCard).join('') || '<div class="empty">Nada por aqui.</div>'}</div>` : ''}`;
}
function formReminder(r = {}, link = {}) {
  const v = (k) => esc(r[k] || link[k] || '');
  const plus = (n) => ymd(new Date(Date.now() + n * 864e5));
  const who = r.project_id || link.project_id ? `Projeto: ${esc(projectOf(r.project_id || link.project_id)?.name || '')}` : r.client_id || link.client_id ? `Cliente: ${esc(clientOf(r.client_id || link.client_id)?.name || '')}` : r.company_id || link.company_id ? `Lead: ${esc(leadName(r.company_id || link.company_id))}` : '';
  return `<form data-form="reminder" class="stack"><input type="hidden" name="id" value="${v('id')}"><input type="hidden" name="client_id" value="${v('client_id')}"><input type="hidden" name="project_id" value="${v('project_id')}"><input type="hidden" name="company_id" value="${v('company_id')}">
    ${who ? `<div class="muted small">${who}</div>` : ''}
    <label>O que fazer*<input name="title" required maxlength="200" value="${v('title')}" placeholder="Ex.: perguntar se gostou da demo"></label>
    ${!MOD.hasNewSchema() ? `<label>Quando*<input name="due_on" type="date" required value="${esc(r.due_on || plus(3))}"></label>` : `<div class="two"><label>Quando*<input name="due_on" type="date" required value="${esc(r.due_on || plus(3))}"></label>
    <label>Horário do aviso<input name="remind_time" type="time" value="${esc(r.remind_at ? new Date(r.remind_at).toTimeString().slice(0, 5) : '')}"></label></div>
    <label>Repetir<select name="repeat">${[['none', 'Não repetir'], ['daily', 'Todo dia'], ['weekly', 'Toda semana'], ['monthly', 'Todo mês']].map(([k, n]) => `<option value="${k}" ${(r.repeat || 'none') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <p class="small muted" style="margin:0">Com horário, o aviso chega como notificação no celular (ative em Ajustes > Notificações).</p>`}
    <div class="row">${[[1, 'Amanhã'], [3, 'Em 3 dias'], [7, 'Em 1 semana'], [30, 'Em 1 mês']].map(([n, l]) => `<button type="button" class="btn sm" data-action="rem-in" data-d="${plus(n)}">${l}</button>`).join('')}</div>
    <div class="row"><button class="btn primary">Salvar</button>${r.id ? `<button type="button" class="btn danger" data-action="rem-del" data-id="${r.id}">Excluir</button>` : ''}</div></form>`;
}
/* ---- meta do mês e mensalidades ---- */
function goalCard() {
  const goal = Number(S.settings?.monthly_goal || 0), ms = periodStart('mes');
  const got = sum(S.payments.filter((p) => p.paid_at && p.paid_at >= ms), (p) => p.amount);
  const mrr = sum(S.projects.filter((p) => monthlyActive(p)), (p) => p.monthly_fee);
  const late = S.payments.filter((p) => p.kind === 'mensalidade' && !p.paid_at && p.due_date && p.due_date < today()).length;
  const mes = new Date().toLocaleDateString('pt-BR', { month: 'long' });
  const pct = goal ? Math.min(100, (got / goal) * 100) : 0;
  return `<section class="card goal reveal" style="--i:3"><div class="row between"><h2>Meta de ${mes}</h2><a class="small" href="#/config">${goal ? 'alterar' : 'definir'}</a></div>
    ${goal ? `<div class="goal-v"><span class="num">${brl(got)}</span> <span class="muted">de ${brl(goal)}</span></div><div class="bar"><i style="--p:${pct.toFixed(1)}%"></i></div>
      <div class="muted small">${got >= goal ? 'Meta batida.' : 'Faltam ' + brl(goal - got) + '.'}</div>` : '<div class="muted small">Defina uma meta mensal em Ajustes para acompanhar aqui.</div>'}
    <div class="goal-m"><span>Mensalidades ativas</span><b class="num">${brl(mrr)}/mês</b></div>${late ? `<div class="small neg">${late} mensalidade${late === 1 ? '' : 's'} atrasada${late === 1 ? '' : 's'}</div>` : ''}</section>`;
}
/* cartões coloridos com minigráfico (últimos 8 meses) */
function sparkSVG(s, id) {
  const W = 200, H = 54, max = Math.max(1, ...s);
  const pts = s.map((v, i) => [(i * W) / (s.length - 1), H - 8 - (H - 22) * (v / max)]);
  const ln = smoothPath(pts, H);
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="sk${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--kc);stop-opacity:.55"/><stop offset="1" style="stop-color:var(--kc);stop-opacity:0"/></linearGradient></defs>
    <path class="sa" d="${ln}L${W},${H}L0,${H}Z" fill="url(#sk${id})"/><path class="sl" pathLength="1" vector-effect="non-scaling-stroke" d="${ln}"/></svg>`;
}
function kpi(i, kc, icon, label, value, series, invert = false) {
  const cur = series.at(-1), prev = series.at(-2);
  let d = '<span class="d">sem movimento</span>';
  if (prev) { const pc = Math.round(((cur - prev) / prev) * 100), good = invert ? pc <= 0 : pc >= 0; d = `<span class="d ${good ? 'up' : 'dn'}">${pc >= 0 ? '↑' : '↓'} ${Math.abs(pc)}%</span>`; }
  else if (cur) d = '<span class="d up">novo</span>';
  return `<div class="kpi reveal" style="--i:${i};--kc:var(--${kc})"><div class="kh"><span class="ki"><svg viewBox="0 0 24 24">${icon}</svg></span><span class="k">${label}</span></div>
    <div class="v">${value}</div><div class="dd">${d}<span>mês atual x anterior</span></div>${sparkSVG(series, i)}</div>`;
}
function vDashboard() {
  const start = periodStart(S.period);
  const inP = (d) => d && String(d).slice(0, 10) >= start;
  const rev = sum(S.payments.filter((p) => p.paid_at && inP(p.paid_at)), (p) => p.amount);
  const exp = sum(S.expenses.filter((e) => inP(e.spent_at)), (e) => e.amount);
  const receivable = sum(S.projects, balanceOf);
  const newProj = S.projects.filter((p) => inP(ymd(new Date(p.created_at)))).length;
  const delivered = S.projects.filter((p) => p.published_at && inP(p.published_at)).length;
  const newCli = S.clients.filter((c) => inP(ymd(new Date(c.created_at)))).length;
  const months = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i);
    const k = ymd(d).slice(0, 7);
    months.push({ k, n: d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''), full: d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }),
      r: sum(S.payments.filter((p) => p.paid_at && p.paid_at.slice(0, 7) === k), (p) => p.amount),
      e: sum(S.expenses.filter((x) => x.spent_at.slice(0, 7) === k), (x) => x.amount) });
  }
  S.series = S.series || { r: true, e: true };
  S.chart = { months, i: months.length - 1 };
  const active = S.projects.filter((p) => !isDone(p));
  const al = buildAlerts();
  const per = [['semana', 'Semana'], ['mes', 'Mês'], ['ano', 'Ano'], ['total', 'Total']];
  const last = months.slice(-8);
  const perMonth = (arr, fn) => last.map((m) => arr.filter((x) => String(fn(x) || '').slice(0, 7) === m.k).length);
  const cnt = (v, kind = 'brl') => `<span data-count="${v}" data-kind="${kind}">${kind === 'brl' ? brl(v) : v}</span>`;
  const hr = new Date().getHours();
  const greet = hr < 5 ? 'Boa noite' : hr < 12 ? 'Bom dia' : hr < 18 ? 'Boa tarde' : 'Boa noite';
  const nm = String(S.settings?.business_name || '').trim().split(/\s+/)[0];
  const light = window.CentralTheme?.get().resolved === 'light';
  const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return `<div class="page-h reveal"><div><div class="eyebrow">${esc(hoje)}</div><h1>Visão geral</h1></div>
  <div class="row"><div class="tabs">${per.map(([k, n]) => `<button class="tab ${S.period === k ? 'on' : ''}" data-action="period" data-p="${k}">${n}</button>`).join('')}</div>
    <button class="iconbtn" data-action="toggle-mode" aria-label="${light ? 'Usar tema escuro' : 'Usar tema claro'}" title="${light ? 'Tema escuro' : 'Tema claro'}"><svg viewBox="0 0 24 24">${light ? ICON.moon : ICON.sun}</svg></button>
    <a class="iconbtn" href="#/config" aria-label="Aparência" title="Aparência"><svg viewBox="0 0 24 24">${ICON.palette}</svg></a></div></div>
  <div class="dash">
    <div class="kpis">
      ${kpi(1, 'k1', ICON.despesas, 'Despesas', cnt(exp), last.map((m) => m.e), true)}
      ${kpi(2, 'k2', ICON.projetos, 'Projetos novos', cnt(newProj, 'int'), perMonth(S.projects, (p) => ymd(new Date(p.created_at))))}
      ${kpi(3, 'k3', ICON.check, 'Entregues', cnt(delivered, 'int'), perMonth(S.projects, (p) => p.published_at))}
      ${kpi(4, 'k4', ICON.clientes, 'Clientes novos', cnt(newCli, 'int'), perMonth(S.clients, (c) => ymd(new Date(c.created_at))))}
    </div>
    <section class="card hero reveal" style="--i:1"><div class="hero-h"><h2>Recebido x despesas</h2>
      <div class="row" style="gap:6px"><button class="sbtn ${S.series.r ? '' : 'off'}" data-action="series" data-s="r"><i></i>Recebido</button><button class="sbtn e ${S.series.e ? '' : 'off'}" data-action="series" data-s="e"><i></i>Despesas</button></div></div>
      <div class="chart" id="chart">${chartInner()}</div>
      <div class="hero-stats"><div class="hs"><div class="k">Faturamento</div><div class="v pos">${cnt(rev)}</div></div>
        <div class="hs mid"><div class="k">Lucro</div><div class="v ${rev - exp < 0 ? 'neg' : ''}">${cnt(rev - exp)}</div></div>
        <div class="hs"><div class="k">A receber</div><div class="v warn">${cnt(receivable)}</div></div></div></section>
    <div class="side">
      <div class="tiles">
        <a class="tile red reveal" style="--i:2" href="#/projetos"><div class="ic"><svg viewBox="0 0 24 24">${ICON.projetos}</svg></div><div><div class="n">${cnt(active.length, 'int')}</div><div class="l">Projetos em andamento</div></div></a>
        <div class="tile reveal" style="--i:3"><div class="ic"><svg viewBox="0 0 24 24"><path d="M12 3 2.5 20h19z"/><path d="M12 10v4M12 17.5h0"/></svg></div><div><div class="n ${al.length ? 'neg' : ''}">${cnt(al.length, 'int')}</div><div class="l">Alertas pendentes</div></div></div>
      </div>
      ${goalCard()}
      <section class="card donut-card reveal" style="--i:4"><h2>Projetos por etapa</h2>${donutHTML(active)}</section>
    </div>
    <div class="mini">${miniProjects(active)}</div>
    <section class="alerts reveal" style="--i:5"><div class="section" style="margin-top:4px"><h2>Alertas</h2></div>
      ${al.length ? `<div class="stack">${al.map((a) => `<a class="card alert ${a.lvl === 'bad' ? 'bad' : ''}" href="${esc(a.href)}">${esc(a.txt)}</a>`).join('')}</div>` : '<div class="empty">Nada pendente.</div>'}</section>
    <section class="rem reveal" style="--i:6"><div class="section" style="margin-top:4px"><h2>Lembretes</h2><div class="row" style="gap:12px"><a class="small" href="#/lembretes">ver todos</a><button class="btn sm" data-action="new-reminder">+ Lembrete</button></div></div>
      ${(() => { const items = [...pendingReminders().map((r) => [r.due_on, reminderCard(r)]), ...leadsWithAction().map((l) => [l.next_action_at, leadDueCard(l)])].sort((a, b) => a[0].localeCompare(b[0])).slice(0, 5); return items.length ? `<div class="stack">${items.map((x) => x[1]).join('')}</div>` : '<div class="empty">Nenhum lembrete. Crie um para não esquecer de retomar um cliente ou lead.</div>'; })()}</section>
  </div>`;
}
/* animações e interação pós-render */
function animateCounts(root) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelectorAll('[data-count]').forEach((el) => {
    const to = Number(el.dataset.count), fmt = el.dataset.kind === 'brl' ? brl : (v) => String(Math.round(v));
    if (!isFinite(to)) return;
    const t0 = performance.now(), dur = 900;
    const tick = (t) => { const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(to * e); if (p < 1 && el.isConnected) requestAnimationFrame(tick); else el.textContent = fmt(to); };
    requestAnimationFrame(tick);
  });
}
function afterRender(view) {
  animateCounts(view);
  if (S.chart && $('#chart')) requestAnimationFrame(() => setChartIndex(S.chart.i));
}
document.addEventListener('pointermove', (e) => {
  const t = e.target;
  if (!t.closest) return;
  const g = t.closest('.card,.stat,.tile,.btn,.panel');
  if (g) {
    const r = g.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    g.style.setProperty('--mx', x + 'px'); g.style.setProperty('--my', y + 'px');
  }
  if (t.closest('#chart') && S.chart?.xs) { const r = $('#chart svg').getBoundingClientRect(); setChartIndex(Math.round((((e.clientX - r.left) / r.width) * CH.W - CH.L) / S.chart.step)); }
  const nEl = $('#dn-n'), lEl = $('#dn-l');
  if (!nEl) return;
  const hot = t.closest('[data-seg]');
  document.querySelectorAll('.donut .hot').forEach((x) => { if (!hot || x.dataset.seg !== hot.dataset.seg) x.classList.remove('hot'); });
  if (hot) {
    document.querySelectorAll(`.donut [data-seg="${hot.dataset.seg}"]`).forEach((x) => x.classList.add('hot'));
    const s = $(`.donut .seg[data-seg="${hot.dataset.seg}"]`);
    nEl.textContent = s ? s.dataset.c : '0';
    lEl.textContent = s ? s.dataset.n : (STAGES[hot.dataset.seg]?.[1] || '');
  } else {
    nEl.textContent = S.projects.filter((p) => !isDone(p)).length;
    lEl.textContent = lEl.dataset.d;
  }
});

/* ============ clientes ============ */
function vClients() {
  return `<div class="page-h"><h1>Clientes</h1><button class="btn primary" data-action="new-client">+ Novo</button></div>
  ${S.clients.length ? `<div class="stack">${S.clients.map((c) => {
    const ps = S.projects.filter((p) => p.client_id === c.id);
    return `<a class="card" href="#/clientes/${c.id}"><div class="item"><div><div class="t">${esc(c.name)}</div><div class="muted small">${esc(c.company || '')}</div></div><span class="badge">${ps.length} projeto${ps.length === 1 ? '' : 's'}</span></div></a>`;
  }).join('')}</div>` : '<div class="empty">Nenhum cliente ainda. Toque em “+ Novo”.</div>'}`;
}
function waLink(phone, text) {
  let n = String(phone || '').replace(/\D/g, '');
  if (!n) return '';
  if (n.length <= 11) n = '55' + n;
  return `https://wa.me/${n}?text=${encodeURIComponent(text || '')}`;
}
function vClient(id) {
  const c = clientOf(id);
  if (!c) return '<div class="empty">Cliente não encontrado.</div>';
  const ps = S.projects.filter((p) => p.client_id === id);
  const ids = new Set(ps.map((p) => p.id));
  const tabs = [['projetos', 'Projetos'], ['pagamentos', 'Pagamentos'], ['arquivos', 'Arquivos'], ['historico', 'Histórico']];
  let body = '';
  if (S.ctab === 'projetos') {
    body = `<div class="row between"><span class="muted small">${ps.length} projeto(s)</span><button class="btn sm primary" data-action="new-project" data-client="${id}">+ Projeto</button></div>
    <div class="stack" style="margin-top:10px">${ps.map(projectCard).join('') || '<div class="empty">Sem projetos para este cliente.</div>'}</div>`;
  } else if (S.ctab === 'pagamentos') {
    const pays = S.payments.filter((p) => ids.has(p.project_id));
    body = `<div class="grid g3"><div class="stat"><div class="k">Contratado</div><div class="v">${brl(sum(ps, (p) => p.price))}</div></div><div class="stat"><div class="k">Recebido</div><div class="v pos">${brl(sum(pays.filter((p) => p.paid_at), (p) => p.amount))}</div></div><div class="stat"><div class="k">Saldo</div><div class="v warn">${brl(sum(ps, balanceOf))}</div></div></div>
    <div class="stack" style="margin-top:12px">${pays.map(paymentCard).join('') || '<div class="empty">Nenhum pagamento registrado.</div>'}</div>`;
  } else if (S.ctab === 'arquivos') {
    const ls = S.links.filter((l) => ids.has(l.project_id));
    body = `<div class="stack">${ls.map(linkCard).join('') || '<div class="empty">Nenhum arquivo. Adicione links dentro de cada projeto.</div>'}</div>`;
  } else {
    const lg = S.log.filter((l) => l.client_id === id);
    body = `<div class="stack">${lg.map(logCard).join('') || '<div class="empty">Sem histórico ainda.</div>'}</div>`;
  }
  const wa = waLink(c.whatsapp, `Olá, ${c.name}!`);
  return `<div class="page-h"><div><a class="small" href="#/clientes">← Clientes</a><h1>${esc(c.name)}</h1><div class="muted">${esc(c.company || '')}</div></div>
    <div class="row"><button class="btn sm" data-action="new-reminder" data-client="${id}">Lembrar</button><button class="btn sm" data-action="edit-client" data-id="${id}">Editar</button></div></div>
  <div class="card"><dl class="kv" style="margin:0">
    ${c.lead_id ? `<dt>Origem</dt><dd>Lead Finder · <a href="#/leads/${c.lead_id}">ver lead</a></dd>` : ''}
    ${c.whatsapp ? `<dt>WhatsApp</dt><dd>${esc(c.whatsapp)} ${wa ? `<a href="${esc(wa)}" target="_blank" rel="noopener noreferrer">abrir</a>` : ''}</dd>` : ''}
    ${c.email ? `<dt>E-mail</dt><dd><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></dd>` : ''}
    ${c.instagram ? `<dt>Instagram</dt><dd>${esc(c.instagram)}</dd>` : ''}
    ${c.notes ? `<dt>Notas</dt><dd>${esc(c.notes)}</dd>` : ''}
    <dt>Desde</dt><dd>${fmtDate(c.created_at)}</dd></dl></div>
  <div class="tabs">${tabs.map(([k, n]) => `<button class="tab ${S.ctab === k ? 'on' : ''}" data-action="ctab" data-tab="${k}">${n}</button>`).join('')}</div>${body}`;
}
function formClient(c = {}) {
  return `<form data-form="client" class="stack"><input type="hidden" name="id" value="${esc(c.id || '')}">
    <label>Nome*<input name="name" required value="${esc(c.name || '')}"></label>
    <label>Empresa<input name="company" value="${esc(c.company || '')}"></label>
    <div class="two"><label>WhatsApp<input name="whatsapp" inputmode="tel" value="${esc(c.whatsapp || '')}"></label><label>E-mail<input name="email" type="email" value="${esc(c.email || '')}"></label></div>
    <label>Instagram<input name="instagram" value="${esc(c.instagram || '')}"></label>
    <label>Observações<textarea name="notes">${esc(c.notes || '')}</textarea></label>
    <div class="row"><button class="btn primary">Salvar</button>${c.id ? `<button type="button" class="btn danger" data-action="del-client" data-id="${c.id}">Excluir</button>` : ''}</div></form>`;
}

/* ============ projetos ============ */
function stageBadge(pr) {
  const done = isDone(pr);
  return `<span class="badge ${done ? 'ok' : ''}">${done ? 'Concluído' : esc(STAGE_NAME[pr.stage] || pr.stage)}</span>`;
}
function projectCard(p) {
  const c = clientOf(p.client_id);
  const idx = STAGES.findIndex(([k]) => k === p.stage);
  return `<a class="card" href="#/projetos/${p.id}"><div class="item"><div><div class="t">${esc(p.name)}</div><div class="muted small">${esc(c?.name || '')}</div></div>${stageBadge(p)}</div>
    <div class="steps">${STAGES.map((_, i) => `<i class="${i < idx ? 'on' : i === idx ? 'now' : ''}"></i>`).join('')}</div>
    <div class="row between small"><span>${brl(p.price)} · recebido ${brl(paidOf(p.id))}</span><span class="muted">${p.due_date ? 'prazo ' + fmtDate(p.due_date) : ''}</span></div></a>`;
}
function vProjects() {
  const list = S.projects.filter((p) => !S.pfilter || p.stage === S.pfilter);
  return `<div class="page-h"><h1>Projetos</h1><button class="btn primary" data-action="new-project">+ Novo</button></div>
  <label>Etapa<select data-action-change="pfilter"><option value="">Todas</option>${STAGES.map(([k, n]) => `<option value="${k}" ${S.pfilter === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  ${list.length ? `<div class="stack">${list.map(projectCard).join('')}</div>` : '<div class="empty">Nenhum projeto aqui.</div>'}`;
}
function paymentCard(p) {
  const pr = projectOf(p.project_id);
  const late = !p.paid_at && p.due_date && p.due_date < today();
  const ref = p.kind === 'mensalidade' && p.ref_month ? ' ' + new Date(p.ref_month + 'T12:00:00').toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '') : '';
  return `<div class="card"><div class="item"><div><div class="t">${brl(p.amount)} <span class="badge">${PAY_KINDS[p.kind] || p.kind}${ref}</span> ${p.paid_at ? '<span class="badge ok">pago</span>' : late ? '<span class="badge bad">atrasado</span>' : '<span class="badge mid">pendente</span>'}</div>
    <div class="muted small">${esc(pr?.name || '')} ${p.paid_at ? '· pago em ' + fmtDate(p.paid_at) : p.due_date ? '· vence ' + fmtDate(p.due_date) : ''} ${p.method ? '· ' + esc(p.method) : ''}</div>${p.notes ? `<div class="small">${esc(p.notes)}</div>` : ''}</div>
    <div class="row">${!p.paid_at ? `<button class="btn sm primary" data-action="pay-today" data-id="${p.id}">Pago hoje</button><button class="btn sm" data-action="pix" data-id="${p.id}">Pix</button>` : ''}
    ${!p.paid_at && p.due_date ? `<a class="btn sm" target="_blank" rel="noopener noreferrer" href="${esc(gcal('Cobrar ' + brl(p.amount) + ' — ' + (pr?.name || ''), p.due_date, 'Pagamento do projeto ' + (pr?.name || '')))}">Agenda</a>` : ''}
    <button class="btn sm" data-action="edit-payment" data-id="${p.id}">Editar</button></div></div></div>`;
}
const linkCard = (l) => `<div class="card item"><div><div class="t">${esc(l.title)}</div><a class="small" target="_blank" rel="noopener noreferrer" href="${esc(safeUrl(l.url))}">${esc(l.url)}</a></div><button class="btn sm danger" data-action="del-link" data-id="${l.id}">Remover</button></div>`;
const logCard = (l) => `<div class="card"><div>${esc(l.event)}</div><div class="muted small">${fmtTs(l.created_at)}</div></div>`;
function gcal(title, date, details) {
  const d = String(date).slice(0, 10).replace(/-/g, '');
  const nx = ymd(new Date(new Date(date + 'T12:00:00').getTime() + 864e5)).replace(/-/g, '');
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${d}/${nx}&details=${encodeURIComponent(details || '')}`;
}
function vProject(id) {
  const p = projectOf(id);
  if (!p) return '<div class="empty">Projeto não encontrado.</div>';
  const c = clientOf(p.client_id);
  const paid = paidOf(id), bal = balanceOf(p);
  const chk = checklistOf(p);
  const tabs = [['resumo', 'Resumo'], ['onde', 'Onde está tudo'], ['pagamentos', 'Pagamentos'], ['entrega', `Entrega ${chk.done}/${chk.items.length}`], ['horas', 'Horas'], ['arquivos', 'Arquivos'], ['historico', 'Histórico']];
  const idx = STAGES.findIndex(([k]) => k === p.stage);
  const nextStage = STAGES[idx + 1];
  let body = '';
  if (S.ptab === 'resumo') {
    const nextPay = S.payments.filter((x) => x.project_id === id && !x.paid_at).sort((a, b) => String(a.due_date || '9').localeCompare(String(b.due_date || '9')))[0];
    const first = (c?.name || '').split(' ')[0];
    const msgs = [
      ['Demo pronta', `Olá, ${first}! A demo do site ${p.name} está pronta. Posso te mostrar?`],
      ['Cobrar pagamento', `Olá, ${first}! Segue o pagamento referente ao site ${p.name}: ${brl(nextPay ? nextPay.amount : bal)}${nextPay?.due_date ? ' (vencimento ' + fmtDate(nextPay.due_date) + ')' : ''}.${pixText(nextPay ? nextPay.amount : bal, nextPay?.id)}`],
      ['Site no ar', `Olá, ${first}! Seu site ${p.name} está no ar${p.live_url ? ': ' + p.live_url : '.'}`],
    ];
    body = `<div class="grid g3"><div class="stat"><div class="k">Valor</div><div class="v">${brl(p.price)}</div></div><div class="stat"><div class="k">Recebido</div><div class="v pos">${brl(paid)}</div></div><div class="stat"><div class="k">Saldo</div><div class="v warn">${brl(bal)}</div></div></div>
    <div class="card" style="margin-top:12px"><dl class="kv" style="margin:0">
      <dt>Etapa</dt><dd>${esc(STAGE_NAME[p.stage])}</dd>
      <dt>Prazo</dt><dd>${fmtDate(p.due_date)} ${p.due_date ? `<a target="_blank" rel="noopener noreferrer" href="${esc(gcal('Entrega: ' + p.name, p.due_date, 'Cliente: ' + (c?.name || '')))}">Google Agenda</a>` : ''}</dd>
      <dt>Demo</dt><dd>${p.demo_url ? `<a target="_blank" rel="noopener noreferrer" href="${esc(safeUrl(p.demo_url))}">${esc(p.demo_url)}</a>` : '—'}</dd>
      <dt>Site no ar</dt><dd>${p.live_url ? `<a target="_blank" rel="noopener noreferrer" href="${esc(safeUrl(p.live_url))}">${esc(p.live_url)}</a>` : '—'}</dd>
      <dt>Mensalidade</dt><dd>${Number(p.monthly_fee) > 0 ? `${brl(p.monthly_fee)}/mês · vence dia ${p.monthly_day || 10}${p.monthly_start ? ' · desde ' + fmtMonth(p.monthly_start) : ''}${p.monthly_end ? ' até ' + fmtMonth(p.monthly_end) : ''}${monthlyActive(p) ? '' : ' <span class="badge">inativa</span>'}` : '<span class="muted">não tem</span> <button class="link" data-action="edit-project" data-id="' + id + '">definir</button>'}</dd>
      <dt>Status do site</dt><dd>${siteStatus(p)}</dd>
      <dt>Publicado</dt><dd>${p.published_at ? fmtDate(p.published_at) + ' <button class="link" data-action="set-published" data-id="' + id + '" data-v="0">desmarcar</button>' : 'não <button class="link" data-action="set-published" data-id="' + id + '" data-v="1">marcar como publicado</button>'}</dd>
      ${p.notes ? `<dt>Escopo/notas</dt><dd>${esc(p.notes)}</dd>` : ''}</dl></div>
    <div class="section"><h2>Mensagens e documentos</h2></div>
    <div class="row">${c?.whatsapp ? msgs.map(([n, t]) => `<a class="btn sm" target="_blank" rel="noopener noreferrer" href="${esc(waLink(c.whatsapp, t))}">WhatsApp: ${n}</a>`).join('') : '<span class="muted small">Cadastre o WhatsApp do cliente para ver os atalhos.</span>'}
    <a class="btn sm" href="#/doc/${id}">Orçamento / contrato (PDF)</a>${nextPay || bal > 0 ? `<button class="btn sm" data-action="pix-project" data-id="${id}">Pix de ${brl(nextPay ? nextPay.amount : bal)}</button>` : ''}<button class="btn sm" data-action="pix-free" data-id="${id}">Pix com outro valor</button></div>
    <div class="section"><h2>Zona de perigo</h2></div><button class="btn danger sm" data-action="del-project" data-id="${id}">Excluir projeto</button>`;
  } else if (S.ptab === 'onde') {
    const ss = S.services.filter((s) => s.project_id === id);
    body = `<div class="row between"><span class="muted small">Senhas ficam criptografadas e só aparecem com confirmação.</span><button class="btn sm primary" data-action="new-service" data-project="${id}">+ Adicionar</button></div>
    <div class="stack" style="margin-top:10px">${ss.map(serviceCard).join('') || '<div class="empty">Cadastre domínio, hospedagem, GitHub, banco, e-mail… com login e senha de cada um.</div>'}</div>`;
  } else if (S.ptab === 'pagamentos') {
    const pays = S.payments.filter((x) => x.project_id === id);
    body = `<div class="row between"><span class="muted small">Recebido ${brl(paid)} de ${brl(p.price)}</span><div class="row"><button class="btn sm" data-action="pix-free" data-id="${id}">Gerar Pix</button><button class="btn sm primary" data-action="new-payment" data-project="${id}">+ Pagamento</button></div></div>
    <div class="stack" style="margin-top:10px">${pays.map(paymentCard).join('') || '<div class="empty">Nenhum pagamento registrado.</div>'}</div>`;
  } else if (S.ptab === 'entrega') {
    body = `<div class="row between"><span class="muted small">${chk.done} de ${chk.items.length} itens. O modelo da lista fica em Ajustes.</span></div>
    <div class="bar" style="margin:10px 0 14px"><i style="--p:${chk.items.length ? ((chk.done / chk.items.length) * 100).toFixed(1) : 0}%"></i></div>
    <div class="card checklist">${chk.items.map((it, i) => { const d = (p.checklist || {})[it]; return `<label class="ck"><input type="checkbox" data-action-change="check-item" data-id="${id}" data-i="${i}" ${d ? 'checked' : ''}><span>${esc(it)}</span>${d ? `<em class="muted small">${fmtDate(d)}</em>` : ''}</label>`; }).join('')}</div>`;
  } else if (S.ptab === 'horas') {
    const es = S.timeEntries.filter((e) => e.project_id === id);
    const min = sum(es, (e) => e.minutes), h = min / 60;
    const t = X.timerGet();
    body = `<div class="grid g3"><div class="stat"><div class="k">Horas</div><div class="v">${X.fmtHours(min)}</div></div><div class="stat"><div class="k">Valor por hora</div><div class="v">${h ? brl(Number(p.price) / h) : '—'}</div></div><div class="stat"><div class="k">Recebido por hora</div><div class="v">${h ? brl((paid + sum(S.payments.filter((x) => x.project_id === id && x.paid_at && x.kind === 'mensalidade'), (x) => x.amount)) / h) : '—'}</div></div></div>
    <div class="card" style="margin-top:12px"><div class="row between"><div><div class="t" style="font-weight:600">Cronômetro</div><div class="muted small">${t ? (t.pid === id ? 'Rodando neste projeto.' : 'Rodando em outro projeto.') : 'Conta o tempo enquanto você trabalha. Fica salvo neste aparelho até parar.'}</div></div>
      ${t && t.pid === id ? '<button class="btn primary" data-action="timer-stop">Parar e salvar</button>' : `<button class="btn primary" data-action="timer-start" data-id="${id}">Começar</button>`}</div></div>
    <form class="card stack" data-form="time" style="margin-top:12px"><input type="hidden" name="project_id" value="${id}"><div class="t" style="font-weight:600">Lançar horas</div>
      <div class="two"><label>Tempo*<input name="time" required placeholder="1h30, 45 ou 2:15"></label><label>Dia<input name="worked_on" type="date" value="${today()}"></label></div>
      <label>O que foi feito<input name="note" maxlength="500"></label><button class="btn">Lançar</button></form>
    <div class="stack" style="margin-top:12px">${es.map((e) => `<div class="card item"><div><div class="t">${X.fmtHours(e.minutes)} <span class="muted small">· ${fmtDate(e.worked_on)}</span></div>${e.note ? `<div class="small">${esc(e.note)}</div>` : ''}</div><button class="btn sm danger" data-action="del-time" data-id="${e.id}">Remover</button></div>`).join('') || '<div class="empty">Nenhuma hora lançada.</div>'}</div>`;
  } else if (S.ptab === 'arquivos') {
    const ls = S.links.filter((l) => l.project_id === id);
    body = `<div class="row between"><span class="muted small">Links para contrato, logo, briefing (Drive, etc.)</span><button class="btn sm primary" data-action="new-link" data-project="${id}">+ Link</button></div>
    <div class="stack" style="margin-top:10px">${ls.map(linkCard).join('') || '<div class="empty">Sem arquivos.</div>'}</div>`;
  } else {
    body = `<div class="stack">${S.log.filter((l) => l.project_id === id).map(logCard).join('') || '<div class="empty">Sem histórico.</div>'}</div>`;
  }
  return `<div class="page-h"><div><a class="small" href="#/projetos">← Projetos</a><h1>${esc(p.name)}</h1><a href="#/clientes/${p.client_id}" class="muted">${esc(c?.name || '')}</a></div>
    <div class="row"><button class="btn sm" data-action="new-reminder" data-project="${id}">Lembrar</button><button class="btn sm" data-action="edit-project" data-id="${id}">Editar</button></div></div>
  ${p.lead_id ? `<p class="muted small" style="margin:-8px 0 12px">Veio do Lead Finder · <a href="#/leads/${p.lead_id}">ver lead</a></p>` : ''}
  <div class="card"><div class="item"><div class="stack" style="flex:1"><div class="row">${stageBadge(p)}</div>
    <div class="steps">${STAGES.map((_, i) => `<i class="${i < idx ? 'on' : i === idx ? 'now' : ''}"></i>`).join('')}</div></div></div>
    <div class="row" style="margin-top:6px"><select data-action-change="stage" data-id="${id}" style="flex:1;margin:0">${STAGES.map(([k, n]) => `<option value="${k}" ${k === p.stage ? 'selected' : ''}>${n}</option>`).join('')}</select>
    ${nextStage ? `<button class="btn primary" data-action="next-stage" data-id="${id}">→ ${esc(nextStage[1])}</button>` : ''}</div>
    <p class="muted small" style="margin:8px 0 0">Pagamento final e publicação podem acontecer em qualquer ordem.</p></div>
  <div class="tabs">${tabs.map(([k, n]) => `<button class="tab ${S.ptab === k ? 'on' : ''}" data-action="ptab" data-tab="${k}">${n}</button>`).join('')}</div>${body}`;
}
const fmtMonth = (d) => new Date(String(d).slice(0, 7) + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '');
function checklistOf(p) {
  const tpl = Array.isArray(S.settings?.checklist_template) && S.settings.checklist_template.length ? S.settings.checklist_template : X.DEFAULT_CHECKLIST;
  const items = [...tpl, ...Object.keys(p.checklist || {}).filter((k) => !tpl.includes(k))];
  return { items, done: items.filter((k) => (p.checklist || {})[k]).length };
}
function siteStatus(p) {
  if (!p.live_url) return '<span class="muted">cadastre o link do site no ar para monitorar</span>';
  const c = latestChecks().get(p.id);
  const btn = `<button class="link" data-action="site-check" data-id="${p.id}">verificar agora</button>`;
  if (!c) return `<span class="muted">ainda não verificado</span> ${btn}`;
  const dom = c.domain_expires ? ` · domínio vence ${fmtDate(c.domain_expires)}` : '';
  return c.ok ? `<span class="badge ok">no ar</span> ${c.ms ? Math.round(c.ms) + ' ms · ' : ''}${c.https ? 'HTTPS ok' : '<span class="warn">sem HTTPS</span>'}${dom} <span class="muted small">(${fmtTs(c.checked_at)})</span> ${btn}`
    : `<span class="badge bad">com problema</span> ${esc(c.error || '')}${dom} <span class="muted small">(${fmtTs(c.checked_at)})</span> ${btn}`;
}
function pixText(amount, payId) {
  const st = S.settings;
  if (!st?.pix_key || !(amount > 0)) return st?.pix_key ? ' Chave Pix: ' + st.pix_key : '';
  try { return `\n\nPix copia e cola:\n${X.pixPayload({ key: st.pix_key, name: st.business_name, city: st.pix_city, amount, txid: payId ? payId.replace(/-/g, '').slice(0, 25) : '' })}`; }
  catch { return ' Chave Pix: ' + st.pix_key; }
}
// Pix com valor editável (02/12/2026): dá para cobrar a entrada, uma parcela ou qualquer valor, não só o total.
let pixCtx = null;
const parseBRL = (v) => {
  let t = String(v || '').replace(/[R$\s]/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = Math.round(Number(t) * 100) / 100;
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const brlInput = (n) => (n > 0 ? Number(n).toFixed(2).replace('.', ',') : '');
function pixBuild(amount, desc) {
  const st = S.settings, c = pixCtx;
  const txid = c.payId && Math.abs(amount - c.payAmount) < 0.005 ? c.payId.replace(/-/g, '').slice(0, 25) : '';
  const payload = X.pixPayload({ key: st.pix_key, name: st.business_name, city: st.pix_city, amount, txid });
  const pr = projectOf(c.projectId), cl = pr && clientOf(pr.client_id);
  const ref = String(desc || '').trim() || (pr ? 'site ' + pr.name : '');
  const msg = `Olá, ${(cl?.name || '').split(' ')[0]}! Segue o Pix${amount > 0 ? ' de ' + brl(amount) : ''}${ref ? ' referente a ' + ref : ''}.\n\nPix copia e cola:\n${payload}`;
  return { payload, msg, wa: cl?.whatsapp ? waLink(cl.whatsapp, msg) : '' };
}
function updatePix() {
  const m = $('#modal'); if (!pixCtx || !m.querySelector('.pix')) return;
  const amount = parseBRL(m.querySelector('[name=pix_amount]')?.value);
  const desc = m.querySelector('[name=pix_desc]')?.value;
  let r;
  try { r = pixBuild(amount, desc); } catch (e) { return toast(friendly(e), true); }
  m.querySelector('.pix .qr').innerHTML = X.qrSVG(r.payload);
  m.querySelector('[data-pix=val]').textContent = amount > 0 ? brl(amount) : 'Valor livre';
  m.querySelector('[data-pix=hint]').hidden = amount > 0;
  m.querySelector('[data-pix=code]').value = r.payload;
  m.querySelector('[data-pix=copy]').dataset.text = r.payload;
  const wa = m.querySelector('[data-pix=wa]'); if (wa && r.wa) wa.href = r.wa;
  m.querySelectorAll('[data-action=pix-set]').forEach((b) => b.classList.toggle('on', Math.abs(Number(b.dataset.v) - amount) < 0.005));
}
function showPix(amount, title, projectId, payId) {
  const st = S.settings;
  if (!st?.pix_key) { toast('Cadastre sua chave Pix em Ajustes primeiro.', true); location.hash = '#/config'; return; }
  const pr = projectOf(projectId);
  const pay = payId ? S.payments.find((x) => x.id === payId) : null;
  pixCtx = { projectId, payId: payId || '', payAmount: pay ? Number(pay.amount) : 0 };
  // atalhos de valor: o pagamento escolhido, os outros pendentes, o saldo, metade e o total
  const opts = [];
  const add = (label, v) => { v = Math.round(Number(v) * 100) / 100; if (v > 0 && !opts.some((o) => Math.abs(o[1] - v) < 0.005)) opts.push([label, v]); };
  if (pay) add(PAY_KINDS[pay.kind] || 'Pagamento', pay.amount);
  if (pr) {
    S.payments.filter((x) => x.project_id === pr.id && !x.paid_at && x.id !== payId).forEach((x) => add(PAY_KINDS[x.kind] || 'Pendente', x.amount));
    add('Saldo', balanceOf(pr));
    add('Metade', Number(pr.price) / 2);
    add('Total', pr.price);
  }
  const kindRef = pay ? (PAY_KINDS[pay.kind] || 'pagamento').toLowerCase() : '';
  const desc = pr ? `${kindRef ? kindRef + ' do ' : ''}site ${pr.name}` : title;
  let r;
  try { r = pixBuild(amount, desc); } catch (e) { return toast(friendly(e), true); }
  openModal('Cobrar com Pix', `<div class="pix stack"><div class="qr">${X.qrSVG(r.payload)}</div>
    <div style="text-align:center"><div class="num" style="font-size:1.7rem" data-pix="val">${amount > 0 ? brl(amount) : 'Valor livre'}</div><div class="muted small">${esc(title)}</div>
      <div class="muted small" data-pix="hint" ${amount > 0 ? 'hidden' : ''}>Sem valor: o cliente digita quanto vai pagar no app do banco.</div></div>
    <div class="two"><label>Valor (R$)<input name="pix_amount" inputmode="decimal" autocomplete="off" placeholder="Ex.: 300,00" value="${esc(brlInput(amount))}" data-action-input="pix-amount"></label>
      <label>Referente a<input name="pix_desc" maxlength="80" value="${esc(desc)}" data-action-input="pix-amount"></label></div>
    ${opts.length ? `<div class="row" style="flex-wrap:wrap">${opts.map(([n, v]) => `<button type="button" class="btn sm${Math.abs(v - amount) < 0.005 ? ' on' : ''}" data-action="pix-set" data-v="${v}">${esc(n)} · ${brl(v)}</button>`).join('')}</div>` : ''}
    <label>Pix copia e cola<textarea readonly class="mono small" rows="4" data-pix="code">${esc(r.payload)}</textarea></label>
    <div class="row"><button class="btn primary" data-action="copy" data-pix="copy" data-text="${esc(r.payload)}">Copiar código</button>${r.wa ? `<a class="btn" target="_blank" rel="noopener noreferrer" data-pix="wa" href="${esc(r.wa)}">Enviar no WhatsApp</a>` : ''}</div>
    <p class="muted small" style="margin:0">Recebedor: ${esc(st.business_name || '—')} · ${esc(st.pix_city || 'cidade não informada')}. O valor já vai preenchido no app do banco. Confira o nome e a cidade em Ajustes.</p></div>`);
  const i = $('#modal [name=pix_amount]'); if (i && amount > 0) i.blur();
}
function formProject(p = {}, presetClient = '') {
  const cid = p.client_id || presetClient;
  return `<form data-form="project" class="stack"><input type="hidden" name="id" value="${esc(p.id || '')}">
    <label>Cliente*<select name="client_id" required><option value="">Selecione…</option>${S.clients.map((c) => `<option value="${c.id}" ${c.id === cid ? 'selected' : ''}>${esc(c.name)}${c.company ? ' — ' + esc(c.company) : ''}</option>`).join('')}</select></label>
    <label>Nome do projeto*<input name="name" required value="${esc(p.name || '')}" placeholder="Ex.: Site da doceria"></label>
    <div class="two"><label>Valor (R$)<input name="price" type="number" step="0.01" min="0" inputmode="decimal" value="${esc(p.price ?? '')}"></label><label>Prazo<input name="due_date" type="date" value="${esc(p.due_date || '')}"></label></div>
    <label>Etapa<select name="stage">${STAGES.map(([k, n]) => `<option value="${k}" ${k === (p.stage || 'demo') ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>Link da demo<input name="demo_url" value="${esc(p.demo_url || '')}" placeholder="GitHub Pages ou arquivo"></label>
    <label>Link do site no ar<input name="live_url" value="${esc(p.live_url || '')}" placeholder="https://… (usado no monitor do site)"></label>
    <fieldset class="fs"><legend>Mensalidade (manutenção/hospedagem)</legend>
      <div class="two"><label>Valor por mês (R$)<input name="monthly_fee" type="number" step="0.01" min="0" inputmode="decimal" value="${esc(p.monthly_fee ?? '')}" placeholder="vazio = sem mensalidade"></label><label>Dia do vencimento<input name="monthly_day" type="number" min="1" max="28" value="${esc(p.monthly_day ?? '')}" placeholder="10"></label></div>
      <div class="two"><label>Cobrar a partir de<input name="monthly_start" type="month" value="${esc((p.monthly_start || '').slice(0, 7))}"></label><label>Até (opcional)<input name="monthly_end" type="month" value="${esc((p.monthly_end || '').slice(0, 7))}"></label></div>
      <p class="muted small" style="margin:0">A Central cria a cobrança de cada mês sozinha, a partir do mês escolhido.</p></fieldset>
    <label>Escopo / notas<textarea name="notes">${esc(p.notes || '')}</textarea></label>
    <button class="btn primary">Salvar</button></form>`;
}

/* ============ serviços (cofre) ============ */
function serviceCard(s) {
  const k = SERVICE_KINDS[s.kind] || 'Outro';
  const exp = s.expires_at ? (s.expires_at < today() ? `<span class="badge bad">venceu ${fmtDate(s.expires_at)}</span>` : `<span class="badge">vence ${fmtDate(s.expires_at)}</span>`) : '';
  return `<div class="card"><div class="item"><div><div class="t">${esc(s.label || k)} <span class="badge">${esc(k)}</span> ${exp}</div><div class="muted small">${esc(s.provider || '')}</div></div>
    <button class="btn sm" data-action="edit-service" data-id="${s.id}">Editar</button></div>
    <dl class="kv" style="margin:10px 0 0">
    ${s.url ? `<dt>Link</dt><dd><a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.url)}</a></dd>` : ''}
    ${s.username ? `<dt>Usuário</dt><dd>${esc(s.username)} <button class="link" data-action="copy" data-text="${esc(s.username)}">copiar</button></dd>` : ''}
    ${s.secret_ciphertext ? `<dt>Senha</dt><dd><span class="secret" id="sec-${s.id}">••••••••</span> <button class="link" data-action="reveal" data-id="${s.id}">mostrar</button> <button class="link" data-action="copy-secret" data-id="${s.id}">copiar</button><div id="secnote-${s.id}" class="small muted"></div></dd>` : ''}
    ${s.notes ? `<dt>Notas</dt><dd>${esc(s.notes)}</dd>` : ''}</dl></div>`;
}
async function openServiceForm(s = {}, projectId = '') {
  let sec = { p: '', n: '' };
  if (s.id && s.secret_ciphertext) {
    if (!(await freshAuth())) return;
    try { sec = await V.decryptSecret(S.dk, s.id, s.secret_ciphertext, s.secret_iv); } catch { toast('Não foi possível abrir esta senha', true); return; }
  }
  openModal(s.id ? 'Editar acesso' : 'Novo acesso', `<form data-form="service" class="stack"><input type="hidden" name="id" value="${esc(s.id || '')}"><input type="hidden" name="project_id" value="${esc(s.project_id || projectId)}">
    <div class="two"><label>Tipo<select name="kind">${Object.entries(SERVICE_KINDS).map(([k, n]) => `<option value="${k}" ${k === (s.kind || 'dominio') ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>Nome<input name="label" value="${esc(s.label || '')}" placeholder="Ex.: Registro.br"></label></div>
    <label>Onde está cadastrado (provedor)<input name="provider" value="${esc(s.provider || '')}"></label>
    <label>Link de acesso<input name="url" value="${esc(s.url || '')}"></label>
    <label>Usuário / login<input name="username" autocomplete="off" value="${esc(s.username || '')}"></label>
    <label>Senha (criptografada)<input name="password" type="text" autocomplete="off" spellcheck="false" value="${esc(sec.p || '')}"></label>
    <label>Notas secretas (criptografadas: 2FA, recuperação…)<textarea name="secretnote" autocomplete="off">${esc(sec.n || '')}</textarea></label>
    <label>Vencimento (domínio, hospedagem…)<input name="expires_at" type="date" value="${esc(s.expires_at || '')}"></label>
    <label>Observações (NÃO criptografadas — não coloque senhas aqui)<textarea name="notes">${esc(s.notes || '')}</textarea></label>
    <div class="row"><button class="btn primary">Salvar</button>${s.id ? `<button type="button" class="btn danger" data-action="del-service" data-id="${s.id}">Excluir</button>` : ''}</div></form>`);
}
async function getSecret(id) {
  const s = S.services.find((x) => x.id === id);
  if (!s?.secret_ciphertext) return null;
  if (!(await freshAuth())) return null;
  try { return await V.decryptSecret(S.dk, id, s.secret_ciphertext, s.secret_iv); } catch { toast('Não foi possível abrir esta senha', true); return null; }
}

/* ============ despesas ============ */
function vExpenses() {
  const total = sum(S.expenses, (e) => e.amount);
  return `<div class="page-h"><h1>Despesas</h1><button class="btn primary" data-action="new-expense">+ Nova</button></div>
  <div class="grid"><div class="stat"><div class="k">Total</div><div class="v">${brl(total)}</div></div><div class="stat"><div class="k">Este mês</div><div class="v">${brl(sum(S.expenses.filter((e) => e.spent_at >= periodStart('mes')), (e) => e.amount))}</div></div></div>
  <div class="stack" style="margin-top:12px">${S.expenses.map((e) => { const pr = projectOf(e.project_id); return `<div class="card item"><div><div class="t">${esc(e.description)} ${e.category ? `<span class="badge">${esc(e.category)}</span>` : ''}</div><div class="muted small">${fmtDate(e.spent_at)} ${pr ? '· ' + esc(pr.name) : ''}</div></div><div class="row"><b>${brl(e.amount)}</b><button class="btn sm" data-action="edit-expense" data-id="${e.id}">Editar</button></div></div>`; }).join('') || '<div class="empty">Nenhuma despesa registrada (domínio, hospedagem, ferramentas…).</div>'}</div>`;
}
function formExpense(e = {}) {
  return `<form data-form="expense" class="stack"><input type="hidden" name="id" value="${esc(e.id || '')}">
    <label>Descrição*<input name="description" required value="${esc(e.description || '')}" placeholder="Ex.: Domínio .com.br"></label>
    <div class="two"><label>Valor (R$)*<input name="amount" type="number" step="0.01" min="0" required inputmode="decimal" value="${esc(e.amount ?? '')}"></label><label>Data<input name="spent_at" type="date" required value="${esc(e.spent_at || today())}"></label></div>
    <div class="two"><label>Categoria<input name="category" value="${esc(e.category || '')}" placeholder="domínio, hospedagem…"></label>
    <label>Projeto<select name="project_id"><option value="">— geral —</option>${S.projects.map((p) => `<option value="${p.id}" ${p.id === e.project_id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label></div>
    <div class="row"><button class="btn primary">Salvar</button>${e.id ? `<button type="button" class="btn danger" data-action="del-expense" data-id="${e.id}">Excluir</button>` : ''}</div></form>`;
}

/* ============ pagamentos / links ============ */
function formPayment(p = {}, projectId = '') {
  return `<form data-form="payment" class="stack"><input type="hidden" name="id" value="${esc(p.id || '')}"><input type="hidden" name="project_id" value="${esc(p.project_id || projectId)}">
    <div class="two"><label>Tipo<select name="kind">${Object.entries(PAY_KINDS).map(([k, n]) => `<option value="${k}" ${k === (p.kind || 'entrada') ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>Valor (R$)*<input name="amount" type="number" step="0.01" min="0" required inputmode="decimal" value="${esc(p.amount ?? '')}"></label></div>
    <div class="two"><label>Vencimento<input name="due_date" type="date" value="${esc(p.due_date || '')}"></label><label>Pago em<input name="paid_at" type="date" value="${esc(p.paid_at || '')}"></label></div>
    <label>Forma (Pix, cartão…)<input name="method" value="${esc(p.method || '')}"></label>
    <label>Observações<textarea name="notes">${esc(p.notes || '')}</textarea></label>
    <div class="row"><button class="btn primary">Salvar</button>${p.id ? `<button type="button" class="btn danger" data-action="del-payment" data-id="${p.id}">Excluir</button>` : ''}</div></form>`;
}

/* ============ orçamento / contrato (imprimir → PDF) ============ */
function vDoc(id) {
  const p = projectOf(id);
  if (!p) return '<div class="empty">Projeto não encontrado.</div>';
  const c = clientOf(p.client_id) || {};
  const st = S.settings || {};
  const ent = S.payments.filter((x) => x.project_id === id && x.kind === 'entrada');
  const entAmt = ent.length ? sum(ent, (x) => x.amount) : 0;
  const isC = S.doctype === 'contrato';
  const who = st.business_name || 'Prestador';
  const parts = `<table><tr><th>Contratado</th><th>Contratante</th></tr><tr><td>${esc(who)}<br>${st.business_doc ? 'CPF/CNPJ: ' + esc(st.business_doc) + '<br>' : ''}${esc(st.business_email || '')} ${esc(st.business_whatsapp || '')}</td><td>${esc(c.name || '')}${c.company ? ' — ' + esc(c.company) : ''}<br>${esc(c.email || '')} ${esc(c.whatsapp || '')}</td></tr></table>`;
  const valor = `<h2>Valor e pagamento</h2><p>Valor total: <b>${brl(p.price)}</b>${entAmt ? `, sendo <b>${brl(entAmt)}</b> de entrada para início da produção e o restante na confirmação/publicação` : ', com forma de pagamento a combinar (entrada e saldo)'}.${st.pix_key ? ` Chave Pix: <b>${esc(st.pix_key)}</b>.` : ''}</p>`;
  const prazo = `<h2>Prazo</h2><p>${p.due_date ? 'Entrega prevista até <b>' + fmtDate(p.due_date) + '</b>, desde que o contratante envie textos, imagens e acessos necessários em tempo hábil.' : 'Prazo a combinar após a aprovação da demonstração.'}</p>`;
  const escopo = `<h2>Escopo</h2><p>${p.notes ? esc(p.notes).replace(/\n/g, '<br>') : 'Criação do site “' + esc(p.name) + '”, conforme demonstração apresentada ao contratante.'}</p>`;
  const clausulas = `<h2>Condições</h2><ol>
    <li>O trabalho segue as etapas: demonstração, aprovação, pagamento inicial, produção, confirmação, pagamento final e publicação.</li>
    <li>Alterações fora do escopo acordado serão orçadas à parte.</li>
    <li>Após o pagamento integral, o contratante recebe o direito de uso do site entregue. O contratado poderá exibir o projeto em seu portfólio.</li>
    <li>O contratante é responsável pelo conteúdo (textos, marcas e imagens) que fornecer.</li>
    <li>Domínio e hospedagem, quando não incluídos, são custos do contratante.</li></ol>
    <p class="meta">Modelo simples. Revise e adapte antes de assinar.</p>`;
  return `<div class="page-h no-print"><div><a class="small" href="#/projetos/${id}">← Projeto</a><h1>${isC ? 'Contrato' : 'Orçamento'}</h1></div>
    <div class="row"><button class="btn sm ${isC ? '' : 'primary'}" data-action="doctype" data-t="orcamento">Orçamento</button><button class="btn sm ${isC ? 'primary' : ''}" data-action="doctype" data-t="contrato">Contrato</button><button class="btn sm primary" data-action="print">Imprimir / salvar PDF</button></div></div>
  <div class="doc"><h1>${isC ? 'Contrato de prestação de serviços — criação de site' : 'Orçamento — criação de site'}</h1>
  <p class="meta">Projeto: ${esc(p.name)} · Emitido em ${fmtDate(today())}${isC ? '' : ' · Validade: 7 dias'}</p>${parts}${escopo}${valor}${prazo}${isC ? clausulas : ''}
  ${isC ? `<div class="sig"><div>${esc(who)}</div><div>${esc(c.name || 'Contratante')}</div></div>` : '<p class="meta" style="margin-top:24px">Para aprovar, responda esta mensagem confirmando o orçamento.</p>'}</div>`;
}

/* ============ ajustes ============ */
function vAppearance() {
  const T = window.CentralTheme;
  if (!T) return '';
  const t = T.get();
  const seg = (list, cur, action) => `<div class="tabs">${list.map(([k, n]) => `<button class="tab ${cur === k ? 'on' : ''}" data-action="${action}" data-v="${k}">${n}</button>`).join('')}</div>`;
  return `<div class="section"><h2>Aparência</h2></div>
  <div class="card stack">
    <div class="ap-row"><div><div class="t" style="font-weight:600">Tema</div><div class="muted small">Automático segue o aparelho.</div></div>${seg(T.MODES, t.mode, 'set-mode')}</div>
    <div><div class="t" style="font-weight:600">Cor de destaque</div><div class="muted small">Vale para este aparelho.</div>
      <div class="acc-row">${T.ACCENTS.map(([k, n]) => `<button class="acc ${t.accent === k ? 'on' : ''}" data-action="set-accent" data-v="${k}" aria-pressed="${t.accent === k}"><i class="acc-dot acc-${k}" aria-hidden="true"></i><span>${n}</span></button>`).join('')}</div></div>
    <div class="ap-row"><div><div class="t" style="font-weight:600">Animações</div><div class="muted small">Paradas gastam menos bateria e deixam tudo mais quieto.</div></div>${seg(T.MOTIONS, t.motion, 'set-motion')}</div>
  </div>`;
}
function setTheme(k, v, el, ev) {
  const T = window.CentralTheme;
  if (!T) return;
  const r = el.getBoundingClientRect();
  T.set(k, v, { x: ev?.clientX || r.left + r.width / 2, y: ev?.clientY || r.top + r.height / 2 });
  const y = scrollY;
  route();
  scrollTo(0, y);
}
// Ajustes gerais (sem senha): aparência, tela inicial, notificações e conta
function vGeneral() {
  const chev = '<svg class="g-chev" viewBox="0 0 8 13" aria-hidden="true"><path d="M1.5 1.5 6.5 6.5l-5 5"/></svg>';
  return `<div class="page-h"><h1>Ajustes</h1></div>
  ${vAppearance()}
  <div class="section"><h2>Tela inicial</h2></div>
  ${MOD.homeSettingsHTML()}
  <div class="section"><h2>Notificações</h2></div>
  ${MOD.pushSettingsHTML()}
  <div class="section"><h2>Dashboard</h2></div>
  <a class="card item" href="#/config"><div><div class="t">Ajustes do Dashboard</div><div class="muted small">Dados de orçamento e Pix, metas, segurança e backup.${S.dk ? '' : ' Pede PIN ou biometria.'}</div></div>${chev}</a>
  <div class="section"><h2>Conta</h2></div>
  <div class="card stack">
    <div class="item"><div><div class="t">${esc(S.user?.email || '')}</div><div class="muted small">Sair apaga a biometria deste aparelho.</div></div><button class="btn sm danger" data-action="logout">Sair</button></div>
    ${S.dk ? '<div class="item"><div><div class="t">Bloquear o Dashboard</div><div class="muted small">Os módulos pessoais continuam abertos.</div></div><button class="btn sm" data-action="lock">Bloquear</button></div>' : ''}
  </div>`;
}
// Ajustes do Dashboard (atrás da senha): negócio, segurança e backup
function vSettings() {
  const st = S.settings || {};
  const bio = V.deviceInfo();
  return `<div class="page-h"><h1>Ajustes do Dashboard</h1><a class="btn sm" href="#/ajustes">Ajustes gerais</a></div>
  <p class="muted small" style="margin:0 4px 6px">Aparência, tela inicial, notificações e conta ficam em Ajustes gerais, sem senha.</p>
  <div class="section"><h2>Dados para orçamento e contrato</h2></div>
  <form class="card stack" data-form="settings">
    <label>Seu nome / marca<input name="business_name" value="${esc(st.business_name || '')}"></label>
    <div class="two"><label>WhatsApp<input name="business_whatsapp" value="${esc(st.business_whatsapp || '')}"></label><label>E-mail<input name="business_email" type="email" value="${esc(st.business_email || '')}"></label></div>
    <div class="two"><label>CPF/CNPJ<input name="business_doc" value="${esc(st.business_doc || '')}"></label><label>Chave Pix<input name="pix_key" value="${esc(st.pix_key || '')}" placeholder="CPF, celular, e-mail ou aleatória"></label></div>
    <div class="two"><label>Cidade (vai no Pix)<input name="pix_city" maxlength="40" value="${esc(st.pix_city || '')}" placeholder="São Paulo"></label><label>Meta de faturamento por mês (R$)<input name="monthly_goal" type="number" step="0.01" min="0" inputmode="decimal" value="${esc(st.monthly_goal ?? '')}"></label></div>
    <label>Checklist de entrega (um item por linha)<textarea name="checklist_template" rows="8">${esc((Array.isArray(st.checklist_template) && st.checklist_template.length ? st.checklist_template : X.DEFAULT_CHECKLIST).join('\n'))}</textarea></label>
    <button class="btn primary">Salvar</button></form>
  <div class="section"><h2>Segurança</h2></div>
  <div class="card stack">
    <div class="item"><div><div class="t">Biometria neste aparelho</div><div class="muted small">${bio ? 'Ativa (' + (bio.mode === 'prf' ? 'chave protegida pelo aparelho' : 'atalho de acesso') + '). O login normal continua valendo.' : 'Atalho para abrir o app com digital ou rosto.'}</div></div>
    ${bio ? '<button class="btn sm" data-action="disable-bio">Desativar</button>' : '<button class="btn sm primary" data-action="enable-bio">Ativar</button>'}</div>
    <div class="item"><div><div class="t">PIN do Dashboard</div><div class="muted small">${hasPin() ? 'Ativo: o Dashboard abre com o PIN de 8 números, em qualquer aparelho. 5 erros bloqueiam por um tempo; 10 apagam o PIN.' : 'Ainda não criado. Com ele, o Dashboard abre sem a senha da conta.'}</div></div><button class="btn sm ${hasPin() ? '' : 'primary'}" data-action="pin-change">${hasPin() ? 'Trocar' : 'Criar'}</button></div>
    <div class="item"><div><div class="t">Trocar senha</div><div class="muted small">Também reprotege o cofre com a nova senha.</div></div><button class="btn sm" data-action="change-pw">Trocar</button></div>
    <div class="item"><div><div class="t">Logins e sair de todos os aparelhos</div><div class="muted small">Últimos acessos e logout global.</div></div><a class="btn sm" href="#/m/seguranca">Abrir</a></div>
    <div class="item"><div><div class="t">Bloquear agora</div><div class="muted small">Tranca Painel, clientes, projetos, Lead Finder, finanças e ajustes. Acontece sozinho após 5 min parado ou 1 min em segundo plano. Os módulos pessoais continuam abertos.</div></div><button class="btn sm" data-action="lock">Bloquear</button></div>
  </div>
  <div class="section"><h2>Backup</h2></div>
  ${vDrive(st)}
  <div class="card stack" style="margin-top:12px"><p class="muted small" style="margin:0">Gera um arquivo com todos os dados (senhas continuam criptografadas). No celular, escolha “Drive” no menu de compartilhar para guardar lá.</p><button class="btn" data-action="export">Exportar tudo</button>
    <p class="muted small" style="margin:0">Restaurar: lê um arquivo de backup e recoloca os registros (mescla com o que já existe, não apaga nada). Senhas só abrem se o backup for da mesma conta/cofre.</p>
    <label class="btn" style="text-align:center;cursor:pointer">Restaurar de arquivo<input type="file" accept="application/json,.json" data-action-change="restore-file" hidden></label></div>`;
}
function vDrive(st) {
  const redirect = X.driveRedirect();
  return `<div class="card stack"><div class="t" style="font-weight:600">Google Drive</div>
    ${st.drive_client_id ? `<div class="item"><div><div class="muted small">Último envio: ${st.drive_last_backup ? fmtTs(st.drive_last_backup) : 'nunca'}. A Central envia um backup por dia quando você abre o app; se o acesso ao Drive tiver expirado, ela avisa nos alertas e você toca em “Enviar agora”.</div></div>
      <button class="btn sm primary" data-action="drive-backup">Enviar agora</button></div>` : '<p class="muted small" style="margin:0">Envia o mesmo arquivo do “Exportar tudo” para uma pasta “Central — backups” no seu Drive, uma vez por dia. Precisa de uma configuração única no Google (grátis).</p>'}
    <details${st.drive_client_id ? '' : ' open'}><summary>${st.drive_client_id ? 'Trocar configuração' : 'Como configurar (uma vez)'}</summary>
      <ol class="small steps-list">
        <li>Abra <a href="https://console.cloud.google.com/" target="_blank" rel="noopener noreferrer">console.cloud.google.com</a> e crie um projeto (ex.: “Central”).</li>
        <li>Em “APIs e serviços” > “Biblioteca”, ative a <b>Google Drive API</b>.</li>
        <li>Em “Tela de consentimento OAuth”: tipo <b>Externo</b>, preencha o nome e adicione seu e-mail em “Usuários de teste”.</li>
        <li>Em “Credenciais” > “Criar credenciais” > <b>ID do cliente OAuth</b> > Aplicativo da Web.<br>Origem JavaScript: <code>${esc(location.origin)}</code><br>URI de redirecionamento: <code>${esc(redirect)}</code></li>
        <li>Copie o “ID do cliente” e cole aqui.</li></ol>
      <form data-form="drive" class="stack"><label>ID do cliente OAuth<input name="drive_client_id" value="${esc(st.drive_client_id || '')}" placeholder="0000-xxxx.apps.googleusercontent.com"></label><button class="btn">Salvar</button></form></details></div>`;
}
function buildDump() {
  return { app: 'central', version: 2, exported_at: new Date().toISOString(), vault_keys: S.vaultRow,
    tables: { clients: S.clients, projects: S.projects, project_services: S.services, payments: S.payments, expenses: S.expenses, project_links: S.links, activity_log: S.log, time_entries: S.timeEntries, reminders: S.reminders, app_settings: S.settings, ...MOD.dumpTables() } };
}
async function driveBackup(manual) {
  const st = S.settings;
  if (!st?.drive_client_id) return toast('Configure o Google Drive em Ajustes > Backup.', true);
  const tok = X.driveToken();
  if (!tok) { if (manual) location.href = X.driveAuthUrl(st.drive_client_id); return; }
  const r = await X.driveUpload(tok, st.drive_folder_id, `central-backup-${today()}.json`, JSON.stringify(buildDump()));
  const up = await sb.from('app_settings').upsert({ user_id: S.user.id, drive_folder_id: r.folderId, drive_last_backup: new Date().toISOString() }, { onConflict: 'user_id' }).select().single();
  if (!up.error) S.settings = up.data;
  X.driveClearPending();
  toast('Backup enviado ao Google Drive');
  if (location.hash.startsWith('#/config') || location.hash.startsWith('#/painel')) rerenderKeepScroll();
}
async function exportAll() {
  const dump = buildDump();
  const file = new File([JSON.stringify(dump, null, 2)], `central-backup-${today()}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Backup Central' }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Backup baixado');
}

const RESTORE_ORDER = ['clients', 'projects', 'project_services', 'payments', 'expenses', 'project_links', 'activity_log', 'time_entries', 'reminders'];
async function restoreBackup(file) {
  if (!file) return;
  if (file.size > 20 * 1024 * 1024) return toast('Arquivo grande demais para ser um backup do Central.', true);
  let dump;
  try { dump = JSON.parse(await file.text()); } catch { return toast('Arquivo inválido (não é JSON).', true); }
  if (dump?.app !== 'central' || typeof dump.tables !== 'object' || !dump.tables) return toast('Este arquivo não é um backup do Central.', true);
  const t = dump.tables;
  for (const k of [...RESTORE_ORDER, 'app_settings']) {
    if (k === 'app_settings' ? (t[k] != null && typeof t[k] !== 'object') : (t[k] != null && !Array.isArray(t[k]))) return toast('Backup com formato inesperado: ' + k, true);
  }
  const resumo = RESTORE_ORDER.map((k) => `${(t[k] || []).length} ${k.replace('_', ' ')}`).join(', ');
  if (!(await confirmModal(`Restaurar backup de ${fmtDate((dump.exported_at || '').slice(0, 10))}? (${resumo}). Registros com o mesmo id serão sobrescritos; nada é apagado.`))) return;
  const uid = S.user.id;
  for (const k of [...RESTORE_ORDER, ...MOD.RESTORE_ORDER.filter((x) => Array.isArray(t[x]) && t[x].length)]) {
    // Ligações com leads que não existem nesta conta são removidas (senão o banco recusa).
    const leadIds = new Set(S.leadsLite.map((l) => l.id));
    const rows = (t[k] || []).map((r) => { const o = { ...r, user_id: uid }; if (o.lead_id && !leadIds.has(o.lead_id)) o.lead_id = null; if (k === 'reminders' && o.company_id && !leadIds.has(o.company_id)) o.company_id = null; return o; });
    for (let i = 0; i < rows.length; i += 200) {
      const r = await sb.from(k).upsert(rows.slice(i, i + 200), { onConflict: 'id' });
      if (r.error) throw new Error(`Falha em ${k}: ${r.error.message}`);
    }
  }
  if (t.app_settings) {
    const r = await sb.from('app_settings').upsert({ ...t.app_settings, user_id: uid }, { onConflict: 'user_id' });
    if (r.error) throw new Error('Falha em app_settings: ' + r.error.message);
  }
  await refresh(); await MOD.loadAll(); route();
  toast('Backup restaurado');
}

/* ============ ações (cliques) ============ */
const act = {
  'set-style': (el, ev) => setTheme('style', el.dataset.v, el, ev),
  'set-accent': (el, ev) => setTheme('accent', el.dataset.v, el, ev),
  'set-mode': (el, ev) => setTheme('mode', el.dataset.v, el, ev),
  'set-motion': (el, ev) => setTheme('motion', el.dataset.v, el, ev),
  'set-font': (el, ev) => setTheme('font', el.dataset.v, el, ev),
  'toggle-mode': (el, ev) => setTheme('mode', window.CentralTheme?.get().resolved === 'light' ? 'escuro' : 'claro', el, ev),
  'show-signup': showSignup,
  'show-login': () => showLogin(),
  'show-forgot': showForgot,
  'show-recover': () => showRecover(''),
  'close-modal': () => closeModal(null),
  'ask-yes': () => closeModal({ ok: true }),
  logout,
  lock,
  'unlock-bio': () => unlockBio(false),
  'pin-forgot': () => { S.pinForgot = true; route(); },
  'pin-back': () => { S.pinForgot = false; route(); },
  'pin-setup-bio': (el) => guard(async () => {
    const pin = checkNewPin(formObj(el.closest('form')));
    S.dk = await V.unlockBiometric().catch(() => { throw new Error('Biometria não funcionou. Use a senha ou a chave de recuperação.'); });
    await savePin(pin);
    S.lastAuthAt = Date.now(); toast('PIN criado');
    await afterUnlock();
  }),
  'pin-change': () => guard(async () => {
    if (!(await freshAuth())) return;
    openModal(hasPin() ? 'Trocar PIN' : 'Criar PIN', `<form data-form="pin-new" class="stack"><p class="muted small" style="margin:0">8 números. Vale em todos os seus aparelhos.</p>${pinInput('pin', 'Novo PIN', true)}${pinInput('pin2', 'Repita o PIN')}<button class="btn primary">Salvar PIN</button></form>`);
  }),
  period: (el) => { S.period = el.dataset.p; route(); },
  ptab: (el) => { S.ptab = el.dataset.tab; route(); },
  ctab: (el) => { S.ctab = el.dataset.tab; route(); },
  'filter-stage': (el) => { S.pfilter = el.dataset.stage; },
  doctype: (el) => { S.doctype = el.dataset.t; route(); },
  print: () => window.print(),
  copy: async (el) => { await navigator.clipboard.writeText(el.dataset.text); toast('Copiado'); },
  'new-client': () => openModal('Novo cliente', formClient()),
  'edit-client': (el) => openModal('Editar cliente', formClient(clientOf(el.dataset.id))),
  'del-client': (el) => guard(async () => {
    const id = el.dataset.id;
    if (S.projects.some((p) => p.client_id === id)) return toast('Exclua ou mova os projetos deste cliente primeiro.', true);
    if (!(await confirmModal('Excluir este cliente?'))) return;
    await remove('clients', id); closeModal(); location.hash = '#/clientes'; await refresh();
  }),
  'new-project': (el) => {
    if (!S.clients.length) return toast('Cadastre um cliente primeiro.', true);
    openModal('Novo projeto', formProject({}, el.dataset.client || ''));
  },
  'edit-project': (el) => openModal('Editar projeto', formProject(projectOf(el.dataset.id))),
  'del-project': (el) => guard(async () => {
    if (!(await confirmModal('Excluir este projeto com pagamentos, acessos e links?'))) return;
    await remove('projects', el.dataset.id); location.hash = '#/projetos'; await refresh();
  }),
  'next-stage': (el) => guard(async () => {
    const p = projectOf(el.dataset.id);
    const nx = STAGES[STAGES.findIndex(([k]) => k === p.stage) + 1];
    if (nx) await setStage(p, nx[0]);
  }),
  'set-published': (el) => guard(async () => {
    await save('projects', el.dataset.id, { published_at: el.dataset.v === '1' ? today() : null });
    await logEvent(projectOf(el.dataset.id).client_id, el.dataset.id, el.dataset.v === '1' ? 'Marcado como publicado' : 'Publicação desmarcada');
    await refresh();
  }),
  'new-service': (el) => openServiceForm({}, el.dataset.project),
  'edit-service': (el) => openServiceForm(S.services.find((s) => s.id === el.dataset.id)),
  'del-service': (el) => guard(async () => {
    if (!(await confirmModal('Excluir este acesso?'))) return;
    const s = S.services.find((x) => x.id === el.dataset.id);
    await remove('project_services', s.id); await logEvent(projectOf(s.project_id)?.client_id, s.project_id, 'Acesso removido: ' + (s.label || SERVICE_KINDS[s.kind]));
    closeModal(); await refresh();
  }),
  reveal: (el) => guard(async () => {
    const sec = await getSecret(el.dataset.id);
    if (!sec) return;
    const span = $(`#sec-${CSS.escape(el.dataset.id)}`), note = $(`#secnote-${CSS.escape(el.dataset.id)}`);
    span.textContent = sec.p || '(vazia)';
    if (note && sec.n) note.textContent = sec.n;
    setTimeout(() => { if (span.isConnected) span.textContent = '••••••••'; if (note?.isConnected) note.textContent = ''; }, 20000);
  }),
  'copy-secret': (el) => guard(async () => {
    const sec = await getSecret(el.dataset.id);
    if (!sec?.p) return;
    await navigator.clipboard.writeText(sec.p);
    toast('Senha copiada (limpa em 30 s)');
    setTimeout(() => navigator.clipboard.writeText('').catch(() => {}), 30000);
  }),
  'new-payment': (el) => openModal('Novo pagamento', formPayment({}, el.dataset.project)),
  'edit-payment': (el) => openModal('Editar pagamento', formPayment(S.payments.find((p) => p.id === el.dataset.id))),
  'pay-today': (el) => guard(async () => {
    const p = S.payments.find((x) => x.id === el.dataset.id);
    await save('payments', p.id, { paid_at: today() });
    await logEvent(projectOf(p.project_id)?.client_id, p.project_id, `Pagamento recebido: ${brl(p.amount)} (${PAY_KINDS[p.kind]})`);
    await refresh(); toast('Pagamento registrado');
  }),
  'del-payment': (el) => guard(async () => {
    if (!(await confirmModal('Excluir este pagamento?'))) return;
    await remove('payments', el.dataset.id); closeModal(); await refresh();
  }),
  'new-link': (el) => openModal('Novo link', `<form data-form="link" class="stack"><input type="hidden" name="project_id" value="${esc(el.dataset.project)}"><label>Título*<input name="title" required placeholder="Contrato, logo, briefing…"></label><label>Link*<input name="url" required placeholder="https://drive.google.com/…"></label><button class="btn primary">Salvar</button></form>`),
  'del-link': (el) => guard(async () => { await remove('project_links', el.dataset.id); await refresh(); }),
  'new-expense': () => openModal('Nova despesa', formExpense()),
  'edit-expense': (el) => openModal('Editar despesa', formExpense(S.expenses.find((e) => e.id === el.dataset.id))),
  'del-expense': (el) => guard(async () => {
    if (!(await confirmModal('Excluir esta despesa?'))) return;
    await remove('expenses', el.dataset.id); closeModal(); await refresh();
  }),
  'enable-bio': () => guard(async () => {
    if (!(await V.biometricSupported())) return toast('Este aparelho/navegador não oferece biometria.', true);
    if (!(await freshAuth())) return;
    const mode = await V.enableBiometric(S.dk, S.user.email);
    toast(mode === 'prf' ? 'Biometria ativada (protegida pelo aparelho)' : 'Biometria ativada'); route();
  }),
  'disable-bio': () => guard(async () => { await V.disableBiometric(); toast('Biometria desativada'); route(); }),
  'change-pw': () => openModal('Trocar senha', `<form data-form="changepw" class="stack"><label>Nova senha (12+ caracteres)<input name="pw" type="password" autocomplete="new-password" minlength="12" required></label><label>Repita<input name="pw2" type="password" autocomplete="new-password" minlength="12" required></label><button class="btn primary">Trocar</button></form>`),
  export: () => guard(exportAll),
  'drive-backup': () => guard(() => driveBackup(true)),
  pix: (el) => { const p = S.payments.find((x) => x.id === el.dataset.id); if (p) showPix(Number(p.amount), `${PAY_KINDS[p.kind] || 'Pagamento'} — ${projectOf(p.project_id)?.name || ''}`, p.project_id, p.id); },
  'pix-project': (el) => {
    const p = projectOf(el.dataset.id); if (!p) return;
    const nx = S.payments.filter((x) => x.project_id === p.id && !x.paid_at).sort((a, b) => String(a.due_date || '9').localeCompare(String(b.due_date || '9')))[0];
    showPix(nx ? Number(nx.amount) : balanceOf(p), nx ? `${PAY_KINDS[nx.kind]} — ${p.name}` : `Saldo — ${p.name}`, p.id, nx?.id);
  },
  'pix-set': (el) => { const i = $('#modal [name=pix_amount]'); if (i) { i.value = brlInput(Number(el.dataset.v)); updatePix(); } },
  'pix-free': (el) => {
    const p = projectOf(el.dataset.id); if (!p) return;
    showPix(0, `Pix — ${p.name}`, p.id, '');
  },
  'site-check': (el) => guard(async () => { el.disabled = true; el.textContent = 'verificando…'; const r = await checkSites([el.dataset.id]); toast(r[0]?.ok ? 'Site no ar' : r[0] ? 'Site com problema: ' + (r[0].error || '') : 'Nada para verificar', !r[0]?.ok); }),
  'new-reminder': (el) => openModal('Novo lembrete', formReminder({}, { client_id: el.dataset.client, project_id: el.dataset.project, company_id: el.dataset.company })),
  'rem-edit': (el) => openModal('Editar lembrete', formReminder(S.reminders.find((r) => r.id === el.dataset.id) || {})),
  'rem-in': (el) => { const i = el.closest('form')?.querySelector('[name=due_on]'); if (i) i.value = el.dataset.d; },
  'rem-done': (el) => guard(async () => {
    const r = S.reminders.find((x) => x.id === el.dataset.id); if (!r) return;
    const row = await save('reminders', r.id, { done_at: r.done_at ? null : new Date().toISOString() });
    Object.assign(r, row); rerenderKeepScroll();
  }),
  'rem-del': (el) => guard(async () => { if (!(await confirmModal('Excluir este lembrete?'))) return; await remove('reminders', el.dataset.id); S.reminders = S.reminders.filter((r) => r.id !== el.dataset.id); closeModal(); rerenderKeepScroll(); }),
  'rem-toggle-done': () => { S.remDone = !S.remDone; rerenderKeepScroll(); },
  'timer-start': (el) => guard(async () => {
    const t = X.timerGet();
    if (t && !(await confirmModal(`Já tem um cronômetro rodando em “${projectOf(t.pid)?.name || 'outro projeto'}”. Descartar e começar neste?`, 'Descartar e começar'))) return;
    X.timerStart(el.dataset.id); renderTimer(); rerenderKeepScroll();
  }),
  'timer-stop': () => guard(async () => {
    const t = X.timerGet(); if (!t) return;
    const mins = Math.max(1, Math.min(1440, Math.round((Date.now() - t.start) / 60000)));
    const d = await askModal('Salvar horas', `<form data-form="ask" class="stack"><p class="muted small" style="margin:0">${esc(projectOf(t.pid)?.name || '')}</p><label>Tempo (minutos)<input name="min" type="number" min="1" max="1440" value="${mins}" required></label><label>O que foi feito<input name="note" maxlength="500"></label>
      <div class="row"><button class="btn primary">Salvar</button><button type="button" class="btn danger" data-action="timer-discard">Descartar tempo</button></div></form>`);
    if (!d) return;
    if (!(await SY.claim('central.timer'))) { renderTimer(); rerenderKeepScroll(); return toast('Esse cronômetro já foi encerrado em outro aparelho', true); }
    let row;
    try { row = await save('time_entries', null, { project_id: t.pid, minutes: Math.max(1, Math.min(1440, Number(d.min) || mins)), note: nn(d.note), worked_on: today() }); }
    catch (err) { X.timerRestore(t); renderTimer(); throw err; }
    X.timerClear(); S.timeEntries = [row, ...S.timeEntries]; renderTimer(); toast('Horas salvas'); rerenderKeepScroll();
  }),
  'timer-discard': () => { X.timerClear(); closeModal(null); renderTimer(); toast('Cronômetro descartado'); rerenderKeepScroll(); },
  'del-time': (el) => guard(async () => { await remove('time_entries', el.dataset.id); S.timeEntries = S.timeEntries.filter((e) => e.id !== el.dataset.id); rerenderKeepScroll(); }),
  series: (el) => {
    S.series = S.series || { r: true, e: true };
    const k = el.dataset.s, other = k === 'r' ? 'e' : 'r';
    if (S.series[k] && !S.series[other]) return toast('Deixe pelo menos uma série ligada.', true);
    S.series[k] = !S.series[k];
    el.classList.toggle('off', !S.series[k]);
    $('#chart').innerHTML = chartInner();
    setChartIndex(S.chart.i);
  },
};
// Lead que fechou: cria cliente + projeto com os dados do lead (uma vez só por lead).
async function convertLead(c) {
  const exist = S.clients.find((x) => x.lead_id === c.id);
  if (exist) { location.hash = '#/clientes/' + exist.id; return null; }
  const d = await askModal('Transformar em cliente', `<form data-form="ask" class="stack"><p class="muted small" style="margin:0">Cria o cliente e o projeto com os dados do lead (telefone, Instagram, endereço).</p>
    <label>Nome do cliente*<input name="name" required value="${esc(c.name)}"></label>
    <label>Nome do projeto*<input name="project" required value="${esc('Site ' + c.name)}"></label>
    <div class="two"><label>Valor (R$)<input name="price" type="number" step="0.01" min="0" inputmode="decimal" value="${esc(c.estimated_value ?? '')}"></label>
    <label>Etapa<select name="stage">${STAGES.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label></div>
    <button class="btn primary block">Criar cliente e projeto</button></form>`);
  if (!d) return null;
  const cl = await save('clients', null, { name: String(d.name).trim(), company: c.name, whatsapp: nn(c.phone_norm || c.phone), instagram: nn(c.instagram), notes: nn([c.address, c.city, c.state].filter(Boolean).join(', ')), lead_id: c.id });
  const pr = await save('projects', null, { client_id: cl.id, name: String(d.project).trim(), price: num(d.price), stage: d.stage || 'demo', lead_id: c.id, live_url: null });
  await logEvent(cl.id, pr.id, 'Cliente vindo do Lead Finder: ' + c.name);
  await loadAll();
  return { client: cl, project: pr };
}
/* Lead Finder: módulo em leads.js, usando os mesmos utilitários da central */
LF.init({ sb, esc, toast, openModal, closeModal, askModal, confirmModal, guard, friendly, route, fmtTs, fmtDate, brl, nn, safeUrl, waLink, settings: () => S.settings, userId: () => S.user?.id,
  convertLead, clientForLead: (id) => S.clients.find((c) => c.lead_id === id) || null, newReminder: (companyId) => openModal('Novo lembrete', formReminder({}, { company_id: companyId })) });
Object.assign(act, LF.actions);
/* módulos do app pessoal (modules/): treino, tempo, notícias, foco, escola, hábitos, notas, finanças, assistente… */
function softRender() {
  // não redesenha enquanto a pessoa digita num campo da tela (evita apagar o texto)
  const a = document.activeElement;
  if (a && a.closest?.('#view') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'radio') return;
  if (!$('#modal').hidden) return;
  rerenderKeepScroll();
}
MOD.init({ unlocked, sb, esc, toast, openModal, closeModal, askModal, confirmModal, guard, friendly, route, rerender: softRender, fmtTs, fmtDate, brl, safeUrl,
  settings: () => S.settings, setSettings: (st) => { S.settings = st; }, userId: () => S.user?.id,
  projects: () => S.projects, payments: () => S.payments, reminders: () => S.reminders,
  reminderChanged: (row) => { S.reminders = [...S.reminders.filter((r) => r.id !== row.id), row]; },
  reminderDone: (id, removed) => { S.reminders = removed ? S.reminders.filter((r) => r.id !== id) : S.reminders.map((r) => (r.id === id ? { ...r, done_at: new Date().toISOString() } : r)); },
  coreSearch: (q) => {
    const n = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return [
      ...S.clients.filter((c) => n([c.name, c.company, c.notes, c.whatsapp, c.instagram].join(' ')).includes(q)).map((c) => ({ t: c.name, s: 'Cliente' + (c.company ? ' · ' + c.company : ''), href: '#/clientes/' + c.id })),
      ...S.projects.filter((p) => n([p.name, p.notes, p.live_url].join(' ')).includes(q)).map((p) => ({ t: p.name, s: 'Projeto de cliente · ' + (STAGE_NAME[p.stage] || ''), href: '#/projetos/' + p.id })),
      ...S.leadsLite.filter((l) => n(l.name).includes(q)).slice(0, 15).map((l) => ({ t: l.name, s: 'Lead', href: '#/leads/' + l.id })),
      ...S.reminders.filter((r) => !r.done_at && n(r.title).includes(q)).map((r) => ({ t: r.title, s: 'Lembrete · ' + fmtDate(r.due_on), href: '#/lembretes' })),
      ...S.expenses.filter((x) => n([x.description, x.category].join(' ')).includes(q)).slice(0, 10).map((x) => ({ t: x.description, s: 'Despesa · ' + brl(x.amount), href: '#/despesas' })),
    ];
  },
});
Object.assign(act, MOD.actions);
async function setStage(p, stage) {
  const patch = { stage };
  if (stage === 'publicacao' && !p.published_at) patch.published_at = today();
  await save('projects', p.id, patch);
  await refresh();
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const fn = act[el.dataset.action];
  if (fn) { if (el.tagName === 'BUTTON' || el.dataset.action === 'close-modal') e.preventDefault?.(); Promise.resolve(fn(el, e)).catch((err) => toast(friendly(err), true)); }
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-action-change]');
  if (!el) return;
  if (LF.onChange(el)) return;
  if (MOD.onChange(el)) return;
  if (el.dataset.actionChange === 'pfilter') { S.pfilter = el.value; route(); }
  if (el.dataset.actionChange === 'restore-file') { const f = el.files?.[0]; el.value = ''; guard(() => restoreBackup(f)); }
  if (el.dataset.actionChange === 'stage') guard(() => setStage(projectOf(el.dataset.id), el.value));
  if (el.dataset.actionChange === 'check-item') guard(async () => {
    const p = projectOf(el.dataset.id); if (!p) return;
    const item = checklistOf(p).items[Number(el.dataset.i)]; if (!item) return;
    const ck = { ...(p.checklist || {}) };
    if (el.checked) ck[item] = today(); else delete ck[item];
    const row = await save('projects', p.id, { checklist: ck });
    Object.assign(p, row); rerenderKeepScroll();
  });
});
document.addEventListener('input', (e) => {
  const el = e.target.closest?.('[data-action-input]');
  if (!el) return;
  if (el.dataset.actionInput === 'pin-auto') {
    el.value = el.value.replace(/\D/g, '').slice(0, 8);
    if (el.value.length === 8 && el.form?.dataset.form === 'pin-unlock') el.form.requestSubmit();
    return;
  }
  if (el.dataset.actionInput === 'pix-amount') return updatePix(el);
  MOD.onInput(el);
});
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(null); });

/* ============ formulários ============ */
const forms = {
  login: async (f, d) => {
    const { data, error } = await sb.auth.signInWithPassword({ email: d.email.trim(), password: d.password });
    if (error) throw error;
    S.user = data.user; S.loginPassword = d.password; S.freshLogin = true;
    await afterSignIn();
  },
  signup: async (f, d) => {
    if (d.password !== d.password2) throw new Error('As senhas não conferem.');
    if (d.password.length < 12) throw new Error('Use pelo menos 12 caracteres.');
    const { data, error } = await sb.auth.signUp({ email: d.email.trim(), password: d.password });
    if (error) throw error;
    if (data.session) { S.user = data.user; S.loginPassword = d.password; return afterSignIn(); }
    showLogin('Enviamos um link de confirmação para o seu e-mail. Confirme e entre aqui.');
  },
  forgot: async (f, d) => {
    const { error } = await sb.auth.resetPasswordForEmail(d.email.trim(), { redirectTo: location.origin + location.pathname });
    if (error) throw error;
    showLogin('Se esse e-mail tiver conta, enviamos um link para criar uma senha nova. Confira também o spam.');
  },
  newpw: async (f, d) => {
    if (d.pw !== d.pw2) throw new Error('As senhas não conferem.');
    if (d.pw.length < 12) throw new Error('Use pelo menos 12 caracteres.');
    const { error } = await sb.auth.updateUser({ password: d.pw });
    if (error) throw error;
    S.recovering = false; S.loginPassword = d.pw; S.freshLogin = true;
    toast('Senha trocada');
    await afterAal2();
  },
  mfa: async (f, d) => {
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: f.dataset.factor, code: d.code.trim() });
    if (error) throw error;
    const { data } = await sb.auth.getUser();
    S.user = data.user || S.user;
    await afterAal2();
  },
  vaultpw: async (f, d) => { await createVaultFlow(d.password); },
  'recovery-done': async () => { S.loginPassword = null; await enterApp(); },
  recover: async (f, d) => {
    const dk = await V.openWithRecovery(S.vaultRow, d.key).catch(() => { throw new Error('Chave de recuperação incorreta.'); });
    const patch = await V.rewrapPassword(dk, d.password);
    const r = await sb.from('vault_keys').update(patch).eq('user_id', S.user.id).select().single();
    if (r.error) throw r.error;
    S.vaultRow = r.data; S.dk = dk; S.lastAuthAt = Date.now(); S.loginPassword = null;
    toast('Cofre recuperado');
    await afterUnlock();
  },
  unlock: async (f, d) => {
    if (!d.password) return toast('Digite a senha ou use a biometria.', true);
    S.dk = await openWithSecret(d.password);
    S.lastAuthAt = Date.now();
    const forgot = S.pinForgot || !hasPin();
    S.pinForgot = false;
    await afterUnlock();
    // entrou sem PIN (esqueceu ou foi apagado): já oferece criar um novo
    if (forgot && S.booted) openModal('Criar PIN novo', `<form data-form="pin-new" class="stack"><p class="muted small" style="margin:0">Escolha um PIN de 8 números para abrir o Dashboard daqui em diante.</p>${pinInput('pin', 'Novo PIN', true)}${pinInput('pin2', 'Repita o PIN')}<button class="btn primary">Salvar PIN</button></form>`);
  },
  'pin-unlock': async (f, d) => {
    if (f.dataset.busy) return;
    f.dataset.busy = '1';
    try {
      S.dk = await openWithPinOrThrow(String(d.pin || '').trim());
      S.lastAuthAt = Date.now();
      await afterUnlock();
    } catch (e) {
      const i = f.querySelector('[name=pin]'); if (i) { i.value = ''; i.focus(); }
      throw e;
    } finally { delete f.dataset.busy; }
  },
  'pin-setup': async (f, d) => {
    const pin = checkNewPin(d);
    S.dk = await openWithSecret(d.secret);
    await savePin(pin);
    S.lastAuthAt = Date.now(); toast('PIN criado');
    await afterUnlock();
  },
  'pin-new': async (f, d) => {
    const pin = checkNewPin(d);
    await savePin(pin);
    closeModal(); toast('PIN salvo'); route();
  },
  ask: (f, d) => closeModal(d),
  reminder: async (f, d) => {
    const remind_at = nn(d.remind_time) && d.due_on ? new Date(`${d.due_on}T${d.remind_time}:00`).toISOString() : null;
    const prev = d.id ? S.reminders.find((r) => r.id === d.id) : null;
    const obj = { title: d.title.trim(), due_on: d.due_on, client_id: nn(d.client_id), project_id: nn(d.project_id), company_id: nn(d.company_id) };
    if (MOD.hasNewSchema()) { Object.assign(obj, { remind_at, repeat: d.repeat || 'none' }); if (!prev || (prev.remind_at || null) !== remind_at) obj.pushed_at = null; }
    const row = await save('reminders', d.id || null, obj);
    S.reminders = [...S.reminders.filter((r) => r.id !== row.id), row];
    closeModal(); toast('Lembrete salvo'); rerenderKeepScroll();
  },
  time: async (f, d) => {
    const m = X.parseMinutes(d.time);
    if (!m || m > 1440) return toast('Tempo inválido. Use, por exemplo, 1h30, 45 ou 2:15.', true);
    const row = await save('time_entries', null, { project_id: d.project_id, minutes: m, worked_on: d.worked_on || today(), note: nn(d.note) });
    S.timeEntries = [row, ...S.timeEntries]; toast('Horas lançadas'); rerenderKeepScroll();
  },
  drive: async (f, d) => {
    const id = nn(d.drive_client_id);
    if (id && !/^[\w.-]+\.apps\.googleusercontent\.com$/.test(id)) return toast('Esse não parece um ID de cliente do Google (termina com .apps.googleusercontent.com).', true);
    const r = await sb.from('app_settings').upsert({ user_id: S.user.id, drive_client_id: id }, { onConflict: 'user_id' }).select().single();
    if (r.error) throw r.error;
    S.settings = r.data; toast(id ? 'Salvo. Toque em “Enviar agora” para conectar.' : 'Google Drive desligado'); rerenderKeepScroll();
  },
  client: async (f, d) => {
    const obj = { name: d.name.trim(), company: nn(d.company), whatsapp: nn(d.whatsapp), email: nn(d.email), instagram: nn(d.instagram), notes: nn(d.notes) };
    const row = await save('clients', d.id || null, obj);
    closeModal(); await refresh();
    if (!d.id) location.hash = '#/clientes/' + row.id;
  },
  project: async (f, d) => {
    const prev = d.id ? projectOf(d.id) : null;
    const fee = nn(d.monthly_fee) ? num(d.monthly_fee) : null;
    const obj = { client_id: d.client_id, name: d.name.trim(), price: num(d.price), due_date: nn(d.due_date), stage: d.stage, demo_url: nn(d.demo_url), live_url: nn(d.live_url), notes: nn(d.notes),
      monthly_fee: fee, monthly_day: nn(d.monthly_day) ? Math.min(28, Math.max(1, Number(d.monthly_day))) : null,
      monthly_start: fee && nn(d.monthly_start) ? d.monthly_start + '-01' : fee ? today().slice(0, 7) + '-01' : null, monthly_end: fee && nn(d.monthly_end) ? d.monthly_end + '-01' : null };
    if (d.stage === 'publicacao' && !prev?.published_at) obj.published_at = today();
    const row = await save('projects', d.id || null, obj);
    closeModal(); await refresh();
    if (!d.id) { S.ptab = 'resumo'; location.hash = '#/projetos/' + row.id; }
  },
  service: async (f, d) => {
    const id = d.id || crypto.randomUUID();
    const obj = { kind: d.kind, label: nn(d.label), provider: nn(d.provider), url: nn(d.url), username: nn(d.username), expires_at: nn(d.expires_at), notes: nn(d.notes), project_id: d.project_id };
    if (d.password || d.secretnote) Object.assign(obj, await V.encryptSecret(S.dk, id, { p: d.password || '', n: d.secretnote || '' }));
    else Object.assign(obj, { secret_ciphertext: null, secret_iv: null });
    if (d.id) await save('project_services', d.id, obj); else await save('project_services', null, { ...obj, id });
    await logEvent(projectOf(d.project_id)?.client_id, d.project_id, (d.id ? 'Acesso atualizado: ' : 'Acesso adicionado: ') + (obj.label || SERVICE_KINDS[obj.kind]));
    closeModal(); S.ptab = 'onde'; await refresh();
  },
  payment: async (f, d) => {
    const obj = { project_id: d.project_id, kind: d.kind, amount: num(d.amount), due_date: nn(d.due_date), paid_at: nn(d.paid_at), method: nn(d.method), notes: nn(d.notes) };
    await save('payments', d.id || null, obj);
    if (obj.paid_at) await logEvent(projectOf(d.project_id)?.client_id, d.project_id, `Pagamento recebido: ${brl(obj.amount)} (${PAY_KINDS[obj.kind]})`);
    closeModal(); S.ptab = 'pagamentos'; await refresh();
  },
  link: async (f, d) => {
    await save('project_links', null, { project_id: d.project_id, title: d.title.trim(), url: d.url.trim() });
    closeModal(); S.ptab = 'arquivos'; await refresh();
  },
  expense: async (f, d) => {
    await save('expenses', d.id || null, { description: d.description.trim(), amount: num(d.amount), spent_at: d.spent_at, category: nn(d.category), project_id: nn(d.project_id) });
    closeModal(); await refresh();
  },
  settings: async (f, d) => {
    const lines = String(d.checklist_template || '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 60).map((x) => x.slice(0, 120));
    const tpl = lines.length && lines.join('\n') !== X.DEFAULT_CHECKLIST.join('\n') ? lines : null;
    const r = await sb.from('app_settings').upsert({ user_id: S.user.id, business_name: nn(d.business_name), business_whatsapp: nn(d.business_whatsapp), business_email: nn(d.business_email), business_doc: nn(d.business_doc), pix_key: nn(d.pix_key),
      pix_city: nn(d.pix_city), monthly_goal: nn(d.monthly_goal) ? num(d.monthly_goal) : null, checklist_template: tpl }).select().single();
    if (r.error) throw r.error;
    S.settings = r.data; toast('Salvo');
  },
  changepw: async (f, d) => {
    if (d.pw !== d.pw2) throw new Error('As senhas não conferem.');
    if (d.pw.length < 12) throw new Error('Use pelo menos 12 caracteres.');
    const { error } = await sb.auth.updateUser({ password: d.pw });
    if (error) throw error;
    const patch = await V.rewrapPassword(S.dk, d.pw);
    const r = await sb.from('vault_keys').update(patch).eq('user_id', S.user.id).select().single();
    if (r.error) throw r.error;
    S.vaultRow = r.data; closeModal(); toast('Senha trocada');
  },
};
Object.assign(forms, LF.forms);
Object.assign(forms, MOD.forms);
document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  const fn = forms[f.dataset.form];
  if (!fn) return;
  const btn = f.querySelector('button:not([type=button])');
  if (btn) btn.disabled = true;
  Promise.resolve(fn(f, formObj(f))).catch((err) => { console.error(err); toast(friendly(err), true); }).finally(() => { if (btn?.isConnected) btn.disabled = false; });
});

/* ============ início ============ */
async function boot() {
  try {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
    if (await handleRecoveryLink()) return;
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return showLogin();
    S.user = session.user;
    await afterSignIn();
  } catch (e) {
    console.error(e);
    showLogin(friendly(e));
  }
}
boot();

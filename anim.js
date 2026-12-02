/* Central — animações globais e rolagem (02/12/2026)
   Módulo independente: se der erro, o app continua funcionando sem animações.
   Faz: transição entre telas (View Transitions), entrada em cascata e "aparecer ao rolar",
   brilho no toque, indicadores deslizantes (barra de baixo e abas), barra de progresso da rolagem,
   véu do topo, botão de voltar ao topo, barra de baixo compacta, arrastar carrosséis com o mouse,
   arrastar a janela para baixo para fechar e lembrar a posição da rolagem ao voltar. */

const root = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const calm = () => root.dataset.motion === 'calm' || reduce.matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------- estado da navegação ---------- */
let navFlag = true;                     // a próxima montagem de tela é uma navegação (ou o primeiro carregamento)
let navUntil = performance.now() + 2500; // dados que chegam logo depois da navegação também animam
let lastView = null;
let lastHash = location.hash;
let restoreY = null, userScrolled = false;
const scrollMem = new Map();

const depth = (h) => (h || '#/inicio').replace(/^#\/?/, '').split('/').filter(Boolean).length;
function setDir(from, to) {
  const a = depth(from), b = depth(to);
  root.dataset.dir = b > a ? 'fwd' : b < a ? 'back' : 'tab';
}

/* app.js chama isto no hashchange: troca a tela com transição quando o navegador permite */
window.centralNav = (fn) => {
  navFlag = true; navUntil = performance.now() + 1600; userScrolled = false;
  setDir(lastHash, location.hash);
  if (!document.startViewTransition || calm()) return fn();
  try {
    root.classList.add('vt-nav');
    const t = document.startViewTransition(() => { fn(); });
    t.finished.finally(() => root.classList.remove('vt-nav'));
  } catch { root.classList.remove('vt-nav'); fn(); }
};

/* lembrar a rolagem de cada tela e restaurar ao voltar (API Navigation, quando existe) */
if (window.navigation?.addEventListener) {
  navigation.addEventListener('navigate', (e) => {
    scrollMem.set(lastHash || '#/inicio', scrollY);
    if (scrollMem.size > 60) scrollMem.delete(scrollMem.keys().next().value);
    if (e.navigationType === 'traverse') {
      const y = scrollMem.get(new URL(e.destination.url).hash || '#/inicio');
      restoreY = typeof y === 'number' ? y : null;
    } else restoreY = null;
  });
}
addEventListener('hashchange', () => { lastHash = location.hash; });
['wheel', 'touchmove', 'keydown'].forEach((ev) => addEventListener(ev, () => { userScrolled = true; }, { passive: true }));

/* ---------- entrada em cascata e "aparecer ao rolar" ---------- */
const TARGETS = '.page-h,.h-top,.tabs,.dash-tabs,.card,.panel,.stat,.tile,.kpi,.group,.grp-h,.section,.empty,.notice,.alert,.item,.sc,.hs,.hoje,.h-search,.mod-body>*';
let io = null;
if ('IntersectionObserver' in window) {
  io = new IntersectionObserver((ents) => {
    let n = 0;
    for (const e of ents) {
      if (!e.isIntersecting) continue;
      e.target.style.setProperty('--si', String(Math.min(n++, 6)));
      e.target.classList.add('in');
      io.unobserve(e.target);
    }
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.04 });
}

function prepare(view, isNav, fresh) {
  if (!isNav || calm()) return;
  io?.disconnect();
  if (fresh || !view.classList.contains('pg-in')) { view.classList.remove('pg-in'); void view.offsetWidth; view.classList.add('pg-in'); }
  if (view.querySelector('.home')) return; // o Início tem a própria animação
  const vh = innerHeight;
  let idx = 0;
  for (const el of view.querySelectorAll(TARGETS)) {
    if (el.dataset.a || el.closest('.reveal') || el.parentElement?.closest(TARGETS)) continue;
    el.dataset.a = '1';
    const r = el.getBoundingClientRect();
    if (r.top < vh && r.bottom > -40) {
      el.style.setProperty('--si', String(Math.min(idx++, 10)));
      el.classList.add('rv-n');
    } else if (io) {
      el.classList.add('rv-s');
      io.observe(el);
    }
  }
}

/* ---------- indicador deslizante da barra de baixo ---------- */
let navRO = null;
function syncNav() {
  const nav = $('.nav'); if (!nav) return;
  let ind = $('.nav-ind', nav);
  if (!ind) {
    ind = document.createElement('i'); ind.className = 'nav-ind'; ind.setAttribute('aria-hidden', 'true');
    nav.prepend(ind);
    navRO?.disconnect();
    if ('ResizeObserver' in window) { navRO = new ResizeObserver(() => placeNav()); navRO.observe(nav); }
    new MutationObserver(() => placeNav()).observe(nav, { attributes: true, subtree: true, attributeFilter: ['class'] });
  }
  placeNav();
}
function placeNav() {
  const nav = $('.nav'); const ind = nav && $('.nav-ind', nav); if (!ind) return;
  const on = $('a.on', nav);
  if (!on) { ind.style.opacity = '0'; if (nav.classList.contains('has-ind')) nav.classList.remove('has-ind'); return; }
  const fresh = !ind.dataset.p;
  if (fresh) ind.style.transition = 'none';
  Object.assign(ind.style, { opacity: '1', left: on.offsetLeft + 'px', top: on.offsetTop + 'px', width: on.offsetWidth + 'px', height: on.offsetHeight + 'px' });
  ind.dataset.p = '1';
  if (!nav.classList.contains('has-ind')) nav.classList.add('has-ind'); // só se faltar: mexer no atributo à toa reativa o observador
  if (fresh) { void ind.offsetWidth; ind.style.transition = ''; }
}

/* ---------- indicador deslizante das abas (segmentadas e do Dashboard) ---------- */
const tabMem = new Map();
function syncTabs() {
  const seen = new Set();
  $$('.tabs,.dash-tabs').forEach((c, i) => {
    const on = $('.tab.on,a.on', c);
    if (!on) return;
    const key = `${c.className.split(' ')[0]}:${i}:${[...c.children].filter((k) => !k.classList.contains('tab-ind')).map((k) => k.textContent.trim()).join('|')}`;
    seen.add(key);
    let ind = $('.tab-ind', c);
    if (!ind) { ind = document.createElement('i'); ind.className = 'tab-ind'; ind.setAttribute('aria-hidden', 'true'); c.prepend(ind); }
    const now = { l: on.offsetLeft, t: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight };
    Object.assign(ind.style, { left: now.l + 'px', top: now.t + 'px', width: now.w + 'px', height: now.h + 'px' });
    c.classList.add('has-ind');
    const prev = tabMem.get(key);
    const slide = prev && !calm() && ind.animate && (prev.l !== now.l || prev.w !== now.w);
    if (slide) {
      ind.animate(
        [{ left: prev.l + 'px', top: prev.t + 'px', width: prev.w + 'px', height: prev.h + 'px' }, { left: now.l + 'px', top: now.t + 'px', width: now.w + 'px', height: now.h + 'px' }],
        { duration: 420, easing: 'cubic-bezier(.3,1.25,.4,1)' });
    }
    tabMem.set(key, now);
    // mantém a aba ativa à vista quando a fileira rola para o lado
    if (c.scrollWidth > c.clientWidth + 2) {
      const left = on.offsetLeft - (c.clientWidth - on.offsetWidth) / 2;
      c.scrollTo({ left: Math.max(0, left), behavior: slide && !calm() ? 'smooth' : 'auto' });
    }
  });
  for (const k of [...tabMem.keys()]) if (!seen.has(k) && tabMem.size > 24) tabMem.delete(k);
}

/* ---------- novas mensagens do assistente entram com animação ---------- */
let msgCount = 0;
function syncChat() {
  const box = $('#chat-box');
  if (!box) { msgCount = 0; return; }
  const msgs = $$('.msg:not(.typing)', box);
  if (msgs.length > msgCount && msgCount > 0 && !calm()) {
    for (const m of msgs.slice(msgCount)) m.classList.add('msg-in');
  }
  msgCount = msgs.length;
}

/* ---------- reação a cada montagem de tela ---------- */
let pending = false;
const mine = (n) => n.nodeType === 1 && (n.classList.contains('nav-ind') || n.classList.contains('tab-ind'));
function refresh() {
  pending = false;
  const view = $('#view');
  let isNav = false, fresh = false;
  if (view && view !== lastView) { lastView = view; isNav = fresh = true; }
  if (navFlag && view) isNav = fresh = true;
  if (view && performance.now() < navUntil) isNav = true;
  if (view) {
    prepare(view, isNav, fresh);
    if (restoreY !== null && !userScrolled && performance.now() < navUntil) scrollTo(0, restoreY);
    else if (performance.now() >= navUntil) restoreY = null;
  }
  navFlag = false;
  syncNav();
  syncTabs();
  syncChat();
}
const schedule = () => { if (!pending) { pending = true; requestAnimationFrame(refresh); } };
const app = $('#app');
if (app) {
  new MutationObserver((recs) => {
    for (const r of recs) for (const n of r.addedNodes) if (n.nodeType === 1 && !mine(n)) return schedule();
  }).observe(app, { childList: true, subtree: true });
}
addEventListener('resize', () => { placeNav(); syncTabs(); }, { passive: true });
document.fonts?.ready?.then(() => { placeNav(); syncTabs(); });
schedule();

/* ---------- brilho no toque ---------- */
const RIPPLE = '.btn,.g-row,.chip,.tab,.hj-row,.dash-tabs a,.iconbtn,.sc,a.item,.acc,.hm-mv';
document.addEventListener('pointerdown', (e) => {
  if (calm() || e.button > 0) return;
  const el = e.target.closest?.(RIPPLE);
  if (!el || el.disabled) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--rx', `${e.clientX - r.left}px`);
  el.style.setProperty('--ry', `${e.clientY - r.top}px`);
  el.classList.remove('rp-on'); void el.offsetWidth; el.classList.add('rp-on');
  const done = () => el.classList.remove('rp-on');
  el.addEventListener('animationend', done, { once: true });
  setTimeout(done, 900);
}, { passive: true });

/* ---------- rolagem: progresso, véu do topo, voltar ao topo, barra compacta ---------- */
const prog = Object.assign(document.createElement('div'), { id: 'scr-prog' });
const scrim = Object.assign(document.createElement('div'), { id: 'scr-scrim' });
const topBtn = Object.assign(document.createElement('button'), { className: 'to-top', type: 'button' });
topBtn.setAttribute('aria-label', 'Voltar ao topo');
topBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 14 6-6 6 6"/></svg>';
topBtn.tabIndex = -1;
prog.setAttribute('aria-hidden', 'true'); scrim.setAttribute('aria-hidden', 'true');
document.body.append(prog, scrim, topBtn);
topBtn.addEventListener('click', () => scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }));

let lastY = scrollY, acc = 0, ticking = false, minOn = false;
const setMin = (v) => { if (v !== minOn) { minOn = v; document.body.classList.toggle('nav-min', v); } };
function onScroll() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    const y = Math.max(0, scrollY), max = root.scrollHeight - innerHeight;
    prog.style.transform = `scaleX(${max > 40 ? Math.min(1, y / max) : 0})`;
    prog.classList.toggle('on', y > 24 && max > 300);
    scrim.classList.toggle('on', y > 6);
    const showTop = y > 700;
    if (showTop !== topBtn.classList.contains('on')) { topBtn.classList.toggle('on', showTop); topBtn.tabIndex = showTop ? 0 : -1; }
    const d = y - lastY; lastY = y;
    if (Math.sign(d) !== Math.sign(acc)) acc = 0;
    acc += d;
    if (y < 60 || y > max - 60) setMin(false);
    else if (acc > 30) setMin(true);
    else if (acc < -16) setMin(false);
  });
}
addEventListener('scroll', onScroll, { passive: true });
onScroll();

/* ---------- carrosséis: arrastar com o mouse ---------- */
let drag = null;
document.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || e.button !== 0) return;
  const c = e.target.closest?.('.tabs,.dash-tabs,.wx-hours');
  if (!c || c.scrollWidth <= c.clientWidth + 2) return;
  drag = { c, x: e.clientX, left: c.scrollLeft, moved: false };
});
addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x;
  if (!drag.moved && Math.abs(dx) > 5) { drag.moved = true; drag.c.classList.add('grabbing'); }
  if (drag.moved) drag.c.scrollLeft = drag.left - dx;
}, { passive: true });
const endDrag = () => {
  if (!drag) return;
  const { c, moved } = drag; drag = null;
  c.classList.remove('grabbing');
  if (moved) addEventListener('click', (ev) => { ev.stopPropagation(); ev.preventDefault(); }, { capture: true, once: true });
};
addEventListener('pointerup', endDrag); addEventListener('pointercancel', endDrag);

/* ---------- janela: arrastar para baixo fecha ---------- */
let sd = null;
document.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') return;
  const h = e.target.closest?.('.sheet>header');
  if (!h || e.target.closest('button,a,input,select,textarea')) return;
  const sheet = h.parentElement;
  sd = { sheet, y: e.clientY, dy: 0, t: performance.now() };
  sheet.classList.add('dragging');
  try { h.setPointerCapture(e.pointerId); } catch { /* ignora */ }
});
document.addEventListener('pointermove', (e) => {
  if (!sd) return;
  sd.dy = Math.max(0, e.clientY - sd.y);
  sd.sheet.style.transform = `translateY(${sd.dy}px)`;
  const m = $('#modal'); if (m) m.style.opacity = String(Math.max(0.2, 1 - sd.dy / 420));
}, { passive: true });
const endSheet = () => {
  if (!sd) return;
  const { sheet, dy, t } = sd; sd = null;
  const m = $('#modal');
  const fast = dy > 40 && dy / Math.max(1, performance.now() - t) > 0.6;
  sheet.classList.remove('dragging');
  if (dy > 120 || fast) {
    sheet.style.transition = 'transform .22s cubic-bezier(.4,0,.8,.4)';
    sheet.style.transform = 'translateY(110%)';
    setTimeout(() => { sheet.style.animation = 'none'; sheet.querySelector('[data-action="close-modal"]')?.click(); if (m) m.style.opacity = ''; }, 190);
  } else {
    sheet.style.transition = 'transform .35s cubic-bezier(.2,1.3,.4,1)';
    sheet.style.transform = '';
    if (m) m.style.opacity = '';
    setTimeout(() => { sheet.style.transition = ''; }, 380);
  }
};
document.addEventListener('pointerup', endSheet); document.addEventListener('pointercancel', endSheet);

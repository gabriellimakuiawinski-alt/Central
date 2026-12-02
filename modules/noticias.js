// Notícias: manchetes das fontes RSS escolhidas. A leitura dos feeds passa pela Edge Function news-feed
// (os sites de notícias não liberam CORS para o navegador).
import { C, M, rows, ins, upd, del, put, drop, fn, e, head, tabs, empty, SVG } from './ctx.js';

export const DEFAULT_SOURCES = [
  ['g1', 'https://g1.globo.com/rss/g1/'],
  ['BBC News Brasil', 'https://feeds.bbci.co.uk/portuguese/rss.xml'],
  ['Tecnoblog', 'https://tecnoblog.net/feed/'],
  ['Canaltech', 'https://canaltech.com.br/rss/'],
  ['Olhar Digital', 'https://olhardigital.com.br/feed/'],
];
const N = { tab: 'manchetes', items: null, at: 0, loading: false, error: null, failed: [], filter: '' };

async function loadItems(force = false) {
  if (N.loading) return;
  if (!force && N.items && Date.now() - N.at < 15 * 60e3) return;
  N.loading = true; N.error = null;
  try {
    const r = await fn('news-feed', {});
    N.items = r.items || []; N.failed = r.failed || []; N.at = Date.now();
  } catch (err) { N.error = err.message; }
  N.loading = false;
  C.rerender();
}
const ago = (iso) => {
  if (!iso) return '';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'agora'; if (m < 60) return `há ${m} min`; const h = Math.round(m / 60); if (h < 24) return `há ${h} h`; return `há ${Math.round(h / 24)} d`;
};

export const mod = {
  id: 'noticias', name: 'Notícias', group: 'Núcleo', desc: 'Manchetes das suas fontes',
  icon: '<path d="M4 5h13v14H6a2 2 0 0 1-2-2z"/><path d="M17 8h3v9a2 2 0 0 1-2 2"/><path d="M7 9h7M7 12h7M7 15h4"/>',
  tables: ['news_sources'],
  async load() { M.newsSources = await rows('news_sources', 'created_at', true); },
  view() {
    const right = `<button class="btn sm" data-action="nw-refresh">Atualizar</button>`;
    let body;
    if (N.tab === 'fontes') body = vSources();
    else if (!M.newsSources.length) body = `<div class="card stack"><p style="margin:0">Nenhuma fonte cadastrada.</p><button class="btn primary" data-action="nw-seed">Adicionar fontes sugeridas (g1, BBC Brasil, Tecnoblog, Canaltech, Olhar Digital)</button></div>`;
    else {
      if (!N.items && !N.error) loadItems();
      const srcs = [...new Set((N.items || []).map((i) => i.source))];
      const list = (N.items || []).filter((i) => !N.filter || i.source === N.filter);
      body = N.error ? `<div class="notice bad">${e(N.error)}</div>` : !N.items ? '<div class="lf-loading">Buscando manchetes…</div>' : `
        ${srcs.length > 1 ? `<div class="row chips" style="margin-bottom:10px"><button class="chip ${N.filter ? '' : 'on'}" data-action="nw-filter" data-s="">Todas</button>${srcs.map((s) => `<button class="chip ${N.filter === s ? 'on' : ''}" data-action="nw-filter" data-s="${e(s)}">${e(s)}</button>`).join('')}</div>` : ''}
        ${N.failed.length ? `<div class="notice">Sem resposta agora: ${e(N.failed.join(', '))}</div>` : ''}
        <div class="stack">${list.map((i) => `<a class="card news" href="${e(C.safeUrl(i.link))}" target="_blank" rel="noopener noreferrer"><div class="t">${e(i.title)}</div><div class="small muted">${e(i.source)} · ${ago(i.date)}</div>${i.summary ? `<div class="small">${e(i.summary)}</div>` : ''}</a>`).join('') || empty('Nenhuma manchete.')}</div>`;
    }
    return head('Notícias', right) + tabs(N.tab, [['manchetes', 'Manchetes'], ['fontes', 'Fontes']], 'nw-tab') + `<div class="mod-body">${body}</div>`;
  },
  dash() {
    if (!M.newsSources?.some((s) => s.active)) return '';
    if (!N.items && !N.error) loadItems();
    const top = (N.items || []).slice(0, 3);
    return `<section class="card news-card"><div class="row between"><h2>Manchetes</h2><a class="small" href="#/m/noticias">ver todas</a></div>
      ${top.length ? top.map((i) => `<a class="news-l" href="${e(C.safeUrl(i.link))}" target="_blank" rel="noopener noreferrer">${e(i.title)} <span class="small muted">· ${e(i.source)}</span></a>`).join('') : `<div class="small muted">${N.error ? 'Indisponível agora' : 'Carregando…'}</div>`}</section>`;
  },
};
function vSources() {
  return `<div class="stack">${M.newsSources.map((s) => `<div class="card item"><div><div class="t">${e(s.name)}</div><div class="small muted mono">${e(s.url)}</div></div>
    <div class="row"><label class="switch"><input type="checkbox" data-action-change="nw-active" data-id="${s.id}" ${s.active ? 'checked' : ''}><span>${s.active ? 'Ativa' : 'Desligada'}</span></label><button class="btn sm danger" data-action="nw-del" data-id="${s.id}">Remover</button></div></div>`).join('') || empty('Nenhuma fonte.')}</div>
  <form class="card stack" data-form="nw-source" style="margin-top:14px"><div class="t" style="font-weight:600">Nova fonte (RSS ou Atom)</div>
    <div class="two"><label>Nome*<input name="name" required maxlength="80"></label><label>Endereço do feed*<input name="url" type="url" required placeholder="https://site.com/feed/"></label></div>
    <button class="btn primary">Adicionar</button></form>
  ${M.newsSources.length ? '' : '<button class="btn" data-action="nw-seed" style="margin-top:10px">Adicionar fontes sugeridas</button>'}`;
}
// resumo para a bolha do Início
export const info = () => ({ count: N.items ? N.items.length : null, sources: (M.newsSources || []).length });
export const actions = {
  'nw-tab': (el) => { N.tab = el.dataset.t; C.route(); },
  'nw-filter': (el) => { N.filter = el.dataset.s; C.route(); },
  'nw-refresh': () => { N.items = null; loadItems(true); C.route(); },
  'nw-seed': () => C.guard(async () => {
    const r = await ins('news_sources', DEFAULT_SOURCES.map(([name, url]) => ({ name, url })));
    M.newsSources.push(...r); N.items = null; C.toast('Fontes adicionadas'); C.route();
  }),
  'nw-del': (el) => C.guard(async () => {
    if (!(await C.confirmModal('Remover esta fonte?', 'Remover'))) return;
    await del('news_sources', el.dataset.id); drop(M.newsSources, el.dataset.id); N.items = null; C.route();
  }),
};
export function onChange(el) {
  if (el.dataset.actionChange !== 'nw-active') return false;
  C.guard(async () => { put(M.newsSources, await upd('news_sources', el.dataset.id, { active: el.checked })); N.items = null; C.route(); });
  return true;
}
export const forms = {
  'nw-source': async (f, d) => {
    const row = await ins('news_sources', { name: d.name.trim(), url: C.safeUrl(d.url) });
    M.newsSources.push(row); N.items = null; C.toast('Fonte adicionada'); C.route();
  },
};

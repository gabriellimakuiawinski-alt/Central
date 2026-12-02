// Notas e links: bloco de notas com tags e busca, e uma lista de links salvos por categoria.
// Aviso: não é cofre. Senhas reais ficam no cofre criptografado dos projetos, não aqui.
import { C, M, rows, ins, upd, del, put, drop, nn, e, head, tabs, empty } from './ctx.js';

const N = { tab: 'notas', q: '', tag: '' };
const tagsOf = (s) => [...new Set(String(s || '').split(',').map((t) => t.trim().toLowerCase().replace(/^#/, '')).filter(Boolean))].slice(0, 12).map((t) => t.slice(0, 30));
const LOOKS_SECRET = /(senha|password|passwd|token|api[_ -]?key|secret)\s*[:=]/i;
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export const mod = {
  id: 'notas', name: 'Notas e links', group: 'Vida e estudos', desc: 'Bloco de notas com tags e links salvos',
  icon: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  tables: ['notes', 'saved_links'],
  async load() { [M.notes, M.links] = await Promise.all([rows('notes', 'updated_at'), rows('saved_links', 'created_at')]); },
  view() {
    const right = N.tab === 'links' ? '<button class="btn primary" data-action="nt-new-link">+ Link</button>' : '<button class="btn primary" data-action="nt-new">+ Nota</button>';
    return head('Notas e links', right) + tabs(N.tab, [['notas', `Notas (${M.notes.length})`], ['links', `Links (${M.links.length})`]], 'nt-tab') +
      `<input type="search" class="block-search" placeholder="Buscar ${N.tab === 'links' ? 'links' : 'notas'}…" value="${e(N.q)}" data-action-input="nt-q" aria-label="Buscar">` +
      `<div class="mod-body" id="nt-list">${N.tab === 'links' ? vLinks() : vNotes()}</div>`;
  },
  search(q) {
    const nq = norm(q);
    return [...M.notes.filter((n) => norm(n.title + ' ' + n.body + ' ' + n.tags.join(' ')).includes(nq)).map((n) => ({ t: n.title, s: 'Nota' + (n.tags.length ? ' · #' + n.tags.join(' #') : ''), href: '#/m/notas', act: ['nt-edit', n.id] })),
      ...M.links.filter((l) => norm(l.title + ' ' + l.url + ' ' + (l.category || '')).includes(nq)).map((l) => ({ t: l.title, s: 'Link · ' + l.url, href: C.safeUrl(l.url), ext: true }))];
  },
};
function vNotes() {
  const nq = norm(N.q);
  const allTags = [...new Set(M.notes.flatMap((n) => n.tags))].sort();
  const list = M.notes.filter((n) => (!N.tag || n.tags.includes(N.tag)) && (!nq || norm(n.title + ' ' + n.body + ' ' + n.tags.join(' ')).includes(nq)))
    .sort((a, b) => (b.pinned - a.pinned) || b.updated_at.localeCompare(a.updated_at));
  return `${allTags.length ? `<div class="row chips" style="margin-bottom:10px"><button class="chip ${N.tag ? '' : 'on'}" data-action="nt-tag" data-t="">Todas</button>${allTags.map((t) => `<button class="chip ${N.tag === t ? 'on' : ''}" data-action="nt-tag" data-t="${e(t)}">#${e(t)}</button>`).join('')}</div>` : ''}
  <div class="notes-grid">${list.map((n) => `<button class="card note" data-action="nt-edit" data-id="${n.id}"><div class="t">${n.pinned ? '<span class="pin" aria-label="Fixada">●</span> ' : ''}${e(n.title)}</div><div class="small note-body">${e(n.body.slice(0, 220))}</div>${n.tags.length ? `<div class="small muted">#${n.tags.map(e).join(' #')}</div>` : ''}<div class="small muted">${C.fmtTs(n.updated_at)}</div></button>`).join('') || empty(N.q ? 'Nenhuma nota com esse texto.' : 'Nenhuma nota ainda.')}</div>`;
}
function vLinks() {
  const nq = norm(N.q);
  const list = M.links.filter((l) => !nq || norm(l.title + ' ' + l.url + ' ' + (l.category || '')).includes(nq));
  const cats = [...new Set(list.map((l) => l.category || 'Sem categoria'))].sort();
  return cats.map((c) => `<div class="section"><h2>${e(c)}</h2></div><div class="stack">${list.filter((l) => (l.category || 'Sem categoria') === c).map((l) => `<div class="card item"><div style="min-width:0"><a class="t" href="${e(C.safeUrl(l.url))}" target="_blank" rel="noopener noreferrer">${e(l.title)}</a><div class="small muted ellip">${e(l.url)}</div></div><button class="btn sm" data-action="nt-edit-link" data-id="${l.id}">Editar</button></div>`).join('')}</div>`).join('') || empty('Nenhum link salvo.');
}
function formNote(n = {}) {
  return `<form data-form="nt-note" class="stack"><input type="hidden" name="id" value="${e(n.id || '')}">
    <label>Título*<input name="title" required maxlength="160" value="${e(n.title || '')}"></label>
    <label>Texto<textarea name="body" rows="10" maxlength="50000">${e(n.body || '')}</textarea></label>
    <label>Tags (separadas por vírgula)<input name="tags" value="${e((n.tags || []).join(', '))}" placeholder="escola, ideias"></label>
    <label class="switch"><input type="checkbox" name="pinned" ${n.pinned ? 'checked' : ''}><span>Fixar no topo</span></label>
    <p class="small muted" style="margin:0">Não guarde senhas reais aqui: as notas não são criptografadas.</p>
    <div class="row"><button class="btn primary">Salvar</button>${n.id ? `<button type="button" class="btn danger" data-action="nt-del" data-id="${n.id}">Excluir</button>` : ''}</div></form>`;
}
function formLink(l = {}) {
  const cats = [...new Set(M.links.map((x) => x.category).filter(Boolean))];
  return `<form data-form="nt-link" class="stack"><input type="hidden" name="id" value="${e(l.id || '')}">
    <label>Endereço*<input name="url" required maxlength="600" value="${e(l.url || '')}" placeholder="https://"></label>
    <label>Título*<input name="title" required maxlength="160" value="${e(l.title || '')}"></label>
    <label>Categoria<input name="category" list="nt-cats" maxlength="40" value="${e(l.category || '')}"><datalist id="nt-cats">${cats.map((c) => `<option value="${e(c)}">`).join('')}</datalist></label>
    <div class="row"><button class="btn primary">Salvar</button>${l.id ? `<button type="button" class="btn danger" data-action="nt-del-link" data-id="${l.id}">Excluir</button>` : ''}</div></form>`;
}
export const actions = {
  'nt-tab': (el) => { N.tab = el.dataset.t; N.q = ''; C.route(); },
  'nt-tag': (el) => { N.tag = el.dataset.t; C.route(); },
  'nt-new': () => C.openModal('Nova nota', formNote()),
  'nt-edit': (el) => C.openModal('Nota', formNote(M.notes.find((n) => n.id === el.dataset.id))),
  'nt-del': (el) => C.guard(async () => { if (!(await C.confirmModal('Excluir esta nota?'))) return; await del('notes', el.dataset.id); drop(M.notes, el.dataset.id); C.closeModal(); C.route(); }),
  'nt-new-link': () => C.openModal('Novo link', formLink()),
  'nt-edit-link': (el) => C.openModal('Editar link', formLink(M.links.find((l) => l.id === el.dataset.id))),
  'nt-del-link': (el) => C.guard(async () => { if (!(await C.confirmModal('Excluir este link?'))) return; await del('saved_links', el.dataset.id); drop(M.links, el.dataset.id); C.closeModal(); C.route(); }),
};
// busca enquanto digita, sem perder o foco do campo
export function onInput(el) {
  if (el.dataset.actionInput !== 'nt-q') return false;
  N.q = el.value;
  const box = document.getElementById('nt-list');
  if (box) box.innerHTML = N.tab === 'links' ? vLinks() : vNotes();
  return true;
}
export const forms = {
  'nt-note': async (f, d) => {
    if (LOOKS_SECRET.test(d.body || '') && !(await C.confirmModal('Esta nota parece ter uma senha ou chave. As notas não são criptografadas. Salvar mesmo assim?', 'Salvar'))) return C.openModal('Nota', formNote({ ...d, tags: tagsOf(d.tags), pinned: !!d.pinned }));
    const obj = { title: d.title.trim(), body: d.body || '', tags: tagsOf(d.tags), pinned: !!d.pinned };
    put(M.notes, d.id ? await upd('notes', d.id, obj) : await ins('notes', obj));
    C.closeModal(); C.toast('Nota salva'); C.route();
  },
  'nt-link': async (f, d) => {
    const obj = { title: d.title.trim(), url: C.safeUrl(d.url), category: nn(d.category) };
    put(M.links, d.id ? await upd('saved_links', d.id, obj) : await ins('saved_links', obj));
    C.closeModal(); C.toast('Link salvo'); C.route();
  },
};

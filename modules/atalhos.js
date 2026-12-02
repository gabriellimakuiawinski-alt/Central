// Atalhos para seus outros apps e sites (RPG, fichas, Steam Match, Cifra no Tempo…), com ícone de letra ou emoji.
import { C, M, rows, ins, upd, del, put, drop, nn, e, head, empty } from './ctx.js';

const A = { edit: false };
export async function addShortcut(obj) {
  if (!M.shortcuts) M.shortcuts = await rows('shortcuts', 'position', true);
  if (M.shortcuts.some((s) => s.url === obj.url)) return;
  M.shortcuts.push(await ins('shortcuts', { ...obj, position: M.shortcuts.length }));
}
const initial = (s) => (s.icon || s.name.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2) || '?');

export const mod = {
  id: 'atalhos', name: 'Atalhos', group: 'Vida e estudos', desc: 'Seus apps e sites num toque',
  icon: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><path d="M17.5 14v7M14 17.5h7"/>',
  tables: ['shortcuts'],
  async load() { M.shortcuts = await rows('shortcuts', 'position', true); },
  view() {
    const cats = [...new Set(M.shortcuts.map((s) => s.category || 'Geral'))];
    return head('Atalhos', `<button class="btn sm" data-action="sc-editmode">${A.edit ? 'Pronto' : 'Organizar'}</button><button class="btn primary" data-action="sc-new">+ Atalho</button>`) +
      (cats.map((c) => `<div class="section"><h2>${e(c)}</h2></div><div class="sc-grid">${M.shortcuts.filter((s) => (s.category || 'Geral') === c).map(tile).join('')}</div>`).join('') ||
        empty('Nenhum atalho. Adicione os sites que você mais usa (mesa de RPG, fichas, Steam Match…). Em Projetos pessoais, cada site do GitHub tem o botão “+ Atalho”.'));
  },
  dash() {
    if (!M.shortcuts.length) return '';
    return `<section class="card sc-dash"><div class="row between"><h2>Atalhos</h2><a class="small" href="#/m/atalhos">todos</a></div><div class="sc-grid sm">${M.shortcuts.slice(0, 8).map(tile).join('')}</div></section>`;
  },
  search(q) { return M.shortcuts.filter((s) => (s.name + ' ' + s.url).toLowerCase().includes(q)).map((s) => ({ t: s.name, s: 'Atalho · ' + s.url, href: C.safeUrl(s.url), ext: true })); },
};
function tile(s) {
  if (A.edit && location.hash.startsWith('#/m/atalhos')) return `<button class="sc" data-action="sc-edit" data-id="${s.id}"><span class="sc-i">${e(initial(s))}</span><span class="sc-n">${e(s.name)}</span><span class="small muted">editar</span></button>`;
  return `<a class="sc" href="${e(C.safeUrl(s.url))}" target="_blank" rel="noopener noreferrer"><span class="sc-i">${e(initial(s))}</span><span class="sc-n">${e(s.name)}</span></a>`;
}
function form(s = {}) {
  const cats = [...new Set(M.shortcuts.map((x) => x.category).filter(Boolean))];
  return `<form data-form="sc" class="stack"><input type="hidden" name="id" value="${e(s.id || '')}">
    <label>Nome*<input name="name" required maxlength="60" value="${e(s.name || '')}"></label>
    <label>Endereço*<input name="url" required maxlength="600" value="${e(s.url || '')}" placeholder="https://"></label>
    <div class="two"><label>Ícone (1 a 2 letras ou emoji)<input name="icon" maxlength="8" value="${e(s.icon || '')}"></label>
    <label>Categoria<input name="category" list="sc-cats" maxlength="40" value="${e(s.category || '')}" placeholder="RPG, Estudos…"><datalist id="sc-cats">${cats.map((c) => `<option value="${e(c)}">`).join('')}</datalist></label></div>
    <div class="row"><button class="btn primary">Salvar</button>${s.id ? `<button type="button" class="btn" data-action="sc-up" data-id="${s.id}">Mover para o início</button><button type="button" class="btn danger" data-action="sc-del" data-id="${s.id}">Excluir</button>` : ''}</div></form>`;
}
export const actions = {
  'sc-new': () => C.openModal('Novo atalho', form()),
  'sc-edit': (el) => C.openModal('Editar atalho', form(M.shortcuts.find((s) => s.id === el.dataset.id))),
  'sc-editmode': () => { A.edit = !A.edit; C.route(); },
  'sc-del': (el) => C.guard(async () => { if (!(await C.confirmModal('Excluir este atalho?'))) return; await del('shortcuts', el.dataset.id); drop(M.shortcuts, el.dataset.id); C.closeModal(); C.route(); }),
  'sc-up': (el) => C.guard(async () => {
    const s = M.shortcuts.find((x) => x.id === el.dataset.id); if (!s) return;
    const order = [s, ...M.shortcuts.filter((x) => x !== s)];
    for (let i = 0; i < order.length; i++) if (order[i].position !== i) put(M.shortcuts, await upd('shortcuts', order[i].id, { position: i }));
    M.shortcuts.sort((a, b) => a.position - b.position); C.closeModal(); C.route();
  }),
};
export const forms = {
  sc: async (f, d) => {
    const obj = { name: d.name.trim(), url: C.safeUrl(d.url), icon: nn(d.icon), category: nn(d.category) };
    if (d.id) put(M.shortcuts, await upd('shortcuts', d.id, obj)); else M.shortcuts.push(await ins('shortcuts', { ...obj, position: M.shortcuts.length }));
    C.closeModal(); C.route();
  },
};

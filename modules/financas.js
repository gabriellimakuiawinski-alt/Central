// Finanças pessoais: entradas e gastos lançados à mão, total por categoria e limite por categoria.
// Sem ligação com banco. Recebimentos de clientes podem entrar com um clique. Nada daqui vai para o assistente sem você pedir.
import { C, M, rows, ins, upd, del, put, drop, today, num, nn, sum, e, head, tabs, empty, SVG } from './ctx.js';

export const CATS_OUT = ['Alimentação', 'Transporte', 'Lazer', 'Assinaturas', 'Estudos', 'Roupas', 'Saúde', 'Casa', 'Presentes', 'Ferramentas de trabalho', 'Outros'];
export const CATS_IN = ['Sites', 'Mesada', 'Salário', 'Vendas', 'Presente', 'Outros'];
const F = { month: today().slice(0, 7), tab: 'mes' };
const monthName = (k) => { const t = new Date(k + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1); };
const shift = (k, n) => { const d = new Date(k + '-15T12:00:00'); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 7); };

export const mod = {
  id: 'financas', name: 'Finanças pessoais', group: 'Negócio', locked: true, keys: ['fin', 'budgets'], desc: 'Entradas, gastos e limite por categoria',
  icon: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/>',
  tables: ['fin_transactions', 'fin_budgets'],
  async load() { [M.fin, M.budgets] = await Promise.all([rows('fin_transactions', 'happened_on', false, 5000), rows('fin_budgets', 'category', true)]); },
  view() {
    const k = F.month;
    const tx = M.fin.filter((t) => t.happened_on.slice(0, 7) === k);
    const inc = sum(tx.filter((t) => t.kind === 'entrada'), (t) => t.amount), out = sum(tx.filter((t) => t.kind === 'gasto'), (t) => t.amount);
    const cats = new Map();
    for (const t of tx.filter((x) => x.kind === 'gasto')) cats.set(t.category, (cats.get(t.category) || 0) + Number(t.amount));
    for (const b of M.budgets) if (!cats.has(b.category)) cats.set(b.category, 0);
    const maxCat = Math.max(1, ...cats.values(), ...M.budgets.map((b) => Number(b.monthly_limit)));
    const pending = importable();
    return head('Finanças pessoais', '<button class="btn primary" data-action="fin-new">+ Lançamento</button>', '#/painel') + `
    <div class="row between" style="margin-bottom:12px"><button class="iconbtn" data-action="fin-month" data-d="-1" aria-label="Mês anterior">‹</button><b>${monthName(k)}</b><button class="iconbtn" data-action="fin-month" data-d="1" aria-label="Próximo mês" ${k >= today().slice(0, 7) ? 'disabled' : ''}>›</button></div>
    <div class="grid g3"><div class="card stat"><div class="k">Entradas</div><div class="v pos">${C.brl(inc)}</div></div><div class="card stat"><div class="k">Gastos</div><div class="v neg">${C.brl(out)}</div></div><div class="card stat"><div class="k">Saldo</div><div class="v ${inc - out < 0 ? 'neg' : ''}">${C.brl(inc - out)}</div></div></div>
    ${pending.length && k === today().slice(0, 7) ? `<div class="notice">${pending.length} recebimento${pending.length > 1 ? 's' : ''} de cliente neste mês ainda não lançado${pending.length > 1 ? 's' : ''} (${C.brl(sum(pending, (p) => p.amount))}). <button class="btn sm" data-action="fin-import">Lançar como entrada</button></div>` : ''}
    ${tabs(F.tab, [['mes', 'Lançamentos'], ['categorias', 'Por categoria']], 'fin-tab')}
    <div class="mod-body">${F.tab === 'categorias' ? `<div class="card stack">${[...cats.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => {
      const b = M.budgets.find((x) => x.category === c), lim = b ? Number(b.monthly_limit) : 0, over = lim && v > lim;
      return `<div><div class="row between"><span>${e(c)}</span><span class="num ${over ? 'neg' : ''}">${C.brl(v)}${lim ? ` <span class="muted small">de ${C.brl(lim)}</span>` : ''}</span></div>
        <div class="bar ${over ? 'over' : ''}"><i style="--p:${((v / (lim || maxCat)) * 100).toFixed(1)}%"></i></div></div>`; }).join('') || empty('Nenhum gasto neste mês.')}
      <button class="btn sm" data-action="fin-budgets">Definir limites por categoria</button></div>`
      : `<div class="stack">${tx.map((t) => `<div class="card item"><div><div class="t">${e(t.description || t.category)}</div><div class="small muted">${C.fmtDate(t.happened_on)} · ${e(t.category)}${t.payment_id ? ' · cliente' : ''}</div></div>
        <div class="row"><b class="num ${t.kind === 'entrada' ? 'pos' : 'neg'}">${t.kind === 'entrada' ? '+' : '−'}${C.brl(t.amount)}</b><button class="btn sm" data-action="fin-edit" data-id="${t.id}">Editar</button></div></div>`).join('') || empty('Nenhum lançamento neste mês.')}</div>`}</div>`;
  },
  dash() {
    const k = today().slice(0, 7), tx = M.fin.filter((t) => t.happened_on.slice(0, 7) === k);
    if (!tx.length) return '';
    const out = sum(tx.filter((t) => t.kind === 'gasto'), (t) => t.amount), inc = sum(tx.filter((t) => t.kind === 'entrada'), (t) => t.amount);
    const over = M.budgets.filter((b) => sum(tx.filter((t) => t.kind === 'gasto' && t.category === b.category), (t) => t.amount) > Number(b.monthly_limit));
    return `<a class="card today-card ${over.length ? 'bad' : ''}" href="#/m/financas"><div class="tc-h">${SVG(mod.icon)}<span>Meu dinheiro</span></div><div class="tc-v num">${C.brl(inc - out)}</div><div class="small muted">${over.length ? 'Passou do limite: ' + e(over.map((b) => b.category).join(', ')) : 'saldo do mês'}</div></a>`;
  },
  search(q) { return M.fin.filter((t) => ((t.description || '') + ' ' + t.category).toLowerCase().includes(q)).slice(0, 10).map((t) => ({ t: t.description || t.category, s: `Finanças · ${C.brl(t.amount)} · ${C.fmtDate(t.happened_on)}`, href: '#/m/financas' })); },
};
// pagamentos de clientes recebidos no mês atual que ainda não viraram entrada
function importable() {
  const k = today().slice(0, 7), done = new Set(M.fin.map((t) => t.payment_id).filter(Boolean));
  return (C.payments() || []).filter((p) => p.paid_at && p.paid_at.slice(0, 7) === k && !done.has(p.id));
}
function formTx(t = {}) {
  const kind = t.kind || 'gasto', cats = kind === 'entrada' ? CATS_IN : CATS_OUT;
  const extra = [...new Set(M.fin.map((x) => x.category))].filter((c) => !cats.includes(c));
  return `<form data-form="fin-tx" class="stack"><input type="hidden" name="id" value="${e(t.id || '')}">
    <div class="tabs"><label class="tab ${kind === 'gasto' ? 'on' : ''}"><input type="radio" name="kind" value="gasto" ${kind === 'gasto' ? 'checked' : ''} data-action-change="fin-kind" hidden>Gasto</label><label class="tab ${kind === 'entrada' ? 'on' : ''}"><input type="radio" name="kind" value="entrada" ${kind === 'entrada' ? 'checked' : ''} data-action-change="fin-kind" hidden>Entrada</label></div>
    <div class="two"><label>Valor (R$)*<input name="amount" required inputmode="decimal" value="${e(t.amount ?? '')}" autofocus></label><label>Data<input name="happened_on" type="date" value="${e(t.happened_on || today())}"></label></div>
    <label>Categoria<input name="category" list="fin-cats" required maxlength="40" value="${e(t.category || cats[0])}"><datalist id="fin-cats">${[...cats, ...extra].map((c) => `<option value="${e(c)}">`).join('')}</datalist></label>
    <label>Descrição<input name="description" maxlength="200" value="${e(t.description || '')}"></label>
    <div class="row"><button class="btn primary">Salvar</button>${t.id ? `<button type="button" class="btn danger" data-action="fin-del" data-id="${t.id}">Excluir</button>` : ''}</div></form>`;
}
function formBudgets() {
  const cats = [...new Set([...CATS_OUT, ...M.fin.filter((t) => t.kind === 'gasto').map((t) => t.category), ...M.budgets.map((b) => b.category)])];
  return `<form data-form="fin-budgets" class="stack"><p class="small muted" style="margin:0">Deixe em branco para não ter limite. O cartão do painel avisa quando passar.</p>
    ${cats.map((c, i) => `<label class="row between">${e(c)}<input name="b${i}" data-cat="${e(c)}" inputmode="decimal" style="max-width:130px" placeholder="sem limite" value="${e(M.budgets.find((b) => b.category === c)?.monthly_limit ?? '')}"></label>`).join('')}
    <button class="btn primary">Salvar limites</button></form>`;
}
export const actions = {
  'fin-new': () => C.openModal('Novo lançamento', formTx()),
  'fin-edit': (el) => C.openModal('Editar lançamento', formTx(M.fin.find((t) => t.id === el.dataset.id))),
  'fin-del': (el) => C.guard(async () => { if (!(await C.confirmModal('Excluir este lançamento?'))) return; await del('fin_transactions', el.dataset.id); drop(M.fin, el.dataset.id); C.closeModal(); C.route(); }),
  'fin-month': (el) => { F.month = shift(F.month, Number(el.dataset.d)); C.route(); },
  'fin-tab': (el) => { F.tab = el.dataset.t; C.route(); },
  'fin-budgets': () => C.openModal('Limites por categoria', formBudgets()),
  'fin-import': () => C.guard(async () => {
    const list = importable(); if (!list.length) return;
    const proj = (id) => (C.projects() || []).find((p) => p.id === id);
    const r = await ins('fin_transactions', list.map((p) => ({ kind: 'entrada', amount: Number(p.amount), happened_on: p.paid_at.slice(0, 10), category: 'Sites', description: ('Recebido: ' + (proj(p.project_id)?.name || 'projeto')).slice(0, 200), payment_id: p.id })));
    M.fin.unshift(...r); C.toast(`${r.length} entrada${r.length > 1 ? 's' : ''} lançada${r.length > 1 ? 's' : ''}`); C.route();
  }),
};
export function onChange(el) {
  if (el.dataset.actionChange !== 'fin-kind') return false;
  const f = el.form, d = Object.fromEntries(new FormData(f));
  const cur = { id: d.id, kind: d.kind, amount: d.amount, happened_on: d.happened_on, description: d.description, category: d.kind === 'entrada' ? CATS_IN[0] : CATS_OUT[0] };
  C.openModal(d.id ? 'Editar lançamento' : 'Novo lançamento', formTx(cur));
  return true;
}
export const forms = {
  'fin-tx': async (f, d) => {
    const amount = num(d.amount);
    if (!(amount > 0)) throw new Error('Informe um valor maior que zero.');
    const obj = { kind: d.kind === 'entrada' ? 'entrada' : 'gasto', amount, happened_on: d.happened_on || today(), category: d.category.trim().slice(0, 40), description: nn(d.description) };
    put(M.fin, d.id ? await upd('fin_transactions', d.id, obj) : await ins('fin_transactions', obj));
    M.fin.sort((a, b) => b.happened_on.localeCompare(a.happened_on));
    F.month = obj.happened_on.slice(0, 7);
    C.closeModal(); C.toast('Lançado'); C.route();
  },
  'fin-budgets': async (f) => {
    for (const inp of f.querySelectorAll('input[data-cat]')) {
      const cat = inp.dataset.cat, v = num(inp.value), cur = M.budgets.find((b) => b.category === cat);
      if (v > 0 && (!cur || Number(cur.monthly_limit) !== v)) {
        const r = await C.sb.from('fin_budgets').upsert({ category: cat, monthly_limit: v }, { onConflict: 'user_id,category' }).select().single();
        if (r.error) throw r.error; put(M.budgets, r.data);
      } else if (!(v > 0) && cur) { await del('fin_budgets', cur.id); drop(M.budgets, cur.id); }
    }
    C.closeModal(); C.toast('Limites salvos'); C.route();
  },
};

// Projetos pessoais: detector automático dos repositórios com GitHub Pages nas suas contas
// + monitor (o agendador confere se cada site está no ar e avisa por push quando cai).
// A lista de repositórios é lida pelo navegador na API pública do GitHub (sem token).
import { C, M, rows, upd, put, fn, e, head, empty, saveSettings, SVG } from './ctx.js';
import { focusMinutes } from './foco.js';

const G = { syncing: false, error: null, show: 'todos' };
const accounts = () => (C.settings()?.gh_accounts || []).filter(Boolean);
const fmtH = (m) => (m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)}h${Math.round(m % 60) ? String(Math.round(m % 60)).padStart(2, '0') : ''}`);

async function sync(manual) {
  if (G.syncing) return;
  const accs = accounts();
  if (!accs.length) return;
  G.syncing = true; G.error = null; C.rerender();
  try {
    const found = [];
    for (const acc of accs) {
      const r = await fetch(`https://api.github.com/users/${encodeURIComponent(acc)}/repos?per_page=100&type=owner&sort=pushed`, { headers: { Accept: 'application/vnd.github+json' } });
      if (r.status === 404) throw new Error(`Conta “${acc}” não encontrada no GitHub.`);
      if (r.status === 403 || r.status === 429) throw new Error('O GitHub limitou as consultas por agora (60 por hora sem login). Tente mais tarde.');
      if (!r.ok) throw new Error('GitHub respondeu ' + r.status);
      for (const repo of await r.json()) {
        if (!repo.has_pages || repo.fork) continue;
        const pages = repo.name.toLowerCase() === `${acc.toLowerCase()}.github.io` ? `https://${acc.toLowerCase()}.github.io/` : `https://${acc.toLowerCase()}.github.io/${repo.name}/`;
        found.push({ account: acc, repo: repo.name, description: repo.description ? String(repo.description).slice(0, 400) : null, language: repo.language, repo_url: repo.html_url, pages_url: repo.homepage && /^https?:\/\//.test(repo.homepage) ? repo.homepage : pages, pushed_at: repo.pushed_at });
      }
    }
    const known = new Set(M.ghProjects.map((g) => g.account.toLowerCase() + '/' + g.repo.toLowerCase()));
    const fresh = found.filter((f) => !known.has(f.account.toLowerCase() + '/' + f.repo.toLowerCase()));
    // novos entram com is_new = true; os já conhecidos só atualizam os dados vindos do GitHub
    const oldOnes = found.filter((f) => !fresh.includes(f));
    if (oldOnes.length) { const r = await C.sb.from('gh_projects').upsert(oldOnes, { onConflict: 'user_id,account,repo' }); if (r.error) throw r.error; }
    if (fresh.length) { const r = await C.sb.from('gh_projects').insert(fresh.map((f) => ({ ...f, is_new: true }))); if (r.error) throw r.error; }
    M.ghProjects = await rows('gh_projects', 'pushed_at');
    localStorage.setItem('central.gh.sync', String(Date.now()));
    if (manual) C.toast(fresh.length ? `${fresh.length} projeto${fresh.length > 1 ? 's' : ''} novo${fresh.length > 1 ? 's' : ''} encontrado${fresh.length > 1 ? 's' : ''}` : 'Nenhum projeto novo');
    if (manual || fresh.length) { try { await fn('central-cron', { check_sites: true }); M.ghProjects = await rows('gh_projects', 'pushed_at'); } catch (err) { console.warn('verificação', err); } }
  } catch (err) { G.error = err.message; if (manual) C.toast(err.message, true); }
  G.syncing = false; C.rerender();
}
// sincroniza sozinho 1x por dia ao abrir o app
export function autoSync() {
  const last = Number(localStorage.getItem('central.gh.sync') || 0);
  if (accounts().length && Date.now() - last > 20 * 3600e3) sync(false);
}

export const mod = {
  id: 'projetos', name: 'Projetos pessoais', group: 'Negócio', desc: 'Seus sites no GitHub Pages, com aviso se algum cair',
  icon: '<path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"/>',
  tables: ['gh_projects'],
  async load() { M.ghProjects = await rows('gh_projects', 'pushed_at'); },
  view() {
    const accs = accounts();
    const list = M.ghProjects.filter((g) => (G.show === 'ocultos' ? g.hidden : !g.hidden) && (G.show !== 'fora' || g.online === false));
    const down = M.ghProjects.filter((g) => !g.hidden && g.online === false).length;
    return head('Projetos pessoais', `<button class="btn sm" data-action="gh-accounts">Contas</button><button class="btn sm primary" data-action="gh-sync" ${G.syncing ? 'disabled' : ''}>${G.syncing ? 'Procurando…' : 'Procurar agora'}</button>`) + `
    ${!accs.length ? `<form class="card stack" data-form="gh-accounts"><p style="margin:0">Informe as contas do GitHub para encontrar os projetos com GitHub Pages.</p><label>Contas (separadas por vírgula)<input name="accounts" value="gabriellimakuiawinski-alt"></label><button class="btn primary">Salvar e procurar</button></form>` : ''}
    ${G.error ? `<div class="notice bad">${e(G.error)}</div>` : ''}
    ${accs.length ? `<div class="tabs mod-tabs">${[['todos', 'Todos'], ['fora', `Fora do ar${down ? ' (' + down + ')' : ''}`], ['ocultos', 'Ocultos']].map(([k, n]) => `<button class="tab ${G.show === k ? 'on' : ''}" data-action="gh-show" data-t="${k}">${n}</button>`).join('')}</div>` : ''}
    <div class="gh-grid">${list.map(card).join('') || (accs.length ? empty(G.show === 'todos' ? 'Nenhum repositório com GitHub Pages encontrado ainda. Toque em “Procurar agora”.' : 'Nada aqui.') : '')}</div>
    ${accs.length ? `<p class="small muted">Contas: ${accs.map(e).join(', ')}. A busca roda sozinha uma vez por dia ao abrir o app; o agendador confere os sites a cada 6 horas.</p>` : ''}`;
  },
  dash() {
    const novos = M.ghProjects.filter((g) => g.is_new && !g.hidden), down = M.ghProjects.filter((g) => g.online === false && !g.hidden);
    if (!novos.length && !down.length) return '';
    return `<a class="card today-card ${down.length ? 'bad' : ''}" href="#/m/projetos"><div class="tc-h">${SVG(mod.icon)}<span>Projetos</span></div><div class="tc-v">${down.length ? down.length + ' fora do ar' : novos.length + ' novo' + (novos.length > 1 ? 's' : '')}</div><div class="small muted">${e((down.length ? down : novos).slice(0, 2).map((g) => g.repo).join(', '))}</div></a>`;
  },
  search(q) { return M.ghProjects.filter((g) => (g.repo + ' ' + (g.description || '')).toLowerCase().includes(q)).map((g) => ({ t: g.repo, s: 'Projeto pessoal' + (g.description ? ' · ' + g.description : ''), href: '#/m/projetos' })); },
};
function card(g) {
  const st = g.online == null ? '<span class="badge">não verificado</span>' : g.online ? `<span class="badge ok">no ar${g.ms ? ' · ' + g.ms + ' ms' : ''}</span>` : `<span class="badge bad">fora do ar${g.status ? ' · ' + g.status : ''}</span>`;
  const fm = focusMinutes((s) => s.gh_project_id === g.id);
  return `<div class="card gh ${g.is_new ? 'new' : ''}"><div class="row between"><b>${e(g.repo)}</b>${g.is_new ? '<span class="badge mid">novo</span>' : ''}</div>
    ${g.description ? `<div class="small">${e(g.description)}</div>` : ''}
    <div class="small muted">${[g.language, g.pushed_at ? 'último commit ' + C.fmtDate(g.pushed_at) : null, fm ? 'foco ' + fmtH(fm) : null].filter(Boolean).map(e).join(' · ')}</div>
    <div class="row" style="flex-wrap:wrap;gap:6px">${st}${g.checked_at ? `<span class="small muted">${C.fmtTs(g.checked_at)}</span>` : ''}</div>
    <div class="row" style="flex-wrap:wrap;gap:6px"><a class="btn sm" href="${e(C.safeUrl(g.pages_url))}" target="_blank" rel="noopener noreferrer">Abrir site</a><a class="btn sm" href="${e(C.safeUrl(g.repo_url))}" target="_blank" rel="noopener noreferrer">Repositório</a>
      <button class="btn sm" data-action="gh-shortcut" data-id="${g.id}">+ Atalho</button>${g.is_new ? `<button class="btn sm" data-action="gh-seen" data-id="${g.id}">Visto</button>` : ''}<button class="btn sm" data-action="gh-hide" data-id="${g.id}">${g.hidden ? 'Mostrar' : 'Ocultar'}</button></div></div>`;
}
function formAccounts() {
  return `<form data-form="gh-accounts" class="stack"><label>Contas do GitHub (separadas por vírgula)<input name="accounts" value="${e(accounts().join(', ') || 'gabriellimakuiawinski-alt')}"></label>
    <p class="small muted" style="margin:0">Só repositórios públicos com GitHub Pages ativo entram. Forks ficam de fora.</p><button class="btn primary">Salvar</button></form>`;
}
export const actions = {
  'gh-sync': () => sync(true),
  'gh-show': (el) => { G.show = el.dataset.t; C.route(); },
  'gh-accounts': () => C.openModal('Contas do GitHub', formAccounts()),
  'gh-seen': (el) => C.guard(async () => { put(M.ghProjects, await upd('gh_projects', el.dataset.id, { is_new: false })); C.route(); }),
  'gh-hide': (el) => C.guard(async () => { const g = M.ghProjects.find((x) => x.id === el.dataset.id); put(M.ghProjects, await upd('gh_projects', g.id, { hidden: !g.hidden, is_new: false })); C.route(); }),
  'gh-shortcut': (el) => C.guard(async () => {
    const g = M.ghProjects.find((x) => x.id === el.dataset.id); if (!g) return;
    const { addShortcut } = await import('./atalhos.js');
    await addShortcut({ name: g.repo.slice(0, 60), url: g.pages_url, category: 'Meus projetos' });
    C.toast('Atalho criado');
  }),
};
export const forms = {
  'gh-accounts': async (f, d) => {
    const list = [...new Set(String(d.accounts || '').split(/[,\s]+/).map((x) => x.trim().replace(/^@/, '')).filter((x) => /^[a-z0-9-]{1,39}$/i.test(x)))].slice(0, 10);
    await saveSettings({ gh_accounts: list });
    C.closeModal(); C.route(); sync(true);
  },
};

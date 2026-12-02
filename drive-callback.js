// Retorno do login do Google (Drive e Agenda): guarda o token só nesta aba (sessionStorage) e volta para a tela certa.
// O token fica fora da URL do app para não se misturar com as rotas nem com a sessão do Supabase.
(function () {
  const p = new URLSearchParams(location.hash.slice(1));
  const kind = sessionStorage.getItem('central.oauth.kind') === 'gcal' ? 'gcal' : 'drive';
  sessionStorage.removeItem('central.oauth.kind');
  const back = new URL('./', location.href).toString() + (kind === 'gcal' ? '#/m/agenda' : '#/config');
  history.replaceState(null, '', location.pathname);
  const state = sessionStorage.getItem('central.drive.state');
  sessionStorage.removeItem('central.drive.state');
  const ok = p.get('access_token') && state && p.get('state') === state;
  const tok = ok ? JSON.stringify({ token: p.get('access_token'), exp: Date.now() + Number(p.get('expires_in') || 3600) * 1000 }) : null;
  if (kind === 'gcal') {
    if (ok) sessionStorage.setItem('central.gcal.token', tok);
    else sessionStorage.setItem('central.gcal.error', p.get('error') || 'retorno inválido');
  } else if (ok) {
    sessionStorage.setItem('central.drive.token', tok);
  } else {
    sessionStorage.removeItem('central.drive.pending');
    sessionStorage.setItem('central.drive.error', p.get('error') || 'retorno inválido');
  }
  location.replace(back);
})();

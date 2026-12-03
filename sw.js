// Cache só do "esqueleto" do app (arquivos estáticos). Dados do Supabase nunca passam por aqui.
const CACHE = 'central-v24';
const SHELL = ['./', 'index.html', 'styles.css', 'minimal.css', 'glass.css', 'anim.css', 'anim.js', 'app.js', 'leads.js', 'lead-providers.js', 'lead-score.js', 'lead-messages.js', 'crypto.js', 'config.js', 'theme.js', 'extras.js', 'sync.js', 'vendor/qrcode.mjs', 'vendor/supabase.js', 'manifest.webmanifest', 'icons/icon-192.png',
  'modules/index.js', 'modules/ctx.js', 'modules/treino.js', 'modules/hevy.js', 'modules/catalogo.js', 'modules/tempo.js', 'modules/noticias.js', 'modules/foco.js', 'modules/projetos.js', 'modules/financas.js',
  'modules/escola.js', 'modules/habitos.js', 'modules/notas.js', 'modules/atalhos.js', 'modules/agenda.js', 'modules/assistente.js', 'modules/alarme.js', 'modules/seguranca.js', 'modules/push.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  // Rede primeiro (pega atualizações); se estiver offline, usa o cache.
  e.respondWith(
    fetch(req, { cache: 'no-cache' }) // revalida sempre: o GitHub Pages guarda arquivos por 10 min
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match('index.html')))
  );
});

// Notificações push (lembretes, resumo da manhã, site fora do ar). O texto vem da Edge Function central-cron.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Central', body: e.data?.text() || '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Central', {
    body: d.body || '', tag: d.tag || undefined, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png',
    data: { url: d.url || '#/inicio' }, renotify: !!d.tag,
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const hash = String(e.notification.data?.url || '#/inicio');
  const target = new URL('./', self.registration.scope).toString() + (hash.startsWith('#') ? hash : '#/inicio');
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url.startsWith(self.registration.scope)) { c.navigate(target).catch(() => {}); return c.focus(); }
    return self.clients.openWindow(target);
  }));
});

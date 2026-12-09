/* Мини-Фронт — офлайн-кэш для iPhone (и любого браузера).
   0.22.14: версия сети кешируется целиком, обновление подтягивается при следующем запуске. */
const CACHE = 'minifront-v110';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './update.json'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES).catch(() => {})));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const targetUrl = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const cl of all) {
      if ('focus' in cl) return cl.focus();
    }
    if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
  })());
});

self.addEventListener('message', e => {
  const d = e && e.data;
  if (!d || d.type !== 'MF_NOTIFY') return;
  e.waitUntil(
    self.registration.showNotification(d.title || 'Мини-Фронт', {
      body: d.body || '',
      icon: './icon-192.png',
      badge: './icon-192.png',
      tag: d.tag || ('mf' + (d.id || 1)),
      renotify: true,
      vibrate: [140, 80, 140],
      data: { url: './' }
    }).catch(() => {})
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;                 // чужие хосты (github api) не трогаем
  // стратегия: сначала сеть, при обрыве — кэш (чтобы обновления игры приезжали сразу)
  const noStore = url.pathname.endsWith('/update.json') || url.pathname.endsWith('/sw.js');
  e.respondWith((async () => {
    try {
      const r = await fetch(req, { cache: noStore ? 'no-store' : 'no-cache' });
      if (r && r.ok && !noStore) {
        const c = await caches.open(CACHE);
        c.put(req, r.clone()).catch(() => {});
      }
      return r;
    } catch (err) {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const idx = await caches.match('./index.html');
        if (idx) return idx;
      }
      throw err;
    }
  })());
});

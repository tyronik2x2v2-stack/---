/* Мини-Фронт — офлайн-кэш для iPhone (и любого браузера).
   0.56.3: сеть важнее кэша, а сам файл игры (15+ МБ) больше не копируется в CacheStorage —
   копия в кэше занимала на телефоне лишние 15 МБ и могла «залипать» старой версией.
   В кэше лежат только мелкие файлы оболочки; игра всегда берётся из сети, а без сети —
   из кэша, если он есть. */
// 0.60.2: создание сервера из dashboard — кэш v126.
const CACHE = 'minifront-v128';
const OLD = ['minifront-v127','minifront-v126','minifront-v125','minifront-v124','minifront-v123','minifront-v122'];
const SMALL = ['./manifest.webmanifest', './icon-192.png', './icon-512.png'];
const GAME = ['./', './index.html'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SMALL).catch(() => {})));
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
  const isGame = req.mode === 'navigate' || GAME.some(p => url.pathname.endsWith(p));
  if (isGame) {
    // 0.56.3: игру всегда тянем из сети мимо любых кэшей. Упало — пробуем то, что есть в кэше.
    e.respondWith((async () => {
      try {
        const r = await fetch(req, { cache: 'no-store' });
        if (r && r.ok) return r;
        throw new Error('http ' + (r ? r.status : 0));
      } catch (err) {
        const hit = await caches.match(req, { ignoreSearch: true });
        if (hit) return hit;
        const idx = await caches.match('./index.html');
        if (idx) return idx;
        throw err;
      }
    })());
    return;
  }
  // мелкие файлы оболочки: из сети с обновлением кэша, без сети — из кэша
  e.respondWith((async () => {
    try {
      const r = await fetch(req, { cache: 'no-cache' });
      if (r && r.ok) {
        const key = new URL(req.url).pathname;
        if (SMALL.some(p => key.endsWith(p))) {
          caches.open(CACHE).then(c => c.put(req, r.clone())).catch(() => {});
        }
      }
      return r;
    } catch (err) {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});

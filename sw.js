/* Мини-Фронт — офлайн-кэш для iPhone (и любого браузера).
   0.22.14: версия сети кешируется целиком, обновление подтягивается при следующем запуске. */
const CACHE = 'minifront-v42';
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

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;                 // чужие хосты (github api) не трогаем
  // стратегия: сначала сеть, при обрыве — кэш (чтобы обновления игры приезжали сразу)
  e.respondWith((async () => {
    try {
      const r = await fetch(req, { cache: 'no-cache' });
      if (r && r.ok) {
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

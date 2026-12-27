const BUILD = '__BUILD__';
const BASE = new URL('./', location.href).pathname;            // the folder this file is served from
const SHELL_FILES = /*__SHELL__*/[];
const SHELL = `mw-shell-${BUILD}`;
const WORLD = 'mw-world';

self.addEventListener('install', (event) => {
  // Big immutable files: answered from Cache Storage without waking this worker; a miss goes to network.
  try {
    event.addRoutes?.({ condition: { urlPattern: BASE + 'world/*', requestMethod: 'get' }, source: { cacheName: WORLD } });
  } catch {}
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    // 'reload' bypasses the HTTP cache so an update never installs a stale index.html
    await cache.addAll(SHELL_FILES.map((u) => new Request(u, { cache: 'reload' })));
    if (!self.registration.active) await self.skipWaiting();   // first install only
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('mw-shell-') && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(BASE) || url.pathname === BASE + 'world-manifest.json') return;
  if (req.mode === 'navigate') event.respondWith(fromCache(SHELL, BASE, req));
  else if (url.pathname.startsWith(BASE + 'world/')) event.respondWith(world(req));
  else event.respondWith(fromCache(SHELL, req, req));
});

async function fromCache(name, key, req) {
  const hit = await (await caches.open(name)).match(key, { ignoreVary: true });
  return hit ?? fetch(req);
}

async function world(req) {
  const hit = await (await caches.open(WORLD)).match(req.url, { ignoreVary: true });
  if (!hit) return fetch(req);
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '');
  if (!range) return hit;
  const blob = await hit.blob(), size = blob.size;              // only for <audio>/<video>, see the notes below
  let start = range[1] === '' ? size - Number(range[2]) : Number(range[1]);
  let end = range[1] === '' || range[2] === '' ? size - 1 : Math.min(Number(range[2]), size - 1);
  start = Math.max(0, start);
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(blob.slice(start, end + 1), { status: 206, headers: {
    'Content-Type': hit.headers.get('Content-Type') ?? 'application/octet-stream',
    'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' } });
}

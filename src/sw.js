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
    await self.skipWaiting();                                  // a new version never waits: pages of the old one still find their files ( see activate )
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // the version before this one stays: somebody may be in the middle of a walk with it. Older ones go
    const old = (await caches.keys()).filter((k) => k.startsWith('mw-shell-') && k !== SHELL);
    for (const k of old.slice(0, -1)) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(BASE) || url.pathname === BASE + 'world-manifest.json' || url.search === '?now') return;      // ?now: src/pwa/register.js asks what is online, not what is stored
  if (req.mode === 'navigate') event.respondWith(page(req));
  else if (url.pathname.startsWith(BASE + 'world/')) event.respondWith(world(req));
  else event.respondWith(file(req));
});

// The page itself comes from the network, so a new version is there at the first ordinary load. Offline or on a slow line: the stored one
async function page(req) {
  const kept = async () => (await caches.open(SHELL)).match(BASE, { ignoreVary: true });
  try { const r = await fetch(BASE, { cache: 'no-cache', signal: AbortSignal.timeout(3000) }); if (r.ok) return r; } catch { /* the stored one */ }
  return (await kept()) ?? fetch(req);
}

// Its files carry their content in their names: whichever version has it, it is the right one
async function file(req) {
  const hit = await (await caches.open(SHELL)).match(req, { ignoreVary: true });
  if (hit) return hit;
  for (const k of await caches.keys()) if (k.startsWith('mw-shell-') && k !== SHELL) { const old = await (await caches.open(k)).match(req, { ignoreVary: true }); if (old) return old; }
  return fetch(req);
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

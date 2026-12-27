import { BASE } from '../core/paths.js'; import { settings } from '../core/settings.js';
const CACHE = 'mw-world', MANIFEST = BASE + 'world-manifest.json';
const sleep = (ms, signal) => new Promise((ok, no) => {
  const t = setTimeout(ok, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); no(signal.reason); }, { once: true });
});

export async function readWorldManifest() {
  const cache = await caches.open(CACHE);
  try {
    const r = await fetch(MANIFEST, { cache: 'no-cache' });
    if (!r.ok || !r.headers.get('content-type')?.includes('json')) throw new Error('bad manifest');
    await cache.put(MANIFEST, r.clone());
    return await r.json();
  } catch (e) {                                                  // offline: the last good copy
    const hit = await cache.match(MANIFEST);
    if (hit) return hit.json();
    throw e;
  }
}

/** Resumable: finished files are kept, a half-written file is never stored. */
export async function downloadWorld({ onProgress = () => {}, signal, concurrency = 10, group } = {}) {
  const manifest = await readWorldManifest();
  const cache = await caches.open(CACHE);
  const have = new Set((await cache.keys()).map((r) => { const u = new URL(r.url); return u.pathname + u.search; }));
  // the camera hands are behind the dev password: whoever has not opened that door does not have to fetch them ( 35 MB )
  const hands = (u) => /\/world\/(track\/|tex\/hand_)/.test(u), want = manifest.assets.filter((a) => (!group || a.group === group) && (settings.dev || !hands(a.url)));
  const total = want.reduce((s, a) => s + a.bytes, 0);
  const queue = want.filter((a) => !have.has(a.url)).sort((a, b) => b.bytes - a.bytes);  // big first: no long tail
  let done = total - queue.reduce((s, a) => s + a.bytes, 0);
  onProgress(done, total);

  async function one(asset) {
    for (let attempt = 0; ; attempt++) {
      let got = 0;
      try {
        // no-store: do not keep a second copy of 200 MB in the HTTP cache
        const res = await fetch(asset.url, { signal, cache: 'no-store', priority: 'low' });
        const type = res.headers.get('content-type') ?? 'application/octet-stream';
        if (res.status !== 200 || type.startsWith('text/html')) throw new Error(`${asset.url}: ${res.status} ${type}`);
        const counted = res.body.pipeThrough(new TransformStream({
          transform(chunk, c) { got += chunk.byteLength; done += chunk.byteLength; onProgress(done, total); c.enqueue(chunk); },
          flush(c) { if (got !== asset.bytes) c.error(new Error(`${asset.url}: ${got} of ${asset.bytes} bytes`)); },
        }));
        // fresh headers: the body is already decoded, so Content-Encoding/Length must not be copied
        await cache.put(asset.url, new Response(counted, { status: 200, headers: { 'Content-Type': type } }));
        return;
      } catch (e) {
        done -= got; onProgress(done, total);
        if (signal?.aborted || e?.name === 'QuotaExceededError' || attempt >= 3) throw e;
        await sleep([500, 1500, 4000][attempt], signal);
      }
    }
  }
  const lane = async () => { while (queue.length) { signal?.throwIfAborted(); await one(queue.shift()); } };
  await Promise.all(Array.from({ length: concurrency }, lane));
  return manifest;
}

/** Call only from the title screen of the only open window. */
export async function pruneWorld(manifest) {
  const keep = new Set([...manifest.assets.map((a) => a.url), MANIFEST]);
  const cache = await caches.open(CACHE);
  for (const r of await cache.keys()) { const u = new URL(r.url); if (!keep.has(u.pathname + u.search)) await cache.delete(r); }
}

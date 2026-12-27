// In production every /world/ file is addressed with its content hash, so it matches the cached download.
// Callers write '/world/...'; BASE is the folder the site is served from ('/' at home, '/moving-world/' on GitHub Pages).
export const BASE = import.meta.env.BASE_URL;
let map = null;
export const setManifest = (m) => { map = new Map(m.assets.map((a) => [a.url.split('?')[0], a.url])); };
export const asset = (path) => { const p = BASE + path.slice(1); return map?.get(p) ?? p; };

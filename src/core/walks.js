// walks.js - save states. A walk is where you stand, what your map knows, the benches you rested on, how long you have walked, and a picture. As many as you like, all on this device and nowhere else.
//   walks.list   newest first: { id, name, made, at, x, y, z, yaw, pitch, place, secs, chart ( text ), share 0..1, found, rests, thumb ( Blob ) }
//   walks.now    the one being walked, or null      walks.guest = true: on somebody else's walk, nothing of mine is written
// The walk under way is written to localStorage every few seconds, because that also works while a page is closing. IndexedDB holds all of them with their pictures.
const LIVE = 'mw.live', DB = 'moving-world', ORDER = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }, drop = (k) => { try { localStorage.removeItem(k); } catch {} };
const id = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join(''), sound = (r) => r && typeof r.id === 'string' && Number.isFinite(r.x) && Number.isFinite(r.z);
const ask = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export class Walks {
  constructor() { this.db = null; this.all = new Map(); this.id = null; this.guest = false; this.urls = new Map(); this.subs = new Set(); }
  static async open() {
    const w = new Walks(); try { const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore('walks', { keyPath: 'id' }); w.db = await Promise.race([ask(q), new Promise((_, no) => setTimeout(() => no(new Error('no answer')), 2500))]); w.db.onversionchange = () => { w.db.close(); w.db = null; }; for (const r of await ask(w.db.transaction('walks').objectStore('walks').getAll())) if (sound(r)) w.all.set(r.id, r); } catch (e) { console.warn('walks', e); }
    const live = read(LIVE); if (sound(live)) { const r = w.all.get(live.id); if (!r || live.at >= r.at) { w.all.set(live.id, { thumb: null, ...r, ...live }); w.put(live.id); } }
    // from the time before there were several: the one place and the one map become the first walk
    const old = read('mw.save'); if (old && Number.isFinite(old.x) && Number.isFinite(old.z)) { let chart = null, names = {}; try { chart = localStorage.getItem('mw.chart'); names = JSON.parse(chart ?? '{}').names ?? {}; } catch {} const r = w.add({ ...old, chart, found: Object.keys(names).length }); if (await w.put(r.id)) { drop('mw.save'); drop('mw.chart'); } }
    w.id = w.list[0]?.id ?? null; return w;
  }
  get list() { return [...this.all.values()].sort((a, b) => b.at - a.at); }
  get now() { return this.guest ? null : this.all.get(this.id) ?? null; }
  /** the one I come back to after a visit */
  get mine() { return this.all.get(this.id) ?? null; }
  on(fn) { this.subs.add(fn); } tell() { for (const f of this.subs) f(); }
  title() { const used = new Set([...this.all.values()].map((r) => r.name)); for (let i = 0; ; i++) { const n = i < 10 ? ORDER[i] + ' walk' : `Walk ${i + 1}`; if (!used.has(n)) return n; } }
  add(r) { const t = Date.now(), n = { name: this.title(), made: t, at: t, place: '', secs: 0, chart: null, share: 0, found: 0, rests: 0, thumb: null, yaw: 0, pitch: 0, ...r, id: id() }; this.all.set(n.id, n); this.tell(); return n; }
  /** walk this one from now on */
  take(id) { this.guest = false; this.id = id; this.flush(); this.tell(); return this.now; }
  patch(p) { const r = this.now; if (r) Object.assign(r, p); return r; }
  /** at once, also while the page is closing */
  flush() { const r = this.now; if (!r) return; const { thumb, ...rest } = r; void thumb; write(LIVE, rest); }
  async put(id = this.id) { const r = this.all.get(id); if (!r || !this.db) return false; try { const t = this.db.transaction('walks', 'readwrite'); t.objectStore('walks').put(r); await new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); }); return true; } catch (e) { console.warn('walks', e); return false; } }
  rename(id, name) { const r = this.all.get(id); name = String(name).replace(/\s+/g, ' ').trim().slice(0, 40); if (!r || !name) return; r.name = name; if (id === this.id) this.flush(); this.put(id); this.tell(); }
  /** a second one from here: go on with one, keep the other */
  copy(id) { const r = this.all.get(id); if (!r) return null; let name = r.name.replace(/ \(\d+\)$/, ''), k = 2; const used = new Set([...this.all.values()].map((e) => e.name)); while (used.has(`${name} (${k})`)) k++; const c = this.add({ ...r, name: `${name} (${k})`, made: Date.now(), at: r.at - 1 }); this.put(c.id); return c; }
  async remove(id) { this.all.delete(id); if (read(LIVE)?.id === id) drop(LIVE); if (this.id === id) this.id = null; const u = this.urls.get(id); if (u) { URL.revokeObjectURL(u.url); this.urls.delete(id); } try { await ask(this.db.transaction('walks', 'readwrite').objectStore('walks').delete(id)); } catch {} this.tell(); }
  picture(blob) { const r = this.now; if (!r || !blob) return; r.thumb = blob; this.put(); this.tell(); }
  url(r) { if (!r?.thumb) return ''; const u = this.urls.get(r.id); if (u?.blob === r.thumb) return u.url; if (u) URL.revokeObjectURL(u.url); const url = URL.createObjectURL(r.thumb); this.urls.set(r.id, { blob: r.thumb, url }); return url; }
}

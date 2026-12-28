// chart.js - what your own map remembers: where you have been, what of it is already on the paper, which places have a name. No pictures here, so node can test it ( tools/map/test.mjs ).
// The sheet is a grid of 16 m squares. Every square you step into is a drop of ink, wider where you stand high and see far. Drops wait in the order you walked until the map is opened:
// then they run out over the paper one after the other, along your way.
import { L, wrapD } from '../world/wrap.js'; import { SHEET, PLACES, AREAS, NAMES } from './places.js'; import { benchById } from '../places/benches.js';
export const N = 256, CELL = L / N, LOOK = { near: 170, high: 210, seat: 390, places: PLACES.length };          // metres one draws round oneself; more from a height; from a bench, where one has time
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x; const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', DEC = Object.fromEntries([...B64].map((c, i) => [c, i]));
const packBits = (b) => { let s = '', run = 0; const out = () => { while (run) { const n = Math.min(run, 63); s += '.' + B64[n]; run -= n; } }; for (let i = 0; i < b.length; i += 3) { const v = b[i] << 16 | (b[i + 1] ?? 0) << 8 | (b[i + 2] ?? 0); if (!v) { run++; continue; } out(); s += B64[v >> 18] + B64[v >> 12 & 63] + B64[v >> 6 & 63] + B64[v & 63]; } return s; };          // mostly empty: runs of nothing are counted
const readBits = (s, b) => { let o = 0; for (let i = 0; i < s.length && o < b.length;) { if (s[i] === '.') { o += 3 * (DEC[s[i + 1]] ?? 0); i += 2; continue; } const v = DEC[s[i]] << 18 | DEC[s[i + 1]] << 12 | DEC[s[i + 2]] << 6 | DEC[s[i + 3]]; if (o < b.length) b[o] = v >> 16; if (o + 1 < b.length) b[o + 1] = v >> 8 & 255; if (o + 2 < b.length) b[o + 2] = v & 255; o += 3; i += 4; } };
export const cellOf = (x, z) => { const i = Math.floor((x - SHEET.x0) / CELL) & N - 1, j = Math.floor((z - SHEET.z0) / CELL) & N - 1; return j * N + i; };
export class Chart {
  /** height( x, z ), store: { get(), set( text ) } */
  constructor({ height, store = null }) {
    this.height = height; this.store = store; this.been = new Uint8Array(N * N / 8); this.want = new Float32Array(N * N); this.ink = new Float32Array(N * N); this.wet = new Float32Array(N * N); this.data = new Uint8Array(N * N * 4);        // colour, how wet it still is, rain ( rain.js )
     this.live = []; this.on = new Uint8Array(N * N);
    this.queue = []; this.names = NAMES.map((n) => ({ id: n.id, found: 0, inked: false, k: 0, wait: -1 })); this.seats = new Set(); this.cell = -1; this.t = 0; this.flowing = 0; this.dirty = true; this.changed = false; this.wide = new Map(); this.rests = new Map(); this.news_ = null; this.load();
  }
  /** another walk: everything is forgotten, then read from the other store. The arrays stay the same ones, the picture hangs on them */
  swap(store) { this.save(); this.store = store; for (const a of [this.been, this.want, this.ink, this.wet, this.on]) a.fill(0); for (let i = 0; i < N * N; i++) this.data[i * 4] = this.data[i * 4 + 1] = 0; this.live.length = this.queue.length = 0; this.line = null; this.seats.clear(); this.rests.clear(); this.cell = -1; this.changed = false; this.news_ = null; for (const n of this.names) { n.found = 0; n.inked = false; n.k = 0; n.wait = -1; } this.load(); }
  // ---- in company everybody draws on the same map. news(): what I have learnt since the last time, merge(): what others tell. Things are only ever added, so the order does not matter
  tell_(k, v) { ((this.news_ ??= {})[k] ??= []).push(v); }
  fresh() { const n = this.news_; this.news_ = null; return n; }
  /** the whole map as text, without the order in which it was walked */
  whole_() { return { been: packBits(this.been), seats: [...this.seats], names: this.names.filter((n) => n.found).map((n) => n.id), rests: [...this.rests.keys()] }; }
  /** returns the ids of places and benches that are new here */
  merge(m, quiet = false) { const out = { names: [], rests: [] }, cell = (c) => Number.isInteger(c) && c >= 0 && c < N * N, add = (c) => { if (this.been[c >> 3] & 1 << (c & 7)) return; this.been[c >> 3] |= 1 << (c & 7); if (quiet) this.drop(c, this.reach(c), true); else this.queue.push([c, this.reach(c)]); this.changed = true; }; if (!m || typeof m !== 'object') return out;
    if (typeof m.been === 'string') { const b = new Uint8Array(N * N / 8); readBits(m.been, b); for (let c = 0; c < N * N; c++) if (b[c >> 3] & 1 << (c & 7)) add(c); } else if (Array.isArray(m.been)) for (const c of m.been) if (cell(c)) add(c);
    if (Array.isArray(m.seats)) for (const c of m.seats) if (cell(c) && !this.seats.has(c)) { this.seats.add(c); const r = Math.max(LOOK.seat, this.reach(c) + 90); if (quiet) this.drop(c, r, true); else this.queue.push([c, r]); this.changed = true; }
    if (Array.isArray(m.names)) for (const id of m.names) { const n = this.names.find((e) => e.id === id); if (!n || n.found) continue; n.found = Date.now(); if (quiet) { n.inked = true; n.k = 1; } this.changed = true; out.names.push(id); }
    if (Array.isArray(m.rests)) for (const id of m.rests) if (benchById[id] && !this.rests.has(id)) { this.rests.set(id, { at: Date.now(), k: quiet ? 1 : 0 }); this.changed = true; out.rests.push(id); } if (quiet) this.rest(); return out; }
  /** a bench one has sat on. true the first time */
  settle(id) { if (!benchById[id] || this.rests.has(id)) return false; this.rests.set(id, { at: Date.now(), k: 0 }); this.changed = true; this.tell_('rests', id); return true; }
  /** share of the land that is known, drawn already or not. 0..1 */
  get known() { const b = new Uint8Array(N * N); let s = 0; for (let i = 0; i < N * N; i++) if (this.want[i] > .5) { b[i] = 1; s++; } for (const [c, r] of [...(this.line?.slice(this.released) ?? []), ...this.queue]) { const e = r * .79 / CELL, n = Math.ceil(e), i0 = c % N, j0 = c / N | 0; for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) if (x * x + y * y < e * e) { const q = (j0 + y & N - 1) * N + (i0 + x & N - 1); if (!b[q]) { b[q] = 1; s++; } } } return s / (N * N); }
  /** how far one draws from here: the higher over the land around, the farther */
  reach(c) { let r = this.wide.get(c); if (r) return r; const x = SHEET.x0 + (c % N + .5) * CELL, z = SHEET.z0 + ((c / N | 0) + .5) * CELL, h = this.height(x, z); let m = 0; for (let i = 0; i < 8; i++) m += this.height(x + Math.cos(i * Math.PI / 4) * 260, z + Math.sin(i * Math.PI / 4) * 260) / 8; r = LOOK.near + clamp((h - m - 3) * 3.4, 0, LOOK.high); this.wide.set(c, r); return r; }
  /** called while walking. true when this is a new piece of land */
  step(x, z) { const c = cellOf(x, z); if (c === this.cell) return false; this.cell = c; if (this.been[c >> 3] & 1 << (c & 7)) return false; this.been[c >> 3] |= 1 << (c & 7); this.queue.push([c, this.reach(c)]); this.tell_('been', c); this.changed = true; return true; }
  /** a rest with a view: a wide piece at once. true the first time here */
  survey(x, z) { const c = cellOf(x, z); for (const s of this.seats) if (Math.hypot(wrapD((s % N - c % N) * CELL), wrapD(((s / N | 0) - (c / N | 0)) * CELL)) < 60) return false; this.seats.add(c); this.queue.push([c, Math.max(LOOK.seat, this.reach(c) + 90)]); this.tell_('seats', c); this.changed = true; return true; }
  find(id) { const i = NAMES.findIndex((n) => n.id === id), n = this.names[i]; if (!n || n.found) return false; n.found = Date.now(); this.tell_('names', id); this.changed = true; return true; }
  get found() { let n = 0; for (let i = 0; i < PLACES.length; i++) if (this.names[i].found) n++; return n; }
  get whole() { return this.found === PLACES.length; }
  /** something waits to be drawn */
  get news() { return this.queue.length > 0 || this.names.some((n) => n.found && !n.inked); }
  /** share of the sheet that has colour */
  get share() { let s = 0; for (let i = 0; i < N * N; i++) if (this.want[i] > .5) s++; return s / (N * N); }
  drop(c, r, at = false) { const n = Math.ceil(r / CELL), i0 = c % N, j0 = c / N | 0, W = this.want; for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) { const d = Math.hypot(a, b) * CELL; if (d >= r) continue; const v = clamp((r - d) / (r * .42)), e = v * v * (3 - 2 * v), q = (j0 + b & N - 1) * N + (i0 + a & N - 1); if (e <= W[q]) continue; W[q] = e; if (at) this.ink[q] = e; else if (!this.on[q]) { this.on[q] = 1; this.live.push(q); } } }
  /** the map is open in front of you */
  open() { this.t = 0; this.total = this.queue.length; this.released = 0; this.secs = clamp(1.1 + this.total * .022, 1.1, 5); this.line = this.queue.splice(0); let w = this.total ? .55 * this.secs : .35; for (const n of this.names) if (n.found && !n.inked) { n.wait = w; w += .55; } }
  close() { if (this.line?.length > this.released) this.queue.unshift(...this.line.slice(this.released)); this.line = null; for (const n of this.names) if (n.wait >= 0 && n.k <= 0) n.wait = -1; this.save(); }
  /** dt seconds with the map open. true while something moves on the paper */
  flow(dt) {
    this.t += dt; let busy = false; if (this.line) { if (this.queue.length) { this.line.push(...this.queue.splice(0)); this.total = this.line.length; if (this.released >= this.total - 40) this.secs = Math.max(this.secs, this.t + .01); } const k = clamp(this.t / this.secs), to = this.t >= this.secs ? this.total : Math.floor((1 - (1 - k) ** 1.6) * this.total); while (this.released < to) this.drop(...this.line[this.released++]); if (this.released < this.total) busy = true; }
    const l = this.live, { ink, want, wet, data } = this, up = dt / 1.15, dry = Math.exp(-dt / 1.9); let m = 0; for (let i = 0; i < l.length; i++) { const q = l[i]; if (ink[q] < want[q]) { ink[q] = Math.min(want[q], ink[q] + up * (.35 + .65 * want[q])); wet[q] = Math.min(1, wet[q] + dt * 2.6); } else wet[q] *= dry; data[q * 4] = ink[q] * 255; data[q * 4 + 1] = wet[q] * 255; if (ink[q] < want[q] || wet[q] > .006) l[m++] = q; else { wet[q] = 0; data[q * 4 + 1] = 0; this.on[q] = 0; } } if (l.length) { this.dirty = busy = true; } l.length = m;
    for (const n of this.names) { if (n.found && !n.inked && n.wait < 0 && this.line) n.wait = this.t + .25; if (n.wait >= 0 && this.t > n.wait && n.k < 1) { n.k = Math.min(1, n.k + dt / 2.3); busy = true; if (n.k >= 1) { n.inked = true; n.wait = -1; this.changed = true; } } }
    for (const r of this.rests.values()) if (r.k < 1 && this.t > .5) { r.k = Math.min(1, r.k + dt / .9); busy = true; if (r.k >= 1) this.changed = true; break; } return busy;
  }
  /** what is known already lies dry on the paper */
  rest() { for (let i = 0; i < N * N; i++) { this.data[i * 4] = this.ink[i] * 255; this.data[i * 4 + 1] = 0; } this.dirty = true; }
  save() { if (!this.store || !this.changed) return; this.changed = false; const wait = [...(this.line?.slice(this.released) ?? []), ...this.queue].map(([c, r]) => (this.seats.has(c) && r >= LOOK.seat ? -c - 1 : c)).slice(-6000); this.store.set(JSON.stringify({ v: 1, been: packBits(this.been), wait, seats: [...this.seats], rests: Object.fromEntries([...this.rests].map(([id, r]) => [id, [r.at, r.k >= 1 ? 1 : 0]])), names: Object.fromEntries(this.names.filter((n) => n.found).map((n) => [n.id, [n.found, n.inked ? 1 : 0]])) })); }
  load() { let s = null; try { s = JSON.parse(this.store?.get() ?? 'null'); } catch {} if (s?.v !== 1) { this.rest(); return; } const wait = new Set(); try { readBits(String(s.been), this.been); for (const c of s.seats ?? []) if (c >= 0 && c < N * N) this.seats.add(c | 0); for (const c of s.wait ?? []) { const seat = c < 0, q = seat ? -c - 1 : c; if (!(q >= 0 && q < N * N)) continue; if (seat) wait.add('s' + q); else wait.add(q); this.queue.push([q, seat ? Math.max(LOOK.seat, this.reach(q) + 90) : this.reach(q)]); }
      for (let c = 0; c < N * N; c++) if (this.been[c >> 3] & 1 << (c & 7) && !wait.has(c)) this.drop(c, this.reach(c), true); for (const c of this.seats) if (!wait.has('s' + c)) this.drop(c, Math.max(LOOK.seat, this.reach(c) + 90), true); for (const n of this.names) { const f = s.names?.[n.id]; if (f) { n.found = f[0] || 1; n.inked = !!f[1]; n.k = n.inked ? 1 : 0; } } for (const id in s.rests ?? {}) if (benchById[id]) this.rests.set(id, { at: s.rests[id]?.[0] || 1, k: s.rests[id]?.[1] ? 1 : 0 }); } catch (e) { console.warn('chart', e); } this.rest(); }
}
/** which place, which area is here? Asked a few times a second */
export function whereAmI(x, z, field, out, W = new Float32Array(12)) { out.length = 0; for (const p of PLACES) if (Math.hypot(wrapD(x - p.x), wrapD(z - p.z)) < p.r) out.push(p.id); field.biomes(x, z, W); for (const a of AREAS) if (a.near ? Math.hypot(wrapD(x - a.near[0]), wrapD(z - a.near[1])) < a.near[2] : W[a.biome] > .72) out.push(a.id); return out; }

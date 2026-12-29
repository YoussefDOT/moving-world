// pick.js - the benches on the map, and choosing one of them. Whoever sits on a bench and opens the map moves a small pen over the paper instead of the eyes: the nearest known bench answers, a click goes there.
import { BENCHES } from '../places/benches.js'; import { PLACES, SHEET, toSheet } from './places.js'; import { N } from './chart.js'; import { SIZE } from './sheet.js'; import { wrapD } from '../world/wrap.js';
const { hypot, max, exp, round } = Math, clamp = (x, a, b) => x < a ? a : x > b ? b : x, HALF = 96, REACH = 300, HOLE = SHEET.px - 2 * SHEET.rim;
/** where each bench is drawn, in points of the sheet: beside the drawing of its place, never on top of another bench */
export function layout() {
  const at = BENCHES.map((b) => { const o = toSheet(b.x, b.z, {}); return { id: b.id, name: b.name, x: o.x, y: o.y, hx: o.x, hy: o.y }; }), spots = PLACES.map((p) => { const o = toSheet(p.x, p.z, {}); return { x: o.x + (p.off?.[0] ?? 0), y: o.y + (p.off?.[1] ?? 0) }; });
  for (let k = 0; k < 60; k++) { for (const a of at) { a.x += (a.hx - a.x) * .06; a.y += (a.hy - a.y) * .06; const push = (q, far, w) => { let dx = a.x - q.x, dy = a.y - q.y, d = hypot(dx, dy); if (d >= far) return; if (d < 1) { dx = 1; dy = -.7; d = 1.2; } const f = (far - d) * w; a.x += dx / d * f; a.y += dy / d * f; if (q.id) { q.x -= dx / d * f; q.y -= dy / d * f; } }; for (const s of spots) push(s, 104, .5); for (const b of at) if (b !== a) push(b, 122, .25); a.x = clamp(a.x, SHEET.rim + 60, SHEET.px - SHEET.rim - 60); a.y = clamp(a.y, SHEET.rim + 60, SHEET.px - SHEET.rim - 60); } }
  return at;
}
export class Pick {
  constructor(ctx, chart, pages) {
    Object.assign(this, { ctx, chart, U: pages.U, live: pages.live }); this.at = layout(); this.warm = this.at.map(() => 0); this.x = this.y = 0; this.over = -1; this.on = false; this.shown = 0; this.told = '';
    // which bench a square of the paper belongs to: so the shader looks at one instead of forty
    const d = chart.data; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = SHEET.rim + (i + .5) * HOLE / N, y = SHEET.rim + (j + .5) * HOLE / N; let b = 0, bd = HALF; this.at.forEach((a, k) => { const e = max(Math.abs(a.x - x), Math.abs(a.y - y)); if (e < bd) { bd = e; b = k + 1; } }); d[(j * N + i) * 4 + 3] = b; } chart.dirty = true;
    const canvas = ctx.canvas; addEventListener('mousedown', (e) => { if (this.on && e.button === 0 && document.pointerLockElement === canvas) { e.preventDefault(); this.go(); } });
    // no captured mouse: a finger or the free pointer points at the paper itself
    canvas?.addEventListener('pointermove', (e) => { if (this.on && ctx.player.input.free && e.pointerType === 'mouse') this.touch(e); }); canvas?.addEventListener('pointerdown', (e) => { if (!this.on || !ctx.player.input.free) return; const was = this.over; this.touch(e); if (this.over >= 0 && (e.pointerType === 'mouse' || was === this.over)) this.go(); });
  }
  touch(e) { const a = this.frame; if (!a) return; const c = this.ctx.camera, t = Math.tan(c.fov * Math.PI / 360), x = (e.clientX / innerWidth * 2 - 1) * t * c.aspect, y = (1 - e.clientY / innerHeight * 2) * t, m = c.matrixWorld.elements, r = [0, 1, 2].map((i) => m[i] * x + m[4 + i] * y - m[8 + i]), dot = (v, q) => v.x * q[0] + v.y * q[1] + v.z * q[2], to = [a.p.x - m[12], a.p.y - m[13], a.p.z - m[14]], k = dot(a.z, to) / dot(a.z, r), h = r.map((v, i) => v * k - to[i]); this.x = clamp(.5 + dot(a.x, h) / SIZE, 0, 1) * SHEET.px; this.y = clamp(.5 - dot(a.y, h) / SIZE, 0, 1) * SHEET.px; }
  get here() { return this.ctx.player.seat.state === 'seated' ? this.ctx.bench ?? null : null; }
  go() { const a = this.at[this.over]; if (this.ctx.map?.shown > .1) return; if (a && a.id !== this.here) this.ctx.journey?.travel(a.id); }
  /** may: seated with the map open. frame: axes of the sheet in the world */
  update(dt, may, frame, S) {
    const { ctx, chart, U, at } = this, P = ctx.player, known = chart.rests, on = may && known.size > 0; this.frame = frame;
    if (on && !this.on) { const p = toSheet(P.pos.x, P.pos.z, {}); this.x = p.x + 78; this.y = p.y + 46; P.input.grab = (dx, dy, press) => { if (!P.input.free) { const k = SHEET.px * 1.25 / (1 + S.near); this.x = clamp(this.x + dx * k, SHEET.rim, SHEET.px - SHEET.rim); this.y = clamp(this.y + dy * k, SHEET.rim, SHEET.px - SHEET.rim); } if (press) this.go(); }; } if (!on && this.on) { P.input.grab = null; this.over = -1; } this.on = on;
    if (on) { let best = -1, bd = REACH; at.forEach((a, i) => { if (!known.has(a.id)) return; const d = hypot(a.x - this.x, a.y - this.y); if (d < bd) { bd = d; best = i; } }); if (best !== this.over) { this.over = best; if (best >= 0) try { ctx.audio?.oneShot?.('dropPaper', null, .35); } catch {} } }
    at.forEach((a, i) => { this.warm[i] += ((i === this.over ? 1 : 0) - this.warm[i]) * (1 - exp(-14 * dt)); U.rest.array[i].set(a.x, a.y, known.get(a.id)?.k ?? 0, this.warm[i]); }); this.shown += ((on && !P.input.free ? 1 : 0) - this.shown) * (1 - exp(-10 * dt)); U.tip.value.set(this.x, this.y, this.shown, 0);
    const a = at[this.over], b = a && BENCHES[this.over], far = b ? hypot(wrapD(b.x - P.pos.x), wrapD(b.z - P.pos.z)) : 0, more = [...known.keys()].some((k) => k !== this.here), key = !on ? '' : a ? a.id + (a.id === this.here) : 'none' + more; if (key !== this.told) { this.told = key; ctx.events.emit('bench-over', !on ? null : a ? { id: a.id, name: a.name, here: a.id === this.here, far: round(far / 10) * 10, more } : { more }); }
  }
}


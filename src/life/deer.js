// Roe deer. They graze, lift their heads one after another, watch, and walk off without fuss. They trot only when somebody runs at them.
import { Quad, Neck } from './quad.js'; import { DEER } from './species.js'; import { clamp, ss, wrapPi } from './rig.js'; import { rnd, sign } from './env.js';
const O = { x: 0, z: 0 }, TINT = [1, 1, 1, 1];
class Animal {
  constructor(def, env, buck) { this.q = new Quad(def, DEER, env); this.q.buck = buck; this.n = new Neck(this.q, DEER.neck, { nose: DEER.nose }); this.want = { v: 0, h: 0 }; this.state = 'graze'; this.t = 0; this.next = rnd(1, 5); this.k = 0; this.gone = 1; this.tone = .92 + rnd(.16); this.tint = new Float32Array([this.tone * rnd(.97, 1.05), this.tone, this.tone * rnd(.94, 1.03), 1]); }
}
export class Deer {
  constructor(env, herd, def) { this.env = env; this.herd = herd; this.all = [0, 1, 2, 3].map((i) => new Animal(def, env, i === 1)); this.live = 0; this.mode = 'calm'; this.quiet = 0; this.unseen = 0; this.away = 0; this.steer = 0; }
  get active() { return this.live > 0; }
  // a place for them: open ground, dry, not steep, off to one side
  find(bearing) { const E = this.env; let best = null, bs = -1; for (let k = 0; k < 26; k++) { const far = k & 1, b = (k < 16 ? Math.sign(bearing) : sign()) * rnd(.36, .66), d = far ? rnd(80, 125) : rnd(48, 85); E.at(b, d, O); const y = E.height(O.x, O.z); if (E.wet(O.x, O.z) > -.15 && E.water(O.x, O.z)) continue; if (E.slope(O.x, O.z) > 19 || !E.clear(O.x, O.z, 3)) continue; if ((E.f.pathDist?.(O.x, O.z) ?? 9) < 5) continue; const seen = E.sees(O.x, y + .7, O.z); if (!far && seen) continue; const s = (seen ? 1 : .8) + rnd(.5) - Math.abs(d - 75) * .004; if (s > bs) { bs = s; best = { x: O.x, z: O.z }; } } return best; }
  start(bearing, spot = null) { if (this.live) return false; const E = this.env, s = spot ?? this.find(bearing); if (!s) return false; this.live = spot?.n ?? 2 + (Math.random() * 3 | 0); this.mode = 'calm'; this.unseen = 0; const h0 = rnd(6.28); for (let i = 0; i < this.live; i++) { const a = this.all[i], r = i ? rnd(2.6, 5.5) : 0, g = i * 2.3 + rnd(.8); a.q.scale = a.q.buck ? 1.05 : rnd(.93, 1.02); a.q.place(s.x + Math.sin(g) * r, s.z + Math.cos(g) * r, h0 + rnd(-1.1, 1.1)); a.want.h = a.q.h; a.want.v = 0; a.state = 'graze'; a.n.set('graze'); for (const [k, e] of a.n.a.entries()) e.set(DEER.neck.graze[k] * Math.PI / 180); a.next = rnd(1, 7); a.gone = 0; a.t = 0; } return true; }
  stop() { this.live = 0; }
  alarm(level) { let d = 0; for (let i = 0; i < this.live; i++) { const a = this.all[i]; if (a.state === 'graze' || a.state === 'step') { d += rnd(.25, .6); a.state = 'lift'; a.next = d * (level ? .5 : 1); } } }
  update(dt) {
    const E = this.env, H = this.herd; H.begin(); if (!this.live) { H.end(); return; }
    let cx = 0, cz = 0, near = 1e9; for (let i = 0; i < this.live; i++) { const q = this.all[i].q; cx += q.x / this.live; cz += q.z / this.live; near = Math.min(near, E.dist(q.x, q.z)); }
    const running = E.run, seen = E.inFrame(cx, cz, .2) && E.sees(cx, E.height(cx, cz) + .8, cz); this.unseen = seen ? 0 : this.unseen + dt; if (near > 230 || (near > 90 && this.unseen > 25)) { this.live = 0; H.end(); return; }
    this.quiet = Math.max(0, this.quiet - dt); const stopped = E.still > .4 && E.still < .6 && near < 70;
    if (this.mode === 'calm') { if ((near < 38 || stopped) && this.quiet <= 0) { this.alarm(running); this.quiet = 14; } if (near < 26 || (running && near < 50)) { this.mode = running ? 'trot' : 'leave'; this.away = rnd(26, 40) + (running ? 26 : 0); this.dirT = 0; this.alarm(1); } }
    else { if ((running && near < 44) || near < 17) this.mode = 'trot';                                   // nobody walks up to a roe deer
       if (near > 24 + this.away) { this.mode = 'calm'; this.quiet = 5; for (let i = 0; i < this.live; i++) { const a = this.all[i]; a.state = 'watch'; a.next = rnd(2.5, 5); } } }
    if (this.mode !== 'calm' && (this.dirT = (this.dirT ?? 0) - dt) <= 0) { this.dirT = .6; const base = Math.atan2(cx - E.px, cz - E.pz); let bs = -1e9, by = E.height(cx, cz); for (let k = -4; k <= 4; k++) { const h = base + k * .33; let s = -Math.abs(k) * .35 - Math.abs(wrapPi(h - this.steer)) * .5; for (const d of [6, 14]) { const x = cx + Math.sin(h) * d, z = cz + Math.cos(h) * d, y = E.height(x, z); s -= Math.max(0, Math.abs(y - by) / d - .25) * 9; if (E.wet(x, z) > .05) s -= 5; if (!E.clear(x, z, 1.4)) s -= 1.6; } if (s > bs) { bs = s; this.steer = h; } } }
    for (let i = 0; i < this.live; i++) { const a = this.all[i], q = a.q, w = a.want, d = E.dist(q.x, q.z), toW = Math.atan2(E.px - q.x, E.pz - q.z); a.t += dt; a.next -= dt; a.gone = Math.min(1, a.gone + dt * .5); let look = null, quick = 1;
      switch (a.state) {
        case 'graze': w.v = 0; a.n.set('graze'); if (this.mode !== 'calm') { a.state = 'lift'; a.next = rnd(.1, .5); } else if (a.next < 0) { if (Math.random() < .25) { a.state = 'watch'; a.idle = true; a.next = rnd(2, 4); } else { a.state = 'step'; a.next = rnd(1.2, 2.6); const home = Math.atan2(cx - q.x, cz - q.z), far = ss(4, 9, Math.hypot(cx - q.x, cz - q.z)); w.h = q.h + rnd(-.7, .7); w.h += wrapPi(home - w.h) * far; } } break;
        case 'step': w.v = .34; a.n.set('graze'); if (a.next < 0) { a.state = 'graze'; a.next = rnd(3, 9); } break;
        case 'lift': w.v = 0; if (a.next < 0) { a.state = 'watch'; a.idle = false; a.next = rnd(3, 5); } break;
        case 'watch': w.v = 0; a.n.set('alert'); quick = 1.35; if (this.mode === 'trot') a.next = Math.min(a.next, (d < 16 ? .12 : .45) + i * .12); look = a.idle ? q.h + Math.sin(a.t * .5 + i * 2) * .7 : toW; if (a.next < 0) { a.state = this.mode === 'calm' ? 'graze' : 'go'; a.next = rnd(2, 6); if (this.mode !== 'calm') a.next = rnd(6, 11); } break;
        case 'go': { const trot = this.mode === 'trot', ox = Math.atan2(cx - q.x, cz - q.z), spread = Math.hypot(cx - q.x, cz - q.z); w.v = trot ? 2.9 + .15 * i + 2.5 * ss(24, 12, d) : .92 + .05 * i + .75 * ss(27, 19, d); w.h = this.steer + wrapPi(ox - this.steer) * ss(3.5, 8, spread) * .45 + Math.sin(a.t * .4 + i) * .12; for (let k = 0; k < this.live; k++) if (k !== i) { const o = this.all[k].q, dx = q.x - o.x, dz = q.z - o.z, r = Math.hypot(dx, dz); if (r < 1.7) w.h += clamp(wrapPi(Math.atan2(dx, dz) - w.h), -.8, .8) * (1.7 - r); } a.n.set(trot ? 'trot' : 'walk'); look = !trot && Math.sin(a.t * .45 + i * 1.9) > .72 ? toW : null; if (!trot && a.next < 0 && d > 30) { a.state = 'watch'; a.idle = false; a.next = rnd(1.5, 3.5); } break; }
      }
      if (this.mode !== 'calm' && a.state === 'step') a.state = 'lift';
      q.update(dt, w); a.n.update(dt, look, a.n.name === 'alert' ? clamp((E.y - q.y - 1.6) / Math.max(8, d), -.2, .2) * -.4 : 0, quick); q.y = q.by.x; q.rig.scale = q.scale * ss(0, 1, a.gone); q.rig.bake(); if (d < 300) H.add(q.rig.mat, q.rig.prev, a.tint); }
    H.end(); }
}

// look.js - your head moves the view: about as far as it really moves, softly, so your eyes never have to leave the screen.
//   turn  : a small look aside is a small look aside. Held clearly to one side for a moment, the body follows slowly, until you look back; the view then stays where it is.
//   lean  : the eye moves with you, so you can look past a trunk.
// Straight ahead is wherever your head spends most of its time. It is never guessed from one moment, so nothing goes wrong when you happen to look elsewhere as the camera opens; and the body only turns once that place is known ( 4.5 s ).
// Output: player.look = { yaw, pitch, roll, x, y, z }, added to the camera after everything else. The walk itself does not change by looking around.
import { Crit, softClamp, smooth, clamp, DEG } from '../player/springs.js';
export const GAIN = { yaw: 1.0, pitch: .85, roll: .30, from: 13 * DEG, full: 23 * DEG, wait: .5, turn: 26 * DEG };
const calm = (x, w) => x * (x * x) / (x * x + w * w);                 // nothing trembles around straight ahead
// Where does a value spend its time? A little histogram that forgets in about 40 seconds
class Home {
  constructor(bin = 1.5 * DEG, n = 121) { this.bin = bin; this.n = n; this.h = new Float32Array(n); this.sum = 0; this.x = 0; this.has = false; }
  clear() { this.h.fill(0); this.sum = 0; this.has = false; }
  step(v, w, dt) {
    const { h, n, bin } = this, f = Math.exp(-dt / 40), at = clamp(v / bin + (n - 1) / 2, 1, n - 2), i = Math.floor(at), u = at - i; this.sum = 0; for (let k = 0; k < n; k++) { h[k] *= f; this.sum += h[k]; } h[i] += w * dt * (1 - u); h[i + 1] += w * dt * u; this.sum += w * dt;
    let best = 0, top = -1; for (let k = 2; k < n - 2; k++) { const s = h[k - 2] * .5 + h[k - 1] + h[k] * 1.2 + h[k + 1] + h[k + 2] * .5; if (s > top) { top = s; best = k; } } let m = 0, c = 0; for (let k = Math.max(0, best - 3); k <= Math.min(n - 1, best + 3); k++) { m += h[k]; c += h[k] * (k - (n - 1) / 2) * bin; } const goal = m > 0 ? c / m : v;
    if (!this.has) { this.has = true; this.x = goal; } else this.x += (goal - this.x) * (1 - Math.exp(-dt / (this.sum < 2 ? .25 : .9))); return this.x; }
}
export class Look {
  constructor() { this.zero = null; this.warm = 0; this.homes = { yaw: new Home(), pitch: new Home() }; this.c = Object.fromEntries(['yaw', 'pitch', 'roll', 'x', 'y', 'z'].map((k) => [k, new Crit(13)])); this.f = 0; this.carry = 0; this.hold = 0; this.rate = new Crit(3); this.on = new Crit(5); this.sens = 1; this.turning = true; this.flipX = false; this.flipY = false; this.steer = 0; this.was = 0; this.back = 0; this.lost = 9; }
  center() { this.zero = null; this.warm = 0; for (const h of Object.values(this.homes)) h.clear(); }
  update(dt, h, out, rig, calmer) {
    // a face turned far away is lost to the camera, but you are still looking there: the view waits for you instead of swinging back
    const S = this.sens; this.lost = h.seen ? 0 : this.lost + dt; const wait = Math.abs(this.f) > 12 * DEG ? 4 : 1.2, on = this.on.step(S > 0 && this.zero && this.warm > .5 && this.lost < wait ? 1 : 0, dt, this.lost > 0 ? 1.6 : 5); this.steer = 0;
    if (on < .002 && !h.seen) { for (const k in this.c) { this.c[k].set(0); out[k] = 0; } this.f = this.carry = 0; this.rate.set(0); return; }
    if (h.seen) {
      const Z = this.zero ??= { yaw: h.yaw, pitch: h.pitch, roll: h.roll, x: h.x, y: h.y, z: h.z }, first = this.warm < 1.2; this.warm += dt; const aside = Math.abs(h.yaw - Z.yaw) > 9 * DEG || Math.abs(h.pitch - Z.pitch) > 9 * DEG;
      Z.yaw = this.homes.yaw.step(h.yaw, aside ? .4 : 1, dt); Z.pitch = this.homes.pitch.step(h.pitch, aside ? .4 : 1, dt); for (const q of ['roll', 'x', 'y', 'z']) Z[q] += (h[q] - Z[q]) * (1 - Math.exp(-dt / (first ? .4 : q === 'roll' ? 22 : 14)));
      const w = calmer ? 7 : 12, sx = this.flipX ? -1 : 1, y = (h.yaw - Z.yaw) * sx, p = (h.pitch - Z.pitch) * (this.flipY ? -1 : 1), C = this.c;
      const f = softClamp(calm(y, 1.3 * DEG) * GAIN.yaw * S, 42 * DEG), was = this.f; this.f = f;
      // coming back from a held turn: give back what the body has already taken over, so the view stays
      const df = f - was; if (this.carry && Math.sign(df) !== Math.sign(this.carry)) this.carry = this.carry > 0 ? Math.max(0, this.carry + Math.min(0, df)) : Math.min(0, this.carry + Math.max(0, df));
      // the moment the head starts to come back, the turning is over
      const home = -Math.sign(y) * (y - this.was) / Math.max(dt, 1e-3); this.was = y; this.back += (home - this.back) * (1 - Math.exp(-dt * 18)); const side = Math.sign(y), far = smooth(GAIN.from, GAIN.full, Math.abs(y)) * (1 - smooth(5 * DEG, 18 * DEG, this.back)); this.hold = far > .03 && this.turning && this.warm > 4.5 ? this.hold + dt : 0; const push = far * smooth(GAIN.wait * .4, GAIN.wait * 1.8, this.hold);
      const r = this.rate.step(side * push * GAIN.turn * Math.min(1.5, .5 + .5 * S), dt, push < .05 ? 14 : 3); if (push > 0 || Math.abs(r) > 1e-3) { const take = (f - this.carry) * (1 - Math.exp(-dt / 1.1)) * push; this.carry += take; rig.yawT += take + r * dt; this.steer = r; }
      C.yaw.step(f - this.carry, dt, w); C.pitch.step(softClamp(calm(p, 1.3 * DEG) * GAIN.pitch * S, 30 * DEG), dt, w); C.roll.step(softClamp(calm((h.roll - Z.roll) * sx, 2 * DEG) * GAIN.roll * S, 7 * DEG), dt, w * .7); const m = Math.min(1.3, S);
      C.x.step(softClamp((h.x - Z.x) * sx * .8 * m, .20), dt, w * .7); C.y.step(softClamp((h.y - Z.y) * .6 * m, .14), dt, w * .7); C.z.step(softClamp((h.z - Z.z) * .55 * m, .16), dt, w * .7);
    } else { this.hold = 0; const r = this.rate.step(0, dt, 6); rig.yawT += r * dt; }
    for (const k in this.c) out[k] = this.c[k].x * on;
  }
}

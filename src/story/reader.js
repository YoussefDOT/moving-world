// When a stone may be read (report 09, 5.5): near, in front of its face, looking at it, standing still for a moment. Engine-free, seconds and metres.
const off = (a) => Math.abs(((a % 360) + 540) % 360 - 180);
export class StoneReader {
  constructor({ reach = 3, cone = 17, dwell = 1.5, wrap = 0 } = {}) { Object.assign(this, { reach, cone, dwell, wrap, t: 0, cur: null, cand: null, alpha: 0, hold: 0 }); this.out = { stone: null, alpha: 0 }; }
  // p: { x, y, z, yaw (compass degrees), speed }. stones: [{ x, y, z, face, text, reach? }]
  update(dt, p, stones, enabled = true) {
    let best = null, bo = 1e9; if (enabled) for (let i = 0; i < stones.length; i++) { const s = stones[i], w = this.wrap; let dx = s.x - p.x, dz = s.z - p.z; if (w) { dx -= w * Math.round(dx / w); dz -= w * Math.round(dz / w); } const R = Math.max(this.reach, s.reach ?? 0); if (dx > R || dx < -R || dz > R || dz < -R) continue; const d = Math.hypot(dx, dz); if (d > R || d < .25 || Math.abs(s.y - p.y - 1) > 3) continue; const to = Math.atan2(dx, -dz) * 57.29578, o = off(to - p.yaw); if (s.form !== 'floor' && off(to + 180 - s.face) > 80) continue; if (o < Math.max(this.cone, Math.atan2(.55, d) * 57.3) && o < bo) { bo = o; best = s; } }
    this.t = best && best === this.cand && p.speed < .15 ? this.t + dt : 0; this.cand = best;
    if (best && this.t > this.dwell && this.cur !== best && this.alpha <= 0) { this.cur = best; this.hold = 0; }
    this.hold += dt; const least = this.cur ? 2 + this.cur.text.length * .045 : 0, on = this.cur && enabled && (this.cand === this.cur || (this.hold < least && p.speed < 2.6)); this.alpha = Math.min(1, Math.max(0, this.alpha + dt * (on ? 1 / .9 : -1 / 1.4))); if (!on && this.alpha <= 0) this.cur = null;
    this.out.stone = this.cur; this.out.alpha = this.alpha * this.alpha * (3 - 2 * this.alpha); return this.out;
  }
}

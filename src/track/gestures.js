// gestures.js - what the hands are doing, in plain words. Works on angles and metres, so it is the same for every camera and could be sent to other players.
// Signs that change the walk need both hands and a second of stillness: nobody does that by accident while talking.
import { Quaternion, Vector3 } from 'three/webgpu';
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, Q = new Quaternion(), A = new Vector3(), B = new Vector3(), UP = new Vector3(0, 1, 0), FW = new Vector3(0, 0, -1);
export class Gestures {
  constructor(emit) { this.emit = emit; this.h = [0, 1].map(() => ({ seen: false, curl: new Float32Array(5), fist: false, open: false, point: false, ell: false, back: new Vector3(), dir: new Vector3(), palm: new Vector3(), last: new Vector3(), v: new Vector3(), speed: 0, still: 0, closedAt: -9, openedAt: -9, held: 0 })); this.t = 0; this.gap = 1; this.gapV = 0; this.gapT = -9; this.clapT = -9; this.apart = true; this.palms = 0; this.palmsDone = false; this.frame = 0; this.frameDone = false; this.signals = true; this.hush = false; }
  /** hands: [ { on, p Vector3 wrist in player space ( metres, unscaled ), q Quaternion, a angles } ] */
  update(dt, hands) {
    this.t += dt; const { h, t } = this;
    for (let i = 0; i < 2; i++) { const s = h[i], q = hands[i], was = s.seen; s.seen = q.on; if (!q.on) { s.still = 0; s.speed = 0; s.held = 0; continue; }
      for (let f = 0; f < 4; f++) s.curl[f] = clamp((Math.max(0, q.a[f * 4]) * .8 + q.a[f * 4 + 2] + q.a[f * 4 + 3] * .7) / 3.1); s.curl[4] = clamp((q.a[20] - q.a[16]) * .3 + (.9 - q.a[17]) * .6); const c = s.curl, four = (c[0] + c[1] + c[2] + c[3]) / 4;
      Q.copy(q.q); s.back.copy(UP).applyQuaternion(Q); s.dir.copy(FW).applyQuaternion(Q); s.palm.copy(FW).multiplyScalar(.075).applyQuaternion(Q).add(q.p); if (!was) { s.last.copy(s.palm); s.v.set(0, 0, 0); } A.copy(s.palm).sub(s.last).divideScalar(Math.max(dt, 1e-3)); s.last.copy(s.palm); s.v.lerp(A, 1 - Math.exp(-dt * 16)); s.speed = s.v.length(); s.still = s.speed < .13 ? s.still + dt : Math.max(0, s.still - dt * 4);
      const fist = c[0] > (s.fist ? .30 : .42) && (s.fist ? four > .42 : four > .58), open = four < .24; if (fist && !s.fist) { s.closedAt = t; s.fist = true; this.emit('close', i, s); } else if (!fist && s.fist) { s.fist = false; s.openedAt = t; this.emit('open', i, s); } s.open = open; s.held = fist ? s.held + dt : 0;
      s.point = c[0] < .24 && (c[1] + c[2] + c[3]) / 3 > .42; s.ell = c[0] < .26 && (c[1] + c[2] + c[3]) / 3 > .34 && q.a[17] > .30; }
    const [l, r] = h, both = l.seen && r.seen;
    // clap: the palms rush together. At the last moment one hand hides the other, so the meeting itself is worked out from the approach
    if (both) { const d = l.palm.distanceTo(r.palm); if (t - this.gapT < .12) { const v = (d - this.gap) / Math.max(1e-3, t - this.gapT); this.gapV += (clamp(v, -6, 6) - this.gapV) * Math.min(1, dt * 22); } else this.gapV = 0; this.gap = d; this.gapT = t; if (d > .17) this.apart = true; }
    const age = t - this.gapT, near = this.gap + this.gapV * Math.min(age, .10); if (this.apart && age < .16 && this.gapV < -.65 && near < .085 && t - this.clapT > .20) { this.apart = false; this.clapT = t; this.emit('clap', -1, { power: clamp((-this.gapV - .5) / 2.2, .15, 1) }); }
    if (!both || !this.signals || this.hush) { this.palms = Math.max(0, this.palms - dt * 2); this.frame = Math.max(0, this.frame - dt * 2); if (!both) this.palmsDone = this.frameDone = false; return; }
    // both open palms towards the camera, fingers up, held still: stop, or walk on
    const raised = (s) => s.open && s.back.z > .62 && s.dir.y > .62 && s.speed < .22, up = raised(l) && raised(r); this.palms = clamp(this.palms + (up ? dt / 1.0 : -dt * 3)); if (this.palms >= 1 && !this.palmsDone) { this.palmsDone = true; this.emit('palms', -1, l); } if (!up && this.palms < .3) this.palmsDone = false;
    // a frame made of two thumbs and two index fingers, held still: a photograph
    const size = Math.abs(l.palm.x - r.palm.x), box = l.ell && r.ell && l.speed < .25 && r.speed < .25 && size > .07 && size < .5 && Math.abs(A.copy(l.dir).dot(B.copy(r.dir))) < 1.01 && (l.dir.y > .45 || r.dir.y > .45 || Math.abs(l.dir.x) > .6 || Math.abs(r.dir.x) > .6) && Math.abs(l.palm.y - r.palm.y) > .015; this.frame = clamp(this.frame + (box ? dt / .9 : -dt * 3)); if (this.frame >= 1 && !this.frameDone) { this.frameDone = true; this.emit('frame', -1, l); } if (!box && this.frame < .3) this.frameDone = false;
  }
}

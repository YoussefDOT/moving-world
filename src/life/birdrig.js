// One pose function for every bird: body attitude, wing beat with a wrist that folds on the way up, tail, head, legs.
import { Rig, rotY, preX, preY, preZ, clamp } from './rig.js';
const RB = new Float64Array(9), W = new Float64Array(9);
export class BirdRig extends Rig {
  constructor(def) { super(def); this.beat = 0; this.st = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, flying: true, amp: .6, mid: .08, wrist: .5, sweep: 0, spread: 1, fan: 1, tailPitch: 0, tailRoll: 0, headYaw: 0, headPitch: 0, headRoll: 0, legs: 1, leg: 0 }; }
  // s.legs 1 = trailing in flight, 0 = standing. amp = half stroke (rad), wrist = how much the hand lags and folds, sweep = hand drawn back, spread < 1 shortens the wing
  pose() { const s = this.st, I = this.i, R = this.R; rotY(RB, s.yaw); preX(RB, RB, -s.pitch); preZ(RB, RB, s.roll); R[0].set(RB); this.put(0, s.x, s.y, s.z);
    this.hang(I.head); preY(R[I.head], RB, s.headYaw); preX(R[I.head], R[I.head], -s.headPitch); if (s.headRoll) preZ(R[I.head], R[I.head], s.headRoll); this.hang(I.tail); preX(R[I.tail], RB, -s.tailPitch); preZ(R[I.tail], R[I.tail], s.tailRoll); if (s.fan !== 1) { const q = R[I.tail]; q[0] *= s.fan; q[3] *= s.fan; q[6] *= s.fan; }
    for (const [i, sg] of [[I.legL, 1], [I.legR, -1]]) { this.hang(i); preX(R[i], RB, s.legs * 1.45 + s.leg * sg); }
    if (!s.flying) { this.hang(I.fold); R[I.fold].set(RB); this.hide(I.wAL); this.hide(I.wBL); this.hide(I.wAR); this.hide(I.wBR); for (const i of [I.wAL, I.wBL, I.wAR, I.wBR]) this.put(i, s.x, s.y, s.z); return; }
    this.hide(I.fold); this.put(I.fold, s.x, s.y, s.z); const b = this.beat, up = Math.sin(b), v = Math.cos(b), a = s.mid + s.amp * up, lift = clamp(v), h = -s.amp * s.wrist * v * .9 - s.mid * .4, sw = s.sweep + lift * s.wrist * clamp(s.amp * 1.3) * .75, tw = -v * s.amp * .22;   // hand lags a quarter beat, folds on the upstroke
    for (const [A, B, sg] of [[I.wAL, I.wBL, 1], [I.wAR, I.wBR, -1]]) { this.hang(A); preZ(W, RB, sg * a); preX(W, W, tw * .5); preY(W, W, -sg * sw * .35); R[A].set(W); this.hang(B); preZ(W, W, sg * h); preX(W, W, tw); preY(W, W, sg * sw); R[B].set(W); if (s.spread !== 1) for (const q of [R[A], R[B]]) { q[0] *= s.spread; q[3] *= s.spread; q[6] *= s.spread; } }
  }
}

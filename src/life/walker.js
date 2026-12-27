// Your own shadow. A figure that only the shadow maps can see. The head is always where the camera is, the feet keep the clock of the footsteps
// and stay planted on the ground, and everything between is solved. So it fits any pace, crouching, jumping, landing, sitting and swimming.
// It reads ctx.player.shadowPose.state for what the body is doing ( walk, air, sit, swim, lie, climb, slide ) and works without it. Coordinates here are world coordinates.
import { Rig, Ease, clamp, lerp, ss, wrapPi, rotY, preX, preZ } from './rig.js';
import * as G from '../player/gait.js'; import { lap } from './lap.js';
const runBlend = G.runBlend ?? ((v) => ss(2.2, 3.1, v)), stepRate = G.stepRate ?? ((v) => lerp(1.76 * Math.pow(Math.max(v / 1.25, 1e-4), .446), 2.5 + .07 * v, runBlend(v)));
const RP = new Float64Array(9), RC = new Float64Array(9), RN = new Float64Array(9), RH = new Float64Array(9), RL = new Float64Array(9), T = [0, 0, 0];
// turn a hanging bone ( it points along -y ) towards a direction, k of the way
const aim = (R, x, y, z, k) => { const l = Math.hypot(x, y, z) || 1, a = -R[1], b = -R[4], c = -R[7]; x = a + (x / l - a) * k; y = b + (y / l - b) * k; z = c + (z / l - c) * k; const m = Math.hypot(x, y, z) || 1; x /= m; y /= m; z /= m; const vx = b * z - c * y, vy = c * x - a * z, vz = a * y - b * x, d = a * x + b * y + c * z, q = 1 / (1 + Math.max(-.98, d)); for (let j = 0; j < 3; j++) { const p = R[j], s = R[3 + j], t = R[6 + j], e = vx * p + vy * s + vz * t; R[j] = p * d + (vy * t - vz * s) + vx * e * q; R[3 + j] = s * d + (vz * p - vx * t) + vy * e * q; R[6 + j] = t * d + (vx * s - vy * p) + vz * e * q; } };
const EYE = [0, 1.675, .105];                                              // the camera inside the resting figure
class Foot { constructor(s) { this.s = s; this.p = [0, 0, 0]; this.a = [0, 0, 0]; this.sw = -1; this.dur = .34; this.roll = 0; this.lift = 0; this.air = false; } }
export class Walker {
  constructor(ctx, herd, def) {
    this.ctx = ctx; this.herd = herd; const r = this.r = new Rig(def), at = (n) => [0, 1, 2].map((k) => r.rest[r.i[n] * 3 + k]), hip = at('thighL'), knee = at('shinL'), ank = at('footL');
    this.leg = [hip[1] - knee[1], knee[1] - ank[1]]; this.ank = ank; this.f = [new Foot(1), new Foot(-1)];   // left, right
    this.sit = new Ease(5); this.swim = new Ease(3.5); this.air = new Ease(9); this.hold = new Ease(7); this.slide = new Ease(6); this.lie = new Ease(4); this.lean = new Ease(6); this.sw = [new Ease(16), new Ease(16)]; this.el = [new Ease(9), new Ease(9)]; this.yaw = null; this.first = true;
    for (const l of ctx.shadow.lights) l.shadow.camera.layers.enable(2);
    ctx.events.on('wrap', (e) => { for (const q of this.f) { q.p[0] += e.dx; q.p[2] += e.dz; q.a[0] += e.dx; q.a[2] += e.dz; } });
  }
  // the ground under a foot that is `ahead` of the body, on its own side
  spot(f, x, z, h, ahead, o) { const w = f.s * .10, P = this.ctx.player.pos; o[0] = x + Math.cos(h) * w + Math.sin(h) * ahead; o[2] = z - Math.sin(h) * w + Math.cos(h) * ahead; const y = this.ctx.colliders.support(o[0], o[2], P.y + .45).y; o[1] = clamp(y, P.y - .6, P.y + .5); return o; }
  update(dt) {
    const { ctx, r, f } = this, I = r.i, P = ctx.player, b = P.body, g = P.gait, X = P.shadowPose ?? null, cam = ctx.camera.position, v = b.gspeed, x = b.p.x, z = b.p.z, view = Math.atan2(-Math.sin(P.yaw), -Math.cos(P.yaw)); this.herd.begin(); if (dt <= 0) dt = 1e-3;
    const eyeY = cam.y - (P.eyeOffset || 0), depth = b.depth ?? 0, st = X?.state ?? (P.seated ? 'sit' : depth > 1.2 ? 'swim' : b.grounded ? 'walk' : 'air'), run = runBlend(v);
    const sit = this.sit.to(st === 'sit' ? 1 : 0, dt), swim = this.swim.to(st === 'swim' ? 1 : 0, dt), hold = this.hold.to(st === 'climb' ? 1 : 0, dt), slide = this.slide.to(st === 'slide' ? 1 : 0, dt), lie = this.lie.to(st === 'lie' ? 1 : 0, dt), off = st === 'air', air = this.air.to(off ? 1 : 0, dt), hang = hold * (1 - (b.act?.k ?? 0));
    // the body turns after the head, and towards where it is going
    let goal = view; if (v > .4) { const m = Math.atan2(b.v.x, b.v.z), d = wrapPi(m - view); goal = view + (Math.abs(d) > 2 ? wrapPi(d + Math.PI) * .6 : clamp(d, -.9, .9)); }
    if (this.yaw === null) this.yaw = view; const dy = wrapPi(goal - this.yaw), dead = v > .3 || P.seated? 0 : .5; this.yaw += Math.sign(dy) * Math.max(0, Math.abs(dy) - dead) * (1 - Math.exp(-dt * (v > .3 ? 8 : 4))); const h = this.yaw, sh = Math.sin(h), ch = Math.cos(h);
    if (this.first) { for (const q of f) this.spot(q, x, z, h, 0, q.p); this.first = false; }
    this.feet(dt, x, z, h, v, run, g, off || swim > .5 || lie > .5 || st === 'climb' || st === 'slide');
    // trunk: hangs from the head. The nearer the eye is to the ground, the more it folds
    const gy = b.p.y, folded = clamp((1.60 - (eyeY - gy)) / .8) * (1 - sit) * (1 - swim) * (1 - air) * (1 - lie), lead = (f[0].p[0] - f[1].p[0]) * sh + (f[0].p[2] - f[1].p[2]) * ch, amp = ss(.1, .9, v), tw = clamp(lead * .26, -.24, .24) * amp * (1 - air);   // + = left foot in front
    const lean = lerp(this.lean.to(.02 + amp * .03 + run * .13 + clamp((b.slopeV ?? 0) * .10, -.08, .15) + folded * .75 - sit * .04 + hold * .35 - slide * .32 + air * .10, dt) + swim * 1.05, -1.42, lie), pit = clamp(ctx.camera.rotation.x, -1.1, .9), hd = clamp(wrapPi(view - h), -1.3, 1.3);
    rotY(RP, h - tw); preX(RP, RP, lean * lerp(lerp(.55, -.25, sit), 1, lie)); rotY(RC, h + tw * 1.2 + hd * .12); preX(RC, RC, lean); rotY(RN, h + hd * .5); preX(RN, RN, lean * .5 - pit * .35); rotY(RH, h + hd); preX(RH, RH, -pit * .85 + swim * .2);
    // pelvis = camera minus the chain of bones between them
    T[0] = cam.x; T[1] = eyeY; T[2] = cam.z; this.back(T, RH, EYE, I.head); this.back(T, RN, null, I.neck, I.head); this.back(T, RC, null, I.chest, I.neck); this.back(T, RP, null, I.pelvis, I.chest);
    r.put(I.pelvis, T[0], T[1], T[2]); r.R[I.pelvis].set(RP); r.hang(I.chest); r.R[I.chest].set(RC); r.hang(I.neck); r.R[I.neck].set(RN); r.hang(I.head); r.R[I.head].set(RH);
    const t = ctx.u.time.value, hy = T[1];
    for (let k = 0; k < 2; k++) {
      const q = f[k], S = k ? 'R' : 'L', TH = I['thigh' + S], p = r.P, side = q.s; r.hang(TH); const hx = p[TH * 3], hz = p[TH * 3 + 2]; let ro = q.roll, ax = q.p[0], ay = q.p[1] + this.ank[1] + q.lift, az = q.p[2];
      if (ro > 0) { ay += Math.sin(ro) * .15; ax += sh * ro * .06; az += ch * ro * .06; } else ay += Math.sin(-ro) * .03;                                                               // up on the toes, or down on the heel
      if (air > .01) { const lag = .10 + side * .10; ax = lerp(ax, hx + sh * lag, air); az = lerp(az, hz + ch * lag, air); ay = lerp(ay, Math.max(gy + this.ank[1] + .02, hy - .70 - side * .05), air); ro = lerp(ro, .45, air); }
      if (swim > .01) { const kick = Math.sin(t * 5.2 + side * 1.57) * .15; ax = lerp(ax, hx - sh * .785, swim); az = lerp(az, hz - ch * .785, swim); ay = lerp(ay, hy - .06 + kick, swim); ro = lerp(ro, 1.2, swim); }
      if (sit > .01) { const sx = hx + sh * .46 + ch * side * .02, sz = hz + ch * .46 - sh * side * .02, low = ctx.field.height(sx, sz) + this.ank[1], floor = Math.max(low, hy - .80); ax = lerp(ax, sx, sit); az = lerp(az, sz, sit); ay = lerp(ay, floor, sit); ro *= 1 - sit; }
      if (slide > .01) { ax += sh * (.34 + side * .10) * slide; az += ch * (.34 + side * .10) * slide; ro = lerp(ro, -.3, slide); }
      if (hold > .01) { ax = lerp(ax, hx + sh * .22, hold); az = lerp(az, hz + ch * .22, hold); ay = lerp(ay, hy - .55 + side * .14, hold); ro = lerp(ro, .4, hold); }
      if (lie > .01) { ax = lerp(ax, hx + sh * (.74 - side * .10), lie); az = lerp(az, hz + ch * (.74 - side * .10), lie); ay = lerp(ay, gy + .10, lie); ro = lerp(ro, -1.2, lie); }
      this.limb(TH, I['shin' + S], I['foot' + S], ax, ay, az, h, this.leg, 1.13); rotY(RL, h + side * .12); preX(r.R[I['foot' + S]], RL, ro);
      // arms swing against the legs
      const U = I['arm' + S], W = I['fore' + S], N = I['hand' + S], beat = b.swim ? Math.cos(6.2832 * (b.swim.phase ?? 0)) : Math.sin(t * 2.6), fwd = (q.p[0] - T[0]) * sh + (q.p[2] - T[2]) * ch; r.hang(U);
      const sw = this.sw[k].to(lerp(clamp(fwd * .95, -.7, .62) * amp, -.30, sit) - air * .35 - hang * 1.9 + slide * .7 - swim * (1.7 + beat * .8), dt), eb = this.el[k].to(lerp(-.20 - run * 1.2 - Math.max(0, -sw) * .45 * (1 - swim) * (1 - hold), -.82, sit) - air * .5 - hold * .4, dt);
      preX(r.R[U], RC, sw); preZ(r.R[U], r.R[U], side * (.06 + run * .08 + air * .5 + swim * .25 + slide * .55 + lie * .35)); r.hang(W); preX(r.R[W], r.R[U], eb); r.hang(N); r.R[N].set(r.R[W]);
      const own = ctx.track?.arms[k]; if (own?.w > .01) { aim(r.R[U], own.elbow.x - r.P[U * 3], own.elbow.y - r.P[U * 3 + 1], own.elbow.z - r.P[U * 3 + 2], own.w); r.hang(W); r.R[W].set(r.R[U]); aim(r.R[W], own.hand.x - r.P[W * 3], own.hand.y - r.P[W * 3 + 1], own.hand.z - r.P[W * 3 + 2], own.w); r.hang(N); r.R[N].set(r.R[W]); }   // hands seen by the camera
    }
    for (let i = 0; i < r.n; i++) { r.P[i * 3] -= lap.value.x; r.P[i * 3 + 2] -= lap.value.z; }                          // the herd draws in life coordinates
    r.bake(); this.herd.add(r.mat, r.prev); this.herd.end();
  }
  // T -= R * ( to - from ), with `to` a rest point or the joint of bone b
  back(o, R, p, a, b) { const q = this.r.rest, x = (p ? p[0] : q[b * 3]) - q[a * 3], y = (p ? p[1] : q[b * 3 + 1]) - q[a * 3 + 1], z = (p ? p[2] : q[b * 3 + 2]) - q[a * 3 + 2]; for (let k = 0; k < 3; k++) o[k] -= R[k * 3] * x + R[k * 3 + 1] * y + R[k * 3 + 2] * z; }
  // Where each foot is comes straight from the step clock: phase counts steps, `contact` is the moment a foot lands. A foot stands for `duty` of its stride and swings for the rest.
  feet(dt, x, z, h, v, run, g, loose) {
    const { f } = this, moving = g.moving && v > .15, c = g.contact ? g.contact(run) : .94, rate = Math.max(.8, stepRate(Math.max(v, .2), g.short)), ahead = Math.min(v / rate * lerp(.42, .26, run), .47), duty = Math.min(lerp(.60, .37, run), (ahead + .60) * rate / (2 * Math.max(v, .3))), now = (g.step ?? 0) + (g.phase ?? 0);   // no leg reaches further than 0.6 m back
    for (const q of f) {
      const n = q === f[0] ? 0 : 1; let k = Math.floor(now - c); if ((((k % 2) + 2) % 2) !== n) k--; const u = clamp((now - c - k) / 2, 0, .9999);                                         // 0 = it has just landed, 1 = it lands again
      if (loose) { this.spot(q, x, z, h, 0, q.p); q.sw = -1; q.air = false; q.lift = 0; q.roll = .4; continue; }
      if (moving) {
        q.sw = -1; if (u < duty) { if (q.air) { q.air = false; } q.lift = 0; const s = u / duty; q.roll = s < .15 ? lerp(-.30, 0, s / .15) * (1 - run) : ss(lerp(.55, .45, run), 1, s) * lerp(.62, .85, run); this.keep(q, x, z, h); }
        else { if (!q.air) { q.air = true; q.a[0] = q.p[0]; q.a[1] = q.p[1]; q.a[2] = q.p[2]; } const s = (u - duty) / (1 - duty), left = (1 - u) * 2 / rate, e = s * s * (3 - 2 * s); this.spot(q, x, z, h, v * left + ahead, T); for (let a = 0; a < 3; a++) q.p[a] = lerp(q.a[a], T[a], e); q.lift = Math.sin(Math.PI * Math.pow(s, .75)) * lerp(.07, .24, run); q.roll = lerp(lerp(.62, .95, run), -.30 * (1 - run), ss(.05, .85, s)); }
        continue;
      }
      // standing: put a foot right when the body has moved or turned away from it, one at a time
      q.air = false; q.lift = 0; q.roll *= Math.exp(-dt * 9); this.spot(q, x, z, h, 0, T); const other = f[1 - n];
      if (q.sw < 0) { if (Math.hypot(T[0] - q.p[0], T[2] - q.p[2]) > .13 && other.sw < 0) { q.sw = 0; q.a[0] = q.p[0]; q.a[1] = q.p[1]; q.a[2] = q.p[2]; } }
      else { q.sw = Math.min(1, q.sw + dt / q.dur); const e = q.sw * q.sw * (3 - 2 * q.sw); for (let a = 0; a < 3; a++) q.p[a] = lerp(q.a[a], T[a], e); q.lift = Math.sin(Math.PI * q.sw) * .06; q.roll = Math.sin(Math.PI * q.sw) * .25; if (q.sw >= 1) { q.sw = -1; q.lift = 0; } }
      this.keep(q, x, z, h);
    }
  }
  // a planted foot never stays behind after a teleport or a hard push
  keep(q, x, z, h) { if (Math.hypot(q.p[0] - x, q.p[2] - z) > 1.25) this.spot(q, x, z, h, 0, q.p); }
  // thigh and shin to a point, knee forward. Bones may stretch a little: nobody sees that in a shadow, but everybody sees a foot that slides
  limb(A, B, C, x, y, z, h, [l1, l2], most) {
    const r = this.r, p = r.P, dx = x - p[A * 3], dy = y - p[A * 3 + 1], dz = z - p[A * 3 + 2], c = Math.cos(h), s = Math.sin(h), lx = c * dx - s * dz, lz = s * dx + c * dz, gam = Math.atan2(lx, Math.max(-dy, .12)), vy = dy > 0 ? dy : -Math.hypot(lx, dy), D = Math.hypot(vy, lz) || 1e-4;
    const full = l1 + l2, k = clamp(D / (full - .004), 1, most), a = l1 * k, b = l2 * k, d = clamp(D, Math.abs(a - b) + .02, a + b - 1e-4), K = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)), aim = Math.atan2(-lz, -vy), th = aim - K, ky = -Math.cos(th) * a, kz = -Math.sin(th) * a, q = d / D, sn = Math.atan2(-(lz * q - kz), -(vy * q - ky));
    rotY(RL, h); preZ(RL, RL, dy > 0 ? 0 : gam); preX(r.R[A], RL, th); this.long(r.R[A], k); r.hang(B); preX(r.R[B], RL, sn); this.long(r.R[B], k); r.hang(C);
  }
  long(R, k) { if (k > 1) { R[1] *= k; R[4] *= k; R[7] *= k; } }
}

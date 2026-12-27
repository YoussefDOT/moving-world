// touch.js - what hands do to the world. Only things hands really do: wet themselves, push leaves aside, startle a bird, hold out a finger for a butterfly, pick up a stone and throw it.
import { IcosahedronGeometry, Mesh, MeshStandardNodeMaterial, Vector3 } from 'three/webgpu'; import { mx_noise_float, positionGeometry, uniform, vec3, float, mix, normalWorld, smoothstep } from 'three/tsl';
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, V = new Vector3(), D = new Vector3(), F = new Vector3(), N = 8, G = 9.81, LEAF = { x: 0, y: 0, z: 0 };
export class Touch {
  constructor(ctx, api) {
    this.ctx = ctx; this.api = api; this.t = 0; this.wet = [0, 0]; this.h = [0, 1].map(() => ({ inWater: false, wakeT: 0, dripT: 0, solid: false, stone: null, best: new Vector3(), bestT: -9, y: 0 })); this.ev = { kind: 'leaf', density: 0, speed: 0, side: 0, x: 0, y: 0, z: 0 }; this.stones = []; this.flushT = -9; this.guestT = -30; this.finger = { ok: false, x: 0, y: 0, z: 0, hand: 0 }; this.tick = 0; this.shot = 0;
    ctx.events.on('wrap', (e) => { for (const s of api.hands) { s.world.x += e.dx; s.world.z += e.dz; s.was.x += e.dx; s.was.z += e.dz; } for (const q of this.stones) { q.p.x += e.dx; q.p.z += e.dz; } for (const a of [this.trail?.hands, this.trail?.handsOld]) for (const v of a?.array ?? []) { v.x += e.dx; v.z += e.dz; } });
  }
  get trail() { return this.ctx.trail; }
  async create(view) {
    this.view = view; const m = new MeshStandardNodeMaterial({ roughness: .8 }), seed = uniform(0).onObjectUpdate(({ object }) => object.userData.seed), n = mx_noise_float(positionGeometry.mul(3.1).add(seed)), f = mx_noise_float(positionGeometry.mul(22).add(seed)); void normalWorld; void smoothstep;
    m.colorNode = mix(vec3(.20, .19, .17), vec3(.42, .39, .34), n.mul(.5).add(.5)).mul(f.mul(.22).add(1)); m.roughnessNode = float(.78).add(f.mul(.1)); const g = new IcosahedronGeometry(1, 4), p = g.attributes.position; for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i).normalize(); const k = 1 + .09 * Math.sin(V.x * 3.1 + 1) + .07 * Math.sin(V.y * 4.3 + V.z * 2.2) + .05 * Math.sin(V.z * 5.7 + 2); p.setXYZ(i, V.x * k, V.y * k * .62, V.z * k * .84); } g.computeVertexNormals();
    for (let i = 0; i < N; i++) { const q = new Mesh(g, m); q.name = 'pebble'; q.userData.seed = i * 7.3; q.userData.mirror = false; q.castShadow = q.receiveShadow = true; q.visible = false; this.ctx.scene.add(q); this.stones.push({ m: q, p: q.position, v: new Vector3(), spin: new Vector3(), state: 'free', t: 0, r: .019, hops: 0, wet: false }); }
  }
  say(name, p, gain = 1) { try { this.ctx.audio?.oneShot?.(name, { x: p.x, y: p.y, z: p.z }, gain); } catch { /* sound is optional */ } }

  // ---- words from gestures.js
  gesture(name, i, s) {
    const { ctx, api } = this, P = ctx.player; if (name === 'clap') return this.clap(s.power);
    if (name === 'palms') { if (P.seated) P.seat.rise(); else P.drift.on = !P.drift.on; if (P.drift.on) navigator.wakeLock?.request('screen').catch(() => {}); api.sounds.play('wood', { gain: .16 }); return; }
    if (name === 'frame') { if (!this.shot) this.shot = 16; return; }
    if (name === 'close') { const hand = api.hands[i], r = P.use?.look(); if (r?.thing && hand.p.z < -.50) { P.use.act(); return; } this.pick(i); return; }
    if (name === 'open') this.letGo(i);
  }
  clap(power) {
    const { ctx, api } = this, c = ctx.camera.position, gain = .22 + .5 * power; api.sounds.play('clap', { gain, wet: .55 });
    // a hillside in front of you gives it back, as late as the way there and back takes
    const h = -Math.sin(ctx.player.yaw), k = -Math.cos(ctx.player.yaw); for (let d = 45; d < 260; d += 12) if (ctx.field.height(c.x + h * d, c.z + k * d) > c.y + 2.5) { api.sounds.play('clap', { gain: gain * .20 * Math.sqrt(45 / d), wet: 1.4, delay: 2 * d / 343, rate: .86, pan: .2 }); break; }
    ctx.events.emit('clap', { power, x: c.x, y: c.y, z: c.z }); const B = ctx.life?.actors?.butterflies; if (B) for (const b of B.b) if (b.on && b.mode === 'rest') { b.next = -1; if (b === B.knee) { B.knee = null; b.mode = 'fly'; b.next = 9; b.vy = .9; } }
    if (this.t - this.flushT > 7) { this.flushT = this.t; setTimeout(() => { let o = null; try { o = ctx.audio?.director?.flush?.({ x: c.x, y: c.y, z: c.z }, ctx.player.yaw); } catch { /* sound is optional */ } if (!o) { const a = ctx.player.yaw + (Math.random() < .5 ? 1 : -1) * (.2 + Math.random() * .4), d = 8 + Math.random() * 6, x = c.x - Math.sin(a) * d, z = c.z - Math.cos(a) * d; o = { x, y: ctx.field.height(x, z) + .5, z, vx: -Math.sin(a) * 6.5, vy: 3.2, vz: -Math.cos(a) * 6.5 }; } ctx.events.emit('flush', { x: o.x, y: o.y, z: o.z, vx: o.vx, vy: o.vy, vz: o.vz }); }, 140 + Math.random() * 160); }
  }

  // ---- a stone: look down, close the hand, and there is one in it. Swing and open: it flies where you look, and skips if it meets the water flat
  pick(i) {
    const { ctx } = this, P = ctx.player, H = this.h[i], s = this.api.hands[i]; if (H.stone || P.swimming || P.body.depth > .5 || ctx.camera.rotation.x > -.30 && !P.seated || s.p.y > -.14) return; if (/wood|dock|plank|floor/.test(P.body.ground?.surface ?? '')) return;
    const q = this.stones.find((a) => a.state === 'free') ?? this.stones.filter((a) => a.state === 'lies').sort((a, b) => b.t - a.t)[0]; if (!q) return; q.state = 'held'; q.t = 0; q.r = .016 + Math.random() * .007; q.m.scale.setScalar(q.r); q.m.visible = true; q.m.rotation.set(Math.random() * 6, Math.random() * 6, 0); H.stone = q; this.say('pebble', s.world, .8); ctx.events.emit('pick', q);
  }
  letGo(i) {
    const H = this.h[i], q = H.stone, s = this.api.hands[i], { ctx } = this; if (!q) return; H.stone = null; q.state = 'air'; q.t = 0; q.hops = 0; q.wet = false; const v = this.t - H.bestT < .30 ? H.best : s.vel, b = ctx.player.body.v, D0 = F.copy(v).sub(D.set(b.x, 0, b.z)), sp = D0.length();
    if (sp > .55) { D.set(0, 0, -1).applyEuler(ctx.camera.rotation); q.v.copy(D0).divideScalar(sp).multiplyScalar(.35).add(D).add(V.set(0, .10, 0)).normalize().multiplyScalar(Math.min(17, 3.5 + sp * 5.2)); } else q.v.copy(D0).multiplyScalar(.8); q.v.x += b.x; q.v.z += b.z; q.spin.set(Math.random() * 14 - 7, 8 + Math.random() * 14, Math.random() * 8 - 4); ctx.events.emit('throw', { speed: q.v.length() });
  }
  fly(q, dt) {
    const { ctx } = this, n = Math.max(1, Math.ceil(q.v.length() * dt / .12)), h = dt / n; q.m.rotation.x += q.spin.x * dt; q.m.rotation.y += q.spin.y * dt; q.m.rotation.z += q.spin.z * dt;
    for (let k = 0; k < n; k++) {
      const y0 = q.p.y; q.v.y -= G * h; if (q.wet) { q.v.multiplyScalar(Math.exp(-6 * h)); if (q.v.y < -.45) q.v.y = -.45; } q.p.addScaledVector(q.v, h); const w = ctx.field.water(q.p.x, q.p.z);
      if (w && !q.wet && y0 >= w.y && q.p.y < w.y) { const y = w.y, flat = Math.hypot(q.v.x, q.v.z), a = Math.atan2(-q.v.y, flat); ctx.water?.disturb?.(q.p.x, q.p.z, .07 + q.r, Math.min(.075, .018 * q.v.length())); V.set(q.p.x, y, q.p.z);
        if (flat > 4.2 && a < .42 && q.hops < 9) { q.hops++; q.p.y = y + .005; q.v.y = Math.min(2.4, -q.v.y * .62 + .25); q.v.x *= .80; q.v.z *= .80; ctx.water?.drops?.burst?.(q.p.x, y, q.p.z, 12, { power: 1.1, r: .03, dx: q.v.x / flat * .6, dz: q.v.z / flat * .6, size: .003 }); this.say('plop', V, .45); ctx.events.emit('skip', { n: q.hops }); }
        else { q.wet = true; ctx.water?.drops?.burst?.(q.p.x, y, q.p.z, 26, { power: .8 + .14 * q.v.length(), r: .03, up: 1.5, size: .0036 }); this.say('plop', V, clamp(.5 + q.v.length() * .08, .5, 1.5)); q.v.multiplyScalar(.25); } }
      const C = ctx.colliders; if (C && !q.wet) { const c = C.contacts(q.p.x, q.p.z, q.p.y - .02, q.p.y + .02, q.r); for (let j = 0; j < c; j++) { const o = C.hits[j], d = q.v.x * o.nx + q.v.z * o.nz; if (o.depth > 0 && d < 0) { q.p.x += o.nx * o.depth; q.p.z += o.nz * o.depth; q.v.x -= 1.45 * d * o.nx; q.v.z -= 1.45 * d * o.nz; if (d < -1) this.say('pebble', q.p, clamp(-d / 6, .2, 1.4)); } } }
      const s = C?.support(q.p.x, q.p.z, Math.max(y0, q.p.y) + .05), g = (s?.y ?? ctx.field.height(q.p.x, q.p.z)) + q.r * .5; if (q.p.y < g) { q.p.y = g; const hard = s?.hard ?? .4; if (q.v.y < -.9) this.say('pebble', q.p, clamp(-q.v.y / 7, .12, 1.3) * (.35 + hard)); q.v.y = Math.abs(q.v.y) * (.16 + .30 * hard); q.v.x *= .52 + .2 * hard; q.v.z *= .52 + .2 * hard; q.spin.multiplyScalar(.6); if (q.v.length() < .28) { q.state = 'lies'; q.t = 0; q.v.set(0, 0, 0); return; } }
    }
  }

  // ---- a hand on something solid
  solid(s, hit) { const H = this.h[s.i]; if (!hit) { H.solid = false; return; } if (H.solid) return; H.solid = true; const v = s.vel.length(); if (v < .25) return; const fist = this.api.gestures.h[s.i].fist, wood = /wood|bark|plank|door|timber/.test(hit.c?.mat?.surface ?? hit.c?.mat?.name ?? (hit.thin && hit.c?.t === 0 ? 'bark' : '')); this.api.sounds.play(fist && wood ? 'knock' : 'pat', { gain: clamp(v * .22, .05, .5), pan: s.i ? .2 : -.2, wet: .4 }); }

  hand(dt, s, i) {
    const { ctx, view } = this, H = this.h[i], g = this.api.gestures.h[i], W = ctx.water, p = s.world, S = view.sides[i], M = view.root.matrixWorld, live = s.shown > .6; H.y = p.y;
    // the lowest fingertip meets things first
    F.copy(S.tips[2]).applyMatrix4(M); for (const k of [0, 1, 3, 4]) { V.copy(S.tips[k]).applyMatrix4(M); if (V.y < F.y) F.copy(V); } const body = ctx.player.body.v, own = Math.hypot(s.vel.x - body.x, s.vel.y, s.vel.z - body.z), v = s.vel.length();
    const w = live && W ? ctx.field.water(F.x, F.z) : null, y = w ? w.y : 0, deep = w ? y - F.y : -1;
    if (deep > 0 && !(W.eyeOver < 0)) {
      if (!H.inWater) { H.inWater = true; const k = clamp((v - .15) / 1.8); W.disturb(F.x, F.z, .06 + .05 * k, .008 + .045 * k); V.set(F.x, y, F.z); if (k > .15) { W.drops?.burst?.(F.x, y, F.z, 8 + 40 * k | 0, { power: .5 + 1.1 * k, r: .05, up: 1.2, dx: body.x * .1, dz: body.z * .1, size: .0032 }); this.say('splashSmall', V, clamp(.15 + k * .8)); } else this.say('plop', V, .35); }
      if (v > .10 && (H.wakeT -= dt) < 0) { H.wakeT = 1 / 30; const l = Math.hypot(s.vel.x, s.vel.z); if (l > .06) W.ripples?.push?.(F.x, F.z, s.vel.x / l, s.vel.z / l, .055, clamp(.004 * l, .001, .012)); } this.wet[i] = Math.min(1, this.wet[i] + dt * 6);
    } else { if (H.inWater) { H.inWater = false; H.dripT = .05; } const rain = ctx.weather?.rain ?? 0; if (rain > .05 && live && !(ctx.field.canopy?.(p.x, p.z) > .5)) this.wet[i] = Math.min(1, this.wet[i] + rain * dt / 14); else this.wet[i] = Math.max(0, this.wet[i] - dt / 55);
      if (this.wet[i] > .30 && live && W?.drops && (H.dripT -= dt) < 0) { H.dripT = .10 + .9 * (1 - this.wet[i]) + Math.random() * .3; const gy = w ? y : ctx.field.height(F.x, F.z), t = W.drops.drip(F.x, F.y - .006, F.z, gy); if (w) W.later?.(t, F.x, F.z); } }
    // leaves and tall stems: they bend ( trail.js ) and they are heard
    const T = this.trail; if (T?.hands) T.hands.array[i].set(p.x, p.y - .02, p.z, live ? s.shown : 0);
    if (live && (this.tick + i & 1) && own + v * .5 > .18) { const B = ctx.player.brush, e = this.ev; LEAF.d = 0; const l = B?.leaves?.(p.x, p.z, p.y); if (l?.density > .06) { LEAF.d = l.density; e.kind = l.kind; } else { const q = B?.stems?.(p.x, p.z), h = p.y - ctx.field.height(p.x, p.z); if (q?.density > .05 && h < q.height + .06) { LEAF.d = q.density * .8; e.kind = q.kind; } } if (LEAF.d > .05) { e.density = clamp(LEAF.d * .75); e.speed = Math.max(own, v * .6); e.side = i ? .7 : -.7; e.x = p.x; e.y = p.y; e.z = p.z; ctx.events.emit('brush', e); } }
    // a stone in the hand, and the best swing of the last moments
    if (own > H.best.length() || this.t - H.bestT > .22) { H.best.copy(s.vel); H.bestT = this.t; } if (H.stone) { if (!s.on && s.shown < .3) { H.stone.state = 'free'; H.stone.m.visible = false; H.stone = null; } else H.stone.p.copy(V.set(-.006 * (i ? 1 : -1), -.030, -.078).applyQuaternion(s.q).add(S.at[25]).applyMatrix4(M)); }
    // a finger held out and kept still
    if (live && (g.point || g.open && g.back.z < .55) && g.still > 2.2 && !this.finger.ok && this.t - this.guestT > (this.eager ? 1 : 45)) this.invite(i);
  }
  invite(i) { const L = this.ctx.life, B = L?.actors?.butterflies, E = L?.env; if (!B || !E || E.rain > .08 || E.dusk > .85 || this.ctx.player.swimming || this.ctx.player.speed > 3.4) return false; this.guestT = this.t; this.finger.ok = true; this.finger.hand = i; this.place(); if (B.come) { B.come(this.finger); return true; } this.finger.ok = false; return false; }
  place() { const q = this.finger, S = this.view.sides[q.hand]; V.copy(S.tips[1]).applyMatrix4(this.view.root.matrixWorld); q.x = V.x; q.y = V.y + .010; q.z = V.z; }

  update(dt, live) {
    this.t += dt; this.tick++; const { ctx, view, api } = this; if (!view) return; const T = this.trail; if (T?.hands) for (let i = 0; i < 2; i++) { T.handsOld.array[i].copy(T.hands.array[i]); if (!live || api.hands[i].up <= 0) T.hands.array[i].w = 0; }
    if (live) for (let i = 0; i < 2; i++) if (api.hands[i].up > 0) this.hand(dt, api.hands[i], i); view.wet.value.x = this.wet[0]; view.wet.value.y = this.wet[1];
    for (const q of this.stones) { q.t += dt; if (q.state === 'air') { this.fly(q, Math.min(dt, .05)); if (q.t > 14) { q.state = 'free'; q.m.visible = false; } } else if (q.state === 'lies' && q.t > 90) { q.state = 'free'; q.m.visible = false; } }
    const f = this.finger; if (f.ok) { const s = api.hands[f.hand], g = api.gestures.h[f.hand]; if (!live || !s.on || g.speed > .55 || g.fist) f.ok = false; else this.place(); }
    // a photograph: the hands get out of the way for a blink, then the picture is taken ( game.js, right after the frame is drawn )
    if (this.shot > 0) { view.root.visible = false; if (--this.shot === 0) { api.sounds.play('shutter', { gain: .35 }); ctx.wantPhoto = true; } }
  }
}

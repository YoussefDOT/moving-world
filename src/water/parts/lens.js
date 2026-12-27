// The camera meets the water: beads that dry on the glass, the waterline across the lens, and the lit green room below it.
import { Vector3, Vector4, Matrix4 } from 'three/webgpu';
import { Fn, If, Loop, uniform, uniformArray, abs, clamp, dot, exp, float, length, max, min, mix, normalize, pow, sin, smoothstep, vec2, vec3, vec4, getViewPosition, interleavedGradientNoise, screenCoordinate, frameId, fract } from 'three/tsl';
const N = 14, R = Math.random;
export async function create(ctx, W) {
  const { u, post, camera } = ctx, { kit, copy } = W;
  const sheet = uniform(0), T = uniform(0), on = uniform(0), beads = uniformArray(Array.from({ length: N }, () => new Vector4(0, 0, .001, 0)), 'vec4'), S = beads.array.map(() => ({ vy: 0, life: 9, max: 1, r: 0, slide: false }));
  const { near, level, eye, fwd } = kit.lens, A = uniform(new Vector3(.4, .2, .4)), D = uniform(new Vector4(.01, .02, .012, .3)), haze = uniform(.2), cw = uniform(new Matrix4()), pi = uniform(new Matrix4());
  // ---- beads: soft and out of focus, because they sit on the glass. The offset never folds the picture.
  post.uvHooks.push((uvN) => Fn(() => {
    const p = vec2(uvN).toVar(), o = vec2(0).toVar();
    If(on.greaterThan(.5), () => {
      const f = vec2(sin(p.x.mul(23).add(sin(p.y.mul(7).sub(T.mul(9))))), sin(p.y.mul(9).sub(T.mul(14)).add(p.x.mul(11)))); o.addAssign(f.mul(sheet).mul(smoothstep(0, .5, p.y.add(sheet).sub(.35))).mul(.016));
      Loop(N, ({ i }) => { const b = beads.element(i), d = p.sub(b.xy).mul(vec2(1.7778, .86)).div(max(b.z, 1e-4)).toVar(), k = float(1).sub(dot(d, d)).toVar(); If(k.greaterThan(0).and(b.w.greaterThan(.01)), () => { o.subAssign(d.mul(b.z).mul(k.mul(k)).mul(b.w).mul(.94)); }); });
    }); return clamp(p.add(o), .0005, .9995); })());
  // ---- below the surface. Works per pixel, so a half-dipped lens shows both worlds.
  post.hdrHooks.push((c, uv) => Fn(() => {
    const col = vec3(c).toVar();
    If(near.greaterThan(.5), () => {
      const raw = max(copy.raw(uv), 1e-6).toVar(), ray = cw.mul(vec4(getViewPosition(uv, raw, pi), 1)).xyz.sub(eye).toVar(), far = length(ray).toVar(), dir = ray.div(far).toVar();
      const s = kit.lens.line(dir).toVar(), wet = smoothstep(.0009, -.0009, s).toVar();
      const surf = level.sub(eye.y).div(max(dir.y, 1e-4)), Lp = min(dir.y.greaterThan(.001).select(min(far, max(surf, 0)), far), 70).toVar(), dep = max(level.sub(eye.y), 0).toVar();
      const a = A.add(haze.mul(.35)).toVar(), Kd = a.mul(1.05).toVar(), Ic = u.sunColor.mul(max(u.sunDir.y, .12)).add(u.skyAmbient).toVar(), I0 = mix(Ic, vec3(Ic.dot(vec3(.3, .59, .11))), .7).toVar(), k = max(a.sub(Kd.mul(dir.y)), .03).toVar(), away = float(1).sub(exp(k.mul(Lp).negate())).div(k).toVar();
      const g = pow(max(dot(dir, normalize(vec3(u.sunDir.x.mul(.75), max(u.sunDir.y, .35), u.sunDir.z.mul(.75)))), 0), 5).mul(1.6).add(.75), Dl = max(D.xyz, vec3(.0085, .0105, .0068)), Dn = mix(Dl, vec3(.60, .93, 1).mul(Dl.y), .85).toVar(), ins = Dn.mul(a).mul(2.1).mul(I0).mul(exp(Kd.mul(dep).negate())).mul(away).mul(g).toVar();
      // shafts: the bright lines of the surface, followed down along the refracted sun
      If(wet.greaterThan(.01), () => { const sd = normalize(vec3(u.sunDir.x.mul(.75), sunUp(u.sunDir), u.sunDir.z.mul(.75))).toVar(), j = interleavedGradientNoise(screenCoordinate.xy.add(float(frameId.mod(64)).mul(5.588238))), sh = float(0).toVar(), ST = 9, end = min(Lp, 13).toVar();
        Loop(ST, ({ i }) => { const t = float(i).add(j).div(ST).mul(end).toVar(), p = eye.add(dir.mul(t)).toVar(), up = max(level.sub(p.y), 0).toVar(), q = p.xz.add(sd.xz.div(sd.y).mul(up)).toVar(), cu = kit.curv.sample(q.sub(vec2(.31, .12).mul(u.time)).div(8)).xy, cv = kit.curv.sample(q.yx.sub(vec2(-.14, .23).mul(u.time)).div(4)).xy, f = max(cu.x.add(cu.y).add(cv.x.add(cv.y).mul(.6)).mul(-.16), 0); sh.addAssign(f.mul(f).min(2.2).mul(exp(up.mul(-.22).sub(t.mul(.16))))); });
        ins.addAssign(u.sunColor.mul(smoothstep(.02, .2, u.sunDir.y)).mul(Dn).mul(sh.mul(end).div(ST)).mul(.85)); });
      const lim = u.sunColor.mul(max(u.sunDir.y, 0)).add(u.skyAmbient).dot(vec3(.3)).mul(.085), bed = col.mul(mix(float(1), min(float(1), lim.div(max(col.dot(vec3(.3)), 1e-4))), smoothstep(.12, -.02, dir.y))).toVar(), below = bed.mul(1.25).mul(exp(a.mul(Lp).negate())).add(ins).toVar(), rim = exp(pow(s.sub(.0030).div(.0026), 2).negate()), line = exp(pow(s.sub(.0004).div(.0016), 2).negate());
      col.assign(mix(col, below, wet)); col.assign(mix(col, col.mul(.45).add(ins.mul(.5)), line.mul(.75))); col.addAssign(u.skyAmbient.mul(.10).mul(rim));
    }); return col; })());
  const sunUp = (d) => max(d.y, .35);
  const api = W.lens = { clean: false,
    surface(k = 1) { if (api.clean) return; sheet.value = Math.min(1, .55 + k * .5); beads.array.forEach((b, i) => { const big = i < 4, a = R() * 6.283, q = .27 + .25 * Math.sqrt(R()); b.set(.5 + Math.cos(a) * q, .5 + Math.sin(a) * q * .95, 0, 0); S[i] = { vy: 0, life: -R() * .25, max: 2.2 + R() * 5.8, r: big ? .045 + R() * .04 : .013 + R() * .014, slide: big && R() < .6 }; }); },
    submerge() { for (const s of S) s.life = 99; sheet.value = .5; },
    spray(k) { if (api.clean || R() > k) return; const i = (R() * N) | 0, b = beads.array[i]; if (b.w > .1) return; b.set(R() < .5 ? R() * .3 : .7 + R() * .3, .5 + R() * .5, 0, 0); S[i] = { vy: 0, life: 0, max: 1.5 + R() * 3, r: .010 + R() * .012, slide: false }; } };
  ctx.events.on('splash', (e) => { if (e.kind === 'plunge') { api.spray(1); api.spray(1); api.spray(.7); } else if (e.kind === 'step' && e.speed > 2.6) api.spray(.12); });
  return { name: 'lens', api, update(dt) {
    T.value = (T.value + dt) % 1000; sheet.value *= Math.exp(-dt / .28); let any = sheet.value > .01; const e = W.eyeOver;
    for (let i = 0; i < N; i++) { const b = beads.array[i], s = S[i]; s.life += dt; const k = s.life / s.max; if (k >= 1 || k < 0 || s.r === 0) { b.w = 0; continue; } any = true; if (s.slide && s.life > .5) s.vy = Math.min(s.vy + dt * .35, .15) * (.75 + .25 * Math.sin(s.life * 9 + i)); b.y += s.vy * dt; b.z = s.r * (1 - .35 * k); b.w = Math.min(1, s.life * 6) * (1 - k * k * k); } on.value = any && e > .02 ? 1 : 0;
    near.value = e < .16 && W.level > -1e8 ? 1 : 0; if (near.value) { level.value = W.level; cw.value.copy(camera.matrixWorld); pi.value.copy(camera.projectionMatrixInverse); eye.value.copy(u.eye.value); const m = camera.matrixWorld.elements; fwd.value.set(-m[8], -m[9], -m[10]); const w = W.under?.userData.water; if (w) { A.value.copy(w.a); D.value.copy(w.d); haze.value = w.haze ?? .2; } }
  } };
}

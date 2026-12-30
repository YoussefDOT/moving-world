// The look of water. Two materials share everything: the surface from above and the same surface from below. Physics first, then a little art.
// The surface writes itself opaque (it samples a copy of the scene behind it), so there is no blending, no sorting and no soft edge to go wrong.
import { MeshBasicNodeMaterial, NoBlending, FrontSide, BackSide, FramebufferTexture, DepthTexture, FloatType, HalfFloatType, LinearFilter, Vector3, Vector4 } from 'three/webgpu';
import { Fn, If, Loop, Break, abs, asin, float, ivec2, textureLoad, vec2, vec3, vec4, max, min, mix, clamp, dot, exp, pow, sqrt, fract, floor, smoothstep, normalize, reflect, refract, length, attribute, uniform, mrt, packNormalToRGB, texture, sin,
  cameraViewMatrix, cameraProjectionMatrix, cameraNear, cameraFar, positionWorld, positionView, positionGeometry, normalGeometry, positionPrevious, modelWorldMatrix, varying, step, Discard, screenUV, screenCoordinate, frameId, normalWorldGeometry, perspectiveDepthToViewZ, getScreenPositionAndDepth, getScreenPosition, interleavedGradientNoise, velocity } from 'three/tsl';
import { u } from '../core/uniforms.js'; import { layers, tiling, picture } from './tex.js';

export const IOR = 1.333, F0 = .0201, LIFT = 1.6;
// absorption a (1/m) at R 650, G 550, B 450 nm; deep = irradiance reflectance of an endless column; b = haze density for the lens under water; wind = how much breeze reaches the surface
export const WATER = {
  spring: { a: [.345, .078, .096], deep: [.005, .020, .023], b: .06, wind: .30 },
  stream: { a: [.35, .17, .25], deep: [.009, .016, .013], b: .15, wind: .45 },
  lake:   { a: [.31, .205, .27], deep: [.0095, .0165, .0160], b: .24, wind: 1 },
  peat:   { a: [.95, 1.02, 1.9], deep: [.0034, .0042, .0028], b: .34, wind: .16 },
  chalk:  { a: [.36, .09, .11], deep: [.020, .042, .040], b: .20, wind: .35 },
  puddle: { a: [4.2, 6.4, 9.6], deep: [.012, .0090, .0055], b: .8, wind: .10 },     // rain on earth: thin, brown, dark
  mirror: { a: [.38, .16, .26], deep: [.008, .015, .012], b: .20, wind: .12 },
};
export const packBody = (t) => { const w = WATER[t]; return { type: t, haze: w.b, a: new Vector3(...w.a), d: new Vector4(...w.deep, w.wind) }; };

/** One copy of colour and depth per frame, taken from the first water mesh that draws. Plain texture() nodes read it. */
export class SceneCopy {
  constructor() {
    const c = this.color = new FramebufferTexture(1, 1); c.type = HalfFloatType; c.generateMipmaps = false; c.name = 'Water colour copy';
    this.depth = new DepthTexture(1, 1, FloatType); this.depth.name = 'Water depth copy'; this.c = texture(c); this.d = texture(this.depth); this.frame = -1; this.rt = null;
    this.hook = (r) => { if (r._precompilationState) return; const rt = r.getRenderTarget(), f = r.info.frame; if (!rt?.depthTexture || (this.frame === f && this.rt === rt)) return; this.frame = f; this.rt = rt;
      for (const t of [this.color, this.depth]) { if (t.image.width !== rt.width || t.image.height !== rt.height) { t.image.width = rt.width; t.image.height = rt.height; t.needsUpdate = true; } r.copyFramebufferToTexture(t); } };
  }
  raw(uv) { return textureLoad(this.depth, ivec2(uv.mul(vec2(this.d.size())))).r; }                  // loads, not samples: the shader is close to the 16 sampler limit
  z(uv) { return perspectiveDepthToViewZ(this.raw(uv), cameraNear, cameraFar).negate(); }
}
/** Sun visibility from the shadow clipmap, one tap per pixel, dithered between levels by TAA. Usable outside the lighting loop. */
export class SunTap {
  constructor(ctx) { this.ctx = ctx; this.maps = [0, 1, 2].map(() => texture(new DepthTexture(1, 1, FloatType))); this.mats = [0, 1, 2].map(() => uniform(ctx.shadow.lights[0].shadow.matrix.clone())); this.on = uniform(0); }
  update() { const l = this.ctx.shadow.lights; this.ctx.shadow.advance?.(); let ok = true; for (let i = 0; i < 3; i++) { const t = l[i].shadow.map?.depthTexture; if (t) { if (this.maps[i].value !== t) this.maps[i].value = t; this.mats[i].value.copy(l[i].shadow.matrix); } else ok = false; } this.on.value = ok ? 1 : 0; }
  /** clouds and hills only: for things too thin or too soft for the shadow map */
  soft(p) { const { ctx } = this, vis = float(1).toVar(), sky = ctx.modules.sky; if (sky?.cloudShadow) vis.mulAssign(sky.cloudShadow(p.xz)); if (ctx.maps?.horizonAt) { const h = ctx.maps.horizonAt(p.xz).mul(Math.PI / 4), e = asin(clamp(u.sunDir.y, 0, 1)); vis.mulAssign(smoothstep(h.sub(.03), h.add(.02), e)); } return vis; }
  at(p, jitter) { const { ctx } = this, vis = float(1).toVar();
    If(this.on.greaterThan(.5), () => { const done = float(0).toVar(); for (let i = 0; i < 3; i++) If(done.lessThan(.5), () => { const c = this.mats[i].mul(vec4(p, 1)).xyz.toVar(), q = vec2(c.x, c.y.oneMinus()).mul(vec2(this.maps[i].size())).add(jitter.mul([2.2, 1.5, 1][i])); If(c.xy.sub(.5).abs().lessThan(.47).all(), () => { vis.assign(c.z.greaterThanEqual(this.maps[i].load(ivec2(q)).r.sub(.0010)).select(float(1), float(0))); done.assign(1); }); }); });
    return vis.mul(this.soft(p)); }
}

export function createKit(ctx, { waves, foam, ripples, touch, copy, sun }) {
  const K = { wind: uniform(.35), gust: uniform(1), rippleGain: uniform(2.6), rippleCaustic: uniform(12), caustic: uniform(1), microVar: uniform(.0007), glint: uniform(1), eyeBodyLevel: uniform(0), mirrorY: uniform(0), mirrorFade: uniform(.36) };
  const T = tiling, C = picture, [slope, curv, foamT] = layers([waves.slope, waves.curv, foam], 'Waves and foam'), rip = T(ripples.tex, slope), tch = T(touch.tex, slope), scene = C(copy.color), obj = (k) => uniform(k[0] === 'a' ? new Vector3(1, 1, 1) : new Vector4()).onObjectUpdate(({ object }) => object.userData.water[k]);
  const RW = ripples.N * ripples.dx, TW = touch.N * touch.dx, body = { a: obj('a'), d: obj('d'), m: obj('m'), a2: obj('a2'), d2: obj('d2'), m2: obj('m2') };                                       // m: mirror weight, level, turbulence gain, foam gain
  // two-phase advection in world space: no spline uv, so no stretching in bends and no seam where waters meet. Contrast is kept constant through the cycle.
  const flowTap = (tex, xz, U, tile, T) => { const n = slope.sample(xz.div(64)).z.mul(34), t = u.time.div(T).add(n).toVar(), p0 = fract(t).toVar(), p1 = fract(t.add(.5)).toVar(), w0 = p0.mul(2).sub(1).abs().oneMinus().toVar(), w1 = w0.oneMinus().toVar(), J = vec2(.24, .2083333);
    const a = tex.sample(xz.sub(U.mul(p0.sub(.5).mul(T))).div(tile).add(J.mul(floor(t)))), b = tex.sample(xz.sub(U.mul(p1.sub(.5).mul(T))).div(tile).add(.5).add(J.mul(floor(t.add(.5))))); return a.mul(w0).add(b.mul(w1)).div(sqrt(w0.mul(w0).add(w1.mul(w1)))); };
  // The breeze that rustles the trees is the one that roughens the water: cat's paws come from the shared wind field.
  const gustAt = (xz) => { const g = slope.sample(xz.sub(vec2(.7, .3).mul(u.time)).div(64)).z.mul(16), patch = smoothstep(-1, 1, g); if (!ctx.wind?.windAt) return smoothstep(-.9, 1.1, slope.sample(xz.sub(vec2(.95, .36).mul(u.time)).div(256)).z.mul(46).add(g)).mul(K.gust); const w = ctx.wind.windAt(xz, u.time); return clamp(w.w.mul(.17).add(w.z.mul(.9)), 0, 1.4).mul(patch.mul(.6).add(.4)).mul(K.gust); };
  const strength = (spd, tb) => clamp(spd.mul(.85).add(tb.mul(.35)), 0, .74);
  /** (dh/dx, dh/dz, slope variance lost to filtering, height) */
  const surface = (xz, U, tb, wind, dist = null) => {
    const spd = length(U).toVar(), chop = K.wind.mul(wind).mul(gustAt(xz).mul(.92).add(.08)).toVar(), fa = strength(spd, tb).toVar();
    const c1 = slope.sample(xz.sub(vec2(.31, .12).mul(u.time)).div(4)).toVar(), c2 = slope.sample(xz.yx.sub(vec2(-.14, .23).mul(u.time)).div(2)).toVar(), c3 = slope.sample(xz.sub(vec2(.62, .2).mul(u.time)).div(16)).toVar(), f = vec4(0).toVar(), lost = (q) => max(q.w.sub(dot(q.xy, q.xy)), 0);
    fa.mulAssign(smoothstep(-1, 1, c3.z.mul(30)).mul(.85).add(.35));                                                                    // glassy tongues and ruffled patches, never one even corduroy
    If(fa.greaterThan(.02), () => { f.assign(flowTap(slope, xz, U, 2, 1.5)); const nk = smoothstep(24, 14, length(xz.sub(u.eye.xz))).toVar(); f.mulAssign(mix(float(.95), float(.62), nk)); If(nk.greaterThan(.01), () => { const f2 = flowTap(slope, xz.yx.mul(vec2(1, -1)), U.yx.mul(vec2(1, -1)), 3.3, 1.9).toVar(); f.addAssign(vec4(f2.y.negate(), f2.x, f2.z, f2.w).mul(vec4(.7, .7, .7, .5)).mul(nk)); }); });     // the cross waves only where they are bigger than a pixel
    const s = c1.xy.mul(chop).add(c2.yx.mul(chop.mul(.45))).add(c3.xy.mul(chop.mul(.5))).add(f.xy.mul(fa)).toVar(), v = lost(c1).mul(chop.mul(chop)).add(lost(c2).mul(chop.mul(chop).mul(.2))).add(lost(c3).mul(chop.mul(chop).mul(.25))).add(lost(f).mul(fa.mul(fa))).toVar();
    if (dist) { // the finest ripples, centimetres long, only where you are close enough to see them; further out they count as roughness
      const nk = smoothstep(11, 3, dist).toVar(), fine = fa.mul(.52).add(chop.mul(.30)).min(.75).toVar(); v.addAssign(fine.mul(fine).mul(.020).mul(nk.oneMinus())); If(nk.mul(fine).greaterThan(.012), () => { const c4 = flowTap(slope, xz.yx.mul(vec2(-1, 1)), U.yx.mul(vec2(-1, 1)).mul(1.15), .92, .7).toVar(); s.addAssign(vec2(c4.y, c4.x.negate()).mul(fine).mul(nk)); }); }
    const rel = max(abs(xz.x.sub(u.eye.x)), abs(xz.y.sub(u.eye.z))).div(ripples.N * ripples.dx).toVar(), h = f.z.mul(fa).toVar();
    If(rel.lessThan(.5), () => { const rp = rip.sample(xz.div(RW)).toVar(), k = smoothstep(.5, .42, rel); s.addAssign(rp.zw.mul(k).mul(K.rippleGain)); h.addAssign(rp.x.mul(k)); });
    s.divAssign(sqrt(dot(s, s).mul(11).add(1)));                                                                                              // water breaks before it gets steeper than about 17 degrees: no folded reflections
    return vec4(s, v, h); };
  /** Light focused by the curved surface: 1 / |det(1 - d/4 Hessian)|. Footsteps focus light too. */
  const caustic = (xz, d, U, tb, wind) => {
    const q = xz.add(u.sunDir.xz.div(max(u.sunDir.y, .18)).mul(d).mul(.7)).toVar(), k = min(d, 1.8).mul(.25).toVar(), w = K.wind.mul(wind).max(.16).toVar(), spd = length(U);
    const cu = curv.sample(q.sub(vec2(.31, .12).mul(u.time)).div(4)).xyz.mul(w).add(curv.sample(q.yx.sub(vec2(-.14, .23).mul(u.time)).div(2)).yxz.mul(w.mul(.45))).toVar(); const fs = strength(spd, tb).mul(.7).toVar(); If(fs.greaterThan(.02), () => { cu.addAssign(flowTap(curv, q, U, 2, 1.5).xyz.mul(fs)); });
    const rel = max(abs(q.x.sub(u.eye.x)), abs(q.y.sub(u.eye.z))).div(ripples.N * ripples.dx); If(rel.lessThan(.46), () => { const e = 1.5 / 64, g0 = rip.sample(q.div(RW)).zw.toVar(), gx = rip.sample(q.add(vec2(e, 0)).div(RW)).zw, gz = rip.sample(q.add(vec2(0, e)).div(RW)).zw; cu.addAssign(vec3(gx.x.sub(g0.x), gz.y.sub(g0.y), gx.y.sub(g0.y)).div(e).mul(K.rippleCaustic)); });
    const J = float(1).sub(k.mul(cu.x)).mul(float(1).sub(k.mul(cu.y))).sub(k.mul(cu.z).pow2()); return min(float(1).div(abs(J).add(.18)), 4.5).mul(.86); };
  const ign = interleavedGradientNoise(screenCoordinate.xy.add(float(frameId.mod(64)).mul(5.588238))), jit2 = vec2(ign, fract(ign.mul(7.13))).sub(.5).mul(2);
  const sky = ctx.modules.sky?.skyAt, skyAt = (dir) => (sky ? sky(dir, { disc: 0, detail: 0 }) : mix(vec3(1.1, 2, 2.68), vec3(.13, .51, 1.5), pow(max(dir.y, 0), .5)));
  // the waterline on the lens: a patch of water 12 cm in front of the eye. wet( dir ) is 1 where the ray leaves the lens below it
  const lens = { near: uniform(0), level: uniform(0), eye: uniform(new Vector3()), fwd: uniform(new Vector3(0, 0, -1)) };
  lens.line = (dir) => { const lp = lens.eye.add(dir.mul(float(.12).div(max(dot(dir, lens.fwd), .2)))).toVar(), wave = sin(lp.x.mul(1.2517).add(lp.z.mul(.5383)).sub(u.time.mul(3.51))).mul(.007).add(sin(lp.x.mul(-1.787).add(lp.z.mul(1.2226)).sub(u.time.mul(4.61))).mul(.005)).add(sin(lp.x.mul(9.1).add(lp.z.mul(6.7)).add(u.time.mul(6))).mul(.0022)).mul(K.wind.mul(2).add(.4)); return lp.y.sub(lens.level.add(wave)); };
  lens.wet = (dir) => smoothstep(.0009, -.0009, lens.line(dir));
  return { K, lens, body, slope, curv, foamT, flowTap, gustAt, surface, caustic, ign, skyAt, sunVis: (p) => sun.at(p, jit2), copy, scene, clamp: C, ripples, touch, touchAt: (xz) => tch.sample(xz.div(TW)) };
}

export function makeTop(ctx, kit, { steps = 11, mirror }) {
  const m = new MeshBasicNodeMaterial(); m.name = 'WaterTop'; m.transparent = true; m.blending = NoBlending; m.depthWrite = true; m.side = FrontSide; m.toneMapped = false;
  const { K, body, copy } = kit, mirT = mirror ? kit.clamp(mirror.tex) : null, nView = vec3(0, 0, 1).toVar('wNormal'), wf = attribute('wflow', 'vec4'), lift = varying(vec2(0), 'wLift');
  m.colorNode = Fn(() => {
    const xz = positionWorld.xz.toVar(), toEye = u.eye.sub(positionWorld).toVar(), dist = length(toEye).toVar(), V = toEye.div(dist).toVar(), U = wf.xy.toVar(), tb = clamp(wf.z.mul(body.m.z), 0, 1).toVar(), jw = wf.w.toVar(), a0 = mix(body.a, body.a2, jw), dd = mix(body.d, body.d2, jw).toVar(), deepR = dd.xyz, zW = positionView.z.negate().toVar();
    const S = kit.surface(xz, U, tb, dd.w, dist).toVar(); S.xy.subAssign(normalWorldGeometry.xz.div(max(normalWorldGeometry.y, .2))); const N = normalize(vec3(S.x.negate(), 1, S.y.negate())).toVar(), NoV = max(dot(N, V), .02).toVar(); nView.assign(cameraViewMatrix.mul(vec4(N, 0)).xyz);
    // bed behind the surface, shifted by refraction (0.25 x depth x slope)
    const cosG = max(dot(V, normalWorldGeometry), .04).toVar(), z0 = copy.z(screenUV).toVar(), d0 = max(z0.sub(zW), 0).mul(dist.div(zW)).mul(cosG).toVar(); If(lift.x.greaterThan(.05), () => { const top = u.eye.y.add(positionWorld.y.sub(u.eye.y).mul(z0.div(zW))).toVar(); If(top.sub(lift.y).greaterThan(LIFT + .3), () => { Discard(); }); d0.assign(max(d0.sub(lift.x), 0)); }); const vs = cameraViewMatrix.mul(vec4(S.x, 0, S.y, 0)).xy.toVar();
    const off = vec2(vs.x, vs.y.negate()).mul(vec2(cameraProjectionMatrix[0].x, cameraProjectionMatrix[1].y)).mul(min(d0, 1.5).mul(.125)).div(zW).toVar(), uvR = clamp(screenUV.add(off), .001, .999).toVar(), z1 = copy.z(uvR).toVar(), bad = z1.lessThan(zW.add(.01)).toVar();
    uvR.assign(bad.select(screenUV, uvR)); const zB = bad.select(z0, z1).toVar(), t = max(max(zB.sub(zW), 0).mul(dist.div(zW)).sub(lift.x), min(lift.x, .35)).toVar(), d = t.mul(cosG).toVar(), cosT = sqrt(float(1).sub(float(1).sub(NoV.mul(NoV)).div(IOR * IOR))).toVar(), path = d.div(cosT).toVar();
    // stirred mud around the feet
    const mud = float(0).toVar(), foamT = float(0).toVar(); If(max(abs(xz.x.sub(u.eye.x)), abs(xz.y.sub(u.eye.z))).lessThan(kit.touch.N * kit.touch.dx * .5 - .1), () => { const q = kit.touchAt(xz).toVar(); mud.assign(q.y); foamT.assign(q.z); });
    const a = a0.add(vec3(1.2, 1.6, 2.4).mul(mud).mul(1.6)).toVar(), deep = deepR.add(vec3(.050, .040, .022).mul(mud)).toVar(), vis = kit.sunVis(positionWorld).toVar(), sunE = u.sunColor.mul(vis).toVar(), E = sunE.mul(max(u.sunDir.y, 0)).add(u.skyAmbient).toVar();
    const ck = max(vis, .30).mul(smoothstep(.01, .12, d)).mul(exp(d.mul(-.45))).mul(smoothstep(17, 7, dist)).mul(smoothstep(.02, .2, u.sunDir.y)).mul(K.caustic).toVar(), cau = float(1).toVar(); If(ck.greaterThan(.03), () => { cau.assign(mix(float(1), kit.caustic(xz.sub(V.xz.mul(t)), d, U, tb, dd.w), ck)); });
    const Tr = exp(a.mul(path.add(d.mul(1.1))).negate()).toVar(), bed = kit.scene.sample(uvR).rgb.toVar(), lim = u.sunColor.mul(max(u.sunDir.y, 0)).add(u.skyAmbient).dot(vec3(.3)).mul(.085), under = bed.mul(min(float(1), lim.div(max(bed.dot(vec3(.3)), 1e-4)))).mul(cau).mul(Tr).add(deep.div(Math.PI).mul(E).mul(exp(a.mul(path.mul(2)).negate()).oneMinus())).toVar();
    // reflection: planar mirror for the nearest still water, screen trace elsewhere, sky model behind both
    // sheen and leaf roof follow the calm shape of the water: in a fast current single waves would flip between black leaves and white sky
    const calm = mix(float(.85), float(.38), clamp(length(U).mul(.7), 0, 1)).toVar(), Nc = normalize(vec3(S.x.mul(calm).negate(), 1, S.y.mul(calm).negate())).toVar(), NoVc = max(dot(Nc, V), .02).toVar(), Rm = reflect(V.negate(), Nc).y.max(.02);
    const Fr = float(F0).add(float(1 - F0).mul(pow(NoVc.oneMinus(), 5))).div(S.z.mul(9).add(1)).toVar(), R = reflect(V.negate(), N).toVar(); R.y.assign(R.y.max(.02));                                                    // a ray that leaves downwards meets the next wave: treat it as the horizon, never fold it (folding draws dark rings)
     const can = attribute('wcan', 'vec4'), roof = can.x.mul(smoothstep(1.0, .25, Rm)).mul(.84).toVar(), leaves = u.skyAmbient.mul(vec3(.085, .105, .050)).add(u.sunColor.mul(vec3(.010, .013, .004))), skyR = vec3(0).toVar();        // under trees the water mirrors leaves, not open sky
    const refl = vec3(0).toVar(), mw = mix(body.m.x, body.m2.x, jw).mul(smoothstep(K.mirrorFade, K.mirrorFade.mul(.4), abs(positionWorld.y.sub(K.mirrorY)))).toVar();
    If(mw.lessThan(.995), () => {
      const got = float(0).toVar(), seen = vec3(0).toVar();
      If(Fr.greaterThan(.032).and(dist.lessThan(85)), () => {
        const Rc = reflect(V.negate(), normalize(vec3(N.x.mul(.30), N.y, N.z.mul(.30)))).toVar(); Rc.y.assign(Rc.y.max(.006)); const Rv = cameraViewMatrix.mul(vec4(Rc, 0)).xyz.toVar(), Pv = positionView.toVar(), far = mix(float(30), float(220), smoothstep(6, 60, dist)), Lr = min(far, Rv.z.greaterThan(0).select(zW.sub(cameraNear.mul(1.5)).div(max(Rv.z, 1e-4)), far)).toVar();
        const o = getScreenPositionAndDepth(Pv, cameraProjectionMatrix).toVar(), e = getScreenPositionAndDepth(Pv.add(Rv.mul(Lr)), cameraProjectionMatrix).toVar(), rz = (s) => perspectiveDepthToViewZ(mix(o.z, e.z, s), cameraNear, cameraFar).negate(), dz = (raw) => perspectiveDepthToViewZ(raw, cameraNear, cameraFar).negate();
        const hit = float(0).toVar(), s0 = float(0).toVar(), s1 = float(1).toVar();
        Loop(steps, ({ i }) => { const sN = float(i).add(.85).div(steps).pow(1.6).toVar(), q = mix(o.xy, e.xy, sN).toVar(); If(q.lessThan(0).any().or(q.greaterThan(1).any()), () => { Break(); });
          const raw = copy.raw(q).toVar(), zr = rz(sN).toVar(), df = zr.sub(dz(raw)).toVar(); If(df.greaterThan(0), () => { If(raw.greaterThan(2e-5).and(df.lessThan(max(float(.35), zr.sub(rz(s0)).abs().mul(1.6).add(zr.mul(.05))))), () => { hit.assign(1); s1.assign(sN); Break(); }); }); s0.assign(sN); });
        If(hit.greaterThan(.5), () => { Loop(5, () => { const sm = s0.add(s1).mul(.5).toVar(); If(rz(sm).greaterThan(dz(copy.raw(mix(o.xy, e.xy, sm)))), () => { s1.assign(sm); }).Else(() => { s0.assign(sm); }); });
          const q = mix(o.xy, e.xy, s1).toVar(), g = min(min(q.x, q.x.oneMinus()), q.y); const wob = q.add(vec2(vs.x, vs.y).mul(vec2(.12, .28))).clamp(.002, .998).toVar(), soft = vec2(.0011, .0019).mul(length(U).mul(1.6).min(2.4).add(1)).toVar(); seen.assign(kit.scene.sample(wob.add(soft)).rgb.add(kit.scene.sample(wob.sub(soft)).rgb).add(kit.scene.sample(wob.add(vec2(soft.x.negate(), soft.y))).rgb).add(kit.scene.sample(wob.add(vec2(soft.x, soft.y.negate()))).rgb).mul(.25)); got.assign(smoothstep(0, .10, g).mul(smoothstep(.032, .060, Fr)).mul(smoothstep(85, 55, dist))); });
      });
      skyR.assign(kit.skyAt(R)); const Rf = cameraViewMatrix.mul(vec4(R, 0)).xyz.toVar(), own = float(0).toVar();
      // Where the ray finds nothing nearby, the picture itself knows what lies in that direction: the far shore, its haze, the real clouds. Only outside the frame the sky model answers.
      If(Rf.z.lessThan(-.05), () => { const q0 = getScreenPosition(Rf.mul(1000), cameraProjectionMatrix).toVar(), q = clamp(q0, vec2(.004, .006), vec2(.996, .994)).toVar(), inside = smoothstep(.38, .02, length(q0.sub(q))).toVar(); If(inside.greaterThan(.01), () => {
        const w = vec2(.0016, .0028), z = copy.z(q), c = kit.scene.sample(q.add(w)).rgb.add(kit.scene.sample(q.sub(w)).rgb).mul(.5); own.assign(inside.mul(smoothstep(.75, 1.05, z.div(zW)))); skyR.assign(mix(skyR, min(c, skyR.mul(1.6).add(.04)), own)); }); });
      skyR.assign(mix(skyR, leaves, roof.mul(own.oneMinus()))); refl.assign(mix(skyR, seen, got));
    });
    if (mirror) If(mw.greaterThan(.005), () => { const q = mirror.vp.mul(vec4(positionWorld, 1)).toVar(), muv = q.xy.div(q.w).mul(vec2(.5, -.5)).add(.5), rip = clamp(length(U).mul(1.6), 0, 1).toVar(), at = muv.add(vec2(vs.x, vs.y).mul(mix(vec2(.20, .46), vec2(.26, .66), rip))).toVar(), mv = mirT.sample(clamp(at, .002, .998)).rgb.toVar();
      // moving water never shows one clean picture: the small waves below a pixel smear it, mostly up and down
      If(rip.greaterThan(.03), () => { const o = vec2(.0045, .020).mul(rip).mul(smoothstep(60, 6, dist).mul(.7).add(.3)).toVar(), tap = (x, y) => mirT.sample(clamp(at.add(o.mul(vec2(x, y))), .002, .998)).rgb; mv.assign(mv.mul(.28).add(tap(.6, 1).add(tap(-.6, -1)).mul(.18)).add(tap(-1, .45).add(tap(1, -.45)).mul(.18))); });
      refl.assign(mix(refl, mv, mw)); });
    // sun on the waves: Beckmann lobe over slopes, wider where waves are filtered out by distance
    const H = normalize(V.add(u.sunDir)).toVar(), hs = H.xz.div(max(H.y, .05)).add(S.xy).toVar(), s2 = S.z.mul(1.15).add(K.microVar).add(tb.mul(.008)).toVar(), D = exp(dot(hs, hs).div(s2).negate()).div(s2.mul(Math.PI).mul(pow(max(H.y, .05), 4))), Fh = float(F0).add(float(1 - F0).mul(pow(max(dot(V, H), 0).oneMinus(), 5)));
    const glit = min(D.mul(Fh).div(NoV.mul(4)), 48).mul(sunE).mul(K.glint).mul(smoothstep(0, .03, u.sunDir.y));
    // foam: two scales of cells torn by the wave height, carried by the same flow
    const fm = float(0).toVar(), pud = body.m.w.greaterThan(1.5), tf = tb.add(foamT.mul(.9)).min(1).toVar(); If(tf.greaterThan(.04), () => {
      const big = kit.flowTap(kit.foamT, xz, U, 8, 4).z.toVar(), fk = smoothstep(34, 24, dist).toVar(), q = vec4(.5).toVar(); If(fk.greaterThan(.01), () => { q.assign(mix(vec4(.5), kit.flowTap(kit.foamT, xz.add(big.sub(.5).mul(.12)), U, .75, .9), fk)); });                                        // patches first, bubbles inside them: foam gathers, it never tiles
      const web = q.x.mul(.20).add(q.y.mul(.16)).add(q.z.mul(.34)).add(big.sub(.5).mul(1.15)).add(clamp(S.w.mul(10), -.30, .42)).toVar(), T = float(1.22).sub(pow(tf, 5).mul(.98)).toVar(), soft = smoothstep(.35, .85, q.z), body = smoothstep(T, T.add(.42), web);
      fm.assign(mix(body.mul(q.x.mul(.26).add(.40).add(soft.mul(.42))).min(1), smoothstep(.72, 1.2, tf).mul(big.mul(.5).add(.08)), smoothstep(9, 40, dist)).mul(smoothstep(0, .03, d)));
      // white only where the current breaks: look a hand and a step upstream for a stone that stands out of the water
      const sp = length(U).toVar(); If(sp.greaterThan(.25).and(dist.lessThan(38)), () => {
        const dir = U.div(sp).toVar(), side = vec2(dir.y.negate(), dir.x), sway = q.z.sub(.5).mul(.34).toVar(), stands = (k) => { const p = cameraViewMatrix.mul(vec4(positionWorld.sub(vec3(dir.x.mul(k).add(side.x.mul(sway)), 0, dir.y.mul(k).add(side.y.mul(sway)))), 1)).xyz.toVar(), g = p.z.negate().sub(copy.z(clamp(getScreenPosition(p, cameraProjectionMatrix), .001, .999))).toVar(); return smoothstep(.02, .10, g).mul(smoothstep(1.5, .8, g)); };
        const wake = stands(.10).mul(.95).add(stands(.34).mul(.60)).add(stands(.75).mul(.34)).min(1).toVar(); fm.assign(max(fm, wake.mul(smoothstep(.25, 1.1, sp)).mul(q.x.mul(.42).add(soft.mul(.62))).mul(smoothstep(38, 26, dist)).mul(smoothstep(0, .02, d)).min(1))); }); });
    const Ny = normalWorldGeometry.y, chute = smoothstep(.992, .945, Ny).mul(smoothstep(.02, .3, tb)).toVar(); If(chute.greaterThan(.01), () => {
      const steep = smoothstep(.96, .62, Ny).toVar(), run = max(length(U).div(max(Ny, .3)), 1).toVar(), w = kit.flowTap(kit.foamT, vec2(can.y, can.z.mul(.34)), vec2(0, run.mul(.34)), 1.5, .7).toVar(), w2 = kit.flowTap(kit.foamT, vec2(can.y.add(.37), can.z.mul(.30)), vec2(0, run.mul(.30)), .47, .6).toVar();
      const t = w.z.mul(.62).add(w.y.mul(.22)).add(w2.z.mul(.34)).add(w2.x.mul(.10)).toVar(), thr = mix(float(.80), float(.54), steep), body = smoothstep(thr, thr.add(.44), t).toVar(); fm.assign(max(fm.mul(chute.mul(.7).oneMinus()), body.mul(mix(float(.46), float(.86), steep)).mul(w2.x.mul(.34).add(w2.z.mul(.30)).add(.55).min(1)).mul(chute).mul(smoothstep(0, .02, d)))); });
    const edge = smoothstep(0, .016, d.add(kit.foamT.sample(xz.mul(.5)).z.sub(.5).mul(.012))).toVar(), col = mix(under, refl, Fr.mul(edge)).add(glit.mul(edge)).toVar(); col.assign(mix(col, E.add(sunE.mul(.15)).mul(.70 / Math.PI), fm.mul(.74)));
    // Rain water and the tide on the flats lie in the small hollows of the ground: the outline comes from the ground's own unevenness, a dark wet margin surrounds it.
    If(pud, () => {
      const flat = body.m.w.greaterThan(2.5), A = flat.select(vec3(.026, .015, .006), vec3(.046, .024, .010)), k1 = flat.select(float(8.3), float(3.7)), n = (q) => kit.foamT.sample(q).z.sub(.5);
      const e = d.sub(flat.select(float(.004), float(.011))).sub(n(xz.div(k1)).mul(A.x)).sub(n(xz.div(k1.mul(.31)).add(.3)).mul(A.y)).sub(n(xz.div(.41)).mul(A.z)).toVar(), pool = smoothstep(0, .007, e).toVar(), damp = smoothstep(-.034, -.002, e).mul(smoothstep(0, .010, d)).toVar();
      const ground = kit.scene.sample(screenUV).rgb.toVar(), soil = ground.mul(mix(vec3(1), vec3(.47, .44, .41), damp)).add(refl.mul(Fr).mul(damp).mul(.16)), dark = flat.select(mix(float(.60), float(1), smoothstep(.045, .078, d)), float(1));
      col.assign(mix(soil, mix(under.mul(dark), refl, Fr.mul(flat.select(float(1), float(.74)))).add(glit.mul(.7)), pool)); });
    If(kit.lens.near.greaterThan(.5), () => { col.assign(mix(col, kit.scene.sample(screenUV).rgb, kit.lens.wet(V.negate()))); });      // the dipped half of the lens looks past the surface
    const reactive = clamp(length(S.xy).mul(.12).add(fm.mul(.04)).add(.012), 0, .08).mul(smoothstep(140, 20, dist).mul(.7).add(.3));   // just enough to keep foam from smearing: more shows the raw pixels of the low resolution frame
    return vec4(min(max(col, 0), 200), reactive.oneMinus());                                          // alpha 1 = keep history, lower = moving surface
  })();
  // Waves and foam ride on the current, so the surface tells the upscaler that it moves with the current. Without this a stream dissolves into woven pixels.
  // Seen from afar the ground is drawn coarser than a brook is wide, and it pokes through. So a far stream is raised by up to LIFT metres and slid back along the
  // line of sight, which keeps its place in the picture, and never gets thinner than a pixel or two.
  m.positionNode = Fn((b) => {
    const wp = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz, can = attribute('wcan', 'vec4'), to = u.eye.sub(wp).toVar(), D = length(to).toVar(), k = float(LIFT).div(max(to.y, 1)).min(.08).mul(smoothstep(3, 14, to.y)).mul(smoothstep(45, 160, D)).mul(step(.01, can.w)).toVar();
    const wide = max(D.div(u.fovScale).mul(1.1).sub(can.w), 0).mul(can.y.div(max(can.w, .05)).clamp(-1.2, 1.2)).mul(step(.01, can.w)), across = vec2(wf.y.negate(), wf.x).div(max(length(wf.xy), 1e-3)).toVar(), p = positionGeometry.add(vec3(across.x.mul(wide), 0, across.y.mul(wide))).add(to.mul(k)).toVar(); lift.assign(vec2(D.mul(k), wp.y));
    if (b.needsPreviousData()) positionPrevious.assign(p.sub(vec3(wf.x, normalGeometry.x.mul(wf.x).add(normalGeometry.z.mul(wf.y)).div(normalGeometry.y.max(.3)).negate(), wf.y).mul(u.time.sub(u.timePrev).clamp(0, .1)))); return p; })();
  m.mrtNode = mrt({ normal: vec4(packNormalToRGB(nView), 0), velocity }); return m;
}

export function makeUnder(ctx, kit) { // the surface seen from below: all of the sky inside a 97 degree window, the dark lake mirrored around it
  const m = new MeshBasicNodeMaterial(); m.name = 'WaterUnder'; m.transparent = true; m.blending = NoBlending; m.depthWrite = true; m.side = BackSide; m.fog = false;
  const { body, copy } = kit, wf = attribute('wflow', 'vec4'), lift = varying(vec2(0), 'wLift');
  m.colorNode = Fn(() => {
    const xz = positionWorld.xz.toVar(), I = positionWorld.sub(u.eye).normalize().toVar(), S = kit.surface(xz, wf.xy, wf.z.mul(body.m.z), max(body.d.w, .4)).toVar(), N = normalize(vec3(S.x.negate(), 1, S.y.negate())).toVar();
    const c = max(dot(I, N), .001).toVar(), s2 = float(IOR * IOR).mul(float(1).sub(c.mul(c))).toVar(), ct = sqrt(max(float(1).sub(s2), 0)).toVar(), rs = c.mul(IOR).sub(ct).div(c.mul(IOR).add(ct)), rp = c.sub(ct.mul(IOR)).div(c.add(ct.mul(IOR)));
    const F = s2.greaterThanEqual(1).select(float(1), rs.mul(rs).add(rp.mul(rp)).mul(.5)).toVar(), T = refract(I, N.negate(), IOR).toVar(), Tn = s2.greaterThanEqual(1).select(vec3(0, 1, 0), T).toVar(), uvT = getScreenPosition(cameraViewMatrix.mul(vec4(positionWorld.add(Tn.mul(16)), 1)).xyz, cameraProjectionMatrix).toVar();
    const inside = smoothstep(0, .1, min(min(uvT.x, uvT.x.oneMinus()), min(uvT.y, uvT.y.oneMinus()))), air = mix(kit.skyAt(vec3(Tn.x, max(Tn.y, .01), Tn.z)), kit.scene.sample(clamp(uvT, .001, .999)).rgb, inside).toVar();
    const s = max(dot(Tn, u.sunDir), 0), sun = u.sunColor.mul(pow(s, 900).mul(24).add(pow(s, 60).mul(.5))).mul(kit.sunVis(positionWorld)), E = u.sunColor.mul(max(u.sunDir.y, 0)).add(u.skyAmbient);
    return vec4(min(mix(air.add(sun), body.d.xyz.mul(1.6 / Math.PI).mul(E), F), 200), .8);
  })();
  m.mrtNode = mrt({ normal: vec4(.5, .5, 1, 0), velocity }); return m;
}

// Small things in the air. Positions are pure functions of index and time, wrapped in a box around the eye: no buffers, no CPU.
// Dust only shines where the sun reaches it, so shafts sparkle. Nothing is drawn close to the lens or under 1.6 pixels, and everything
// is faded out before it reaches a face of its box, so nothing pops. Mist is not here: it is density inside the air volume (air.js).
// Glowing specks are drawn in a small pass of their own and added after the temporal upscaler: a passing speck has no history worth keeping,
// inside TAAU it would leave a trail of dots. Leaves are solid and stay in the scene.
import { Mesh, Scene, PlaneGeometry, MeshBasicNodeMaterial, MeshStandardNodeMaterial, AdditiveBlending, DoubleSide, Vector3, BufferGeometry, BufferAttribute } from 'three/webgpu';
import { Fn, wgslFn, uniform, texture, pass, instanceIndex, cross, step, positionGeometry, positionPrevious, positionView, screenUV, cameraViewMatrix, varying, vec2, vec3, vec4, float, mix, max, smoothstep, sin, cos, dot, pow, abs, fract, normalize, transformNormalToView, exp } from 'three/tsl';
import { u } from '../core/uniforms.js'; import { L } from '../core/config.js'; import { tap2 } from './tex.js';
/** The pass of the specks. Call before the pipeline is built: it hooks itself into the picture before the grade. */
export function createSpeckPass(ctx) { const scene = new Scene(), p = pass(scene, ctx.camera, { samples: 0, depthBuffer: false }); scene.name = 'Specks'; p.name = 'Specks'; p.setResolutionScale(.5); ctx.post.hdrHooks.push((c, uv) => c.add(p.getTextureNode().sample(uv).level(0).rgb)); return { scene, pass: p }; }
const h3 = wgslFn(`fn pt_h(i:u32)->vec3f{let k=f32(i);return fract(vec3f(k*0.75487766,k*0.56984029,k*0.41421356)+0.5);}`);
const wrapB = (p, c, box) => fract(p.sub(c).div(box).add(.5)).sub(.5).mul(box).add(c);
const fit = (m) => L / Math.round(L / m);                                // a box that divides the torus: no jump at the seam
const litFn = wgslFn(`fn pt_lit(p:vec3f,s0:texture_depth_2d,s1:texture_depth_2d,m0:mat4x4f,m1:mat4x4f)->f32{let d=vec2f(textureDimensions(s0));let a=(m0*vec4f(p,1.0)).xyz;var q=vec2f(a.x,1.0-a.y);if(all(q>vec2f(0.01))&&all(q<vec2f(0.99))){return select(0.0,1.0,a.z>=textureLoad(s0,vec2i(q*d),0)-0.0005);}
 let b=(m1*vec4f(p,1.0)).xyz;q=vec2f(b.x,1.0-b.y);if(all(q>vec2f(0.01))&&all(q<vec2f(0.99))){return select(0.0,1.0,b.z>=textureLoad(s1,vec2i(q*d),0)-0.0007);}return 1.0;}`);
// How much sun reaches the space around p, r metres wide. A speck drifts through leaf shadows many times a second: with a plain yes or no it would flash on and off.
const softFn = wgslFn(`fn pt_soft(p:vec3f,r:f32,s0:texture_depth_2d,s1:texture_depth_2d,m0:mat4x4f,m1:mat4x4f)->f32{var s=0.0;for(var i=0u;i<14u;i++){let k=f32(i)+0.5;let y=1.0-2.0*k/14.0;let a=k*2.3999632;let q=sqrt(max(1.0-y*y,0.0));let w=r*sqrt(fract(k*0.6180340)*0.8+0.2);s+=pt_lit(p+vec3f(cos(a)*q,y,sin(a)*q)*w,s0,s1,m0,m1);}return s/14.0;}`, [litFn]);
/** 1 in the middle of the box, 0 before any of its faces (r = eye to particle). */
const inBox = (r, bx, by) => smoothstep(bx * .49, bx * .32, vec2(r.x, r.z).length()).mul(smoothstep(by * .49, by * .34, abs(r.y)));

/** Camera-facing glow quads. pos(h, t, wind) -> vec3; look(h, p, dist) -> { size, rgb }. min: smallest width in pixels of the picture. */
function sprites(count, [bx, by], pos, look, { min: minPx = 5, near = [.6, 1.6], shape, name }, P) {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false, blending: AdditiveBlending, premultipliedAlpha: true }), g = new PlaneGeometry(1, 1);
  const tint = varying(vec4(0), 'ptTint' + name), q = varying(vec2(0), 'ptUv' + name), h = h3(instanceIndex).toVar(), box = vec3(bx, by, bx);
  m.positionNode = Fn(() => {
    const now = wrapB(pos(h, u.time, P.wind), u.eye, box).toVar(), r = now.sub(u.eye).toVar(), d = r.length().toVar(), v = look(h, now, d);
    const s = max(v.size, d.mul(minPx).div(P.px)).toVar(), k = v.size.div(s), fade = smoothstep(near[0], near[1], d).mul(inBox(r, bx, by)).toVar(); tint.assign(vec4(v.rgb.mul(k.mul(k)).mul(fade), fract(h.x.mul(17.3)))); q.assign(positionGeometry.xy.mul(2));
    const right = vec3(cameraViewMatrix[0].x, cameraViewMatrix[1].x, cameraViewMatrix[2].x), up = vec3(cameraViewMatrix[0].y, cameraViewMatrix[1].y, cameraViewMatrix[2].y);
    return now.add(right.mul(positionGeometry.x).add(up.mul(positionGeometry.y)).mul(s).mul(fade.greaterThan(.002).select(1, 0)));
  })();
  m.outputNode = Fn(() => { // soft against whatever stands in front of it
    const n = P.near, f = P.far, z = n.mul(f).div(n.add(P.depth.sample(screenUV).r.mul(f.sub(n)))), seen = smoothstep(-.05, .15, z.add(positionView.z)), a = shape(q, tint.w).max(0).mul(seen).toVar(); return vec4(tint.rgb.mul(a), a); })();
  const mesh = new Mesh(g, m); mesh.count = count; mesh.frustumCulled = false; mesh.name = 'Air ' + name; return mesh;
}
const dot2 = (q) => exp(q.dot(q).mul(-4)).sub(.018);

export function createParticles(ctx, S, air, specks) {
  const P = { px: uniform(1000), near: uniform(ctx.camera.near), far: uniform(ctx.camera.far), depth: texture(ctx.pipeline.scenePass.renderTarget.depthTexture), wind: uniform(new Vector3()), windPrev: uniform(new Vector3()), dust: uniform(0), seed: uniform(0), leaf: uniform(0), fly: uniform(0), rain: uniform(0) }, d = ctx.shadow.lights.map((l) => l.shadow.map.depthTexture);
  const lit = (p) => litFn({ p, s0: texture(d[0]), s1: texture(d[1]), m0: air.F.m[0], m1: air.F.m[1] });
  const glow = (p, r = .45) => softFn({ p, r, s0: texture(d[0]), s1: texture(d[1]), m0: air.F.m[0], m1: air.F.m[1] });
  const phase = (p, g = .72) => { const c = dot(normalize(p.sub(u.eye)), u.sunDir), g2 = g * g; return float(1 - g2).div(pow(float(1 + g2).sub(c.mul(2 * g)).max(1e-3), 1.5)).mul(.7).add(.35).mul(.0796); };
  const sway = (h, t, a) => vec3(sin(t.mul(h.y.mul(.4).add(.31)).add(h.x.mul(40))), sin(t.mul(h.z.mul(.3).add(.23)).add(h.y.mul(40))).mul(.7), cos(t.mul(h.x.mul(.4).add(.27)).add(h.z.mul(40)))).mul(a);

  const D = [fit(22), 9], dust = sprites(3000, D, (h, t, w) => h.mul(vec3(D[0], D[1], D[0])).add(w.mul(h.y.mul(.6).add(.55))).add(sway(h, t, h.z.mul(.35).add(.2))),
    (h, p) => ({ size: h.x.mul(h.x).mul(.010).add(.007), rgb: u.sunColor.mul(glow(p).mul(phase(p, .6)).mul(P.dust).mul(h.z.mul(h.z).mul(1.5).add(.25)).mul(2.6)) }), { name: 'dust', shape: dot2 }, P);

  // Dandelion seeds: a fan of hairs on a stem that rocks as it drifts.
  const seedShape = (q, id) => { const a = sin(u.time.mul(id.mul(.5).add(.5)).add(id.mul(90))).mul(.55).add(id.sub(.5).mul(1.2)), c = cos(a), s = sin(a), p = vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c))).toVar(), r = p.length().toVar(), an = p.y.atan(p.x);
    const fan = smoothstep(.55, .95, sin(an.mul(11)).abs()).mul(smoothstep(.95, .5, r)).mul(smoothstep(.05, .2, r)).mul(smoothstep(-.35, .1, p.y)), stem = smoothstep(.07, .02, abs(p.x)).mul(smoothstep(-.95, -.85, p.y)).mul(smoothstep(.1, 0, p.y)), core = smoothstep(.16, .04, p.sub(vec2(0, -.85)).length()); return fan.mul(.8).add(stem.mul(.5)).add(core); };
  const E = [fit(38), 12], seed = sprites(170, E, (h, t, w) => h.mul(vec3(E[0], E[1], E[0])).add(w.mul(h.x.mul(.5).add(1.5))).add(sway(h, t, .6)),
    (h, p) => ({ size: h.z.mul(.014).add(.026), rgb: u.sunColor.mul(glow(p).mul(phase(p, .55)).mul(2.2)).add(u.skyAmbient.mul(.16)).mul(P.seed) }), { name: 'seeds', min: 6, near: [.9, 2.2], shape: seedShape }, P);

  const Y = [fit(34), 6], fly = sprites(170, Y, (h, t) => h.mul(vec3(Y[0], Y[1], Y[0])).add(vec3(sin(t.mul(.23).add(h.y.mul(50))).mul(1.6).add(sin(t.mul(.71).add(h.z.mul(31))).mul(.5)), sin(t.mul(.41).add(h.x.mul(50))).mul(.45), cos(t.mul(.19).add(h.z.mul(50))).mul(1.6).add(cos(t.mul(.83).add(h.x.mul(27))).mul(.5)))),
    (h) => ({ size: float(.055), rgb: vec3(1.9, 1.5, .32).mul(pow(sin(u.time.mul(h.x.mul(1.1).add(.8)).add(h.y.mul(60))).mul(.5).add(.5), 7)).mul(P.fly).div(max(u.exposure, .2)) }), { name: 'fireflies', min: 7, near: [1.2, 3], shape: (q) => { const r = q.length(); return smoothstep(1, 0, r).pow(4).mul(.55).add(smoothstep(.26, .10, r)); } }, P);

  // Rain in the sun: thin streaks along their own fall, brightest against the light. Indoors nothing falls within six metres; walls hide the rest.
  const R3 = [fit(17), 10], fall = uniform(new Vector3()), fallDir = uniform(new Vector3(0, -1, 0)), hide = uniform(0), rm = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false, blending: AdditiveBlending, premultipliedAlpha: true, side: DoubleSide }), rTint = varying(vec3(0), 'rainTint'), rUv = varying(vec2(0), 'rainUv');
  rm.positionNode = Fn(() => {
    const h = h3(instanceIndex).toVar(), box = vec3(R3[0], R3[1], R3[0]), now = wrapB(h.mul(box).add(fall), u.eye, box).toVar(), r = now.sub(u.eye).toVar(), d = r.length().toVar(), w = max(float(.0017), d.mul(1.7).div(P.px)).toVar(), side = normalize(cross(fallDir, r));
    const on = step(fract(h.x.mul(31.7).add(h.y.mul(17.1))), P.rain).mul(smoothstep(mix(float(.7), float(6), hide), mix(float(1.7), float(8), hide), d)).mul(inBox(r, ...R3)).toVar();
    rTint.assign(u.sunColor.mul(glow(now, .8).mul(.8).add(.2)).mul(phase(now, .74)).mul(1.5).add(u.skyAmbient.mul(.22)).mul(float(.0017).div(w)).mul(on)); rUv.assign(positionGeometry.xy.mul(2));
    return now.add(side.mul(positionGeometry.x.mul(w)).add(fallDir.mul(positionGeometry.y.mul(h.z.mul(.10).add(.17))))).mul(on.greaterThan(.002).select(1, 0)); })();
  rm.outputNode = Fn(() => { const n = P.near, f = P.far, z = n.mul(f).div(n.add(P.depth.sample(screenUV).r.mul(f.sub(n)))), a = smoothstep(-.05, .1, z.add(positionView.z)).mul(rUv.x.mul(rUv.x).oneMinus().max(0)).mul(smoothstep(1, .3, abs(rUv.y))).toVar(); return vec4(rTint.mul(a), a); })();
  const rain = new Mesh(new PlaneGeometry(1, 1), rm); rain.count = 2600; rain.frustumCulled = false; rain.name = 'Air rain';

  // Falling leaves: real, lit, shadow-catching cards that spiral down, only where there is a canopy to fall from.
  const lg = new BufferGeometry(); { const v = [], n = [], ix = [], R = [[0, -.5, 0], [.16, -.28, .035], [.24, 0, .06], [.15, .28, .04], [0, .5, 0], [-.15, .28, .04], [-.24, 0, .06], [-.16, -.28, .035], [0, 0, 0]]; for (const p of R) { v.push(...p); n.push(0, 0, 1); } for (let i = 0; i < 8; i++) ix.push(8, i, (i + 1) % 8); lg.setAttribute('position', new BufferAttribute(new Float32Array(v), 3)); lg.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3)); lg.setIndex(ix); }
  const lm = new MeshStandardNodeMaterial({ side: DoubleSide, roughness: .75 }), lh = h3(instanceIndex).toVar(), F = [fit(34), 15], LB = vec3(F[0], F[1], F[0]), nrm = varying(vec3(0, 1, 0), 'leafN'), canopy = ctx.maps?.mask;
  const leafAt = (t, w) => { const f = t.mul(lh.x.mul(.35).add(.5)), a = t.mul(lh.y.mul(.9).add(1)).add(lh.z.mul(40)); return lh.mul(LB).add(w.mul(.8)).add(vec3(sin(a).mul(.5), f.negate(), cos(a.mul(.83)).mul(.5))); };
  const spin = (v, t) => { const a = sin(t.mul(lh.y.mul(.8).add(1.3)).add(lh.x.mul(30))).mul(1.1), b = t.mul(lh.z.sub(.5).mul(3)).add(lh.y.mul(30)), ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b), p = vec3(v.x, v.y.mul(ca).sub(v.z.mul(sa)), v.y.mul(sa).add(v.z.mul(ca))); return vec3(p.x.mul(cb).add(p.z.mul(sb)), p.y, p.z.mul(cb).sub(p.x.mul(sb))); };
  lm.positionNode = Fn((b) => { const raw = leafAt(u.time, P.wind).toVar(), now = wrapB(raw, u.eye, LB).toVar(), r = now.sub(u.eye).toVar(); let on = smoothstep(1, 2.4, r.length()).mul(inBox(r, ...F)).mul(lh.z.mul(.999).lessThan(P.leaf).select(1, 0));
    if (canopy) on = on.mul(smoothstep(.06, .30, tap2(canopy, now.xz.div(L).add(.5)).a)); const s = lh.x.mul(.03).add(.05).mul(on).toVar(), g0 = positionGeometry.toVar();
    nrm.assign(spin(vec3(0, 0, 1), u.time)); if (b.needsPreviousData?.()) positionPrevious.assign(now.add(leafAt(u.timePrev, P.windPrev).sub(raw)).add(spin(g0, u.timePrev).mul(s))); return now.add(spin(g0, u.time).mul(s)); })();
  lm.normalNode = Fn(() => { const n = normalize(nrm).toVar(); return transformNormalToView(n.mul(dot(n, u.sunDir).greaterThan(0).select(1, -1))); })();
  const leafC = varying(mix(vec3(.42, .26, .045), vec3(.30, .10, .03), lh.y.mul(lh.y)).mul(lh.z.mul(.5).add(.75)), 'leafC'); lm.colorNode = leafC; lm.emissiveNode = leafC.mul(u.sunColor).mul(.085);
  const leaf = new Mesh(lg, lm); leaf.count = 90; leaf.frustumCulled = false; leaf.receiveShadow = true; leaf.name = 'Air leaves';

  const all = { dust, seed, leaf, fly, rain }, V = new Vector3(); ctx.scene.add(leaf); specks.scene.add(dust, seed, fly, rain); let warm = 10; // drawn once behind the loading screen, so no area has to compile them on arrival
  return { P, all, update(dt, mood, amount = 1) {
    P.px.value = u.outResolution.value.y / (2 * Math.tan(ctx.camera.fov * Math.PI / 360)); if (warm > 0) warm--;
    P.windPrev.value.copy(P.wind.value); P.wind.value.x += S.windAir.x * dt; P.wind.value.z += S.windAir.z * dt; P.wind.value.y += .015 * dt;
    if (P.wind.value.lengthSq() > 4e6) { P.wind.value.set(0, 0, 0); P.windPrev.value.set(0, 0, 0); }
    V.set(S.windAir.x * 1.6, -8.6, S.windAir.z * 1.6); fall.value.addScaledVector(V, dt); fall.value.set(fall.value.x % R3[0], fall.value.y % R3[1], fall.value.z % R3[0]); fallDir.value.copy(V).normalize(); hide.value = Math.min(1, (1 - amount) / .5);
    for (const k in all) { const v = P[k].value = (mood[k] ?? 0) * (k === 'rain' && amount > .02 ? 1 : amount); all[k].visible = warm > 0 || v > .02; }
  } };
}

// A thin sheet of spring water over a doorway (the Cool Room). Real water is mostly invisible: you see the room through it, bent and drifting, and a few bright threads.
// src/places/parts/stone-mill.js hangs the mesh ('spring veil'), this part gives it its water.
import { DoubleSide, MeshBasicNodeMaterial, NoBlending, PlaneGeometry } from 'three/webgpu';
import { Discard, Fn, If, abs, float, min, mix, mrt, positionGeometry, positionPrevious, positionView, positionWorld, screenUV, sin, smoothstep, sqrt, uniform, uv, varying, vec2, vec3, vec4, velocity } from 'three/tsl';
import { tiling } from '../tex.js';
const G = 9.81, WIDE = 1.86;
export async function create(ctx, W) {
  const { scene, u } = ctx, noise = tiling(W.foamTex), drop = uniform(3), geo = new PlaneGeometry(1, 1, 16, 22).translate(0, -.5, 0), vT = varying(float(0), 'vVeil');
  const m = new MeshBasicNodeMaterial(); m.name = 'WaterVeil'; m.transparent = true; m.blending = NoBlending; m.depthWrite = true; m.side = DoubleSide; m.toneMapped = false;
  m.positionNode = Fn((b) => { const t = positionGeometry.y.negate(), y = t.mul(drop), tau = sqrt(y.mul(2 / G)).toVar(), x = positionGeometry.x.mul(WIDE).mul(mix(float(1), float(.90), min(tau.mul(1.2), 1))), z = tau.mul(.56).add(.02).add(float(.25).sub(positionGeometry.x.mul(positionGeometry.x)).mul(.12)).add(sin(u.time.mul(5).sub(tau.mul(8)).add(positionGeometry.x.mul(7))).mul(.010).mul(t)); vT.assign(tau);
    const p = vec3(x, y.negate(), z).toVar(); if (b.needsPreviousData()) positionPrevious.assign(p.add(vec3(0, tau.mul(G), -.56).mul(u.time.sub(u.timePrev).clamp(0, .1)))); return p; })();
  const sheet = float(0).toVar('wVeil');
  m.colorNode = Fn(() => {
    const a = uv().x.sub(.5).mul(WIDE).toVar(), T = vT.sub(u.time).toVar(), wob = sin(T.mul(4).add(a.mul(5))).mul(.02).mul(vT), n1 = noise.sample(vec2(a.mul(.42).add(wob), T.mul(.17))).z.toVar(), n2 = noise.sample(vec2(a.mul(1.55).add(wob.mul(1.6)).add(.3), T.mul(.62))).z.toVar(), n3 = noise.sample(vec2(a.mul(3.4).add(wob.mul(3)).add(n1.mul(.12)), T.mul(1.35).add(.6))).toVar(), brk = noise.sample(vec2(a.mul(2.1).sub(n1.mul(.2)), T.mul(2.3).add(.17))).z.toVar();
    // brk: further down the threads part into beads and gaps, so nothing hangs there like a string
    const side = float(WIDE / 2).sub(abs(a)).sub(noise.sample(vec2(a.sign().mul(.23).add(.1), T.mul(.31))).z.mul(vT.mul(.42).add(.03))), thick = n1.mul(.62).add(n2.mul(.46)).add(.30).sub(vT.mul(.86)).add(brk.sub(.5).mul(vT).mul(.75)).toVar(); sheet.assign(smoothstep(.02, .20, thick).mul(smoothstep(0, .07, side))); If(sheet.lessThan(.004), () => { Discard(); });                    // whole at the lip, opening into wide windows lower down
    const bend = vec2(n2.sub(.5).mul(.055).add(n3.x.sub(.4).mul(.012)), n1.sub(.5).mul(.05)).div(positionView.z.negate().max(.4)).mul(sheet), room = W.kit.scene.sample(screenUV.add(bend).clamp(.001, .999)).rgb, E = u.sunColor.mul(W.sun.soft(positionWorld)).mul(.34).add(u.skyAmbient.mul(.80));
    const thread = smoothstep(.60, .86, n2.mul(.55).add(n3.z.mul(.55))).mul(.50).add(smoothstep(.55, .95, n3.x).mul(.16)).add(smoothstep(.16, .0, abs(thick.sub(.12))).mul(.20)).mul(smoothstep(.0, .22, vT).mul(.75).add(.25)).mul(mix(float(1), smoothstep(.30, .72, brk).mul(1.25), smoothstep(.10, .55, vT))).toVar();                              // threads, and the rolled rim where the film ends
    return vec4(mix(room, room.mul(.93).add(u.skyAmbient.mul(.022)).add(E.mul(.25).mul(thread)), sheet), .93); })();
  m.mrtNode = mrt({ normal: vec4(.5, .5, 1, 0), velocity }); 
  let o = null, t = 0, splash = 0; return { name: 'veil', update(dt) {
    if (!o) { if ((t -= dt) > 0) return; t = 1; o = scene.getObjectByName('spring veil'); if (!o) return; const c = ctx.coolRoom; o.geometry = geo; o.material = m; o.renderOrder = 899; o.onBeforeRender = W.copy.hook; o.userData.mirror = false; if (c) { o.updateWorldMatrix(true, false); drop.value = Math.max(1, o.matrixWorld.elements[13] - c.floor - .03); } }
    if (!o.visible || (splash -= dt) > 0) return; splash = .09; const e = o.matrixWorld.elements, x = W.near(e[12], u.eye.value.x), z = W.near(e[14], u.eye.value.z); if (Math.hypot(x - u.eye.value.x, z - u.eye.value.z) > 9) return;
    const s = (Math.random() - .5) * WIDE * .9, r = .56 * Math.sqrt(2 * drop.value / G) + .05; W.drops?.burst(x + e[0] * s + e[8] * r, e[13] - drop.value + .02, z + e[2] * s + e[10] * r, 2, { power: .7, r: .03, size: .0026 }); } };
}

// material.js - one material for everything a person wears: linen, wool, leather, skin, the dark in a hood, tea in a glass. One shader, one pipeline, whoever it is.
// Points come from a storage buffer: three rows per bone, then the points of the cloth. Cloth is drawn as a smooth surface ( uniform cubic B-spline ) through its coarse grid, so the few hundred points the processor moves
// become soft folds. The place it had in the last frame is worked out the same way, so motion vectors are exact.
import { CompressedArrayTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardNodeMaterial, NoColorSpace, PhysicalLightingModel, RED_GREEN_RGTC2_Format, RepeatWrapping, UnsignedByteType, Vector4, DoubleSide } from 'three/webgpu';
import { Fn, If, frameId, interleavedGradientNoise, screenCoordinate, abs, attribute, cross, dFdx, dFdy, diffuseColor, dot, faceDirection, float, floor, fract, fwidth, inverseSqrt, max, mix, normalView, normalize, positionPrevious, positionViewDirection, positionWorld, pow, saturate, select, smoothstep, storage, texture, transformNormalToView, uint, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { u } from '../core/uniforms.js'; import { CLOTH } from './outfits.js';
const dec = new TextDecoder(), perObject = (name) => uniform(new Vector4()).onObjectUpdate(({ object }, self) => object.userData[name] ?? self.value);
export function readWeave(buf) {
  const n = new DataView(buf).getUint32(0, true), h = JSON.parse(dec.decode(new Uint8Array(buf, 4, n))), o = 4 + n;
  const make = (list, name) => { const t = new CompressedArrayTexture(list.map((m) => ({ width: m.w, height: m.w, data: new Uint8Array(buf, o + m.at, m.len) })), h.n, h.n, h.layers, RED_GREEN_RGTC2_Format, UnsignedByteType); t.colorSpace = NoColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4; t.generateMipmaps = false; t.name = name; t.needsUpdate = true; t.onUpdate = () => { t.onUpdate = null; for (const m of t.mipmaps) m.data = null; }; return t; };
  return { normal: make(h.n_, 'people weave'), tone: make(h.t_, 'people tone'), size: h.size };
}
// daylight on cloth: a soft edge between light and shade, a rim of fibres that catch the sun, and light that comes through where the cloth is thin
class ClothLight extends PhysicalLightingModel {
  constructor(o) { super(); this.o = o; }
  direct(input, builder) {
    super.direct(input, builder); const { lightDirection, lightColor, reflectedLight } = input, { fuzz, thin, soft } = this.o, ndl = dot(normalView, lightDirection).toVar(), ndv = saturate(dot(normalView, positionViewDirection)), a = diffuseColor.rgb, toward = saturate(dot(positionViewDirection.negate(), lightDirection));
    const wrap = saturate(ndl.add(.32).div(1.74)).sub(saturate(ndl).mul(.76)).max(0).mul(soft), rim = pow(ndv.oneMinus(), 3.5).mul(saturate(ndl.mul(.6).add(.55))).add(pow(ndv.oneMinus(), 2.5).mul(toward.mul(toward)).mul(3.2)).mul(fuzz), back = saturate(ndl.negate()).mul(.55).add(pow(toward, 6).mul(.8).mul(saturate(ndl.negate().add(.3)))).mul(thin);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(a.mul(wrap.add(back.mul(a.add(.35)))).add(a.mul(.7).add(.012).mul(rim))).div(Math.PI));
  }
}
/** S: storage node of vec4 rows */
export function createMaterial(S, weave) {
  const m = new MeshStandardNodeMaterial({ metalness: 0, roughness: .9, side: DoubleSide }); m.name = 'people';
  const where = perObject('where'), dress = perObject('dress'), slots = [0, 1, 2, 3].map((i) => perObject('c' + i)), skin = perObject('skin'), lips = perObject('lips'), bi = attribute('bi', 'uvec4'), bw = attribute('bw', 'vec4'), tag = attribute('tag', 'uvec4'), nor = attribute('normal', 'vec4'), grid = attribute('position', 'vec3');
  const vN = varying(vec3(0, 1, 0), 'vPeopleN'), vP = varying(vec3(0), 'vPeopleP'), vS = varying(vec4(0), 'vPeopleS'), vC = varying(vec4(0), 'vPeopleC'), isCloth = bi.w.equal(uint(255));
  const w4 = (t) => { const s = t.oneMinus(), t2 = t.mul(t), t3 = t2.mul(t); return [s.mul(s).mul(s).div(6), t3.mul(3).sub(t2.mul(6)).add(4).div(6), t3.mul(-3).add(t2.mul(3)).add(t.mul(3)).add(1).div(6), t3.div(6)]; }, d4 = (t) => { const s = t.oneMinus(), t2 = t.mul(t); return [s.mul(s).mul(-.5), t2.mul(3).sub(t.mul(4)).mul(.5), t2.mul(-3).add(t.mul(2)).add(1).mul(.5), t2.mul(.5)]; };
  m.positionNode = Fn((b) => {
    const prev = b.needsPreviousData(), out = vec3(0).toVar(), old = vec3(0).toVar(), n = vec3(0).toVar(), more = vec4(0, 0, 0, .25).toVar(), cur = uint(where.x), was = uint(where.y);
    // which colour: four slots of the outfit, or what never changes
    const s = tag.x, k = (i) => s.equal(uint(i)), fixed = select(k(4), vec3(.080, .040, .021), select(k(5), skin.rgb, select(k(6), vec3(.012, .011, .010), vec3(.30, .20, .085)))); const col = select(k(0), slots[0].rgb, select(k(1), slots[1].rgb, select(k(2), slots[2].rgb, select(k(3), slots[3].rgb, fixed))));
    If(isCloth, () => {
      const base = bi.x.add(bi.y.mul(uint(256))), W = bi.z, ci = floor(grid.xy).toVar(), f = grid.xy.sub(ci).toVar(), wu = w4(f.x).map((x) => x.toVar()), wv = w4(f.y).map((x) => x.toVar()), du = d4(f.x).map((x) => x.toVar()), dv = d4(f.y).map((x) => x.toVar()), at = base.add(uint(ci.y).mul(W)).add(uint(ci.x)).toVar();
      const P = vec4(0).toVar(), A = vec3(0).toVar(), B = vec3(0).toVar(), O = vec3(0).toVar(), OA = vec3(0).toVar(), OB = vec3(0).toVar();
      for (let j = 0; j < 4; j++) { const r = vec4(0).toVar(), e = vec3(0).toVar(), q = vec3(0).toVar(), qe = vec3(0).toVar(); for (let i = 0; i < 4; i++) { const g = at.add(W.mul(uint(j))).add(uint(i)), c = S.element(cur.add(g)).toVar(); r.addAssign(c.mul(wu[i])); e.addAssign(c.xyz.mul(du[i])); if (prev) { const o = S.element(was.add(g)).xyz.toVar(); q.addAssign(o.mul(wu[i])); qe.addAssign(o.mul(du[i])); } } P.addAssign(r.mul(wv[j])); A.addAssign(e.mul(wv[j])); B.addAssign(r.xyz.mul(dv[j])); if (prev) { O.addAssign(q.mul(wv[j])); OA.addAssign(qe.mul(wv[j])); OB.addAssign(q.mul(dv[j])); } }
      const la = max(A.length(), 1e-4).toVar(), lb = max(B.length(), 1e-4).toVar(), ta = A.div(la), tb = B.div(lb), nn = normalize(cross(B, A).add(vec3(0, 1e-7, 0))).toVar(), ext = bw.w.mul(.10); n.assign(normalize(nn.mul(nor.z).add(ta.mul(nor.x)).add(tb.mul(nor.y)))); out.assign(P.xyz.add(nn.mul(grid.z)).add(tb.mul(ext)));
      if (prev) old.assign(O.add(normalize(cross(OB, OA).add(vec3(0, 1e-7, 0))).mul(grid.z)).add(OB.div(max(OB.length(), 1e-4)).mul(ext)));
      // where threads are pushed together the cloth wrinkles
      more.assign(vec4(saturate(float(1).sub(la.div(max(bw.x.mul(.25), .004)))), saturate(float(1).sub(lb.div(max(bw.y.mul(.25), .004)))), max(P.w, dress.x), bw.z.mul(.25)));
    }).Else(() => {
      // the wrap over the mouth lives with the voice: out with every syllable, drawn in between them, and the chin goes along. lips.x now, lips.y in the last picture
      const mx = grid.x.div(.040), my = grid.y.sub(1.602).div(.021), face = smoothstep(.035, .070, grid.z).mul(select(k(0), float(1), float(0))).toVar(), puff = mx.mul(mx).add(my.mul(my)).negate().exp().mul(face).toVar(), chin = smoothstep(1.600, 1.578, grid.y).mul(smoothstep(1.535, 1.560, grid.y)).mul(face).mul(smoothstep(.075, .030, abs(grid.x))).toVar();
      const speak = (a) => vec3(0, chin.mul(a).mul(-.010), puff.mul(a).mul(.0185)), nr = nor.xyz.add(vec3(mx.div(.040), my.div(.021), 0).mul(puff.mul(lips.x).mul(.0185 * 2))).toVar();
      const p = vec4(grid.add(speak(lips.x)), 1), pOld = vec4(grid.add(speak(lips.y)), 1), r = [vec4(0).toVar(), vec4(0).toVar(), vec4(0).toVar()], q = [vec4(0).toVar(), vec4(0).toVar(), vec4(0).toVar()]; for (const c of ['x', 'y', 'z', 'w']) { const o = bi[c].mul(uint(3)).toVar(); for (let i = 0; i < 3; i++) { r[i].addAssign(S.element(cur.add(o).add(uint(i))).mul(bw[c])); if (prev) q[i].addAssign(S.element(was.add(o).add(uint(i))).mul(bw[c])); } }
      out.assign(vec3(dot(r[0], p), dot(r[1], p), dot(r[2], p))); n.assign(vec3(dot(r[0].xyz, nr), dot(r[1].xyz, nr), dot(r[2].xyz, nr))); if (prev) old.assign(vec3(dot(q[0], pOld), dot(q[1], pOld), dot(q[2], pOld))); more.assign(vec4(0, 0, max(dress.x, smoothstep(skin.w.add(.03), skin.w.sub(.05), out.y.sub(where.z)).mul(skin.w.greaterThan(.01).select(float(1), float(0)))), .25));
    });
    vN.assign(n); vP.assign(out); vS.assign(more); vC.assign(vec4(col, select(isCloth, float(1), float(0)))); const org = vec3(dress.y, where.w, dress.z); if (prev) positionPrevious.assign(old.add(vec3(dress.y, where.w, dress.z))); return out.add(org);
  })();
  // ---------------------------------------------------------------- the surface
  const at = varying(attribute('uv', 'vec2')), tg = varying(vec4(tag), 'vPeopleT'), sky = varying(nor.w), kind = floor(tg.y.add(.5)).toVar('kind'), is = (k) => abs(kind.sub(k)).lessThan(.5), wet = vS.z, feet = vP.y.sub(where.z);          // feet: metres above the ground this person stands on
  const T = (tex, uvN, layer) => texture(tex, uvN).depth(layer).bias(u.mipBias), sized = (l, k = 1) => at.div(weave.size[l] * k);
  const layer = select(is(CLOTH.wool), 1, select(is(CLOTH.stripe), 1, select(is(CLOTH.leather).or(is(CLOTH.sole)).or(is(CLOTH.skin)), 2, select(is(CLOTH.check), 5, 0)))).toVar(), scale = select(is(CLOTH.wool).or(is(CLOTH.stripe)), 1 / weave.size[1], select(is(CLOTH.leather).or(is(CLOTH.sole)), 1 / weave.size[2], select(is(CLOTH.skin), 1 / .05, select(is(CLOTH.check), 1 / weave.size[5], 1 / weave.size[0]))));
  const threads = at.mul(scale), wn = T(weave.normal, threads, layer).rg.mul(2).sub(1).toVar(), wt = T(weave.tone, threads, layer).rg.toVar(), crumpleN = T(weave.normal, sized(3), 3).rg.mul(2).sub(1).toVar(), crumpleT = T(weave.tone, sized(3), 3).rg.toVar(), foldN = T(weave.normal, vec2(at.x, at.y.mul(.42)).div(weave.size[4]), 4).rg.mul(2).sub(1).toVar();
  const fabric = select(kind.lessThan(3.5), float(1), float(0)).toVar(), leather = select(is(CLOTH.leather).or(is(CLOTH.sole)), float(1), float(0)), rim = vS.w, trim = floor(tg.w.add(.5)), own = vC.w.greaterThan(.5), hemmed = select(own, float(1), float(0));
  const line = (d, c, w) => { const p = fwidth(d).max(1e-5); return saturate(float(w).add(p.mul(.5)).sub(abs(d.sub(c))).div(p)); };                                            // a line of width 2w at distance c, never thinner than its share of a pixel
  const colour = Fn(() => {
    const c = vC.rgb.toVar(), tint = select(own, float(1), tg.z.div(128)), t = select(is(CLOTH.check), float(1), wt.x.mul(2)), dark = vec3(.028, .024, .022);
    const mask = select(is(CLOTH.check), wt.x, float(0)).toVar(), sash = slots[3].rgb;
    // the border of a keffiyeh, the stripes of a djellaba, gold thread along a bisht, the woven ends of sashes
    If(is(CLOTH.check), () => { mask.assign(max(mask, max(line(rim, .012, .0022), max(line(rim, .030, .0045), line(rim, .048, .0022))))); });
    If(is(CLOTH.stripe), () => { const x = fract(at.x.div(.082)).sub(.5).mul(.082), s = max(line(x, 0, .0085), max(line(x, .0175, .0018), line(x, -.0175, .0018))); c.assign(mix(c, mix(vC.rgb.mul(2.1).add(.05), sash, .15), s.mul(.72))); });
    c.assign(mix(c, dark, mask.mul(.93)));
    If(trim.equal(1), () => { const band = smoothstep(.0225, .0215, rim).mul(smoothstep(.0020, .0030, rim)), zig = abs(fract(at.y.add(at.x).div(.012)).sub(.5)).mul(2); c.assign(mix(c, sash.mul(zig.mul(.5).add(.75)), band.mul(.92))); c.assign(mix(c, sash.mul(.8), line(rim, .031, .0012))); });
    If(trim.equal(2).or(trim.equal(3)), () => { const s = max(line(rim, .020, .003), max(line(rim, .034, .0018), line(rim, .046, .006))); c.assign(mix(c, mix(c.mul(.30), vec3(.55, .48, .36), select(trim.equal(3), float(.5), float(0))), s.mul(.75))); });
    If(trim.equal(5), () => { c.assign(mix(c, c.mul(.55).add(sash.mul(.18)), smoothstep(.0085, .0070, rim).mul(.8))); c.assign(mix(c, sash.mul(.6).add(c.mul(.3)), line(rim, .0125, .0016).mul(smoothstep(.2, .5, fract(at.x.add(at.y).div(.011)))).mul(.8))); });
    // threads, stains, sun: nothing is one colour
    const wear = crumpleT.x.mul(2).sub(1); c.mulAssign(t.sub(1).mul(select(leather.greaterThan(.5), float(1.15), float(.85))).add(1)); c.mulAssign(wear.mul(select(is(CLOTH.skin), float(.10), float(.38))).add(1)); c.mulAssign(tint);
    // a hem gets rubbed, dust climbs up from the road
    const worn = smoothstep(.010, 0, rim).mul(hemmed).mul(fabric); c.assign(mix(c, c.mul(1.25).add(.018), worn.mul(crumpleT.y).mul(.7))); const dust = smoothstep(.62, .02, feet.add(wear.mul(.22))).mul(dress.w).mul(max(fabric, leather)); c.assign(mix(c, vec3(.235, .180, .118), dust.mul(select(leather.greaterThan(.5), float(.20), float(.34)))));
    // wet: darker, deeper in colour
    const w = saturate(wet).mul(max(fabric, leather.mul(.5))); c.mulAssign(mix(vec3(1), saturate(c.mul(.9).add(.30)), w));
    // under the surface: the water keeps most of the daylight, the red first. Without this a white turban shines like a lamp down there
    const deep = skin.w.sub(feet).max(0).mul(skin.w.greaterThan(.05).select(float(1), float(0))).toVar(); c.mulAssign(mix(vec3(1), vec3(.42, .52, .50), smoothstep(0, .12, deep)).mul(deep.mul(vec3(-.55, -.24, -.28)).exp())); return select(is(CLOTH.void), vec3(.0006), select(is(CLOTH.glass), select(tg.z.greaterThan(170), vec3(.115, .105, .080), vec3(.200, .062, .008)), max(c, .0015)));
  })().toVar('cloth');
  const dry = select(is(CLOTH.glass), float(.07), select(is(CLOTH.void), float(1), select(is(CLOTH.skin), wt.y.mul(-.10).add(.62), select(leather.greaterThan(.5), wt.x.mul(-.45).add(.78), float(.93))))), gold = select(trim.equal(1).and(rim.lessThan(.0225)), float(1), float(0));
  m.colorNode = colour; m.roughnessNode = mix(mix(dry, float(.46), gold), float(.40), saturate(wet).mul(max(fabric, leather)).mul(.85)); m.metalnessNode = select(is(CLOTH.void), float(1), select(tg.x.greaterThan(6.5), float(.75), gold.mul(.35)));
  m.aoNode = sky.mul(select(faceDirection.lessThan(0), float(.42), float(1))).mul(crumpleT.y.mul(.35).add(.75).min(1)).mul(select(is(CLOTH.void), float(.05), float(1)));
  m.normalNode = Fn(() => {
    const N = normalize(vN).mul(faceDirection).toVar(), q0 = dFdx(vP).toVar(), q1 = dFdy(vP).toVar(), a = dFdx(at).toVar(), b = dFdy(at).toVar(), p1 = cross(q1, N).toVar(), p0 = cross(N, q0).toVar(), X = p1.mul(a.x).add(p0.mul(b.x)).toVar(), Y = p1.mul(a.y).add(p0.mul(b.y)).toVar(), sc = inverseSqrt(max(max(dot(X, X), dot(Y, Y)), 1e-20));
    // small folds: where threads are pushed together, near the belt, and a little everywhere
    const g = select(own, tg.z.div(255), float(.25)), k1 = vS.x.mul(2.6).add(g.mul(.7)).add(select(own, float(.14), float(0))).min(2.2).mul(fabric), k2 = vS.y.mul(2.6).add(select(is(CLOTH.wool).or(is(CLOTH.stripe)), float(.22), float(.65))).min(2.2).mul(max(fabric, leather.mul(.5))).mul(saturate(wet).mul(-.4).add(1));
    const d = wn.mul(select(is(CLOTH.skin), float(.25), float(1))).add(crumpleN.mul(k2)).add(foldN.mul(k1)).toVar(); d.mulAssign(select(is(CLOTH.glass).or(is(CLOTH.void)), float(0), float(1))); return normalize(transformNormalToView(normalize(X.mul(d.x.mul(sc)).add(Y.mul(d.y.mul(sc))).add(N))));
  })();
  // thin cloth asks for its light a hand's breadth nearer to the sun, else it would stand in its own shade when the sun is behind it
  const thin = select(is(CLOTH.check), float(.55), select(is(CLOTH.linen), float(.34), float(.05))).mul(hemmed).mul(saturate(wet).mul(-.5).add(1)); m.receivedShadowPositionNode = positionWorld.add(u.sunDir.mul(fabric.mul(saturate(dot(normalize(vN).mul(faceDirection), u.sunDir).negate().mul(4))).mul(.045)).add(u.sunDir.mul(slots[0].w.sub(1))));       // your own arm is drawn where your head is: it must not stand in the shade of your own turban
  m.setupLightingModel = () => new ClothLight({ fuzz: select(is(CLOTH.wool).or(is(CLOTH.stripe)), float(1.0), fabric.mul(.45)).mul(saturate(wet).oneMinus()), thin, soft: fabric });
  // somebody comes or goes: single points of the picture, another pattern in every one, so the eye sees a soft change
  // whoever carries a coin home has gold about them: a rim of light on the cloth ( lips.w = how much, src/quest )
  { const edge = normalView.dot(positionViewDirection).abs().oneMinus().clamp(0, 1).pow(3.4); m.emissiveNode = vec3(1, .60, .15).mul(edge.mul(2.3).add(.022)).mul(lips.w.max(0)).mul(u.time.mul(2.3).sin().mul(.10).add(1)); }
  { const n = interleavedGradientNoise(screenCoordinate.xy.add(float(frameId.mod(64)).mul(5.588238))), z = lips.z; m.maskNode = z.greaterThanEqual(0).select(n.greaterThanEqual(z), n.lessThan(z.add(1))); }
  return m;
}

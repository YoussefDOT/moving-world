// view.js - draws one player's hands from a Pose: skin, sleeves. Knows nothing about cameras, so it can draw another player just as well.
//   const v = await HandsView.create(ctx); v.set(i, shown 0..1, wrist, palm, angles, elbow); positions in the space of v.root
import { Bone, BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh, MeshSSSNodeMaterial, MeshStandardNodeMaterial, Quaternion, Skeleton, SkinnedMesh, Sphere, Vector3, Vector4 } from 'three/webgpu';
import { Fn, attribute, bumpMap, clamp, context, cross, dFdx, dFdy, dot, exp, faceDirection, float, highpModelNormalViewMatrix, highpModelViewMatrix, inverseSqrt, max, mix, mx_noise_float, normalView, normalize, positionGeometry, positionView, positionViewDirection, positionWorld, pow, sin, smoothstep, sqrt, texture, uniform, uv, varying, vec2, vec3 } from 'three/tsl';
import { u } from '../core/uniforms.js'; import { shapeHand } from './solve.js';
// MediaPipe order of 21 points in the 25 joints of the file
const PTS = [0, 1, 2, 3, 4, 6, 7, 8, 9, 11, 12, 13, 14, 16, 17, 18, 19, 21, 22, 23, 24], T = { Float32Array, Uint16Array };
// skin from very light to very dark, linear light. The slider in the settings runs along it
const TONES = ['#f3d3bd', '#e8bd9f', '#d6a17f', '#bd8460', '#99643f', '#744628', '#4a2b1a'].map((c) => new Color(c));
export const skinAt = (t, out = new Color()) => { const x = Math.min(1, Math.max(0, t)) * (TONES.length - 1), i = Math.min(TONES.length - 2, x | 0); return out.copy(TONES[i]).lerp(TONES[i + 1], x - i); };
export const SLEEVES = { linen: '#a99f88', wool: '#46505a', rust: '#7d4a32', moss: '#4c563b' };
async function load(assets) {
  const [b, ...skin] = await Promise.all([assets.bin('/world/track/hand.bin'), ...['hand_a', 'hand_n', 'hand_r'].map((n) => assets.tex(n, { wrap: false }))]), n = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), arr = (k) => { const a = h.arrays[k], C = T[a.type]; return new C(b.slice(4 + n + a.at, 4 + n + a.at + a.n * C.BYTES_PER_ELEMENT)); }, J = h.joints.map((p) => new Vector3(...p));
  const make = (s) => { const g = new BufferGeometry(), pos = arr('position'), nor = arr('normal'), idx = arr('index'); if (s < 0) { for (let i = 0; i < pos.length; i += 3) { pos[i] *= -1; nor[i] *= -1; } for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; } } g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(nor, 3)); g.setAttribute('skinIndex', new BufferAttribute(arr('skinIndex'), 4)); g.setAttribute('skinWeight', new BufferAttribute(arr('skinWeight'), 4)); g.setAttribute('uv', new BufferAttribute(arr('uv'), 2)); g.setAttribute('mark', new BufferAttribute(arr('mark'), 2)); g.setIndex(new BufferAttribute(idx, 1)); g.boundingSphere = new Sphere(new Vector3(), 1); return g; };
  return { J, make, skin };
}
// a sleeve: a soft tube from the wrist towards the elbow with a turned-up cuff and a few slow folds
function sleeve(s) { const A = 56, R = 64, pos = [], nor = [], uvs = [], idx = []; const prof = (t) => { const z = .050 + t * .46, cuff = 1 - Math.min(1, Math.max(0, (z - .082) / .004)); return [z, .0372 + .013 * t + .0026 * cuff, .0318 + .015 * t + .0025 * cuff]; };
  for (let i = 0; i <= R; i++) { const lip = i < 3, t = lip ? 0 : ((i - 3) / (R - 3)) ** 1.45; let [z, a, b] = prof(t); if (lip) { a -= .0045 - .0015 * i; b -= .0045 - .0015 * i; z += i ? (2 - i) * .001 : .022; } for (let j = 0; j <= A; j++) { const w = j / A * Math.PI * 2, f = Math.min(1, Math.max(0, (z - .09) * 14)), fold = f * (.0022 * Math.sin(z * 150 + 1.7 * Math.sin(w * 2 + s) + 3 * Math.sin(z * 34)) * (.5 + .5 * Math.sin(w + 1)) + .0024 * Math.sin(w * 3 + z * 44 * s)); pos.push(Math.cos(w) * (a + fold), Math.sin(w) * (b + fold) - .002 - t * .006, z); uvs.push(j / A, z); } }
  for (let i = 0; i < R; i++) for (let j = 0; j < A; j++) { const o = i * (A + 1) + j, p = o + A + 1; idx.push(o, o + 1, p, p, o + 1, p + 1); } const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2)); g.setIndex(idx); g.computeVertexNormals(); void nor;
  const n = g.attributes.normal; for (let i = 0; i <= R; i++) { const a = i * (A + 1), b = a + A, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; for (const q of [a, b]) n.setXYZ(q, x / l, y / l, z / l); } g.boundingSphere = new Sphere(new Vector3(), 1); return g; }
const Q = new Quaternion(), QA = new Quaternion(), QB = new Quaternion(), QC = new Quaternion(), V = new Vector3(), VA = new Vector3(), VB = new Vector3(), ONE = new Vector3(1, 1, 1), AX = new Vector3(1, 0, 0), AY = new Vector3(0, 1, 0), flip = (q, s) => { if (s < 0) { q.y = -q.y; q.z = -q.z; } return q; };
const dir = (a, s, o) => o.set(-Math.sin(s), -Math.sin(a) * Math.cos(s), -Math.cos(a) * Math.cos(s));                     // the same two angles as in solve.js
export class HandsView {
  static async create(ctx) { return new HandsView(ctx, await load(ctx.assets)); }
  constructor(ctx, { J, make, skin }) {
    this.maps = skin;
    this.J = J; this.root = new Group(); this.root.name = 'hands'; this.skin = uniform(skinAt(.3)); this.cloth = uniform(new Color(SLEEVES.linen)); this.wet = uniform(new Vector4(0, 0, 0, 0)); this.lamp = 1; this.sides = [];
    // how the resting hand of the file reads in our own angles
    const pts = new Float32Array(63); PTS.forEach((j, i) => J[j].toArray(pts, i * 3)); this.rest = new Float32Array(22); shapeHand(1, [], this.rest, pts);
    const sharp = context({ modelViewMatrix: highpModelViewMatrix, modelNormalViewMatrix: highpModelNormalViewMatrix });     // near the camera and 2 km from the origin: single precision would tremble
    for (const s of [-1, 1]) {
      const m = new MeshSSSNodeMaterial({ roughness: .5, metalness: 0 }); this.dress(m, s); m.contextNode = sharp; const bones = Array.from({ length: 26 }, () => { const b = new Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; }), home = this.home(s), inv = home.map((p) => new Matrix4().makeTranslation(-p.x, -p.y, -p.z));
      const mesh = new SkinnedMesh(make(s), m); mesh.name = 'hand ' + (s < 0 ? 'left' : 'right'); mesh.bindMode = 'detached'; mesh.bind(new Skeleton(bones, inv), new Matrix4()); mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.userData.mirror = false;
      const c = new MeshStandardNodeMaterial({ roughness: .92, metalness: 0 }); this.weave(c); c.contextNode = sharp; const arm = new Mesh(sleeve(s), c); arm.name = 'sleeve'; arm.matrixAutoUpdate = false; arm.frustumCulled = false; arm.receiveShadow = true; arm.castShadow = false; arm.userData.mirror = false; const g = new Group(); g.add(mesh, arm); g.visible = false; this.root.add(g);
      this.sides.push({ s, g, mesh, arm, bones, home, at: Array.from({ length: 26 }, () => new Vector3()), rot: Array.from({ length: 26 }, () => new Quaternion()), tips: Array.from({ length: 5 }, () => new Vector3()), palm: new Vector3() });
    }
  }
  home(s) { const o = this.J.map((p) => new Vector3(p.x * s, p.y, p.z)); o.push(new Vector3()); return o; }
  dress(m, s) {
    // your own shadow figure holds its arms where these hands are: look for the sun a little nearer to it, so the hand does not lie in the shadow of itself
    m.receivedShadowPositionNode = positionWorld.add(u.sunDir.mul(.30));
    // the skin is painted by tools/track/hand.mjs: colour as a share of the chosen tone, relief ( furrows, folds, veins, nails ), roughness. Below a quarter of roughness it is a nail
    const [ta, tn, tr] = this.maps, at = uv(), mark = varying(attribute('mark', 'vec2')), wet = s < 0 ? this.wet.x : this.wet.y, share = texture(ta, at).bias(u.mipBias).rgb.mul(2).toVar('handShare'), ra = texture(tr, at).bias(u.mipBias).rg.toVar('handRough'), nail = smoothstep(.29, .22, ra.x).toVar('handNail'), dark = smoothstep(.45, .08, dot(vec3(this.skin), vec3(.33))).toVar();
    m.colorNode = Fn(() => {
      // the darker the skin, the paler its palm looks beside it; and blood shows less
      const c = vec3(this.skin).mul(mix(share, mix(vec3(dot(share, vec3(.33))), share, .75), dark)).toVar(); c.assign(mix(c, vec3(.62, .40, .30).mul(c.add(.35)), mark.y.mul(dark).mul(.6))); c.assign(mix(c, vec3(.74, .53, .46).mul(share), nail.mul(dark.mul(.25).add(.40)))); return c.mul(wet.mul(.22).oneMinus()); })();
    m.roughnessNode = mix(ra.x, float(.12), wet.mul(.85)); m.specularIntensityNode = mix(ra.y.mul(.80), float(1), nail);
    m.normalNode = Fn(() => { const g = texture(tn, at).bias(u.mipBias).rg.mul(2).sub(1).toVar(), k = float(1.15).sub(wet.mul(.5)), nx = g.x.mul(k), ny = g.y.negate().mul(k), nz = sqrt(max(0, float(1).sub(dot(g, g)))), N = normalView.toVar(), q0 = dFdx(positionView).toVar(), q1 = dFdy(positionView).toVar(), a = dFdx(at).toVar(), b = dFdy(at).toVar(), p1 = cross(q1, N).toVar(), p0 = cross(N, q0).toVar(), T = p1.mul(a.x).add(p0.mul(b.x)).toVar(), B = p1.mul(a.y).add(p0.mul(b.y)).toVar(), sc = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-20)).mul(faceDirection); return normalize(T.mul(nx.mul(sc)).add(B.mul(ny.mul(sc))).add(N.mul(nz))); })();
    // blood under the skin: the edge towards the light glows, and a hand held against the sun turns red between the fingers
    const graze = dot(normalView, positionViewDirection).abs().oneMinus(), thin = pow(graze, float(1.6)).mul(.85).add(mark.x.mul(.10)).add(.035); m.thicknessColorNode = vec3(this.skin).mul(vec3(1.0, .28, .16)).mul(share).mul(thin).mul(nail.mul(.6).oneMinus()); m.thicknessDistortionNode = float(.35); m.thicknessAmbientNode = float(.05); m.thicknessAttenuationNode = float(.42); m.thicknessPowerNode = float(3.2); m.thicknessScaleNode = float(1.5);
  }
  weave(c) { const q = uv(), x = q.x.mul(6.2832 * 30), y = q.y.mul(2100), th = sin(x).mul(sin(y)), n = mx_noise_float(positionGeometry.mul(60)), grain = mx_noise_float(vec3(q.x.mul(160), q.y.mul(1400), 0)); c.receivedShadowPositionNode = positionWorld.add(u.sunDir.mul(.30)); const seam = exp(q.y.sub(.0785).div(.0011).pow(2).negate()).add(exp(q.y.sub(.0545).div(.0011).pow(2).negate())); c.colorNode = vec3(this.cloth).mul(th.mul(.07).add(n.mul(.10)).add(grain.mul(.10)).add(1)).mul(seam.mul(.28).oneMinus()); c.normalNode = bumpMap(th.mul(.00012).add(grain.mul(.00012)).sub(seam.mul(.0006)), float(1)); }
  /** i 0 left, 1 right. wrist Vector3, palm Quaternion, a = 22 angles, elbow = Vector3 pointing from the wrist to the elbow. All in the space of root. */
  set(i, shown, wrist, palm, a, elbow) {
    const S = this.sides[i], { s, bones, home, at, rot } = S, r = this.rest; S.g.visible = shown > .002; if (!S.g.visible) return S;
    for (const k of [0, 5, 10, 15, 20]) { rot[k].copy(palm); at[k].copy(V.copy(home[k]).applyQuaternion(palm)).add(wrist); }
    const hinge = (o, x, y) => o.setFromAxisAngle(AX, -x).multiply(QC.setFromAxisAngle(AY, y));
    for (let f = 0; f < 4; f++) { const m = 6 + f * 5, k = f * 4; at[m].copy(V.copy(home[m]).applyQuaternion(palm)).add(wrist);
      hinge(QA, a[k], a[k + 1]); hinge(QB, r[k], r[k + 1]); for (let j = 0; j < 3; j++) { if (j) { QA.multiply(QC.setFromAxisAngle(AX, -a[k + 1 + j])); QB.multiply(QC.setFromAxisAngle(AX, -r[k + 1 + j])); } rot[m + j].copy(palm).multiply(flip(Q.copy(QA).multiply(QC.copy(QB).invert()), s)); at[m + j + 1].copy(V.copy(home[m + j + 1]).sub(home[m + j]).applyQuaternion(rot[m + j])).add(at[m + j]); } rot[m + 3].copy(rot[m + 2]); S.tips[f + 1].copy(V.set(0, 0, -.008).applyQuaternion(rot[m + 3])).add(at[m + 3]); }
    // thumb: each bone swings from where it rests to where it points
    QA.identity(); at[1].copy(V.copy(home[1]).applyQuaternion(palm)).add(wrist); for (let j = 0; j < 3; j++) { dir(r[16 + j * 2], r[17 + j * 2], VA).applyQuaternion(QA); dir(a[16 + j * 2], a[17 + j * 2], VB); QA.premultiply(QB.setFromUnitVectors(VA, VB)); rot[1 + j].copy(palm).multiply(flip(Q.copy(QA), s)); at[2 + j].copy(V.copy(home[2 + j]).sub(home[1 + j]).applyQuaternion(rot[1 + j])).add(at[1 + j]); } rot[4].copy(rot[3]); S.tips[0].copy(at[4]);
    // forearm: keeps the turn of the hand, points at the elbow
    VA.set(0, 0, 1).applyQuaternion(palm); rot[25].copy(QB.setFromUnitVectors(VA, VB.copy(elbow).normalize())).multiply(palm); at[25].copy(wrist); S.palm.copy(V.set(-.004 * s, -.012, -.055).applyQuaternion(palm)).add(wrist);
    for (let k = 0; k < 26; k++) bones[k].matrixWorld.compose(at[k], rot[k], ONE); S.arm.matrix.compose(wrist, rot[25], ONE); S.arm.matrixWorldNeedsUpdate = true; return S;
  }
  dispose() { this.root.removeFromParent(); for (const S of this.sides) { S.mesh.geometry.dispose(); S.mesh.material.dispose(); S.arm.geometry.dispose(); S.arm.material.dispose(); } }
}

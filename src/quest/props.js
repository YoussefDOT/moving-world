// props.js - what the coin hunt is made of: sawn wood, logs, stone, iron ( the same scans and the same material as every old building, src/places/kit-stone.js ), and a few things of its own: cloth, clay, rope, water, gold.
//   const P = await getProps( ctx );   const m = P.make( ( W ) => { W.timber( .. ); W.log( .. ); } );   a Mesh, authored round 0,0,0. All of them share one material, so nothing has to be prepared when they appear
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, LatheGeometry, LinearMipmapLinearFilter, Mesh, MeshStandardNodeMaterial, NoColorSpace, PlaneGeometry, TorusGeometry, Vector2, Vector3 } from 'three/webgpu';
import { Fn, attribute, cameraViewMatrix, clamp as tclamp, float, max, mix, mx_noise_float, normalize, normalView, positionGeometry, positionLocal, positionPrevious, positionView, positionWorld, smoothstep, step, texture, uniform, uv, vec2, vec3, dFdx, dFdy, cross, dot } from 'three/tsl';
import { getKit, toGeometry, Writer, LAYER } from '../places/kit-stone.js'; import { u } from '../core/uniforms.js'; import { VIGNETTES } from '../map/vignettes.js'; import { PLACES } from '../map/places.js'; import { MARKS } from './data.js';
export { LAYER };
const { PI, sin, cos, min, hypot, floor } = Math, TAU = PI * 2;

// ---------------------------------------------------------------- drawings with a brush: the emblems of the landmarks, and the six plain pictures for boards and dials ( no living beings )
const L = (...p) => ({ p }), W_ = (w, o) => Object.assign(o, { w }), O = (x, y, r, a = 0, b = 360, n = 28) => ({ p: Array.from({ length: n + 1 }, (_, i) => { const t = (a + (b - a) * i / n) * PI / 180; return [x + cos(t) * r, y - sin(t) * r]; }) });
export const SIGNS = {
  sun: () => [W_(5, O(0, 0, 15)), ...Array.from({ length: 8 }, (_, i) => { const a = i * PI / 4; return W_(5, L([cos(a) * 23, sin(a) * 23], [cos(a) * 36, sin(a) * 36])); })],
  leaf: () => [W_(5, Object.assign(L([0, 36], [0, 26], [-22, 8], [-20, -14], [0, -36], [20, -14], [22, 8], [0, 26]), { curve: 1 })), W_(4, L([0, 34], [0, -22])), W_(3.4, L([0, 10], [-12, -2])), W_(3.4, L([0, 10], [12, -2])), W_(3.4, L([0, -4], [-10, -14])), W_(3.4, L([0, -4], [10, -14]))],
  wave: () => [-16, 2, 20].map((y) => W_(5, Object.assign(L([-36, y + 5], [-24, y - 7], [-12, y + 5], [0, y - 7], [12, y + 5], [24, y - 7], [36, y + 5]), { curve: 2 }))),
  hill: () => [W_(5.4, L([-38, 28], [-10, -22], [8, 8], [18, -8], [38, 28], [-38, 28])), W_(4, L([-18, -8], [-10, -2], [-3, -10]))],
  house: () => [W_(5.4, L([-24, 30], [-24, -2], [0, -30], [24, -2], [24, 30], [-24, 30])), W_(4.4, L([-6, 30], [-6, 10], [6, 10], [6, 30]))],
  key: () => [W_(5.4, O(0, -20, 13)), W_(5.4, L([0, -7], [0, 34])), W_(5, L([0, 32], [14, 32])), W_(5, L([0, 20], [11, 20]))],
};
export const SIGN = Object.keys(SIGNS);
// on a coin two trees over a line would look like a face: the Sunken Mirror gets its pond
const oval = (x, y, rx, ry, a = 0, b = 360) => ({ p: Array.from({ length: 37 }, (_, i) => { const t = (a + (b - a) * i / 36) * PI / 180; return [x + cos(t) * rx, y - sin(t) * ry]; }) });
const COIN_ART = { mirror: () => [W_(4.6, oval(0, 0, 50, 31)), ...[-13, 1, 15].map((y, i) => W_(3.4, Object.assign(L([-34 + i * 3, y + 3], [-22, y - 4], [-11, y + 3], [0, y - 4], [11, y + 3], [22, y - 4], [34 - i * 3, y + 3]), { curve: 2 })))] };
const soften = (p, n) => { for (let k = 0; k < n; k++) { const o = [p[0]]; for (let i = 0; i < p.length - 1; i++) { const [a, b] = p[i], [c, d] = p[i + 1]; o.push([a * .75 + c * .25, b * .75 + d * .25], [a * .25 + c * .75, b * .25 + d * .75]); } o.push(p[p.length - 1]); p = o; } return p; };
/** strokes round x, y, k = size. fill = what hides what is behind */
export function stroke(g, list, x, y, k, { ink = '#fff', fill = null, wide = 1 } = {}) {
  g.lineCap = g.lineJoin = 'round'; for (const s of list) { const p = soften(s.p ?? s.fill, s.curve ?? 0); g.beginPath(); p.forEach(([a, b], i) => (i ? g.lineTo(x + a * k, y + b * k) : g.moveTo(x + a * k, y + b * k))); if (s.close) g.closePath(); if (s.fill) { if (fill) { g.fillStyle = fill; g.fill(); } continue; } g.strokeStyle = ink; g.lineWidth = (s.w ?? 2.6) * k * wide; g.stroke(); }
}
const canvasTex = (c, { srgb = false } = {}) => { const t = new CanvasTexture(c); t.colorSpace = srgb ? 'srgb' : NoColorSpace; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 8; return t; };
// the coins: twelve faces beside each other, white = raised. A rim, a ring of beads, the landmark, four letters less than its name would need: no writing at all
const S = 512, COLS = 4; function coinSheet() {
  const c = document.createElement('canvas'); c.width = S * COLS; c.height = S * 3; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#404040'; g.fillRect(0, 0, c.width, c.height);
  MARKS.forEach((m, i) => { const x = (i % COLS + .5) * S, y = (floor(i / COLS) + .5) * S, draw = PLACES.find((p) => p.id === m.id).draw; g.strokeStyle = '#fff'; g.lineWidth = 26; g.beginPath(); g.arc(x, y, 238, 0, TAU); g.stroke(); g.fillStyle = '#d8d8d8'; for (let k = 0; k < 48; k++) { const a = k / 48 * TAU; g.beginPath(); g.arc(x + cos(a) * 208, y + sin(a) * 208, 6.5, 0, TAU); g.fill(); } g.strokeStyle = '#8a8a8a'; g.lineWidth = 5; g.beginPath(); g.arc(x, y, 188, 0, TAU); g.stroke();
    g.save(); g.beginPath(); g.arc(x, y, 182, 0, TAU); g.clip(); stroke(g, (COIN_ART[m.id] ?? VIGNETTES[draw])(), x, y - 4, 3.1, { ink: '#f4f4f4', fill: '#404040', wide: 1.35 }); g.restore(); });
  // a stamp is soft at its edges: a small blur makes slopes for the light
  const b = document.createElement('canvas'); b.width = c.width; b.height = c.height; const h = b.getContext('2d'); h.filter = 'blur(2.2px)'; h.drawImage(c, 0, 0); return canvasTex(b);
}
function signSheet() { const n = SIGN.length, c = document.createElement('canvas'); c.width = 256 * n; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, 256); SIGN.forEach((k, i) => stroke(g, SIGNS[k](), (i + .5) * 256, 128, 2.7)); return canvasTex(c); }

// ---------------------------------------------------------------- materials
const relief = (T, st, k) => { const e = 1 / 900, at = (o) => texture(T, st.add(o)).r, dx = at(vec2(e, 0)).sub(at(vec2(-e, 0))), dy = at(vec2(0, e)).sub(at(vec2(0, -e))); return vec2(dx, dy).mul(k); };
// a normal from a slope in the picture, without tangents
const tilt = (st, d) => { const p1 = dFdx(positionView), p2 = dFdy(positionView), t1 = dFdx(st), t2 = dFdy(st), N = normalize(normalView), a = cross(p2, N), b = cross(N, p1), T = a.mul(t1.x).add(b.mul(t2.x)), B = a.mul(t1.y).add(b.mul(t2.y)), s = max(dot(T, T), dot(B, B)).max(1e-12).inverseSqrt(); return normalize(N.sub(T.mul(d.x).add(B.mul(d.y)).mul(s))); };
const skyLight = Fn(([r, base]) => { const V = normalize(positionView), R = V.reflect(normalize(normalView)), up = cameraViewMatrix.mul(vec3(0, 1, 0).toVec4(0)).xyz.dot(R).toVar(); return mix(base.mul(vec3(.20, .17, .11)), base.mul(mix(vec3(.95, .92, .85), vec3(.45, .62, .95), smoothstep(.1, .8, up))), smoothstep(-.12, .16, up)).mul(r); });
export async function getProps(ctx) { return (ctx.questProps ??= build(ctx)); }
async function build(ctx) {
  const kit = await getKit(ctx), mat = kit.skinMat, coinT = coinSheet(), signT = signSheet(), noise = (k) => mx_noise_float(positionGeometry.mul(k));
  // gold that many hands have held: bright on what stands out, dark in the hollows. It has to shine under any sky, so what it mirrors is worked out here
  const gold = new MeshStandardNodeMaterial({ metalness: 1, roughness: .3 }), face = attribute('face', 'float'); { gold.name = 'quest gold'; const st = uv(), h = texture(coinT, st).r, on = face, high = mix(float(.75), smoothstep(.18, .75, h), on), worn = noise(38).mul(.5).add(.5), c = mix(vec3(.30, .145, .022), vec3(1.0, .66, .20), high.mul(.85).add(worn.mul(.15))); gold.colorNode = c; gold.roughnessNode = mix(float(.52), float(.21), high).add(worn.mul(.10)); gold.normalNode = tilt(st, relief(coinT, st, 2.4).mul(on)); const glow = attribute('face', 'float'); void glow; gold.emissiveNode = skyLight(float(1), c).mul(u.skyAmbient.g.mul(.62)); }
  const cloth = {}, flagMat = (hex) => (cloth[hex] ??= (() => { const m = new MeshStandardNodeMaterial({ side: DoubleSide, roughness: .95 }), c = new Color(hex), st = uv(); m.name = 'quest cloth'; const weave = mx_noise_float(vec3(st.mul(vec2(90, 60)), 1)).mul(.10).add(mx_noise_float(vec3(st.mul(vec2(5, 4)), 2)).mul(.14)).add(1); m.colorNode = vec3(c.r, c.g, c.b).mul(weave).mul(mix(float(.72), float(1), smoothstep(0, .12, st.x)));
    // it streams from its pole: stiff at the hem, wild at the end. air = how hard it blows ( set from the wind of the world )
    const wave = (t) => { const x = st.x, a = x.mul(7.5).sub(t.mul(6.2)).add(st.y.mul(1.3)), amp = x.mul(mix(float(.10), float(.17), air)), drop = x.mul(x).mul(mix(float(.62), float(.05), air)); return vec3(x.mul(a.cos().mul(.03)).sub(drop.mul(.55).mul(x)), drop.negate().mul(.9).add(a.sin().mul(.018).mul(x)), a.sin().mul(amp)); };
    m.positionNode = Fn((b) => { if (b.needsPreviousData()) positionPrevious.addAssign(wave(u.timePrev)); return positionLocal.add(wave(u.time)); })(); return m; })()), air = uniform(.5);
  const rope = new MeshStandardNodeMaterial({ roughness: 1 }); { rope.name = 'quest rope'; const s = uv(), tw = s.y.mul(26).add(s.x.mul(3)).fract().sub(.5).abs().mul(2); rope.colorNode = mix(vec3(.13, .085, .045), vec3(.42, .31, .18), tw).mul(noise(14).mul(.25).add(1)); }
  const clay = new MeshStandardNodeMaterial({ roughness: .86 }); { clay.name = 'quest clay'; const n = noise(9), f = noise(46), band = positionGeometry.y.mul(34).sin().mul(.06); clay.colorNode = mix(vec3(.33, .115, .052), vec3(.56, .25, .125), n.mul(.5).add(.5).add(band)).mul(f.mul(.16).add(1)); clay.side = DoubleSide; }
  const paint = (fg, bg) => { const m = new MeshStandardNodeMaterial({ roughness: .8 }), a = texture(signT, uv()).r, chip = smoothstep(.12, .42, mx_noise_float(vec3(uv().mul(vec2(150, 26)), 3)).add(.42)); m.name = 'quest paint'; const grain = mx_noise_float(vec3(uv().mul(vec2(60, 5)), 5)).mul(.14).add(1); m.colorNode = mix(vec3(...bg).mul(grain), vec3(...fg), a.mul(chip)); return m; };
  const boards = paint([.72, .62, .40], [.20, .055, .032]), dials = paint([.10, .045, .02], [.58, .44, .25]);
  // water without see-through: what counts is that it moves and mirrors the sky
  const water = new MeshStandardNodeMaterial({ roughness: .06, metalness: 0 }); { water.name = 'quest water'; const p = positionWorld.xz, t = u.time, r = mx_noise_float(vec3(p.mul(9), t.mul(1.6))).add(mx_noise_float(vec3(p.mul(23), t.mul(2.4))).mul(.4)); water.colorNode = vec3(.012, .030, .030); water.emissiveNode = mix(vec3(.02, .05, .055), u.skyAmbient.mul(vec3(.55, .62, .66)), smoothstep(-.5, .9, r).mul(.55).add(.16)).mul(.8); water.normalNode = cameraViewMatrix.mul(vec3(r.mul(.12), 1, r.mul(-.10)).normalize().toVec4(0)).xyz; }
  const flow = new MeshStandardNodeMaterial({ roughness: .1, side: DoubleSide }); { flow.name = 'quest stream'; const st = uv(), r = mx_noise_float(vec3(st.x.mul(9), st.y.mul(5).sub(u.time.mul(7)), 1)).mul(.5).add(.5); flow.colorNode = vec3(.02, .04, .045); flow.emissiveNode = u.skyAmbient.mul(mix(vec3(.12, .16, .17), vec3(.80, .86, .88), smoothstep(.35, .95, r))).mul(.7); }
  const petal = new MeshStandardNodeMaterial({ roughness: .8, side: DoubleSide }); petal.name = 'quest petal'; { const c = attribute('tint', 'vec3'); petal.colorNode = c; }

  const P = { LAYER, letters: vec3(.035, .020, .012), kit, mat, gold, rope, clay, boards, dials, water, flow, petal, air, flagMat, coinT, signT,
    make(fn, { x = 0, y = 0, z = 0, shadow = true, sky = 1 } = {}) { const W = new Writer({ x, y, z, skin: true, core: false }); W.set({ tone: .5, vary: 0, sky }); fn(W); const m = new Mesh(toGeometry(W.skin), mat); m.name = 'quest'; m.castShadow = shadow; m.receiveShadow = true; m.userData.mirror = false; return m; },
    mesh(g, m, { shadow = true } = {}) { const o = new Mesh(g, m); o.name = 'quest'; o.castShadow = shadow; o.receiveShadow = true; o.userData.mirror = false; return o; },
    rope3(r = .014) { return P.mesh(new CylinderGeometry(r, r, 1, 7, 1, true).translate(0, .5, 0), rope); },
    /** a line from a to b ( Vector3 or [x,y,z] ), stretched each frame */
    pull(m, a, b) { D.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const l = D.length() || 1e-3; m.position.set(a[0], a[1], a[2]); m.scale.set(1, l, 1); m.quaternion.setFromUnitVectors(UP, D.divideScalar(l)); },
    flag(hex, w = .9, h = .5, shape = 'swallow') { const g = new PlaneGeometry(w, h, 18, 4); g.translate(w / 2, 0, 0); const p = g.attributes.position, q = g.attributes.uv; for (let i = 0; i < p.count; i++) { const x = q.getX(i), y = q.getY(i) * 2 - 1; if (shape === 'point') p.setY(i, y * h / 2 * (1 - x * .93)); else if (x > .7) p.setX(i, p.getX(i) - w * .24 * (1 - Math.abs(y)) * (x - .7) / .3); } g.boundingSphere = null; g.computeBoundingSphere(); g.boundingSphere.radius += .5; return P.mesh(g, flagMat(hex)); },
    /** a coin with the face of landmark i on both sides. Lies in its own xy plane, face to +z */
    coin(i, r = .21, t = .026) { const g = coinGeometry(i, r, t); return P.mesh(g, gold); },
    sign(k, size = .3, m = boards) { const g = new PlaneGeometry(size, size), q = g.attributes.uv, n = SIGN.length; for (let i = 0; i < q.count; i++) q.setX(i, (k + q.getX(i)) / n); return P.mesh(g, m, { shadow: false }); },
    disc(r, m = water) { const g = new CylinderGeometry(r, r, .01, 28); return P.mesh(g, m, { shadow: false }); },
    pot(kind = 0, s = 1) { const pr = [[[0, 0], [.07, 0], [.085, .01], [.13, .09], [.135, .16], [.09, .235], [.062, .27], [.07, .305], [.088, .315], [.078, .318], [.055, .30], [.05, .27]], [[0, 0], [.09, 0], [.10, .012], [.115, .11], [.10, .20], [.085, .215], [.10, .235], [.092, .238], [.078, .218]], [[0, 0], [.055, 0], [.07, .01], [.16, .10], [.17, .13], [.155, .145], [.145, .135], [.10, .07], [0, .03]]][kind % 3]; return P.mesh(new LatheGeometry(pr.map(([a, b]) => new Vector2(a * s, b * s)), 26), clay); },
    ball(r) { const g = new IcosahedronGeometry(r, 4); return g; },
    box: (x, y, z) => new BoxGeometry(x, y, z), ring: (r, t, a = TAU) => new TorusGeometry(r, t, 8, 30, a), Group, Vector3 };
  return P;
}
const D = new Vector3(), UP = new Vector3(0, 1, 0);
// ---------------------------------------------------------------- a coin: two stamped faces, a raised and worn edge with fine notches. `face` = 1 where the picture lies
export function coinGeometry(i, r, t) {
  const pos = [], nor = [], tex = [], face = [], idx = [], N = 72, cx = (i % COLS + .5) / COLS, cy = 1 - (floor(i / COLS) + .5) / 3, kx = 1 / COLS / 2 * (S - 6) / S, ky = 1 / 3 / 2 * (S - 6) / S, h = t / 2; const put = (x, y, z, a, b, c, s, q, f) => (pos.push(x, y, z), nor.push(a, b, c), tex.push(s, q), face.push(f), pos.length / 3 - 1);
  for (const s of [1, -1]) { const o = put(0, 0, s * h, 0, 0, s, cx, cy, 1), ring = []; for (let k = 0; k <= N; k++) { const a = k / N * TAU, x = cos(a), y = sin(a); ring.push(put(x * r * .985, y * r * .985, s * h, 0, 0, s, cx + s * x * kx, cy + y * ky, 1)); } for (let k = 0; k < N; k++) s > 0 ? idx.push(o, ring[k], ring[k + 1]) : idx.push(o, ring[k + 1], ring[k]); }
  const E = 144, prof = [[.985, h, .5], [1, h * .72, .1], [1, -h * .72, -.1], [.985, -h, -.5]]; const base = pos.length / 3; for (let k = 0; k <= E; k++) { const a = k / E * TAU, x = cos(a), y = sin(a), n = k % 2 ? 1 : .990; for (const [q, z, w] of prof) put(x * r * q * n, y * r * q * n, z, x, y, w, cx, cy, 0); } for (let k = 0; k < E; k++) for (let j = 0; j < 3; j++) { const a = base + k * 4 + j, b = a + 4; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(tex), 2)); g.setAttribute('face', new BufferAttribute(new Float32Array(face), 1)); g.setIndex(idx); g.computeBoundingSphere(); return g;
}
void tclamp; void step; void min; void hypot;

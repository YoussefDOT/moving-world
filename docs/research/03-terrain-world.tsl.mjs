// 03-terrain-world.tsl.mjs - terrain mesh + material reference for three 0.188 WebGPURenderer (TSL).
// Hex tiling after M. Mikkelsen, JCGT 2022 (MIT, github.com/mmikk/hextile-demo). CDLOD after F. Strugar 2010 (MIT, github.com/fstrugar/CDLOD).
import { InstancedBufferGeometry, InstancedBufferAttribute, BufferAttribute, DynamicDrawUsage, Sphere, Vector3, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, If, attribute, positionGeometry, positionPrevious, positionWorld, transformNormalToView, uniform, texture, vec2, vec3, float, int, fract, floor, mix, smoothstep, saturate, step, exp2, distance, dot, max, pow, abs, sin, cos, dFdx, dFdy, normalize, sqrt } from 'three/tsl';

export const uCam = uniform(new Vector3());   // MAIN camera, set every frame. `cameraPosition` is the LIGHT in shadow passes, so never use it for LOD or fades
const HALF = 2048, SIZE = 4096;

export function terrainGeometry(grid = 32, max = 320) { // one draw call; per instance `node` = x0, z0, size, level (+.5 = quarter of a parent)
  const n = grid + 1, pos = new Float32Array(n * n * 3), idx = new Uint16Array(grid * grid * 6);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j * n + i) * 3; pos[o] = i / grid; pos[o + 2] = j / grid; }
  let k = 0; for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx.set((i + j) & 1 ? [a, c, d, a, d, b] : [a, c, b, b, c, d], k); k += 6; }
  const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(new BufferAttribute(idx, 1));
  const node = new InstancedBufferAttribute(new Float32Array(max * 4), 4); node.setUsage(DynamicDrawUsage); g.setAttribute('node', node); g.instanceCount = 0; g.boundingSphere = new Sphere(new Vector3(), 1e6); return g; }

export const worldUV = (p, res = 1) => p.add(HALF + res / 2).div(SIZE);   // texel i sits exactly on world coordinate i*res - 2048

export function terrainPosition(heightTex, { res = 1, grid = 32, R0 = 48, m0 = .8, m1 = .98, levels = 7 } = {}) {
  const H = p => texture(heightTex, worldUV(p, res)).level(0).r;
  return Fn(() => {
    const n = attribute('node', 'vec4'), lvl = floor(n.w), m = fract(n.w).greaterThan(.25).select(float(2), float(1));
    const g = floor(positionGeometry.xz.mul(grid).add(.25).div(m)).mul(m).toVar();                       // quarter nodes first collapse to the parent grid
    const wp = n.xy.add(g.div(grid).mul(n.z)).toVar(), d = distance(vec3(wp.x, H(wp), wp.y), uCam);
    const k = saturate(d.div(exp2(lvl).mul(R0)).sub(m0).div(m1 - m0)).mul(step(lvl, levels - 1.5));
    wp.subAssign(fract(g.div(m).mul(.5)).mul(2).mul(m).div(grid).mul(n.z).mul(k));
    const p = vec3(wp.x, H(wp), wp.y).toVar();
    positionPrevious.assign(p);                                                                         // static ground: velocity = camera motion only
    return p; })(); }

const hash2 = p => fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))).mul(43758.5453));
const TAU = Math.PI * 2;
export const hexTap = (tex, layer, st, { rot = 1, contrast = .6, expo = 7 } = {}) => { // -> vec4 rgb+height, 3 gradient taps
  const q = st.mul(3.4641016), sk = vec2(q.x.sub(q.y.mul(.57735027)), q.y.mul(1.15470054)), b = floor(sk), f = fract(sk), z = float(1).sub(f.x).sub(f.y), s = step(0, z.negate()), s2 = s.mul(2).sub(1);
  const w = vec3(z.negate().mul(s2), s.sub(f.y.mul(s2)), s.sub(f.x.mul(s2))), ids = [b.add(vec2(s, s)), b.add(vec2(s, s.oneMinus())), b.add(vec2(s.oneMinus(), s))], dx = dFdx(st), dy = dFdy(st);
  const t = ids.map(id => { const a = abs(id.x.mul(id.y)).add(abs(id.x.add(id.y))).add(Math.PI).mod(TAU), an = a.greaterThan(Math.PI).select(a.sub(TAU), a).mul(rot), c = cos(an), n = sin(an), R = p => vec2(p.x.mul(c).add(p.y.mul(n)), p.y.mul(c).sub(p.x.mul(n)));
    const cen = vec2(id.x.add(id.y.mul(.5)), id.y.mul(.8660254)).div(3.4641016); return texture(tex, R(st.sub(cen)).add(cen).add(hash2(id))).depth(layer).grad(R(dx), R(dy)); });
  const L = vec3(.299, .587, .114), D = mix(vec3(1), vec3(dot(t[0].rgb, L), dot(t[1].rgb, L), dot(t[2].rgb, L)), contrast), W0 = D.mul(pow(max(w, vec3(1e-4)), vec3(expo))), W = W0.div(W0.x.add(W0.y).add(W0.z));
  return t[0].mul(W.x).add(t[1].mul(W.y)).add(t[2].mul(W.z)); };

export const heightBlend = (hA, hB, t, depth = .12) => { const a = hA.add(t.oneMinus()), b = hB.add(t), m = max(a, b).sub(depth), wa = max(a.sub(m), 0), wb = max(b.sub(m), 0); return wb.div(wa.add(wb).add(1e-5)); }; // 0 = A, 1 = B; the taller layer wins inside `depth`

/* maps (all 4096 m wide): height R32F linear | normal RGBA8 nx,nz,ridge,ao (mips) | control RGBA8 NEAREST: layer0, layer1, blend, tint | field RGBA8: path, wet, flow, grass | noise RGBA8 256^2 repeat mips | albedoH RGBA8 array repeat mips aniso 8 (layer 1 = rock) */
export function terrainMaterial(maps, { res = 1, tint = null } = {}) {
  const mat = new MeshStandardNodeMaterial({ metalness: 0 }); mat.positionNode = terrainPosition(maps.height, { res });
  const xz = positionWorld.xz, uv = worldUV(xz, res), N4 = texture(maps.normal, uv).toVar(), nxz = N4.rg.mul(2).sub(1), N = normalize(vec3(nxz.x, sqrt(max(float(1).sub(dot(nxz, nxz)), .001)), nxz.y)).toVar(), dist = distance(positionWorld, uCam).toVar();
  const jit = texture(maps.noise, xz.div(1.7)).rg.sub(.5), ctl = texture(maps.control, uv.add(jit.mul(1.4 / SIZE))), L0 = int(ctl.r.mul(255).add(.5)), L1 = int(ctl.g.mul(255).add(.5)), fld = texture(maps.field, uv);   // jittered nearest fetch: ragged, natural borders
  const macro = texture(maps.noise, xz.div(310)).r.mul(.5).add(texture(maps.noise, xz.div(83)).g.mul(.3)).add(texture(maps.noise, xz.div(23)).b.mul(.2)).toVar();
  const mean = L => texture(maps.albedoH, vec2(.5)).depth(L).level(12);                                 // 1x1 mip = layer average (level is clamped)
  const surf = Fn(() => { const c = mix(mean(L0), mean(L1), ctl.b).toVar();                             // far field: average colour x macro only. Never a tiled texture past 110 m, it reads as wallpaper
    If(dist.lessThan(110), () => { const a = hexTap(maps.albedoH, L0, xz.div(2.4)), b = texture(maps.albedoH, xz.div(3.1)).depth(L1); c.assign(mix(mix(a, b, heightBlend(a.a, b.a, ctl.b)), c, smoothstep(25, 110, dist))); }); return c; })().toVar();
  const an = abs(N.xz).add(1e-3), rk = texture(maps.albedoH, positionWorld.zy.div(5)).depth(int(1)).mul(an.x).add(texture(maps.albedoH, positionWorld.xy.div(5)).depth(int(1)).mul(an.y)).div(an.x.add(an.y)).toVar();                      // side planes only; the top plane is `surf`
  const cliff = heightBlend(surf.a, rk.a, smoothstep(.13, .30, N.y.oneMinus().add(macro.sub(.5).mul(.12))), .15).toVar(), wet = fld.g;
  const col = mix(surf.rgb, mix(rk.rgb, mean(int(1)).rgb, smoothstep(120, 500, dist)), cliff).mul(macro.mul(.7).add(.65));
  mat.colorNode = (tint ? tint(col, { uv, macro, xz, cliff }) : col).mul(mix(float(1), float(.45), wet.mul(mix(float(.9), float(.45), cliff))));   // porous ground darkens most when wet
  mat.roughnessNode = mix(mix(float(.95), float(.8), cliff), float(.12), smoothstep(.6, 1, wet)); mat.aoNode = N4.a; mat.normalNode = transformNormalToView(N); return mat; }

export function terrainMesh(maps, opts) { const m = new Mesh(terrainGeometry(), terrainMaterial(maps, opts)); m.frustumCulled = false; m.receiveShadow = m.castShadow = true; return m; }

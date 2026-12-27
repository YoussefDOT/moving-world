// Drops and bubbles. One instanced quad per particle; its whole flight is a formula of its birth time, so the CPU only writes new ones.
import { InstancedBufferGeometry, InstancedBufferAttribute, BufferAttribute, Mesh, MeshBasicNodeMaterial, Sphere, Vector3 } from 'three/webgpu';
import { Fn, attribute, cameraViewMatrix, float, length, max, mix, normalize, positionGeometry, positionPrevious, smoothstep, uv, vec2, vec3, vec4, dot, select, uniform, clamp, sin } from 'three/tsl';
const N = 768, GR = 9.81;
export async function create(ctx, W) {
  const { u, scene } = ctx, g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const mk = (n) => { const a = new InstancedBufferAttribute(new Float32Array(N * n), n); a; return a; }, A = mk(4), V = mk(4), K = mk(4); g.setAttribute('pa', A); g.setAttribute('pv', V); g.setAttribute('pk', K); g.instanceCount = N; g.boundingSphere = new Sphere(new Vector3(), 1e7);
  for (let i = 0; i < N; i++) A.array[i * 4 + 3] = -99;
  const m = new MeshBasicNodeMaterial(); m.name = 'WaterDrops'; m.fog = false; m.alphaTest = .5;
  const pa = attribute('pa', 'vec4'), pv = attribute('pv', 'vec4'), pk = attribute('pk', 'vec4');                 // pk: life, kind (0 drop, 1 bubble), surface y, seed
  const at = (t) => { const a = max(t.sub(pa.w), 0).toVar(), b = pk.y.greaterThan(.5), wob = vec3(sin(a.mul(9).add(pk.w.mul(40))), 0, sin(a.mul(7.3).add(pk.w.mul(71)))).mul(.012); return select(b, pa.xyz.add(vec3(pv.x, 0, pv.z).mul(a.mul(.8).min(.35))).add(vec3(0, pv.y.mul(a), 0)).add(wob), pa.xyz.add(pv.xyz.mul(a)).sub(vec3(0, a.mul(a).mul(GR / 2), 0))); };
  const alive = uniform(0);
  m.positionNode = Fn((b) => {
    const age = u.time.sub(pa.w).toVar(), p = at(u.time).toVar(), q = at(u.timePrev).toVar(), bub = pk.y.greaterThan(.5), ok = age.greaterThanEqual(0).and(age.lessThan(pk.x)).and(bub.select(p.y.lessThan(pk.z), p.y.greaterThan(pk.z.sub(.02)).or(age.lessThan(.05)))), r = pv.w.mul(select(bub, float(1).add(age.mul(.25)), float(1))).mul(smoothstep(.22, .95, length(p.sub(u.eye)))).toVar();
    const v = cameraViewMatrix.mul(vec4(pv.xyz.sub(vec3(0, age.mul(GR), 0)), 0)).xy.toVar(), sp = length(v).toVar(), ax = select(bub.or(sp.lessThan(.05)), vec2(0, 1), v.div(max(sp, 1e-3))).toVar(), st = select(bub, float(1), float(1).add(sp.mul(1.1).min(3.2))), c = positionGeometry.xy, o = ax.mul(c.y.mul(r).mul(st)).add(vec2(ax.y, ax.x.negate()).mul(c.x.mul(r))).toVar();
    const R = vec3(cameraViewMatrix[0].x, cameraViewMatrix[1].x, cameraViewMatrix[2].x), U = vec3(cameraViewMatrix[0].y, cameraViewMatrix[1].y, cameraViewMatrix[2].y), off = R.mul(o.x).add(U.mul(o.y)).toVar(), hide = select(ok, float(1), float(0));
    if (b.needsPreviousData()) positionPrevious.assign(mix(vec3(0, -1e4, 0), q.add(off), hide)); return mix(vec3(0, -1e4, 0), p.add(off), hide);
  })();
  // a drop is a lens: the sky upside down inside it, a hard spark of sun, dark rim
  m.colorNode = Fn(() => { const c = uv().mul(2).sub(1).toVar(), r2 = dot(c, c).toVar(), bub = smoothstep(.4, .6, pk.y), k = mix(vec3(.75), vec3(.25), smoothstep(-.8, .7, c.y)), sky = u.skyAmbient.mul(k), spark = u.sunColor.mul(smoothstep(.32, .10, length(c.sub(vec2(-.3, .38)))).mul(1.6)), rim = smoothstep(.55, .95, r2);
    const drop = sky.mul(float(1).sub(rim.mul(.22))).add(spark), b = u.skyAmbient.mul(.18).add(u.skyAmbient.mul(rim.mul(.9))).add(spark.mul(.35)); return vec4(mix(drop, b, bub), smoothstep(1, .9, r2)); })();
  const mesh = new Mesh(g, m); mesh.name = 'water:drops'; mesh.frustumCulled = false; mesh.renderOrder = 880; mesh.userData.mirror = false; mesh.visible = false; scene.add(mesh);
  let head = 0, last = -99, lo = N, hi = -1; const R = Math.random;
  const put = (x, y, z, vx, vy, vz, size, life, kind, sy) => { const o = head * 4; A.array[o] = x; A.array[o + 1] = y; A.array[o + 2] = z; A.array[o + 3] = u.time.value; V.array[o] = vx; V.array[o + 1] = vy; V.array[o + 2] = vz; V.array[o + 3] = size; K.array[o] = life; K.array[o + 1] = kind; K.array[o + 2] = sy; K.array[o + 3] = R(); lo = Math.min(lo, head); hi = Math.max(hi, head); head = (head + 1) % N; last = u.time.value; };
  const api = W.drops = {
    /** n drops thrown from a circle: power is the launch speed (m/s), dir the way the body moves. */
    burst(x, y, z, n, { power = 1.2, r = .06, up = .9, dx = 0, dz = 0, size = .0032, spread = 1 } = {}) { for (let i = 0; i < n; i++) { const a = R() * 6.2831853, q = power * (.45 + .75 * R()), e = (25 + 45 * R()) * Math.PI / 180, h = Math.cos(e) * q * spread, vx = Math.cos(a) * h + dx * q * .8, vz = Math.sin(a) * h + dz * q * .8, vy = Math.sin(e) * q * 1.35 * up; put(x + Math.cos(a) * r, y + .004, z + Math.sin(a) * r, vx, vy, vz, size * (.5 + 1.2 * R() * R()), .25 + vy / 4.2, 0, y); if (i < 3 && n > 5) { const t = 2 * vy / GR; W.later?.(t, x + vx * t, z + vz * t); } } },
    bubbles(x, y, z, n, { r = .25, down = 0, size = .0035, rise = .27, sy = y + 1 } = {}) { for (let i = 0; i < n; i++) { const a = R() * 6.2831853, q = Math.sqrt(R()) * r, py = y - R() * down, sz = size * (.35 + 1.5 * R() * R()); put(x + Math.cos(a) * q, py, z + Math.sin(a) * q, (R() - .5) * .5, rise * (.6 + 90 * sz), (R() - .5) * .5, sz, Math.min(6, (sy - py) / (rise * (.6 + 90 * sz)) + .05), 1, sy); } },
    drip(x, y, z, sy) { put(x, y, z, (R() - .5) * .1, 0, (R() - .5) * .1, .0028 + R() * .0014, 2, 0, sy); return Math.sqrt(2 * Math.max(0, y - sy) / GR); },
  };
  return { name: 'splash', mesh, update() { mesh.visible = u.time.value - last < 7; if (hi >= 0) { for (const a of [A, V, K]) { a.clearUpdateRanges(); a.addUpdateRange(lo * 4, (hi - lo + 1) * 4); a.needsUpdate = true; } lo = N; hi = -1; } } };
}

// Stand-in world for testing the core without baked data (?stub).
import { PlaneGeometry, Mesh, MeshStandardNodeMaterial, BoxGeometry, SphereGeometry, CylinderGeometry, Group, InstancedMesh, Matrix4 } from 'three/webgpu';
import { Fn, color, mix, mx_noise_float, positionLocal, positionPrevious, positionWorld, vec3 } from 'three/tsl';
export const height = (x, z) => 3 * Math.sin(x / 31) * Math.cos(z / 27) + 7 * Math.sin(x / 120 + 1) * Math.sin(z / 90) + 0.25 * Math.sin(x / 4) * Math.sin(z / 5);
export function stubField() {
  const n = { x: 0, y: 1, z: 0 };
  return { height, normal(x, z, o = n) { const e = .5, a = (height(x + e, z) - height(x - e, z)) / (2 * e), b = (height(x, z + e) - height(x, z - e)) / (2 * e), l = 1 / Math.hypot(a, 1, b); o.x = -a * l; o.y = l; o.z = -b * l; return o; },
    water: () => null, surface: () => ({ name: 'grass', surface: 'grass', rough: .3, hard: .25, wet: 0 }), biomes(x, z, o) { o.fill(0); o[0] = 1; return o; }, pathDist: () => 99, corridor: () => 0 };
}
export async function create(ctx) {
  const { u } = ctx, grp = new Group(), g = new PlaneGeometry(600, 600, 400, 400); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i))); g.computeVertexNormals();
  const m = new MeshStandardNodeMaterial({ roughness: .95 }); m.colorNode = mix(color(0x3d4a1e), color(0x6b6a33), mx_noise_float(positionWorld.mul(.35)).mul(.5).add(.5)).mul(mx_noise_float(positionWorld.mul(4)).mul(.25).add(1));
  const t = new Mesh(g, m); t.receiveShadow = t.castShadow = true; grp.add(t);
  const bm = new MeshStandardNodeMaterial({ color: 0x8f8878, roughness: .8 }), geo = [new BoxGeometry(1.6, 1.2, 1), new SphereGeometry(.7, 32, 16), new CylinderGeometry(.35, .45, 9, 14)];
  for (let i = 0; i < 160; i++) { const a = i * 2.4, r = 5 + i * .9, x = Math.cos(a) * r, z = Math.sin(a) * r, k = i % 3, b = new Mesh(geo[k], bm); b.position.set(x, height(x, z) + [.5, .5, 4.2][k], z); b.rotation.y = a; b.castShadow = b.receiveShadow = true; grp.add(b); ctx.colliders?.addCircle(x, z, k < 2 ? .8 : .4, b.position.y - (k < 2 ? .7 : 5), b.position.y + (k < 2 ? .6 : 5)); }
  const bg = new PlaneGeometry(.03, .5, 1, 5).translate(0, .25, 0), M = new Matrix4(), gm = new MeshStandardNodeMaterial({ color: 0x6d8a2c, roughness: .7, side: 2 });
  gm.positionNode = Fn((builder) => { const y = positionLocal.y.toVar(), ph = positionLocal.x.mul(.4).add(positionLocal.z.mul(.3)).toVar(), o = (tm) => vec3(tm.mul(2.1).add(ph).sin().mul(.12), 0, 0); if (builder.needsPreviousData()) positionPrevious.addAssign(o(u.timePrev)); return positionLocal.add(o(u.time)); })();
  const blades = new InstancedMesh(bg, gm, 20000); for (let i = 0; i < 20000; i++) { const x = (Math.random() - .5) * 60, z = (Math.random() - .5) * 60; M.makeRotationY(Math.random() * 6.3); M.setPosition(x, height(x, z), z); blades.setMatrixAt(i, M); } blades.receiveShadow = true; grp.add(blades);
  ctx.scene.add(grp); return { name: 'stub', update() {} };
}

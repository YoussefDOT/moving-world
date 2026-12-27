// The House on the hill: model and light from tools/places/wood-place-house.mjs. Here: the door, smoke, steam, flames, the lamps, the room.
import { Group } from 'three/webgpu';
import { createKit, shade, smoke, sound, thin, ticker, zones } from '../kit-wood.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export async function create(ctx) {
  const kit = await createKit(ctx), tick = ticker(ctx, kit), house = (await kit.open('house')).spawn(), { at, points: P, meta } = { ...house.meta, meta: house.meta }, root = house.root;
  const y = ctx.field.height(at.x, at.z) + at.y; root.rotation.y = at.yaw; ctx.anchor(root, at.x, at.z, { far: 2600, y }); root.updateMatrixWorld(true);
  house.meta.colliders = house.meta.colliders.filter((q) => q.id !== 'door'); const X = root.position.x, Z = root.position.z;  house.solidify(X, Z, y, at.yaw); const co = Math.cos(at.yaw), si = Math.sin(at.yaw), W = (p) => [X + p[0] * co + p[2] * si, y + p[1], Z - p[0] * si + p[2] * co];
  // smoke, steam, flames
  const sm = smoke(ctx, { h: 34, w0: .20, w1: 4.6, dens: .42 }); sm.position.set(...P.smoke); sm.rotation.y = -at.yaw; root.add(sm); const st = smoke(ctx, { h: .55, w0: .02, w1: .16, dens: .5, col: [.9, .92, .95], lean: .06 }); st.position.set(P.steam[0] + .19, P.steam[1] - .06, P.steam[2]); st.rotation.y = -at.yaw; root.add(st);
  for (const f of P.flames) kit.flames.add(...W([f[0], f[1] - .012, f[2]]), .042, .016, 0, 30); P.flames.forEach((f, i) => { kit.lamps.add(...W(f), [.45, .6][i], [3.5, 4.5][i]); kit.flames.halo(...W(f), i ? .32 : .75, i ? .5 : 2.2, i ? 60 : 1500); });
  thin(ctx, X, Z, 5.4, 3.2, at.yaw, 0, 1.3); { const q = W([1.7, 0, 4.4]); thin(ctx, q[0], q[2], .9, 1.2, at.yaw, .15, 1.6); }
  { const C = house.meta.colliders, k = .14, wallC = C.filter((q) => q.hx !== undefined && q.mat === 'stone' && q.y1 > .5 && q.y1 < 5 && !q.rise && Math.min(q.hx, q.hz) > .29 && Math.min(q.hx, q.hz) < .31), box = wallC.map((q) => ({ x: q.x, y: (q.y0 + q.y1) / 2, z: q.z, hx: q.hx - (q.hx < q.hz ? k : 0), hy: (q.y1 - q.y0) / 2, hz: q.hz - (q.hz < q.hx ? k : 0) })), r = C.filter((q) => q.rise); for (const q of r) { const pitch = Math.atan2(q.rise, 2 * q.hz), s = q.yaw ? -1 : 1; box.push({ x: 0, y: q.y1 + q.rise / 2 - .18, z: q.z, hx: q.hx - .06, hy: .035, hz: q.hz / Math.cos(pitch) - .02, pitch: s * pitch }); } box.push({ x: 0, y: -.12, z: 0, hx: 4.9, hy: .06, hz: 2.7 }, { x: 4.62, y: 4.75, z: -.5, hx: .44, hy: 1.1, hz: .38 }); shade(ctx, root, box); }
  // ---- the door: one leaf that opens inwards and stays as it was left. The body part moves it (ctx.addDoor), this part turns the wood and lets it speak.
  const leaf = house.parts.door, pivot = new Group(), HW = W([P.hinge[0], 0, P.hinge[2]]); pivot.position.set(...P.hinge); leaf.position.set(-P.hinge[0], 0, -P.hinge[2]); root.add(pivot); pivot.add(leaf); let was = 0;
  const say = (n, g) => sound(ctx, n, HW[0], y + 1, HW[2], g);
  const door = ctx.addDoor?.({ x: HW[0], y, z: HW[2], yaw: at.yaw, w: P.doorW, h: 2, t: .05, max: 98, rate: 4.2, swing: 1, id: 'house', text: null, mat: { surface: 'wood', rough: .1, hard: .6 }, onTurn(a) { pivot.rotation.y = a; if (was === 0 && a > .004) { say('latch', .9); say('doorCreak', .9); } else if (was > .004 && a <= .004) { say('doorShut', .55); say('latch', .7); } was = a <= .004 ? 0 : a; } });
  const [x0, x1, z0, z1] = P.room; zones(ctx).add('house', X, Z, (x, yy, z) => { const lx = x * co - z * si, lz = x * si + z * co; return lx > x0 && lx < x1 && lz > z0 && lz < z1 + .3 && yy > y - .5 && yy < y + 2.4 ? clamp((z1 + .3 - lz) / .5, 0, 1) : 0; });
  { const q = W(P.lintel); kit.setPlate('S15', { x: q[0], y: q[1], z: q[2], face: 180 - at.yaw * 180 / Math.PI, r: 3.6 }); }
  ctx.house = { x: X, y, z: Z, yaw: at.yaw, world: W, points: P, meta, door };
  return { name: 'house', update(dt) { tick?.(dt); const e = ctx.u.eye.value, d = root.userData.dist ?? 0; if (root.visible) { sm.userData.update(e); st.visible = d < 25; if (st.visible) st.userData.update(e); } } };
}

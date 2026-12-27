// Ember Court and the Lantern Way: the fire that someone keeps, and the post lamps that lead east to the lake.
import { Vector3 } from 'three/webgpu';
import { bench, createKit, smoke, thin, ticker } from '../kit-wood.js';
export const LAMP_STEP = 27, WAY = 'P10';
export async function create(ctx) {
  const kit = await createKit(ctx), tick = ticker(ctx, kit), [model, post] = await Promise.all([kit.open('ember'), kit.open('lamp')]), f = ctx.field, X = -430, Z = 690, y = f.height(X, Z), p = model.spawn(), P = p.meta.points;
  ctx.anchor(p.root, X, Z, { far: 1100, y }); p.solidify(X, Z, y); thin(ctx, X, Z - .9, 6.6, 5.2, 0, 0, 1.2); thin(ctx, X - 8, Z + .7, 1.6, .7, 0, .1, 1.6); thin(ctx, X + 8, Z + 2.8, 1.6, .7, 0, .1, 1.6);
  const [fx, fy, fz] = P.fire, F = new Vector3(X + fx, y + fy, Z + fz); ctx.fires = [...(ctx.fires ?? []), { x: F.x, y: F.y + .2, z: F.z, id: 'ember' }];
  { const q = P.lintel; kit.setPlate('S17', { x: X + q[0] - .01, y: y + q[1], z: Z + q[2], face: 270, r: 4 }); }
  // open fire: tongues of different height over the logs, standing where wood is
  for (const [dx, dz, h, w] of [[-.03, .02, .78, .36], [.14, -.06, .60, .30], [-.17, .08, .54, .28], [.05, .16, .46, .26], [-.08, -.15, .50, .26], [.24, .10, .32, .20], [-.28, -.05, .30, .19]]) kit.flames.add(F.x + dx, F.y + .13, F.z + dz, h, w, 1, 160);
  kit.flames.halo(F.x, F.y + .34, F.z, 1.5, .55, 700); const fire = kit.lamps.add(F.x, F.y + .55, F.z, 9, 12);
  for (const [a, b, c, h, w, big] of P.flames) { kit.flames.add(X + a, y + b - .02, Z + c, h, w, 0, big ? 60 : 34); kit.flames.halo(X + a, y + b, Z + c, big ? .5 : .34, big ? 1.1 : .7, big ? 420 : 160); kit.lamps.add(X + a, y + b, Z + c, big ? 1.5 : 1.1, big ? 8 : 5); }
  const sm = smoke(ctx, { h: 45, w0: .34, w1: 6.5, dens: .22, lean: .30, rise: .055 }); sm.position.set(fx, fy + .62, fz); p.root.add(sm);
  // the Lantern Way: a post every 27 m, left and right in turn, on the level beside the gravel
  const way = f.world.paths.find((q) => q.n.startsWith(WAY + ' '))?.pts ?? [], list = []; let run = 0, next = 24, side = 1; for (let i = 1; i < way.length; i++) { const a = way[i - 1], b = way[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); while (l > 0 && run + l >= next) { const t = (next - run) / l, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; for (const s of [side, -side]) { const px = x + nx * s * 1.75, pz = z + nz * s * 1.75; if (f.water(px, pz)) continue; list.push({ x: px, y: f.height(px, pz), z: pz, yaw: Math.atan2(nx, nz) + .12 * Math.sin(next) }); side = -s; break; } next += LAMP_STEP; } run += l; }
  const set = post.many(list, { far: 380 }), fl = post.meta.points.flame; for (const q of list) { const c = Math.cos(q.yaw), s = Math.sin(q.yaw), x = q.x + fl[0] * c + fl[2] * s, z = q.z - fl[0] * s + fl[2] * c, h = q.y + fl[1]; post.solid(q.x, q.z, q.y, q.yaw); kit.flames.add(x, h - .02, z, .055, .022, 0, 60); kit.flames.halo(x, h, z, .5, 1.1, 460); kit.lamps.add(x, h, z, 1.5, 8); thin(ctx, q.x, q.z, .3, .3, 0, .55, 1.8); }
  ctx.lanternWay = list; bench(ctx, 'ember', X - 2.35, Z - 2.55, 98); (ctx.seatSpots ??= {}).ember = { x: X - 2.35, z: Z - 2.55, heading: 98 };
  const e0 = fire.e; return { name: 'ember', set, update(dt) { tick?.(dt); if (!p.root.visible) return; const t = ctx.u.time.value; fire.e = e0 * (1 + .10 * Math.sin(t * 5.1) * Math.sin(t * 1.7) + .07 * Math.sin(t * 13.3)); sm.userData.update(ctx.u.eye.value); } };
}

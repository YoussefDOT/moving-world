// Lampstone Mine. The model follows the baked centre line; walking on its floor is the walker's own business (field.tunnel, colliders.addWorld).
import { MeshStandardNodeMaterial } from 'three/webgpu'; import { Fn, float, mx_noise_float, normalView, positionWorld, transformNormalToView, vec2, vec3 } from 'three/tsl';
import { createKit, ticker, zones } from '../kit-wood.js'; import { L } from '../../core/config.js'; import { u } from '../../core/uniforms.js';
const D = Math.PI / 180, smooth = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); }, near = (v, e) => v + L * Math.round((e - v) / L);
export async function create(ctx) {
  const f = ctx.field, T = f.world.tunnel, holes = f.world.holes; if (!T?.length || !holes) return null; const kit = await createKit(ctx), tick = ticker(ctx, kit), p = (await kit.open('mine')).spawn(), P = p.meta.points, [X, Z, y] = T[0], sign = [T.length, T[0], T[T.length >> 1], T[T.length - 1]].flat(); if (p.meta.sign.some((v, i) => Math.abs(v - sign[i]) > .06)) console.info('the mine moved in the last bake of the map: node tools/places/wood-bake.mjs mine');
  ctx.anchor(p.root, X, Z, { far: 900, y }); p.solidify(X, Z, y); const cuts = ['mineMouth', 'mineExit'].map((n) => holes.find((h) => h.n === n)), H = ctx.terrainHoles?.array;
  for (const [a, b, c, h, w, pw] of P.flames) { const q = [X + a, y + b, Z + c]; kit.flames.add(q[0], q[1] - .012, q[2], h, w, 0, 26); kit.flames.halo(...q, .34, .5, 60); kit.lamps.add(...q, pw, 9); }
  // still water in the hall: black, with a breath of movement
  const m = new MeshStandardNodeMaterial({ metalness: 0, roughness: .05 }); m.fog = false; m.colorNode = vec3(.010, .015, .016); m.normalNode = Fn(() => { const q = positionWorld.xz.mul(3.1), t = u.time.mul(.22), n = (o) => mx_noise_float(vec3(q.add(o), t)).mul(.012); return transformNormalToView(vec3(n(vec2(0, 0)), 1, n(vec2(9, 4))).normalize()); })(); for (const o of p.parts.pool.children) { o.material = m; o.castShadow = false; }
  { const q = P.lintel; kit.setPlate('S25', { x: X + q[0] + Math.sin(q[3]) * .15, y: y + q[1], z: Z + q[2] + Math.cos(q[3]) * .15, face: (180 - q[3] / D + 360) % 360, r: 3.6 }); const w = P.wall; kit.setPlate('S26', { x: X + w[0] - Math.sin(w[3]) * .05, y: y + w[1] + 2.06, z: Z + w[2] - Math.cos(w[3]) * .05, face: (180 - w[3] / D + 360) % 360, r: 4 }); }
  const len = p.meta.line.len; zones(ctx).add('mine', X + 70, Z + 40, (x, yy) => { const q = ctx.player.pos, t = f.tunnel(q.x, q.z); return t && t.d < t.w + .4 && Math.abs(yy - t.y) < 2.2 ? smooth(1.2, 9, Math.min(t.s, len - t.s)) : 0; });
  ctx.mine = { x: X, y, z: Z, points: P, line: p.meta.line };
  return { name: 'mine', update(dt) { tick?.(dt); const e = u.eye.value; if (H && p.root.visible) cuts.forEach((h, i) => { if (h) H[i].set(near(h.x, e.x), near(h.z, e.z), h.r, h.floor + .05); }); } };
}

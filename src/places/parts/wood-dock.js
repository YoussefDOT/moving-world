// Birch Dock on the east shore and the north jetty: planks that give a little, a loose board that speaks, the half-finished bench of this morning.
import { bench, createKit, landfall, sound, thin, ticker } from '../kit-wood.js'; import { DOCK, JETTY } from '../wood-spot.js'; import { L } from '../../core/config.js';
const wrap = (d) => d - L * Math.round(d / L);
export async function create(ctx) {
  const kit = await createKit(ctx), tick = ticker(ctx, kit), piers = [];
  await Promise.all([['dock', DOCK, [2, 7, 11]], ['jetty', JETTY, [5, 13, 20]]].map(async ([name, P, loose]) => {
    const at = landfall(ctx, P.x, P.z, P.heading, P.deck); if (!at) return; const p = (await kit.open(name)).spawn(), co = Math.cos(at.yaw), si = Math.sin(at.yaw), W = (q) => [at.x + q[0] * co + q[2] * si, at.y + q[1], at.z - q[0] * si + q[2] * co];
    p.root.rotation.y = at.yaw; ctx.anchor(p.root, at.x, at.z, { far: 900, y: at.y }); p.root.updateMatrixWorld(true); p.solidify(at.x, at.z, at.y, at.yaw); const m = W([0, 0, -P.L * .5 + .6]); thin(ctx, m[0], m[2], P.W / 2 + .8, P.L * .5 + .6, at.yaw, 0, 1.2, .6);
    if (name === 'dock') { const w = W([3.2, 0, 1.4]); thin(ctx, w[0], w[2], 1.3, 1.0, at.yaw, .05, 1.8); } const f = p.meta.points.flame; if (f) { const q = W(f); kit.flames.add(q[0], q[1] - .02, q[2], .055, .022); kit.flames.halo(...q, .5, 1.1, 420); kit.lamps.add(...q, 1.5, 8); }
    piers.push({ name, P, at, co, si, loose, p }); (ctx.seatSpots ??= {})[name] = at; { const e = W([0, 0, .1 - P.L]); bench(ctx, name, e[0], e[2], P.heading); for (const [d, w] of [[2, 3], [8, 5], [16, 8], [25, 11]]) { const q = W([0, 0, -P.L - d]); thin(ctx, q[0], q[2], w, 4.5, at.yaw, 0, 2.5, 1.3); } }
  }));
  ctx.piers = piers;   // for the walker, the water and the reeds: { at: { x, y, z, yaw, lake }, P: { L, W } }
  ctx.events.on('step', (e) => { for (const q of piers) { const x = wrap(e.x - q.at.x), z = wrap(e.z - q.at.z), a = x * q.co - z * q.si, b = -(x * q.si + z * q.co); if (Math.abs(a) > q.P.W / 2 + .1 || b < 0 || b > q.P.L || Math.abs(e.y - q.at.y) > .3) continue; let k = 9; for (const l of q.loose) k = Math.min(k, Math.abs(b - l)); if (k < .38) sound(ctx, 'jettyCreak', e.x, e.y, e.z, .9 - k); return; } });
  return { name: 'dock', piers, update(dt) { tick?.(dt); } };
}

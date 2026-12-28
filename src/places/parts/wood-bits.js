// Seats and small wooden things that stand alone in the land: every bench of the walk, the two chairs over the clouds, the oak swing, Wren's kite.
// Coordinates are wishes: settle() moves each a little to dry, level ground, so a new bake of the map cannot leave a bench hanging. The dock, the court, the ribs and the tower bring their own seats.
import { Group } from 'three/webgpu';
import { bench, createKit, settle, sound, thin, ticker } from '../kit-wood.js'; import { L } from '../../core/config.js'; import { WAYSIDE } from '../benches.js';
const D = Math.PI / 180, wrap = (d) => d - L * Math.round(d / L), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// [ id, model, x, z, heading, { r search radius, turn, path distance, far, keep = grass left under it } ]
const SEATS = [
  ['willow', 'bench', -8, 211.6, 8, { r: 1.6, turn: 4, far: 700 }],               // reference 1: on the skyline from the first step, willow to the right
  ['lawn', 'bench_green', 262, -338, 212, { r: 3, turn: 14, far: 700 }],          // reference 7: straight below the tower ledge
  ['pines', 'wallseat', -203.5, -863.5, 128, { r: 2.2, turn: 10, path: 2.6 }],
  ['cloud', 'chairs', -430, -1236, 0, { r: 1.5, far: 420, keep: .12 }],           // reference 2
  ['turn', 'rockseat', -672, -985, 203, { r: 4, turn: 10 }],
  ['amber', 'rockseat', -864.5, -597, 215, { r: 3, turn: 10 }],
  ['hearth', 'bench_warm', -945, 802, 78, { r: 1.5, turn: 6, far: 700 }],         // reference 5
  ['honey', 'plank', -1203.5, 847, 285, { r: 3, path: 2.6, far: 420 }],
  ['lily', 'logseat', 669.2, 485.2, 72, { r: .4, turn: 4 }],                      // on the level behind the cut bank, looking out over the pond
  ['shaft', 'logseat', 906.5, -193.5, 291, { r: 4, turn: 8 }],
  ['fountain', 'bench', 1114.2, -822.6, 330, { r: .2, path: 0 }],                // in its paved bay beside the basin ( stone-garden.js )
  ['root', 'plank', 985, -284, 118, { r: 4, turn: 10 }],
  ...WAYSIDE.map(([id, , x, z, h, model, tall]) => [id, model, x, z, h, { r: 2, turn: 6, far: 480, tall }]),   // the ones beside the paths, one every few hundred metres
];
export async function create(ctx) {
  const kit = await createKit(ctx), tick = ticker(ctx, kit), models = [...new Set(SEATS.map((s) => s[1])), 'swing', 'kite'], open = Object.fromEntries(await Promise.all(models.map(async (n) => [n, await kit.open(n)]))), spots = (ctx.seatSpots ??= {});
  for (const [id, model, x, z, h, o] of SEATS) { const s = settle(ctx, x, z, h, o), p = open[model].spawn(); if (model === 'logseat') s.y -= .05; p.root.rotation.y = s.yaw; ctx.anchor(p.root, s.x, s.z, { far: o.far ?? 320, y: s.y }); p.root.updateMatrixWorld(true); p.drape(s.x, s.z, s.y, s.yaw); p.solidify(s.x, s.z, s.y, s.yaw); thin(ctx, s.x - Math.sin(s.yaw) * .35, s.z - Math.cos(s.yaw) * .35, .9, .5, s.yaw, o.keep ?? .22, 2.2); if (o.tall) thin(ctx, s.x - Math.sin(s.yaw) * 1.4, s.z - Math.cos(s.yaw) * 1.4, 1.6, 2.6, s.yaw, .1, 1.8, .7); spots[id] = s; bench(ctx, id, s.x, s.z, s.heading); }
  const extra = []; try { extra.push(await swing(ctx, kit, open.swing)); } catch (e) { console.info('no swing: ' + e.message); } extra.push(kite(ctx, open.kite));
  return { name: 'bits', spots, update(dt) { tick?.(dt); for (const e of extra) e?.(dt); } };
}

// ---- the oak swing. The limb is found in the tree itself: the same seed grows the same branches.
async function swing(ctx, kit, model) {
  const [{ authored, VARIANTS, baseY }, { growPlant, SPECIES }] = await Promise.all([import('../../flora/scatter.js'), import('../../flora/treegen.js')]);
  const T = authored(ctx.field).find((t) => t[0].startsWith('oak') && Math.hypot(wrap(t[1] + 1190), wrap(t[2] - 60)) < 25), v = T && VARIANTS.find((q) => q.key === T[0]); if (!v) throw new Error('the oak is gone');
  const sp = v.patch ? { ...SPECIES[v.sp], ...v.patch } : SPECIES[v.sp], sk = growPlant(sp, v.seed), [, tx, tz, yaw, s] = T, c = Math.cos(yaw), sn = Math.sin(yaw), by = baseY(ctx.field, tx, tz, .4 * s) - .04, P = (r) => [tx + (r.p[0] * c + r.p[2] * sn) * s, by + r.p[1] * s, tz + (r.p[2] * c - r.p[0] * sn) * s];
  let best = -1, hang = null; for (const t of sk.tubes) for (let i = 1; i < (t.rings?.length ?? 0) - 1; i++) { const r = t.rings[i], R = r.r * s; if (R < .06 || R > .2) continue; const p = P(r), q = P(t.rings[i + 1]), o = P(t.rings[i - 1]), dx = q[0] - o[0], dz = q[2] - o[2], l = Math.hypot(dx, q[1] - o[1], dz), rise = Math.abs(q[1] - o[1]) / l, h = p[1] - ctx.field.height(p[0], p[2]), away = Math.hypot(p[0] - tx, p[2] - tz); if (h < 3.1 || h > 5.4 || away < 2.6 || rise > .5) continue; const m = R * 6 - Math.abs(h - 4.1) * .6 - rise * 1.2 - Math.abs(away - 4.4) * .25; if (m > best) { best = m; hang = { p, R, h, dir: Math.atan2(-dz, dx) }; } }
  if (!hang) throw new Error('no limb for it');
  const { p: H, h, R } = hang, ground = ctx.field.height(H[0], H[2]), len = H[1] + R * .2 - ground - .47, place = model.spawn(), root = place.root, arm = new Group(), W = -262 * D; let turn = hang.dir; if (Math.cos(turn - W) < 0) turn += Math.PI;      // the plank hangs along the limb, the sitter looks west over the field
  root.rotation.y = turn; ctx.anchor(root, H[0], H[2], { far: 260, y: H[1] }); place.parts.rope.scale.set(1, len / place.meta.points.length, 1); place.parts.seat.position.y = -len; root.add(arm); arm.add(place.parts.rope, place.parts.seat); root.updateMatrixWorld(true);
  const seat = { id: 'swing', x: H[0], y: H[1] - len + .02, z: H[2], yaw: turn, h: .47, moving: true, swing: 0, speed: 0 }; (ctx.seats ??= []).push(seat); thin(ctx, H[0], H[2], 1.6, 1.9, turn, 0, 1.4); (ctx.seatSpots ??= {}).oak = seat; bench(ctx, 'oak', H[0], H[2], (360 - turn / D) % 360);
  const g = 9.81 / len, fx = -Math.sin(turn), fz = -Math.cos(turn); let a = .015, w = 0, tw = 0, twv = 0, creak = 0, sat = false;
  return (dt) => { if (!root.visible || dt <= 0) return; dt = Math.min(dt, .05); const pl = ctx.player, b = pl?.body, e = ctx.wind?.sample?.(H[0], H[2], ctx.u.time.value), t = ctx.u.time.value; let push = e ? (e.dx * fx + e.dz * fz) * e.u * e.u * .0035 : 0, spin = e ? Math.sin(t * .37) * .04 * e.u * .3 : 0; const on = !!pl?.seated && pl.seat?.live === seat;
    if (b && !on) { const sx = H[0] + fx * Math.sin(a) * len, sz = H[2] + fz * Math.sin(a) * len, dx = wrap(sx - b.p.x), dz = wrap(sz - b.p.z), d = Math.hypot(dx, dz); if (d < .62 && Math.abs(b.p.y - ground) < 1.2) { const k = (.62 - d) / Math.max(d, .1), al = (dx * fx + dz * fz) * k; w += al * dt * 22 / len; twv += (dx * fz - dz * fx) * k * dt * 9; if (creak < -1.5 && Math.abs(w) > .1) { creak = 1; sound(ctx, 'ropeCreak', H[0], H[1], H[2], .5); } } }
    if (on) { if (!sat) w += .32; push += Math.sign(w || 1) * .05 * Math.max(0, 1 - Math.abs(a) / .13); }            // a sitter keeps it going without thinking: about 8 degrees
    sat = on; w += (-g * Math.sin(a) + push - w * (on ? .05 : .16)) * dt; a = clamp(a + w * dt, -.75, .75); twv += (-tw * 5 + spin - twv * .7) * dt; tw += twv * dt; arm.rotation.set(a, tw, 0); creak -= dt; if (creak < 0 && Math.abs(a) > .07 && Math.abs(w) < .02) { creak = 1.6; sound(ctx, 'ropeCreak', H[0], H[1], H[2], on ? .45 : .25); }
    const S = Math.sin(a) * len; seat.x = H[0] + fx * S; seat.z = H[2] + fz * S; seat.y = H[1] - Math.cos(a) * len + .02; seat.swing = a; seat.speed = w * len; };
}

// ---- the kite waits in the crown of the tallest tree near the Kite Larch stone, on the side the path sees
function kite(ctx, model) { let done = false, root = null, base = 0; return () => { if (!done) { const T = ctx.modules.trees; if (!T?.around) return; done = true; const X = -868, Z = -612; let best = 0, at = null; T.around(X, Z, 70, (i, x, z) => { const o = i * 8, v = T.lib.variants?.[T.trees[o + 5]], s = T.trees[o + 3], h = (v?.H ?? v?.meta?.height ?? 0) * s, d = Math.hypot(x - X, z - Z), m = h - d * .16; if (h > 6 && m > best) { best = m; at = { x, z, y: T.trees[o + 1], h, r: (v.R ?? v.meta?.radius ?? 2) * s }; } }); if (!at) return;
    const vx = -860 - at.x, vz = -600 - at.z, l = Math.hypot(vx, vz) || 1, q = model.spawn(); root = q.root; base = Math.atan2(vx, vz) + .35; root.rotation.set(-.32, base, .42, 'YXZ'); ctx.anchor(root, at.x + vx / l * at.r * .55, at.z + vz / l * at.r * .55, { far: 340, y: at.y + at.h * .66 }); return; }
  if (root?.visible) { const t = ctx.u.time.value, e = ctx.wind?.sample?.(root.position.x, root.position.z, t), k = e ? Math.min(1, e.u / 7) : .4; root.rotation.y = base + .10 * k * Math.sin(t * 1.3); root.rotation.x = -.32 + .07 * k * Math.sin(t * 1.9 + 1); } }; }

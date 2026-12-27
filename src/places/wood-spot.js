// Where things stand, from the baked land alone. No three.js: the modelling tools (tools/places/wood-*) and the game call the same functions and get the same answer.
const D = Math.PI / 180;
// The best spot for a seat near a wished point: level from side to side, dry, off the path. r = how far it may move. Faces heading (degrees), may turn up to `turn` towards a flatter stance.
export function settle(f, x, z, heading, { r = 3, path = 2.1, turn = 0, wide = .8 } = {}) {
  let best = 1e9, bx = x, bz = z, bh = heading;
  for (let q = 0; q <= 24; q++) for (let e = 0; e < (q ? 12 : 1); e++) { const d = r * Math.sqrt(q / 24), t = e / 12 * 6.2832 + q, px = x + Math.cos(t) * d, pz = z + Math.sin(t) * d, near = f.pathDist(px, pz);
    for (let w = -turn; w <= turn; w += turn || 1) { const a = (heading + w) * D, cx = Math.cos(a), cz = Math.sin(a), side = Math.abs(f.height(px + cx * wide, pz + cz * wide) - f.height(px - cx * wide, pz - cz * wide)) / (2 * wide), fore = Math.abs(f.height(px + cz * .5, pz - cx * .5) - f.height(px - cz * .5, pz + cx * .5)), wet = f.water(px, pz) || f.water(px + cz, pz - cx) || f.water(px - cz, pz + cx), c = side * 9 + fore * 2.2 + d * .16 + (near < path ? 3 * (path - near) + 1 : 0) + (wet ? 6 : 0) + Math.abs(w) * .012; if (c < best) { best = c; bx = px; bz = pz; bh = heading + w; } } }
  let y = 0; const a = bh * D, cx = Math.cos(a), cz = Math.sin(a); for (const s of [-1, 1]) for (const t of [-.18, .18]) y += f.height(bx + cx * s * .57 + cz * t, bz + cz * s * .57 - cx * t) / 4;
  return { x: bx, z: bz, y, yaw: -bh * D, heading: bh };
}
// Where a pier leaves the land: walk along `heading` from (x, z) to the last place that is still as high as the deck. deck = metres over the lake.
export function landfall(f, x, z, heading, deck, { reach = 40, level = null } = {}) {
  const a = heading * D, dx = Math.sin(a), dz = -Math.cos(a); let lake = level; for (let s = 0; lake === null && s < reach + 20; s += 1) { const w = f.water(x + dx * s, z + dz * s); if (w && w.depth > .25) lake = w.y; } if (lake === null) return null; const top = lake + deck; let at = 0;
  for (let s = 0; s < reach; s += .25) { if (f.height(x + dx * s, z + dz * s) > top - .09) at = s; else if (s > at + 4) break; }
  return { x: x + dx * at, z: z + dz * at, y: top, lake, yaw: -a, heading, s: at };
}
export const DOCK = { x: 440, z: 902.6, heading: 282, deck: .45, L: 15, W: 1.9 }, JETTY = { x: 104.5, z: 748, heading: 180, deck: .5, L: 25, W: 1.7 };

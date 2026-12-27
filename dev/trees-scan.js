// Runs in the game: is any plant standing where none can? import('/dev/trees-scan.js').then(m=>m.run())
// Rooms and ruins ( ground plans of the houses, everything walled in on six of eight sides ), floors, docks bridges, stairs and roofs ( colliders one can stand on ), openings in the ground, water, paths. Boulders are left out: they are set only when the walker comes near. All numbers must be 0.
export async function run() {
  const C = __mw.ctx, T = C.trees, D = T.trees, V = T.lib.variants, F = C.field, col = C.colliders, { roomsOf } = await import('/src/flora/clear.js'), rooms = roomsOf(C), wr = (d) => d - 4096 * Math.round(d / 4096), out = { plants: T.count, houses: rooms.houses.length, tally: T.tally, room: 0, floor: 0, hole: 0, water: 0, path: 0 }, ex = [], kinds = {};
  for (let i = 0; i < T.count; i++) { const o = i * 8, x = D[o], z = D[o + 2], v = V[D[o + 5]], k = v.sp.name; if (/^(elder|elderRoots|hedge)$/.test(k)) continue; const bad = [];
    if (k !== 'quince' && rooms.inside(x, z, 0)) bad.push('room'); const g = F.height(x, z);
    for (const c of col.near(x, z)) { if (c.t === 5 || c.t === 2 || c.t === 3 || c.tile >= 0) continue; const dx = wr(x - c.x), dz = wr(z - c.z); if (c.t === 0 ? Math.hypot(dx, dz) < c.r : Math.abs(dx * c.c - dz * c.sn) < c.hx && Math.abs(dx * c.sn + dz * c.c) < c.hz) if (k !== 'quince' && c.y1 > g - .3) { bad.push('floor'); kinds[`${c.t} ${c.t ? c.hx.toFixed(1) + 'x' + c.hz.toFixed(1) : 'r' + c.r.toFixed(2)} top ${(c.y1 - g).toFixed(1)} ${c.mat?.surface ?? ''}`] = (kinds[`x`] ?? 0) + 1; break; } }
    if (F.hole(x, z)) bad.push('hole'); if (F.water(x, z)) bad.push('water'); const p = F.path(x, z); if (p.path >= 0 && p.d < F.world.paths[p.path].w) bad.push('path');
    for (const b of bad) { out[b]++; if (ex.length < 12) ex.push([b, v.key, +x.toFixed(1), +z.toFixed(1)]); } }
  let n = 0, near = 0; const q = {}; for (let i = 0; i < 60; i++) { const x = 60 + (i * 37 % 160), z = -300 + (i * 53 % 180), p = T.perch(x, z, 4, 7); if (p) { n++; near += Math.hypot(p.x - x, p.z - z); q[V[D[p.tree * 8 + 5]].key] = 1; } }
  return { ...out, first: ex, kinds: Object.keys(kinds).slice(0, 14), lawnPerches: `${n} of 60, ${(near / Math.max(1, n)).toFixed(0)} m away on average, ${Object.keys(q).join(' ')}` };
}

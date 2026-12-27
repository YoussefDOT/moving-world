// Which waters exist and what kind each one is. Positions come from src/world/data.js, levels from the baked world.
const KIND = { 'Birch Lake': 'lake', Farwater: 'lake', 'Lily Pond': 'peat', 'Grey Basin': 'spring', 'Drowned Ferns': 'peat', 'Fern Pond': 'peat', 'Thread Meadow': 'peat', 'Reed Meadow': 'mirror', 'Sky Flat': 'mirror', 'Elder Mirror': 'mirror', 'Morning Water': 'mirror', 'Gold Water': 'mirror', 'Grey Water': 'mirror', 'Grey Sink': 'mirror', 'Cloud Cup': 'spring', 'Spring Pool': 'spring', 'Bone Mirror': 'chalk', 'Bone Seep': 'chalk', 'East Tarn': 'lake', 'Sunken Mirror': 'stream', 'Linden Spring': 'spring', 'Grey Rill': 'spring', 'Stair Rill': 'spring', Longwater: 'lake', Outflow: 'lake' };
/** From the solved world (public/world/map/world.json): every level, width, speed and turbulence is already final there. */
export const worldWater = (W) => ({
  still: [...W.lakes.map((l) => ({ n: l.n, x: l.c[0][0], z: l.c[0][1], y: l.y, cell: l.depth > 5 ? 4 : l.depth > 1 ? 2 : .5, kind: KIND[l.n] ?? 'lake', lake: l.depth > 5, big: l.depth > 1 })), ...W.ponds.map((p) => ({ n: p.n, x: p.seed[0], z: p.seed[1], y: p.y, cell: 2, kind: KIND[p.n] ?? 'stream' }))],
  running: [...W.rivers.map((r) => ({ n: r.n, pts: r.pts, kind: KIND[r.n] ?? 'stream', river: true })), ...W.brooks.map((r) => ({ n: r.n, pts: r.pts, kind: KIND[r.n] ?? 'spring', river: false }))],
  spots: W.spots, falls: W.falls ?? [], crossings: W.crossings ?? [],
});

// Checks ctx.trees in the running game: what the body and the ears would feel. import('/dev/trees-query.js').then(m=>m.run(x,z))
export function run(x, z) {
  const T = __mw.ctx.trees, F = __mw.ctx.field, out = {}, seen = {}, g = (y) => { const f = T.foliageAt(...y); return f.kind[0] + f.d.toFixed(2); };
  T.around(x, z, 260, (i, X, Z) => { const o = i * 8, v = T.lib.variants[T.trees[o + 5]], k = v.sp.name; if (seen[k] || !v.count) return; seen[k] = 1; const s = T.trees[o + 3], R = v.R * s, y = F.height(X, Z); out[k] = [1.45, .95, .4].map((h) => [0, .3, .6, .85].map((q) => g([X + R * q, Z, y + h])).join(' ')); });
  const t = performance.now(); for (let i = 0; i < 2000; i++) T.foliageAt(x + i * .01, z, F.height(x, z) + 1.2); const foliage = (performance.now() - t) / 2; const t2 = performance.now(); for (let i = 0; i < 500; i++) T.canopyAt(x + i * .1, z); const canopy = (performance.now() - t2) * 2;
  const list = []; T.trunksNear(x, z, list, 12); const p = T.perch(x, z, 7), hits = []; const q = __mw.ctx.colliders.near(x, z);
  return { out, usFoliage: +foliage.toFixed(1), usCanopy: +canopy.toFixed(1), trunks: list.length, trunk0: list[0], canopy: +T.canopyAt(x, z).toFixed(2), perch: p && [p.x - x, p.y - F.height(x, z), p.z - z].map((a) => +a.toFixed(1)), colliders: q.length };
}
// Walk straight at a trunk for two seconds: how close did the body get to its middle, and did it get round it?
export async function bump(x, z) {
  const c = __mw.ctx, l = c.trees.trunksNear(x, z, [], 25).filter((t) => t.y1 - t.y0 > 6), t = { ...l[0] }, P = c.player; P.place(t.x + .05, t.z + 2.4, 0, 0); P.input.keys.add('KeyW'); let m = 9; const t0 = performance.now(); while (performance.now() - t0 < 2600) { await new Promise((r) => requestAnimationFrame(r)); m = Math.min(m, Math.hypot(P.pos.x - t.x, P.pos.z - t.z)); } P.input.keys.clear(); return { trunk: +t.r.toFixed(2), closest: +m.toFixed(2), passed: +(t.z - P.pos.z).toFixed(2) };
}

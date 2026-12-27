// Does anything tall stand in the open window of a bench? import('/dev/window-check.js').then(m=>m.run(424,908,282)) : counts drawn plants over one metre inside the window ( 1 to 60 m ahead, half as wide as the shader clears )
export async function run(x, z, heading) {
  const C = __mw.ctx, P = C.modules.plants.field, R = C.renderer, a = heading * Math.PI / 180, fx = Math.sin(a), fz = -Math.cos(a), half = (h) => { const e = h >> 10 & 31, f = h & 1023; return e === 0 ? f * 2 ** -24 : (1 + f / 1024) * 2 ** (e - 15); };
  const R0 = new Uint32Array(await R.getArrayBufferAsync(P.records.R0.value)), F = new Float32Array(R0.buffer), g = new Uint32Array(await R.getArrayBufferAsync(P.args)), { clearU } = await import('/src/flora/env.js'), inside = {}, all = {};
  P.buckets.forEach((q, k) => { for (let i = q.off, n = i + g[k * 5 + 1]; i < n; i++) { const H = half(R0[i * 4 + 3] >>> 16); if (H < 1.2) continue; const dx = F[i * 4] - x, dz = F[i * 4 + 2] - z, f = dx * fx + dz * fz, b = Math.abs(dx * fz - dz * fx); all[q.name] = (all[q.name] ?? 0) + 1; if (f > 1 && f < 60 && b < 3 + .24 * f) (inside[q.name] ??= []).push([+f.toFixed(1), +b.toFixed(1), +H.toFixed(2)]); } });
  return { tallPlants: all, inWindow: Object.fromEntries(Object.entries(inside).map(([k, l]) => [k, [l.length, l.slice(0, 4)]])), windows: clearU.array.map((v) => [v.x, v.y, v.z, v.w].map((q) => +q.toFixed(2))) };
}

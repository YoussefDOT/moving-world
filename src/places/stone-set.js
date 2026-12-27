// Scanned rocks set by hand (the mine hill, the flats, the tower foot). stone-boulders.js draws them together with the scattered ones, so they cost no extra draw calls.
// One entry: { x, z, r: rock name, s: scale in metres, yaw, sink, tint: [r, g, b, moss], near: least distance from a path }
import { frame, noise, rng } from './stone-geo.js';
export const MINE = { x: 1150, z: 1085, heading: 114.9 }, MINE_SPOIL = [[-7.6, 9.8, 3.1, .85], [-5.0, 12.9, 2.2, .5]];
// height of the spoil heap over the land, d metres into the hill, q to the right of the mouth
export const spoilEdge = (k, a) => MINE_SPOIL[k][2] * (1 + .24 * noise(Math.cos(a) * 1.3 + k * 9, Math.sin(a) * 1.3, 4));
export const spoil = (d, q) => { let h = 0; for (const [k, [a, b, , H]] of MINE_SPOIL.entries()) { const x = d - a, z = q - b, r = Math.hypot(x, z) / spoilEdge(k, Math.atan2(z, x)); if (r < 1) h = Math.max(h, H * (1 - r) ** 1.15 + .08 * noise(x * 1.9, z * 1.9, k) * (1 - r)); } return h; };
const PALE = [1.36, 1.22, 1.08, -.30], GREY = [1.32, 1.28, 1.18, .02], along = (vx, vz) => Math.atan2(-vz, vx);
export function rockSet() {
  const out = [], M = frame(MINE.x, MINE.z, MINE.heading), put = (d, q, r, s, o = {}) => { const p = M.at(d, q); out.push({ x: p[0], z: p[1], r, s, tint: PALE, near: .8, ...o }); }, side = along(M.rx, M.rz), run = along(M.dx, M.dz);
  // the broken face on both sides of the mouth and ribs of rock along the flanks. The crag is a scan with one good side (its local +z), so it always looks out of the hill; a negative sink lifts it out of the steep bank
  put(2.5, -7.4, 'crag', 4.0, { yaw: side + .20, sink: -.45 }); put(3.0, 7.9, 'crag', 4.0, { yaw: side + .12, sink: .15 });
  put(12.5, -7.6, 'crag', 5.0, { yaw: run + Math.PI + .16, sink: -.3 }); put(17.5, 8.0, 'crag', 5.2, { yaw: run - .10, sink: .1 }); put(28, -8.0, 'crag', 4.4, { yaw: run + Math.PI - .12, sink: -.2 }); put(33, 8.4, 'crag', 4.0, { yaw: run + .20, sink: -.1 });
  const big = ['a1', 'a4', 'b4', 'b6', 'a5', 'b5', 'b2'], mid = ['a3', 'b1', 'b2', 'b3', 'b7', 'c1', 'a4'], small = ['b1', 'b2', 'b7', 'c2', 'c3', 'a3'], rn = rng(1150), any = (l) => l[rn.i(l.length)];
  // boulders bedded along the seams where the built front meets the rock
  for (const [d, q, r, s, sink] of [[3.9, -3.7, 'b6', 1.0, .22], [5.0, -3.6, 'a4', 1.05, .30], [4.1, 3.75, 'b4', 1.1, .15], [5.2, 3.6, 'a1', 1.15, .20], [2.9, -4.2, 'a5', 1.0, .10], [2.9, 4.3, 'b5', 1.05, .12], [6.3, -2.6, 'b2', 1.15, .25], [6.9, 1.6, 'b6', 1.0, .38], [7.6, -.4, 'a4', .95, .42], [8.6, 3.0, 'b5', 1.25, .25], [9.4, -2.8, 'a1', 1.3, .25], [3.9, -10.6, 'b6', 1.9, .10], [4.3, -8.9, 'a4', 1.7, .20], [4.6, -7.0, 'b5', 1.6, .25], [4.1, 11.2, 'a5', 2.0, .10], [4.5, 9.4, 'b4', 1.8, .20], [4.8, 7.4, 'b5', 1.6, .25]]) put(d, q, r, s, { yaw: rn() * 6.28, sink });
  for (const [d, q, s] of [[.9, -5.3, 1.0], [.7, 5.6, 1.15], [1.9, -10.6, 1.7], [1.2, 11.2, 1.5], [-1.6, 7.2, .85], [-2.2, -7.8, .95], [9.5, -4.6, 1.3], [10.5, 2.4, 1.0], [15.5, 4.8, 1.5], [24, 3.6, 1.25], [23, -11.5, 1.9], [12.5, 12.8, 2.0], [26, 13.5, 1.6], [37, -5, 1.4], [6.5, -12.5, 1.3], [31, 1.4, .85]]) put(d, q, any(big), s * rn.r(.9, 1.12), { yaw: rn() * 6.28, sink: s * rn.r(-.12, .12) });
  // spoil: broken rock tipped in a heap, the big pieces at its foot
  for (const [k, [a, b, R]] of MINE_SPOIL.entries()) for (let i = 0, n = Math.round(R * R * 24); i < n; i++) { const an = rn() * 6.2832, t = rn() ** .58 * 1.14, r = t * spoilEdge(k, an), d = a + Math.cos(an) * r, q = b + Math.sin(an) * r, s = (.10 + .15 * rn() ** 2) * (.75 + Math.min(1, t) * .8); put(d, q, any(small), s, { yaw: rn() * 6.28, sink: s * .10, lift: spoil(d, q), tint: [1.12, 1.02, .92, -.4] }); }
  // talus: thick under the face, thinning out over the flat
  for (let i = 0; i < 150; i++) { const e = rn() < .5 ? -1 : 1, far = rn() ** 1.7, q = e * (3.7 + rn() * 8.5), d = 1.6 - far * 7.5 + rn.g() * .5, s = i < 44 ? rn.r(.30, .62) * (1 - far * .35) : rn.r(.10, .27); put(d, q, any(i < 44 ? mid : small), s, { yaw: rn() * 6.28, sink: s * .12 }); }
  for (let i = 0; i < 70; i++) { const e = rn() < .5 ? -1 : 1, q = e * (9.5 + rn() * 6.5), d = 6 + rn() * 32, s = i < 24 ? rn.r(.3, .7) : rn.r(.12, .28); put(d, q, any(i < 24 ? mid : small), s, { yaw: rn() * 6.28, sink: s * .14 }); }
  // the flats: three families of old lichened boulders, one leaning on the other, away from the ribs
  for (const [x, z, r, s, yaw] of [[1064.5, 981.5, 'a4', 1.35, .6], [1066.3, 983.2, 'b2', .72, 2.1], [1063.4, 983.6, 'b7', .42, 4], [1023.5, 1001.5, 'a1', 1.6, 1.2], [1026.0, 1003.0, 'b1', .66, 5.2], [1021.6, 1003.4, 'b3', .5, .4], [1025.2, 999.7, 'c1', .3, 2], [1083.0, 931.0, 'b6', 1.15, 3.3], [1085.0, 932.6, 'a5', .8, 1.0], [1081.9, 933.4, 'b7', .4, 2.6]]) out.push({ x, z, r, s, yaw, sink: s * .16, tint: GREY, near: .8 });
  return out;
}

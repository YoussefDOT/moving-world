// solve.js - from the detector's points to a body: how far away a hand is, how the palm lies, how much every joint bends, how the head is held.
// Fingers are stored as joint angles inside human limits. Bad light can make a finger late, never broken.
const { PI, atan2, asin, acos, sqrt, hypot, exp, abs, min, max } = Math, DEG = PI / 180, clamp = (x, a, b) => x < a ? a : x > b ? b : x, ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const VIEW = Math.tan(31.5 * DEG);          // half height of the picture at one metre. The face model assumes the same lens, so head and hands share one space, whatever the real lens is
const P = new Float32Array(63);

// points of one hand, player space ( the camera looks at you, so its left is your right ): x, y, z = -x, -y, z
export function placeHand(img, world, aspect, out) {
  for (let i = 0; i < 63; i++) if (!(img[i] > -3 && img[i] < 4 && world[i] > -.5 && world[i] < .5)) return false;      // looking at nothing, the detector sometimes answers with broken numbers
  // where must the known hand be so that it falls on the seen points? Linear least squares in ( X, Y, Z )
  let sx = 0, sy = 0, sxx = 0, bx = 0, by = 0, bz = 0; const n = 21;
  for (let i = 0; i < 21; i++) { const u = (img[i * 3] - .5) * 2 * aspect * VIEW, v = (img[i * 3 + 1] - .5) * 2 * VIEW, X = world[i * 3], Y = world[i * 3 + 1], Z = world[i * 3 + 2], ex = u * Z - X, ey = v * Z - Y; sx += u; sy += v; sxx += u * u + v * v; bx += ex; by += ey; bz -= u * ex + v * ey; }
  // [ n 0 -sx ; 0 n -sy ; -sx -sy sxx ] T = b
  const det = sxx - (sx * sx + sy * sy) / n; if (!(det > 1e-7)) return false; const tz = (bz + (sx * bx + sy * by) / n) / det, tx = (bx + sx * tz) / n, ty = (by + sy * tz) / n; if (!(tz > .05 && tz < 4)) return false;
  for (let i = 0; i < 21; i++) { P[i * 3] = -world[i * 3]; P[i * 3 + 1] = -world[i * 3 + 1]; P[i * 3 + 2] = world[i * 3 + 2]; }
  out.x = P[0] - tx; out.y = P[1] - ty; out.z = P[2] + tz; return out.z > .06;
}
const sub = (a, b, o) => { o[0] = P[a * 3] - P[b * 3]; o[1] = P[a * 3 + 1] - P[b * 3 + 1]; o[2] = P[a * 3 + 2] - P[b * 3 + 2]; return o; }, unit = (a) => { const l = hypot(a[0], a[1], a[2]) || 1; a[0] /= l; a[1] /= l; a[2] /= l; return a; }, cross = (a, b, o) => { const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0]; o[0] = x; o[1] = y; o[2] = z; return o; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const X = [0, 0, 0], Y = [0, 0, 0], Z = [0, 0, 0], D = [0, 0, 0], E1 = [0, 0, 0], E2 = [0, 0, 0], E3 = [0, 0, 0];
const local = (d, s, o) => { const x = dot(d, X) * s, y = dot(d, Y), z = dot(d, Z); o[0] = x; o[1] = y; o[2] = z; return unit(o); };
// a joint that is nearly straight reads as a few degrees of bend: take that off, keep a full bend full
const bend = (a, b, most) => { const v = acos(clamp(dot(a, b), -1, 1)); return clamp((v - 7 * DEG) * 1.09, 0, most); };
/** pts: 21 points ( or null for the ones placeHand left here ), side 1 right, -1 left. Writes palm attitude q and the 22 joint angles a. */
export function shapeHand(side, q, a, pts = null) {
  if (pts) P.set(pts);
  for (let k = 0; k < 3; k++) Z[k] = P[k] - (P[15 + k] + P[27 + k] + P[39 + k] + P[51 + k]) / 4; unit(Z); sub(17, 5, X); X[0] *= side; X[1] *= side; X[2] *= side; unit(cross(Z, X, Y)); cross(Y, Z, X);
  const t = X[0] + Y[1] + Z[2]; let x, y, z, w; if (t > 0) { const s = sqrt(t + 1) * 2; w = s / 4; x = (Y[2] - Z[1]) / s; y = (Z[0] - X[2]) / s; z = (X[1] - Y[0]) / s; } else if (X[0] > Y[1] && X[0] > Z[2]) { const s = sqrt(1 + X[0] - Y[1] - Z[2]) * 2; w = (Y[2] - Z[1]) / s; x = s / 4; y = (Y[0] + X[1]) / s; z = (Z[0] + X[2]) / s; } else if (Y[1] > Z[2]) { const s = sqrt(1 + Y[1] - X[0] - Z[2]) * 2; w = (Z[0] - X[2]) / s; x = (Y[0] + X[1]) / s; y = s / 4; z = (Z[1] + Y[2]) / s; } else { const s = sqrt(1 + Z[2] - X[0] - Y[1]) * 2; w = (X[1] - Y[0]) / s; x = (Z[0] + X[2]) / s; y = (Z[1] + Y[2]) / s; z = s / 4; }
  q[0] = x; q[1] = y; q[2] = z; q[3] = w;
  for (let f = 0; f < 4; f++) { const m = 5 + f * 4; local(sub(m + 1, m, D), side, E1); local(sub(m + 2, m + 1, D), side, E2); local(sub(m + 3, m + 2, D), side, E3);
    const fl = clamp(atan2(-E1[1], -E1[2]), -.6, 1.75); a[f * 4] = fl; a[f * 4 + 1] = clamp(asin(clamp(-E1[0], -1, 1)), -.5, .5) * (1 - .75 * ss(.7, 1.4, fl)); a[f * 4 + 2] = bend(E1, E2, 2.0); a[f * 4 + 3] = bend(E2, E3, 1.4); }
  for (let k = 0; k < 3; k++) { local(sub(k + 2, k + 1, D), side, E1); a[16 + k * 2] = clamp(atan2(-E1[1], -E1[2]), -1.15, 2.3); a[17 + k * 2] = clamp(asin(clamp(-E1[0], -1, 1)), -1.15, 1.4); }
}
/** The face matrix ( cm, camera space, y up, looking down -z ) as a head in player space. */
export function placeHead(m, o) { const r = (i) => m[i];   // column major. Player = turned half round the vertical: x, z change sign
  const fx = r(8), fy = -r(9), fz = -r(10);                                                      // where the nose points: +z of the face, seen from the player's side
  o.yaw = atan2(fx, -fz); o.pitch = asin(clamp(-fy, -1, 1)); o.roll = atan2(-r(1), r(5)); o.x = -m[12] / 100; o.y = m[13] / 100; o.z = -m[14] / 100; return o; }

// One euro filter over a whole vector: calm when still, quick when it moves. Casiez 2012. Keeps the speed for looking a little ahead.
export class Euro {
  constructor(n, slow, beta, quat = false) { this.n = n; this.slow = slow; this.beta = beta; this.x = new Float64Array(n); this.v = new Float64Array(n); this.t = null; this.quat = quat; }
  reset() { this.t = null; }
  step(z, t, calm = 1) { const { x, v, n } = this; if (this.t === null || t - this.t > .5) { for (let i = 0; i < n; i++) { x[i] = z[i]; v[i] = 0; } this.t = t; return x; }
    const dt = max(1e-3, t - this.t), kd = 1 - exp(-2 * PI * 1.6 * dt); this.t = t; let s = 1; if (this.quat) { let d = 0; for (let i = 0; i < n; i++) d += x[i] * z[i]; s = d < 0 ? -1 : 1; }
    let sp = 0; for (let i = 0; i < n; i++) { const w = (z[i] * s - x[i]) / dt; v[i] += (w - v[i]) * kd; sp += v[i] * v[i]; } sp = sqrt(sp);
    for (let i = 0; i < n; i++) { const c = this.slow * calm + this.beta * (this.quat || n === 3 ? sp : abs(v[i])), k = 1 - exp(-2 * PI * c * dt); x[i] += (z[i] * s - x[i]) * k; }
    if (this.quat) { let l = 0; for (let i = 0; i < n; i++) l += x[i] * x[i]; l = 1 / sqrt(l || 1); for (let i = 0; i < n; i++) x[i] *= l; } return x; }
}

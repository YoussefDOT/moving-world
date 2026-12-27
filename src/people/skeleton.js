// skeleton.js - the bones of a person, 1.80 m tall. Metres, +Y up, +Z forward, +X the person's left. Everything rests with identity rotation: arms and legs hang straight down.
import { Rig, clamp, preZ } from '../life/rig.js';
// joints of the right hand of public/world/track/hand.bin ( fingers -Z, back +Y, thumb -X ) turned into a hanging hand: fingers down, palm to the thigh, thumb forward
const HAND = [[[-.0258, -.0147, -.0326], [-.0457, -.0238, -.0495], [-.0661, -.0388, -.0774]], [[-.0344, -.0002, -.0989], [-.0409, -.0030, -.1243], [-.0452, -.0099, -.1466]], [[-.0086, -.0009, -.1006], [-.0077, -.0025, -.1339], [-.0082, -.0089, -.1593]], [[.0117, .0012, -.0957], [.0173, .0003, -.1246], [.0204, -.0057, -.1485]], [[.0313, -.0002, -.0881], [.0370, -.0047, -.1094], [.0406, -.0097, -.1229]]];
export const LEN = { arm: .285, fore: .255, thigh: .437, shin: .420, ankle: .088, ball: .135, heel: .065, toe: .215 };
export const REST = { hipY: .945, pelvisY: .970, eye: [0, 1.68, .09], shoulder: 1.425 };
const bones = [['pelvis', null, 0, REST.pelvisY, 0], ['spine', 'pelvis', 0, 1.08, -.005], ['chest', 'spine', 0, 1.22, -.020], ['neck', 'chest', 0, 1.480, -.030], ['head', 'neck', 0, 1.575, -.005]];
for (const [S, s] of [['L', 1], ['R', -1]]) {
  bones.push(['clav' + S, 'chest', .025 * s, 1.425, -.010], ['arm' + S, 'clav' + S, .190 * s, 1.425, -.025], ['fore' + S, 'arm' + S, .190 * s, 1.140, -.025], ['hand' + S, 'fore' + S, .190 * s, .885, -.025]);
  bones.push(['thigh' + S, 'pelvis', .090 * s, REST.hipY, 0], ['shin' + S, 'thigh' + S, .090 * s, REST.hipY - LEN.thigh, 0], ['foot' + S, 'shin' + S, .090 * s, LEN.ankle, 0], ['toe' + S, 'foot' + S, .090 * s, .002, LEN.ball]);
}
for (const [S, s] of [['L', 1], ['R', -1]]) HAND.forEach((f, i) => f.forEach(([x, y, z], j) => bones.push([`f${i}${j}${S}`, j ? `f${i}${j - 1}${S}` : 'hand' + S, .190 * s + y * s, .885 + z, -.025 - x])));
bones.push(['glass', 'handR', -.190 + .034, .885 - .092, -.025 - .012], ['bag', 'pelvis', -.200, .985, -.030]);     // glass: its axis is +Z of the resting hand. bag: a satchel that swings at the hip
export const BONES = bones.map(([name, parent, x, y, z]) => ({ name, parent, p: [x, y, z] })), B = Object.fromEntries(BONES.map((b, i) => [b.name, i])), ROWS = BONES.length * 3;
export const PARENT = BONES.map((b) => b.parent === null ? -1 : B[b.parent]);

export class Skeleton extends Rig {
  constructor() { super({ bones: BONES }); }
  /** Two bones A, M to a point for joint C. The middle joint goes towards the pole ( px, py, pz ). front: which side of the limb the pole is on at rest ( knee +1, elbow -1 ). -> how far the point was out of reach */
  limb(A, M, C, x, y, z, px, py, pz, l1, l2, front, most = .9985) {
    const p = this.P, ax = p[A * 3], ay = p[A * 3 + 1], az = p[A * 3 + 2]; let ux = x - ax, uy = y - ay, uz = z - az; const D = Math.hypot(ux, uy, uz) || 1e-6; ux /= D; uy /= D; uz /= D;
    const d = clamp(D, Math.abs(l1 - l2) + .015, (l1 + l2) * most), k = px * ux + py * uy + pz * uz; let qx = px - ux * k, qy = py - uy * k, qz = pz - uz * k, q = Math.hypot(qx, qy, qz); if (q < 1e-5) { qx = -uy; qy = ux; qz = 0; q = Math.hypot(qx, qy) || 1; } qx /= q; qy /= q; qz /= q;
    const c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), s = Math.sqrt(1 - c * c), bx = ux * c + qx * s, by = uy * c + qy * s, bz = uz * c + qz * s;
    this.frame(A, bx, by, bz, qx * front, qy * front, qz * front); const mx = ax + bx * l1, my = ay + by * l1, mz = az + bz * l1; this.put(M, mx, my, mz);
    const ex = (ax + ux * d - mx) / l2, ey = (ay + uy * d - my) / l2, ez = (az + uz * d - mz) / l2, R = this.R[A], S = this.R[M];      // both bones turn about the same axis
    S[1] = -ex; S[4] = -ey; S[7] = -ez; S[0] = R[0]; S[3] = R[3]; S[6] = R[6]; S[2] = S[3] * S[7] - S[6] * S[4]; S[5] = S[6] * S[1] - S[0] * S[7]; S[8] = S[0] * S[4] - S[3] * S[1]; this.put(C, ax + ux * d, ay + uy * d, az + uz * d); return D - d;
  }
  // bone i hangs along ( dx, dy, dz ), its front towards ( fx, fy, fz )
  frame(i, dx, dy, dz, fx, fy, fz) {
    const R = this.R[i], k = fx * dx + fy * dy + fz * dz; fx -= dx * k; fy -= dy * k; fz -= dz * k; let l = Math.hypot(fx, fy, fz); if (l < 1e-6) { fx = 1; fy = fz = 0; l = 1; } fx /= l; fy /= l; fz /= l;
    R[1] = -dx; R[4] = -dy; R[7] = -dz; R[2] = fx; R[5] = fy; R[8] = fz; R[0] = R[4] * fz - R[7] * fy; R[3] = R[7] * fx - R[1] * fz; R[6] = R[1] * fy - R[4] * fx;
  }
  /** side 0 left, 1 right. curl: 0 straight .. 1 fist, for index middle ring little; thumb: how far it lies across the palm; spread */
  fingers(side, curl, thumb, spread) {
    const S = side ? 'R' : 'L', s = side ? 1 : -1, H = this.R[B['hand' + S]];
    for (let f = 0; f < 5; f++) { let k = B[`f${f}0${S}`]; for (let j = 0; j < 3; j++, k++) { this.hang(k); const R = this.R[k], P = j ? this.R[k - 1] : H; if (f) { const c = curl[f - 1]; preZ(R, P, s * c * (j === 0 ? 1.25 : j === 1 ? 1.55 : .95)); if (!j) spreadX(R, (f - 2.4) * .11 * spread); } else if (!j) thumbIn(R, P, s, thumb); else preZ(R, P, s * thumb * (j === 1 ? .35 : .45)); } }
  }
  /** Bone matrices as rows for the graphics card, relative to ( ox, oy, oz ) */
  rows(out, at, ox, oy, oz) { const r = this.rest, p = this.P; for (let i = 0; i < this.n; i++) { const R = this.R[i], x = r[i * 3], y = r[i * 3 + 1], z = r[i * 3 + 2]; for (let a = 0; a < 3; a++) { const o = at + i * 12 + a * 4, q = R[a * 3], t = R[a * 3 + 1], w = R[a * 3 + 2]; out[o] = q; out[o + 1] = t; out[o + 2] = w; out[o + 3] = p[i * 3 + a] - (a === 0 ? ox : a === 1 ? oy : oz) - q * x - t * y - w * z; } } }
}
const X = new Float64Array(9);
function spreadX(R, a) { const c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < 9; i += 3) { const y = R[i + 1], z = R[i + 2]; R[i + 1] = y * c + z * s; R[i + 2] = z * c - y * s; } }
function thumbIn(R, P, s, t) { preZ(X, P, s * t * .35); const a = s * t * .75, c = Math.cos(a), n = Math.sin(a); for (let i = 0; i < 9; i += 3) { const x = X[i], z = X[i + 2]; R[i] = x * c - z * n; R[i + 1] = X[i + 1]; R[i + 2] = z * c + x * n; } }

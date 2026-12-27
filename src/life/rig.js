// Bones without a scene graph. Every bone rests with identity rotation, so skin matrix = [ R | joint - R * rest ]. Rows, 12 floats per bone.
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const wrapPi = (a) => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };
export const TAU = Math.PI * 2, DEG = Math.PI / 180;
// critically damped spring value, exact step
export class Ease { constructor(w, x = 0) { this.w = w; this.x = x; this.v = 0; } to(t, dt, w = this.w) { const e = this.x - t, j = this.v + w * e, k = Math.exp(-w * dt); this.x = t + (e + j * dt) * k; this.v = (this.v - w * j * dt) * k; return this.x; } set(x) { this.x = x; this.v = 0; } }
// 3x3 helpers on plain arrays, row major
export const rotY = (o, a) => { const c = Math.cos(a), s = Math.sin(a); o[0] = c; o[1] = 0; o[2] = s; o[3] = 0; o[4] = 1; o[5] = 0; o[6] = -s; o[7] = 0; o[8] = c; return o; };
export const rotX = (o, a) => { const c = Math.cos(a), s = Math.sin(a); o[0] = 1; o[1] = 0; o[2] = 0; o[3] = 0; o[4] = c; o[5] = -s; o[6] = 0; o[7] = s; o[8] = c; return o; };
export const rotZ = (o, a) => { const c = Math.cos(a), s = Math.sin(a); o[0] = c; o[1] = -s; o[2] = 0; o[3] = s; o[4] = c; o[5] = 0; o[6] = 0; o[7] = 0; o[8] = 1; return o; };
const T = new Float64Array(9);
export const mul = (o, a, b) => { for (let r = 0; r < 9; r += 3) for (let c = 0; c < 3; c++) T[r + c] = a[r] * b[c] + a[r + 1] * b[3 + c] + a[r + 2] * b[6 + c]; o.set(T); return o; };
const A = new Float64Array(9);
export const preY = (o, R, a) => mul(o, R, rotY(A, a)), preX = (o, R, a) => mul(o, R, rotX(A, a)), preZ = (o, R, a) => mul(o, R, rotZ(A, a)); // o = R * rot
export class Rig {
  constructor(def) { this.def = def; this.n = def.bones.length; this.rest = new Float64Array(this.n * 3); this.i = {}; this.parent = def.bones.map((b) => b.parent == null ? -1 : def.bones.findIndex((c) => c.name === b.parent)); def.bones.forEach((b, i) => { this.rest.set(b.p, i * 3); this.i[b.name] = i; }); this.R = def.bones.map(() => new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1])); this.P = new Float64Array(this.n * 3); this.mat = new Float32Array(this.n * 12); this.prev = new Float32Array(this.n * 12); this.scale = 1; this.fresh = true; }
  // joint position of bone i when its parent k is already posed
  hang(i, k = this.parent[i]) { const R = this.R[k], r = this.rest, s = this.scale, x = r[i * 3] - r[k * 3], y = r[i * 3 + 1] - r[k * 3 + 1], z = r[i * 3 + 2] - r[k * 3 + 2], p = this.P; for (let a = 0; a < 3; a++) p[i * 3 + a] = p[k * 3 + a] + s * (R[a * 3] * x + R[a * 3 + 1] * y + R[a * 3 + 2] * z); }
  put(i, x, y, z) { this.P[i * 3] = x; this.P[i * 3 + 1] = y; this.P[i * 3 + 2] = z; }
  hide(i) { this.R[i].fill(0); }
  // world point of a rest-space point carried by bone i
  point(i, x, y, z, o) { const R = this.R[i], r = this.rest, s = this.scale; x -= r[i * 3]; y -= r[i * 3 + 1]; z -= r[i * 3 + 2]; for (let a = 0; a < 3; a++) o[a] = this.P[i * 3 + a] + s * (R[a * 3] * x + R[a * 3 + 1] * y + R[a * 3 + 2] * z); return o; }
  bake() { const m = this.mat, r = this.rest, s = this.scale; this.prev.set(m); for (let i = 0; i < this.n; i++) { const R = this.R[i], x = r[i * 3], y = r[i * 3 + 1], z = r[i * 3 + 2]; for (let a = 0; a < 3; a++) { const o = i * 12 + a * 4, p = R[a * 3] * s, q = R[a * 3 + 1] * s, t = R[a * 3 + 2] * s; m[o] = p; m[o + 1] = q; m[o + 2] = t; m[o + 3] = this.P[i * 3 + a] - p * x - q * y - t * z; } } if (this.fresh) { this.prev.set(m); this.fresh = false; } }
}

// stone-geo.js - real dry-stone geometry, no three.js. Every stone is its own bevelled, slightly wrong shape.
// A writer W fills two meshes from one layout: `skin` (bevelled stones, drawn near the eye) and `core` (one quad per stone set 3 cm
// deeper, always drawn, casts the shadows and fills the joints). Coordinates are world metres, stored relative to the chunk origin.
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), mix = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const hash = (x, y = 0, z = 0) => { let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x5f356495); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; };
export const rng = (seed) => { let s = hash(seed, 77, 3) || 1; const f = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; f.r = (a, b) => a + (b - a) * f(); f.g = () => (f() + f() + f()) / 1.5 - 1; f.i = (n) => Math.floor(f() * n); return f; };
const H1 = (x, y, z) => hash(x, y, z) / 2147483648 - 1;
export function noise(x, y, z) { // value noise, about -1..1
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let a = x - i, b = y - j, c = z - k; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); c = c * c * (3 - 2 * c);
  const p = H1(i, j, k), q = H1(i + 1, j, k), r = H1(i, j + 1, k), s = H1(i + 1, j + 1, k), t = H1(i, j, k + 1), u = H1(i + 1, j, k + 1), v = H1(i, j + 1, k + 1), w = H1(i + 1, j + 1, k + 1);
  const m = p + (q - p) * a, n = r + (s - r) * a, o = t + (u - t) * a, e = v + (w - v) * a, f = m + (n - m) * b, g = o + (e - o) * b; return f + (g - f) * c;
}
export const fbm = (x, y, z) => noise(x, y, z) * .6 + noise(x * 2.1 + 5, y * 2.1, z * 2.1) * .3 + noise(x * 4.3, y * 4.3 + 9, z * 4.3) * .15;

export const LAYER = { stone: 0, brown: 1, dark: 2, lichen: 3, moss: 4, plank: 5, bark: 6, metal: 7 };

export class Mesh32 { // growable vertex store. sa = tone, moss, joint, lichen. sb = layer, damp, hue, sky
  constructor(n = 4096) { this.cap = n; this.vc = this.ic = 0; this.p = new Float32Array(n * 3); this.n = new Int8Array(n * 4); this.t = new Float32Array(n * 2); this.a = new Uint8Array(n * 4); this.b = new Uint8Array(n * 4); this.i = new Uint32Array(n * 6); this.c = null; }   // c = place on the stone's face and its half size, for joints drawn by the shader (core only)
  room(v, i) {
    if (this.vc + v > this.cap) { const c = this.cap = Math.max(this.cap * 2, this.vc + v), g = (o, k, T) => { const q = new T(c * k); q.set(o); return q; }; this.p = g(this.p, 3, Float32Array); this.n = g(this.n, 4, Int8Array); this.t = g(this.t, 2, Float32Array); this.a = g(this.a, 4, Uint8Array); this.b = g(this.b, 4, Uint8Array); if (this.c) this.c = g(this.c, 4, Uint8Array); }
    if (this.ic + i > this.i.length) { const q = new Uint32Array(Math.max(this.i.length * 2, this.ic + i)); q.set(this.i); this.i = q; }
  }
  tri(a, b, c) { const i = this.i; i[this.ic++] = a; i[this.ic++] = b; i[this.ic++] = c; }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
}

const O = [0, 0, 0], B = new Float64Array(9), PU = new Float64Array(16), PV = new Float64Array(16), RU = new Float64Array(16), RV = new Float64Array(16);
let rs = 1; const seedR = (s) => { rs = hash(s, 911) || 1; }, R = () => { rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5; return (rs >>> 0) / 4294967296; };

const ONCE = { on: false, k: 0, k2: 0, k3: 0 };
export class Writer {
  // ground(x, z) -> height or null; sky(x, y, z) -> 0..1 visible sky for the ambient light
  constructor({ x = 0, y = 0, z = 0, skin = false, core = false, ground = null } = {}) {
    this.ox = x; this.oy = y; this.oz = z; this.skin = skin ? new Mesh32(16384) : null; this.core = core ? new Mesh32(2048) : null; if (this.core) this.core.c = new Uint8Array(2048 * 4); this.eu = this.ev = 0; this.ew = this.eh = 2.55; this.ground = ground; this.sky = null; this.T = null; this.once = null; this.first = core;
    this.s = { tone: .5, moss: 0, lichen: 0, damp: 0, hue: .5, layer: 0, sky: 1, vary: 1 };
  }
  set(o) { Object.assign(this.s, o); return this; }
  // one vertex in world space. tone and hue are the stone's own values (0..1)
  v(M, x, y, z, nx, ny, nz, u, v, joint, tone, hue) {
    if (this.T) { const T = this.T, a = x, b = y, c = z, d = nx, e = ny, f = nz; x = T[0] * a + T[1] * b + T[2] * c + T[3]; y = T[4] * a + T[5] * b + T[6] * c + T[7]; z = T[8] * a + T[9] * b + T[10] * c + T[11]; nx = T[0] * d + T[1] * e + T[2] * f; ny = T[4] * d + T[5] * e + T[6] * f; nz = T[8] * d + T[9] * e + T[10] * f; }   // rigid 3x4, for fallen pieces
    const i = M.vc++, s = this.s, i3 = i * 3, i4 = i * 4, l = 127 / (Math.hypot(nx, ny, nz) || 1), g = this.ground ? y - this.ground(x, z) : 9;
    M.p[i3] = x - this.ox; M.p[i3 + 1] = y - this.oy; M.p[i3 + 2] = z - this.oz; M.n[i4] = nx * l; M.n[i4 + 1] = ny * l; M.n[i4 + 2] = nz * l; M.t[i * 2] = u; M.t[i * 2 + 1] = v;
    const up = ny * l / 127, wall = 1 - .85 * Math.max(0, up), low = g < 1 ? (1 - Math.max(g, 0)) * wall : 0, C = this.once, k = C && C.on ? C.k : noise(x * .83, y * .83, z * .83), k2 = C && C.on ? C.k2 : noise(x * 2.7 + 31, y * 2.7, z * 2.7), k3 = C && C.on ? C.k3 : noise(x * .6 + 50, y * .6, z * .6); if (C && !C.on) { C.k = k; C.k2 = k2; C.k3 = k3; C.on = true; }   // coarse stones weather as a whole
    const moss = s.moss + (.24 * k + .16 * k2 + low * low * .30) * s.vary + (up > 0 ? up * .16 : up * .30), lich = s.lichen + (.34 * k3 + .2 * k2) * s.vary, q = s.wl === undefined ? 9 : y - s.wl + .025 * k2, damp = Math.max(s.damp + low * low * .42 + .1 * k * low, q < .1 ? (1 - smooth(-.005, .1, q)) * .96 : 0);   // wl = level of the water the stone stands in: wet and dark up to a hand's breadth over it
    M.a[i4] = clamp(q < 0 ? tone * .72 : tone) * 255; M.a[i4 + 1] = clamp(moss) * 255; M.a[i4 + 2] = clamp(joint * (g < .22 ? 1 - (.32 - 1.45 * Math.max(g, 0)) * wall : 1)) * 255; M.a[i4 + 3] = clamp(lich) * 255;
    M.b[i4] = s.layer; M.b[i4 + 1] = clamp(damp) * 255; M.b[i4 + 2] = clamp(hue) * 255; M.b[i4 + 3] = clamp(this.sky ? this.sky(x, y, z, nx, ny, nz) : s.sky) * 255;
    if (M.c) { M.c[i4] = (this.eu + 1) * 127.5; M.c[i4 + 1] = (this.ev + 1) * 127.5; M.c[i4 + 2] = Math.min(255, this.ew * 100); M.c[i4 + 3] = Math.min(255, this.eh * 100); }
    return i;
  }

  // ------------------------------------------------------------------ stones laid on a surface
  // S(u, v, out9) fills position (0..2 not used), returns basis: S.p(u, v, O) position at depth 0, S.b(u, v, B) = tu, tv, n
  patch(S, q, o) {
    const w = q.u1 - q.u0, h = q.v1 - q.v0; if (w < .02 || h < .02) return; const m = Math.min(w, h), uc = (q.u0 + q.u1) / 2, vc = (q.v0 + q.v1) / 2, s = this.s;
    seedR(q.r); const tone = s.tone + (R() + R() - 1) * o.toneVar, hue = s.hue + (R() + R() - 1) * .42, ou = R() * 9, ov = R() * 9, rot = R() < .3, sc = o.scale * (.8 + R() * .5);
    S.b(uc, vc, B); const tu = [B[0], B[1], B[2]], tv = [B[3], B[4], B[5]], n = [B[6], B[7], B[8]];
    const C = this.core; if (C) { this.once = ONCE; ONCE.on = false; C.room(4, 6); const e = .003, d = -o.inset, P = [[q.u0 - e, q.v0 - e], [q.u1 + e, q.v0 - e], [q.u1 + e, q.v1 + e], [q.u0 - e, q.v1 + e]].map(([u, v], k) => { this.eu = k === 1 || k === 2 ? 1 : -1; this.ev = k > 1 ? 1 : -1; this.ew = w / 2; this.eh = h / 2; S.b(u, v, B); const n = [B[6], B[7], B[8]]; S.p(u, v, O); return this.v(C, O[0] + n[0] * d, O[1] + n[1] * d, O[2] + n[2] * d, n[0], n[1], n[2], (rot ? v : u) * sc + ou, (rot ? u : v) * sc + ov, .86, tone, hue); }); C.quad(...P); this.once = null; this.eu = this.ev = 0; this.ew = this.eh = 2.55; }
    const M = this.skin; if (!M) return;
    const g = o.gap * (.5 + R()), bev = Math.min(o.bevel * (.7 + R() * .7), m * .3), rel = (R() - .42) * o.relief, au = (R() - .5) * o.tilt, av = (R() - .5) * o.tilt, bulge = R() * o.bulge * Math.min(1, m * 4); let np = 0;
    const put = (u, v) => { PU[np] = u; PV[np++] = v; }, J = Math.min(o.jitter, m * .13);
    for (let k = 0; k < 4; k++) { // corners counter-clockwise from the lower left, each cut by a random amount
      const r = k === 1 || k === 2, t = k > 1, cu = (r ? q.u1 - g - R() * J : q.u0 + g + R() * J), cv = (t ? q.v1 - g - R() * J : q.v0 + g + R() * J), c = Math.min(m * .30, .008 + o.corner * R() * (R() < .2 ? 2.2 : 1)), c2 = c * (.6 + R() * .8), su = r ? -1 : 1, sv = t ? -1 : 1;
      if (k === 0) { put(cu, cv + c2 * sv); put(cu + c * su, cv); if (w > .42) put(uc + (R() - .5) * w * .3, q.v0 + g + R() * J * 1.2); } else if (k === 1) { put(cu + c * su, cv); put(cu, cv + c2 * sv); if (h > .30) put(q.u1 - g - R() * J * 1.2, vc + (R() - .5) * h * .3); }
      else if (k === 2) { put(cu, cv + c2 * sv); put(cu + c * su, cv); if (w > .42) put(uc + (R() - .5) * w * .3, q.v1 - g - R() * J * 1.2); } else { put(cu + c * su, cv); put(cu, cv + c2 * sv); if (h > .30) put(q.u0 + g + R() * J * 1.2, vc + (R() - .5) * h * .3); }
    }
    for (let i = 0; i < np; i++) { const a = PU[(i + np - 1) % np], b = PU[(i + 1) % np], c = PV[(i + np - 1) % np], d = PV[(i + 1) % np]; let x = d - c, y = a - b; const l = Math.hypot(x, y) || 1; RU[i] = x / l; RV[i] = y / l; }
    const fine = o.fine && m > .16, rings = fine ? 3 : 2; M.room(np * rings + 1, np * 6 * rings); const base = M.vc;
    const at = (u, v, d, nu, nv, nn, joint, eu = 0, ev = 0) => { S.p(u, v, O); const k = d + au * (u - uc) + av * (v - vc), px = O[0] + n[0] * k, py = O[1] + n[1] * k, pz = O[2] + n[2] * k; nu -= au; nv -= av; return this.v(M, px, py, pz, n[0] * nn + tu[0] * nu + tv[0] * nv, n[1] * nn + tu[1] * nu + tv[1] * nv, n[2] * nn + tu[2] * nu + tv[2] * nv, (rot ? v + ev : u + eu) * sc + ou, (rot ? u + eu : v + ev) * sc + ov, joint, tone, hue); };   // eu, ev: the texture runs on over the rounded edge
    for (let i = 0; i < np; i++) at(PU[i] + RU[i] * g * .9, PV[i] + RV[i] * g * .9, -o.depth, RU[i], RV[i], .22, o.dark ?? .10, RU[i] * (o.depth + rel), RV[i] * (o.depth + rel));
    if (fine) for (let i = 0; i < np; i++) at(PU[i], PV[i], rel - bev * .85, RU[i] * .74, RV[i] * .74, .68, o.rim ?? .66, RU[i] * bev * .5, RV[i] * bev * .5);
    for (let i = 0; i < np; i++) { const du = PU[i] - uc, dv = PV[i] - vc, b = bev * (.75 + R() * .6), iu = Math.sign(du) * Math.min(b, Math.abs(du) * .5), iv = Math.sign(dv) * Math.min(b, Math.abs(dv) * .5); at(PU[i] - iu, PV[i] - iv, rel + (R() - .5) * .006, RU[i] * .26, RV[i] * .26, .96, 1); }
    const c = at(uc + (R() - .5) * w * .2, vc + (R() - .5) * h * .2, rel + bulge, 0, 0, 1, 1);
    for (let r = 0; r < rings - 1; r++) for (let i = 0; i < np; i++) { const j = (i + 1) % np, a = base + r * np; M.quad(a + i, a + j, a + np + j, a + np + i); }
    const f = base + (rings - 1) * np; for (let i = 0; i < np; i++) M.tri(f + i, f + (i + 1) % np, c);
  }
  surface(S, list, o = {}) { const p = { ...PATCH, ...o }; for (const q of list) if (!q.block) this.patch(S, q, p); }

  // ------------------------------------------------------------------ one free block: half sizes hx (length), hy (height), hz (depth)
  block(o) {
    const { x, y, z, hx, hy, hz, yaw = 0, pitch = 0, roll = 0, seed = 1, bevel = .03, amp = .012, jit = .03, step = .3, wear = 0, skip = 0, scale = .9, tone, sag = 0, along = 0, coreInset = .02, board = null, chip = 0 } = o, s = this.s;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    // columns of Ry * Rx * Rz
    const m0 = cy * cr + sy * sp * sr, m1 = cp * sr, m2 = -sy * cr + cy * sp * sr, m3 = -cy * sr + sy * sp * cr, m4 = cp * cr, m5 = sy * sr + cy * sp * cr, m6 = sy * cp, m7 = -sp, m8 = cy * cp;
    const rn = rng(seed), to = tone ?? s.tone + rn.g() * .20 * s.vary, hu = s.hue + rn.g() * .3, ou = rn() * 9, ov = rn() * 9, C8 = Array.from({ length: 24 }, () => rn.g() * jit), H = [hx, hy, hz], CI = o.stack === 'top' ? [.004, .034, .036] : o.stack ? [.036, -.003, .036] : [coreInset, coreInset, coreInset];   // stack: laid on others, so the core closes the bed joint; everywhere else it stays behind the rounded edges of the real stone
    // chip: that many corners or edges knocked off by a plane, so that a loose block has broken faces and not only rounded ones
    const cut = []; for (let i = 0; i < chip; i++) { const n = [rn.g() + (rn() < .5 ? -.8 : .8), rn() * 1.1 - .15, rn.g() + (rn() < .5 ? -.8 : .8)], l = Math.hypot(...n), m = n.map((v) => v / l); cut.push([...m, (Math.abs(m[0]) * hx + Math.abs(m[1]) * hy + Math.abs(m[2]) * hz) * rn.r(.60, .84)]); }
    const shape = (a, b, c, k) => { const u = (a / hx + 1) / 2, v = (b / hy + 1) / 2, w = (c / hz + 1) / 2; return mix(mix(mix(C8[k], C8[k + 3], u), mix(C8[k + 6], C8[k + 9], u), v), mix(mix(C8[k + 12], C8[k + 15], u), mix(C8[k + 18], C8[k + 21], u), v), w); };
    const emit = (M, full) => {
      const b = full ? Math.min(bevel, hx * .45, hy * .45, hz * .45) : 0;
      for (let f = 0; f < 6; f++) { if (skip >> f & 1) continue; const ax = f >> 1, sg = f & 1 ? -1 : 1, ia = (ax + 1) % 3, ib = (ax + 2) % 3, ha = H[ia], hb = H[ib], hn = H[ax];   // faces: 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z
        const line = (h, k) => { if (!full) return [-h + CI[k], h - CI[k]]; const n = Math.max(1, Math.round(2 * (h - b) / step)), l = [-h]; for (let i = 0; i <= n; i++) l.push(-(h - b) + 2 * (h - b) * i / n); l.push(h); return l; };
        const A = line(ha, ia), Bv = line(hb, ib), na = A.length, nb = Bv.length; M.room(na * nb, (na - 1) * (nb - 1) * 6); const base = M.vc;
        for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) {
          const q = [0, 0, 0]; q[ax] = sg * (full ? hn : hn - CI[ax]); q[ia] = A[i]; q[ib] = Bv[j]; const e = [0, 0, 0]; let jo = 1;
          if (full) { let l = 0; const c = [0, 0, 0]; for (let k = 0; k < 3; k++) { c[k] = clamp(q[k], -(H[k] - b), H[k] - b); e[k] = q[k] - c[k]; l += e[k] * e[k]; } l = Math.sqrt(l) || 1; for (let k = 0; k < 3; k++) { e[k] /= l; q[k] = c[k] + e[k] * b; }
            const F = o.freq ?? 2.2, sx = seed * 1.7, d = (a, c2, d2) => fbm(a * F + sx, c2 * F, d2 * F - sx) * amp, d0 = d(q[0], q[1], q[2]), E = .04, gx = (d(q[0] + E, q[1], q[2]) - d0) / E, gy = (d(q[0], q[1] + E, q[2]) - d0) / E, gz = (d(q[0], q[1], q[2] + E) - d0) / E, gn = gx * e[0] + gy * e[1] + gz * e[2];
            const p = [q[0] + e[0] * d0, q[1] + e[1] * d0, q[2] + e[2] * d0]; e[0] -= gx - gn * e[0]; e[1] -= gy - gn * e[1]; e[2] -= gz - gn * e[2];
            if (wear && e[1] > .5) { const wx = clamp(1 - (q[0] / (hx * .62)) ** 2), wz = clamp(1 - (q[2] / hz) ** 2 * .35), k = wear * wx * wx * wz; p[1] -= k; e[0] -= 4 * wear * wx * q[0] / (hx * hx * .38); }
            q[0] = p[0]; q[1] = p[1]; q[2] = p[2]; jo = (i === 0 || j === 0 || i === na - 1 || j === nb - 1) ? .82 : 1; } else e[ax] = sg;
          let px = q[0] + shape(q[0], q[1], q[2], 0), py = q[1] + shape(q[0], q[1], q[2], 1) - (sag ? sag * (1 - (q[0] / hx) ** 2) : 0), pz = q[2] + shape(q[0], q[1], q[2], 2);
          for (const [a, b2, c2, d] of cut) { const m = px * a + py * b2 + pz * c2 - d + (full ? 0 : .025); if (m > 0) { const t = Math.min(1, m / .03) * .9, r = full ? noise(px * 9 + seed, py * 9, pz * 9) * .012 : 0; px -= a * (m - r); py -= b2 * (m - r); pz -= c2 * (m - r); e[0] += (a - e[0]) * t; e[1] += (b2 - e[1]) * t; e[2] += (c2 - e[2]) * t; } }
          let u, v; if (board) { const l = ax === 0 ? q[2] + 3 : q[0]; u = l * board.k + ou; const c = ax === 1 ? q[2] / hz : q[1] / hy; v = board.v0 + (board.v1 - board.v0) * (.5 + .46 * c); } else { u = (ax === 0 ? q[2] : q[0]) * scale + ou; v = -(ax === 1 ? q[2] : q[1]) * scale + ov; if (along) { const t = u; u = v; v = t; } }
          if (!full) { this.eu = i ? 1 : -1; this.ev = j ? 1 : -1; this.ew = ha; this.eh = hb; }
          this.v(M, x + px * m0 + py * m3 + pz * m6, y + px * m1 + py * m4 + pz * m7, z + px * m2 + py * m5 + pz * m8, e[0] * m0 + e[1] * m3 + e[2] * m6, e[0] * m1 + e[1] * m4 + e[2] * m7, e[0] * m2 + e[1] * m5 + e[2] * m8, u, v, jo * (o.joint ?? 1), to, hu);
        }
        for (let j = 0; j < nb - 1; j++) for (let i = 0; i < na - 1; i++) { const a = base + j * na + i, c = a + na; sg > 0 ? M.quad(a, a + 1, c + 1, c) : M.quad(a, c, c + 1, a + 1); }
      }
    };
    if (this.core && !o.noCore) { this.once = ONCE; ONCE.on = false; emit(this.core, false); this.once = null; this.eu = this.ev = 0; this.ew = this.eh = 2.55; } if (this.skin) emit(this.skin, true);
  }
  // one natural flat stone lying on the ground: irregular outline, dished or domed top, broken edge. y = top. hx along local x, hz along local z, h = thickness
  slab(o) {
    const { x, y, z, hx, hz, h = .16, yaw = 0, pitch = 0, roll = 0, seed = 1, sq = 4, irr = .07, bevel = .03, amp = .010, wear = 0, seg = 18, scale = .8, flare = .02, tone, poly = 0, ledge = 0, under = false } = o, s = this.s, rn = rng(seed), to = tone ?? s.tone + rn.g() * .22 * s.vary, hu = s.hue + rn.g() * .3, ou = rn() * 9, ov = rn() * 9, cy = Math.cos(yaw), sy = Math.sin(yaw), tx = Math.tan(roll), tz = Math.tan(pitch), k0 = rn() * 50, cut = rn() * 6.28, cw = rn.r(.25, .6), cd = rn() < .55 ? rn.r(.05, .16) : 0, sides = Array.from({ length: poly }, (_, i) => [(i + .5 + rn.g() * .34) / poly * 6.2831853, rn.r(.80, 1.05)]);   // poly: a flat stone split along its joints, with that many sides
    const R = (a) => { const c = Math.abs(Math.cos(a)), d = Math.abs(Math.sin(a)); let r = 0; if (poly) { for (const [t, w] of sides) { const k = Math.cos(a - t); if (k > 0) r += (k / w) ** 16; } r = r ** (-1 / 16); } else r = (c ** sq + d ** sq) ** (-1 / sq); let da = a - cut; da = Math.atan2(Math.sin(da), Math.cos(da)); return r * (1 + irr * (noise(Math.cos(a) * 1.6 + k0, Math.sin(a) * 1.6, 3) + .5 * noise(Math.cos(a) * 4.5 + k0, Math.sin(a) * 4.5, 8)) - cd * Math.max(0, 1 - Math.abs(da) / cw)); };
    const top = (a, b) => amp * noise((a + k0) * 1.9, (b - k0) * 1.9, 5) + amp * .5 * noise((a - k0) * 5, (b + k0) * 5, 2) - wear * clamp(1 - (a / (hx * .6)) ** 2) * clamp(1 - (b / hz) ** 2 * .4) + a * tx + b * tz;
    const sink = .010 + wear + amp * .8, emit = (M, n, full) => { const mn = Math.min(hx, hz), prof = full && ledge ? [[.55, 0, 0, 1], [1 - bevel / mn, 0, .12, 1], [1 - bevel * .28 / mn, bevel * .30, .72, 1], [1, bevel, 1, .97], [.99, ledge * .94, 1, .72], [1.05, ledge + .012, .25, .9], [1.08, ledge + .05, .95, .92], [1.06 + flare * .6, (ledge + h) / 2 + .03, 1, .8], [1.05 + flare, h, 1, .5]] : full ? [[.5, 0, 0, 1], [1 - bevel / Math.min(hx, hz), 0, .12, 1], [1 - bevel * .28 / Math.min(hx, hz), bevel * .30, .72, 1], [1, bevel, 1, .95], [1 + flare * .6, bevel + (h - bevel) * .45, 1, .8], [1 + flare, h, 1, .45]] : [[.955, .006, 0, .95], [.975, h, 1, .7]], m = prof.length; M.room(1 + n * m + (full ? 0 : n), n * 3 + n * 6 * (m - 1) + 6);
      const V = (a, b, d, nx, ny, nz, jo, ex, ez) => { const Y = d === 0 || !full ? top(a, b) - (full ? 0 : sink) - d : top(a, b) - d; return this.v(M, x + a * cy + b * sy, y + Y, z - a * sy + b * cy, nx * cy + nz * sy, ny, -nx * sy + nz * cy, (a + ex) * scale + ou, (b + ez) * scale + ov, jo, to, hu); };
      const c = V(0, 0, 0, -tx, 1, -tz, 1, 0, 0), base = M.vc; for (let j = 0; j < m; j++) { const [q, d, nn, jo] = prof[j]; for (let i = 0; i < n; i++) { const a = i / n * 6.2831853, r = (full ? R(a) : Math.min(R(a), R(a - .2), R(a + .2), R(a - .39), R(a + .39))) * q * (full && j > 3 ? 1 + (.05 + flare * .3) * noise(Math.cos(a) * 3.4 + k0, Math.sin(a) * 3.4, j * 2.1) * Math.min(j - 3, 2.5) * mn / Math.hypot(Math.cos(a) * hx, Math.sin(a) * hz) : 1), px = Math.cos(a) * r * hx, pz = Math.sin(a) * r * hz; let ex = Math.cos(a) / hx, ez = Math.sin(a) / hz; const l = Math.hypot(ex, ez) || 1; ex /= l; ez /= l; let gx = 0, gz = 0; if (j < 2 && full) { const e = .05; gx = (top(px + e, pz) - top(px - e, pz)) / (2 * e); gz = (top(px, pz + e) - top(px, pz - e)) / (2 * e); } const up = Math.sqrt(Math.max(0, 1 - nn * nn)); V(px, pz, d, ex * nn - gx * up, up, ez * nn - gz * up, jo, ex * d * 1.2, ez * d * 1.2); } }
      for (let i = 0; i < n; i++) M.tri(c, base + (i + 1) % n, base + i); for (let j = 0; j < m - 1; j++) for (let i = 0; i < n; i++) { const a = base + j * n + i, b = base + j * n + (i + 1) % n; M.quad(a, b, b + n, a + n); }
      if (under) { M.room(n + 1, n * 3); const w = base + (m - 1) * n, q = M.vc; for (let i = 0; i < n; i++) { const k = (w + i) * 3; this.v(M, M.p[k] + this.ox, M.p[k + 1] + this.oy + (full ? 0 : .03), M.p[k + 2] + this.oz, 0, -1, 0, M.p[k] * scale, M.p[k + 2] * scale, .7, to, hu); } for (let i = 1; i < n - 1; i++) M.tri(q, q + i, q + i + 1); } };   // under: seen from below as well (a lip, a shelf)
    if (this.core && !o.noCore) { this.once = ONCE; ONCE.on = false; emit(this.core, 8, false); this.once = null; } if (this.skin) emit(this.skin, Math.max(8, Math.round(seg / 8) * 8), true);
  }
  // any curved surface of rings: at(j, i) -> arguments of v() without the mesh. Each ring closes on itself. The core lies `low` metres deeper
  rings({ rings, seg, at, low = .035 }) { for (const M of [this.core, this.skin]) if (M) { M.room((rings + 1) * seg, rings * seg * 6); const base = M.vc; for (let j = 0; j <= rings; j++) for (let i = 0; i < seg; i++) { const q = at(j, i, M === this.core); if (M === this.core) q[1] -= low; this.v(M, ...q); } for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const p = base + j * seg + i, q = base + j * seg + (i + 1) % seg; M.quad(p, q, q + seg, p + seg); } } }
  // a grown limb through any number of points, without joints: P = [[x, y, z] ...], rad(f) = radius at 0..1. Grain along its length, shallow flutes, ends closed to a point
  limb(P, rad, { seed = 1, seg = 12, tone, k = .5 } = {}) {
    const n = P.length - 1, L = [0]; for (let i = 0; i < n; i++) L.push(L[i] + Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1], P[i + 1][2] - P[i][2])); const len = L[n], rings = Math.max(3, Math.min(48, Math.round(len / .11))), to = tone ?? this.s.tone, F = [];
    for (let j = 0, i = 0; j <= rings; j++) { const s = j / rings * len; while (i < n - 1 && L[i + 1] < s) i++; const t = clamp((s - L[i]) / (L[i + 1] - L[i] || 1)), p = P[i], q = P[i + 1], o = P[Math.max(0, i - 1)], r = P[Math.min(n, i + 2)], c = [0, 1, 2].map((e) => { const a = p[e], b = q[e], m0 = (b - o[e]) / 2, m1 = (r[e] - a) / 2, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b + (t3 - t2) * m1; }); F.push(c); }
    const T = F.map((c, j) => { const a = F[Math.max(0, j - 1)], b = F[Math.min(rings, j + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l]; }); let U = Math.abs(T[0][1]) > .8 ? [1, 0, 0] : [0, 1, 0]; const old = this.s.layer, row = BOARDS[seed % 3]; this.s.layer = LAYER.plank;
    const B2 = T.map((t) => { const d = U[0] * t[0] + U[1] * t[1] + U[2] * t[2]; U = [U[0] - t[0] * d, U[1] - t[1] * d, U[2] - t[2] * d]; const l = Math.hypot(...U) || 1; U = U.map((v) => v / l); return [U, [t[1] * U[2] - t[2] * U[1], t[2] * U[0] - t[0] * U[2], t[0] * U[1] - t[1] * U[0]]]; });
    this.rings({ rings, seg, low: 0, at: (j, i, core) => { const f = j / rings, a = i / seg * 6.2831853, c = Math.cos(a), d = Math.sin(a), [u, v] = B2[j], end = j === 0 || j === rings, flute = 1 + .10 * noise(c * 1.7 + seed, d * 1.7, f * len * .8) + .05 * noise(c * 5 + seed, d * 5, f * len * .5), r = end ? .003 : Math.max(.004, rad(f) * flute * (core ? .90 : 1)), e = end ? .8 : 0, g = j === 0 ? -1 : 1, x = u[0] * c + v[0] * d, y = u[1] * c + v[1] * d, z = u[2] * c + v[2] * d; return [F[j][0] + x * r, F[j][1] + y * r, F[j][2] + z * r, x + T[j][0] * g * e, y + T[j][1] * g * e, z + T[j][2] * g * e, f * len * k + seed * .37, row[0] + (row[1] - row[0]) * (.06 + .88 * Math.abs(i / seg * 2 - 1)), .92 + .3 * (flute - 1), to + .5 * (flute - 1), this.s.hue]; } }); this.s.layer = old; }
  // one water-worn pebble: half sizes rx, ry, rz
  pebble({ x, y, z, rx, ry, rz, yaw = 0, seed = 1, tone, noCore = false }) {
    const s = this.s, rn = rng(seed), to = tone ?? s.tone + rn.g() * .3, hu = s.hue + rn.g() * .5, ou = rn() * 9, ov = rn() * 9, c = Math.cos(yaw), d = Math.sin(yaw), emit = (M, n, m) => { M.room((m + 1) * n, m * n * 6); const base = M.vc; for (let j = 0; j <= m; j++) for (let i = 0; i < n; i++) { const t = j / m * 2.2, a = i / n * 6.2831853, st = Math.sin(t), X = Math.cos(a) * st, Y = Math.cos(t), Z = Math.sin(a) * st, k = 1 + .10 * noise(X * 1.6 + seed % 91, Y * 1.6, Z * 1.6), nx = X / rx, nz = Z / rz; this.v(M, x + (X * rx * c + Z * rz * d) * k, y + Y * ry * k, z + (-X * rx * d + Z * rz * c) * k, nx * c + nz * d, Y / ry, -nx * d + nz * c, X * rx * 1.3 + ou, Z * rz * 1.3 + Y * ry + ov, 1, to, hu); } for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const p = base + j * n + i, q = base + j * n + (i + 1) % n; M.quad(p, q, q + n, p + n); } };
    if (this.core && !noCore) emit(this.core, 5, 2); if (this.skin) emit(this.skin, 9, 5);
  }
  // a cut mark: one dark quad just proud of a face that looks along local +z. hx, hy half sizes
  decal({ x, y, z, hx, hy, yaw = 0, pitch = 0, roll = 0, tone = .1, joint = .1, out = .002 }) {
    const M = this.skin; if (!M) return; const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll), n = [sy * cp, -sp, cy * cp]; M.room(4, 6); const b = M.vc;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const a = u * hx * cr - v * hy * sr, c = u * hx * sr + v * hy * cr; this.v(M, x + a * cy + c * sy * sp + n[0] * out, y + c * cp + n[1] * out, z - a * sy + c * cy * sp + n[2] * out, n[0], n[1], n[2], (x + a) * .8, y + c, joint, tone, this.s.hue); } M.quad(b, b + 1, b + 2, b + 3); }
  // flat ground piece: four corners [x, z] counter-clockwise from above at height y
  plate({ c, y, scale = .5, joint = .9, tone = .5 }) { for (const M of [this.core, this.skin]) if (M) { M.room(4, 6); const v = c.map((p) => this.v(M, p[0], y - (M === this.core ? .03 : 0), p[1], 0, 1, 0, p[0] * scale, p[1] * scale, joint, tone, this.s.hue)); M.quad(v[0], v[1], v[2], v[3]); } }
  // any four points, counter-clockwise seen from the side of normal n. A backing behind loose work, so that no daylight shows through
  quad({ p, n, joint = .2, tone = .25, scale = .6 }) { for (const M of [this.core, this.skin]) if (M) { M.room(4, 6); const v = p.map((q) => this.v(M, q[0], q[1], q[2], n[0], n[1], n[2], (q[0] + q[2]) * scale, q[1] * scale, joint, tone, this.s.hue)); M.quad(v[0], v[1], v[2], v[3]); } }
  // turned vessel: profile [[radius, y] ...] from the outer foot up over the rim and down inside
  lathe(x, y, z, prof, { seg = 20, tone = .5, layer = this.s.layer, k = .6 } = {}) {
    const old = this.s.layer; this.s.layer = layer; const emit = (M, sg) => { const n = prof.length; M.room(n * (sg + 1), (n - 1) * sg * 6); const base = M.vc;
      for (let j = 0; j < n; j++) { const a = prof[Math.max(0, j - 1)], b = prof[Math.min(n - 1, j + 1)], dr = b[0] - a[0], dy = b[1] - a[1]; for (let i = 0; i <= sg; i++) { const t = i / sg * 6.2831853, c = Math.cos(t), d = Math.sin(t); this.v(M, x + c * prof[j][0], y + prof[j][1], z + d * prof[j][0], c * dy, -dr, d * dy, i / sg * Math.max(1, Math.round(2 * k)), j * .11 * k, prof[j][2] ?? 1, tone, this.s.hue); } }
      for (let j = 0; j < n - 1; j++) for (let i = 0; i < sg; i++) { const a = base + j * (sg + 1) + i, b = a + sg + 1; M.quad(a, b, b + 1, a + 1); } };
    const wide = Math.max(...prof.map((q) => q[0])); if (this.core) emit(this.core, wide > .6 ? 22 : 8); if (this.skin) emit(this.skin, seg); this.s.layer = old; }
  // sawn timber: a block with board grain along its length (local x)
  timber(o) { const L = this.s.layer; this.s.layer = LAYER.plank; const k = o.boardRow ?? hash(o.seed ?? 1, 5) % BOARDS.length, b = BOARDS[k]; this.block({ bevel: .006, amp: .004, jit: .006, step: .5, coreInset: .006, board: { k: .5, v0: b[0], v1: b[1] }, ...o }); this.s.layer = L; }
  // round timber or post from a to b
  log(a, b, r0, r1 = r0, { seed = 1, seg = 10, rings = 0, layer = LAYER.bark, caps = true, tone, k = .7, bend = 0 } = {}) {
    const s = this.s, old = s.layer, dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz), t = [dx / len, dy / len, dz / len], ref = Math.abs(t[1]) > .9 ? [1, 0, 0] : [0, 1, 0]; let ux = t[1] * ref[2] - t[2] * ref[1], uy = t[2] * ref[0] - t[0] * ref[2], uz = t[0] * ref[1] - t[1] * ref[0]; const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul; const vx = uy * t[2] - uz * t[1], vy = uz * t[0] - ux * t[2], vz = ux * t[1] - uy * t[0];
    const n = rings || Math.max(1, Math.round(len / .8)), to = tone ?? s.tone + (hash(seed, 3) % 100 / 100 - .5) * .2, ou = hash(seed) % 97 / 9, emit = (M, sg, nr, ins) => { s.layer = layer; M.room((sg + 1) * (nr + 1) + 2 * (sg + 2), sg * nr * 6 + sg * 6); const base = M.vc;
      const rad = (f, an) => (mix(r0, r1, f) - ins) * (1 + .06 * noise(f * len * 1.3 + seed, Math.cos(an) * 1.4, Math.sin(an) * 1.4)), cx = (f) => Math.sin(f * Math.PI) * bend;
      for (let j = 0; j <= nr; j++) for (let i = 0; i <= sg; i++) { const f = j / nr, an = i / sg * 6.2831853, c = Math.cos(an), d = Math.sin(an), r = rad(f, an), nx = ux * c + vx * d, ny = uy * c + vy * d, nz = uz * c + vz * d; this.v(M, a[0] + dx * f + nx * r + ux * cx(f), a[1] + dy * f + ny * r + uy * cx(f), a[2] + dz * f + nz * r + uz * cx(f), nx, ny, nz, layer === LAYER.plank ? f * len * .5 + ou : i / sg * Math.max(1, Math.round(r0 * 6.28 * k * 1.5)), layer === LAYER.plank ? BOARDS[0][0] + (BOARDS[0][1] - BOARDS[0][0]) * Math.abs(i / sg * 2 - 1) : f * len * k + ou, 1, to, s.hue); }
      for (let j = 0; j < nr; j++) for (let i = 0; i < sg; i++) { const p = base + j * (sg + 1) + i, q = p + sg + 1; M.quad(p, q, q + 1, p + 1); }
      if (caps) { s.layer = LAYER.plank; for (const e of [0, 1]) { const c = this.v(M, a[0] + dx * e, a[1] + dy * e, a[2] + dz * e, t[0] * (e * 2 - 1), t[1] * (e * 2 - 1), t[2] * (e * 2 - 1), .3, .3, .8, to + .12, s.hue), q = M.vc; for (let i = 0; i <= sg; i++) { const an = i / sg * 6.2831853, r = rad(e, an), co = Math.cos(an), d = Math.sin(an); this.v(M, a[0] + dx * e + (ux * co + vx * d) * r, a[1] + dy * e + (uy * co + vy * d) * r, a[2] + dz * e + (uz * co + vz * d) * r, t[0] * (e * 2 - 1), t[1] * (e * 2 - 1), t[2] * (e * 2 - 1), .3 + co * r * .5, .3 + d * r * .1, .9, to + .12, s.hue); } for (let i = 0; i < sg; i++) e ? M.tri(c, q + i + 1, q + i) : M.tri(c, q + i, q + i + 1); } } s.layer = old; };
    if (this.core) emit(this.core, 6, 1, .01); if (this.skin) emit(this.skin, seg, n, 0);
  }
}
// The same place seen from far away: walls become strips with a stepped top, big blocks stay boxes, everything smaller than a pixel or two is left out.
export class LiteWriter extends Writer {
  constructor(o) { super({ ...o, core: true }); this.lite = true; this.first = false; this.min = o.min ?? .42; }
  patch() {} surface() {} pebble() {} slab(o) { if (Math.max(o.hx, o.hz) > this.min * 1.6) super.slab(o); } decal() {} log(a, b, r0, r1, o) { if (r0 > .1 || Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) > 2.5) super.log(a, b, r0, r1, { ...o, caps: false }); } lathe() {} plate(o) { super.plate(o); }
  block(o) { if (Math.max(o.hx, o.hy, o.hz) >= this.min) super.block({ ...o, noCore: false }); }
  wall(o) { // both faces, top and ends as one strip in steps of about .8 m
    const { x0, z0, x1, z1, y = 0, thick = .55, lean = .04, seed = 1, holes = [] } = o, U = Math.hypot(x1 - x0, z1 - z0), c = (x1 - x0) / U, d = (z1 - z0) / U, nx = -d, nz = c, T = thick / 2 - .05, top = typeof o.top === 'function' ? o.top : () => o.top ?? 1.4, bottom = o.bottom ?? (() => -.1), base = o.base ?? (() => 0), rise = o.line ?? (() => 0), M = this.core,   // a little inside the real wall: it also casts the shadows
      n = Math.max(2, Math.round(U / .8)), ext = o.cope ? o.cope * .8 : 0, s = this.s; M.room(n * 28 + 8, n * 42 + 12);
    for (let i = 0; i < n; i++) { const a = U * i / n, b = U * (i + 1) / n, m = (a + b) / 2; let h = Math.min(top(a), top(m), top(b)) + ext - .08, lo = Math.min(bottom(a), bottom(b)), parts = [[lo, h]]; for (const k of holes) if (m > k.u0 - .1 && m < k.u1 + .1) parts = [[lo, Math.min(h, k.v0)], [k.v1, h]];
      const tone = s.tone + (hash(seed, i) % 100 / 100 - .5) * .16; for (const [p, q] of parts) { if (q - p < .08) continue; for (const e of [1, -1]) { const at = (u, v) => { const r = e * (T - lean * Math.max(0, v - base(clamp(u, 0, U)))); return [x0 + c * u + nx * r, y + v + rise(u), z0 + d * u + nz * r]; }, P = [at(a, p), at(b, p), at(b, q), at(a, q)], id = P.map((w, k) => this.v(M, ...w, nx * e, .04, nz * e, (k === 0 || k === 3 ? a : b) * .8, w[1] * .8, .84, tone, s.hue)); e > 0 ? M.quad(id[0], id[1], id[2], id[3]) : M.quad(id[1], id[0], id[3], id[2]); }
        const r = T - lean * Math.max(0, q - base(clamp(m, 0, U))), t = [[a, r], [b, r], [b, -r], [a, -r]].map(([u, w]) => this.v(M, x0 + c * u + nx * w, y + q + rise(u), z0 + d * u + nz * w, 0, 1, 0, u * .8, w * .8, .95, tone + .04, s.hue)); M.quad(t[0], t[1], t[2], t[3]);
        for (const [u, g] of [[a, -1], [b, 1]]) { const w = [[r, p], [-r, p], [-r, q], [r, q]].map(([k, v]) => this.v(M, x0 + c * u + nx * k, y + v + rise(u), z0 + d * u + nz * k, c * g, 0, d * g, k * .8, v * .8, .84, tone, s.hue)); g > 0 ? M.quad(w[0], w[1], w[2], w[3]) : M.quad(w[1], w[0], w[3], w[2]); } } } }
}
// Same calls as Writer, but only written down. The level-of-detail manager plays the list back a few milliseconds per frame.
export class Recorder {
  constructor(o) { this.w = new Writer({ ...o, skin: true, core: false }); this.jobs = []; this.at = 0; this.ground = o.ground; this.sky = null; this.T = null; this.s = { ...this.w.s }; this.first = false; this.skin = true; this.core = null; }
  set(o) { this.s = { ...this.s, ...o }; return this; }
  put(k, a, b, c, d, e) { this.jobs.push([k, this.s, this.sky, this.T, this.ground, a, b, c, d, e]); }
  patch(S, q, p) { this.put(0, S, q, p); } surface(S, list, o = {}) { const p = { ...PATCH, ...o }; for (const q of list) if (!q.block) this.put(0, S, q, p); }
  block(o) { this.put(1, o); } timber(o) { this.put(2, o); } log(a, b, r0, r1, o) { this.put(3, a, b, r0, r1, o); } lathe(x, y, z, f, o) { this.put(4, x, y, z, f, o); } slab(o) { this.put(5, o); } decal(o) { this.put(6, o); } plate(o) { this.put(7, o); } quad(o) { this.put(8, o); } pebble(o) { this.put(9, o); } rings(o) { this.put(10, o); } limb(P, r, o) { this.put(11, P, r, o); }
  run(ms) { const w = this.w, end = performance.now() + ms, J = this.jobs; while (this.at < J.length) { const j = J[this.at++]; w.s = { ...j[1] }; w.sky = j[2]; w.T = j[3]; w.ground = j[4]; if (j[0] === 0) w.patch(j[5], j[6], j[7]); else if (j[0] === 1) w.block(j[5]); else if (j[0] === 2) w.timber(j[5]); else if (j[0] === 3) w.log(j[5], j[6], j[7], j[8], j[9]); else if (j[0] === 5) w.slab(j[5]); else if (j[0] === 6) w.decal(j[5]); else if (j[0] === 7) w.plate(j[5]); else if (j[0] === 8) w.quad(j[5]); else if (j[0] === 9) w.pebble(j[5]); else if (j[0] === 10) w.rings(j[5]); else if (j[0] === 11) w.limb(j[5], j[6], j[7]); else w.lathe(j[5], j[6], j[7], j[8], j[9]); if ((this.at & 7) === 0 && performance.now() > end) return false; } return true; }
}
export const PATCH = { gap: .006, bevel: .024, depth: .07, inset: .030, relief: .032, tilt: .10, bulge: .016, jitter: .011, corner: .030, toneVar: .26, scale: .8, fine: true };
export const BOARDS = [[.006, .070], [.085, .146], [.163, .224], [.240, .300]];   // rows of the plank texture that hold one clean board each

// ------------------------------------------------------------------ layouts
// Lays courses of stones over u 0..U, from v0 up to top(u). holes: [u0, u1, v0, v1]. Returns cells { u0, u1, v0, v1, r, top }.
export const bedRows = (rn, v0, v1, h, marks = []) => { // beds from v0 to v1. marks = heights where a bed must lie: sills, door heads, the top of a lintel
  const H = [], M = [v0]; for (const m of [...marks].sort((a, b) => a - b)) if (m > M.at(-1) + .09 && m < v1 - .09) M.push(m); M.push(v1); for (let k = 0; k < M.length - 1; k++) for (let v = M[k], e = M[k + 1]; v < e - (k === M.length - 2 ? .04 : .005);) { let a = rn.r(h[0], h[1]); if (e - v - a < h[0] * .7) a = e - v; H.push([v, v + a]); v += a; } return H; };
export function courses({ U, v0 = 0, v1 = 3, top = null, bottom = null, h = [.13, .26], w = [.22, .62], seed = 1, holes = [], jump = .08, sneck = .10, rows = null, ragged = .5, ext = null }) {   // ext(row) = [from, to]: where each bed starts and ends, so that two lengths of wall interlock
  const rn = rng(seed), H = rows ?? bedRows(rn, v0, v1, h), out = []; let joints = [], carry = [];
  const has = (q) => { const c = (q.u0 + q.u1) / 2, m = (q.v0 + q.v1) / 2; return (!top || m < top(c)) && (!bottom || q.v1 > bottom(c)); };
  for (let c = 0; c < H.length; c++) {
    const [a, b] = H[c], busy = carry, cut = [...busy]; carry = []; for (const k of holes) if (k[2] < b - .03 && k[3] > a + .03) cut.push([k[0], k[1]]); cut.sort((p, q) => p[0] - q[0]);
    const [s0, s1] = ext ? ext(c) : [0, U]; const spans = []; let s = s0; for (const [p, q] of cut) { if (p > s + .01) spans.push([s, Math.min(p, s1)]); s = Math.max(s, q); } if (s < s1 - .01) spans.push([s, s1]);
    const now = [];
    for (const [p, q] of spans) { let u = p; while (u < q - 1e-4) { let ww = rn.r(w[0], w[1]) * (rn() < .2 ? .62 : 1), e = u + ww; if (q - e < w[0] * .6) e = q; if (e < q) for (const j of joints) if (Math.abs(j - e) < .055) { e += j > e ? -.07 : .07; break; } if (e - u < .06) e = Math.min(q, u + .12);
      const n = H[c + 1]; let y = b, k = { u0: u, u1: e, v0: a, v1: b, r: hash(seed, c, out.length) };
      if (n && rn() < jump && (!ext || u > .5 && e < U - .5) && e - u > w[0] && !holes.some((o) => o[0] < e && o[1] > u && o[2] < n[1] && o[3] > n[0])) { y = k.v1 = n[1]; carry.push([u, e]); }
      if (rn() < sneck && b - a > h[0] * 1.35 && y === b) { const m = mix(a, b, rn.r(.4, .6)); const k2 = { ...k, v0: m, r: k.r ^ 0x5a5a }; k.v1 = m; if (has(k2)) out.push(k2); }
      if (has(k)) out.push(k); now.push(e); u = e; } }
    joints = now;
  }
  if (top) for (const q of out) { const c = (q.u0 + q.u1) / 2; q.top = q.v1 + h[1] * ragged > Math.min(top(c), top(q.u0), top(q.u1)); } return out;
}
export const frame = (x, z, heading) => { // a place seen along a compass heading: d metres ahead, q metres to the right. yaw: local x = ahead, local z = right. ramp: yaw of a collider box that rises ahead
  const r = heading * Math.PI / 180, dx = Math.sin(r), dz = -Math.cos(r); return { x, z, dx, dz, rx: -dz, rz: dx, at: (d, q = 0) => [x + dx * d - dz * q, z + dz * d + dx * q], yaw: Math.atan2(-dz, dx), across: Math.atan2(-dx, -dz), ramp: -r }; };
export const planeS = (ox, oy, oz, yaw, lean = 0) => { // u runs along (cos yaw, -sin yaw), v up, normal = (sin yaw, cos yaw). lean = inward run per metre of height
  const c = Math.cos(yaw), s = Math.sin(yaw), k = Math.hypot(1, lean); return { p(u, v, o) { o[0] = ox + c * u - s * lean * v; o[1] = oy + v; o[2] = oz - s * u - c * lean * v; }, b(u, v, b) { b[0] = c; b[1] = 0; b[2] = -s; b[3] = -s * lean / k; b[4] = 1 / k; b[5] = -c * lean / k; b[6] = s / k; b[7] = lean / k; b[8] = c / k; } }; };

// A free-standing dry-stone wall between two points, both faces, broken or coped top, openings with jamb stones and lintel.
// o: x0, z0, x1, z1 centre line; y level of v = 0; thick; top(u) height above y; bottom(u) buried part; holes [{ u0, u1, v0, v1, lintel, sill }]
export function wall(W, o) {
  if (W.lite) return W.wall(o);
  const { x0, z0, x1, z1, y = 0, thick = .55, lean = .04, seed = 1, holes = [], cope = false, ends = [true, true], h, w, patch = {}, box = null, lay = {}, line = null, stag = null } = o, dx = x1 - x0, dz = z1 - z0, U = Math.hypot(dx, dz), c = dx / U, s = -dz / U, yaw = Math.atan2(s, c), nx = s, nz = c, T = thick / 2;
  // line(u): height of the bed line over y. On a hill the beds run with the ground, as wallers lay them, and every height is measured from that line. stag = [left, right]: numbers shared with the next length, whose beds interlock with these
  const rise = line ?? (() => 0), slope = line ? (u) => (line(u + .4) - line(u - .4)) / .8 : () => 0, tilt = (u) => Math.atan(slope(u)), over = (k, i) => (stag?.[k] ? (hash(stag[k], i) % 101 / 100 - .5) * .46 : 0);
  const top = typeof o.top === 'function' ? o.top : () => o.top ?? 1.4, bottom = o.bottom ?? (() => -.1), v0 = o.v0 ?? -.35; let v1 = 0; for (let i = 0; i <= 40; i++) v1 = Math.max(v1, top(U * i / 40)); v1 += .1;
  const rn = rng(seed + 5), H = h ?? [.13, .25], Wd = w ?? [.22, .60], rows = o.rows ?? bedRows(rn, v0, v1, H, holes.flatMap((k) => [k.v1, ...(k.lintel ? [k.v1 + k.lintel] : []), ...(k.sill ? [k.v0 - .13, k.v0] : k.v0 > 0 ? [k.v0] : [])])), quoins = [], cut = [];
  // Bonded corners. keyed = [h0, h1] on the wall that runs through: up to those heights every second corner stone stops short. bond = { reach, side, h } on the wall that meets it: its own long stone fills the gap,
  // reaching `reach` metres round the corner on the outer face (side +1 or -1). Both walls must share `rows`.
  const { keyed = null, bond = null } = o, KEY = .25, keys = [], cutOut = [];
  // corner and jamb stones share the beds of the wall and take turns, long and short, so that they bond with the courses instead of lying over them
  const turn = (i, a) => (i & 1 ? a * rn.r(.86, 1.12) : a * rn.r(.46, .62)); rows.forEach(([a, b], i) => { const reach = Math.max(.02, Math.min(.05, (b - a) * .3)); const add = (u0, u1, va, vb, face) => { quoins.push([u0, u1, va, vb, face]); cut.push([u0, u1, a + reach, b - reach]); };
    const odd = i & 1, k0 = keyed && odd && b <= keyed[0], k1 = keyed && odd && b <= keyed[1];
    if (ends[0] && (a + b) / 2 < top(0) && b > bottom(0)) { const l = turn(i, .50); k0 ? add(KEY, Math.max(l, .52), a, b, 0) : add(0, l, a, b, -1); } if (ends[1] && (a + b) / 2 < top(U) && b > bottom(U)) { const l = turn(i + 1, .50); k1 ? add(U - Math.max(l, .52), U - KEY, a, b, 0) : add(U - l, U, a, b, 1); }
    if (k0) cut.push([-9, KEY + .02, a, b]); if (k1) cut.push([U - KEY - .02, U + 9, a, b]);
    if (bond && odd) { const l = .22 + (hash(seed, i) % 97) / 97 * .22; if (b <= bond.h[0] && b > bottom(0)) { keys.push([-bond.reach, l, a, b]); cutOut.push([-9, l - .03, a + reach, b - reach]); } if (b <= bond.h[1] && b > bottom(U)) { keys.push([U - l, U + bond.reach, a, b]); cutOut.push([U - l + .03, U + 9, a + reach, b - reach]); } }
    holes.forEach((k, q) => { const j = (k.jamb ?? .24) * 1.75, va = Math.max(a, k.sill ? k.v0 : -9), vb = Math.min(b, k.v1); if (vb - va < .05) return; const lt = Math.min(top(clamp(k.u0, 0, U)), top(clamp(k.u1, 0, U))); if ((va + vb) / 2 < top(clamp(k.u0, 0, U)) && b > bottom(clamp(k.u0, 0, U)) && k.u0 > .1) { const l = Math.min(k.u0, turn(i + q, j)); add(k.u0 - l, k.u0, va, vb, 1); } if ((va + vb) / 2 < top(clamp(k.u1, 0, U)) && b > bottom(clamp(k.u1, 0, U)) && k.u1 < U - .1) { const l = Math.min(U - k.u1, turn(i + q + 1, j)); add(k.u1, k.u1 + l, va, vb, -1); } }); });
  for (const k of holes) { const j = (k.jamb ?? .24) * 1.15; cut.push([k.u0, k.u1, k.v0 + (k.sill ? .04 : 0), k.v1 - .04]); if (k.lintel) cut.push([k.u0 - j, k.u1 + j, k.v1 + .04, k.v1 + k.lintel - .04]); if (k.sill) cut.push([k.u0 - (k.jamb ?? .24) * .8, k.u1 + (k.jamb ?? .24) * .8, k.v0 - .09, k.v0 - .04]); }
  const base = o.base ?? (() => 0), slim = (u, v) => lean * Math.max(0, v - base(clamp(u, 0, U)));   // the faces lean in from the ground line, so that lengths of wall on a slope meet flush
  const at = (u, d, v) => { const k = Math.sign(d) * slim(u, v); return [x0 + c * u + nx * (d - k), y + v + rise(u), z0 - s * u + nz * (d - k)]; };
  const crest = [new Float32Array(64).fill(-9), new Float32Array(64).fill(-9)], crestAt = (u, r) => { let v = 9; for (let i = Math.floor((u - r) / U * 64); i <= Math.floor((u + r) / U * 64); i++) if (i >= 0 && i < 64) v = Math.min(v, crest[0][i], crest[1][i]); return v; };   // how high the courses really reach on both faces, for the capstones
  for (const side of [1, -1]) {
    const f = (u) => (side > 0 ? u : U - u), P = side > 0 ? planeS(x0, y, z0, yaw, lean) : planeS(x1, y, z1, yaw + Math.PI, lean), S = { b: line ? (u, v, b) => { P.b(u, v, b); const k = slope(f(u)) * side, l = 1 / Math.hypot(1, k); b[0] *= l; b[1] = k * l; b[2] *= l; } : P.b, p(u, v, o) { const uu = f(u), q = at(uu, side * T, v); o[0] = q[0]; o[1] = q[1]; o[2] = q[2]; } };
    const L = courses({ U, v0, v1, top: (u) => top(f(u)), bottom: (u) => Math.max(bottom(f(u)), side < 0 && o.inner !== undefined ? o.inner : -99), h: H, w: Wd, seed: seed * 7 + side, rows, holes: (bond && side === bond.side ? [...cut, ...cutOut] : cut).map((k) => (side > 0 ? k : [U - k[1], U - k[0], k[2], k[3]])), ext: stag ? (i) => (side > 0 ? [over(0, i), U + over(1, i)] : [-over(1, i), U - over(0, i)]) : null, ...lay });
    if (cope) for (const q of L) { const a = Math.min(f(q.u0), f(q.u1)), b = Math.max(f(q.u0), f(q.u1)); for (let i = Math.max(0, Math.floor(a / U * 64)); i <= Math.min(63, Math.floor((b - .01) / U * 64)); i++) crest[side > 0 ? 0 : 1][i] = Math.max(crest[side > 0 ? 0 : 1][i], q.v1); }
    if (!cope) for (const q of L) if (q.top) { q.block = true; const u = f((q.u0 + q.u1) / 2), hw = (q.u1 - q.u0) / 2, hh = (q.v1 - q.v0) / 2, TT = T - slim(u, q.v0), d = TT * (.42 + (q.r % 97) / 97 * .16), p = at(u, side * (T - d), 0); p[0] = x0 + c * u + nx * side * (TT - d); p[2] = z0 - s * u + nz * side * (TT - d); W.block({ stack: 'top', x: p[0], y: y + (q.v0 + q.v1) / 2 + rise(u), z: p[2], hx: hw - .002, hy: hh + .003, hz: d, yaw: yaw + ((q.r >> 8) % 41 - 20) * .003, roll: tilt(u) + ((q.r >> 4) % 41 - 20) * .0022, seed: q.r & 65535, bevel: .026, amp: .016, jit: .016, step: .22, coreInset: .012, chip: (q.r >> 6) % 5 < 2 ? 1 : 0 }); }
    W.surface(S, L, patch);
  }
  // corner and jamb stones go through the whole thickness and stand a finger proud
  quoins.forEach(([u0, u1, va, vb, face], i) => { const last = vb + .05 > top(clamp((u0 + u1) / 2, 0, U)), t = T - slim((u0 + u1) / 2, va), a = u0 - (face < 0 ? .018 : 0), b = u1 + (face > 0 ? .018 : 0), p = at((a + b) / 2, 0, 0); W.block({ stack: last ? 'top' : true, x: p[0], y: y + (va + vb) / 2 + rise((a + b) / 2), z: p[2], hx: (b - a) / 2, hy: (vb - va) / 2 + .003, hz: t + .020, yaw, roll: tilt((a + b) / 2), seed: seed * 31 + i * 7, bevel: .032, amp: .016, jit: .014, step: .28, coreInset: .012 }); });
  keys.forEach(([u0, u1, va, vb], i) => { const m = (u0 + u1) / 2, t = T - slim(clamp(m, 0, U), va), p = at(m, bond.side * (T - KEY / 2 + .008), va); W.block({ stack: true, x: p[0], y: y + (va + vb) / 2 + rise(m), z: p[2], hx: (u1 - u0) / 2, hy: (vb - va) / 2 + .003, hz: KEY / 2 + .008, yaw, roll: tilt(m), seed: seed * 17 + i * 5, bevel: .032, amp: .016, jit: .014, step: .28, coreInset: .012 }); });
  for (const k of holes) { const j = k.jamb ?? .24, mid = (k.u0 + k.u1) / 2, hw = (k.u1 - k.u0) / 2;
    if (k.lintel) { const p = at(mid, 0, 0), t = T - slim(mid, k.v1); W.block({ x: p[0], y: y + k.v1 + k.lintel / 2 + rise(mid), z: p[2], hx: hw + j * 1.15, hy: k.lintel / 2, hz: t + .02, yaw, roll: tilt(mid) + rn.g() * .012, seed: seed + 91, bevel: .035, amp: .02, jit: .018, step: .3 }); }
    if (k.sill) { const p = at(mid, 0, 0), t = T - slim(mid, k.v0); W.block({ x: p[0], y: y + k.v0 - .07 + rise(mid), z: p[2], hx: hw + j * .8, hy: .07, hz: t + .03, yaw, roll: tilt(mid), seed: seed + 92, bevel: .02, amp: .01, jit: .01, step: .3, wear: k.wear ?? .008 }); } }
  if (cope) { // capstones on edge
    for (let u = 0, i = 0; u < U - .04; i++) { let t = Math.min(rn.r(.07, .17), U - u); const hh = cope * rn.r(.8, 1.15), uc = u + t / 2, cv = crestAt(uc, t / 2 - .005), v = cv > -8 ? Math.min(top(uc), cv) : top(uc) - .12, dp = (T - slim(uc, v)) * rn.r(.92, 1.08), p = at(uc, 0, 0); if (!holes.some((k) => uc > k.u0 && uc < k.u1 && k.v1 > v - .1) && !o.lost?.(uc)) W.block({ x: p[0], y: y + v + hh / 2 - .02 + rise(uc), z: p[2], hx: t / 2 - .004, hy: hh / 2, hz: dp, yaw: yaw + rn.g() * .05, roll: tilt(uc) + rn.g() * .10 + (o.copeLean ?? .10), pitch: rn.g() * .05, seed: seed * 13 + i, bevel: .024, amp: .016, jit: .018, step: .24, coreInset: .012 }); u += t; } }
  // the packing between the two faces: a dark sheet down the middle and across open ends, so that no daylight comes through a joint
  { const n = Math.max(2, Math.round(U / .7)), pt = (u, d, v) => at(u, d, v), nn = [nx, 0, nz], back = [-nx, 0, -nz], sheet = (a, b, va, vb, m) => { W.quad({ p: [a(va), b(va), b(vb), a(vb)], n: m }); W.quad({ p: [b(va), a(va), a(vb), b(vb)], n: m.map((x) => -x) }); }; for (let i = 0; i < n; i++) { const u0 = U * i / n, u1 = U * (i + 1) / n; if (holes.some((k) => u1 > k.u0 - .05 && u0 < k.u1 + .05)) continue; const hi = Math.min(top(u0), top(u1), top((u0 + u1) / 2)) - H[1] * .7; if (hi > v0 + .1) sheet((v) => pt(u0, 0, v), (v) => pt(u1, 0, v), v0, hi, nn); }
    for (const [u, e, m] of [[.03, ends[0], -1], [U - .03, ends[1], 1]]) if (!e) { const hi = top(clamp(u, 0, U)) - H[1] * .5; if (hi > v0 + .1) sheet((v) => pt(u, T - .05, v), (v) => pt(u, -T + .05, v), v0, hi, [c * m, 0, -s * m]); } }
  if (box) { const n = Math.max(1, Math.round(U / .9)), l = U / n; for (let i = 0; i < n; i++) { const u = (i + .5) * l; let a = -9; const hi = Math.min(top(u - l * .3), top(u + l * .3)) + (cope ? cope * .9 : 0); const sp = [[v0, hi]]; let gap = null; for (const k of holes) if (u + l / 2 > k.u0 + .02 && u - l / 2 < k.u1 - .02) gap = k;
      const seg = (ua, ub, va, vb) => { if (vb - va < .05 || ub - ua < .04) return; const p = at((ua + ub) / 2, 0, 0), t = T - Math.min(.12, slim((ua + ub) / 2, (va + vb) / 2)); const r = rise((ua + ub) / 2); box(p[0], p[2], (ub - ua) / 2, t, yaw, y + va + r, y + vb + r, true); };
      const ua = u - l / 2, ub = u + l / 2; if (!gap) seg(ua, ub, v0, hi); else { if (ua < gap.u0) seg(ua, gap.u0, v0, hi); if (ub > gap.u1) seg(gap.u1, ub, v0, hi); const pa = Math.max(ua, gap.u0), pb = Math.min(ub, gap.u1); seg(pa, pb, v0, gap.v0); if (hi > gap.v1) seg(pa, pb, gap.v1, hi); } } }
}

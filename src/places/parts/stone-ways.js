// The Stone Stair and the stair under the clouds (natural slabs laid into the hill), the milestones, and the dry-stone field walls.
import { LAYER, bedRows, clamp, getKit, hash, mix as lerp, noise, rng, smooth, wall } from '../kit-stone.js';
export const track = (pts) => { // polyline with arc length: at(s, o) -> { x, z, dx, dz }
  const S = [0]; for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); let k = 0;
  return { len: S.at(-1), at(s, o = {}) { s = clamp(s, 0, S.at(-1) - 1e-3); if (S[k] > s) k = 0; while (S[k + 1] <= s) k++; const t = (s - S[k]) / (S[k + 1] - S[k]), a = pts[k], b = pts[k + 1], p = pts[Math.max(0, k - 1)], q = pts[Math.min(pts.length - 1, k + 2)]; o.x = lerp(a[0], b[0], t); o.z = lerp(a[1], b[1], t);
    const l0 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1, l1 = Math.hypot(q[0] - a[0], q[1] - a[1]) || 1; let dx = lerp((b[0] - p[0]) / l0, (q[0] - a[0]) / l1, t), dz = lerp((b[1] - p[1]) / l0, (q[1] - a[1]) / l1, t); const l = Math.hypot(dx, dz) || 1; o.dx = dx / l; o.dz = dz / l; return o; } }; };

export async function create(ctx) {
  const kit = await getKit(ctx), { field } = ctx, g = kit.ground, paths = field.world?.paths ?? []; if (!paths.length) return null;
  const P = (n) => paths.find((p) => p.n.startsWith(n + ' '));
  stairs(kit, field, P('P4'), { seed: 4, tone: .60, moss: .10, lich: .30, group: 'stair' });
  if (P('P22')) stairs(kit, field, P('P22'), { seed: 22, tone: .52, moss: .16, lich: .34, group: 'cloud stair' });
  milestones(kit, field, paths, ctx);
  // field walls: path, from, to (metres along it), side (+1 right), distance from the path, height
  for (const [n, s0, s1, side, off, h, seed] of [['P7', 70, 330, 1, 5.2, 1.2, 1], ['P7', 560, 700, -1, 4.6, 1.1, 2], ['P9', 46, 250, -1, 4.4, 1.2, 3], ['P9', 560, 650, 1, 4.2, 1.0, 4], ['P3', 300, 408, 1, 5.0, 1.0, 5], ['P11', 270, 420, 1, 4.6, 1.15, 6], ['P21', 70, 300, -1, 4.6, 1.15, 7], ['P8', 640, 800, 1, 4.8, 1.1, 8], ['P23', 620, 760, 1, 4.4, 1.0, 9]]) if (P(n)) fieldWall(kit, field, P(n), s0, s1, side, off, h, seed);
  return { name: 'ways', update() { kit.update(); } };
}

// Dry-stone wall that keeps its distance from a path: two faces, through-stones, capstones on edge, a hare gap every 40 m, and a few places where it came down
function fieldWall(kit, field, path, s0, s1, side, off, H, seed) {
  const T = track(path.pts), g = kit.ground, a = {}, at = (s) => { T.at(s, a); const q = side * (off + .7 * noise(s / 23, seed, 2)); return [a.x - a.dz * q, a.z + a.dx * q]; }, segs = []; s1 = Math.min(s1, T.len - 4); const n = Math.round((s1 - s0) / 6);
  for (let i = 0; i < n; i++) { const p = at(s0 + (s1 - s0) * i / n), q = at(s0 + (s1 - s0) * (i + 1) / n), l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 3) continue; let ok = Math.abs(g(...p) - g(...q)) / l < .34; for (let k = 0; k <= 4 && ok; k++) { const x = lerp(p[0], q[0], k / 4), z = lerp(p[1], q[1], k / 4); if (field.water(x, z) || field.path(x, z).d < 2.1) ok = false; } segs.push(ok ? { p, q, l, i } : null); }
  // the beds follow the ground, smoothed over a couple of metres, and run on from one length to the next
  const land = (x, z) => (g(x, z) * 2 + g(x + 1.3, z) + g(x - 1.3, z) + g(x, z + 1.3) + g(x, z - 1.3)) / 6, V1 = H + .30, rows = bedRows(rng(seed * 997), -.3, V1, [.10, .21], [.24, .38]);
  for (let G = 0; G * 7 < segs.length; G++) { const list = segs.slice(G * 7, G * 7 + 7).filter(Boolean); if (!list.length) continue; const c = list[list.length >> 1], name = `wall ${path.n.slice(0, 3)} ${seed}.${G}`; kit.group(name, { x: c.p[0], z: c.p[1], far: 420, lite: 62 });
    for (const e of list) { const { p, q, l, i } = e, X = (u) => lerp(p[0], q[0], u / l), Z = (u) => lerp(p[1], q[1], u / l), h = (u) => g(X(u), Z(u)), y0 = land(...p), line = (u) => land(X(u), Z(u)) - y0, base = (u) => h(u) - y0 - line(u), lone0 = !segs[i - 1], lone1 = !segs[i + 1], fall = noise(i * .37 + seed * 9, 3, 1) > .42, hare = i % 7 === 3;
      const top = (u) => { let t = H + .06 * noise((s0 + i * 6 + u) * .7, seed, 4); if (fall) t *= 1 - .75 * Math.exp(-(((u - l * .5) / 1.1) ** 2)); if (lone0) t *= smooth(-.5, 2.6, u) * .8 + .2; if (lone1) t *= smooth(l + .5, l - 2.6, u) * .8 + .2; return t; }, cope = fall || lone0 || lone1 ? 0 : .19;
      // here and there two or three capstones are gone; they lie in the grass below
      const gap = cope && hash(seed, i, 5) % 3 === 0 ? l * (.25 + hash(i, seed) % 50 / 100) : -9, wide = .22 + hash(i, 8) % 30 / 100, lost = (u) => Math.abs(u - gap) < wide;
      kit.noTrees(X(l * .25), Z(l * .25), 1.7, false); kit.noTrees(X(l * .75), Z(l * .75), 1.7, false); kit.keep.push([X(l / 2), Z(l / 2), l / 2 * .9]);
      kit.chunk({ name, group: name, x: X(l / 2), z: Z(l / 2), r: 3.4, build: (W) => { const rn = rng(seed * 100 + i); W.set({ layer: LAYER.stone, tone: .50, moss: .12, lichen: .42, damp: 0, hue: .5 + .1 * noise(i * .3, seed, 1) });
        wall(W, { x0: p[0], z0: p[1], x1: q[0], z1: q[1], y: y0, thick: .66, lean: .11, seed: seed * 1000 + i, line, rows, stag: [lone0 ? 0 : seed * 100 + i, lone1 ? 0 : seed * 100 + i + 1], top, lost, bottom: (u) => base(u) - .22, base, v0: -.3, cope, ends: [lone0, lone1], h: [.10, .21], w: [.20, .52], holes: hare ? [{ u0: l * .4, u1: l * .4 + .24, v0: base(l * .4) - .02, v1: .24, lintel: .14, jamb: .13 }] : [], box: W.first ? W.box : null });
        const yaw = Math.atan2(-(q[1] - p[1]), q[0] - p[0]), nx = -(q[1] - p[1]) / l, nz = (q[0] - p[0]) / l, tilt = (u) => Math.atan((line(u + .4) - line(u - .4)) / .8); if (W.lite) return;
        for (let u = .5; u < l; u += rn.r(.85, 1.2)) { const k = rn.i(9999), hx = rn.r(.09, .16); if (top(u) < .75) continue; W.block({ x: X(u), y: y0 + line(u) + .56, z: Z(u), hx, hy: .05, hz: .345, yaw, roll: tilt(u), seed: k, bevel: .025, amp: .012, jit: .012, step: .3 }); }
        const drop = (n, at, spread, core) => { for (let k = 0; k < n; k++) { const u = at + rn.g() * spread, d = (rn() < .5 ? -1 : 1) * (.45 + Math.abs(rn.g()) * .7), x = X(u) + nx * d, z = Z(u) + nz * d, r = rn.r(.09, .17); W.block({ x, y: g(x, z) + r * .4, z, hx: r * 1.5, hy: r * .7, hz: r, yaw: rn() * 6, roll: rn.g() * .5, pitch: rn.g() * .4, seed: rn.i(9999), bevel: .035, amp: .02, jit: .03, step: .16, chip: 2, noCore: k > core }); if (W.first && r > .13) W.box(x, z, r, r, 0, g(x, z) - .2, g(x, z) + r, true); } };
        if (fall) drop(14, l * .5, 1.2, 6); if (gap > 0) drop(3, gap, .5, 2); } }); }
    kit.seal(name); }
}

// Milestones: the number is the way still to go to Farwater Bridge, in hundreds of metres. One stands wherever the walk is a round five hundred.
function milestones(kit, field, paths, ctx) {
  const X = [], Z = [], E = [], own = [], first = []; for (const [i, p] of paths.entries()) { first.push(X.length); for (const [k, q] of p.pts.entries()) { const n = X.length; X.push(q[0]); Z.push(q[1]); E.push([]); own.push(i); if (k) { const l = Math.hypot(q[0] - X[n - 1], q[1] - Z[n - 1]); E[n].push([n - 1, l]); E[n - 1].push([n, l]); } } }
  const wr = (v) => v - 4096 * Math.round(v / 4096), cell = new Map(); for (let n = 0; n < X.length; n++) { const k = (Math.floor(X[n] / 6) & 1023) * 1024 + (Math.floor(Z[n] / 6) & 1023); if (!cell.has(k)) cell.set(k, []); cell.get(k).push(n); } for (const n of [...first, ...first.map((f, i) => (first[i + 1] ?? X.length) - 1)]) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const m of cell.get(((Math.floor(X[n] / 6) + a) & 1023) * 1024 + ((Math.floor(Z[n] / 6) + b) & 1023)) ?? []) { const l = Math.hypot(wr(X[m] - X[n]), wr(Z[m] - Z[n])); if (own[m] !== own[n] && l < 4) { E[n].push([m, l]); E[m].push([n, l]); } }
  const D = new Float64Array(X.length).fill(1e9), Q = []; let s = 0, bd = 1e9; for (let n = 0; n < X.length; n++) { const d = Math.hypot(X[n] + 10, Z[n] - 1290); if (d < bd) { bd = d; s = n; } } D[s] = 0; Q.push(s); while (Q.length) { let b = 0; for (let i = 1; i < Q.length; i++) if (D[Q[i]] < D[Q[b]]) b = i; const n = Q[b]; Q[b] = Q.at(-1); Q.pop(); for (const [m, l] of E[n]) if (D[n] + l < D[m] - 1e-6) { if (D[m] > 1e8) Q.push(m); D[m] = D[n] + l; } }
  const out = []; for (let n = 1; n < X.length; n++) { if (own[n] !== own[n - 1] || D[n] > 1e8) continue; const a = Math.min(D[n], D[n - 1]), b = Math.max(D[n], D[n - 1]), k = Math.ceil(a / 500) * 500; if (k <= 0 || k > b || a === k) continue; const t = (k - D[n - 1]) / (D[n] - D[n - 1] || 1), l = Math.hypot(X[n] - X[n - 1], Z[n] - Z[n - 1]) || 1, x = lerp(X[n - 1], X[n], t), z = lerp(Z[n - 1], Z[n], t), nx = -(Z[n] - Z[n - 1]) / l, nz = (X[n] - X[n - 1]) / l, w = paths[own[n]].w;
    if (out.some((o) => Math.hypot(wr(o.x - x), wr(o.z - z)) < 30)) continue; for (const sd of [1, -1]) { const q = w + (paths[own[n]].kind === 'stair' ? 1.0 : .85), px = x + nx * sd * q, pz = z + nz * sd * q; if (field.water(px, pz) || field.normal(px, pz).y < .86 || field.path(px, pz).d < w + .5) continue; out.push({ x: px, z: pz, calls: k / 100, yaw: Math.atan2(-nx * sd, -nz * sd) }); break; } }
  // numerals: steps count one to four, an upright is five. Zero is bare
  const strokes = (d) => { const five = d >= 5, n = d % 5, x0 = five ? -.16 : -.4, o = five ? [[-.38, -.42, -.38, .42]] : []; for (let i = 0; i < n; i++) o.push([x0, .42 - i * .24, x0 + (.8 - (five ? .22 : 0)) * (1 - i / 4.6), .42 - i * .24]); return o; };
  for (const [i, m] of out.entries()) kit.chunk({ name: 'milestone', x: m.x, z: m.z, r: .5, near: 16, far: 130, build: (W) => { const y = kit.ground(m.x, m.z), c = Math.cos(m.yaw), s = Math.sin(m.yaw), h = .27; W.set({ layer: LAYER.stone, tone: .58, moss: .08, lichen: .34, damp: 0, hue: .5 }); W.block({ x: m.x, y: y + h - .12, z: m.z, hx: .33, hy: h, hz: .17, yaw: m.yaw, pitch: -.10, seed: 7000 + i, bevel: .06, amp: .022, jit: .035, step: .13, freq: 1.8, coreInset: .034 }); if (W.first) W.box(m.x, m.z, .32, .17, m.yaw, y - .3, y + 2 * h - .14, true);
    const digits = [...String(m.calls)].map(Number), cs = .19, gl = h + .045 - .60 * cs; W.decal({ x: m.x + s * .166, y: y + gl, z: m.z + c * .166, hx: digits.length * .115, hy: .009, yaw: m.yaw, pitch: -.10, tone: .12, joint: .22, out: .012 }); digits.forEach((d, k) => { const cx = (k - (digits.length - 1) / 2) * .23; for (const [x0, y0, x1, y1] of strokes(d)) { const mx = cx + (x0 + x1) / 2 * cs, my = -(y0 + y1) / 2 * cs, l = Math.hypot(x1 - x0, y1 - y0) / 2 * cs, up = x0 === x1, v = h + .045 + my; W.decal({ x: m.x + c * mx + s * (.188 - .02), y: y + v, z: m.z - s * mx + c * (.188 - .02), hx: up ? .010 : l, hy: up ? l : .010, yaw: m.yaw, pitch: -.10, tone: .12, joint: .22, out: .012 }); } }); } });
  (ctx.stoneSlots ??= {}).milestones = out; return out;
}

// Slabs follow the ramp of the baked path. The top of a slab meets the ground at its uphill edge, so its front stands proud by one riser and nothing hides under the grass.
export function stairs(kit, field, path, o) { // half = half width, dressed = squared steps in place of natural slabs
  const T = track(path.pts), g = kit.ground, a = {}, b = {}, rn = rng(o.seed * 101), list = [], up = (s) => { T.at(s - .55, a); T.at(s + .55, b); return (g(b.x, b.z) - g(a.x, a.z)) / 1.1; };
  for (let s = .5; s < T.len - .6;) {
    const gr = up(s + .3), k = Math.abs(gr), flat = k < .07, step = flat ? rn.r(.82, 1.06) : clamp(.155 / k, .33, 1.02) * rn.r(.95, 1.05), d = flat ? rn.r(.52, .70) : clamp(step * rn.r(.96, 1.10), .35, .74), sc = s + d / 2; T.at(sc, a);
    const yaw = Math.atan2(-a.dz, a.dx) - Math.PI / 2 + rn.g() * .05, nx = -a.dz, nz = a.dx, side = rn.g() * (o.dressed ? .02 : .10), W = o.half ? o.half * rn.r(.98, 1.02) : lerp(1.05, 1.28, noise(s / 9, o.seed, 1) * .5 + .5) * rn.r(.94, 1.05), sg = gr >= 0 ? 1 : -1;
    // uphill edge of the slab, three points across
    let y = -1e9; for (const q of [-.8, 0, .8]) { const x = a.x + a.dx * sg * d * .5 + nx * q, z = a.z + a.dz * sg * d * .5 + nz * q; y = Math.max(y, Math.min(g(x, z), g(a.x + a.dx * sg * d * .5, a.z + a.dz * sg * d * .5) + .05)); }
    y += flat ? .030 : .018; const w = field.water(a.x, a.z); if (w) { if (w.depth > .30) { s += step; continue; } y = Math.max(y, w.y + .055); }
    const h = flat ? .13 : Math.max(.17, k * d + .10), two = rn() < (flat ? .5 : .30), cut = rn.r(-.3, .3) * W, e = { x: a.x + nx * side, z: a.z + nz * side };
    const put = (c, hx, dy, dd) => list.push({ s, x: e.x + nx * c + a.dx * dd, z: e.z + nz * c + a.dz * dd, y: y + dy, hx, hz: d / 2 * (1 + rn.g() * .06), h, yaw: yaw + rn.g() * .03, seed: rn.i(1e6), roll: rn.g() * .012, wear: flat ? .006 : .012, sq: o.dressed ? 16 : rn.r(6, 13), irr: o.dressed ? .02 : rn.r(.05, .11), flat });
    if (two) { const l = (cut + W) / 2, r = (W - cut) / 2; put(-W + l, l - .018, rn.g() * .012, rn.g() * .03); put(W - r, r - .018, rn.g() * .012, rn.g() * .03); } else put(0, W, 0, 0);
    s += step;
  }
  const mid = T.at(T.len / 2, {}), N = Math.ceil(T.len / 11); let cx = 0, cz = 0; for (const q of list) { cx += q.x; cz += q.z; } cx /= list.length; cz /= list.length;
  // cores in runs of about 90 m so that the frustum can drop them, skins in runs of 11 m
  const runs = Math.ceil(T.len / 92); for (let r = 0; r < runs; r++) { const G = `${o.group} ${r}`, part = list.filter((q) => Math.floor(q.s / T.len * runs) === r); if (!part.length) continue; const c = part[part.length >> 1]; kit.group(G, { x: c.x, z: c.z, far: 260 });
    const m = Math.max(1, Math.round(T.len / runs / 11)); for (let k = 0; k < m; k++) { const l = part.slice(Math.floor(k * part.length / m), Math.floor((k + 1) * part.length / m)); if (!l.length) continue; const e = l[l.length >> 1]; kit.chunk({ name: G, group: G, x: e.x, z: e.z, r: 7, build: (W) => { W.set({ layer: LAYER.stone, tone: o.tone, moss: o.moss, lichen: o.lich, hue: .52, damp: o.damp ?? 0 });
      for (const q of l) { W.slab({ ...q, bevel: .038, amp: .014, seg: 20 }); if (W.first) W.box(q.x, q.z, q.hx * .97, q.hz, q.yaw, q.y - .4, q.y, true); } } }); } kit.seal(G); }
  // earth and moss between the slabs in place of the cobbles of the plain map
  for (let s = 0; s < T.len; s += 1.5) { T.at(s, a); kit.clear(a.x, a.z, 2.6, undefined, { grass: o.dressed ? .3 : 1, layer: o.dressed ? null : hash(s | 0, o.seed) % 5 === 0 ? 8 : 0 }); }
  return list;
}

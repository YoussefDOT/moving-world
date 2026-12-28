// Water. Everything wet in the world: surfaces, ripples, prints, mirror, the lens and the swimmer. See docs/research/10-water.md.
import { Mesh, Vector4 } from 'three/webgpu';
import { Fn, If, abs, float, max, smoothstep } from 'three/tsl';
import { L } from '../core/config.js'; import { u } from '../core/uniforms.js'; import { tiling } from './tex.js';
import { LocalHydro, RippleField, TouchMap } from './sim.js'; import { makeWaves, makeFoam } from './waves.js';
import { SceneCopy, SunTap, createKit, makeTop, makeUnder, packBody, WATER } from './material.js';
import { Mirror } from './mirror.js'; import { catmull, flatSheet, ribbon, disc, merge, toGeometry } from './mesh.js'; import { worldWater } from './source.js'; import { installFlats, FLATS } from './flats.js';
const dense = (P, step) => { const o = []; for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], m = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let j = 0; j < m; j++) { const t = j / m; o.push(a.map((v, c) => v + (b[c] - v) * t)); } } o.push(P[P.length - 1].slice()); return o; };
const near = (p, c) => p + L * Math.round((c - p) / L), wrapD = (d) => d - L * Math.floor(d / L + .5);
const parts = import.meta.glob('./parts/*.js');

/** Shared by the ground material (created before the water module) and the water itself. */
export function sims(ctx) {
  if (ctx._waterSims) return ctx._waterSims; const F = () => ctx.field; installFlats(ctx.field);
  const hydro = new LocalHydro((x, z, o) => { const w = F().water(x, z); if (w) { o.depth = w.y - F().height(x, z); o.vx = w.vx || 0; o.vz = w.vz || 0; } });
  return ctx._waterSims = { hydro, ripples: new RippleField({ depthAt: (p) => hydro.at(p).x }), touch: new TouchMap({ flowAt: (p) => hydro.at(p).yz }) };
}

export async function create(ctx) {
  const { renderer, scene, events, field } = ctx, src = ctx.waterSource ?? worldWater(await ctx.assets.json('/world/map/world.json')), { hydro, ripples, touch } = sims(ctx);
  const t0 = performance.now(), waves = makeWaves(), foamTex = makeFoam(), copy = new SceneCopy(), sun = new SunTap(ctx), mirror = new Mirror(ctx), kit = createKit(ctx, { waves, foam: foamTex, ripples, touch, copy, sun });
  const top = makeTop(ctx, kit, { mirror }), under = makeUnder(ctx, kit), bodies = [], lines = [];
  const leafy = field.canopy ? (P) => { const C = new Float32Array(P.length / 3); for (let i = 0; i < C.length; i++) C[i] = Math.min(1, Math.max(0, field.canopy(P[i * 3], P[i * 3 + 2]) || 0)); return C; } : () => null;
  const add = (n, part, kind, extra = {}) => { if (!extra.lake) part.C = leafy(part.P); const g = toGeometry(part), m = new Mesh(g.geometry, top); m.name = 'water:' + n; m.renderOrder = 900; m.userData.mirror = false; const w = m.userData.water = packBody(kind); w.m = new Vector4(0, 0, 1, 1); w.a2 = w.a; w.d2 = w.d; w.m2 = w.m; m.matrixAutoUpdate = false; m.onBeforeRender = copy.hook; m.receiveShadow = m.castShadow = false;
    const b = { n, mesh: m, x: g.x, z: g.z, r: g.r, kind, level: null, still: false, y0: 0, seen: 9, ...extra }; { let lo = 1e9; for (let i = 1; i < part.P.length; i += 21) lo = Math.max(-1e9, Math.min(lo, part.P[i])); b.y0 = lo; } b.far = b.spots ? 55 : b.still ? (b.lake ? 5000 : 260 + 13 * Math.sqrt(b.area)) : b.line.river ? 150 * b.line.rows[0].hw + 420 : 130; m.position.set(g.x, 0, g.z); m.updateMatrix(); scene.add(m); bodies.push(b); return b; };
  // ---- still water
  for (const s of src.still) { const w = field.water(s.x, s.z), y = w ? w.y : s.y, f = flatSheet(field, s.x, s.z, y, s.cell); if (!f) { console.warn('water: nothing wet at', s.n); continue; }
    const tide = s.n === FLATS && field.flats; if (tide) for (let i = 0; i < f.P.length; i += 3) f.P[i + 1] = tide.levelAt(f.P[i]);
    const sheet = add(s.n, f, s.kind, { level: y, still: true, area: f.area, box: f.box, cells: f.cells, lake: !!s.lake, seed: s }); if (tide) sheet.mesh.userData.water.m.w = 3; }
  // ---- running water, cut into pieces of about 200 m
  // A river drops at a ledge, not down a ramp: gather each solved fall into one step at its lip. The falls part dresses it with rock and spray.
  const steps = [], ledges = (r, rows) => { if (!r.river) return; for (const f of src.falls ?? []) { let i = -1; for (let k = 1; k < rows.length - 1; k++) if (Math.hypot(wrapD(rows[k][0] - f.x), wrapD(rows[k][1] - f.z)) < 16 && rows[k][2] <= f.y0 + .12 && rows[k][2] - rows[k + 1][2] > .25) { i = k; break; } if (i < 0) continue;
    const a = rows[i], b = rows[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, y0 = a[2], bed = (x, z) => Math.max(f.y1, field.height(x, z) + .16), lip = [a[0] + tx * .7, a[1] + tz * .7, y0 - .01, ...a.slice(3)], foot = [a[0] + tx * 1.02, a[1] + tz * 1.02, 0, ...b.slice(3)]; foot[2] = Math.min(y0 - .3, bed(foot[0] + tx * .6, foot[1] + tz * .6)); foot[6] = 1; lip[6] = .35;
    for (let k = i + 1; k < rows.length && rows[k][2] > f.y1 + .02; k++) { rows[k][2] = Math.min(rows[k][2], bed(rows[k][0], rows[k][1])); rows[k][6] = 1; } rows.splice(i + 1, 0, lip, foot); for (let k = i + 3; k < rows.length; k++) rows[k][2] = Math.min(rows[k][2], rows[k - 1][2]); steps.push({ x: lip[0], z: lip[1], tx, tz, hw: a[3], y0, y1: foot[2], line: r.n }); } };
  for (const r of src.running) {
    const rows = r.pts ? dense(r.pts, r.river ? 3 : 2) : catmull(r.p, r.river ? 3 : 2), y = rows.map((c) => c[2]); for (let i = 1; i < y.length; i++) y[i] = Math.min(y[i], y[i - 1]);
    for (let k = 0; k < 2; k++) for (let i = 1; i < y.length - 1; i++) if (y[i - 1] - y[i + 1] < .5) y[i] = .5 * y[i] + .25 * (y[i - 1] + y[i + 1]); rows.forEach((c, i) => { c[2] = y[i]; });       // no stair steps, but falls stay falls
    ledges(r, rows); for (const c of rows) if (c[6] != null) c[6] *= .8;
    const R = ribbon(field, rows, { calmEnd: r.river ? 6 : 4, seed: r.n.length }), A = 7, line = { n: r.n, river: r.river, rows: R.rows, length: R.length, kind: r.kind }; lines.push(line); const per = r.river ? 66 : 90;
    // where the river runs into still water of the same level it slowly becomes that water: colour, mirror and all. No seam at either end
    const S = new Float32Array(rows.length * A), join = [null, null]; for (const end of [0, 1]) { let d = 0, pond = null; const n = R.rows.length, at = (q) => (end ? n - 1 - q : q); let last = -1; for (let q = 0; q < n; q++) { const c = R.rows[at(q)], b = pond ?? bodies.find((b) => b.still && Math.abs(b.level - c.y) < .06 && c.x > b.box[0] - 1 && c.x < b.box[1] + 1 && c.z > b.box[2] - 1 && c.z < b.box[3] + 1 && field.water(c.x, c.z)); if (!b || Math.abs(b.level - c.y) > .06 || !field.water(c.x, c.z)) break; pond = b; last = q; }
      if (!pond) continue; join[end] = pond; for (let q = last; q >= 0; q--) { const i = at(q); if (q < last) { const a = R.rows[at(q + 1)], c = R.rows[i]; d += Math.hypot(a.x - c.x, a.z - c.z); } const w = Math.min(1, d / Math.min(12, 3 + r.pts?.[0]?.[3] * 2 || 12)), k = w * w * (3 - 2 * w); for (let j = 0; j < A; j++) { const o = i * A + j; S[o] = Math.max(S[o], k); R.P[o * 3 + 1] = pond.level + .006 * (1 - k); let boil = 0; const c0 = R.rows[i]; for (const f of steps) if (f.line === r.n) boil = Math.max(boil, Math.min(1, Math.max(0, 1 - (Math.hypot(c0.x - f.x, c0.z - f.z) - 1.2) / 4.5))); R.F[o * 3] *= 1 - k; R.F[o * 3 + 1] *= 1 - k; R.F[o * 3 + 2] = Math.max(R.F[o * 3 + 2] * (1 - k), boil); } } }
    for (let a = 0; a < rows.length - 1; a += per) { const b = Math.min(rows.length - 1, a + per), P = R.P.slice(a * A * 3, (b + 1) * A * 3), F = R.F.slice(a * A * 3, (b + 1) * A * 3), N = R.N.slice(a * A * 3, (b + 1) * A * 3), D = R.D.slice(a * A * 3, (b + 1) * A * 3), I = []; for (let i = 1; i <= b - a; i++) for (let j = 0; j < A - 1; j++) { const o = i * A + j, p = o - A; I.push(p, p + 1, o, o, p + 1, o + 1); } const m = add(r.n + ' ' + a, { P, F, N, I, D, S: S.slice(a * A, (b + 1) * A) }, r.kind, { line, i0: a, i1: b }).mesh.userData.water, pond = join[a + per / 2 > rows.length / 2 ? 1 : 0] ?? join[0] ?? join[1]; if (pond) { const q = pond.mesh.userData.water; m.a2 = q.a; m.d2 = q.d; m.m2 = q.m; } }
  }
  // ---- puddles, seeps and cups, gathered into 512 m tiles
  const tiles = new Map(); for (const s of src.spots) { const w = field.water(s.x, s.z); if (!w) continue; const k = Math.floor(s.x / 512) + ',' + Math.floor(s.z / 512); if (!tiles.has(k)) tiles.set(k, []); tiles.get(k).push(disc(s.x, s.z, s.y ?? w.y, s.a * 1.3, (s.b ?? s.a) * 1.3, s.heading ?? 0)); s.y ??= w.y; } for (const [k, p] of tiles) add('spots ' + k, merge(p), 'puddle', { spots: true }).mesh.userData.water.m.w = 2;
  const below = new Mesh(bodies[0]?.mesh.geometry, under); below.name = 'water:below'; below.renderOrder = 901; below.matrixAutoUpdate = false; below.visible = false; below.userData.mirror = false; below.onBeforeRender = copy.hook; below.userData.water = bodies[0]?.mesh.userData.water; below.frustumCulled = false; if (bodies[0]) scene.add(below);

  // ---- what other modules use
  const flowOut = { x: 0, z: 0 }, api = ctx.water = { foamTex, waves, steps, bodies, lines, kit, mirror, ripples, touch, hydro, copy, sun, submerged: 0, eyeOver: 9, under: below, depth: 0, level: -1e9, src, wrapD, near,
    levelAt: (x, z) => field.water(x, z)?.y ?? -Infinity, depthAt: (x, z) => { const w = field.water(x, z); return w ? w.y - field.height(x, z) : 0; }, flowAt: (x, z, o = flowOut) => { const w = field.water(x, z); o.x = w?.vx || 0; o.z = w?.vz || 0; return o; },
    /** Anything that touches the surface: a fish, a thrown stone, a landing bird, a paw. */
    disturb: (x, z, radius = .08, amp = .03) => ripples.drop(x, z, radius, amp) };
  const mods = []; for (const p of ['stones', 'splash', 'walker', 'lens', 'falls', 'veil', 'lilies', 'shore', 'leaves', 'fish']) try { const m = await (await parts[`./parts/${p}.js`]()).create(ctx, api); if (m) mods.push(m); } catch (e) { console.error('water part ' + p, e); }
  if (ctx.flags.dev) console.log(`water: ${bodies.length} meshes, ${(performance.now() - t0).toFixed(0)} ms`);

  // ---- what is worth drawing: near enough to be more than a pixel or two, and not behind a hill. A few bodies are checked per frame.
  const Q = new URLSearchParams(location.search), off = new Set((Q.get('wno') ?? '').split(',')); let cursor = 0; const H = (x, z) => field.height(x, z);
  function hidden(b, x, z, d, e) { // the eye, three places on the water, the land between
    if (d < b.r + 40) return false; const y = (b.level ?? b.y0) + .3, ux = (x - e.x) / d, uz = (z - e.z) / d; for (let k = -1; k <= 1; k++) { const px = x - uz * b.r * .7 * k, pz = z + ux * b.r * .7 * k, dx = px - e.x, dz = pz - e.z, l = Math.hypot(dx, dz), n = Math.min(22, 6 + l / 40 | 0); let clear = true; for (let i = 1; i <= n && clear; i++) { const t = i / (n + 1); if (l * (1 - t) > b.r * .8 + 6 && H(e.x + dx * t, e.z + dz * t) > e.y + (y - e.y) * t + .6) clear = false; } if (clear) return false; } return true; }
  function look(b, e) { const x = near(b.x, e.x), z = near(b.z, e.z), p = b.mesh.position; if (p.x !== x || p.z !== z) { p.x = x; p.z = z; b.mesh.updateMatrix(); b.mesh.updateMatrixWorld(true); } const d = Math.hypot(x - e.x, z - e.z); b.dist = d; const on = d - b.r < b.far && !hidden(b, x, z, d, e); b.seen = on ? 0 : b.seen + 1; b.mesh.visible = b.seen < 3 && !off.has('draw'); }
  for (const b of bodies) look(b, u.eye.value);

  let active = null, tagT = 0, frames = 0, wets = 0; const prof = api.prof = {}; api.off = off;
  const time = (k, f, a, b, d) => { if (!ctx.flags.dev) { f(a, b, d); return; } const t = performance.now(); f(a, b, d); prof[k] = (prof[k] ?? 0) * .95 + (performance.now() - t) * .05; };
  // One flat water at a time gets the mirror: the still body, or the calm reach of river, that fills most of the lower view. The others trace the screen.
  const river = { mesh: null, still: false, level: 0, area: 0, line: null, y: 0, hw: 0, d: 1e9 }; let riverT = 0;
  function calmReach(e) {
    let best = 1e9, row = null, line = null;
    for (let i = 0; i < bodies.length; i++) { const b = bodies[i]; if (!b.line?.river || !b.mesh.visible || b.dist - b.r > 24) continue; const R = b.line.rows; for (let k = b.i0; k <= b.i1; k++) { const r = R[k], dx = wrapD(r.x - e.x), dz = wrapD(r.z - e.z), d = dx * dx + dz * dz; if (d < best) { best = d; row = r; line = b.line; } } }
    river.d = row ? Math.max(0, Math.sqrt(best) - row.hw) : 1e9; if (!row || river.d > 22 || Math.abs(row.slope) > .045) { river.d = 1e9; return; } if (line !== river.line) { if (active === river) { river.d = 1e9; return; } river.line = line; river.level = row.y; } river.y = row.y; river.hw = row.hw;
  }
  const weigh = (t, v) => { if (t === river) { river.w = v; for (const b of bodies) if (b.line === river.line) b.mesh.userData.water.m.x = v; } else t.mesh.userData.water.m.x = v; }, weight = (t) => (t === river ? river.w ?? 0 : t.mesh.userData.water.m.x);
  function pickMirror(dt, e) {
    const yaw = ctx.player?.yaw ?? 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw); let best = null, bs = .10; if ((riverT -= dt) < 0) { riverT = .2; calmReach(e); }
    if (river.d < 22) { river.level += (river.y - river.level) * Math.min(1, dt * 2.5); const h = e.y - river.level, s = Math.min(1, river.hw * 2.6 / (river.d * 1.6 + 7)) * (h > .02 && h < 14 ? .9 : 0) * (active === river ? 1.35 : 1); if (s > bs) { bs = s; best = river; } }
    for (const b of bodies) { if (!b.still || b.lake || !b.mesh.visible || b.dist - b.r > 90) continue; const q = b.box, hx = (q[1] - q[0]) / 2, hz = (q[3] - q[2]) / 2, x = b.mesh.position.x + (q[0] + q[1]) / 2 - b.x, z = b.mesh.position.z + (q[2] + q[3]) / 2 - b.z, d = Math.hypot(Math.max(Math.abs(e.x - x) - hx, 0), Math.max(Math.abs(e.z - z) - hz, 0)), h = e.y - b.level; if (h < .02 || h > 40 || d > 70) continue;
      const cx = Math.max(-hx, Math.min(hx, e.x + fx * (d + 10) - x)) + x - e.x, cz = Math.max(-hz, Math.min(hz, e.z + fz * (d + 10) - z)) + z - e.z, ahead = (cx * fx + cz * fz) / (Math.hypot(cx, cz) || 1), s = Math.min(1, Math.sqrt(b.area) / (d * 1.6 + 14)) * (ahead > .35 ? 1 : 0) * (b === active ? 1.35 : 1); if (s > bs) { bs = s; best = b; } }
    if (best !== active) { if (active && weight(active) > 0) weigh(active, Math.max(0, weight(active) - dt * 3)); else active = best; } else if (active && weight(active) < 1) weigh(active, Math.min(1, weight(active) + dt * 3)); }
  const doCull = (e) => { for (let k = 0; k < 8; k++) look(bodies[cursor = (cursor + 1) % bodies.length], e); sun.update(); };
  const doSims = (dt, x, z) => { if (!off.has('ripples') && (api.wetNear && ripples.quiet < 7 || frames < 4)) ripples.update(renderer, dt, x, z); else ripples.quiet += dt; if (!off.has('touch')) touch.update(renderer, dt, x, z); };
  // The mirror picture is reprojected in the shader, so it may be a few frames old: seldom while you look ahead, more often while you turn. Ripples hide the age on rivers.
  let mAge = 99, mYaw = 0, mPitch = 0; const doMirror = (dt, e) => {
    pickMirror(dt, e); if ((tagT -= dt) < 0) { tagT = 3; mirror.tag(); } mAge++;
    if (ctx.quality.mirror === false) { mirror.level = null; kit.K.mirrorFade.value = 0; return; }
    if (!(active && (weight(active) > 0 || active === river) && api.eyeOver > .02)) { mirror.level = null; return; }
    const yaw = ctx.player?.yaw ?? 0, pitch = ctx.camera.rotation.x, turn = Math.abs(Math.atan2(Math.sin(yaw - mYaw), Math.cos(yaw - mYaw))) + Math.abs(pitch - mPitch);
    if (mirror.level !== null && Math.abs(mirror.level - active.level) < .25 && mAge < (active === river ? 5 : 4) && !(mAge >= 2 && turn > .035)) return;
    mAge = 0; mYaw = yaw; mPitch = pitch; mirror.render(active.level); kit.K.mirrorY.value = active.level; kit.K.mirrorFade.value = active === river ? .85 : .36; };
  const doBelow = (e, wy, has) => { let c = null; if (has && api.eyeOver < -.035) for (const q of bodies) if (q.level != null ? Math.abs(q.level - wy) < .05 && q.dist < q.r + 5 : q.line && q.dist < q.r) if (!c || q.still) c = q;
    if (c) { if (below.geometry !== c.mesh.geometry) { below.geometry = c.mesh.geometry; below.userData.water = c.mesh.userData.water; } below.position.copy(c.mesh.position); below.updateMatrix(); below.updateMatrixWorld(true); } below.visible = !!c; };
  const doMods = mods.map((m) => (dt) => m.update?.(dt, ctx, api));
  return { name: 'water', api, kit, bodies, lines, debug: { mirror, copy },
    update(dt) {
      const e = u.eye.value, b = ctx.player?.body, wx = b ? b.p.x : e.x, wz = b ? b.p.z : e.z; frames++;
      time('cull', doCull, e); hydro.update(wx, wz, frames === 2);
      const w = field.water(e.x, e.z), wy = w ? w.y : -1e9; api.level = wy; api.eyeOver = w ? e.y - wy : 9; const wb = b ? field.water(wx, wz) : null; api.depth = wb && b ? Math.max(0, wb.y - b.p.y) : 0; wets = hydro.n > 0 ? 0 : wets + dt; api.wetNear = wets < 1;
      time('sims', doSims, dt, wx, wz); for (let i = 0; i < mods.length; i++) if (!off.has(mods[i].name)) time(mods[i].name, doMods[i], dt);
      doBelow(e, wy, wy > -1e8); if (!off.has('mirror')) time('mirror', doMirror, dt, e);
    } };
}
/** For the ground material: wet footprints, drips and the sheen of splashed ground around the walker.
 *  const w = filmNodes(ctx, { xz }); wet = max(wet, w.wet); roughness = mix(roughness, .14, w.wet.mul(.8)); */
export function filmNodes(ctx, { xz }) {
  const { touch } = sims(ctx), T = tiling(touch.tex), W = touch.N * touch.dx, wet = Fn(() => { const w = float(0).toVar(); If(max(abs(xz.x.sub(u.eye.x)), abs(xz.y.sub(u.eye.z))).lessThan(W * .5 - .3), () => { const t = T.at(xz.div(W)).toVar(); w.assign(max(t.x, t.z.mul(.8)).clamp(0, 1)); }); return smoothstep(.02, .45, w); })(); return { wet };
}
export { WATER };

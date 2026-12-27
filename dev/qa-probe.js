// The inspector inside the page, used by tools/qa/explore.mjs. It watches the rules of the world every frame, and compares what is drawn with what one bumps into:
// the depth buffer is read back, and the same rays are marched through the colliders. window.__qa.report() gives everything found so far.
import { Fn, attributeArray, instanceIndex, ivec2, uniform, vec2, float, uint } from 'three/tsl';
import { Vector3 } from 'three/webgpu';
const L = 4096, wd = (d) => d - L * Math.floor(d / L + .5), r1 = (v) => +(+v).toFixed(1), r2 = (v) => +(+v).toFixed(2), D = Math.PI / 180, wait = (s) => new Promise((r) => setTimeout(r, s * 1000)), raf = () => new Promise((r) => requestAnimationFrame(r));
const { ctx } = globalThis.__mw, P = ctx.player, W = ctx.colliders, F = ctx.field, cam = ctx.camera, H = F.height;
const found = new Map(), frames = [], notes = [], T0 = performance.now();
const here = () => { const p = P.pos; return `${r1(wd(p.x))}, ${r1(wd(p.z))} (y ${r1(p.y)})`; };
function bug(kind, text, at = here()) { const cell = kind + at.replace(/\.\d/g, '').replace(/\(y.*/, ''), e = found.get(cell); if (e) { e.n++; return; } found.set(cell, { kind, at, text, n: 1, t: r1((performance.now() - T0) / 1000), yaw: Math.round(-P.yaw / D) }); }
// ---------------------------------------------------------------- every frame
const S = { last: ctx.stats.frames, air: 0, sx: 0, sz: 0, st: 0, held: 0, on: true, still: 0 };
const moveKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
(function watch() { requestAnimationFrame(watch); const f = ctx.stats.frames; if (f === S.last) return; S.last = f; const c = cam.position, b = P.body, p = b.p, dt = ctx.dt; if (!S.on) return;
  frames.push(dt * 1000); if (dt > .05 && f > 60) bug('long frame', `${(dt * 1000).toFixed(0)} ms`);
  if (![c.x, c.y, c.z, cam.rotation.x, cam.rotation.y, cam.rotation.z, cam.fov, p.x, p.y, p.z, b.v.x, b.v.z].every(Number.isFinite)) { bug('NaN', `camera ${[c.x, c.y, c.z, cam.rotation.x, cam.rotation.y].join(' ')}`); return; }
  const land = H(c.x, c.z), under = W.layer >= 0 || W.cut(c.x, c.z), built = b.ground.c;
  if (!under && !built && c.y < land + .02 && !b.act.on) bug('camera under the land', `${r2(land - c.y)} m deep`);
  if (!under) { const n = W.contacts(c.x, c.z, c.y - .03, c.y + .03, .10); for (let i = 0; i < n; i++) { const q = W.hits[i]; if (q.depth > .03 && q.c?.t !== 4 && !q.c?.door) { bug('camera inside a wall', `${r2(q.depth - .10)} m, shape ${q.c?.t} at ${r1(wd(q.c?.x ?? 0))}, ${r1(wd(q.c?.z ?? 0))}, act ${b.act.on}, seat ${P.seat.state}`); break; } } }
  if (W.layer >= 0) { const q = W.inTube(c.x, c.z); if (q.i < 0 || q.d > -.08 || c.y > q.top - .06) bug('camera in the rock of the mine', `sideways ${r2(q.d)}, roof ${r2(q.top - c.y)}`); }
  if (!b.grounded && !b.swimming && !b.act.on) { if ((S.air += dt) > 6) bug('falls for ever', `vy ${r1(b.vy)}`); } else S.air = 0;
  const want = !P.seat.active && !b.lie && moveKeys.some((k) => P.input.keys.has(k)); if (!want || Math.hypot(p.x - S.sx, p.z - S.sz) > .5) { S.sx = p.x; S.sz = p.z; S.st = 0; } else if ((S.st += dt) > 5) { S.st = -1e9; bug('cannot move', `slope ${b.slope.toFixed(0)}, wall ${b._w.on} ${b._w.on ? 'top ' + r1(b._w.top - p.y) + ' shape ' + b._w.c?.t : ''}, depth ${r1(b.depth)}, speed ${r2(b.gspeed)}`); }
  if (b._stuck.rescues > (S.rescues ?? 0)) { S.rescues = b._stuck.rescues; bug('had to be rescued', `slope ${b.slope.toFixed(0)}`); }
})();
// ---------------------------------------------------------------- what is drawn against what is solid
const GX = 72, GY = 40, N = GX * GY; let probe = null;
function build() { const pass = ctx.pipeline.scenePass, tD = pass.getTextureNode('depth'), size = uniform(vec2(1)), out = attributeArray(N, 'float');
  const c = Fn(() => { const i = instanceIndex, x = i.mod(uint(GX)).toFloat().add(.5).div(GX), y = i.div(uint(GX)).toFloat().add(.5).div(GY); out.element(i).assign(tD.load(ivec2(vec2(x, y).mul(size))).r); })().compute(N); return { c, out, size, tex: pass.getTexture('depth') }; }
const A = new Vector3(), B = new Vector3();
// a sloped slab ( roof, ramp ) is solid near its surface only
const NAMES = ['post', 'box', 'dome', 'rock', 'soft', 'stairs', 'tube'];
const solidDepth = (x, y, z, grow, tall = .02) => { const n = W.contacts(x, z, y - tall, y + tall, grow); let m = 0, c = null; for (let i = 0; i < n; i++) { const q = W.hits[i]; if (q.c?.t === 4 || q.c?.door || (q.c?.rise ?? 0) > .5 && y < W.top(q.c, x, z) - .4) continue; if (q.depth > m) { m = q.depth; c = q.c; } } SD.c = c; return m; }, SD = { c: null };
export async function scan(far = 9) {
  probe ??= build(); await raf(); const k = ctx.stats.frames; while (ctx.stats.frames === k) await raf(); const img = probe.tex.image; probe.size.value.set(img.width, img.height); cam.updateMatrixWorld(); const mw = cam.matrixWorld.clone(), ip = cam.projectionMatrixInverse.clone(), ox = cam.position.x, oy = cam.position.y, oz = cam.position.z;
  await ctx.renderer.computeAsync(probe.c); const d = new Float32Array(await ctx.renderer.getArrayBufferAsync(probe.out.value)); const ghosts = new Map(), walls = new Map(); let seen = 0, land = 0; const inMine = W.layer >= 0;
  for (let i = 0; i < N; i++) { const nx = ((i % GX) + .5) / GX * 2 - 1, ny = 1 - (Math.floor(i / GX) + .5) / GY * 2; A.set(nx, ny, Math.max(d[i], 1e-7)).applyMatrix4(ip).applyMatrix4(mw); B.set(A.x - ox, A.y - oy, A.z - oz); const dist = B.length(); B.divideScalar(dist || 1); const lim = Math.min(far, dist);
    if (d[i] > 1e-6 && dist < far) { seen++; const { x, y, z } = A, h = H(x, z), up = y - h; const w = F.water(x, z), leaf = (ctx.trees?.foliageAt?.(x, z, y)?.density ?? 0) > 0;
      if (up < .4 && up > -.5) land++;
      else if (!inMine && up > .4 && up < 2.1 && !leaf && !(w && Math.abs(w.y - y) < .5)) { const s = W.support(x, z, y + .3), floor = Math.abs(s.y - y) < .4; if (!floor && solidDepth(x, y, z, .35, .25) <= 0) { const key = `${Math.round(wd(x) / 1.2)},${Math.round(wd(z) / 1.2)}`, e = ghosts.get(key) ?? { n: 0, x: 0, y: 0, z: 0, lo: 9, hi: 0 }; e.n++; e.x += x; e.y += up; e.z += z; e.lo = Math.min(e.lo, up); e.hi = Math.max(e.hi, up); ghosts.set(key, e); } } }
    if (inMine) continue; for (let t = .5; t < lim - .5; t += .15) { const x = ox + B.x * t, y = oy + B.y * t, z = oz + B.z * t; if (y < H(x, z) + 2.4 && solidDepth(x, y, z, 0) > .16) { const c = SD.c, e = walls.get(c) ?? { n: 0, t, c, x, y, z }; e.n++; walls.set(c, e); break; } } }
  for (const e of ghosts.values()) if (e.n >= 5) bug('drawn but not solid', `${e.n} points, ${r1(e.lo)} to ${r1(e.hi)} m over the ground, seen from ${here()}`, `${r1(wd(e.x / e.n))}, ${r1(wd(e.z / e.n))}`);
  for (const e of walls.values()) if (e.n >= 14) bug('solid but not drawn', `${NAMES[e.c.t] ?? e.c.t} of ${r1(e.c.hx || e.c.r)} x ${r1(e.c.hz || e.c.r)} m, y ${r1(e.c.y0)} to ${r1(e.c.y1)}, ground ${r1(H(e.c.x, e.c.z))}, ${e.n} rays pass through it, seen from ${here()}`, `${r1(wd(e.c.x))}, ${r1(wd(e.c.z))}`);
  return { seen, land, ghosts: [...ghosts.values()].filter((e) => e.n >= 5).length, walls: [...walls.values()].filter((e) => e.n >= 14).length };
}
// metres to what is drawn straight ahead, and to the nearest thing in the middle of the picture
export async function ahead() { await scan(3); const d = new Float32Array(await ctx.renderer.getArrayBufferAsync(probe.out.value)), ip = cam.projectionMatrixInverse, at = (i) => { A.set(((i % GX) + .5) / GX * 2 - 1, 1 - (Math.floor(i / GX) + .5) / GY * 2, Math.max(d[i], 1e-7)).applyMatrix4(ip); return A.length(); }; let near = 1e9; for (let y = 12; y < 24; y++) for (let x = 24; x < 48; x++) near = Math.min(near, at(y * GX + x)); return { middle: r1(Math.min(999, at((GY >> 1) * GX + (GX >> 1)))), nearest: r2(Math.min(999, near)) }; }
// world position of what is drawn at picture points ( 0..1 from the top left ), with its height over the land and whether anything solid is there
export async function where(...uv) { await scan(3); const d = new Float32Array(await ctx.renderer.getArrayBufferAsync(probe.out.value)); return uv.map(([a, b]) => { const i = Math.min(GY - 1, Math.floor(b * GY)) * GX + Math.min(GX - 1, Math.floor(a * GX)); A.set(((i % GX) + .5) / GX * 2 - 1, 1 - (Math.floor(i / GX) + .5) / GY * 2, Math.max(d[i], 1e-7)).applyMatrix4(cam.projectionMatrixInverse).applyMatrix4(cam.matrixWorld); const w = F.water(A.x, A.z); return { x: r1(wd(A.x)), z: r1(wd(A.z)), y: r2(A.y), overLand: r2(A.y - H(A.x, A.z)), overWater: w ? r2(A.y - w.y) : null, solid: solidDepth(A.x, A.y, A.z, .3, .2) > 0 }; }); }
// ---------------------------------------------------------------- hands
const ev = (type, code) => dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
export const down = (c) => ev('keydown', c), up = (c) => ev('keyup', c), tap = async (c, s = .06) => { down(c); await wait(s); up(c); }, hold = async (c, s) => { for (const k of c.split('+')) down(k); await wait(s); for (const k of c.split('+')) up(k); };
export const look = async (yawDeg, pitchDeg = 0, s = .5) => { const t0 = performance.now(); let t = t0; while (t - t0 < s * 1000) { await raf(); const n = performance.now(); P.rig.addLook(yawDeg * D * (n - t) / 1000 / s, pitchDeg * D * (n - t) / 1000 / s); t = n; } };
export const at = async (x, z, heading = 0, pitch = 0, y) => { for (const k of [...P.input.keys]) up(k); if (P.seat.active) { P.seat.rise(); } P.place(x, z, -heading * D, pitch * D, y); ctx.events.emit('teleport'); S.sx = P.pos.x; S.sz = P.pos.z; S.st = 0; await wait(.7); };
// walk to a point like a person: look there, go, jump or step aside when it does not work
export async function go(x, z, { run = false, tol = 1, secs = 12 } = {}) { const t0 = performance.now(); down('KeyW'); if (run) down('ShiftLeft'); let ok = false; while (performance.now() - t0 < secs * 1000) { await raf(); const p = P.pos, dx = wd(x - p.x), dz = wd(z - p.z), d = Math.hypot(dx, dz); if (d < tol) { ok = true; break; } const e = Math.atan2(-dx, -dz) - P.rig.yawT; P.rig.addLook(Math.atan2(Math.sin(e), Math.cos(e)) * .12, 0); } up('KeyW'); up('ShiftLeft'); return ok; }
export const state = () => { const b = P.body; return { at: here(), eye: r2(cam.position.y - b.p.y), speed: r2(P.speed), surface: b.ground.surface, depth: r2(b.depth), swim: b.swimming, under: r2(P.submerged ?? 0), seat: P.seat.state, act: b.act.on, lie: b.lie, slope: r1(b.slope), layer: W.layer, keys: [...P.input.keys] }; };
export const memory = () => { const i = ctx.renderer.info; return { heapMB: r2((performance.memory?.usedJSHeapSize ?? 0) / 1048576), geometries: i.memory.geometries, textures: i.memory.textures, buffersMB: r1((i.memory.total ?? i.memory.attributesSize ?? 0) / 1048576), programs: i.memory.programs ?? null, colliders: W.count, listeners: [...(ctx.events.map?.values?.() ?? [])].reduce((n, l) => n + l.length, 0) }; };
export const pace = (n = 0) => { const a = frames.slice(n).sort((p, q) => p - q); return { frames: a.length, median: r1(a[a.length >> 1] ?? 0), p99: r1(a[a.length * .99 | 0] ?? 0), max: r1(a.at(-1) ?? 0), over21: a.filter((v) => v > 21).length }; };
export const clear = () => { frames.length = 0; }, note = (t) => notes.push(t), watchOn = (v) => { S.on = v; };
export const report = () => ({ bugs: [...found.values()], notes, pace: pace(), memory: memory() });
export { bug, here, wait, ctx, P, W, F };
globalThis.__qa = { scan, ahead, where, down, up, tap, hold, look, at, go, state, memory, pace, clear, note, report, bug, here, wait, watchOn };

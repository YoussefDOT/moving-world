// What the plants need to know about the land: baked maps when they exist, the analytic test hills of ?stub otherwise. All TSL here is safe in compute and vertex stages.
import { Vector2, Vector3, Vector4 } from 'three/webgpu';
import { Fn, texture, uniform, uniformArray, vec2, vec3, vec4, float, sin, cos, normalize, smoothstep, dot, abs, max, length } from 'three/tsl';
import { noiseAt, initTint } from './tint.js';
import { L } from '../core/config.js';
import { u } from '../core/uniforms.js';
let env = null;
// The eye without the bobbing of the steps. How many plants stand is worked out from the angle at which one looks over them; with the real eye the whole meadow would breathe with every step.
export const calmEye = uniform(new Vector3(0, 1e5, 0));
function trackEye(ctx) { const e = u.eye.value, c = calmEye.value, d = e.y - c.y; c.x = e.x; c.z = e.z; c.y = Math.abs(d) > 1.5 ? e.y : c.y + d * (1 - Math.exp(-(ctx.dt ?? .016) / .7)); }
const wrapD = (d) => d - L * Math.round(d / L);
// Places composed for a view: the seat, and the open window in front of it ( direction in zw, twice as long where there is a seat with trodden ground ). Nearest four to the walker.
export const CLEAR = 4, clearU = uniformArray(Array.from({ length: CLEAR }, () => new Vector4(1e6, 1e6, 0, 1)), 'vec4');
let clearList = [], clearT = 0;
function trackClear(ctx) {
  const c = ctx.camera.position, a = clearU.array; if ((clearT -= ctx.dt ?? .016) > 0) return; clearT = .4;
  for (const e of clearList) { e.nx = c.x + wrapD(e.x - c.x); e.nz = c.z + wrapD(e.z - c.z); e.d = Math.hypot(e.nx - c.x, e.nz - c.z); } clearList.sort((p, q) => p.d - q.d);
  for (let i = 0; i < CLEAR; i++) { const e = clearList[i]; if (e) a[i].set(e.nx, e.nz, e.dx * e.seat, e.dz * e.seat); }
}
// xz -> vec3( trodden 0..1 around the seat, window 0..1 where nothing may reach a seated eye, long view 0..1 where nothing taller than that may stand: reeds part in front of a lake bench )
const clearAt = Fn(([xz]) => {
  const trod = float(0).toVar(), win = float(0).toVar(), view = float(0).toVar();
  for (let i = 0; i < CLEAR; i++) { const e = clearU.element(i), k = length(e.zw).toVar(), f = e.zw.div(k).toVar(), d = xz.sub(e.xy).toVar(), a = dot(d, f).toVar(), b = abs(d.x.mul(f.y).sub(d.y.mul(f.x))); trod.assign(max(trod, smoothstep(2.2, .6, length(d)).mul(k.sub(1)))); win.assign(max(win, smoothstep(-1.6, -.4, a).mul(smoothstep(15, 9, a)).mul(smoothstep(a.max(0).mul(.55).add(2.4), a.max(0).mul(.55).add(1.4), b)))); view.assign(max(view, smoothstep(-1, 2, a).mul(smoothstep(95, 60, a)).mul(smoothstep(a.max(0).mul(.34).add(6), a.max(0).mul(.24).add(3), b)).mul(k.sub(1)))); }
  return vec3(trod, win, view);
});
// height( xz ) m | normal( xz ) -> nx, nz | mask( xz ) -> path distance / 16 m, wet, grass density, tree cover | path( xz, mask ) -> metres to the footpath with the same ragged edge as the ground
// water( xz ) -> depth m ( negative on land ), turbulence, flow x, flow z | wind( xz, t ) -> direction x, direction z, pull 0..1 | built( xz ) -> true on paved ways | clear( xz ) see above
export function plantEnv(ctx) {
  if (env) return env; initTint(ctx); ctx.events?.on?.('wrap', () => { clearT = 0; });
  if (ctx.maps) {
    const { maps, wind } = ctx, w = ctx.field.world, seat = (x, z, h, k = 2) => { const a = h * Math.PI / 180; clearList.push({ x, z, dx: Math.sin(a), dz: -Math.cos(a), d: 0, seat: k }); };
    for (const [x, z, h] of w.benches ?? []) seat(x, z, h);
    // the places move their benches to level ground ( the dock seat stands on the pier ), but people still stop on the grass beside the pier and look out over the lake
    if (w.landmarks?.LakeDock) seat(w.landmarks.LakeDock[0], w.landmarks.LakeDock[1], 282); if (w.spawn) seat(w.spawn.x, w.spawn.z, w.spawn.heading ?? 0, 1);
    env = { height: (p) => maps.heightAt(p), normal: (p) => maps.normalAt(p).xz, mask: (p) => maps.maskAt(p).level(0), water: (p) => (maps.hydroAt ? maps.hydroAt(p).level(0) : vec4(-4, 0, 0, 0)), wind: (p, t) => { const w = wind.windAt(p, t).toVar(); return vec3(w.xy, w.z.mul(1.35)); },
      path: (p, m) => m.x.mul(16).add(texture(maps.noise, p.div(2.9)).level(0).r.sub(.5).mul(.7)), built: (p) => maps.controlAt(p).level(0).r.mul(255).greaterThan(12.5), clear: clearAt, update: () => { trackEye(ctx); trackClear(ctx); } };
  } else {
    const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search), dir = uniform(new Vector2(.8, .6)), path = q.has('path'), pool = q.has('pool');
    const h = (p) => sin(p.x.div(31)).mul(cos(p.y.div(27))).mul(3).add(sin(p.x.div(120).add(1)).mul(sin(p.y.div(90))).mul(7)).add(sin(p.x.div(4)).mul(sin(p.y.div(5))).mul(.25));
    env = { stub: true, height: (p) => h(vec2(p)), normal: (p) => { const a = h(p.add(vec2(.5, 0))).sub(h(p.sub(vec2(.5, 0)))), b = h(p.add(vec2(0, .5))).sub(h(p.sub(vec2(0, .5)))); return normalize(vec3(a.negate(), 1, b.negate())).xz; },
      mask: (p) => vec4(path ? p.x.sub(sin(p.y.div(14)).mul(3)).abs().div(16).clamp(0, 1) : float(1), 0, 1, 0), water: (p) => (pool ? vec4(float(1.2).sub(h(vec2(p))), 0, 0, 0) : vec4(-4, 0, 0, 0)),
      path: (p, m) => m.x.mul(16).add(noiseAt(p, 3.1).g.sub(.5).mul(.7)), built: () => float(0).greaterThan(1), clear: () => vec3(0), update() { trackEye(ctx); },
      wind: (xz, t) => { const g1 = noiseAt(vec2(xz).sub(dir.mul(t.mul(5))), 95).r, g2 = noiseAt(vec2(xz).sub(dir.mul(t.mul(3.2))), 23).g; return vec3(dir, g1.mul(g1).mul(.75).add(g2.mul(.25)).mul(.6 * 1.35)); } };
  }
  return env;
}

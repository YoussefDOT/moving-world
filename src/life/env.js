// What every living thing may ask about the world, read once per frame. All x, z here are "life" coordinates: see lap.js. The baked field takes any coordinate, so only drawing, sound and water rings need converting.
import { L } from '../core/config.js'; import { lap } from './lap.js'; import { MOVE } from '../player/move.js';
import { clamp, lerp, ss, wrapPi, DEG } from './rig.js';
export const IDS = ['down', 'lawn', 'stair', 'cloud', 'amber', 'canola', 'hearth', 'lake', 'bone', 'lily', 'hollow', 'grey'];
const HEARD = new Set(['chaffinch', 'robin', 'redKite', 'gull', 'flush', 'wingsFar', 'bumblebee', 'woodpecker', 'tawnyOwl', 'swallow', 'plop', 'greatTit']);   // names the sound engine knows
export const near = (v, ref) => v + L * Math.round((ref - v) / L);
export const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a), sign = () => Math.random() < .5 ? -1 : 1;
export class Env {
  constructor(ctx) {
    this.ctx = ctx; this.f = ctx.field; this.b = new Float32Array(12); this.w = {}; for (const k of IDS) this.w[k] = 0; this.top = 'down'; this.t = 0; this.x = this.y = this.z = 0; this.px = this.py = this.pz = 0; this.yaw = 0; this.h = 0; this.speed = 0; this.vx = this.vz = 0; this.still = 0; this.turn = 0;
    this.seated = false; this.sat = 0; this.dusk = 0; this.tan = .8; this.half = .7; this.lastYaw = null; this.tick = 0; this.run = false; this.elev = 34; this.ember = false; this._w = { u: 2, dx: 1, dz: 0 }; this._n = { x: 0, y: 1, z: 0 }; this._p = { x: 0, y: 0, z: 0 }; this.lamps = ctx.lamps ??= []; this.height = (x, z) => this.f.height(x, z);
    this.rain = 0; this.dry = 99; this.gustT = 99; this.pause = false; this.reading = false; ctx.events.on('weather', (e) => { if (e?.id === 'gust') this.gustT = 0; });
    ctx.events.on('wrap', (e) => { lap.value.x += e.dx; lap.value.z += e.dz; });
  }
  update(dt) {
    const c = this.ctx, e = c.u.eye.value, p = c.player, q = p.pos, lx = lap.value.x, lz = lap.value.z; this.t = c.u.time.value; this.x = e.x - lx; this.y = e.y; this.z = e.z - lz; this.vx = p.body.v.x; this.vz = p.body.v.z; this.px = q.x - lx; this.py = q.y; this.pz = q.z - lz; this.speed = p.speed; this.yaw = p.yaw;
    this.run = p.speed > Math.max(2.8, MOVE.walk * 1.3);                                                          // faster than the pace somebody chose for a walk
    this.h = Math.atan2(-Math.sin(p.yaw), -Math.cos(p.yaw));                                                      // heading as used here: forward = ( sin h, cos h )
    if (this.lastYaw !== null && dt > 0) this.turn += (Math.abs(wrapPi(p.yaw - this.lastYaw)) / dt - this.turn) * Math.min(1, dt * 10); this.lastYaw = p.yaw; this.still = p.speed < .15 ? this.still + dt : 0; this.seated = p.seated; this.sat = p.seated ? this.sat + dt : 0; this.tan = Math.tan(c.camera.fov * DEG / 2) * c.camera.aspect; this.half = Math.atan(this.tan);
    // small weather ( src/sky/weather.js ): everything holds still from the moment a gust is on its way until it has passed its height, through a shower and a little after
    this.rain = c.weather?.rain ?? 0; this.dry = this.rain > .04 ? 0 : this.dry + dt; this.gustT += dt; this.pause = this.dry < 9 || this.gustT < 7.5;
    if ((this.tick++ & 15) === 0) {
      this.f.biomes(q.x, q.z, this.b); let m = -1; for (let i = 0; i < 12; i++) { this.w[IDS[i]] = this.b[i]; if (this.b[i] > m) { m = this.b[i]; this.top = IDS[i]; } }
      const el = this.elev = Math.asin(clamp(c.u.sunDir.value.y, -1, 1)) / DEG; this.dusk = ss(17, 11, el); this.ember = Math.hypot(near(-430, q.x) - q.x, near(690, q.z) - q.z) < 110; this.wind(this.px, this.pz);
    }
  }
  wind(x, z) { const w = this.ctx.wind, o = this._w; if (w?.sample) { const r = w.sample(x, z, this.t); o.u = r.u; o.dx = r.dx; o.dz = r.dz; } else { o.u = 2.2 + 1.2 * Math.sin(this.t * .23 + x * .01) + .6 * Math.sin(this.t * .71 + z * .02); o.dx = .8; o.dz = .6; } return o; }
  normal(x, z) { return this.f.normal(x, z, this._n) ?? this._n; }
  water(x, z) { return this.f.water(x, z); }                                  // one shared object: read it before you ask again
  wet(x, z) { return this.f.water(x, z)?.depth ?? 0; }
  dist(x, z) { return Math.hypot(x - this.px, z - this.pz); }
  // signed angle off the view axis, + = right of centre
  off(x, z) { return -wrapPi(Math.atan2(x - this.x, z - this.z) - this.h); }
  at(bearing, d, o) { const a = this.h - bearing; o.x = this.x + Math.sin(a) * d; o.z = this.z + Math.cos(a) * d; return o; }
  // line of sight over the terrain
  sees(x, y, z, lift = .25) { const n = 9; for (let k = 1; k < n; k++) { const t = k / n; if (this.f.height(lerp(this.x, x, t), lerp(this.z, z, t)) + lift > lerp(this.y, y, t)) return false; } return true; }
  inFrame(x, z, margin = .14) { return Math.abs(this.off(x, z)) < this.half + margin; }
  hiddenAt(x, y, z) { return !this.inFrame(x, z) || !this.sees(x, y, z); }
  slope(x, z) { return Math.acos(clamp(this.normal(x, z).y, -1, 1)) / DEG; }
  // no trunk, rock, wall or bush within r. Colliders are kept in the base domain
  clear(x, z, r = 1) { const l = this.ctx.colliders?.near(x, z); if (!l) return true; for (const o of l) { const d = Math.hypot(near(o.x, x) - x, near(o.z, z) - z) - (o.t === 0 || o.t === 5 ? o.r : Math.hypot(o.hx, o.hz)); if (d < r) return false; } return true; }
  // ground where something as small as a bird can be seen: paths, stone, leaves, moss ( not the lawn: its blades are taller than a finch )
  bare(x, z) { const n = this.f.surface?.(x, z)?.name; return n !== 'grass' && n !== 'tallGrass'; }
  hole(x, z) { return !!this.f.hole?.(x, z); }
  say(name, x, y, z, gain = 1) { if (!HEARD.has(name)) return; const p = this._p; p.x = x + lap.value.x; p.y = y; p.z = z + lap.value.z; try { this.ctx.audio?.oneShot?.(name, { x: p.x, y: p.y, z: p.z }, gain); } catch { /* sound is optional */ } }
  ripple(x, z, r = .3, power = .5) { this.ctx.water?.disturb?.(x + lap.value.x, z + lap.value.z, clamp(r * .3, .05, .3), power * .022); }
}

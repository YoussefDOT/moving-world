// Sky, light and air. Owns the sun, the sky light, the clouds, the fog and the blended mood that everything else reads from ctx.mood.
import { Vector2, Vector3, Vector4 } from 'three/webgpu';
import { Fn, uniform, mix, round, smoothstep, positionWorld } from 'three/tsl';
import { tap2, panorama } from './tex.js';
import { MOODS, MOOD_ID, EMBER, emptyMood, mixMoods, crawl, retune } from './moods.js';
import { createNoise } from './noise.js'; import { createAtmosphere } from './atmosphere.js'; import { createClouds } from './clouds.js'; import { createRanges } from './ranges.js';
import { createAir } from './air.js'; import { createDome } from './dome.js'; import { createSea } from './sea.js'; import { createHorizon } from './horizon.js'; import { createParticles, createSpeckPass } from './particles.js'; import { SkyLight } from './light.js'; import { createWeather } from './weather.js';
import { L } from '../core/config.js';

const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const V3 = () => uniform(new Vector3()), V4 = (...a) => uniform(new Vector4(...a));
const WIND = { x: 3.8, z: 2.6 };                                       // m/s at cloud height
const SEA = { z: -1930, half: 640, top: 172 };                         // the cloud-filled valley behind the Spine
// Eye adaptation, report 04 section 6: 0.5 s toward bright, 1.3 s toward dark, at most 1.25 EV from the area's grade.
const ZONES = { open: { ev: 0, fog: 1 }, outside: { ev: 0, fog: 1 }, house: { ev: .9, fog: .35 }, tower: { ev: .45, fog: .6 }, mine: { ev: 1.25, fog: .06 }, cave: { ev: 1.25, fog: .06 }, canopy: { ev: .3, fog: 1 } };

export async function create(ctx) {
  const { renderer, scene, u, flags, field } = ctx, forced = flags.mood && MOOD_ID[flags.mood] !== undefined ? MOOD_ID[flags.mood] : -1;
  const S = { top: V3(), hor: V3(), air: V3(), airD: uniform(1e-4), art: uniform(.8), lut: uniform(2), pw: uniform(.5), halo: uniform(1), g: uniform(.55), cloudL: V3(), cloudS: V3(), streak: uniform(0), offA: uniform(new Vector2()), offB: uniform(new Vector2()), drift: uniform(new Vector2()),
    cloudShadow: V4(.0859, .5078, 0, 0), pass: V4(0, 0, 1 / 120, 0), seaBox: V4(SEA.z, SEA.half, SEA.top, flags.stub ? 0 : 1), sea: uniform(0), range: uniform(1), rock: V3(), snow: uniform(0), indoor: V4(1, 0, 0, 0), windAir: { x: .55, z: .22 } };
  const mood = ctx.mood = emptyMood(), w = new Float32Array(13), target = new Float32Array(13), bw = new Float32Array(12);

  function weigh(x, z) {                                               // biome weights, softened to a 100 m border
    if (forced >= 0) { target.fill(0); target[forced] = 1; return; }
    field.biomes(x, z, bw); let s = 0; for (let i = 0; i < 12; i++) { const b = bw[i], t = b * b * (3 - 2 * b); target[i] = t; s += t; }
    const dx = x - EMBER.x - L * Math.round((x - EMBER.x) / L), dz = z - EMBER.z - L * Math.round((z - EMBER.z) / L), e = Math.min(1, Math.max(0, 1.25 - Math.hypot(dx, dz) / EMBER.r)), em = e * e * (3 - 2 * e);
    for (let i = 0; i < 12; i++) target[i] *= (1 - em) / (s || 1); target[12] = em;
  }
  const noise = createNoise(renderer), atm = createAtmosphere(), pano = panorama(), clouds = createClouds(noise, pano), ranges = createRanges(renderer, pano); ranges.free();
  if (forced >= 0) ctx.field = Object.assign(Object.create(field), { biomes(x, z, o) { o.fill(0); if (forced < 12) o[forced] = 1; else o[7] = 1; return o; } });
  const horizon = createHorizon(ctx);
  const air = createAir(ctx, noise, S, forced, horizon); ctx.field = field;
  const dome = createDome({ atm, clouds, pano, noise, air, S }); scene.add(dome.mesh); scene.fogNode = air.fogNode;
  const sea = createSea({ renderer, noise, S, air, hz: horizon, SEA }); scene.add(sea.mesh); const specks = createSpeckPass(ctx); let motes = null;

  // About a fifth of the land lies under drifting cloud shade, in patches of 100 to 300 m; the start offset leaves the first hill, the lawn and the tower in the sun.
  // Sun: colour uniform x drifting cloud shadow. Everything lit by ctx.sun gets it; others can call cloudShadow(xz).
  const lap2 = (d) => d.sub(round(d.div(L)).mul(L));                       // the shortest way round the world
  const cloudShadow = Fn(([xz]) => { const n = tap2(noise.n2, xz.div(1024).add(S.cloudShadow.xy)).r.toVar(), own = smoothstep(.62, 1.05, lap2(xz.sub(S.pass.xy)).length().mul(S.pass.z).add(n.sub(.48).mul(.5))); return mix(1, smoothstep(.24, .34, n), S.cloudShadow.z).mul(mix(1, own, S.pass.w)); });
  const sunVisibility = (p) => (horizon ? cloudShadow(p.xz).mul(horizon.sunOverTerrain(p, p.sub(u.eye).length())) : cloudShadow(p.xz));
  ctx.sun.colorNode = Fn(() => u.sunColor.mul(sunVisibility(positionWorld)))(); ctx.sun.intensity = 1;
  scene.remove(ctx.hemi); const hemi = ctx.hemi = new SkyLight(0xffffff, 0xffffff, 1); if (field.canopy) hemi.cover = air.tC; scene.add(hemi);

  const zone = { kind: 'open', ev: 0, fog: 1, evT: 0, fogT: 1 }, was = { x: 0, z: 0 }, wrap = (d) => Math.abs(d - L * Math.round(d / L)); let elev = -1, lastId = '';
  const set3 = (n, a) => n.value.set(a[0], a[1], a[2]);
  function apply() {
    const m = mood, G = ctx.grade, uw = u.underwater.value, inside = Math.min(1, (1 - zone.fog) / .65);   // indoors the eye also gets used to the colour of the light
    set3(S.top, m.top); set3(S.hor, m.hor); set3(S.air, m.air); set3(S.cloudL, m.cloudL); set3(S.cloudS, m.cloudS); set3(S.rock, m.rock);
    S.airD.value = m.airD * (1 - uw) + .11 * uw; if (uw > 0) S.air.value.lerp(air.F.med.value, uw);
    S.art.value = m.art; S.lut.value = m.lut; S.pw.value = m.pw; S.halo.value = m.halo; S.g.value = m.g; S.streak.value = m.streak; S.range.value = m.range; S.snow.value = m.snow; S.cloudShadow.value.z = m.shadow; S.sea.value = m.sea;
    u.sunColor.value.setRGB(m.sun[0], m.sun[1], m.sun[2]); ctx.sun.color.copy(u.sunColor.value);
    const f = m.fill; u.skyAmbient.value.setRGB(f * m.fillC[0], f * m.fillC[1], f * m.fillC[2]); u.groundAmbient.value.setRGB(f * m.fillC[0] * m.bounce[0], f * m.fillC[1] * m.bounce[1], f * m.fillC[2] * m.bounce[2]);
    hemi.color.copy(u.skyAmbient.value); hemi.groundColor.copy(u.groundAmbient.value); hemi.side.value.setRGB(m.side[0], m.side[1], m.side[2]).multiplyScalar(1 - .7 * inside);
    const ev = m.ev * 2 ** zone.ev; G.ev.value = u.exposure.value = ev; set3(G.lift, m.lift); set3(G.gain, m.gain); G.pow.value = m.pow; G.sat.value = m.sat + (Math.min(m.sat, .88) - m.sat) * inside; G.bloom.value = m.bloom; const cs = m.cloudS, cl = m.cloudL; S.indoor.value.set(zone.fog, cs[0] * .55 + cl[0] * .12, cs[1] * .55 + cl[1] * .12, cs[2] * .55 + cl[2] * .12);
  }
  const setElev = (e) => { elev = e; mood.elevNow = e; ctx.setSun(e); atm.update(renderer, u.sunDir.value.y); };
  const hourElev = (h) => Math.max(1.5, 50 * Math.sin(Math.PI * Math.min(1, Math.max(0, (h - 5.5) / 13.5))));
  /** Put light, sky, clouds and air straight to their values for where the walker is (load, teleport, spawn). */
  function snap(x = u.walker.value.x, z = u.walker.value.z) {
    weigh(x, z); w.set(target); mixMoods(w, mood); setElev(flags.hour != null ? hourElev(flags.hour) : mood.elev); zone.ev = zone.evT; zone.fog = zone.fogT; apply(); mood.sunDir = u.sunDir.value; clouds.fill(renderer, cloudIn()); air.reset(); was.x = x; was.z = z;
  }
  const cin = { sd: u.sunDir.value, cov: 0, cden: 0, cbase: 0, ctop: 0 }, cloudIn = () => { cin.cov = mood.cov; cin.cden = mood.cden; cin.cbase = mood.cbase; cin.ctop = mood.ctop; return cin; };
  const weather = createWeather(ctx, { S, air, zone, mood });
  const p0 = ctx.player?.pos ?? { x: 0, z: 0 }; snap(p0.x, p0.z);

  const api = {
    name: 'sky', S, noise, atm, clouds, ranges, horizon, air, sea, mood, weights: w, get motes() { return motes; }, moods: MOODS, retune, hemi,
    /** TSL: sun visibility under drifting clouds at world xz, 0..1. */ cloudShadow,
    /** TSL: clouds x mountain shadow at a world position, 0..1. Already inside ctx.sun for lit materials. */ sunVisibility,
    /** TSL: sky radiance toward a world direction, for reflections. */ skyAt: dome.skyAt,
    /** TSL: vec4(light, transmittance) of the air perspective toward dir over d metres. */ aerial: air.aerial,
    snap, /** Start a small weather by hand: gust, cloudshadow, sunshower, wisp. */ weather,
    /** 'open' (or 'outside') | 'house' | 'tower' | 'mine' | 'canopy'. The eye takes a moment to follow. */
    setExposureZone(kind = 'open', instant = false) { const q = ZONES[kind] ?? ZONES.open; zone.kind = kind; zone.evT = q.ev; zone.fogT = q.fog; if (instant) { zone.ev = q.ev; zone.fog = q.fog; } },
    /** A second way to go under water: fill the air volume with this colour (scene-linear) and density as u.underwater goes to 1. The water module
     *  does it per pixel in its own lens pass and leaves u.underwater at 0, so the two never stack. */
    setWater(r, g, b, density = .16) { air.F.med.value.set(r, g, b, air.F.med.value.w); api.waterDensity = density; }, waterDensity: .16,
    update(dt) {
      const W = u.walker.value; if (wrap(W.x - was.x) + wrap(W.z - was.z) > 40) snap(W.x, W.z); was.x = W.x; was.z = W.z;   // set down somewhere else: no slow fade from the old place
      const lead = Math.min(25, W.w * 12), yaw = ctx.player?.yaw ?? 0; weigh(W.x - Math.sin(yaw) * lead, W.z - Math.cos(yaw) * lead);
      const a = 1 - Math.exp(-dt / 5); let s = 0; for (let i = 0; i < 13; i++) s += w[i] += (target[i] - w[i]) * a; for (let i = 0; i < 13; i++) w[i] /= s; mixMoods(w, mood);
      const goal = flags.hour != null ? elev : mood.elev, step = crawl(elev) * dt, de = goal - elev; if (Math.abs(de) > 1e-3) setElev(elev + Math.max(-step, Math.min(step, de)));
      const under = zone.evT > 0 || !field.canopy ? 0 : ease((field.canopy(W.x, W.z) - .3) / .5) * .3 * Math.max(0, 1 - w[MOOD_ID.hollow] - w[MOOD_ID.lily]), evT = zone.evT + under;   // under dense crowns the eye opens a little; stepping out blooms, then settles
      zone.ev += (evT - zone.ev) * (1 - Math.exp(-dt / (evT > zone.ev ? 1.3 : .5))); zone.fog += (zone.fogT - zone.fog) * (1 - Math.exp(-dt / .8));
      if (ctx.wind?.sample) { const q = ctx.wind.sample(W.x, W.z, u.time.value), k = 1 - Math.exp(-dt * 2); S.windAir.x += (q.dx * q.u * .45 - S.windAir.x) * k; S.windAir.z += (q.dz * q.u * .45 - S.windAir.z) * k; }
      const uw = u.underwater.value; air.F.med.value.w = uw * api.waterDensity; if (uw > 0) { const q = field.water(W.x, W.z); if (q) air.F.wy.value = q.y; }
      if (!flags.freeze) weather.update(dt); apply();
      const on = api.debug; dome.mesh.visible = on.dome;
      if (!flags.freeze) { if (on.clouds) clouds.update(renderer, dt, cloudIn(), WIND); const c = S.cloudShadow.value; c.x = (c.x - WIND.x * dt / 1024) % 1; c.y = (c.y - WIND.z * dt / 1024) % 1; }
      S.drift.value.copy(clouds.drift); S.offA.value.copy(clouds.drift).sub(clouds.off[0].value); S.offB.value.copy(clouds.drift).sub(clouds.off[1].value);
      dome.mesh.position.copy(ctx.camera.position); dome.mesh.updateMatrixWorld(); if (on.air) air.update(dt, flags.freeze); sea.update(flags.freeze ? 0 : dt, on.sea ? mood.sea : 0, WIND);
      if (!motes && air.built) motes = createParticles(ctx, S, air, specks); motes?.update(flags.freeze ? 0 : dt, mood, on.motes && !(ctx.water?.eyeOver < 0) ? zone.fog * (1 - uw) : 0);
      if (mood.id !== lastId) { lastId = mood.id; ctx.events?.emit('biome', { id: lastId }); }
    },
    /** Switches for A/B timing. */ debug: { dome: true, clouds: true, air: true, sea: true, motes: true },
    dispose() { scene.remove(dome.mesh, sea.mesh, hemi); if (motes) scene.remove(motes.all.leaf); },
  };
  ctx.events?.on('zone', (z) => api.setExposureZone(z.kind));             // rooms report themselves (src/places/kit-wood.js)
  return api;
}

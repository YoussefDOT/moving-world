// Bench for grass and plants. /dev/grass.html?dev&stub&area=amber&mood=amber&at=0,0,40  (add &path for a test path, &no=plants, &lineup for the plant catalogue)
import { create } from '../src/game.js'; import { MODULES } from '../src/modules.js'; import { flags } from '../src/core/config.js';
import { PlaneGeometry, Mesh, FogExp2 } from 'three/webgpu';
import { Fn, positionWorld, vec3, float, mix, length, texture, vec2, normalize, positionLocal, uniform, color } from 'three/tsl';
import { height } from '../src/core/stub.js'; import { u } from '../src/core/uniforms.js';
const q = new URLSearchParams(location.search); if (flags.stub) flags.no.push('sky', 'audio', 'ui');
for (const m of MODULES) if (['grass', 'plants'].includes(m.name) && !flags.no.includes(m.name) && (!flags.only || flags.only.includes(m.name)) && (m.name !== 'plants' || !q.has('noplants'))) m.world = false;
// report 05, section 7: elevation, sun, fill intensity + colour, sky top, sky horizon, ev, lift, gain, pow, sat, bloom, fog density, fog colour
const MOODS = {
  down: [34, [9, 7.8, 6.3], 1.4, [.75, .95, 1.2], [.133, .513, 1.497], [1.1, 2, 2.68], .5, [.085, .11, .095], [.955, .95, .965], 1.22, 1.22, .1, .0004, [1.1, 2, 2.68]],
  lawn: [42, [10.3, 9.1, 7.6], 1.8, [.8, 1.05, 1], [.294, .572, 1.02], [.923, 1.35, 1.55], .6, [.065, .11, .095], [.93, .94, .88], 1.25, 1.08, .08, .002, [.131, .176, .168]],
  stair: [46, [11.7, 10.5, 8.9], 5.1, [.85, 1, 1.12], [.386, 1.23, 2.8], [3.21, 5.44, 6.35], .42, [.06, .085, .07], [1, 1, 1], 1.18, 1.15, .08, .0003, [2, 3.36, 4.04]],
  cloud: [14, [3.4, 2.5, 1.5], 3.2, [.95, 1, 1.05], [4.22, 3.76, 3.45], [2.61, 2.73, 2.79], .42, [.14, .18, .15], [.945, .93, .9], 1.25, 1.1, .14, .0004, [1.31, 1.55, 1.92]],
  amber: [11, [7.6, 5.1, 2.7], 1.5, [.95, 1, .95], [.632, .645, .554], [1.11, .904, .583], .55, [.085, .095, .08], [.95, .905, .83], 1.25, 1.12, .12, .001, [.048, .078, .075]],
  canola: [6, [6.4, 3.2, 1.15], 1.3, [1.1, .95, .95], [1.51, 1.53, 1.81], [4.41, 1.9, 1.51], .55, [.15, .11, .06], [.93, .88, .86], 1.18, 1.18, .16, .0006, [1.91, .936, .65]],
  hearth: [10, [10.1, 6.6, 3.3], 2.6, [1.1, 1, .7], [13.6, 7.3, 3.5], [8.76, 4.73, 1.38], .55, [.075, .045, .005], [1, .975, .84], 1.22, 1.22, .22, .0012, [1.51, 1.13, .461]],
  hollow: [20, [8.4, 6.7, 4.6], 1.4, [.8, 1, 1.25], [.126, .15, .186], [.399, .393, .346], 1.1, [.012, .045, .06], [.97, .95, .91], 1.28, 1.16, .18, .006, [.26, .305, .392]],
  grey: [38, [2, 1.75, 1.45], 3.2, [.98, 1, 1.03], [2.42, 2.56, 2.52], [1.52, 1.77, 1.84], .7, [.09, .092, .095], [.97, .975, .985], 1.22, .6, .1, .008, [.597, .703, .767]],
  lake: [13, [8, 5.7, 3.3], 2.2, [1.05, 1, .8], [2.55, 2.86, 3.69], [4.81, 4.25, 2.6], .55, [.045, .045, .02], [1, .97, .93], 1.22, 1.18, .18, .001, [1.22, 1.11, .691]],
  lily: [40, [6.8, 6, 5], 2, [.95, 1, 1.05], [.26, .342, .442], [.506, .649, .626], .85, [.01, .014, .01], [.96, .96, .92], 1.35, 1, .08, .002, [.068, .077, .094]],
  bone: [24, [6.5, 5.9, 5], 4.2, [.9, 1, 1.14], [.9, 1.35, 2.1], [2.6, 3.1, 3.6], .45, [.085, .1, .11], [.96, .97, 1], 1.15, .82, .08, .0005, [1.7, 2.1, 2.5]],
};
if (q.has('sp')) { const { PLAN } = await import('../src/flora/species.js'); for (const k in PLAN) PLAN[k] = q.get('sp').split(',').map((n) => [n, +(q.get('dn') ?? 6), 0]); }   // only these species, evenly
(async () => {
  const game = await create({ canvas: document.querySelector('#view'), spawn: { x: 0, z: 0, yaw: 0, pitch: 0 } }), { ctx } = game; globalThis.__mw = game;
  if (flags.stub) {
    const M = MOODS[flags.mood ?? q.get('area') ?? 'down'] ?? MOODS.down, g = ctx.grade, L = game.look = M;
    ctx.setSun(+(q.get('elev') ?? M[0]), +(q.get('az') ?? 290)); ctx.sun.color.setRGB(...M[1]); u.sunColor.value.setRGB(...M[1]);
    ctx.hemi.intensity = M[2]; ctx.hemi.color.setRGB(...M[3]); ctx.hemi.groundColor.setRGB(...M[3].map((v) => v * .4));
    ctx.dome.material.colorNode = mix(vec3(...M[5]), vec3(...M[4]), normalize(positionLocal).y.max(0).pow(.5)); ctx.dome.material.needsUpdate = true;
    g.ev.value = M[6]; g.lift.value.set(...M[7]); g.gain.value.set(...M[8]); g.pow.value = M[9]; g.sat.value = M[10]; g.bloom.value = M[11];
    ctx.scene.fog = new FogExp2(0, M[12]); ctx.scene.fog.color.setRGB(...M[13]);
    const stub = ctx.scene.children.find((o) => o.isGroup && o.children.length > 100); // own ground, tinted like the real terrain, without the test posts
    if (stub) { stub.visible = false; if (!q.has('posts')) for (const o of stub.children) o.visible = false; }
    const { groundUnderGrass, GroundMaterial, noiseAt } = await import('../src/flora/tint.js'), { plantEnv } = await import('../src/flora/env.js'), env = plantEnv(ctx), tex = await ctx.assets.tex('forrest_ground_01_a'), pth = await ctx.assets.tex('rocky_trail_a');
    const geo = new PlaneGeometry(1200, 1200, 700, 700); geo.rotateX(-Math.PI / 2); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i))); geo.computeVertexNormals();
    const m = new GroundMaterial({ roughness: .95 }), xz = positionWorld.xz, dist = length(positionWorld.sub(u.eye)), mask = env.mask(xz), soil = texture(tex, xz.div(2)).rgb, pc = texture(pth, xz.div(2)).rgb, pd = mask.x.mul(16).add(noiseAt(xz, 3.1).g.sub(.5).mul(1.1));
    m.colorNode = Fn(() => groundUnderGrass(ctx, { xz, color: mix(pc, soil, pd.sub(.8).div(.5).clamp(0, 1)), density: mask.z.mul(pd.sub(.8).div(.6).clamp(0, 1)), dist }))();
    const land = new Mesh(geo, m); land.receiveShadow = land.castShadow = true; land.renderOrder = 10; ctx.scene.add(land); game.land = land;
  }
  for (const [k, v] of q) if (k.startsWith('g.')) ctx.grade[k.slice(2)].value = +v;
  game.start(); await new Promise((r) => setTimeout(r, 1200)); globalThis.__ready = true;
})().catch((e) => { console.error(e); globalThis.__failed = String(e.stack ?? e); });
// Real cost: frames back to back, so the GPU runs at full clock. await __bench( 90 ) -> ms per frame
globalThis.__bench = async (n = 90) => {
  const g = globalThis.__mw, q = g.ctx.renderer.backend.device.queue; g.stop(); let ts = performance.now(); g.ctx.quality.scale = g.ctx.pipeline.scale;
  const run = async (k) => { const t = performance.now(); for (let i = 0; i < k; i++) { g.frame(ts += 16.7); if (i % 3 === 2) await q.onSubmittedWorkDone(); } await q.onSubmittedWorkDone(); return (performance.now() - t) / k; };
  await run(30); const a = await run(n); g.start(); return +a.toFixed(2);
};
globalThis.__ab = async (names = ['grass', 'plants'], n = 60) => {   // cost of each module by switching it off
  const m = globalThis.__mw.ctx.modules, out = {}; out.all = await __bench(n);
  for (const k of names) { const x = m[k]; if (!x?.object) continue; const up = x.update; x.object.visible = false; x.update = () => {}; out['no ' + k] = await __bench(n); x.object.visible = true; x.update = up; }
  return out;
};

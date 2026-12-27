// Tree bench. /dev/trees.html?dev&stub&show=lineup&at=x,z,heading,pitch   show=one&sp=linden0   show=grove&mix=tall0:4,maple0:1&step=7   &grass adds the grass module
import { create } from '../src/game.js'; import { MODULES } from '../src/modules.js'; import { flags } from '../src/core/config.js';
import { PlaneGeometry, Mesh, MeshStandardNodeMaterial, FogExp2 } from 'three/webgpu';
import { mix, vec3, normalize, positionLocal, positionWorld, texture, mx_noise_float } from 'three/tsl';
import { height } from '../src/core/stub.js'; import { u } from '../src/core/uniforms.js'; import { packTint } from '../src/flora/treetint.js'; import { rng } from '../src/flora/treegen.js';
import * as trees from '../src/flora/trees.js';
const q = new URLSearchParams(location.search), show = q.get('show') ?? 'lineup', put = [], R = rng(+(q.get('seed') ?? 5));
const add = (k, x, z, yaw = 0, s = 1, t = packTint(1, 1, 1)) => put.push([k, x, z, yaw, s, t]);
const MOODS = { // elevation, sun, fill intensity + colour, sky top, sky horizon, ev, lift, gain, pow, sat, bloom, fog density, fog colour
  down: [34, [9, 7.8, 6.3], 1.4, [.75, .95, 1.2], [.133, .513, 1.497], [1.1, 2, 2.68], .5, [.085, .11, .095], [.955, .95, .965], 1.22, 1.22, .1, .0004, [1.1, 2, 2.68]],
  lawn: [42, [10.3, 9.1, 7.6], 1.8, [.8, 1.05, 1], [.294, .572, 1.02], [.923, 1.35, 1.55], .6, [.065, .11, .095], [.93, .94, .88], 1.25, 1.08, .08, .002, [.131, .176, .168]],
  hollow: [20, [8.4, 6.7, 4.6], 1.4, [.8, 1, 1.25], [.126, .15, .186], [.399, .393, .346], 1.1, [.012, .045, .06], [.97, .95, .91], 1.28, 1.16, .18, .006, [.26, .305, .392]],
  lake: [13, [8, 5.7, 3.3], 2.2, [1.05, 1, .8], [2.55, 2.86, 3.69], [4.81, 4.25, 2.6], .55, [.045, .045, .02], [1, .97, .93], 1.22, 1.18, .18, .001, [1.22, 1.11, .691]],
};
async function place(ctx, lib) {
  if (show === 'lineup') lib.variants.forEach((v, i) => { let x = 0; for (let j = 0; j < i; j++) x += Math.max(3, lib.variants[j].meta.radius * 1.9) + 1; add(v.key, x + v.meta.radius, -(+(q.get('dz') ?? 40)), .4); });
  if (show === 'one') { const n = +(q.get('n') ?? 1); for (let i = 0; i < n; i++) add(q.get('sp') ?? 'linden0', i * (+(q.get('gap') ?? 20)), -(+(q.get('dz') ?? 20)), .4 + i * 1.7); }
  if (show === 'grove') { const m = (q.get('mix') ?? 'tall0').split(',').map((s) => s.split(':')), tot = m.reduce((s, a) => s + +(a[1] ?? 1), 0), st = +(q.get('step') ?? 7), ext = +(q.get('ext') ?? 300);
    for (let z = -ext; z < ext; z += st) for (let x = -ext; x < ext; x += st) { let r = R() * tot, k = m[0][0]; for (const a of m) { r -= +(a[1] ?? 1); if (r <= 0) { k = a[0]; break; } } const px = x + R() * st, pz = z + R() * st; if (Math.hypot(px, pz) < +(q.get('hole') ?? 4)) continue; const v = .85 + R() * .3; add(k, px, pz, R() * 6.28, .75 + R() * .5, packTint(v * (.94 + R() * .12), v, v * (.9 + R() * .2))); } }
  const data = new Float32Array(put.length * 8); put.forEach((p, i) => { const id = lib.byKey.get(p[0]).id; data.set([p[1], height(p[1], p[2]) - .04, p[2], p[4], p[3], id, p[5], 0], i * 8); }); return { count: put.length, data };
}
for (const m of MODULES) { if (m.name === 'trees') { m.world = false; m.load = async () => ({ create: (ctx) => trees.create(ctx, { place, ...(q.has('swap') ? { swapHeight: +q.get('swap') } : {}), ...(q.has('budget') ? { budget: +q.get('budget') } : {}) }) }); } if (m.name === 'grass' && q.has('grass')) m.world = false; if (['audio', 'ui', 'story'].includes(m.name)) m.world = true; if (m.name === 'sky' && !q.has('sky')) m.world = true; }
(async () => {
  const game = await create({ canvas: document.querySelector('#view'), spawn: { x: 0, z: 0, yaw: 0, pitch: 0 } }), { ctx } = game; globalThis.__mw = game;
  if (!q.has('sky')) {
    const M = MOODS[q.get('mood')] ?? MOODS.down, g = ctx.grade; ctx.setSun(+(q.get('elev') ?? M[0]), +(q.get('az') ?? 290)); ctx.sun.color.setRGB(...M[1]); u.sunColor.value.setRGB(...M[1]);
    ctx.hemi.intensity = M[2]; ctx.hemi.color.setRGB(...M[3]); ctx.hemi.groundColor.setRGB(...M[3].map((v, i) => v * [.42, .45, .3][i]));
    ctx.dome.material.colorNode = mix(vec3(...M[5]), vec3(...M[4]), normalize(positionLocal).y.max(0).pow(.5)); ctx.dome.material.needsUpdate = true;
    g.ev.value = M[6]; g.lift.value.set(...M[7]); g.gain.value.set(...M[8]); g.pow.value = M[9]; g.sat.value = M[10]; g.bloom.value = M[11]; ctx.scene.fog = new FogExp2(0, +(q.get('fog') ?? M[12])); ctx.scene.fog.color.setRGB(...M[13]);
  }
  const stub = ctx.scene.children.find((o) => o.isGroup && o.children.length > 100); if (stub) { stub.visible = false; for (const o of stub.children) o.visible = false; }
  const tex = await ctx.assets.tex('forrest_ground_01_a'), geo = new PlaneGeometry(1200, 1200, 600, 600); geo.rotateX(-Math.PI / 2); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i))); geo.computeVertexNormals();
  const m = new MeshStandardNodeMaterial({ roughness: .95 }); m.colorNode = texture(tex, positionWorld.xz.div(2)).rgb.mul(vec3(.42, .75, .3)).mul(mx_noise_float(positionWorld.xz.mul(.06)).mul(.3).add(.9)); const land = new Mesh(geo, m); land.receiveShadow = land.castShadow = true; ctx.scene.add(land);
  for (const [k, v] of q) if (k.startsWith('g.')) ctx.grade[k.slice(2)].value = +v;
  if (q.has('notrees')) for (const o of ctx.modules.trees.meshes) { o.scale; ctx.scene.remove(o); }
  game.start(); await new Promise((r) => setTimeout(r, 1200)); globalThis.__ready = true;
})().catch((e) => { console.error(e); globalThis.__failed = String(e.stack ?? e); });

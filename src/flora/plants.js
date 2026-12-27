import { PlantField, SHADOW_LAYER_MID, colonySize } from './PlantField.js'; import { SHADOW_LAYER } from './GrassField.js'; import { SPECIES, PLAN, FEEL } from './species.js'; import { Trail } from './trail.js'; import { plantEnv } from './env.js'; import { forget } from './gpuonly.js'; import { AREAS, BIOMES, DAISY, areasAt, noiseJS, saltMarshJS } from './tint.js';
export { lilyPad, waterLily } from './flowers.js';
const NAMES = Object.keys(SPECIES), ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// What a body feels when it stands at x, z: the same rules the compute passes plant by, as shares instead of single plants.
// at( x, z ) -> { d: 0..1 how closed the growth is, h: its height in metres, kind: 'grass' | 'dry' | 'crop' | 'reed' | 'fern' | 'bush' | 'flower' }. One shared object, nothing is allocated.
export function plantFeel(ctx, heights) {
  const salt = { wort: 0, lavender: 0, dune: 0 }, out = { d: 0, h: 0, height: 0, kind: 'grass' }, W = new Float32Array(12), table = BIOMES.map((b) => (PLAN[b] ?? []).map(([n, per, size, where]) => { const S = SPECIES[n], f = FEEL[n]; return f ? { id: NAMES.indexOf(n), per, size: colonySize(size), where, H: heights[n] * (S.s[0] + S.s[1]) / 2, area: Math.PI * f[1] * f[1], kind: f[0] } : null; }).filter(Boolean));
  const bigWater = (x, z) => { const f = ctx.field, a = f.water(x + 5, z + 1)?.depth ?? 0, b = f.water(x - 2, z + 5)?.depth ?? 0, c = f.water(x - 3, z - 5)?.depth ?? 0; return ss(.22, .42, Math.max(a, b, c)); };
  return (x, z) => {
    const f = ctx.field; out.d = out.h = out.height = 0; out.kind = 'grass'; const path = f.pathDist?.(x, z) ?? 99; if (path < .55) return out;
    const w = f.water(x, z), wet = w ? w.depth : 0, flow = w ? Math.hypot(w.vx, w.vz) : 0; if (wet > .9) return out;
    areasAt(f, x, z, W); let h = 0, dens = 0, dry = 0; for (let b = 0; b < 12; b++) if (W[b] > .01) { const a = AREAS[BIOMES[b]]; h += W[b] * a.h; dens += W[b] * a.dens; dry += W[b] * a.dry; }
    const tree = f.canopy?.(x, z) ?? 0, cover = ss(.03, .27, f.grass?.(x, z) ?? 1); { const t = ss(.10, .22, h), lo = .82 - .27 * t, hi = 1.15 + .25 * t; h *= lo + (hi - lo) * noiseJS(x, z, 4096 / 152, 0); } h *= (.5 + .5 * ss(.7, 2.8, path)) * (1 - .38 * tree * .8);
    let open = 1 - cover * dens * ss(.58, 1.05, path) * (1 - ss(.14, .36, wet)) * (1 - ss(.10, .45, flow)), best = (1 - open) * h; out.h = h; out.kind = dry > .22 ? 'dry' : 'grass';
    const near = ss(1, 1.6, path) * (1 - ss(2.2, 7, path)), shore = wet > 0 ? ss(0, .08, wet) * (1 - ss(.46, .70, wet)) * (1 - ss(.15, .45, flow)) * bigWater(x, z) : 0;
    for (let b = 0; b < 12; b++) { if (W[b] < .08) continue; const list = table[b]; for (let i = 0; i < list.length; i++) {
      const e = list[i], sd = e.id * 37.7 + b * 5.3, size = Math.max(1, e.size * 4), colony = e.id === 0 ? ss(.50, .63, noiseJS(x, z, DAISY.size * 4, 0) * .8 + noiseJS(x, z, DAISY.fine, 1) * .2) : e.size > .5 ? ss(.50, .63, noiseJS(x + sd * 13.1, z + sd * 7.7, size, 0) * .8 + noiseJS(x + sd, z + sd, 4096 / 455, 1) * .2) : 1; if (colony < .02) continue;
      if (e.where === 'marsh' || e.where === 'salt' || e.where === 'dune') saltMarshJS(x, z, f.height(x, z), salt); let k = e.where === 'marsh' ? salt.wort : e.where === 'salt' ? salt.lavender : e.where === 'dune' ? salt.dune : e.where === 'shore' ? shore : cover * (1 - ss(.02, .10, wet)); if (!e.where) k *= 1 + near * .7; else if (e.where === 'path') k *= near * 2 + .15; else if (e.where === 'shade') k *= .1 + .9 * ss(.08, .4, tree); else if (e.where === 'sun') k *= 1 - ss(.15, .55, tree); else if (e.where === 'bed') k = (ss(1.2, 1.6, path) * (1 - ss(10, 15, path)) + .04) * Math.max(cover, .8);
      const H = Math.max(e.H, h * 1.1); if (H > .5 && e.kind !== 'crop') k *= ss(1.7, 3.1, path); const d = 1 - Math.exp(-e.per * W[b] * colony * k * e.area); if (d < .01) continue; open *= 1 - d; if (d * H > best) { best = d * H; out.h = H; out.kind = e.kind; } } }
    out.d = Math.min(1, 1 - open); out.height = out.h; return out;
  };
}

export async function create(ctx) {
  const env = plantEnv(ctx), trail = ctx.trail ??= new Trail(), field = await PlantField.create({ ctx, env, trail }), { renderer, scene, camera } = ctx, H = (x, z) => ctx.field.height(x, z);
  const yRange = (x, z, s, out) => { const a = H(x, z), b = H(x + s, z), c = H(x, z + s), d = H(x + s, z + s), e = H(x + s * .5, z + s * .5), lo = Math.min(a, b, c, d, e), hi = Math.max(a, b, c, d, e), m = (hi - lo) * .35 + s * .05; out[0] = lo - m; out[1] = hi + m; return out; };
  ctx.shadow?.lights?.[0]?.shadow.camera.layers.enable(SHADOW_LAYER); ctx.shadow?.lights?.[1]?.shadow.camera.layers.enable(SHADOW_LAYER_MID);
  ctx.plants = { at: plantFeel(ctx, Object.fromEntries(field.species.map((s) => [s.name, s.H]))) };
  const onCard = Object.values(field.records).map((r) => r.value); let frames = 0;
  scene.add(field.object); let next = 1.2; field.present(ctx, 0, 0, true);       // everything visible for the first second, so that all of it is compiled behind the loading screen
  return {
    name: 'plants', field, object: field.object,
    update(dt) { if (!ctx.modules.grass) { env.update(); trail.update(ctx, dt); } if ((next -= dt) < 0) { next = .5; field.present(ctx, camera.position.x, camera.position.z); } field.update(camera, yRange); renderer.compute(field.nodes); if (++frames % 60 === 0 && onCard.length && !forget(renderer, onCard)) onCard.length = 0; },
    dispose() { field.object.removeFromParent(); },
    debug: { async counts() { const a = new Uint32Array(await renderer.getArrayBufferAsync(field.args)), o = {}; field.buckets.forEach((b, i) => { const n = a[i * 5 + 1]; if (n) o[`${b.name}${b.v}/${b.l}`] = n; }); return o; } },
  };
}

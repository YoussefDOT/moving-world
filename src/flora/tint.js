// What grows where, and in which colour. One source for grass blades, flowers and the ground under them.
// grassTint( xz ) and groundUnderGrass( ctx, {...} ) work in any TSL graph as soon as this file is imported; the data is filled by initTint( ctx ).
import { DataTexture, RGBAFormat, HalfFloatType, UnsignedByteType, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, DataUtils, MeshStandardNodeMaterial, PhysicalLightingModel } from 'three/webgpu';
import { If, texture, vec2, vec3, float, mix, smoothstep, saturate, max, uniform, property, varying, positionWorld, normalView, positionViewDirection, diffuseContribution } from 'three/tsl';
import { L } from '../core/config.js'; import { u } from '../core/uniforms.js';

// Order = biome ids of field.biomes(). Colours are linear albedo.
export const BIOMES = ['down', 'lawn', 'stair', 'cloud', 'amber', 'canola', 'hearth', 'lake', 'bone', 'lily', 'hollow', 'grey'];
// tip: blade colour, h: blade length m, dry: share of dead blades, dens: 0..1, tuft: 0 even .. 1 tussocks, stalk: share of flowering stems, head: their colour,
// wind: how far blades give way, cover: flower colour that takes over the ground far away, amt: how much of it
export const AREAS = {
  down:   { tip: [.112, .195, .034], h: .23, dry: .05, dens: .97, tuft: .35, stalk: .030, head: [.30, .27, .11], wind: 0.95, cover: [.80, .80, .74], amt: .012 },
  lawn:   { tip: [.078, .150, .030], h: .125, dry: .02, dens: 1.0, tuft: .12, stalk: .000, head: [.25, .25, .10], wind: 0.7, cover: [.80, .80, .74], amt: .012 },
  stair:  { tip: [.074, .128, .036], h: .13, dry: .06, dens: .62, tuft: .60, stalk: .040, head: [.24, .20, .10], wind: 0.85, cover: [.34, .24, .62], amt: .03 },
  cloud:  { tip: [.262, .218, .092], h: .20, dry: .34, dens: .86, tuft: .55, stalk: .085, head: [.52, .44, .27], wind: 1.0, cover: [.23, .085, .15], amt: .20 },
  amber:  { tip: [.300, .215, .080], h: .74, dry: .45, dens: .92, tuft: .50, stalk: .150, head: [.52, .37, .17], wind: 1.15, cover: [.62, .20, .04], amt: .015 },
  canola: { tip: [.085, .150, .036], h: .40, dry: .05, dens: .55, tuft: .30, stalk: .010, head: [.30, .28, .10], wind: 1.0, cover: [.80, .55, .012], amt: .92 },
  hearth: { tip: [.215, .195, .050], h: .27, dry: .24, dens: .90, tuft: .45, stalk: .070, head: [.46, .34, .15], wind: 1.05, cover: [.80, .78, .66], amt: .010 },
  lake:   { tip: [.088, .162, .040], h: .42, dry: .07, dens: .86, tuft: .55, stalk: .050, head: [.32, .26, .13], wind: 0.95, cover: [.80, .78, .70], amt: .012 },
  bone:   { tip: [.200, .205, .105], h: .17, dry: .30, dens: .30, tuft: .85, stalk: .070, head: [.44, .37, .22], wind: 1.0, cover: [.62, .30, .40], amt: .05 },
  lily:   { tip: [.046, .100, .030], h: .27, dry: .04, dens: .62, tuft: .50, stalk: .010, head: [.20, .20, .09], wind: 0.85, cover: [.70, .60, .60], amt: .01 },
  hollow: { tip: [.120, .160, .038], h: .36, dry: .10, dens: .70, tuft: .60, stalk: .040, head: [.52, .30, .30], wind: 0.95, cover: [.50, .25, .27], amt: .22 },
  grey:   { tip: [.070, .108, .062], h: .20, dry: .06, dens: .42, tuft: .60, stalk: .010, head: [.28, .27, .20], wind: 0.85, cover: [.62, .55, .64], amt: .06 },
};
const N = 256, CELL = L / N;
const half = () => { const t = new DataTexture(new Uint16Array(N * N * 4), N, N, RGBAFormat, HalfFloatType); t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = t.magFilter = LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; };
export const T = { tip: half(), form: half(), cover: half(), head: half() };                // tip rgb, height | dry, dens, tuft, stalk | cover rgb, amount | head rgb, wind
const weights = Array.from({ length: 3 }, () => { const t = new DataTexture(new Uint8Array(N * N * 4), N, N, RGBAFormat, UnsignedByteType); t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = t.magFilter = LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; });

// Tiling value-gradient noise. r: 3 octaves from 4 periods, g: 2 octaves from 13 periods, b: 3 octaves from 5 periods (other seed), a: white
const H = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function perlin(x, y, p, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, m = (v) => ((v % p) + p) % p, w = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const g = (i, j) => { const a = H(m(xi + i), m(yi + j), s) * 6.2831853; return Math.cos(a) * (fx - i) + Math.sin(a) * (fy - j); }, u = w(fx), v = w(fy);
  const a = g(0, 0), b = g(1, 0), c = g(0, 1), d = g(1, 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const NN = 256, nData = new Uint8Array(NN * NN * 4), nF = [new Float32Array(NN * NN), new Float32Array(NN * NN), new Float32Array(NN * NN)];
[[4, 3, 11], [13, 2, 23], [5, 3, 37]].forEach(([p, oct, s], c) => { const f = nF[c]; for (let j = 0; j < NN; j++) for (let i = 0; i < NN; i++) { let v = 0, a = .72; for (let o = 0, q = p; o < oct; o++, q *= 2, a *= .5) v += a * perlin(i / NN * q, j / NN * q, q, s + o); f[j * NN + i] = Math.min(1, Math.max(0, .5 + v)); } });
for (let i = 0; i < NN * NN; i++) { nData[i * 4] = nF[0][i] * 255; nData[i * 4 + 1] = nF[1][i] * 255; nData[i * 4 + 2] = nF[2][i] * 255; nData[i * 4 + 3] = H(i, 7, 5) * 255; }
export const noiseTex = new DataTexture(nData, NN, NN, RGBAFormat, UnsignedByteType); noiseTex.wrapS = noiseTex.wrapT = RepeatWrapping; noiseTex.magFilter = LinearFilter; noiseTex.minFilter = LinearMipmapLinearFilter; noiseTex.generateMipmaps = true; noiseTex.anisotropy = 8; noiseTex.needsUpdate = true;
export const noiseJS = (x, z, size, c = 0) => { const u = ((x / size * NN - .5) % NN + NN) % NN, v = ((z / size * NN - .5) % NN + NN) % NN, i = u | 0, j = v | 0, fx = u - i, fy = v - j, f = nF[c], i1 = (i + 1) % NN, j1 = (j + 1) % NN; return (f[j * NN + i] * (1 - fx) + f[j * NN + i1] * fx) * (1 - fy) + (f[j1 * NN + i] * (1 - fx) + f[j1 * NN + i1] * fx) * fy; };
// All noise sizes divide 4096 m, so nothing shows a seam where the world repeats.
const S1 = L / 12, S2 = L / 46, S3 = L / 190, S4 = L / 424, S5 = L / 88;                       // 341 m, 89 m, 21.6 m, 9.7 m, 46.5 m per tile: blotches of 85, 22, 1.7-5, half a metre and 3.5 m

/** Area weights as planting sees them: a sown field has an edge, it does not thin out over a hundred metres into the hills. */
const CROP = BIOMES.indexOf('canola');
export function areasAt(field, x, z, o) { field.biomes(x, z, o); const c = o[CROP]; if (c > 0 && c < 1) { let t = Math.min(1, Math.max(0, (c - .42) / .24)); t = t * t * (3 - 2 * t); const k = (1 - t) / (1 - c); for (let i = 0; i < 12; i++) o[i] *= k; o[CROP] = t; } return o; }
let ready = false; const W = new Float32Array(12);
export function initTint(ctx) {
  if (ready) return; ready = true;
  const f = ctx.field, put = DataUtils.toHalfFloat, rows = BIOMES.map((b) => AREAS[b]), out = [T.tip, T.form, T.cover, T.head].map((t) => t.image.data), hs = new Float32Array(N * N), am = new Float32Array(N * N), w = weights.map((t) => t.image.data);
  const test = ctx.flags?.stub ? new URLSearchParams(location.search).get('area') : null, fixed = test ? BIOMES.indexOf(test) : -1;
  if (ctx.flags?.stub) f.biomes = (x, z, o) => { o.fill(0); o[fixed >= 0 ? fixed : (((Math.floor(x / 48) + Math.floor(z / 48) * 5) % 12) + 12) % 12] = 1; return o; };   // test layout: one area, or a chequerboard of all
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + .5) * CELL - L / 2, z = (j + .5) * CELL - L / 2, k = (j * N + i) * 4; W.fill(0); areasAt(f, x, z, W);
    const a = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; let s = 0;
    for (let b = 0; b < 12; b++) { const q = W[b]; if (q < 1e-4) continue; const r = rows[b]; s += q; for (let c = 0; c < 3; c++) { a[c] += q * r.tip[c]; a[8 + c] += q * r.cover[c]; a[12 + c] += q * r.head[c]; } a[3] += q * r.h; a[4] += q * r.dry; a[5] += q * r.dens; a[6] += q * r.tuft; a[7] += q * r.stalk; a[11] += q * r.amt; a[15] += q * r.wind; }
    if (s <= 0) { a[0] = .1; a[1] = .17; a[2] = .035; a[3] = .2; a[5] = 1; s = 1; }
    hs[k / 4] = a[3] / s; am[k / 4] = a[11] / s; for (let c = 0; c < 16; c++) out[c >> 2][k + (c & 3)] = put(a[c] / s);
    for (let b = 0; b < 12; b++) w[b >> 2][k + (b & 3)] = Math.round(Math.min(1, W[b] / s) * 255);
  }
  measureLand(f, hs, am); for (const t of [T.tip, T.form, T.cover, T.head, ...weights]) t.needsUpdate = true;
}

/** What a square of land can carry at most, for skipping squares before the GPU sees them. One entry per 16 m cell, widened by its neighbours: h = tallest sward m, crop = 1 only inside a closed crop, sown = some crop, any = something can grow, wet = water ( not widened ). */
export const LAND = { n: N, cell: CELL, h: new Float32Array(N * N), crop: new Uint8Array(N * N), sown: new Uint8Array(N * N), any: new Uint8Array(N * N), wet: new Uint8Array(N * N) };
export const landAt = (x, z) => (Math.floor((z + L / 2) / CELL) & (N - 1)) * N + (Math.floor((x + L / 2) / CELL) & (N - 1));
function measureLand(f, h, amt) {
  const M = f.mask ? 2048 : 0, q = M / N, any = new Uint8Array(N * N).fill(M ? 0 : 1); if (M) for (let j = 0; j < M; j++) for (let i = 0, o = j * M * 4 + 2; i < M; i++, o += 4) if (f.mask[o] > 7) any[(j / q | 0) * N + (i / q | 0)] = 1;
  if (f.waterLevel) for (let j = 0, o = 0; j < 2048; j++) for (let i = 0; i < 2048; i++, o++) if (f.waterLevel[o]) LAND.wet[(j >> 3) * N + (i >> 3)] = 1;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let H = 0, c = 1, s = 0, g = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const k = ((j + b) & (N - 1)) * N + ((i + a) & (N - 1)); H = Math.max(H, h[k]); c = Math.min(c, amt[k]); s = Math.max(s, amt[k]); g |= any[k]; } const k = j * N + i; LAND.h[k] = H; LAND.crop[k] = c > .8 ? 1 : 0; LAND.sown[k] = s > .4 ? 1 : 0; LAND.any[k] = g; }
}
let over = null;                                                                              // terrain: these slow fields come in as vertex varyings (the fragment stage only has 16 samplers)
export const withFields = (map, fn) => { over = map; try { return fn(); } finally { over = null; } };
const at = (t, xz, level) => { if (over?.has(t)) return over.get(t); const s = texture(t, vec2(xz).div(L).add(.5)); return level ? s.level(0) : s; };
export const noiseAt = (xz, size, level = true) => { const s = texture(noiseTex, vec2(xz).div(size)); return level ? s.level(0) : s; };
// xz -> { tip: vec4( rgb, height ), form: vec4( dry, density, tuft, stalk ), cover, head }. level: true in compute and vertex stages
export const areaAt = (xz, level = true) => ({ tip: at(T.tip, xz, level), form: at(T.form, xz, level), cover: at(T.cover, xz, level), head: at(T.head, xz, level) });
export const weightsAt = (xz) => weights.map((t) => at(t, xz, true));

// Colour drift every area shares: value and hue wander together, so a field is never one green.
const STRAW = vec3(.34, .27, .115), TONE = [.66, .47];
// every size of noise read once: 341, 89, 21.6, 9.7 and 46.5 m per tile. Who needs several of the functions below at one place reads them once and hands them on as n
export const look = (xz, level) => [S1, S2, S3, S4, S5].map((size) => noiseAt(xz, size, level)), lookSizes = [S1, S2, S3, S4, S5];
// The patchwork of a sward: clover ( darker, bluer, close ), tussocks nobody grazed ( longer, paler ), trodden and mown-looking parts ( shorter, yellower ). Shares 0..1, features of 3 to 30 m. Only the 89 m and the 46 m noise go in: the height of every candidate blade asks for it
const patchwork = (n2, n5) => ({ clover: smoothstep(.55, .67, n5.r.mul(.75).add(n2.b.mul(.25))), long: smoothstep(.53, .66, n2.g.mul(.6).add(n5.g.mul(.4))), trod: smoothstep(.55, .68, n2.r.mul(.6).add(n5.b.mul(.4))) });
/** How much longer or shorter the sward stands in its patches. h: height of the area, m. Tall grass only follows a little. */
export const patchHeight = (h, n2, n5) => { const p = patchwork(n2, n5), k = smoothstep(.34, .13, h).mul(.75).add(.25); return mix(1, 1.62, p.long.mul(k)).mul(mix(1, .78, p.trod.mul(k))).mul(mix(1, .86, p.clover.mul(k))); };
// High meadows: silver-gold where the turf is open to the sun, green to teal in hollows and on slopes that turn away from it. land: { y, n: normal x, z }
const alpine = (tip, n, land) => {
  if (!land) return tip; const high = smoothstep(148, 186, land.y), s = u.sunDir.xz, away = smoothstep(.04, -.24, land.n.dot(s.div(s.length().max(.01)))), damp = smoothstep(.50, .66, n[1].b.mul(.6).add(n[4].r.mul(.4)));
  return mix(tip, mix(mix(tip, vec3(.385, .325, .170), smoothstep(.46, .64, n[1].g.mul(.5).add(n[2].r.mul(.5))).mul(.75)), vec3(.066, .142, .070), max(away.mul(.85), damp.mul(.72))), high);
};
const vary = (tip0, h, dry, n, land = null) => {
  const tip = alpine(tip0, n, land);
  const [n1, n2, n3] = n, a = n1.r, b = n2.b, c = n3.g, p = patchwork(n2, n[4]), k = smoothstep(.36, .13, h).mul(.6).add(.4);
  const v = a.sub(.5).mul(.50).add(b.sub(.5).mul(.42)).add(c.sub(.5).mul(.30)).add(1);
  const warm = saturate(b.sub(.46).mul(1.5).add(a.sub(.5).mul(.9))).mul(dry.mul(.55).add(.16));
  const sort = mix(vec3(1), vec3(.70, .90, 1.06), p.clover.mul(k)).mul(mix(vec3(1), vec3(1.34, 1.19, 1.12), p.long.mul(k).mul(.85))).mul(mix(vec3(1), vec3(1.24, 1.07, .92), p.trod.mul(k).mul(.8)));
  return mix(tip.mul(v).mul(sort), STRAW.mul(v), warm);
};
/** Linear albedo of a healthy blade tip at xz. vec3. Pass level = false in a fragment shader far from the camera to get mipmapped noise. */
export const grassTint = (xz, level = true, land = null, n = look(xz, level)) => { const t = at(T.tip, xz, level); return vary(t.rgb, t.w, at(T.form, xz, level).x, n, land); };
/** Share of the ground the sward closes over, from the baked density (which leaves the land half bare at .4 to .7). */
export const coverOf = (density) => smoothstep(.03, .27, density);
/** Height of the sward in metres before each tussock adds its own: h from areaAt().tip.w, pathM metres to the footpath, canopy tree cover 0..1. */
export const canopyAt = (xz, h, pathM, canopy) => h.mul(mix(mix(.82, .55, smoothstep(.10, .22, h)), mix(1.15, 1.40, smoothstep(.10, .22, h)), noiseAt(xz, 4096 / 152).r)).mul(mix(.50, 1, smoothstep(.70, 2.8, pathM))).mul(mix(1, .62, canopy.mul(.8)));
/** Whalebone Flats sort their plants by height above the tidal sheet, and noise lets the bands wander: glasswort in the damp hollows, sea lavender a hand higher, bare salt between them, marram from the foot of the dunes up.
 *  xz, y: world place and height. Shares 0..1: wort, red ( share of wine red in the glasswort ), lavender, dune. The same numbers on the CPU: saltMarshJS. */
const SALT = { y: 33.30, a: L / 41, b: L / 151, c: L / 23 };
export const saltMarsh = (xz, y, level = true) => {
  const n = noiseAt(xz, SALT.a, level), m = noiseAt(xz, SALT.b, level), e = y.sub(SALT.y).add(n.r.sub(.5).mul(2.2)).add(m.r.sub(.5).mul(.55)).toVar(), off = y.sub(SALT.y + .2).abs(), open = smoothstep(.36, .50, m.b.mul(.55).add(n.g.mul(.45)));
  return { wort: smoothstep(-.75, -.45, e).mul(smoothstep(.10, -.16, e)).mul(open), red: smoothstep(.44, .58, noiseAt(xz, SALT.c, level).b.mul(.7).add(m.g.mul(.3))), lavender: smoothstep(.02, .20, e).mul(smoothstep(.66, .42, e)).mul(smoothstep(.44, .58, n.b.mul(.6).add(m.b.mul(.4)))), dune: smoothstep(.75, 1.9, off).mul(smoothstep(.36, .56, m.r.mul(.5).add(n.b.mul(.5)))) };
};
export const saltMarshJS = (x, z, y, o = {}) => {
  const s = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, A = SALT.a, B = SALT.b, mr = noiseJS(x, z, B, 0), mb = noiseJS(x, z, B, 2), nb = noiseJS(x, z, A, 2), e = y - SALT.y + (noiseJS(x, z, A, 0) - .5) * 2.2 + (mr - .5) * .55;
  o.wort = s(-.75, -.45, e) * s(.10, -.16, e) * s(.36, .50, mb * .55 + noiseJS(x, z, A, 1) * .45); o.lavender = s(.02, .20, e) * s(.66, .42, e) * s(.44, .58, nb * .6 + mb * .4); o.dune = s(.75, 1.9, Math.abs(y - SALT.y - .2)) * s(.36, .56, mr * .5 + nb * .5); return o; };
/** What the flats look like where no single plant is drawn. color: bare ground. Returns the colour under and beyond the plants. */
const flats = (xz, y, color, facing, dist) => {
  const s = saltMarsh(xz, y, false), g = noiseAt(xz, L / 512, false), skim = mix(float(.62), 1, smoothstep(.16, .03, facing)), far = smoothstep(3, 34, dist).mul(.55).add(.45);
  const crust = smoothstep(.95, .25, y.sub(SALT.y).abs()), pale = color.mul(mix(vec3(1), vec3(1.34, 1.30, 1.24), crust.mul(smoothstep(.38, .62, g.b))));                      // dry salt in polygons and sheets
  const wort = mix(vec3(.088, .118, .036), vec3(.215, .044, .036), s.red).mul(g.g.sub(.5).mul(.7).add(1)), haze = vec3(.205, .165, .245).mul(g.r.sub(.5).mul(.6).add(1)), sand = mix(color.mul(vec3(1.10, 1.04, .90)), vec3(.176, .188, .088), s.dune.mul(.84).mul(far));
  return mix(mix(mix(pale, sand, smoothstep(.75, 1.9, y.sub(SALT.y + .2).abs())), haze, s.lavender.mul(.62).mul(skim).mul(far)), wort, s.wort.mul(.92).mul(skim).mul(far));
};
/** Which areas carry white meadow flowers that show from afar ( cover colour is a warm white ), 0..1 */
const whiteOf = (cover) => smoothstep(.61, .70, cover.r.min(cover.g).min(cover.b)).mul(smoothstep(.5, .3, cover.a));
/** Daisies stand in the same colonies for the plants ( PlantField.js ), for a body that asks ( plants.js ) and for the far ground: tile sizes of the two noises, and how the colony comes out of them. */
export const DAISY = { size: L / 57 / 4, fine: L / 455 };
export const daisyField = (xz, level = true) => smoothstep(.50, .63, noiseAt(xz, DAISY.size * 4, level).r.mul(.8).add(noiseAt(xz, DAISY.fine, level).g.mul(.2)));
/** Colour of the plant carpet seen from far away: leaves in their own shade, flowering stems, flowers. facing: 0 the eye skims over the sward and sees lit tips .. 1 it looks down into it and sees the shade between the blades. */
export const fieldColour = (xz, level = false, facing = null, land = null, n = look(xz, level)) => {
  const tip = at(T.tip, xz, level), form = at(T.form, xz, level), cov = at(T.cover, xz, level), head = at(T.head, xz, level), [, n2, n3, n4, n5] = n, g = vary(tip.rgb, tip.w, form.x, n, land);
  // tufts of three quarters of a metre have a side towards the sun and one in the shade
  const relief = n4.g.sub(noiseAt(xz.add(u.sunDir.xz.mul(.26)), S4, level).g).mul(1.5).clamp(-.34, .34);
  const tuft = n4.b.sub(.5).mul(.34).add(n3.r.sub(.5).mul(.26)).add(n5.g.sub(.5).mul(form.x.mul(.55).add(.26))).add(relief).add(1);      // filtered away by the mips where they are smaller than a pixel
  const tone = facing ? mix(TONE[0], TONE[1], smoothstep(.02, .20, facing)) : float(.66), leaf = mix(g.mul(tone), STRAW.mul(.62), form.x.mul(.45)).mul(tuft), body = mix(leaf, head.rgb.mul(.8), saturate(form.w.mul(1.6)));
  const patch = smoothstep(.30, .62, n2.r), amt = cov.a.mul(whiteOf(cov).oneMinus()).mul(mix(patch, 1, smoothstep(.4, .9, cov.a)));
  return mix(body, cov.rgb.mul(mix(.72, .86, smoothstep(.4, .9, cov.a))), amt);
};
// How much of a ground pixel is really a sward seen from outside: 0 bare ground .. 1 closed grass. Written by groundUnderGrass, read by GroundMaterial.
const pSward = property('float', 'terSward'), pClosed = property('float', 'terClosed');
/** What rain leaves of the colour of a leaf */
export const WET_LEAF = .84;
/** Wind seen as light: gusts lay the stems over and the field brightens in waves. gust 0..1, h: height of the sward. The same factor for blades and for the ground that stands for them far away. */
export const sheen = (gust, h) => gust.sub(.22).mul(smoothstep(.10, .55, h).mul(.52).add(.10)).add(1);
/** For the terrain material. color: lit ground albedo, density: grass density 0..1, dist: metres from the eye. Returns the albedo to use. */
export function groundUnderGrass(ctx, { xz, color, density, dist, cliff = float(0) }) {
  initTint(ctx);
  const form = at(T.form, xz, false), tip = at(T.tip, xz, false), cov = at(T.cover, xz, false), dens = saturate(coverOf(density).mul(form.y).mul(1.12)).toVar(), closed = smoothstep(.18, .62, dens).toVar();
  // how steeply the eye looks down on this piece of land. The normal is read per corner: broad slopes are enough
  const up = ctx.maps?.normalAt ? varying(ctx.maps.normalAt(positionWorld.xz).xyz, 'terUp') : vec3(0, 1, 0), facing = u.eye.sub(positionWorld).div(max(dist, .1)).dot(up).clamp(.012, 1).toVar(), land = { y: positionWorld.y, n: up.xz };
  const bone = smoothstep(.62, .80, form.z).toVar(), bare = color.toVar(); If(bone.greaterThan(.01), () => { bare.assign(mix(color, flats(xz, positionWorld.y, color, facing, dist), bone.mul(cliff.oneMinus()))); }); color = bare;          // no other area has tussocks as marked as the flats
  const tall = smoothstep(.06, .30, tip.w), field = fieldColour(xz, false, facing, land).toVar();
  if (ctx.wind?.windAt) field.mulAssign(sheen(varying(ctx.wind.windAt(positionWorld.xz, u.time).z.mul(1.35), 'terGust').mul(at(T.head, xz, false).w).clamp(0, 1), tip.w));
  // the grain of many blades: white noise with grains of 40 cm and 1.6 m, each only shown where one grain is about a pixel ( closer by there are real blades ). It lies still on the land, so walking does not stir it
  const perPx = dist.div(u.fovScale).toVar(), grain = (size, grainM) => noiseAt(xz, size, false).a.sub(.5).mul(smoothstep(.16, .42, perPx.div(grainM)));
  field.mulAssign(grain(102.4, .4).add(grain(409.6, 1.6)).mul(tall.mul(.35).add(.40)).add(1));
  // Daisies beyond the last drawn ones: the same colonies. Heads stand on top of the grass, so the flatter one looks the more of them one sees
  const white = whiteOf(cov).mul(smoothstep(30, 62, dist)).mul(closed).toVar();
  If(white.greaterThan(.01), () => { field.assign(mix(field, vec3(.62, .63, .55), daisyField(xz, true).mul(white).mul(float(.006).div(facing).add(.012).min(.20)))); });
  const lum = color.dot(vec3(.3, .55, .15)).div(.13).clamp(.25, 2.2), litter = mix(color.mul(.5), field.mul(lum).mul(mix(.62, .30, tall)), .85);   // low leaves and thatch in shade: the scan gives the detail, the plants the colour. Under a short lawn the ground does half the work
  const near = mix(color, litter, dens.mul(mix(.78, .95, tall)));
  const far = mix(color, field, mix(saturate(dens.mul(1.3)).mul(.86), 1, closed));
  const k = smoothstep(mix(1.5, 4, tall), mix(13, 32, tall), dist).toVar();
  const crop = smoothstep(.45, .9, cov.a);                                                      // a closed crop hides its soil from every angle but straight down
  pSward.assign(max(k.mul(saturate(dens.mul(1.3))), crop.mul(smoothstep(9, 42, dist))).mul(cliff.oneMinus()));
  pClosed.assign(saturate(dens.mul(1.3)).mul(cliff.oneMinus()));
  // Rain darkens bare earth to less than half. Leaves only a little: what the terrain takes off afterwards is given back where the sward is closed
  const rain = mix(1, WET_LEAF, u.wetness).div(mix(1, .46, u.wetness));
  return mix(color, mix(mix(near, far, k), field.mul(mix(.62, 1, smoothstep(40, 170, dist))), crop.mul(smoothstep(9, 42, dist))).mul(mix(1, rain, pSward.max(dens.mul(.6)))), cliff.oneMinus());
}
// Ground that carries a sward is lit like the blades that stand on it: soft over the shadow edge and glowing against a low sun. Without this the last blades end in a visible line at golden hour.
class SwardLighting extends PhysicalLightingModel {
  direct(input, builder) {
    const { lightDirection, lightColor, reflectedLight } = input, shine = vec3(0).toVar(); super.direct({ ...input, reflectedLight: { ...reflectedLight, directSpecular: shine } }, builder);
    reflectedLight.directSpecular.addAssign(shine.mul(pClosed.oneMinus()));                          // soil between blades has no sheen of its own: at low angles it paled the whole meadow
    const ndl = normalView.dot(lightDirection), flat = ndl.clamp(), soft = ndl.add(.3).div(1.69).clamp();
    const back = positionViewDirection.negate().dot(lightDirection).clamp().pow(5).mul(.9).add(ndl.negate().clamp().mul(.35)).mul(.72);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuseContribution).mul(soft.sub(flat).div(Math.PI).add(vec3(1.3, 1.25, .45).mul(back).mul(.6))).mul(pSward));
  }
}
export class GroundMaterial extends MeshStandardNodeMaterial { setupLightingModel() { return new SwardLighting(); } }

/** Same numbers on the CPU, without noise mips. out: { r, g, b, h, dens, cover } */
export function areaJS(ctx, x, z, out = {}) { areasAt(ctx.field, x, z, W); let r = 0, g = 0, b = 0, h = 0, d = 0, c = 0; for (let i = 0; i < 12; i++) { const q = W[i], a = AREAS[BIOMES[i]]; r += q * a.tip[0]; g += q * a.tip[1]; b += q * a.tip[2]; h += q * a.h; d += q * a.dens; c += q * a.amt; } out.r = r; out.g = g; out.b = b; out.h = h; out.dens = d; out.cover = c; return out; }
export function grassTintJS(ctx, x, z, out = {}) { areaJS(ctx, x, z, out); const v = 1 + (noiseJS(x, z, S1, 0) - .5) * .5 + (noiseJS(x, z, S2, 2) - .5) * .42 + (noiseJS(x, z, S3, 1) - .5) * .3; out.r *= v; out.g *= v; out.b *= v; return out; }

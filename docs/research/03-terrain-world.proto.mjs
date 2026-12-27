// 03-terrain-world.proto.mjs  - reference prototype for docs/research/03-terrain-world.md
// Pure JS, no deps. Coordinates: +X east, +Z south (so -Z is north), Y up, metres. Origin = map centre.
// `node 03-terrain-world.proto.mjs` prints the validation report; `--map` also writes 03-terrain-world.map.png
// The erosion filter section is a JS port of Rune Skovbo Johansen's "Advanced Terrain Erosion Filter" (MPL-2.0,
// shadertoy.com/view/wXcfWn, ported via the bevy_erosion_filter crate). Keep that section in its own MPL-2.0 file.

// ---------------------------------------------------------------- WORLD DATA
export const WORLD = { size: 4096, half: 2048, play: 1500, seed: 20261226 };

// [id, name, x, z, radius, sunElevationTarget deg, mood number in 05-atmosphere-light.md]   radius = natural extent used to normalise distance
export const SUN_AZ = 290;   // one fixed world azimuth, compass degrees (0 N, 90 E). WNW: the low summer evening sun
export const BIOMES = [
  ['down',   'Willow Down',        0,   250, 330, 34, 1],
  ['lawn',   'Linden Lawn',      130,  -230, 330, 42, 7],
  ['stair',  'Stone Stair',     -190,  -720, 310, 46, 9],
  ['cloud',  'Cloudsea Ridge',  -430, -1190, 360, 14, 2],
  ['amber',  'Amber Slopes',    -870,  -560, 360, 11, 4],
  ['canola', 'Canola Sea',     -1040,   110, 400,  6, 3],
  ['hearth', 'Hearth Hill',    -1050,   830, 380, 10, 5],
  ['lake',   'Birch Lake',        80,   920, 460, 13, 11],
  ['bone',   'Whalebone Flats', 1090,  1010, 400, 24, 13],
  ['lily',   'Lily Hollow',      740,   420, 260, 40, 12],
  ['hollow', 'Hollow of Light',  860,  -170, 360, 20, 6],
  ['grey',   'Grey Garden',     1110,  -830, 340, 38, 8],
];

// ridges: polyline [x,z,crestY]; half-width wP on the +side (south of a W->E line, west of a N->S line), wN on the other; s 0 round .. 1 sharp
export const RIDGES = [
  { n:'Spine',        wP:640, wN:430, s:.45, p:[[-1650,-1230,235],[-1080,-1400,268],[-720,-1330,232],[-430,-1240,212],[-140,-1330,258],[180,-1360,322],[560,-1420,356],[900,-1430,332],[1280,-1370,285],[1650,-1180,250]] },
  { n:'EastWall',     wP:300, wN:300, s:.45, p:[[1650,-1180,250],[1560,-650,205],[1590,-60,182],[1530,520,150],[1600,1100,128],[1540,1600,112]] },
  { n:'SouthWall',    wP:300, wN:300, s:.35, p:[[-1700,1500,128],[-1000,1560,126],[-560,1500,112],[-340,1540,92]] },
  { n:'SouthWallE',   wP:300, wN:300, s:.35, p:[[320,1540,92],[640,1560,122],[1100,1600,116],[1540,1600,112]] },
  { n:'WestLip',      wP:220, wN:260, s:.10, p:[[-1500,-900,96],[-1560,-300,70],[-1520,300,62],[-1560,800,84]] },
  { n:'EveningDivide',wP:560, wN:250, s:.30, p:[[-600,-1080,214],[-560,-760,196],[-520,-470,160],[-470,-220,112]] },
  { n:'EveningLow',   wP:260, wN:220, s:.25, p:[[-470,-220,112],[-420,-60,82],[-395,45,58],[-375,180,80],[-360,330,84],[-320,480,62]] },
  { n:'FernRise',     wP:210, wN:190, s:.25, p:[[550,-500,98],[530,-340,102],[514,-150,84],[505,-12,58],[500,150,84],[480,340,70]] },
  { n:'WillowDown',   wP:160, wN:165, s:.10, p:[[-260,300,58],[-120,222,68],[0,206,73],[130,232,68],[260,310,58]] },
  { n:'GardenScreen', wP:210, wN:190, s:.30, p:[[860,-560,96],[970,-520,120],[1085,-510,112],[1300,-480,136]] },
  { n:'GullRidge',    wP:190, wN:190, s:.30, p:[[660,745,46],[760,710,66],[900,760,72],[1040,650,58],[1180,600,84],[1300,600,96]] },
];

// round hills / crags: [name,x,z,rx,rz,rotDeg,topY,power]
export const HILLS = [
  ['HearthHill', -1080, 850, 430, 360, 15, 124, 1.8],
  ['TowerHill',    330,-430, 270, 215, 25,  84, 1.6],
  ['TowerCrag',    304,-404,  74,  60, 25, 101, 5.0],   // steep-sided, flat top, sheer over the lawn
  ['Lookout',     -160, 640,  90,  70,  0,  40, 2.0],
  ['BoneHead',    1180,1130, 170, 130, 30,  58, 2.4],   // mine entrance mound
  ['LakeScreen',   -20, 398, 170,  72,  6,  66, 2.0],   // knoll behind the spawn: hides the lake until you walk round it
  ['OakKnoll',   -1190,  60, 150, 120,  0,  52, 2.0],   // lone oak above the canola
  ['EastKnoll',   1180, 180, 170, 140, 20,  78, 2.0], ['SouthKnoll', -640,1180, 210, 150, 40,  66, 2.0], ['BrimKnoll', 760,1180, 190, 130, -20, 52, 2.0],
];

// bowls that lower the land: [name,x,z,rx,rz,y,feather 0..1]  (applied last, before pads)
export const BOWLS = [ ['CloudBowl', -430,-1590, 380, 340, 60, .42] ];

// flat pads: [name,x,z,radius,y,feather]
export const PADS = [
  ['TowerBase',   300,-400, 24, 100, 22], ['HearthHouse', -1016, 742, 26, 112, 48], ['EmberCourt', -430, 690, 30, 27, 40],
  ['FountainCourt',1110,-830, 60, 86, 60], ['LawnGreen', 130,-230, 120, 46, 130], ['CloudPlateau', -430,-1165, 80, 206, 190],
  ['BoneFlat',   1060, 960, 170, 34, 150], ['MineMouth', 1150,1085, 14, 40, 20],
];

// still water: union of circles [x,z,r], level, max depth
export const LAKES = [
  { n:'Birch Lake', y:14, depth:9, warp:26, c:[[-120,930,150],[60,960,190],[250,900,165],[150,1080,150],[-20,1090,120],[-250,880,85]], island:[[95,985,34]] },
  { n:'Lily Pond',  y:26, depth:2.2, warp:9, c:[[735,455,42],[775,470,38],[705,485,34],[748,505,36]], island:[[752,478,8]] },
  { n:'Grey Basin', y:85.6, depth:.6, warp:0, c:[[1110,-830,4.2]], island:[] },
];

// rivers: [x,z,waterY|null,halfWidth]. null = solved downstream as min(previous - fall, terrain - 0.5); numbers are pinned (pools, cascades)
export const RIVERS = [
  { n:'Hush',   p:[[250,-1010,null,1.0],[330,-880,null,1.3],[470,-790,null,1.6],[640,-700,null,2.0],[720,-520,null,2.4],[760,-330,null,2.8],[830,-150,null,3.2],[815,60,null,3.4],[785,220,null,3.6],[752,340,31.4,4.0],[745,398,30.6,4.6],[744,402,28.6,5.2],[741,415,28.4,5.4],[740,419,26,6.0],[738,436,26,6.0]] },
  { n:'HushLow',p:[[722,515,26,3.0],[660,600,null,3.4],[560,680,null,3.8],[450,770,14.6,4.4],[350,850,14,6.0]] },
  { n:'Thread', p:[[-700,-720,null,.7],[-790,-560,null,.9],[-830,-330,null,1.1],[-780,-60,null,1.4],[-690,180,null,1.7],[-590,400,null,2.0],[-505,600,null,2.2],[-400,790,null,2.5],[-300,860,14,3.5]] },
  { n:'Outflow',p:[[10,1170,14,6.0],[-10,1280,13.2,5.0],[-15,1420,null,5.0],[-10,1700,null,6.0],[0,2047,1,8.0]] },
];

// path network. kind: way=beaten earth 1.5 m, track=thin 0.7 m, gravel, stair, plank
export const PATHS = [
  { n:'P1 First Rise',    kind:'way',   p:[[-10,296],[-16,266],[-4,232],[8,204],[34,168],[64,110],[60,70],[95,-30],[118,-120],[130,-200]] },
  { n:'P2 Tower Wind',    kind:'track', p:[[130,-200],[120,-290],[150,-400],[205,-500],[300,-555],[400,-530],[455,-450],[420,-370],[370,-385],[322,-404]] },
  { n:'P3 To the Stair',  kind:'way',   p:[[130,-200],[60,-300],[-30,-390],[-90,-470],[-130,-540]] },
  { n:'P4 Stone Stair',   kind:'stair', p:[[-130,-540],[-190,-590],[-120,-640],[-60,-690],[-120,-740],[-210,-760],[-260,-810],[-200,-860],[-130,-900],[-170,-960]] },
  { n:'P5 Ridge Traverse',kind:'track', p:[[-170,-960],[-250,-972],[-330,-1000],[-270,-1050],[-350,-1080],[-420,-1062],[-385,-1130],[-430,-1200],[-525,-1190],[-590,-1115],[-650,-1050]] },
  { n:'P6 Amber Fall',    kind:'track', p:[[-650,-1050],[-700,-960],[-660,-860],[-700,-760],[-790,-690],[-860,-600],[-900,-480],[-880,-360],[-930,-250],[-950,-120],[-980,0]] },
  { n:'P7 Canola Furrow', kind:'way',   p:[[-980,0],[-1010,110],[-1060,230],[-1040,350],[-1100,450],[-1180,540],[-1170,640],[-1100,700],[-1015,758]] },
  { n:'P8 Evening Gap',   kind:'way',   p:[[60,70],[-80,60],[-210,70],[-320,30],[-395,45],[-520,40],[-680,60],[-830,60],[-980,0]] },
  { n:'P9 Hearth Lane',   kind:'way',   p:[[-1015,758],[-965,800],[-900,880],[-790,890],[-680,840],[-600,760],[-520,700],[-430,690]] },
  { n:'P10 Lantern Way',  kind:'gravel',p:[[-430,690],[-350,720],[-270,740],[-180,715],[-90,690],[10,690],[110,700]] },
  { n:'P11 Lee Descent',  kind:'way',   p:[[8,204],[-70,225],[-170,300],[-215,395],[-170,490],[-80,570],[20,640],[110,700]] },
  { n:'P12 Birch Shore',  kind:'way',   p:[[110,700],[250,690],[370,715],[455,760],[480,860],[470,980],[400,1100],[280,1210],[130,1275],[-10,1290]] },
  { n:'P13 Gull Pass',    kind:'track', p:[[480,860],[620,850],[760,810],[890,765],[980,840],[1050,930],[1110,1020],[1150,1085]] },
  { n:'P14 Hush Walk',    kind:'track', p:[[455,760],[520,650],[600,570],[665,510],[672,430],[690,360],[715,260],[742,140],[780,70],[850,40],[935,10],[1000,-50],[995,-120],[900,-190]] },
  { n:'P15 Fern Gap',     kind:'way',   p:[[130,-200],[260,-150],[390,-60],[505,-12],[620,-40],[720,-90],[800,-140]] },
  { n:'P16 Mist Climb',   kind:'track', p:[[800,-140],[900,-190],[960,-270],[960,-370],[1030,-440],[1085,-510],[1070,-600],[1110,-690],[1110,-770]] },
  { n:'P17 Gate Loop',    kind:'track', p:[[1110,-770],[1000,-840],[860,-850],[720,-800],[590,-760],[470,-800],[340,-850],[180,-860],[20,-880],[-90,-930],[-170,-960]] },
  { n:'P19 Honey Spur',   kind:'track', p:[[-1015,758],[-1085,790],[-1150,826],[-1200,846]] },
  { n:'P20 Dock Spur',    kind:'track', p:[[480,860],[462,886],[440,902]] },
  { n:'P18 Rib Return',   kind:'track', p:[[1050,930],[1180,860],[1230,760],[1150,670],[1040,650],[960,560],[900,480],[840,410],[790,390],[715,260]] },
];

// view corridors: no plant taller than 3 m within (halfWidth + spread*dist) of the line for `len` metres. [x0,z0,x1,z1,len,halfWidth,spread]
export const CORRIDORS = [
  ['FernWindow',   505,-12, 1010,-300, 300, 9, .05], ['HollowGlade', 800,-140, 1010,-300, 190, 12, .06], ['TowerSouth', 296,-392, 262,-338, 80, 14, .1],
  ['LawnTower',    130,-200, 300,-400, 200, 14, .05], ['EmberHouse', -430,690, -1018,735, 260, 8, .04], ['DockWest', 436,904, -350,880, 60, 16, .1], ['JettyIsland', 112,708, 95,985, 40, 9, .08], ['ShaftWalk', 995,-120, 700,-226, 200, 5, .05],
  ['RibElder',    1050,930, 1010,-300, 260, 12, .04], ['GateTower', 1110,-770, 300,-400, 160, 7, .04], ['StairView', -170,-960, 300,-400, 160, 12, .06],
];
export function corridor(x, z) { let k = 0; for (const c of CORRIDORS) { const dx = c[3] - c[1], dz = c[4] - c[2], l = Math.hypot(dx, dz), a = ((x - c[1]) * dx + (z - c[2]) * dz) / l; if (a < -10 || a > c[5]) continue; const d = Math.abs((x - c[1]) * dz - (z - c[2]) * dx) / l, w = c[6] + c[7] * Math.max(0, a); if (d < w * 1.6) k = Math.max(k, 1 - Math.max(0, d / w - 1) / .6); } return k; } // 1 = keep clear

// ---------------------------------------------------------------- NOISE (integer hash, identical in JS/WGSL)
export function hash(ix, iz, s) { let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iz | 0, 0x165667b1) ^ s; h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; }
const GX = new Float64Array(256), GZ = new Float64Array(256);
for (let i = 0; i < 256; i++) { GX[i] = Math.cos(i / 256 * Math.PI * 2); GZ[i] = Math.sin(i / 256 * Math.PI * 2); }
export const N = { v: 0, x: 0, z: 0 };
export function noised(px, pz, s) { // gradient noise, quintic, analytic derivative. |v| <= ~0.7
  const ix = Math.floor(px), iz = Math.floor(pz), fx = px - ix, fz = pz - iz;
  const a = hash(ix, iz, s) & 255, b = hash(ix + 1, iz, s) & 255, c = hash(ix, iz + 1, s) & 255, d = hash(ix + 1, iz + 1, s) & 255;
  const va = GX[a] * fx + GZ[a] * fz, vb = GX[b] * (fx - 1) + GZ[b] * fz, vc = GX[c] * fx + GZ[c] * (fz - 1), vd = GX[d] * (fx - 1) + GZ[d] * (fz - 1);
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10), uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const dux = 30 * fx * fx * (fx * (fx - 2) + 1), duz = 30 * fz * fz * (fz * (fz - 2) + 1), k = va - vb - vc + vd;
  N.v = va + ux * (vb - va) + uz * (vc - va) + ux * uz * k;
  N.x = GX[a] + ux * (GX[b] - GX[a]) + uz * (GX[c] - GX[a]) + ux * uz * (GX[a] - GX[b] - GX[c] + GX[d]) + dux * (uz * k + vb - va);
  N.z = GZ[a] + ux * (GZ[b] - GZ[a]) + uz * (GZ[c] - GZ[a]) + ux * uz * (GZ[a] - GZ[b] - GZ[c] + GZ[d]) + duz * (ux * k + vc - va);
  return N.v;
}
export function fbm(x, z, f, oct, s, gain = .5) { let a = 1, v = 0, n = 0; for (let i = 0; i < oct; i++) { v += a * noised(x * f + i * 17.3, z * f - i * 9.1, s + i * 101); n += a; a *= gain; f *= 1.97; } return v / n * 1.6; }
export const sat = t => t < 0 ? 0 : t > 1 ? 1 : t, ss = (a, b, t) => { t = sat((t - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
export const smin = (a, b, k) => { const h = sat(.5 + .5 * (b - a) / k); return mix(b, a, h) - k * h * (1 - h); }, smax = (a, b, k) => -smin(-a, -b, k);

// ---------------------------------------------------------------- SPLINES
function catmull(pts, step) { // centripetal-ish Catmull-Rom resampled; carries every component
  const out = [], n = pts.length, dim = pts[0].length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
    const m = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let j = 0; j < m; j++) { const t = j / m, t2 = t * t, t3 = t2 * t, r = new Array(dim);
      for (let c = 0; c < dim; c++) r[c] = c < 2 ? .5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3) : mix(p1[c], p2[c], t);
      out.push(r); } }
  out.push(pts[n - 1].slice()); return out;
}
// bucketed nearest-segment lookup
class SegField {
  constructor(lines, cell, reach) { this.cell = cell; this.reach = reach; this.map = new Map(); this.seg = [];
    lines.forEach((L, li) => { let len = 0; for (let i = 0; i < L.length - 1; i++) { const a = L[i], b = L[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); const id = this.seg.push([a, b, li, i, len, l]) - 1; len += l;
      const x0 = Math.floor((Math.min(a[0], b[0]) - reach) / cell), x1 = Math.floor((Math.max(a[0], b[0]) + reach) / cell), z0 = Math.floor((Math.min(a[1], b[1]) - reach) / cell), z1 = Math.floor((Math.max(a[1], b[1]) + reach) / cell);
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const k = x * 4099 + z; let q = this.map.get(k); if (!q) this.map.set(k, q = []); q.push(id); } } }); }
  near(x, z, onlyLine = -1) { const q = this.map.get(Math.floor(x / this.cell) * 4099 + Math.floor(z / this.cell)); let bd = this.reach, bt = 0, bs = null; if (q) for (const id of q) { const s = this.seg[id]; if (onlyLine >= 0 && s[2] !== onlyLine) continue; const a = s[0], b = s[1], dx = b[0] - a[0], dz = b[1] - a[1], t = sat(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)), d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); if (d < bd) { bd = d; bt = t; bs = s; } } this.t = bt; this.s = bs; return bd; }
}
const ridgeL = RIDGES.map(r => catmull(r.p, 40)), ridgeF = RIDGES.map((r, i) => new SegField([ridgeL[i]], 128, Math.max(r.wP, r.wN)));
export const riverL = RIVERS.map(r => { const c = catmull(r.p.map(q => [q[0], q[1], q[2] ?? 1e6, q[3]]), 10); return c; }), riverF = new SegField(riverL, 64, 130);
export const pathL = PATHS.map(p => catmull(p.p, 3)), pathF = new SegField(pathL, 32, 24);

// ---------------------------------------------------------------- MACRO HEIGHT
export function lakeSD(L, x, z) { // signed distance-ish, negative inside
  if (L.warp) { x += L.warp * fbm(x, z, 1 / 95, 2, 71); z += L.warp * fbm(x, z, 1 / 95, 2, 72); }
  let d = 1e9; for (const c of L.c) d = smin(d, Math.hypot(x - c[0], z - c[1]) - c[2], c[2] * .35); for (const c of L.island) d = smax(d, c[2] - Math.hypot(x - c[0], z - c[1]), c[2] * .3); return d; }
export function macro(x, z) {
  // domain warp makes splines and stamps read as geology, not as geometry
  const wx = x + 46 * fbm(x, z, 1 / 420, 2, 11), wz = z + 46 * fbm(x, z, 1 / 420, 2, 12);
  let h = 38 + 11 * fbm(x, z, 1 / 780, 3, 21) + 6.5 * fbm(x, z, 1 / 230, 3, 22) + 1.5 * fbm(x, z, 1 / 74, 2, 23);
  h += 26 * ss(-300, -1000, z) - 12 * ss(300, 900, z) + 8 * ss(400, 900, x) * ss(200, -500, z);
  // cloud-sea drop north of the Spine, dusk drop west of the West Lip
  h = mix(h, 40, ss(-1500, -1800, z)); h = mix(h, 12, ss(-1640, -1950, x));
  const base = h;
  for (let i = 0; i < RIDGES.length; i++) { const R = RIDGES[i], d = ridgeF[i].near(wx, wz), s = ridgeF[i].s; if (!s) continue;
    const a = s[0], b = s[1], side = ((b[0] - a[0]) * (wz - a[1]) - (b[1] - a[1]) * (wx - a[0])) / (s[5] * Math.max(d, 1e-3)), w = mix(R.wN, R.wP, .5 + .5 * Math.max(-1, Math.min(1, side)));
    const crest = mix(a[2], b[2], ridgeF[i].t), t = sat(d / w), round = (1 - t * t) * (1 - t * t), sharp = Math.pow(1 - t, 1.7), pr = mix(round, sharp, R.s); if (pr <= 0) continue;
    const rough = 1 + (R.s > .4 ? .14 : .05) * fbm(x, z, 1 / 260, 3, 31) * (1 - Math.abs(2 * t - 1)) * 2;
    h = smax(h, base + (crest - base) * pr * rough, 16 * sat(pr * 5) + 1e-4); }                       // k -> 0 at the foot: no seam
  for (const H of HILLS) { const c = Math.cos(H[5] * Math.PI / 180), s = Math.sin(H[5] * Math.PI / 180), dx = wx - H[1], dz = wz - H[2], u = (dx * c + dz * s) / H[3], v = (-dx * s + dz * c) / H[4], t = Math.hypot(u, v); if (t >= 1.6) continue; const pr = 1 / (1 + Math.pow(t / .72, H[7] * 2)) * (1 - ss(1.1, 1.6, t)); h = smax(h, base + (H[6] - base) * pr, 8 * sat(pr * 5) + 1e-4); }
  for (const O of BOWLS) { const t = Math.hypot((x - O[1]) / O[3], (z - O[2]) / O[4]) + .05 * fbm(x, z, 1 / 120, 2, 33); if (t < 1) h = Math.min(h, mix(O[5], h, ss(1 - O[6], 1, t))); }
  for (const P of PADS) { const d = Math.hypot(x - P[1], z - P[2]); if (d < P[3] + P[5]) h = mix(P[4] + .06 * (h - P[4]), h, ss(P[3], P[3] + P[5], d)); }
  return h;
}
export function water(x, z, h) { // carve; returns [height, waterY or -999, shoreDistance]
  let wy = -999, sd = 999;
  const d = riverF.near(x, z), s = riverF.s;
  if (s) { const y = mix(s[0][2], s[1][2], riverF.t), w = mix(s[0][3], s[1][3], riverF.t) * (1 + .35 * fbm(x, z, 1 / 22, 2, 41)), e = d - w;
    const bed = y - .25 - .55 * w * .3 * sat(-e / w), bank = y + .35 + Math.max(0, e) * .10 + Math.pow(Math.max(0, e) / 46, 2) * 9;
    const tgt = e < 0 ? bed : mix(bed, bank, ss(0, 2.2, e)); h = e < 3 ? tgt : smin(h, tgt, 4);
    h = Math.max(h, mix(tgt, h, ss(4, 26, e)));            // raise low ground beside a perched stream
    if (e < 2) wy = y; sd = Math.min(sd, e); }
  for (const L of LAKES) { const c = L.c[0]; if (Math.abs(x - c[0]) > 700 || Math.abs(z - c[1]) > 700) continue; const e = lakeSD(L, x, z), sh = L.depth > 5 ? 60 : L.depth > 1 ? 22 : 1;
    if (e < sh) { const bed = L.y - Math.min(L.depth, .15 + -e * (L.depth > 5 ? .13 : .11)), bank = L.y + .25 + e * .055; const t = e < 0 ? bed : bank; h = e < 0 ? t : mix(t, h, ss(sh * .15, sh, e)); if (e < 1.5) wy = L.y; } sd = Math.min(sd, e); }
  return [h, wy, sd];
}

// ---------------------------------------------------------------- EROSION FILTER (MPL-2.0, R. S. Johansen; JS port)
const TAU = Math.PI * 2, easeOut = t => { t = 1 - sat(t); return 1 - t * t; }, smoothStart = (t, k) => k <= 0 || t >= k ? t - .5 * k : .5 * t * t / k, powInv = (t, p) => 1 - Math.pow(1 - sat(t), p);
export const EP = { scale: 150, strength: .20, gully: .55, detail: 1.5, ridgeR: .1, creaseR: .05, inR: .1, rMul: 2, on: [1.25, 1.25, 2.8, 1.5], aSlope: .6, aMix: .85, cell: .7, norm: .5, oct: 5, lac: 2, gain: .5 };
const PH = [0, 0, 0, 0];
function phacelle(px, pz, nx, nz, freq, off, norm) { const sx = -nz * freq * TAU, sz = nx * freq * TAU, o = off * TAU, ix = Math.floor(px), iz = Math.floor(pz), fx = px - ix, fz = pz - iz; let c = 0, s = 0, W = 0;
  for (let i = -1; i <= 2; i++) for (let j = -1; j <= 2; j++) { const h = hash(ix + i, iz + j, 977), vx = fx - i - ((h & 65535) / 65535 - .5), vz = fz - j - ((h >>> 16) / 65535 - .5), w = Math.exp(-2 * (vx * vx + vz * vz)) - .01111; if (w <= 0) continue; const a = vx * sx + vz * sz + o; c += Math.cos(a) * w; s += Math.sin(a) * w; W += w; }
  c /= W; s /= W; const m = Math.max(1 - norm, Math.hypot(c, s)); PH[0] = c / m; PH[1] = s / m; PH[2] = sx; PH[3] = sz; }
export const ER = { dh: 0, ridge: 0 };
export function erosion(x, z, sx, sz, fade, P = EP) { let str = P.strength * P.scale, ft = Math.max(-1, Math.min(1, fade)), f = 1 / (P.scale * P.cell), sl = Math.max(1e-9, Math.hypot(sx, sz)), dh = 0, rm = 1;
  const ri = mix(P.creaseR, P.ridgeR, sat(ft + .5)) * P.inR; let cm = easeOut(smoothStart(sl * P.on[0], ri * P.on[0])), rcm = easeOut(sl * P.on[2]), rft = ft, gx = mix(sx, sx / sl * P.aSlope, P.aMix), gz = mix(sz, sz / sl * P.aSlope, P.aMix);
  for (let i = 0; i < P.oct; i++) { const l = Math.hypot(gx, gz) || 1; phacelle(x * f, z * f, gx / l, gz / l, P.cell, .25, P.norm); const zx = PH[2] * -f, zz = PH[3] * -f, slp = Math.abs(PH[1]), sg = Math.sign(PH[1]); gx += sg * zx * str * P.gully; gz += sg * zz * str * P.gully;
    const faded = mix(ft, PH[0] * P.gully, cm); dh += faded * str; ft = faded; const ro = mix(P.creaseR, P.ridgeR, sat(PH[0] + .5)) * rm; cm = powInv(cm, P.detail) * easeOut(smoothStart(slp * P.on[1], ro * P.on[1])); rft = mix(rft, PH[0] * P.gully, rcm); rcm *= easeOut(slp * P.on[3]); str *= P.gain; f *= P.lac; rm *= P.rMul; }
  ER.dh = dh; ER.ridge = rft * (1 - rcm); return dh; }

// ---------------------------------------------------------------- BIOMES
export function biomeWeights(x, z, out) { // warped, radius-normalised softmax; k sets transition width
  const wx = x + 300 * fbm(x, z, 1 / 480, 5, 51), wz = z + 300 * fbm(x, z, 1 / 480, 5, 52); let s = 0, k = 11; let m = 1e9;
  for (let i = 0; i < BIOMES.length; i++) { const b = BIOMES[i], d = Math.hypot(wx - b[2], wz - b[3]) / b[4]; out[i] = d; if (d < m) m = d; }
  for (let i = 0; i < BIOMES.length; i++) { out[i] = Math.exp(-(out[i] - m) * k); s += out[i]; } for (let i = 0; i < BIOMES.length; i++) out[i] /= s; return out; }

// ---------------------------------------------------------------- PREVIEW ATMOSPHERE for the thumbnails only. 05-atmosphere-light.md section 7 is the authority for light, fog and grade.
// fog: [beta per metre at y0, scale height H m, y0 ABSOLUTE altitude, colour away from sun, colour toward sun]
export const ATMO = {
  down:   { fog:[.00022, 220, 50, '#b7cce0', '#e6e6dc'], sun:['#fff0d8', 1.00], sky:['#4f8fc6','#c9d9e6'], amb:.34, cloud:.50, grade:[ .00, 1.02, 1.04,  .00] },
  lawn:   { fog:[.00026, 200, 45, '#aebfbd', '#e0dfc8'], sun:['#fff6e4', 1.10], sky:['#4d8ac0','#c4d3d6'], amb:.20, cloud:.25, grade:[-.10,  .92, 1.14,  .02] },
  stair:  { fog:[.00030, 240, 60, '#c3d8e2', '#eaf0ea'], sun:['#fff3dd', 1.10], sky:['#5a9dce','#dcecf2'], amb:.32, cloud:.20, grade:[ .05,  .98, 1.02,  .00] },
  cloud:  { fog:[.00055, 260, 170, '#b2b8b8', '#dcd6ca'], sun:['#ffe9c8',  .75], sky:['#a9b0b2','#d9d4c9'], amb:.42, cloud:.80, grade:[ .00,  .72,  .92,  .02] },
  amber:  { fog:[.00060, 180, 60, '#39483e', '#a98a55'], sun:['#ffc987',  .85], sky:['#4d6470','#b9a27a'], amb:.18, cloud:.35, grade:[-.70,  .86, 1.10,  .10] },
  canola: { fog:[.00080, 120, 38, '#b7a6aa', '#e2ab92'], sun:['#ffb184',  .55], sky:['#a9a3b4','#dcb2a2'], amb:.46, cloud:.45, grade:[-.15,  .90,  .92,  .05] },
  hearth: { fog:[.00090, 110, 30, '#d9c07f', '#fdf0c0'], sun:['#ffd38a',  .95], sky:['#c9b98c','#fdf3c6'], amb:.30, cloud:.65, grade:[ .15,  .95, 1.08,  .14] },
  lake:   { fog:[.00045, 120, 14, '#b9b59a', '#efdcae'], sun:['#ffdfa8',  .95], sky:['#9fb4c2','#e4ddcc'], amb:.28, cloud:.25, grade:[ .00, 1.00, 1.04,  .06] },
  bone:   { fog:[.00050, 260, 34, '#bccbd6', '#e6ebea'], sun:['#f4f4ee',  .70], sky:['#93aec4','#dfe6ea'], amb:.48, cloud:.75, grade:[ .10,  .70,  .98, -.06] },
  lily:   { fog:[.00120, 60, 26, '#46534f', '#a9ab84'], sun:['#fff0cc',  .80], sky:['#6f8a92','#b7c2b4'], amb:.14, cloud:.30, grade:[-.35,  .92, 1.12,  .00] },
  hollow: { fog:[.00450, 20, 42, '#8296a6', '#ecd3a0'], sun:['#ffdc9c', 1.05], sky:['#7f95a4','#d8d6c8'], amb:.22, cloud:.20, grade:[-.30,  .98, 1.08,  .03] },
  grey:   { fog:[.01200, 34, 84, '#8f9498', '#b9bcbd'], sun:['#dfe2e4',  .10], sky:['#a2a7ab','#dadcdd'], amb:.60, cloud:1.0, grade:[-.10,  .55,  .96, -.04] },
};
export function softWeights(x, z, k, out) { biomeWeights(x, z, out); let s = 0; const r = k / 11; for (let i = 0; i < out.length; i++) { out[i] = Math.pow(out[i], r); s += out[i]; } for (let i = 0; i < out.length; i++) out[i] /= s; return out; }  // re-soften: k 11 -> k
// optical depth of exponential height fog between two altitudes over distance d (exact integral)
export const fogTau = (beta, H, y0, ya, yb, d) => { const a = Math.exp(-Math.max(-2, (ya - y0) / H)), k = (yb - ya) / H; return beta * a * d * (Math.abs(k) < 1e-3 ? 1 : (1 - Math.exp(-Math.max(-30, k))) / k); };
const ew = new Float64Array(BIOMES.length); export function sunElev(x, z) { softWeights(x, z, 5, ew); let h = 0; for (let i = 0; i < BIOMES.length; i++) h += ew[i] * BIOMES[i][5]; return h; }  // target only: the light may lag, see 05 section 8

// ---------------------------------------------------------------- GRID BAKE  (macro 8 m -> bicubic -> erosion -> water -> paths)
export class Grid { constructor(n, size) { this.n = n; this.size = size; this.c = size / (n - 1); this.d = new Float32Array(n * n); }
  at(x, z) { const n = this.n, fx = Math.max(0, Math.min(n - 1.001, (x + this.size / 2) / this.c)), fz = Math.max(0, Math.min(n - 1.001, (z + this.size / 2) / this.c)), ix = fx | 0, iz = fz | 0, a = fx - ix, b = fz - iz, d = this.d, o = iz * n + ix; return (d[o] * (1 - a) + d[o + 1] * a) * (1 - b) + (d[o + n] * (1 - a) + d[o + n + 1] * a) * b; } }
const cw = t => [((-t + 2) * t - 1) * t / 2, ((3 * t - 5) * t * t + 2) / 2, ((-3 * t + 4) * t + 1) * t / 2, (t - 1) * t * t / 2], cd = t => [(-3 * t * t + 4 * t - 1) / 2, (9 * t * t - 10 * t) / 2, (-9 * t * t + 8 * t + 1) / 2, (3 * t * t - 2 * t) / 2];
export function bicubic(g, x, z, o) { const n = g.n, fx = Math.max(1, Math.min(n - 2.001, (x + g.size / 2) / g.c)), fz = Math.max(1, Math.min(n - 2.001, (z + g.size / 2) / g.c)), ix = fx | 0, iz = fz | 0, wx = cw(fx - ix), wz = cw(fz - iz), dx = cd(fx - ix), dz = cd(fz - iz); let v = 0, gx = 0, gz = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const h = g.d[Math.min(n - 1, iz + j - 1) * n + Math.min(n - 1, ix + i - 1)]; v += h * wx[i] * wz[j]; gx += h * dx[i] * wz[j]; gz += h * wx[i] * dz[j]; } o[0] = v; o[1] = gx / g.c; o[2] = gz / g.c; }
const T3 = [0, 0, 0];
export function eroded(g, x, z) { bicubic(g, x, z, T3); const h = T3[0], sx = T3[1], sz = T3[2], sl = Math.hypot(sx, sz);
  const mask = mix(.10, 1, ss(95, 200, h)) * ss(.04, .30, sl), fade = sat((h - 60) / 230) * 2 - 1;     // full erosion only in high country
  if (mask < .01) { ER.ridge = 0; return h; } erosion(x, z, sx, sz, fade); return h + ER.dh * mask; }

export function solvePaths(sample) { // longitudinal profile per path: smooth, then clamp grade; junction heights are shared and free to move
  const key = p => p[0] + ',' + p[1], R = pathL.map((L, i) => { const raw = L.map(p => sample(p[0], p[1])); let y = raw.slice(); const len = L.map((p, j) => j ? Math.hypot(p[0] - L[j - 1][0], p[1] - L[j - 1][1]) : 0);
    for (let it = 0; it < 60; it++) { const q = y.slice(); for (let j = 1; j < y.length - 1; j++) q[j] = .25 * y[j - 1] + .5 * y[j] + .25 * y[j + 1]; y = q; }
    return { y, raw, len, max: { stair: .42, track: .25, way: .19, gravel: .12 }[PATHS[i].kind] ?? .19, a: key(PATHS[i].p[0]), b: key(PATHS[i].p.at(-1)) }; });
  for (let it = 0; it < 1200; it++) { let worst = 0; const J = new Map(), add = (k, v) => { const e = J.get(k) ?? J.set(k, [0, 0]).get(k); e[0] += v; e[1]++; };
    for (const r of R) { const y = r.y; for (let j = 1; j < y.length; j++) { const d = y[j] - y[j - 1], m = r.max * r.len[j]; if (Math.abs(d) > m) { const e = (Math.abs(d) - m) * .5 * Math.sign(d); y[j - 1] += e; y[j] -= e; worst = Math.max(worst, Math.abs(e)); } } add(r.a, y[0]); add(r.b, y.at(-1)); }
    for (const r of R) { const a = J.get(r.a), b = J.get(r.b); r.y[0] = a[0] / a[1]; r.y[r.y.length - 1] = b[0] / b[1]; } if (worst < .002) break; }
  return R; }
export function applyPath(prof, x, z, h) { const d = pathF.near(x, z), s = pathF.s; if (!s) return h; const w = PATHS[s[2]].kind === 'track' ? .5 : PATHS[s[2]].kind === 'stair' ? 1.4 : .9, y = mix(prof[s[2]].y[s[3]], prof[s[2]].y[s[3] + 1], pathF.t); return mix(y - .05, h, ss(w, w + 9, d)); }

export function solveRivers(sample) { // sample = eroded land height before water. Keeps the bed below the land and always flowing down
  RIVERS.forEach((R, ri) => { const L = riverL[ri], n = L.length, pin = new Array(n).fill(null); for (const q of R.p) if (q[2] != null) { let b = 0, bd = 1e9; L.forEach((c, i) => { const d = Math.hypot(c[0] - q[0], c[1] - q[1]); if (d < bd) { bd = d; b = i; } }); pin[b] = q[2]; }
    const land = L.map(c => sample(c[0], c[1])), y = new Array(n); y[0] = pin[0] ?? land[0] - .5;
    for (let i = 1; i < n; i++) { const l = Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]); let k = i; while (k < n && pin[k] == null) k++; const floor = k < n ? pin[k] : -1e9; y[i] = pin[i] ?? Math.max(floor + .001 * (k - i), Math.min(y[i - 1] - .004 * l, land[i] - .5)); if (pin[i] == null && k < n) { let rem = 0; for (let q = i; q < k; q++) rem += Math.hypot(L[q + 1][0] - L[q][0], L[q + 1][1] - L[q][1]); y[i] = Math.min(y[i], floor + rem * .30); } }
    for (let i = 0; i < n; i++) L[i][2] = y[i]; R.solved = L.map((c, i) => [...c, land[i]]); }); }

export function bake(res) { // res = metres per texel of the final grid
  const g = new Grid(513, WORLD.size); for (let j = 0; j < g.n; j++) for (let i = 0; i < g.n; i++) g.d[j * g.n + i] = macro(i * g.c - 2048, j * g.c - 2048);
  solveRivers((x, z) => eroded(g, x, z)); const pre = (x, z) => water(x, z, eroded(g, x, z))[0], prof = solvePaths(pre), n = Math.round(WORLD.size / res) + 1, o = new Grid(n, WORLD.size), wy = new Float32Array(n * n), sd = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * o.c - 2048, z = j * o.c - 2048; let h = eroded(g, x, z); if (sd) h = applyPath(prof, x, z, h); const w = water(x, z, h); o.d[j * n + i] = w[0]; wy[j * n + i] = w[1]; sd[j * n + i] = w[2]; }
  return { g, o, wy, sd, prof, pre }; }

// ---------------------------------------------------------------- CDLOD (after F. Strugar 2010, MIT source) - selection + morph, mirrored in 03-terrain-world.tsl.mjs
export const LOD = { leaf: 16, grid: 32, levels: 7, R0: 48, m0: .80, m1: .98 };   // LOD0 0.5 m to 48 m, 1 m to 96, 2 m to 192, 4 to 384, 8 to 768, 16 to 1536, 32 beyond
const range = l => LOD.R0 * 2 ** l;
export function buildMinMax(H, half = WORLD.half) { // pyramid of [min,max] per leaf node, then reduced
  const lv = []; let n = 2 * half / LOD.leaf, a = new Float32Array(n * n * 2); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let lo = 1e9, hi = -1e9; for (let b = 0; b <= 16; b += 4) for (let c = 0; c <= 16; c += 4) { const h = H(i * LOD.leaf - half + c, j * LOD.leaf - half + b); lo = Math.min(lo, h); hi = Math.max(hi, h); } a[(j * n + i) * 2] = lo; a[(j * n + i) * 2 + 1] = hi; } lv.push({ n, a });
  for (let l = 1; l < LOD.levels; l++) { const p = lv[l - 1], m = p.n / 2, o = new Float32Array(m * m * 2); for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { let lo = 1e9, hi = -1e9; for (const [u, v] of [[0,0],[1,0],[0,1],[1,1]]) { const k = ((j * 2 + v) * p.n + i * 2 + u) * 2; lo = Math.min(lo, p.a[k]); hi = Math.max(hi, p.a[k + 1]); } o[(j * m + i) * 2] = lo; o[(j * m + i) * 2 + 1] = hi; } lv.push({ n: m, a: o }); } return lv; }
// out: Float32Array of [x0, z0, size, level + (quarter ? .5 : 0)] ; returns count. visible(x,z,size,lo,hi) -> bool
export function cdlodSelect(cam, mm, visible, out, half = WORLD.half) { let c = 0;
  const put = (x, z, s, w) => { out[c * 4] = x; out[c * 4 + 1] = z; out[c * 4 + 2] = s; out[c * 4 + 3] = w; c++; };
  const rec = (i, j, l) => { const s = LOD.leaf * 2 ** l, x = i * s - half, z = j * s - half, M = mm[l], k = (j * M.n + i) * 2, lo = M.a[k], hi = M.a[k + 1], dx = Math.max(x - cam[0], 0, cam[0] - x - s), dy = Math.max(lo - cam[1], 0, cam[1] - hi), dz = Math.max(z - cam[2], 0, cam[2] - z - s), d = Math.hypot(dx, dy, dz);
    if (l < LOD.levels - 1 && d > range(l)) return false;             // parent draws this quadrant at its own level
    if (!visible(x, z, s, lo, hi)) return true;
    if (l === 0 || d > range(l - 1)) { put(x, z, s, l); return true; }
    for (let q = 0; q < 4; q++) { const a = i * 2 + (q & 1), b = j * 2 + (q >> 1); if (!rec(a, b, l - 1)) { const h = s / 2, x2 = x + (q & 1) * h, z2 = z + (q >> 1) * h, m = mm[l - 1], kk = (b * m.n + a) * 2; if (visible(x2, z2, h, m.a[kk], m.a[kk + 1])) put(x2, z2, h, l + .5); } } return true; };
  const n = mm[LOD.levels - 1].n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) rec(i, j, LOD.levels - 1); return c; }
// vertex morph: gx,gz integer grid coords 0..grid ; returns world [x,z]
export function cdlodVertex(node, gx, gz, cam, H) { const [x0, z0, s, w] = node, l = Math.floor(w), m = w % 1 ? 2 : 1, G = LOD.grid; const a = Math.floor(gx / m) * m / G, b = Math.floor(gz / m) * m / G, x = x0 + a * s, z = z0 + b * s, d = Math.hypot(x - cam[0], H(x, z) - cam[1], z - cam[2]), k = l === LOD.levels - 1 ? 0 : sat((d / range(l) - LOD.m0) / (LOD.m1 - LOD.m0)); const fr = v => v - Math.floor(v); return [x - fr(a * G / m * .5) * 2 * m / G * s * k, z - fr(b * G / m * .5) * 2 * m / G * s * k]; }

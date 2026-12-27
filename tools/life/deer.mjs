// Roe deer (Capreolus capreolus): shoulder 0.68 m, compact trunk, rump a little higher than the withers, slim legs, no visible tail.
import { Solid, Sheet, merge, save, noise, clamp, lerp, ss, V } from './sdf.mjs';
export const J = { // rest joints, left side
  hip: [.062, .575, -.285], stifle: [.086, .435, -.185], hock: [.058, .285, -.375], hfet: [.055, .078, -.335], htoe: [.055, .012, -.288],
  scap: [.042, .645, .125], shoulder: [.075, .492, .245], elbow: [.066, .405, .150], carpus: [.054, .232, .172], ffet: [.051, .076, .164], ftoe: [.051, .012, .206],
  pelvis: [0, .625, -.27], loin: [0, .64, -.10], chest: [0, .615, .08], neck0: [0, .60, .225], neck1: [0, .725, .325], poll: [0, .868, .392], nose: [0, .782, .575], earB: [.034, .888, .378], earT: [.098, 1.005, .352] };
const side = (n, s) => [s * J[n][0], J[n][1], J[n][2]], two = (n, parent, j, ps) => ['L', 'R'].map((q) => ({ name: n + q, parent: ps ? parent + q : parent, p: side(j, q === 'L' ? 1 : -1) }));
export const BONES = [
  { name: 'pelvis', p: J.pelvis }, { name: 'loin', parent: 'pelvis', p: J.loin }, { name: 'chest', parent: 'loin', p: J.chest }, { name: 'neck0', parent: 'chest', p: J.neck0 }, { name: 'neck1', parent: 'neck0', p: J.neck1 }, { name: 'head', parent: 'neck1', p: J.poll }, { name: 'jaw', parent: 'head', p: [0, .835, .43] },
  ...two('ear', 'head', 'earB'), ...two('femur', 'pelvis', 'hip'), ...two('tibia', 'femur', 'stifle', 1), ...two('meta', 'tibia', 'hock', 1), ...two('hhoof', 'meta', 'hfet', 1),
  ...two('scapula', 'chest', 'scap'), ...two('humerus', 'scapula', 'shoulder', 1), ...two('radius', 'humerus', 'elbow', 1), ...two('cannon', 'radius', 'carpus', 1), ...two('fhoof', 'cannon', 'ffet', 1), { name: 'antlers', parent: 'head', p: J.poll }];

const S = new Solid(BONES), T = V.mix;
// trunk
S.ell([0, .520, .108], [.092, .142, .172], { bone: 'chest', k: .03, dir: [0, -.10, 1] });
S.ell([0, .60, .10], [.062, .075, .14], { bone: 'chest', k: .05, dir: [0, -.05, 1] });                  // withers
S.ell([0, .532, -.040], [.100, .118, .175], { bone: 'loin', k: .05, dir: [0, .10, 1] });                 // barrel
S.ell([0, .60, -.13], [.075, .072, .16], { bone: 'loin', k: .05, dir: [0, .02, 1] });
S.ell([0, .588, -.275], [.088, .098, .145], { bone: 'pelvis', k: .05, dir: [0, .25, 1] });               // croup
S.ell([0, .545, -.375], [.066, .082, .055], { bone: 'pelvis', k: .04 });
S.cone([0, .612, -.40], [0, .575, -.435], .018, .010, { bone: 'pelvis', k: .02 });                        // scut
// neck and head
S.cone([0, .555, .19], T(J.neck0, J.neck1, .45), .088, .058, { bone: 'neck0', k: .05 });
S.cone(T(J.neck0, J.neck1, .35), J.neck1, .060, .047, { bone: 'neck0', k: .04 });
S.cone(J.neck1, [0, .855, .385], .047, .040, { bone: 'neck1', k: .03 });
S.cone([0, .80, .375], [0, .695, .305], .026, .034, { bone: 'neck1', k: .03 });                           // throat
S.ell([0, .868, .418], [.041, .043, .060], { bone: 'head', k: .025, dir: [0, -.35, 1] });                 // brain case
S.cone([0, .860, .443], [0, .802, .541], .036, .0185, { bone: 'head', k: .022 });                         // muzzle bridge
S.cone([0, .838, .432], [0, .789, .526], .032, .016, { bone: 'jaw', k: .012 });                           // lower jaw
S.ell([0, .799, .551], [.0205, .0175, .018], { bone: 'head', k: .012, dir: [0, -.5, 1] });                // rhinarium
S.both((q, m) => { S.ell(m([.031, .868, .455]), [.014, .013, .022], { bone: 'head', k: .012, dir: [0, -.45, 1] });   // brow
  S.ell(m([.0115, .805, .563]), [.0055, .0045, .0075], { bone: 'head', k: .006, cut: true, dir: m([.4, -.5, 1]) });
  // hind leg
  S.ell(m([.066, .52, -.272]), [.056, .125, .100], { bone: 'femur' + q, k: .05, dir: [0, .15, 1] });
  S.cone(m([.070, .53, -.262]), m([.086, .438, -.198]), .072, .046, { bone: 'femur' + q, k: .03 });
  S.cone(m([.066, .52, -.335]), m([.078, .41, -.285]), .050, .028, { bone: 'femur' + q, k: .035 });      // hamstring
  S.cone(m(J.stifle), m([.070, .355, -.292]), .041, .0195, { bone: 'tibia' + q, k: .03 });
  S.cone(m([.070, .355, -.292]), m(J.hock), .021, .0145, { bone: 'tibia' + q, k: .014 });
  S.cone(m([.069, .372, -.312]), m([.058, .305, -.390]), .012, .009, { bone: 'tibia' + q, k: .02 });        // tendon
  S.ell(m([.058, .296, -.386]), [.0125, .020, .014], { bone: 'meta' + q, k: .010 });
  S.cone(m(J.hock), m([.0555, .19, -.355]), .0165, .0108, { bone: 'meta' + q, k: .010 });
  S.cone(m([.0555, .19, -.355]), m(J.hfet), .0108, .0125, { bone: 'meta' + q, k: .006 });
  S.ell(m([.055, .076, -.338]), [.0125, .0145, .0145], { bone: 'hhoof' + q, k: .008 });
  S.cone(m(J.hfet), m([.055, .036, -.308]), .0118, .0105, { bone: 'hhoof' + q, k: .008 });
  for (const s of [-1, 1]) S.cone(m([.055 + s * .0065, .034, -.306]), m([.055 + s * .0055, .0075, -.281]), .0098, .0052, { bone: 'hhoof' + q, k: .004, tag: 'hoof' });
  // front leg
  S.ell(m([.062, .56, .18]), [.042, .115, .078], { bone: 'scapula' + q, k: .04, dir: [0, -.85, 1] });
  S.cone(m([.072, .492, .228]), m(J.elbow), .047, .036, { bone: 'humerus' + q, k: .04 });
  S.ell(m([.070, .452, .175]), [.030, .052, .055], { bone: 'humerus' + q, k: .035 });
  S.cone(m([.067, .412, .148]), m([.057, .28, .170]), .031, .0145, { bone: 'radius' + q, k: .025 });
  S.cone(m([.057, .28, .170]), m([.054, .236, .173]), .0145, .0148, { bone: 'radius' + q, k: .01 });
  S.ell(m([.054, .230, .175]), [.0135, .021, .0145], { bone: 'cannon' + q, k: .008 });
  S.cone(m(J.carpus), m(J.ffet), .0118, .0105, { bone: 'cannon' + q, k: .008 });
  S.ell(m([.051, .075, .162]), [.0125, .014, .014], { bone: 'fhoof' + q, k: .008 });
  S.cone(m(J.ffet), m([.051, .036, .189]), .0116, .0104, { bone: 'fhoof' + q, k: .008 });
  for (const s of [-1, 1]) S.cone(m([.051 + s * .0065, .034, .189]), m([.051 + s * .0055, .0075, .213]), .0098, .0052, { bone: 'fhoof' + q, k: .004, tag: 'hoof' });
  // ear: a cupped leaf
  const eB = [.031, .882, .392], eT = [.100, .998, .358], dir = V.norm(V.sub(eT, eB)); S.cone(m(eB), m(T(eB, eT, .22)), .0125, .0135, { bone: 'ear' + q, k: .012 });
  S.ell(m(T(eB, eT, .54)), [.0275, .0125, .070], { bone: 'ear' + q, k: .012, dir: m(dir), up: m([.25, .1, -1]), tag: 'ear' });
  S.ell(m(V.add(T(eB, eT, .57), [.0035, -.002, .0125])), [.0195, .0115, .055], { bone: 'ear' + q, k: .003, dir: m(dir), up: m([.25, .1, -1]), cut: true }); });

const hexC = (h) => [h >> 16 & 255, h >> 8 & 255, h & 255].map((x) => x / 255), M = (a, b, t) => V.mix(a, b, clamp(t));
const RED = hexC(0x8b5a36), DARK = hexC(0x5f3d24), PALE = hexC(0xb8936f), CREAM = hexC(0xe9dcc4), WHITE = hexC(0xeee6d6), GREY = hexC(0x8a7158), BLACK = hexC(0x17130f), LEG = hexC(0x946544);
const paint = (p, n, I) => { const [x, y, z] = p, ax = Math.abs(x), f = noise(x * 60, y * 60, z * 24) * .5 + noise(x * 22, y * 22, z * 14) * .5; let c = RED, rough = .82;
  if (I.part === 'hoof') return [...M(BLACK, [.16, .13, .1], y / .03), .5];
  c = M(c, DARK, ss(.25, 1, n[1]) * .55); c = M(c, PALE, ss(-.1, -.95, n[1]) * .9 * (y > .33 ? 1 : 0));                              // darker back, pale belly
  c = M(c, CREAM, ss(.055, .028, ax) * ss(.52, .46, y) * (z < .16 && z > -.32 ? .7 : 0));
  if (y < .42 && Math.max(I.w('radiusL'), I.w('radiusR'), I.w('cannonL'), I.w('cannonR'), I.w('metaL'), I.w('metaR'), I.w('tibiaL'), I.w('tibiaR'), I.w('fhoofL'), I.w('fhoofR'), I.w('hhoofL'), I.w('hhoofR')) > .4) { c = M(c, LEG, .6); c = M(c, PALE, ss(.03, -.6, n[0] * Math.sign(x)) * .55); c = M(c, DARK, ss(.13, .05, y) * .35); }
  const rump = Math.hypot((ax) / .078, (y - .545) / .092, (z + .440) / .062); c = M(c, CREAM, ss(1.12, .82, rump + f * .10));                                                                // the white rump that flashes
  if (z > .30 && y > .70) { const m = 0, g = ss(.44, .50, z); c = M(c, GREY, .35 + .3 * g); c = M(c, PALE, ss(.0, -.7, n[1]) * .8); const mz = ss(.527, .545, z); c = M(c, WHITE, ss(.541, .519, z) * ss(.494, .517, z) * (n[1] < -.05 ? 1 : .35)); c = M(c, BLACK, mz * (n[1] > -.35 ? 1 : .25)); rough = lerp(rough, .32, mz); if (n[1] < -.3 && z > .49) c = M(c, WHITE, .8);
    const e = Math.hypot(ax - .0335, y - .860, z - .461); c = M(c, DARK, ss(.026, .012, e) * .7); c = M(c, DARK, ss(.02, .0, ax) * ss(.47, .44, z) * .35); void m; }
  if (I.part === 'ear' || (I.w('earL') + I.w('earR') > .6 && y > .90)) { const inner = ss(-.1, .45, n[2]); c = M(M(DARK, GREY, .4), CREAM, inner * .8 * (.5 + .5 * I.ao)); const tip = Math.hypot(ax - .098, y - .997); c = M(c, BLACK, ss(.024, .004, tip) * .55); }
  const g = 1 + f * .16; return [c[0] * g, c[1] * g, c[2] * g, rough]; };
const body = S.mesh({ h: .0055, tris: 6400, soft: .011, paint, err: 1 });
// buck antlers: short, upright, three points each, rough pearled base
const A = new Solid(BONES); A.both((q, m) => { const o = { bone: 'antlers', k: .005 }, P = [[.022, .905, .405], [.030, .945, .402], [.040, 1.0, .392], [.046, 1.052, .385], [.044, 1.09, .392]]; A.ell(m(P[0]), [.012, .009, .012], o); for (let i = 0; i < 4; i++) A.cone(m(P[i]), m(P[i + 1]), .0092 - i * .0017, .0078 - i * .0018, o); A.cone(m(P[2]), m([.040, 1.036, .438]), .0058, .0022, o); A.cone(m(P[3]), m([.052, 1.078, .352]), .0045, .002, o); });
const ant = A.mesh({ h: .0036, tris: 700, paint: (p, n, I) => { const t = ss(.92, 1.08, p[1]), c = M(hexC(0x4a3524), hexC(0xb9a27d), t); const r = 1 + .25 * noise(p[0] * 300, p[1] * 200, p[2] * 300); return [c[0] * r, c[1] * r, c[2] * r, .6]; } });
export const build = () => { const E = new Solid(BONES); E.both((q, m) => E.ell(m([.0345, .861, .459]), [.0095, .0118, .0135], { bone: 'head', k: 0, dir: m([.35, -.3, 1]) })); const eyes = E.mesh({ h: .002, tris: 260, paint: () => [.05, .032, .02, .06] }), m = merge([body, ant, eyes]); console.log(body.info, '| antlers', ant.info); return save('public/world/life/deer.bin', m, BONES); };
if (process.argv[1].endsWith('deer.mjs')) { console.log(build()); const { load, Canvas } = await import('./preview.mjs'); const m = load('public/world/life/deer.bin'), c = new Canvas(1800, 1300); for (const [yaw, pitch, cx, cy, sc, at] of [[90, 4, 480, 420, 640, [0, .5, 0]], [0, 4, 1150, 420, 640, [0, .5, 0]], [180, 4, 1560, 420, 640, [0, .5, 0]], [50, 12, 420, 980, 560, [0, .5, 0]], [90, 2, 1020, 1000, 1700, [0, .88, .46]], [20, 6, 1500, 1000, 1700, [0, .88, .46]]]) c.draw(m, { yaw, pitch, cx, cy, scale: sc, at }); c.save(process.argv[2] ?? 'shots/life_deer.png'); }

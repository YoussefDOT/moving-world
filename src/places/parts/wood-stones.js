// The 30 carved stones in the land. Bodies and letters come from tools/places/wood-place-stones.mjs, the words from src/story/data.js. ctx.stones is what the story reads.
import { createKit, thin, ticker } from '../kit-wood.js'; import { L } from '../../core/config.js'; import { STONES } from '../../story/data.js'; import { faceAzimuth } from '../../story/ringscript.js';
const D = Math.PI / 180, wrapA = (a) => ((a % 360) + 540) % 360 - 180, bearing = (ax, az, bx, bz) => (Math.atan2(bx - ax, az - bz) / D + 360) % 360;
// stones whose place is given by a building of this folder or that stand free of a path: [ x, z, facing ]
const FIXED = { S04: [300, -397.6, 180], S12: [-435.6, -1234.2, 6], S16: [-942.6, 806.2, 218], S18: [-431.2, 693.3, 352], S20: [108.4, 757.2, 1], S24: null };
const PLATES = ['S15', 'S17', 'S25', 'S26'], ELEV = { willow: 34, threeway: 42, tower: 42, stairtown: 46, pine: 46, parting: 46, cloud: 14, kite: 11, oak: 6, house: 10, ember: 12, dock: 13, island: 13, mill: 40, cool: 40, ribs: 24, mine: 24, elder: 20, garden: 38, bridge: 13 };
export async function create(ctx) {
  const kit = await createKit(ctx), tick = ticker(ctx, kit), model = await kit.open('stones'), info = model.meta.info, f = ctx.field, list = (ctx.stones ??= []);
  // the nearest point of a path, from the distance alone: the walker's side of it
  const beside = (x, z, side, off) => { const q = f.path(x, z); if (q.d > 23) return { x, z, look: 180 }; const nx = -q.dz, nz = q.dx, d = q.d, s = f.pathDist(x + nx * .5, z + nz * .5) < d ? 1 : -1, px = x + nx * d * s, pz = z + nz * d * s; return { x: px + nx * side * off, z: pz + nz * side * off, px, pz, look: bearing(px + nx * side * off, pz + nz * side * off, px, pz) }; };
  const dry = (x, z) => { if (!f.water(x, z)) return [x, z]; for (let r = 1; r < 14; r += 1) for (let k = 0; k < 12; k++) { const a = k * .5236, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (!f.water(X, Z) && f.pathDist(X, Z) > 1.5) return [X, Z]; } return [x, z]; };
  for (const s of STONES) {
    const size = info[s.id]; if (!size) continue; let x, y, z, face, r = 3, plate = null;
    if (PLATES.includes(s.id)) { plate = await kit.plate(s.id); if (!plate) continue; }
    if (plate) { ({ x, y, z, face } = plate); r = plate.r ?? 4; }
    else { let look; if (FIXED[s.id]) { [x, z, face] = FIXED[s.id]; } else if (s.p) { const q = beside(...s.p); x = q.x; z = q.z; look = q.look; } else { [x, z] = s.at; const q = beside(x, z, 0, 0); look = q.px === undefined ? 180 : bearing(x, z, q.px, q.pz); if (f.pathDist(x, z) < 1.6) { const e = beside(x, z, 1, 2.1); x = e.x; z = e.z; look = e.look; } if (s.at[2] !== null) face = s.at[2]; } [x, z] = dry(x, z);
      face ??= faceAzimuth(290, ELEV[s.place] ?? 30, look); if (look !== undefined && Math.abs(wrapA(face - look)) > 70) face = look + Math.sign(wrapA(face - look)) * 62; y = Infinity; const a = Math.PI - face * D, c = Math.cos(a), n = Math.sin(a); for (const e of [-.42, 0, .42]) for (const g of [-.4, .4]) y = Math.min(y, f.height(x + c * size[0] * e + n * size[2] * g, z - n * size[0] * e + c * size[2] * g)); y += .05; }
    const yaw = Math.PI - face * D, p = model.spawn([s.id]); p.root.name = s.id; p.root.rotation.y = yaw; ctx.anchor(p.root, x, z, { far: s.form === 'way' ? 260 : 200, y }); if (!plate) { p.root.updateMatrixWorld(true); if (s.form !== 'floor') { ctx.colliders?.addBox(x, z, size[0] / 2 - .06, size[2] / 2 - .04, yaw, y - .3, y + size[1] - .06, true, 0, { surface: 'stone', rough: .3, hard: .95 }); thin(ctx, x + Math.sin(face * D) * .8, z - Math.cos(face * D) * .8, .7, .7, 0, .2, 1.8); } }
    list.push({ id: s.id, place: s.place, text: s.text, x: x - L * Math.round(x / L), y: y + (plate ? 0 : (info[s.id + 'y'] ?? 0)), z: z - L * Math.round(z / L), face: ((face % 360) + 360) % 360, reach: r, form: s.form });
  }
  return { name: 'stones', list, update(dt) { tick?.(dt); } };
}

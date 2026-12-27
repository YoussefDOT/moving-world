// The Whalebone Flats after the tide: Sky Flat lies 6 cm higher than the bake solved it (the world list wanted 8), so a sheet a few centimetres deep spreads
// between the ribs, with islands of sand. Everything asks field.water, so feet, splashes, ripples and the picture agree. West of x = 935 the level sinks
// back to the baked one over 30 m, otherwise the sheet would run out through a narrow channel.
const RISE = .06, X0 = 905, X1 = 935, BOX = [900, 1112, 836, 1036];
export const FLATS = 'Sky Flat';
export function installFlats(field) {
  if (field.flats || !field.world || !field.water) return field.flats ?? null;
  const pond = field.world.ponds?.find((p) => p.n === FLATS), baked = field.water; if (!pond) return null;
  const seed = baked(pond.seed[0], pond.seed[1]); if (!seed) return null;
  const base = seed.y, id = seed.body, out = { y: 0, depth: 0, vx: 0, vz: 0, body: id, turb: 0 }, wrap = (v) => v - 4096 * Math.floor(v / 4096 + .5);
  const levelAt = (x) => { const t = Math.min(1, Math.max(0, (x - X0) / (X1 - X0))); return base + RISE * t * t * (3 - 2 * t); };
  field.water = (x, z) => {
    const px = wrap(x), pz = wrap(z); if (px < BOX[0] || px > BOX[1] || pz < BOX[2] || pz > BOX[3]) return baked(x, z);
    const w = baked(x, z); if (w && w.body !== id) return w;
    const y = levelAt(px), dep = y - field.height(x, z); if (dep <= .004 || dep > .5) return w;
    out.y = y; out.depth = dep; out.vx = out.vz = 0; out.body = id; out.turb = 0; return out;
  };
  return field.flats = { levelAt: (x) => levelAt(wrap(x)), level: base + RISE };
}

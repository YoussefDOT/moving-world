// The Swimmer: ribs, tail and jaw of an old whale on the pale flats, a low rope round them.
import { bench, createKit, thin, ticker } from '../kit-wood.js';
export async function create(ctx) {
  const kit = await createKit(ctx), tick = ticker(ctx, kit), p = (await kit.open('ribs')).spawn(), X = 1050, Z = 950, y = ctx.field.height(X, Z), yaw = p.meta.yaw; p.root.rotation.y = yaw; ctx.anchor(p.root, X, Z, { far: 2030, y }); p.root.updateMatrixWorld(true); p.solidify(X, Z, y, yaw); thin(ctx, X, Z, 3, 14, yaw, .3, 4); { const s = p.meta.seats[0], c = Math.cos(yaw), n = Math.sin(yaw); bench(ctx, 'ribs', X + s.x * c + s.z * n, Z - s.x * n + s.z * c, 358); }
  return { name: 'ribs', update(dt) { tick?.(dt); } };
}

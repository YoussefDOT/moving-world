// Loads every place in ./parts and keeps each one at the image nearest the walker (the world is a torus).
import { Group } from 'three/webgpu';
import { L } from '../core/config.js';
const parts = import.meta.glob('./parts/*.js');
export async function create(ctx) {
  const root = new Group(); root.name = 'places'; ctx.scene.add(root); const anchors = [], mods = [];
  // ctx.anchor(object, x, z, { far }) : object is authored around (0,0,0) = (x, ground, z). Hidden beyond `far` metres. Returns the object.
  ctx.anchor = (obj, x, z, { far = 900, y = ctx.field.height(x, z) } = {}) => { obj.position.set(x, y, z); obj.userData.a = { x, z, far }; root.add(obj); anchors.push(obj); return obj; };
  await Promise.all(Object.entries(parts).filter(([p]) => !p.includes('/._')).map(async ([p, load]) => { try { const m = await (await load()).create(ctx); if (m) mods.push(m); } catch (e) { console.error('place ' + p, e); } }));
  return { name: 'places', root, anchors, mods, update(dt) {
    const e = ctx.u.eye.value;
    for (let i = 0; i < anchors.length; i++) { const o = anchors[i], a = o.userData.a, x = a.x + L * Math.round((e.x - a.x) / L), z = a.z + L * Math.round((e.z - a.z) / L); if (o.position.x !== x || o.position.z !== z) { o.position.x = x; o.position.z = z; o.updateMatrixWorld(true); } const d = Math.hypot(x - e.x, z - e.z); o.visible = d < a.far; o.userData.dist = d; }
    for (const m of mods) m.update?.(dt, ctx);
  } };
}

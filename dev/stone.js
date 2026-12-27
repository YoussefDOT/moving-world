// Dev page for the stone places in the real world: /dev/stone.html?dev&only=sky,water&at=x,z,h,p,eye&parts=stone-tower,stone-stair[&sun=elev][&y=feet]
import { create } from '../src/game.js';
import { Group } from 'three/webgpu';
const q = new URLSearchParams(location.search), L = 4096;
async function run() {
  const [X, Z, H = 0, P = 0, E = 0] = (q.get('at') ?? '0,0,0,0,0').split(',').map(Number);
  const game = await create({ canvas: document.querySelector('#view'), spawn: { x: X, z: Z, yaw: 0, pitch: 0 } }), { ctx } = game, f = ctx.field;
  const mods = [], root = new Group(), anchors = []; let kit = null;
  if (!ctx.modules.places) {
    root.name = 'places'; ctx.scene.add(root); ctx.anchor = (o, x, z, { far = 900, y = f.height(x, z) } = {}) => { o.position.set(x, y, z); o.userData.a = { x, z, far }; root.add(o); o.updateMatrixWorld(true); anchors.push(o); return o; }; ctx.seats ??= [];
    const want = (q.get('parts') ?? 'stone-tower').split(',').filter(Boolean); for (const n of want) { const t = performance.now(), mod = await (await import(/* @vite-ignore */ '/src/places/parts/' + n + '.js')).create(ctx); if (mod) mods.push(mod); console.log('part', n, (performance.now() - t).toFixed(0) + 'ms'); }
  }
  ctx.player.eyeOffset = E; ctx.player.place(X, Z, -H * Math.PI / 180, P * Math.PI / 180); if (q.has('y')) ctx.player.body.p.y = +q.get('y'); else ctx.player.body.p.y = ctx.player.world.support(X, Z, f.height(X, Z) + (+q.get('up') || .5)).y;
  if (q.has('sun')) ctx.setSun(+q.get('sun'));
  const upd = (dt) => { const e = ctx.u.eye.value; for (const o of anchors) { const a = o.userData.a, x = a.x + L * Math.round((e.x - a.x) / L), z = a.z + L * Math.round((e.z - a.z) / L); if (o.position.x !== x || o.position.z !== z) { o.position.x = x; o.position.z = z; o.updateMatrixWorld(true); } const d = Math.hypot(x - e.x, z - e.z); o.visible = d < a.far; o.userData.dist = d; } for (const m of mods) m.update?.(dt, ctx); };
  const step = ctx.pipeline.render; if (!ctx.modules.places) ctx.pipeline.render = () => { upd(ctx.dt); step.call(ctx.pipeline); };
  ctx.u.eye.value.set(X, ctx.player.body.p.y + 1.7 + E, Z); upd(0); kit = await ctx.stoneKit; kit?.settle();
  if (kit) { let c = 0, s = 0, n = 0; for (const G of kit.groups.values()) if (G.mesh) c += G.mesh.geometry.index.count / 3; for (const k of kit.chunks) { if (k.core) c += k.core.geometry.index.count / 3; if (k.skin) { n++; s += k.skin.geometry.index.count / 3; } } console.log(`stone: ${kit.chunks.length} chunks, core ${c | 0} tris, ${n} skins ${s | 0} tris`); }
  if (q.has('no-hud')) document.body.classList.add('x'); globalThis.__mw = game; game.start(); globalThis.__ready = true;
}
run().catch((e) => { console.error(e); globalThis.__failed = String(e.stack ?? e); });

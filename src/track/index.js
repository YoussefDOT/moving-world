// The camera part of the game: your head moves the view, your hands are in the world.
//   tracker.js + worker.js  camera -> Pose        pose.js  the Pose and its 81 byte form for other players        look.js  head -> view
//   view.js  Pose -> drawn hands                  gestures.js  Pose -> words ( clap, fist, palms .. )              touch.js  what hands do to water, plants, stones, animals
// ctx.track: { tracker, pose, start( cameraId ), stop(), center(), arms, source, gestures, view }. Events: 'track' { state, why }, 'gesture' { name, hand }, 'photo'.
// source = ( pose ) => void replaces the camera: tests use it, and a recorded or remote player could.
import { Quaternion, Vector3, Color } from 'three/webgpu';
import { Tracker } from './tracker.js'; import { HandsView, skinAt, SLEEVES } from './view.js'; import { Gestures } from './gestures.js'; import { Look } from './look.js'; import { Touch } from './touch.js'; import { Sounds } from './sounds.js'; import { makePose } from './pose.js'; import { settings, set } from '../core/settings.js';
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, ease = (t) => t * t * (3 - 2 * t), soft = (x, lo, hi, w) => x < lo ? lo - w * Math.tanh((lo - x) / w) : x > hi ? hi + w * Math.tanh((x - hi) / w) : x;
const KEY = 'mw.track.reach', Q = new Quaternion(), V = new Vector3(), D = new Vector3(), S0 = new Vector3(), POLE = new Vector3();
export async function create(ctx) {
  const { player, events, scene } = ctx, { rig } = player, T = new Tracker(), look = new Look(), sounds = new Sounds(ctx), root = { x: 0, y: 0, z: 0 };
  const reach = (() => { try { const r = JSON.parse(localStorage.getItem(KEY)); if (Number.isFinite(r?.y) && Number.isFinite(r?.z)) return { y: clamp(r.y, -.45, -.02), z: clamp(r.z, -.45, -.05), n: r.n ?? 0 }; } catch {} return { y: -.20, z: -.20, n: 0 }; })();
  const mid = { x: 0, y: .05, z: .62, has: false }, st = [0, 1].map((i) => ({ i, up: 0, fresh: true, join: 0, was0: false, p: new Vector3(), q: new Quaternion(), a: new Float32Array(22), goal: new Vector3(), push: new Vector3(), elbow: new Vector3(), world: new Vector3(), vel: new Vector3(), was: new Vector3(), raw: new Vector3(), on: false, shown: 0 }));
  const arms = [0, 1].map(() => ({ w: 0, elbow: new Vector3(), hand: new Vector3() })), g = new Gestures((name, i, s) => { touch.gesture(name, i, s); events.emit('gesture', { name, hand: i, s }); });
  const api = ctx.track = { tracker: T, pose: makePose(), look, gestures: g, sounds, arms, hands: st, reach, source: null, view: null, get on() { return T.active || !!api.source; }, get awake() { return api.on && (api.pose.head.seen > 0 || api.pose.hands[0].seen > 0 || api.pose.hands[1].seen > 0); } };
  const touch = api.touch = new Touch(ctx, api); player.look = { yaw: 0, pitch: 0, roll: 0, x: 0, y: 0, z: 0 };
  let making = null; api.prepare = () => (making ??= (async () => { const v = await HandsView.create(ctx); scene.add(v.root); paint(v); api.view = v; await touch.create(v); for (const s of v.sides) s.g.visible = true; try { await ctx.pipeline?.scenePass.compileAsync(ctx.renderer); } catch (e) { console.warn('hands', e); } for (const s of v.sides) s.g.visible = false; return v; })().catch((e) => { making = null; throw e; }));
  const paint = (v = api.view) => { look.sens = settings.headLook; look.turning = settings.headTurn; look.flipX = settings.headFlipX; look.flipY = settings.headFlipY; T.mirrored(!!T.device && settings.mirrored.includes(T.device.id)); g.signals = settings.handSignals; T.soften(settings.handSmooth); if (!v) return; skinAt(settings.skin, v.skin.value); v.cloth.value.set(new Color(SLEEVES[settings.sleeve] ?? SLEEVES.linen)); };
  events.on('settings', () => paint()); paint();
  /** Opens the camera. Remembers the choice for next time. */
  api.start = async (id = settings.cameraId) => { api.prepare().catch((e) => console.error('hands', e)); const ok = await T.open(id); if (ok) { T.mirrored(settings.mirrored.includes(T.device.id)); set({ camera: true, cameraId: T.device.id }); look.center(); mid.has = false; } return ok; };
  api.stop = (forget = true) => { T.close(); if (forget) set({ camera: false }); };
  api.center = () => look.center(); T.listen((type, data) => { if (type === 'state') events.emit('track', { state: data, why: T.why }); });
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => T.pause(document.hidden));

  // ---- first thing in the frame, before the walker moves: where is the head
  player.sense = (dt) => { if (!api.on) { if (look.on.x > .001) look.update(dt, { seen: 0 }, player.look, rig, false); player.drift.lead = false; player.drift.gaze = 0; return; }
    if (api.source) api.source(api.pose); else api.pose = T.read(); const h = api.pose.head; look.update(dt, h, player.look, rig, rig.mode === 'gimbal'); player.drift.gaze = h.seen ? player.look.yaw : 0; player.drift.lead = Math.abs(look.steer) > .03; };

  function hand(dt, s, H, base) {
    s.on = H.seen > .5; s.up = clamp(s.up + (s.on ? dt / .26 : -dt / .42), 0, 1); s.shown = ease(s.up); const v = api.view; if (s.up <= 0) { s.fresh = true; s.vel.set(0, 0, 0); arms[s.i].w = 0; v.sides[s.i].g.visible = false; return; }
    const side = s.i ? 1 : -1; if (s.on) {
      // real metres from the head -> a place in the picture. Where you usually hold your hands becomes the lower middle of the view; from there it is one to one, a little more downwards, so a hand can reach things
      const x = H.x - mid.x, y = H.y - mid.y, z = H.z - mid.z; s.raw.set(x, y, z); const learn = 1 - Math.exp(-dt / (reach.n < 8 ? 2.5 : 70)); if (Math.abs(x) < .5) { reach.y += (clamp(y, -.45, -.02) - reach.y) * learn; reach.z += (clamp(z, -.45, -.05) - reach.z) * learn; reach.n += dt; }
      const dy = y - reach.y; s.goal.set(soft(x * 1.15, -.55, .55, .15), soft(-.125 + (dy > -.05 ? dy : -.05 + (dy + .05) * 1.55), -.62, .26, .10), soft(-.46 + (z - reach.z) * 1.05, -.72, -.32, .10));
      // the tracker already gives a smooth movement for this very moment ( motion.js ): nothing to add. Only a hand that comes back into the picture while its last image is still there glides over to the new place
      Q.set(H.q[0], H.q[1], H.q[2], H.q[3]); if (!s.was0 && !s.fresh) s.join = .4; s.join = Math.max(0, s.join - dt); const k = s.fresh || s.join <= 0 ? 1 : 1 - Math.exp(-dt * (9 + 50 * (1 - s.join / .4) ** 2)); s.p.lerp(s.goal, k); s.q.slerp(Q, k); for (let i = 0; i < 22; i++) s.a[i] += (H.a[i] - s.a[i]) * k; s.fresh = false; } s.was0 = s.on;
    // solid things: a hand lies on a wall or a trunk, it does not go in
    const C = ctx.colliders; V.copy(s.p).applyQuaternion(base.q).add(base.p); D.set(0, 0, 0); const px = V.x, py = V.y, pz = V.z; V.set(0, -.01, -.085).applyQuaternion(s.q).add(s.p).applyQuaternion(base.q).add(base.p); let hit = null; if (C && s.shown > .5) { const n = C.contacts(V.x, V.z, V.y - .05, V.y + .05, .05); for (let i = 0; i < n; i++) { const o = C.hits[i]; if (o.depth > 0 && o.depth < .6 && (!hit || o.depth > hit.depth)) hit = o; } if (hit) D.set(hit.nx * hit.depth, 0, hit.nz * hit.depth); const gy = ctx.field.height(V.x, V.z) + .035; if (V.y < gy) D.y = gy - V.y; D.applyQuaternion(Q.copy(base.q).invert()); }
    s.push.lerp(D, 1 - Math.exp(-dt * 30)); touch.solid(s, hit); void px; void py; void pz;
    V.copy(s.p).add(s.push); V.y -= (1 - s.shown) * .36; V.z += (1 - s.shown) * .10;
    // the elbow: shoulder, wrist and two bones. It hangs down and a little out
    S0.set(.19 * side, -.33, .08); D.copy(V).sub(S0); const d = D.length(), a = .30, b = .27; D.divideScalar(d || 1); if (d < a + b - .002) { const q = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - q * q)); POLE.set(.55 * side, -1, .25); POLE.addScaledVector(D, -POLE.dot(D)).normalize(); s.elbow.copy(S0).addScaledVector(D, q).addScaledVector(POLE, h).sub(V); } else s.elbow.copy(D).multiplyScalar(-b);
    const o = v.set(s.i, 1, V, s.q, s.a, s.elbow); s.world.copy(o.palm).applyMatrix4(v.root.matrixWorld); if (s.was.lengthSq() === 0 || s.world.distanceTo(s.was) > 1) s.vel.set(0, 0, 0); else s.vel.lerp(D.copy(s.world).sub(s.was).divideScalar(Math.max(dt, 1e-3)), 1 - Math.exp(-dt * 20)); s.was.copy(s.world);
    const A = arms[s.i]; A.w = s.shown; A.hand.copy(s.world); A.elbow.copy(V).add(s.elbow).applyMatrix4(v.root.matrixWorld);
  }
  const base = { p: new Vector3(), q: new Quaternion() }; let sway = 0, dip = 0, yaw = null, saveT = 0;
  return { name: 'track', api, update(dt) {
    const v = api.view; if (!v) return; const P = api.pose, live = api.on, o = rig.pose; if (!live && st[0].up <= 0 && st[1].up <= 0) { touch.update(dt, false); v.root.visible = false; return; } v.root.visible = true; if (!live) for (const h of P.hands) h.seen = 0;
    const H = P.head; if (H.seen) { const k = mid.has ? 1 - Math.exp(-dt / 1.1) : 1; mid.has = true; mid.x += (H.x - mid.x) * k; mid.y += (H.y - mid.y) * k; mid.z += (H.z - mid.z) * k; }
    // the hands belong to the body, not to the eyes: looking around leaves them where they are. They carry a little weight when you turn or step
    if (yaw === null) yaw = o.yaw; const turn = Math.atan2(Math.sin(o.yaw - yaw), Math.cos(o.yaw - yaw)); yaw = o.yaw; sway += (clamp(-turn / Math.max(dt, 1e-3) * .030, -.07, .07) - sway) * (1 - Math.exp(-dt * 9)); const step = player.gait.env.x * .0035 * Math.sin(player.gait.phase * 6.2832 + .9); dip += (step - dip) * (1 - Math.exp(-dt * 20));
    const R = v.root; R.position.set(o.x, o.y + player.eyeOffset + dip, o.z); R.rotation.set(o.pitch * .92, o.yaw + sway, o.roll * .5, 'YXZ'); R.updateMatrix(); R.updateMatrixWorld(true); base.p.copy(R.position); base.q.copy(R.quaternion);
    for (let i = 0; i < 2; i++) hand(dt, st[i], P.hands[i], base);
    for (let i = 0; i < 2; i++) { GH[i].on = st[i].on; GH[i].p.copy(st[i].raw); GH[i].q = st[i].q; GH[i].a = st[i].a; } g.update(dt, GH); touch.update(dt, true);
    if ((saveT += dt) > 20 && reach.n > 6) { saveT = 0; try { localStorage.setItem(KEY, JSON.stringify(reach)); } catch {} }
  } };
}
const GH = [0, 1].map(() => ({ on: false, p: new Vector3(), q: null, a: null }));

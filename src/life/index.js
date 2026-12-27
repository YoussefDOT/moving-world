// Everything that is alive, and the walker's own shadow when there is no src/people. Small numbers, real behaviour, never in your face.
//   ctx.life.start( id )        make a delight happen now: deer hare heron kingfisher fishrings geese swifts seeds bee butterfly fireflies lapleaf thread woodpecker
//   ctx.life.on( id, fn )       answer a delight that belongs to somebody else ( cloudshadow sunshower wisp gust: src/sky/weather.js ). fn( bearing ) -> false if it cannot happen now
//   ctx.weather                 rain and gust as they are now: birds stop singing and feeding, butterflies sit, bees go home
//   ctx.life.reading = true     while a text is on screen: nothing new starts
// Uses when present: ctx.player.shadowPose, ctx.modules.trees.perch, ctx.water.disturb, ctx.audio.oneShot, the lamp light of the places or ctx.lamps [ { x, y, z, lit } ] for moths. Events: wrap, flush.
// Check without a screen: node tools/life/sim.mjs. Pictures: tools/life/stage.js.
import { Group } from 'three/webgpu';
import { Flock, parse } from './herd.js'; import { Env, rnd, sign } from './env.js'; import { Quiet, EVENTS } from './quiet.js'; import { Walker } from './walker.js'; import { Deer } from './deer.js'; import { Hare, Hedgehog } from './small.js';
import { Finches, Swallows, RedKite, Geese, Gulls, Heron, Kingfisher, Ducks, HOMES } from './birds.js'; import { Butterflies, Bees, Dragonflies, Moths, Fireflies } from './insects.js'; import { Leaves, Seeds } from './drift.js'; import { Fish, Boats } from './stream.js'; import { PaperKites, Webs, Snail, Tracks, Thread } from './props.js'; import { Threads, calm } from './glow.js'; import { clamp } from './rig.js';
import { near } from './env.js'; import { lap } from './lap.js'; import { flags } from '../core/config.js';
const FILES = ['walker', 'deer', 'hare', 'hedgehog', 'songbird', 'swallow', 'swift', 'kite', 'goose', 'gull', 'heron', 'kingfisher', 'duck', 'hen', 'duckling', 'butterfly', 'dragonfly', 'bee', 'trout', 'boat', 'paperkite', 'leaf', 'snail'];
export async function create(ctx) {
  const D = Object.fromEntries(await Promise.all(FILES.map(async (n) => [n, parse(await ctx.assets.bin(`/world/life/${n}.bin`))]))), root = new Group(); root.name = 'life'; root.userData.mirror = true; ctx.scene.add(root);
  const env = new Env(ctx), flock = new Flock(ctx, root), H = (n, max, o) => flock.herd(n, D[n], max, o), feather = { fur: .10, furScale: 130, stretch: .5 }, bug = { thin: .9, wake: .05 };
  const A = {}, threads = new Threads(3600); root.add(threads.mesh);
  if (!ctx.people) A.walker = new Walker(ctx, H('walker', 1, { shadowOnly: true, mirror: true }), D.walker);   // with src/people your shadow wears your clothes
  A.deer = new Deer(env, H('deer', 4, { mirror: true, fur: .20, furScale: 85, stretch: .3 }), D.deer); A.hare = new Hare(env, H('hare', 1, { fur: .26, furScale: 170, wake: .34 }), D.hare); A.hedgehog = new Hedgehog(env, H('hedgehog', 1, { fur: .15, furScale: 300 }), D.hedgehog);
  A.finches = new Finches(env, H('songbird', 6, { ...feather, wake: .14 }), D.songbird); A.swallows = new Swallows(env, H('swallow', 7, { mirror: true, ...feather, wake: .2 }), D.swallow, 'swallow', 7); A.swifts = new Swallows(env, H('swift', 9, { mirror: true, ...feather, wake: .24 }), D.swift, 'swift', 9); A.kite = new RedKite(env, H('kite', 1, { mirror: true, ...feather, furScale: 30, thin: .6 }), D.kite);
  A.geese = new Geese(env, H('goose', 17, { ...feather, furScale: 30, cast: false }), D.goose); A.gulls = new Gulls(env, H('gull', 4, { mirror: true, ...feather, furScale: 40, thin: .6 }), D.gull); A.heron = new Heron(env, H('heron', 1, { mirror: true, ...feather, furScale: 30 }), D.heron); A.kingfisher = new Kingfisher(env, H('kingfisher', 1, { ...feather, wake: .2 }), D.kingfisher);
  A.ducks = new Ducks(env, { duck: H('duck', 1, { mirror: true, ...feather, furScale: 60 }), hen: H('hen', 3, { mirror: true, ...feather, furScale: 60 }), duckling: H('duckling', 6, { ...feather, mirror: true }) }, D);
  A.butterflies = new Butterflies(env, H('butterfly', 9, bug), D.butterfly); A.moths = new Moths(env, H('butterfly', 9, { ...bug, cast: false }), D.butterfly); A.bees = new Bees(env, H('bee', 6, { ...bug, cast: false }), D.bee); A.dragonflies = new Dragonflies(env, H('dragonfly', 5, { thin: .3, wake: .07 }), D.dragonfly); A.fireflies = new Fireflies(env, root);
  A.leaves = new Leaves(env, H('leaf', 84, { thin: .22, wake: .05 }), D.leaf); A.seeds = new Seeds(env, root); A.fish = new Fish(env, H('trout', 3), D.trout); A.boats = new Boats(env, H('boat', 9, { thin: .5 }), D.boat);
  A.paperkites = new PaperKites(env, H('paperkite', 5, { thin: .9, cast: false }), D.paperkite, threads); A.webs = new Webs(env, root, threads); A.snail = new Snail(env, H('snail', 1), D.snail); A.tracks = new Tracks(env, root); A.thread = new Thread(env, threads);
  flock.build(); env.wake = flock.wake;
  // ---- what Quiet may ask for
  const on = new Map([['deer', (b) => A.deer.start(b)], ['hare', (b) => A.hare.start(b)], ['fireflies', () => A.fireflies.start()], ['lapleaf', () => A.leaves.start()], ['butterfly', () => A.butterflies.start()], ['bee', () => A.bees.start()], ['seeds', (b) => A.seeds.start(b)], ['heron', (b) => A.heron.start(b)], ['kingfisher', (b) => A.kingfisher.start(b)], ['fishrings', (b) => A.fish.start(b)], ['geese', (b) => A.geese.start(b)], ['thread', (b) => A.thread.start(b)],
    ['swifts', () => { if (A.swifts.on) return false; const h = near(-1018, env.px), z = near(735, env.pz), home = env.dist(h, z) < 160, o = home ? { x: h, z } : env.at(sign() * .5, 55, { x: 0, z: 0 }); A.swifts.start(o.x, o.z, 34, 7, 26, 28); return A.swifts.on; }],
    ['woodpecker', (b) => { const o = env.at(b * 2, rnd(60, 110), { x: 0, z: 0 }); env.say('woodpecker', o.x, env.height(o.x, o.z) + 9, o.z, 1); return true; }]]);
  const quiet = new Quiet(EVENTS, on), Q = { biome: 'down', ember: false, speed: 0, seated: false, turnRate: 0, reading: false };
  // a startled bird that the sound engine heard is also seen
  ctx.events.on('flush', (e) => { if (!e || e.x === undefined) return; const b = A.finches.b.find((q) => !q.on); if (!b) return; const ex = e.x - lap.value.x, ez = e.z - lap.value.z; b.r.fresh = true; b.put(ex, e.y, ez, Math.atan2(e.vx, e.vz)); b.v = Math.hypot(e.vx, e.vz); b.g = .4; b.mode = 'out'; b.life = 9; b.goal = { x: ex + e.vx * 11, y: e.y + 9, z: ez + e.vz * 11 }; });
  const list = Object.entries(A), only = new URLSearchParams(globalThis.location?.search ?? '').get('life')?.split(','), run = list.filter(([k]) => !only || only.includes(k)); let homeT = 0;
  const api = ctx.life = { env, quiet, actors: A, on: (id, fn) => on.set(id, fn), start: (id, b = .5 * sign()) => on.get(id)?.(b), reading: false };
  let frames = 0; return { name: 'life', root, actors: A, api, flock, debug: { env, quiet, flock }, update(dt) {
    env.update(dt); Q.biome = env.top; Q.ember = env.ember; Q.speed = env.speed; Q.seated = env.seated; Q.turnRate = env.turn; Q.reading = env.reading = api.reading; if (!flags.freeze && !only) quiet.update(dt, Q);
    if ((homeT -= dt) < 0) { homeT = 3; if (!A.swallows.on) for (const [hx, hz] of HOMES) { const x = near(hx, env.px), z = near(hz, env.pz); if (env.dist(x, z) < 150) { A.swallows.start(x, z, 24, 1.6, 12); break; } } }
    calm.value += (clamp(1 - env.speed * 2.5 - env.turn * 5) - calm.value) * Math.min(1, dt * 12); threads.begin(); flock.wake.begin(); for (const [, a] of run) a.update(dt); threads.end(); flock.flush(); if (flock.prime && ++frames > 7) flock.prime = false;
  }, dispose() { root.removeFromParent(); } };
}

import { wrapD } from '../world/wrap.js';
// The walker: input -> body -> stride -> camera, once per frame, before anything else. Reports 04 and 11.
import { Body } from './body.js'; import { Gait } from './gait.js'; import { Rig, CAM } from './rig.js'; import { Input } from './input.js'; import { Seat } from './seat.js'; import { Drift, DRIFT } from './autowalk.js';
import { World } from './colliders.js'; import { MOVE } from './move.js'; import { Swim } from './swim.js'; import { createUse } from './use.js'; import { createDoors } from './doors.js'; import { Slide } from './slide.js'; import { Brush } from './brush.js'; import { ShadowPose } from './shadowpose.js';
const LAP = 4096, EDGE = 2048 + 64;
export async function create(ctx) {
  const { field, camera, events, u } = ctx, flow = { x: 0, z: 0 };
  const world = ctx.colliders ?? (ctx.colliders = new World({ height: (x, z) => field.height(x, z), water: (x, z) => field.water(x, z)?.y ?? -Infinity, material: (x, z) => field.surface(x, z), flow: (x, z) => { const w = field.water(x, z); flow.x = w?.vx || 0; flow.z = w?.vz || 0; return flow; } }));
  if (field.world) world.addWorld(field.world);
  const body = new Body(world), gait = new Gait(), rig = new Rig(), input = new Input(ctx.canvas), cmd = {}, wish = { x: 0, z: 0 }, ctl = { look: { x: 0, y: 0, z: -1 }, up: false, down: false };
  const swim = new Swim(body, world, world.flow); body.swim = swim; const slide = body.slide = new Slide(body);
  const spot = { bench: false, id: 'ground' }, seat = new Seat(body, rig, (e) => { if (e === 'sit-ground' || e === 'sit-bench') { spot.bench = e === 'sit-bench'; spot.id = seat.spot.ref?.id ?? 'ground'; events.emit('sit', spot); } else if (e === 'rise') events.emit('stand', body.p); else if (e === 'stood') events.emit('stood', body.p); });
  const drift = new Drift(world, field, body, rig), jump = { dx: 0, dz: 0 };
  const due = { x: 0, z: 0, y: undefined, yaw: 0, off: 0, t: 0, first: false, at: { x: 0, z: 0 } };
  function place(x, z, yaw = 0, pitch = 0, y) { seat.state = 'none'; seat.live = null; body.frozen = false; body.place(x, z, y); due.x = x; due.z = z; due.y = y; due.yaw = yaw; due.at.x = body.p.x; due.at.z = body.p.z; due.off = y === undefined ? 0 : Math.hypot(body.p.x - x, body.p.z - z) + Math.abs(body.p.y - y); due.t = 1.5; rig.reset(); rig.yawT = yaw; rig.yaw.set(yaw); rig.pitchT = pitch; rig.pitch.set(pitch); gait.env.set(0); gait.moving = gait.stopping = false; if (drift.on) { drift.on = false; drift.on = true; } }
  // guide: { step( dt, looked ) -> { x, z, speed } or null, stop() }: walking beside somebody ( src/net/moments.js )
  // swim: water parts read .active .sigma .phase .under .events. sitOn( seat ) for swings and boats. ride: same thing, the seat keeps moving when seat.live is true
  const player = { body, gait, rig, input, seat, drift, world, swim, place, pos: body.p, yaw: 0, speed: 0, submerged: 0, seated: false, swimming: false, eyeOffset: 0, slide, sitOn(s) { if (seat.active) seat.rise(); else seat.sit(s); }, shadowPose: new ShadowPose() };
  ctx.player = player; const s = ctx.spawn; place(s.x, s.z, s.yaw, s.pitch, s.y); due.first = true; due.t = 1e3;
  const use = player.use = createUse(ctx, player), doors = createDoors(ctx, player), brush = player.brush = new Brush(ctx, player); player.doors = doors.list; ctx.usable = () => use.usable();
  // events are shared objects: read them at once, do not keep them
  const stepEv = { foot: 0, power: 0, kind: 'step', surface: 'grass', depth: 0, x: 0, y: 0, z: 0 }, landEv = { speed: 0, drop: 0, surface: 'grass', depth: 0 }, slideEv = { speed: 0, surface: 'grass' }, climbEv = { height: 0 }; let slideT = 0, climbing = false;
  function lap() { // the world is a loop: past the seam, step back by one lap. Everything that stores a place moves with us
    const p = body.p, dx = p.x > EDGE ? -LAP : p.x < -EDGE ? LAP : 0, dz = p.z > EDGE ? -LAP : p.z < -EDGE ? LAP : 0; if (!dx && !dz) return; body.shift(dx, dz); seat.shift(dx, dz);
    for (const v of [u.eye.value, u.eyePrev.value, u.walker.value, u.walkerPrev.value]) { v.x += dx; v.z += dz; } camera.position.x += dx; camera.position.z += dz; jump.dx = dx; jump.dz = dz; events.emit('wrap', jump);
  }
  return { name: 'player', player, drift,   // drift: the game loop asks it whether the walker is on auto-walk
    // Called first in the frame, before anything reads the camera.
    step(dt) {
      player.sense?.(dt);   // camera play: where the head is right now ( src/track )
      // Houses, stairs and boulders may be built after somebody was put on them: for the first moments keep looking for the floor that was meant
      if (due.t > 0) { due.t -= dt; const moved = Math.hypot(wrapD(body.p.x - due.at.x), wrapD(body.p.z - due.at.z)) > .3 || Math.abs(rig.yawT - due.yaw) > .2 || cmd.f || cmd.r || seat.active || body.swimming; if (moved) due.t = 0; else if (due.first || due.y !== undefined && Math.abs(body.p.y - due.y) > .35) { const f = due.first || world.stand(due.x, due.z, due.y); if (due.first || f && Math.hypot(f.x - due.x, f.z - due.z) + Math.abs(f.y - due.y) < due.off - .2) { const t = due.first ? 1.5 : due.t; due.first = false; place(due.x, due.z, due.yaw, rig.pitchT, due.y); due.t = t; } } }
      lap(); const p = body.p; input.sample(dt, rig.pose.fov, cmd); rig.addLook(cmd.yaw, cmd.pitch); const keys = Math.abs(cmd.f) > .3 || Math.abs(cmd.r) > .3 || cmd.jump;
      if (!keys) seat.held = false; if (cmd.use && !slide.on) use.act(); else if (seat.state === 'seated' && keys && !seat.held) seat.rise(); const halt = use.wait(dt, cmd.jump || cmd.slid);
      // Q: a quick sit, and on a slope a slide for as long as it is held. From a seat on the ground: on down the slope, or up
      slide.held = cmd.slide; if (cmd.slid) { if (seat.state === 'seated') { if (seat.ground && !seat.live && seat.kind !== 'edge' && slide.goes(world.support(body.p.x, body.p.z, body.p.y + .5, world.pr))) { seat.free(); slide.press(true); } else seat.rise(); } else if (!seat.active) slide.press(); }
      seat.update(dt, cmd.looked, keys);
      const y = rig.yaw.x, sy = Math.sin(y), cy = Math.cos(y); if (drift.on && (cmd.f || cmd.r || seat.active)) drift.on = false;
      if (player.guide && (cmd.f || cmd.r || cmd.jump || seat.active || slide.on || body.swimming)) player.guide.stop(); const led = player.guide?.step(dt, cmd.looked), auto = led ?? drift.update(dt, body, rig, cmd.looked); body.calm = !!auto; if (auto && slide.on) wish.x = wish.z = 0; else if (auto) { wish.x = auto.x; wish.z = auto.z; } else { wish.x = -sy * cmd.f + cy * cmd.r; wish.z = -cy * cmd.f - sy * cmd.r; } if (halt) wish.x = wish.z = 0;
      const q = Math.cos(rig.pitchT); ctl.look.x = -Math.sin(rig.yawT) * q; ctl.look.y = Math.sin(rig.pitchT); ctl.look.z = -Math.cos(rig.yawT) * q; ctl.up = cmd.up; ctl.down = cmd.down;
      body.lag = rig.lag; body.update(dt, wish, led ? led.speed : auto ? DRIFT.speed : cmd.gait, cmd.jump, ctl); if (slide.rest) { slide.stop(); if (body.depth < .22 && body.slope < 42) seat.settle(); } gait.update(dt, body); const g = body.ground;
      if (slide.on && slide.v > 1.5 && seat.quiet > .5) { const e = Math.atan2(-body.v.x, -body.v.z) - rig.yawT, d = Math.atan2(Math.sin(e), Math.cos(e)), k = 1.2 * dt; if (Math.abs(d) < 1.9) rig.yawT += Math.max(-k, Math.min(k, d * (1 - Math.exp(-1.8 * dt)))); }   // the view comes round to where one is going, unless the hand looks elsewhere
      if (slide.bump > 1.5) { landEv.speed = slide.bump * .6; landEv.drop = 0; landEv.surface = g.surface; landEv.depth = body.depth; events.emit('land', landEv); }
      for (const e of gait.events) { stepEv.foot = e.foot; stepEv.power = e.power; stepEv.kind = e.kind; stepEv.surface = g.surface; stepEv.depth = body.depth; stepEv.x = p.x; stepEv.y = p.y; stepEv.z = p.z; events.emit('step', stepEv); }
      if (body.landed > .8) { landEv.speed = body.landed; landEv.drop = body.drop; landEv.surface = g.surface; landEv.depth = body.depth; events.emit('land', landEv); }
      if (body.sliding && (slideT -= dt) < 0) { slideT = slide.on ? .15 : .35; slideEv.speed = body.slideV; slideEv.surface = g.surface; events.emit('slide', slideEv); } if (body.slipped) { slideEv.speed = .8; slideEv.surface = g.surface; events.emit('slide', slideEv); }
      if (body.act.on !== climbing) { climbing = body.act.on; if (climbing && !body.act.out) { climbEv.height = body.act.rise; events.emit('mantle', climbEv); } }
      const o = rig.update(dt, body, gait);
      camera.position.set(o.x, o.y + player.eyeOffset, o.z); camera.rotation.set(o.pitch, o.yaw, o.roll); const K = player.look; if (K && (K.yaw || K.pitch || K.x || K.y || K.z)) { const s = Math.sin(o.yaw), c = Math.cos(o.yaw); camera.position.x += c * K.x + s * K.z; camera.position.z += c * K.z - s * K.x; camera.position.y += K.y; camera.rotation.set(Math.max(-1.5, Math.min(1.5, o.pitch + K.pitch)), o.yaw + K.yaw, o.roll + K.roll); } if (Math.abs(camera.fov - o.fov) > 1e-3) { camera.fov = o.fov; camera.updateProjectionMatrix(); }
      player.yaw = o.yaw; player.speed = body.gspeed; player.seated = seat.active; player.sliding = slide.on; player.swimming = body.swimming; if (!ctx.water) player.submerged = body.swimming && swim.eyeOver < 0 ? 1 : 0;
      u.walkerPrev.value.copy(u.walker.value); u.walker.value.set(p.x, p.y, p.z, body.gspeed);
      world.focus(p.x, p.z); doors.update(dt); brush.update(dt); player.shadowPose.update(dt, body, gait, rig, seat.active);
    }, update() {} };
}
void CAM; void MOVE;

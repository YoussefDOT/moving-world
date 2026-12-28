// actor.js - a scripted traveller made of the real player code ( Body, Gait, Rig, Seat ), read out as a subject of docs/MULTIPLAYER.md. Used by the node checks and by dev/people.js.
import { Body } from '../../src/player/body.js'; import { Gait } from '../../src/player/gait.js'; import { Rig } from '../../src/player/rig.js'; import { Seat } from '../../src/player/seat.js'; import { ShadowPose } from '../../src/player/shadowpose.js'; import { MOVE } from '../../src/player/move.js'; import { Slide } from '../../src/player/slide.js';
export class Actor {
  constructor(world, id = 'a', look = { outfit: 0, colors: null, skin: .3 }, rnd = Math.random) { this.body = new Body(world); this.body.slide = new Slide(this.body); this.gait = new Gait(rnd); this.rig = new Rig(rnd); this.seat = new Seat(this.body, this.rig); this.X = new ShadowPose(); this.wish = { x: 0, z: 0 }; this.go = 0; this.pace = 1; this.fake = null; this.eye = 1.68; this.prev = null;
    const g = this.gait; this.subject = { id, name: id, self: false, look, p: { x: 0, y: 0, z: 0 }, v: { x: 0, z: 0 }, vy: 0, speed: 0, yaw: 0, pitch: 0, eye: 1.68, state: 'walk', bench: false, climb: 0, depth: 0, gait: { moving: false, step: 0, phase: 0, short: 1, contact: (r) => g.contact(r) }, act: { id: '', t: 0, x: 0, y: 0, z: 0, power: 0, end: 9 }, hold: '', loud: 0, talk: 0, away: false, jumped: false }; }
  place(x, z, yaw = 0, y) { this.body.place(x, z, y); this.rig.reset(); this.rig.yawT = yaw; this.rig.yaw.set(yaw); this.rig.pitchT = 0; this.rig.pitch.set(0); this.gait.env.set(0); this.gait.moving = this.gait.stopping = false; this.prev = null; this.cut = true; return this; }
  // walk along a heading ( camera yaw ) at a speed in m/s, 0 = stop
  walk(speed, yaw = this.rig.yawT) { this.go = speed; this.way = yaw; }
  act(id, x = 0, y = 0, z = 0, end = 9) { Object.assign(this.subject.act, { id, t: 0, x, y, z, end }); }
  jump() { this.hop = true; }
  // the slide key: down, up
  slide(on) { const s = this.body.slide; s.held = on; if (on) s.press(); }
  update(dt) {
    const { body: b, gait: g, rig: r, seat, subject: s, wish: w } = this; w.x = this.go ? -Math.sin(this.way) : 0; w.z = this.go ? -Math.cos(this.way) : 0; seat.update(dt); b.update(dt, w, this.go || MOVE.walk, !!this.hop); this.hop = false; if (b.slide.rest) { b.slide.stop(); seat.settle(); } g.update(dt, b); const o = r.update(dt, b, g), X = this.X.update(dt, b, g, r, seat.active), k = 1 - Math.exp(-14 * dt), q = this.prev;
    if (q) { s.v.x += ((b.p.x - q.x) / dt - s.v.x) * k; s.v.z += ((b.p.z - q.z) / dt - s.v.z) * k; s.vy += ((b.p.y - q.y) / dt - s.vy) * k; } else s.v.x = s.v.z = s.vy = 0; this.prev = { x: b.p.x, y: b.p.y, z: b.p.z }; s.jumped = !!this.cut; this.cut = false;
    s.p.x = b.p.x; s.p.y = b.p.y; s.p.z = b.p.z; s.speed = b.gspeed; s.yaw = r.yaw.x; s.pitch = r.pitch.x; this.eye += (Math.max(.1, o.y - b.p.y) - this.eye) * k; if (s.jumped) this.eye = o.y - b.p.y; s.eye = this.eye; s.state = X.state; s.bench = seat.active && ['bench', 'top', 'edge'].includes(seat.kind); s.climb = b.act.on ? b.act.k : 0; s.depth = b.depth; s.gait.moving = g.moving; s.gait.step = g.step; s.gait.phase = g.phase; s.gait.short = g.short;
    const a = s.act; if (a.id) { a.t += dt; if (a.t > a.end) a.id = ''; } if (this.fake) this.fake(s, dt); return s;
  }
}

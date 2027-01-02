// others.js - what the feet, clothes and hands of other people sound like, where they are. Same recipes as your own body, but placed: distance, direction, walls, hills, room and water as for nature.
//   events in ( docs/MULTIPLAYER.md ): other-step, other-land, other-splash, other-sound.   play( name, x, y, z, gain, opts ) is behind the shared moments of ctx.audio.oneShot too
// They speak through sixteen voices of their own ( engine.js, hire ). When all are busy the quietest far one makes room, so a crowd gets denser but never louder than the mixer allows.
import { near, len } from './engine.js'; import { SOUNDS } from './catalog.js'; import { makeWay } from './paths.js';
const { min, max, log10, random } = Math, clamp = (x, a, b) => min(b, max(a, x)), db = x => 20 * log10(max(x, 1e-5)), LOST = -62;
// sounds that belong to a body have no distance of their own: [ LUFS, at how many metres ]. A little under what you hear of yourself
const BODY = { plunge: [-20, 3], splashSmall: [-26, 2.5], stroke: [-29, 2.5], tread: [-33, 2], surface: [-27, 2], landSoft: [-28, 2], cloth: [-41, 1.5], packCreak: [-43, 1.5], runoff: [-34, 2] };
// sizes in three steps, so that few takes serve every stone
const STEP = [0, 1, 2].map(q => ({ size: q / 2, tag: 's' + q })), sized = s => STEP[clamp(Math.round(s * 2), 0, 2)] ?? STEP[1];
export class Others {
  // ground( name, x, z, depth ) -> step recipe
  constructor(engine, paths, ground) { this.e = engine; this.paths = paths; this.ground = ground; this.way = makeWay(); this.last = new Map(); this.count = 0; this.skipped = 0; this.late = []; this.warmed = false; }
  // bake what friends will need before they need it
  warm() { if (this.warmed) return; this.warmed = true; for (const n in SOUNDS) if (SOUNDS[n].shared) this.e.warm(n, 8); for (const q of [0, 1, 2]) this.e.warm('stoneSkip', 8, sized(q / 2)); }
  // a sound asked for before it was baked comes a moment later instead of not at all
  tick(dt) { for (let i = this.late.length - 1; i >= 0; i--) { const l = this.late[i]; if ((l.wait -= dt) < 0 || this.play(l.name, l.x, l.y, l.z, l.gain, l.o, true)) this.late.splice(i, 1); } }
  // how loud it arrives, before asking what is in between. Most of a crowd is out of earshot and costs nothing more than this
  reach(x, y, z, lufs, ref) { const L = this.e.L; this.d = len(near(x, L.x) - L.x, y - L.y, near(z, L.z) - L.z); return lufs + 20 * log10(ref / max(this.d, ref)); }
  send(b, x, y, z, lufs, ref, gain, wet, rate = 1, delay = 0) {
    const E = this.e, L = E.L, l = this.reach(x, y, z, lufs + db(gain), ref), d = this.d; if (!b || l < LOST) { this.skipped++; return 0; } const sx = near(x, L.x), sz = near(z, L.z), w = this.paths.between(L.x, L.y, L.z, sx, y, sz, this.way); if (l + w.db < LOST) { this.skipped++; return 0; }
    let ax = sx, ay = y, az = sz; if (w.k > .05) { const gx = w.x - L.x, gy = w.y - L.y, gz = w.z - L.z, g = d / (len(gx, gy, gz) || 1); ax += (L.x + gx * g - sx) * w.k; ay += (L.y + gy * g - y) * w.k; az += (L.z + gz * g - sz) * w.k; }                       // through the door: from there, but from as far
    E.hire(); const n = E.shot({ x: ax, y: ay, z: az, ref, p: 1, lufs, gain, db: w.db, lp: w.lp, wet, bus: 'inside', model: 'HRTF', occlude: false, crew: 1, at: l + w.db, rate, delay: delay + (d > 60 ? d / 343 : 0) }, b); if (n) this.count++; return n; }
  play(name, x, y, z, gain = 1, o = {}, again = false) { const S = SOUNDS[name], { lufs, ref, rate, delay, wet } = o, opts = o.opts ?? (o.size !== undefined ? sized(o.size) : S?.opts); if (!S || S.fn === 'phrase' || !this.e.running) return 0; const B = S.near ? BODY[name] ?? [S.lufs - 4, 2] : null, l = lufs ?? B?.[0] ?? S.lufs, r = ref ?? B?.[1] ?? S.ref ?? 2; if (this.reach(x, y, z, l + db(gain), r) < LOST) { this.skipped++; return 0; }
    const b = this.e.variant(name, S, opts, 1); if (!b) { if (!again && this.late.length < 12) this.late.push({ name, x, y, z, gain, o, wait: .5 }); return 0; }
    return this.send(b, x, y, z, l, r, gain, wet ?? S.wet ?? .3, rate ?? .95 + .1 * random(), delay); }
  step(e) { const E = this.e; if (!E.running || !e || !(Math.abs(e.x) < 1e7)) return; const v = e.speed ?? 1.5, depth = e.depth ?? 0, y = e.y ?? 0, foot = `${e.id}:${e.foot}`, t = E.ctx.currentTime; if (t - (this.last.get(foot) ?? -9) < .14) return; if (this.last.size > 64) this.last.clear(); this.last.set(foot, t);           // one contact is one step, however often it is told
    const l = -30.5 + clamp(12 * log10(max(v, .5) / 2.4), -6, 4.5) + 4 * (clamp(e.power ?? .6, 0, 1.2) - .6) + 2 * (random() - .5); if (this.reach(e.x, y, e.z, l, 2) < LOST) { this.skipped++; return; } const r = random();
    if (depth > .72 + r * .2) this.play('wadeWaist', e.x, y + depth, e.z, clamp(.45 + v * .5, .4, 1.2)); else if (depth > .22 + r * .14) this.play('wadeKnee', e.x, y + depth, e.z, clamp(.5 + v * .4, .4, 1.3));
    else this.send(E.stepTake(depth > .06 ? 'shallows' : this.ground(e.surface, e.x, e.z, depth), v > 3.4 ? 1 : v < 1.2 ? 2 : 0, .25), e.x, y + .05, e.z, l, 2, 1, .3, .95 + .1 * r);
    let busy = 0; for (const q of E.voices) if (q.crew && q.shot) busy++; if (this.d < 7 && r < .65 && busy < 10) this.play('cloth', e.x, y + .8, e.z, clamp(.5 + v * .3, .6, 1.7), { delay: .07 + r * .06 }); }                                              // long robes: heard a little more than a jacket
  land(e) { if (!this.e.running || !e) return; const v = e.speed ?? 2.5, depth = e.depth ?? 0, y = e.y ?? 0; if (depth > .5) return this.splash({ ...e, kind: 'plunge' }); const g = depth > .06 ? 'shallows' : this.ground(e.surface, e.x, e.z, depth), l = clamp(-32 + 14 * log10(max(v, .8)), -33, -20);
    this.send(this.e.stepTake(g, 1, .5), e.x, y + .05, e.z, l, 2, 1, .3); this.send(this.e.stepTake(g, 1, .5), e.x, y + .05, e.z, l - 1.5, 2, 1, .3, 1, .014 + random() * .012); if (depth > .06) this.play('splashSmall', e.x, y + depth, e.z, clamp(v / 4, .3, 1.4)); if (v > 2.2) this.play('landSoft', e.x, y + .3, e.z, clamp((v - 1.4) / 4, .12, 1.7)); }
  splash(e) { if (!this.e.running || !e) return; const k = e.kind ?? 'plunge', v = e.speed ?? 3, y = e.y ?? 0; if (k === 'step' || k === 'submerge') return; if (k === 'stroke' || k === 'tread') return this.play(k, e.x, y, e.z, .55 + .5 * clamp(v, 0, 1)); if (k === 'surface') return this.play('surface', e.x, y, e.z, .8);
    if (k === 'climb' || k === 'out') { this.play('runoff', e.x, y + .6, e.z, 1); return this.play('surface', e.x, y, e.z, .5); } const s = clamp((v - 1) / 7.5, .05, 1); if (s < .16) return this.play('splashSmall', e.x, y, e.z, .5 + s * 2.5); return this.play('plunge', e.x, y, e.z, .35 + s * .85, { opts: { size: s > .7 ? .9 : .4, tag: s > .7 ? 'big' : 'mid' } }); }
}

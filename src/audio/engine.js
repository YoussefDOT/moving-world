// engine.js - the mixer: voices, distance, occlusion, reverb, water over the ears, loudness. Knows nothing about biomes.
//
//   loop / one-shot -> lowpass (air, hills, behind you) -+-> gain -> HRTF panner or stereo panner -> bus.{water|tree|fauna|inside}
//                                                        +-> send (~ sqrt(gain)) -----------------> wetIn
//   head-locked bed (one mono loop, two playheads) -> per-ear gain -> lowpass -> gain -----------> bus.bed
//   body sounds (steps, cloth, water) -> gain -> stereo panner ----------------------------------> bus.foot
//   bed, water, tree, fauna -> shelter lowpass + gain (indoors) -> world;   inside, foot -> world
//   wetIn -> convolver A / B (crossfaded by space) -> world -> 32 Hz highpass -> dive lowpass x2 (head under water) -+
//   falls and rivers also leak through on their own (1.2 kHz lowpass): under water they are the only far thing left
//   other people: their steps -> bus.inside through voices of their own ( crew 1 ), what they say ( voice.js ) -> vox and voxWet, past the nature fader: nature can bow and fall silent, a friend does not
//   underwater bed -> under ------------------------------------------------------------------------------------------+-> voice EQ -> master -> limiter -> trim
import { SOUNDS, LOOPS } from './catalog.js'; import { InlineBaker } from './baker.js';
export const SR = 48000, WORLD = 4096;
const { max, min, sqrt, log10, abs } = Math, clamp = (x, a, b) => min(b, max(a, x)), g10 = x => 10 ** (x / 20), rnd = (a, b) => a + Math.random() * (b - a), QUIET = 1e-5;
export const near = (p, q, S = WORLD) => p + S * Math.round((q - p) / S);                           // image of p closest to q on the torus
export const len = (x, y, z = 0) => sqrt(x * x + y * y + z * z);                                     // Math.hypot makes an array at every call: not in anything that runs per frame
export const airLP = d => clamp(4300 * (max(d, 1) * 1.5 / 100) ** -.6, 650, 20000);              // Hz, ISO 9613-1 fit, distance exaggerated x1.5
// extra metres of path over the worst terrain bump between two points, 0 = line of sight
export function ridge(ax, ay, az, bx, by, bz, heightAt) { const D = len(bx - ax, by - ay, bz - az) || 1; let best = 0;
  for (let k = 1; k < 12; k++) { const t = k / 12, h = heightAt(ax + (bx - ax) * t, az + (bz - az) * t) + .3 - (ay + (by - ay) * t); if (h > 0) best = max(best, len(D * t, h) + len(D * (1 - t), h) - D); }
  return best; }
// Loudness of leaves and grass against wind speed, 0 dB at 3 m/s, the ordinary wind of this world. The measured law (20 chi log10 U) below that, 60 % of it above:
// a true storm law would bury everything else, and no camera microphone keeps up with it either.
export const windDb = (chi, U) => { const x = 20 * chi * log10(max(U, .3) / 3); return x < 0 ? max(-13, x) : min(7, x * .55); };
export const maekawa = delta => delta <= 0 ? 0 : min(20, 10 * log10(3 + 20 * 2 * delta * 500 / 343));   // dB at 500 Hz

const GAITS = [{ pace: 1.15, weight: .88 }, { pace: 1.65, weight: 1.2 }, { pace: .92, weight: .75 }];          // walk, run, stroll
export class NatureAudio {
  // world: { heightAt(x, z), wind(x, z, t, out) -> out {u, dx, dz} }
  constructor(world, { baker = new InlineBaker(), size = WORLD, hrtf = 10, pan = 16 } = {}) {
    this.w = world; this.baker = baker; this.S = size; this.nH = hrtf; this.nP = pan; this.ctx = null; this.running = false; this.company = null; this.duck = 0; this.buf = new Map(); this.voices = []; this.emitters = []; this.beds = []; this.cand = [];
    this.L = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, ux: 0, uy: 1, uz: 0, rx: 1, ry: 0, rz: 0, vx: 0, vy: 0, vz: 0 }; this.W = { u: 0, dx: 1, dz: 0 };
    this.vol = 1; this.muted = false; this.fadeIn = true; this.wetK = .3; this.space = null; this.wantSpace = null; this.dive = 0; this.shelter = 0; this.frame = 0; this.tLoops = 9; this.nearN = 0; this.keepAlive = false; this.speakers = false; this.narrating = false; this.stats = { shots: 0, dropped: 0, loops: 0, near: 0 }; this.lastVar = new Map(); this.usedAt = new Map(); this.tTrim = 0; this.failed = new Set();
  }
  // ---------------------------------------------------------------- samples
  toBuffer(ch) { const n = ch[0].length, b = this.ctx ? this.ctx.createBuffer(ch.length, n, SR) : new AudioBuffer({ length: n, numberOfChannels: ch.length, sampleRate: SR }); for (let i = 0; i < ch.length; i++) b.copyToChannel(ch[i], i); return b; }
  // a finished buffer or null. Samples baked before the context existed are wrapped here, on first use.
  peek(key) { let b = this.buf.get(key); if (!b || b.then) return null; if (Array.isArray(b)) this.buf.set(key, b = this.toBuffer(b)); return b; }
  // returns the buffer if it is ready, otherwise asks for it and returns null
  get(key, prio, fn, ...args) { if (this.buf.has(key)) return this.peek(key); if (this.failed.has(key)) return null; this.load(key, prio, fn, ...args); return null; }
  load(key, prio, fn, ...args) { const have = this.buf.get(key); if (have) return have.then ? have : Promise.resolve(have);
    const p = this.baker.ask(fn, args, prio).then(ch => { const b = this.ctx || globalThis.AudioBuffer ? this.toBuffer(ch) : ch; this.buf.set(key, b); return b; }, e => { this.buf.delete(key); this.failed.add(key); console.warn('[audio]', e.message); return null; }); this.buf.set(key, p); return p; }
  fresh(prio, fn, ...args) { return this.baker.ask(fn, args, prio).then(ch => this.toBuffer(ch), e => { console.warn('[audio]', e.message); return null; }); }
  bedBuffer(name, prio = 4) { return this.get('bed:' + name, prio, 'bed', name, 1); }

  // ---------------------------------------------------------------- graph
  start(context) {
    if (this.ctx) { this.resume(); return this.ctx; }
    const c = this.ctx = context ?? new AudioContext({ sampleRate: SR, latencyHint: 'balanced' }), G = v => { const g = c.createGain(); g.gain.value = v; return g; }, F = (type, f, Q, gain = 0) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Q; b.gain.value = gain; b.frequency.automationRate = 'k-rate'; return b; };
    const L = c.listener; for (const k of ['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ']) if (L[k]) L[k].automationRate = 'k-rate';   // the listener itself never moves: directions are turned into head space here. k-rate keeps Chrome's panners off their sample-accurate path (10x cheaper)
    this.bus = { bed: G(1), water: G(1), tree: G(1), fauna: G(1), inside: G(1), foot: G(1) }; this.world = G(1.15); this.wetIn = G(1);
    this.shLP = F('lowpass', 20000, .5); this.shG = G(1); for (const k of ['bed', 'water', 'tree', 'fauna']) this.bus[k].connect(this.shLP); this.duckG = G(1); this.shLP.connect(this.shG); this.shG.connect(this.duckG); this.duckG.connect(this.world); this.vox = G(1.15); this.voxWet = G(1); this.voxWet.connect(this.wetIn); this.bus.inside.connect(this.world); this.bus.foot.connect(this.world);
    this.rev = [0, 1].map(() => { const v = c.createConvolver(), g = G(0); v.normalize = false; this.wetIn.connect(v); v.connect(g); g.connect(this.world); return { v, g, free: 0 }; }); this.ri = 0;
    const hp = F('highpass', 32, .7); this.d1 = F('lowpass', 20000, .6); this.d2 = F('lowpass', 20000, .7); this.dG = G(1); this.under = G(0); this.leakLP = F('lowpass', 1200, .5); this.leak = G(0); this.bus.water.connect(this.leakLP); this.leakLP.connect(this.leak); this.eq = F('peaking', 2500, .6, 0); this.master = G(0);
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -3; lim.ratio.value = 20; lim.knee.value = 0; lim.attack.value = .002; lim.release.value = .12; const trim = G(.821);     // Chrome adds +1.71 dB of hidden make-up gain at these settings, measured
    this.world.connect(hp); this.vox.connect(hp); hp.connect(this.d1); this.d1.connect(this.d2); this.d2.connect(this.dG); this.dG.connect(this.eq); this.under.connect(this.eq); this.leak.connect(this.eq); this.eq.connect(this.master); this.master.connect(lim); lim.connect(trim); trim.connect(c.destination); this.out = trim;
    for (let i = 0; i < this.nH; i++) this.voices.push(this.voice('HRTF', i)); for (let i = 0; i < this.nP; i++) this.voices.push(this.voice('pan', this.nH + i));
    this.applyVolume(1.2); this.applyNarration(); if (c.state === 'running') this.running = true;
    if (c.addEventListener && !context) { c.addEventListener('statechange', () => { this.running = c.state === 'running'; if (c.state === 'interrupted' || (c.state === 'suspended' && !this.sleeping && !document.hidden)) c.resume().catch(() => {}); });
      this.onVis = () => { clearTimeout(this.sus); if (document.hidden && !this.keepAlive && this.company?.()) { this.aside = true; this.world.gain.setTargetAtTime(0, c.currentTime, .25); if (this.sleeping) { this.sleeping = false; c.resume().catch(() => {}); this.applyVolume(.3); } } else if (document.hidden && !this.keepAlive) { this.sleeping = true; this.master.gain.setTargetAtTime(0, c.currentTime, .15); this.sus = setTimeout(() => c.suspend(), 1200); } else { this.sleeping = false; if (this.aside) { this.aside = false; this.world.gain.setTargetAtTime(1.15, c.currentTime, .5); } c.resume().catch(() => {}); this.applyVolume(.5); } }; document.addEventListener('visibilitychange', this.onVis); }
    return c;
  }
  resume() { if (!this.ctx) return; if (this.ctx.state !== 'running') this.ctx.resume?.().catch(() => {}); }
  // a few voices that only other people use, so that twelve walkers never take the birds away and a loud wood never swallows a friend's steps
  hire(n = 16) { if (!this.ctx || this.crewed) return; this.crewed = true; const from = this.voices.length; for (let i = 0; i < n; i++) { const v = this.voice(this.speakers ? 'pan' : 'HRTF', from + i); v.crew = 1; this.voices.push(v); } }
  voice(kind, i) { const c = this.ctx, lp = c.createBiquadFilter(), g = c.createGain(), s = c.createGain(); lp.type = 'lowpass'; lp.frequency.value = 20000; lp.Q.value = .5; lp.frequency.automationRate = 'k-rate'; g.gain.value = 0; s.gain.value = 0; let p;
    if (kind === 'HRTF') { p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.rolloffFactor = 0; for (const k of ['positionX', 'positionY', 'positionZ', 'orientationX', 'orientationY', 'orientationZ']) p[k].automationRate = 'k-rate'; } else p = c.createStereoPanner();
    lp.connect(g); g.connect(p); lp.connect(s); s.connect(this.wetIn); return { i, kind, lp, g, p, s, bus: null, src: null, em: null, shot: null, until: 0, born: 0, occ: 0, level: -99, px: 9, py: 9, pz: 9, lg: -1, ls: -1, lf: -1, crew: 0 }; }
  route(v, bus) { if (v.bus !== bus) { v.p.disconnect(); v.p.connect(this.bus[bus] ?? this.bus.fauna); v.bus = bus; } }
  // a silent voice of the wanted kind, else any silent one, else (one-shots only) the quietest shot is cut short
  free(kind, steal, crew = 0) { const t = this.ctx.currentTime; let any = null, weak = null; for (const v of this.voices) { if (v.crew !== crew) continue; if (!v.em && !v.shot && v.until <= t) { if (v.kind === kind) return v; any ??= v; } else if (v.shot && (!weak || v.level < weak.level)) weak = v; }
    if (any) return any; if (steal !== undefined && weak && weak.level < steal - 6) { this.release(weak, .05); this.stats.dropped++; } return null; }
  release(v, tau = .25) { const t = this.ctx.currentTime; v.g.gain.cancelScheduledValues(t); v.s.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, tau); v.s.gain.setTargetAtTime(0, t, tau); v.lg = v.ls = -1; const s = v.src; if (s) { s.onended = () => { s.disconnect(); }; try { s.stop(t + tau * 6); } catch {} } v.src = null; if (v.em) { v.em.v = null; v.em = null; } v.shot = null; v.until = t + tau * 6 + .05; v.level = -99; }

  // ---------------------------------------------------------------- putting a sound somewhere
  // e: { x, y, z, ref, p, lufs, db, wet, loose } - e.flat: lufs is already the level at the ear, distance only colours it
  place(v, e, windDb, snap) {
    const L = this.L, t = this.ctx.currentTime, x = near(e.x, L.x, this.S) - L.x, y = e.y - L.y, z = near(e.z, L.z, this.S) - L.z, d = sqrt(x * x + y * y + z * z) || .01;
    const hx = (x * L.rx + y * L.ry + z * L.rz) / d, hy = (x * L.ux + y * L.uy + z * L.uz) / d, hz = -(x * L.fx + y * L.fy + z * L.fz) / d;   // unit direction in head space, -z ahead
    const close = clamp(d / 2.5, 0, 1), w = close * (e.width ?? 1) * (1 - .75 * this.dive), tau = snap ? 0 : .025;                                                       // a source right at the head loses its direction
    if (v.kind === 'HRTF') { const px = hx * w, py = hy * w, pz = hz * w + (1 - w) * -1; if (snap || abs(px - v.px) + abs(py - v.py) + abs(pz - v.pz) > .004) { this.set(v.p.positionX, px, t, tau); this.set(v.p.positionY, py, t, tau); this.set(v.p.positionZ, pz, t, tau); v.px = px; v.py = py; v.pz = pz; } }
    else { const px = clamp(hx * w * .84, -.84, .84); if (snap || abs(px - v.px) > .004) { this.set(v.p.pan, px, t, tau); v.px = px; } }      // .84: the far ear still hears it, 14 dB down, as a real head lets it
    if (!snap && ((this.frame + v.i) & 3)) return;                                                                                               // colour and level at a quarter of the frame rate
    const ref = e.ref ?? 4, dry = (ref / max(d, ref)) ** (e.p ?? 1), A = maekawa(v.occ), lin = g10(e.lufs + 23 + (e.db ?? 0) + windDb) * (e.gain ?? 1), direct = e.flat ? lin : lin * dry, out = e.bus === 'inside' ? 1 : this.shWet ?? 1;
    // .6: a mono send into two unit-energy ears comes back 4.5 dB louder than the panned dry sound
    const G = direct * g10(-A), S = (e.flat ? lin / sqrt(max(dry, 1e-4)) * min(1, sqrt(dry) * 2) : lin * sqrt(dry)) * g10(-A * .5) * (e.wet ?? .35) * this.wetK * out * .6, f = min(airLP(d), v.occ > .01 ? clamp(343 / (2 * v.occ), 500, 20000) : 20000, e.lp ?? 20000) * (hz > 0 ? 1 - .28 * hz : 1);
    v.level = 20 * log10(G + QUIET) - 23; const k = snap ? (e.attack ?? 0) : v.em && t - v.born < 1.5 ? .4 : .09;
    if (snap || abs(G - v.lg) > v.lg * .012 + QUIET) { this.set(v.g.gain, G, t, k); v.lg = G; } if (snap || abs(S - v.ls) > v.ls * .02 + QUIET) { this.set(v.s.gain, S, t, k); v.ls = S; } if (snap || abs(f - v.lf) > v.lf * .02) { this.set(v.lp.frequency, f, t, snap ? 0 : .09); v.lf = f; }
  }
  set(param, val, t, tau) { if (tau > 0) param.setTargetAtTime(val, t, tau); else { param.cancelScheduledValues(t); param.setValueAtTime(val, t); } }
  // e.ox, oy, oz: where to aim the ray when the source is a line and its centre of loudness lies inside a hill
  occlusion(e) { if (e.occlude === false || !this.w.heightAt) return 0; const L = this.L; return ridge(L.x, L.y, L.z, near(e.ox ?? e.x, L.x, this.S), e.oy ?? e.y, near(e.oz ?? e.z, L.z, this.S), this.w.heightAt); }

  // ---------------------------------------------------------------- one-shots
  // Play a baked buffer at a place. e as in place() plus { bus, model, rate, delay, vx, vy, vz }. Returns its length in s, 0 if it could not play.
  shot(e, buffer) { if (!buffer || !this.running) return 0; const v = this.free(this.speakers ? 'pan' : e.model ?? 'pan', e.at ?? e.lufs, e.crew); if (!v) { this.stats.dropped++; return 0; }
    const c = this.ctx, t = c.currentTime + .015 + (e.delay ?? 0), s = c.createBufferSource(); s.buffer = buffer; s.playbackRate.value = e.rate ?? 1; this.route(v, e.bus ?? 'fauna'); v.occ = this.occlusion(e); v.shot = e; v.src = s; v.born = t; v.em = null; this.place(v, e, 0, true); s.connect(v.lp); s.start(t); const len = buffer.duration / (e.rate ?? 1); v.until = t + len + .05;
    s.onended = () => { s.disconnect(); if (v.src === s) { v.src = null; v.shot = null; } }; this.stats.shots++; return len; }
  variant(name, S, opts, prio = 2) { const K = S.keep ?? 2, tag = opts ? ':' + (opts.tag ?? JSON.stringify(opts)) : '', base = name + tag; let i = Math.random() * K | 0; if (K > 1 && i === this.lastVar.get(base)) i = (i + 1) % K; const key = `x:${base}:${i}`; let b = this.get(key, prio, S.fn, S.arg ?? name, (i + 1) * 97 + 13, opts);
    if (!b) { const last = this.lastVar.get(base); for (let q = 1, k; q <= K && !b; q++) { k = (i + q) % K; if (k === last && q < K) continue; if (b = this.peek(`x:${base}:${k}`)) i = k; } if (!b && (b = this.peek(`x:${base}:${last}`))) i = last; }
    if (b) { this.lastVar.set(base, i); this.usedAt.set('x:' + base, this.ctx.currentTime); if (S.near || Math.random() < .5) this.refresh(`x:${base}:${i}`, S.fn, S.arg ?? name, opts); } return b; }                                         // a used take is replaced by a new one: sounds of the body always, others half of the time
  refresh(key, fn, name, opts) { if (this.baker.waiting > 12) return; this.baker.ask(fn, [name, Math.random() * 1e6 | 0, opts], 8).then(ch => { if (this.ctx) this.buf.set(key, this.toBuffer(ch)); }, () => {}); }
  // body sounds: no voice, no distance. pan -1..1
  self(name, { gain = 1, pan = 0, when = 0, rate, opts, lufs, prio = 1, bus } = {}) { const S = SOUNDS[name]; if (!S || !this.running) return 0; const b = this.variant(name, S, opts ?? S.opts, prio); if (!b) return 0; return this.nearN > 12 && prio > 0 && S.lufs < -30 ? 0 : this.nearShot(b, g10((lufs ?? S.lufs) + 23) * gain, pan, when, rate ?? rnd(.95, 1.05), S.wet ?? .1, bus ?? S.bus); }
  nearShot(b, gain, pan, when, rate, wet, bus) { if (this.nearN > 22) { this.stats.dropped++; return 0; } const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(), w = c.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = gain; p.pan.value = pan; w.gain.value = wet * this.wetK; s.connect(g); g.connect(p); p.connect(this.bus[bus] ?? this.bus.foot); g.connect(w); w.connect(this.wetIn);
    this.nearN++; s.onended = () => { this.nearN--; s.disconnect(); g.disconnect(); p.disconnect(); w.disconnect(); }; s.start(max(c.currentTime, when)); this.stats.near++; return b.duration / rate; }
  // Footsteps: eight takes per surface and gait; each take is replaced after use, so no step is ever heard twice.
  footstep(surface, foot, { pace = 1, lufs = -27, when = 0, gain = 1, wet = .2 } = {}) { if (!this.running) return 0; const b = this.stepTake(surface, pace > 1.4 ? 1 : pace < 1 ? 2 : 0); if (!b) return 0;
    return this.nearShot(b, g10(lufs + 23 + rnd(-1.5, 1.5)) * gain, clamp(foot * .16, -1, 1), when, rnd(.96, 1.04), wet, 'foot'); }
  // run: 0 walk, 1 run, 2 stroll. fresh = how often a used take is replaced: always for your own feet, now and then for other people's
  stepTake(surface, run, fresh = 1) { const K = 8, base = `st:${surface}:${run}`, o = GAITS[run]; let i = Math.random() * K | 0; if (i === this.lastVar.get(base)) i = (i + 1) % K; let b = this.get(`${base}:${i}`, 0, 'step', surface, i * 97 + 13, o);
    if (!b) for (let q = 1, k; q <= K && !b; q++) { k = (i + q) % K; if (k === this.lastVar.get(base) && q < K) continue; if (b = this.peek(`${base}:${k}`)) i = k; }
    if (!b) return this.lastSurf ? this.peek(`st:${this.lastSurf}:0:0`) : null; this.lastSurf = surface; this.lastVar.set(base, i); this.usedAt.set(base, this.ctx.currentTime); if (fresh >= 1 || Math.random() < fresh) this.refresh(`${base}:${i}`, 'step', surface, o); return b; }
  // Takes of a ground, plant or gesture nobody has met for three minutes are let go; they are baked again in milliseconds when needed. Keeps memory near 100 MB.
  trim() { const t = this.ctx.currentTime; for (const [base, at] of this.usedAt) { if (t - at < 180) continue; for (let i = 0; i < 16; i++) { const b = this.buf.get(`${base}:${i}`); if (b && !b.then) this.buf.delete(`${base}:${i}`); } this.usedAt.delete(base); } }
  warmSteps(surface, prio = 3) { for (let i = 0; i < 4; i++) this.get(`st:${surface}:0:${i}`, prio, 'step', surface, i * 97 + 13, GAITS[0]); }
  warm(name, prio = 6, opts = SOUNDS[name]?.opts) { const S = SOUNDS[name]; if (S && S.fn !== 'phrase') this.get(`x:${name}${opts ? ':' + (opts.tag ?? JSON.stringify(opts)) : ''}:0`, prio, S.fn, S.arg ?? name, 110, opts); }

  // ---------------------------------------------------------------- loops in the world
  // e: { bed, x, y, z, ref, p, lufs, wet, bus, wind (chi), strouhal, model, flat, db, rate, occlude }
  add(e) { const D = LOOPS[e.bed] ?? {}; for (const k in D) e[k] ??= D[k]; e.p ??= 1; e.ref ??= 4; e.bus ??= 'water'; e.start = Math.random(); e.v = null; e.db ??= 0; this.emitters.push(e); return e; }
  remove(e) { const i = this.emitters.indexOf(e); if (i >= 0) this.emitters.splice(i, 1); if (e.v) this.release(e.v, .4); }
  rebed(e, bed) { if (e.bed === bed) return; e.bed = bed; if (e.v) this.release(e.v, .5); }
  score(e) { const L = this.L; let s = e.lufs + (e.db ?? 0) + 20 * log10((e.gain ?? 1) + QUIET) + (e.v ? 4 : 0); if (!e.flat) { const d = Math.hypot(near(e.x, L.x, this.S) - L.x, e.y - L.y, near(e.z, L.z, this.S) - L.z); s += 20 * log10((e.ref / max(d, e.ref)) ** e.p); } return s; }
  manageLoops(limit = 14) { const c = this.cand, t = this.ctx.currentTime; c.length = 0; for (const e of this.emitters) { e.s = this.score(e); if (e.s > (e.v ? -64 : -60)) c.push(e); } c.sort((a, b) => b.s - a.s); for (let i = limit; i < c.length; i++) c[i].s = -999; if (c.length > limit) c.length = limit;
    for (const v of this.voices) if (v.em && (v.em.s === -999 || v.em.s <= -64)) this.release(v, .4);
    for (const e of c) if (!e.v) { const b = this.bedBuffer(e.bed); if (!b) continue; const v = this.free(e.model ?? 'pan'); if (!v) break; this.route(v, e.bus); const s = this.ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = e.rate ?? 1; v.src = s; v.em = e; e.v = v; v.shot = null; v.born = t; v.occ = this.occlusion(e); v.g.gain.cancelScheduledValues(t); v.s.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, .02); v.s.gain.setTargetAtTime(0, t, .02); v.lg = v.ls = 0; v.px = 9; v.lf = -1; s.connect(v.lp); s.start(t, e.start * b.duration); }
    this.stats.loops = c.length; }

  // ---------------------------------------------------------------- head-locked stereo beds from one mono loop (two playheads = decorrelated ears)
  bed(name, bus = 'bed') { const b = { name, bus, want: 0, at: -1, chi: 0, on: false, idle: 0, g: null, lp: null, src: null, ear: null, ears: 0 }; this.beds.push(b); return b; }
  setBed(b, lin, tau = .3) { b.want = lin * .708; b.tau = tau; }                                             // both ears carry it: -3 dB keeps the table honest
  tickBeds(dt) { const c = this.ctx, t = c.currentTime; for (const b of this.beds) {
    if (!b.on) { if (b.want < 4e-4) continue; const buf = this.bedBuffer(b.name, 3); if (!buf) continue; const m = c.createChannelMerger(2), lp = c.createBiquadFilter(), g = c.createGain(); lp.type = 'lowpass'; lp.frequency.value = 20000; lp.Q.value = .5; lp.frequency.automationRate = 'k-rate'; g.gain.value = 0; b.src = []; b.ear = []; for (let i = 0; i < 2; i++) { const s = c.createBufferSource(), q = c.createGain(); s.buffer = buf; s.loop = true; s.connect(q); q.connect(m, 0, i); s.start(t, buf.duration * (.13 + .47 * i)); b.src.push(s); b.ear.push(q); } m.connect(lp); lp.connect(g); g.connect(b.bus === 'under' ? this.under : this.bus[b.bus]); b.m = m; b.lp = lp; b.g = g; b.on = true; b.at = 0; b.idle = 0; }
    if (abs(b.want - b.at) > b.at * .012 + QUIET) { b.g.gain.setTargetAtTime(b.want, t, b.tau); b.at = b.want; }
    if (b.want < 2e-4) { b.idle += dt; if (b.idle > 5) { for (const s of b.src) { s.stop(); s.disconnect(); } for (const q of b.ear) q.disconnect(); b.m.disconnect(); b.lp.disconnect(); b.g.disconnect(); b.on = false; b.src = b.ear = null; } } else b.idle = 0; } }

  // ---------------------------------------------------------------- rooms, doors, water
  setSpace(name, wet = .4) { this.wantSpace = name; this.wetK += (wet - this.wetK) * .2; }
  tickSpace() { if (!this.wantSpace || this.wantSpace === this.space) return; const n = this.rev[1 - this.ri], o = this.rev[this.ri], t = this.ctx.currentTime; if (n.free > t) return; const b = this.get('ir:' + this.wantSpace, 2, 'ir', this.wantSpace, 1); if (!b) return; n.v.buffer = b; n.g.gain.setTargetAtTime(1, t + .02, this.space ? .5 : .05); o.g.gain.setTargetAtTime(0, t + .02, .5); o.free = t + 3.2; this.ri = 1 - this.ri; this.space = this.wantSpace; }
  // walls between you and the weather: k 0 open air .. 1 closed, lp = what still gets through
  setShelter(k, lp = 900, loss = 10) { if (abs(k - this.shelter) < .01) return; this.shelter = k; const t = this.ctx.currentTime; this.shLP.frequency.setTargetAtTime(20000 * (lp / 20000) ** k, t, .35); this.shG.gain.setTargetAtTime(g10(-loss * k), t, .35); this.shWet = 1 - .75 * k; }
  // Head under water: 0 dry .. 1 under. 650 Hz and -14 dB on the world, birds and wind gone, no direction left (sound is 4.3 times faster in water).
  // Going under takes a tenth of a second, coming up opens to 6 kHz first and only then clears, while the water drains out of the ears.
  setDive(k) { k = clamp(k, 0, 1); if (abs(k - this.dive) < .01 && k !== 0 && k !== 1 || k === this.dive) return; const t = this.ctx.currentTime, down = k > this.dive, tau = down ? .10 : .2; this.dive = k; const f = 20000 * (650 / 20000) ** k, S = (p, v, T = tau) => { p.cancelScheduledValues(t); p.setTargetAtTime(v, t, T); };
    S(this.d2.frequency, min(20000, f * 1.3)); if (down || k > .02) S(this.d1.frequency, f); else { S(this.d1.frequency, 6000); this.d1.frequency.setTargetAtTime(20000, t + .7, .55); } S(this.dG.gain, g10(-14 * k)); S(this.under.gain, k, .3); S(this.leak.gain, .5 * k, .25);
    const dry = 1 - k; S(this.bus.tree.gain, dry); S(this.bus.bed.gain, dry); this.applyNarration(); }

  // Nature bows a little while somebody close by speaks: k 0..1, 3.5 dB at most, slower back than down
  setDuck(k) { if (!this.duckG || abs(k - this.duck) < .03 && (k > 0 || this.duck === 0)) return; const down = k > this.duck; this.duck = k; this.duckG.gain.setTargetAtTime(g10(-3.5 * k), this.ctx.currentTime, down ? .22 : .9); }

  // ---------------------------------------------------------------- level
  applyVolume(tau = .12) { if (!this.ctx) return; const v = this.muted ? 0 : this.vol, g = this.master.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(v <= .001 ? 0 : (v / .85) ** 1.7, t + (tau > 1 ? .05 : 0), tau); if (v <= .001) g.setValueAtTime(0, t + tau * 9); }      // .85 on the slider = the calibrated -28 LUFS
  setVolume(v) { this.vol = clamp(+v || 0, 0, 1); this.applyVolume(); }
  mute(on = !this.muted) { this.muted = !!on; this.applyVolume(.08); return this.muted; }
  narration(on) { this.narrating = !!on; this.applyNarration(); }
  applyNarration() { if (!this.ctx) return; const t = this.ctx.currentTime, n = this.narrating; this.eq.gain.setTargetAtTime(n ? -5 : 0, t, .4); this.bus.fauna.gain.setTargetAtTime((n ? .56 : 1) * (1 - this.dive), t, this.dive > 0 ? .15 : .5); this.bus.foot.gain.setTargetAtTime(n ? .63 : 1, t, .4); }

  // ---------------------------------------------------------------- per frame. cam: { x, y, z, fx, fy, fz, ux, uy, uz, vx, vy, vz }
  update(dt, cam, now) {
    const c = this.ctx; if (!c) return; if (c.state && c.state !== 'running' && !this.offline) { this.running = false; return; } this.running = true; this.frame++;
    const L = this.L; L.x = cam.x; L.y = cam.y; L.z = cam.z; L.fx = cam.fx; L.fy = cam.fy; L.fz = cam.fz; L.ux = cam.ux; L.uy = cam.uy; L.uz = cam.uz; L.vx = cam.vx; L.vy = cam.vy; L.vz = cam.vz; L.rx = L.fy * L.uz - L.fz * L.uy; L.ry = L.fz * L.ux - L.fx * L.uz; L.rz = L.fx * L.uy - L.fy * L.ux;
    if ((this.tLoops += dt) > .35) { this.tLoops = 0; if ((this.tTrim += .35) > 30) { this.tTrim = 0; this.trim(); } this.manageLoops(); this.tickBeds(.35); this.tickSpace(); }
    const n = this.voices.length, r = this.voices[this.frame % n], re = r.em ?? r.shot; if (re) r.occ += (this.occlusion(re) - r.occ) * .5;                       // one terrain ray per frame, taking turns
    for (let i = 0; i < n; i++) { const v = this.voices[i], e = v.em ?? v.shot; if (!e) continue; if (v.shot && e.vx !== undefined) { e.x += e.vx * dt; e.y += (e.vy ?? 0) * dt; e.z += e.vz * dt; }
      let db = 0; if (e.wind) { if (!((this.frame + i) & 3)) { const U = max(.3, this.w.wind(e.x, e.z, now, this.W).u * (e.lift ?? 1)); v.U = v.U === undefined ? U : v.U + (U - v.U) * .5; if (e.strouhal && v.src) v.src.playbackRate.setTargetAtTime(clamp(v.U / 4, .6, 1.7), c.currentTime, .25); } db = windDb(e.wind, v.U ?? 3); }
      this.place(v, e, db, false); }
    if (this.ear) this.earWind(now);
  }
  // Air rushing past the ears: relative speed, so running and falling build it up, and the upwind ear is louder. Turning the head changes it.
  earWind(now) { if (this.frame & 1) return; const L = this.L, W = this.w.wind(L.x, L.z, now, this.W), x = W.dx * W.u - L.vx, z = W.dz * W.u - L.vz, U = Math.hypot(x, z, L.vy * .8), side = U > .01 ? (x * L.rx + z * L.rz) / U : 0, b = this.ear, t = this.ctx.currentTime;
    this.U = U; this.setBed(b, g10(this.earLufs + 23 + clamp(40 * log10(max(U, .3) / 4), -30, 9) + (this.earBias ?? 0)), .12); this.tickEar = (this.tickEar ?? 0) + 1; if (b.on && this.tickEar % 3 === 0) { b.g.gain.setTargetAtTime(b.want, t, .12); b.at = b.want; b.lp.frequency.setTargetAtTime(220 + 110 * U, t, .15); b.ear[0].gain.setTargetAtTime(g10(3.5 * side), t, .1); b.ear[1].gain.setTargetAtTime(g10(-3.5 * side), t, .1); } }
  dispose() { if (this.onVis) document.removeEventListener('visibilitychange', this.onVis); clearTimeout(this.sus); this.baker.stop(); this.ctx?.close?.().catch?.(() => {}); }
}

// tracker.js - the camera and the three workers that look at it. Gives out one Pose ( see pose.js ) in real metres, for the very moment it is asked: motion.js carries the last readings on.
// Works in Chrome and Edge on Windows and macOS. The picture never leaves this computer and is never recorded.
import { asset } from '../core/paths.js'; import { makePose } from './pose.js'; import { placeHand, shapeHand, placeHead } from './solve.js'; import { Motion } from './motion.js'; import { Trust, real, inside, inHead } from './sort.js';
const url = (n) => new URL(asset('/world/track/' + n), location.origin).href, now = () => performance.timeOrigin + performance.now(), KEY = 'mw.track.speed2';
const clean = (e) => ({ NotAllowedError: 'blocked', SecurityError: 'blocked', NotFoundError: 'none', OverconstrainedError: 'none', NotReadableError: 'busy', AbortError: 'busy' }[e?.name] ?? 'fault');
const AHEAD = .055, QUICK = { slow: 18, fast: 32, hi: .86, run: .35, hold: .16 }, SOFT = { slow: 16, fast: 30, hi: .80, run: .35, hold: .2 };
class Slot { // one of your two hands. Where it is in the picture is exact, how far away it is is a guess that flickers: the two are smoothed apart, so the guess does not shake the hand sideways
  constructor(side) { this.side = side; this.uv = new Motion(2, { noise: .004, ...QUICK }); this.far = new Motion(1, { noise: .012, lo: .08, hi: .42, run: .1, slow: 6, fast: 16 }); this.att = new Motion(4, { noise: .013, quat: true, ...SOFT }); this.ang = new Motion(22, { noise: .030, free: true, ...SOFT, fast: 32 }); this.q = new Float64Array(4); this.a = new Float32Array(22); this.o = { x: 0, y: 0, z: 0 }; this.at = -1e9; this.trust = new Trust(); this.score = 0; this.img = null; this.box = null; this.from = -1; this.p = [0, 0, 0]; this.belief = 0; }
  /** 0 quick .. 1 smooth, .5 as tuned */
  soften(s) { for (const m of [this.uv, this.att, this.ang]) { m.base ??= [m.slow, m.fast, m.hi]; const k = 2 ** ((.5 - s) * 1.5); m.slow = m.base[0] * Math.sqrt(k); m.fast = m.base[1] * k; m.hi = Math.min(.98, Math.max(.45, m.base[2] + (.5 - s) * .26)); } }
  get parts() { return [this.uv, this.far, this.att, this.ang]; }
  take(h, aspect, at, calm, head, from) {
    const gap = at - this.at; if (gap < 4) return false; if (gap > 300) this.trust.reset(); const was = this.trust.sure, r = real(h, aspect, head, was), on = head?.box ? inside(h.img, inHead(head.box), true) : 0, use = this.trust.add(r, on, Math.min(.066, Math.max(.01, gap / 1000)), !!head?.calm && r > .8 && h.score > .85 && this.trial(h, aspect) < head.z - .07); this.last = [r, on, this.trust.v]; if (this.trust.sure && !was && this.belief < .08) { this.trust.sure = false; this.trust.v = .9; }        // shown only once it is clear which hand it is if (!use || !placeHand(h.img, h.world, aspect, this.o)) return false;
    shapeHand(this.side, this.q, this.a); const t = at / 1000, { x, y, z } = this.o; if (gap > 420) for (const m of this.parts) m.reset(); this.uv.take([x / z, y / z], t, calm); this.far.take([Math.log(z)], t, calm); this.att.take(this.q, t, calm); this.ang.take(this.a, t, calm); this.at = at; this.score = h.score; this.img = h.img; this.box = h.box; this.from = from; this.p = [x, y, z]; return true; }
  trial(h, aspect) { return placeHand(h.img, h.world, aspect, this.o) ? this.o.z : 9; }
  show(t, dt, out) { const U = this.uv.show(t, dt, AHEAD), z = Math.exp(this.far.show(t, dt)[0]); out.x = U[0] * z; out.y = U[1] * z; out.z = z; out.q.set(this.att.show(t, dt, AHEAD)); out.a.set(this.ang.show(t, dt, AHEAD)); }
}
const same = (a, b, k, k2) => { let d = 0, w = 0; for (let i = 0; i < 21; i++) { d += Math.hypot((a[i * 3] - b[i * 3]) * k, a[i * 3 + 1] - b[i * 3 + 1]); w += Math.hypot((b[i * 3] - b[27]) * k, b[i * 3 + 1] - b[28]); } return d < w * k2; };
export class Tracker {
  constructor() { this.state = 'off'; this.why = ''; this.stream = null; this.device = null; this.slots = [new Slot(-1), new Slot(1)]; this.head = { at: -1e9, box: null, last: null, z: 9, mid: 0, turn: new Motion(3, { noise: .008, slow: 12, fast: 26, hi: .8, run: .12 }), place: new Motion(3, { noise: .004, slow: 8, fast: 18, hi: .6, run: .1 }), raw: {} }; this.flip = false; this.shown = 0; this.light = { word: 'fine', level: .5, gain: 1, noise: 0 }; this.aspect = 16 / 9; this.ms = { hands: 0, head: 0 }; this.rate = 0; this.count = { hands: 0, head: 0 }; this.on = new Set(); this.workers = {}; this.pose = makePose(); this.gen = 0; }
  listen(fn) { this.on.add(fn); return () => this.on.delete(fn); }
  tell(type, data) { for (const f of this.on) try { f(type, data); } catch (e) { console.error('camera listener', e); } }
  set(state, why = '') { if (state === this.state && why === this.why) return; this.state = state; this.why = why; this.tell('state', state); }
  get active() { return this.state === 'on'; }
  static async cameras() { const l = await navigator.mediaDevices?.enumerateDevices?.() ?? []; return l.filter((d) => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, name: d.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '') || `Camera ${i + 1}` })); }
  /** Asks for the camera ( Chrome shows its own question the first time ). Resolves true when it is open; the tracking may still be warming up. */
  async open(id = null) {
    const gen = ++this.gen; if (!navigator.mediaDevices?.getUserMedia) { this.set('error', 'none'); return false; } this.set('asking');
    // one stream only: some Windows drivers refuse a second one while the first is open
    this.closeStream(); const want = (exact) => ({ audio: false, video: { ...(id ? { deviceId: exact ? { exact: id } : { ideal: id } } : {}), width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 60 } } }); let s;
    try { s = await navigator.mediaDevices.getUserMedia(want(!!id)); } catch (e) { if (id && clean(e) === 'none') try { s = await navigator.mediaDevices.getUserMedia(want(false)); } catch (x) { e = x; } if (!s) { if (gen === this.gen) this.set('error', clean(e)); return false; } }
    if (gen !== this.gen) { for (const t of s.getTracks()) t.stop(); return false; }
    this.stream = s; const t = s.getVideoTracks()[0], cap = t.getCapabilities?.() ?? {}; this.device = { id: t.getSettings().deviceId ?? id, name: t.label }; t.addEventListener('ended', () => { if (this.stream === s) { this.close(); this.set('error', 'gone'); } });
    // let the camera itself help first: automatic exposure, focus and white balance where the driver offers them
    const auto = {}; for (const k of ['exposureMode', 'focusMode', 'whiteBalanceMode']) if (cap[k]?.includes?.('continuous')) auto[k] = 'continuous'; if (Object.keys(auto).length) t.applyConstraints({ advanced: [auto] }).catch(() => {});
    this.set('loading'); this.begin(gen); return true;
  }
  begin(gen) { this.stopWorkers(); this.ready = 0; let how = 'CPU'; try { how = localStorage.getItem(KEY) ?? 'CPU'; } catch {} this.how = how; for (const name of ['hand0', 'hand1', 'head']) this.hire(name, name === 'head' ? 'CPU' : how, gen); }
  hire(name, delegate, gen) {
    const kind = name === 'head' ? 'head' : 'hands', me0 = this.workers[name]; me0?.w.terminate(); me0?.track?.stop(); const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), track = this.stream.getVideoTracks()[0].clone(), me = this.workers[name] = { name, w, track, n: 0, up: false, ms: 0, box: null, at: -1e9, since: 0 };
    const files = { wasmLoaderPath: url('vision_wasm_module_internal.js'), wasmBinaryPath: url('vision_wasm_module_internal.wasm') }, start = { type: 'start', kind, flip: this.flip, files, model: url(kind === 'hands' ? 'hand_landmarker.task' : 'face_landmarker.task'), delegate };
    w.onerror = (e) => { if (gen === this.gen) { console.error('camera worker', e.message); this.set('error', 'fault'); } };
    w.onmessage = ({ data: m }) => { if (gen !== this.gen || this.workers[name] !== me) return;
      if (m.type === 'ready') { me.up = true; if (Object.values(this.workers).every((q) => q.up)) this.set('on'); if (me.pull) me.pull(); }
      else if (m.type === 'failed') { console.error('camera model', kind, m.text); if (delegate === 'GPU') { this.keep('CPU'); this.hire(name, 'CPU', gen); } else this.set('error', 'fault'); }
      else if (m.type === 'fault') { if (me.faults = (me.faults ?? 0) + 1, me.faults === 1 || me.faults === 100) console.warn('camera', kind, m.text); if (me.faults > 100 && delegate === 'GPU') { this.keep('CPU'); this.hire(name, 'CPU', gen); } }
      else if (m.type === 'next') me.pull?.(); else this.take(m, kind, me, gen); };
    if (globalThis.MediaStreamTrackProcessor) { const stream = new MediaStreamTrackProcessor({ track, maxBufferSize: 1 }).readable; w.postMessage({ ...start, stream }, [stream]); }
    else { w.postMessage(start); const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = new MediaStream([track]); v.play().catch(() => {}); let seen = -1; me.pull = async () => { while (this.workers[name] === me && (v.readyState < 2 || v.currentTime === seen)) await new Promise((r) => setTimeout(r, 6)); if (this.workers[name] !== me) return; seen = v.currentTime; const bitmap = await createImageBitmap(v); w.postMessage({ type: 'frame', bitmap, stamp: v.currentTime * 1e6 }, [bitmap]); }; }
  }
  keep(how) { this.how = how; try { localStorage.setItem(KEY, how); } catch {} }
  take(m, kind, me, gen) {
    this.ms[kind] = m.ms; me.ms = m.ms; this.aspect = m.aspect; this.light = kind === 'head' || !this.head.box ? m.light : this.light; me.n++; this.count[me.name] = (this.count[me.name] ?? 0) + 1; const calm = m.light.noise > 3 ? 1.4 : 1, H = this.head;
    if (kind === 'hands') { this.assign(m, me, calm);
      // a slow processor: see whether the graphics card does better, and remember the answer
      if (me.n === 90 && this.how === 'CPU' && m.ms > 40 && !this.tried) { this.tried = m.ms; this.how = 'GPU'; for (const k of ['hand0', 'hand1']) this.hire(k, 'GPU', gen); return; } if (me.n === 90 && this.how === 'GPU' && this.tried) { if (m.ms > this.tried * .85) { this.keep('CPU'); for (const k of ['hand0', 'hand1']) this.hire(k, 'CPU', gen); return; } this.keep('GPU'); }
    } else if (m.face && m.face.m.every(Number.isFinite) && m.face.m[14] < -5) { const o = placeHead(m.face.m, H.raw), t = m.at / 1000; if (m.at - H.at > 700) { H.turn.reset(); H.place.reset(); } H.turn.take([o.yaw, o.pitch, o.roll], t, calm); H.place.take([o.x, o.y, o.z], t, calm); H.at = m.at; H.z = o.z; H.mid = o.x; H.box = H.last = m.face.box; } else if (m.at - H.at > 400) H.box = null;
    // tell the hand workers what is where. A head that has just turned out of sight is still there
    const age = m.at - H.at, head = H.last && age < 6000 ? age > 200 ? inHead(H.last, .02).map((v, i) => (v + H.last[i]) / 2) : H.last : null, a = this.workers.hand0, b = this.workers.hand1; for (const [q, o] of [[a, b], [b, a]]) if (q) { const mine = this.slots.find((s) => s.from === q.name && m.at - s.at < 260); q.w.postMessage({ type: 'know', head, other: o && m.at - o.at < 200 ? o.box : null, sure: !!mine && mine.trust.v > 0 && (mine.trust.sure || mine.trust.came || mine.trust.v >= .2), peek: this.calm(m.at), lost: !q.box, bad: q.bad && m.at - q.badAt < 450 ? q.bad : null }); }
    this.tell(kind, m);
  }
  // Which hand is which: the detector says left or right, but it sometimes changes its mind for a moment. Being where a hand just was counts more.
  assign(m, me, calm) {
    const h = m.hands[0], mate = this.workers[me.name === 'hand0' ? 'hand1' : 'hand0'], H = this.head, head = H.last && m.at - H.at < 6000 ? { z: H.z, box: H.last, calm: this.calm(m.at) } : null; if (!h) { me.box = null; me.since = 0; return; } if (!me.since) me.since = m.at;
    // both workers found the same hand: the one who has followed it longer keeps it, the other goes looking elsewhere
    if (mate?.box && m.at - mate.at < 90 && Math.hypot((mate.box[0] + mate.box[2] - h.box[0] - h.box[2]) / 2 * m.aspect, (mate.box[1] + mate.box[3] - h.box[1] - h.box[3]) / 2) < .35 * Math.max(h.box[2] - h.box[0], h.box[3] - h.box[1]) && same(mate.img, h.img, m.aspect, mate.side === h.side ? 1.3 : .7)) { if (mate.since < me.since || mate.since === me.since && me.name === 'hand1') { me.box = null; me.since = 0; m.hands = []; m.did = 'same'; return; } mate.box = null; mate.since = 0; for (const s of this.slots) if (s.from === mate.name) s.from = me.name; }
    me.box = h.box; me.img = h.img; me.side = h.side; me.at = m.at; const tmp = { x: 0, y: 0, z: 0 }, ok = placeHand(h.img, h.world, m.aspect, tmp), X = ok ? tmp.x - (H.last ? H.mid : 0) : 0, cost = (s) => { let c = (h.side === s.side ? 0 : .30 * h.score) + (ok ? Math.min(.22, Math.max(0, -X * s.side - .02) * 1.6) : 0); const age = m.at - s.at; if (age < 350 && ok) { const p = s.p; if (s.trust.sure && age < 150 && Math.hypot(tmp.x - p[0], tmp.y - p[1]) > .09 + age * .006) return 9; c += Math.min(.5, Math.hypot(tmp.x - p[0], tmp.y - p[1], (tmp.z - p[2]) * .4) * 1.8) - (s.from === me.name ? .12 : 0); const o = this.workers[s.from]; if (s.from !== me.name && o?.box && m.at - o.at < 60) c += .35; } else if (age < 350) c += .5; return c; }, [l, r] = this.slots, s = cost(l) <= cost(r) ? l : r, two = s === l ? r : l; if (cost(s) >= 9) { this.drop(me, h, m); m.did = 'jump'; return; }        // no hand flies at 6 m/s: this is something else
    // a hand can only be in one place: if this is where the other one was seen a moment ago, and nobody follows that one any more, it is the same hand
    if (ok && !s.trust.sure && two.trust.sure && m.at - two.at < 200 && !(mate?.box && two.from === mate.name && m.at - mate.at < 60) && Math.hypot(tmp.x - two.p[0], tmp.y - two.p[1]) < .16) { two.take({ ...h, side: two.side }, m.aspect, m.at, calm, head, me.name); m.did = 'back'; return; }
    // left or right is believed over time, not from one picture; crossed arms are rare, so where the hand is counts as well. When a hand turns out to be the other one, the two change places
    { const fair = Math.max(0, h.score - .5) * 2, near = two.trust.sure && m.at - two.at < 200, crossed = near ? (tmp.x - two.p[0]) * s.side < -.05 : X * s.side < -.07; if (m.at - s.at > 300) s.belief = .2; s.belief += ((h.side === s.side ? fair : -fair) * .7 + (crossed ? -.45 : .15) - s.belief) * (s.trust.sure ? .07 : .22); if (s.belief < -.22 && (!near || two.belief < .05)) { this.swap(l, r); m.did = 'swap'; return; } }
    m.did = s === l ? 'left' : 'right'; s.take(h, m.aspect, m.at, calm, head, me.name); if (!s.trust.sure && s.trust.v <= 0) { this.drop(me, h, m); m.hands = []; } else if (s.trust.sure) me.no = 0;
  }
  // the head is seen, looks at the screen and holds still
  calm(at) { const H = this.head, t = H.turn; return at - H.at < 120 && Math.abs(t.x[0]) < .32 && Math.abs(t.x[1]) < .40 && Math.hypot(t.v[0], t.v[1]) < .45; }
  // a detector that has found something wrong holds on to it. After a few pictures that spot is covered for half a second, so it lets go and looks for the real hand
  drop(me, h, m) { me.box = null; me.since = 0; if ((me.no = (me.no ?? 0) + 1) >= 3) { me.no = 0; me.bad = h.box; me.badAt = m.at; } }
  swap(l, r) { for (const k of ['at', 'trust', 'from', 'p', 'img', 'box']) [l[k], r[k]] = [r[k], l[k]]; for (const s of [l, r]) { s.belief = .3; for (const q of s.parts) q.reset(); } }
  /** The pose at this very moment. Call it once for every drawn frame. */
  read() {
    const p = this.pose, ms = now(), t = ms / 1000, dt = Math.min(.1, Math.max(1e-3, t - this.shown)), H = this.head; this.shown = t; p.at = ms;
    { const h = p.head; h.seen = ms - H.at < 450 && this.active ? 1 : 0; if (H.at > 0) { const a = H.turn.show(t, dt, .02), b = H.place.show(t, dt); h.yaw = a[0]; h.pitch = a[1]; h.roll = a[2]; h.x = b[0]; h.y = b[1]; h.z = b[2]; } }
    for (let i = 0; i < 2; i++) { const s = this.slots[i], h = p.hands[i]; h.seen = s.trust.sure && ms - s.at < 300 && this.active ? 1 : 0; if (ms - s.at < 800 && s.uv.t !== null) s.show(t, dt, h); else h.seen = 0; }
    return p;
  }
  soften(s) { for (const q of this.slots) q.soften(s); }
  /** A camera that hands over a mirrored picture ( some programs do ): turn it round before anybody looks at it. */
  mirrored(on) { if (this.flip === !!on) return; this.flip = !!on; for (const q of Object.values(this.workers)) q.w.postMessage({ type: 'flip', on: this.flip }); for (const s of this.slots) { s.at = -1e9; s.trust.reset(); } this.head.at = -1e9; this.head.last = this.head.box = null; }
  pause(on) { for (const q of Object.values(this.workers)) q.w.postMessage({ type: 'pause', on }); }
  stopWorkers() { for (const q of Object.values(this.workers)) { q.w.terminate(); q.track.stop(); } this.workers = {}; for (const s of this.slots) { s.at = -1e9; s.trust.reset(); } this.head.at = -1e9; this.head.box = this.head.last = null; }
  closeStream() { this.stopWorkers(); for (const t of this.stream?.getTracks() ?? []) t.stop(); this.stream = null; }
  close() { this.gen++; this.closeStream(); this.set('off'); }
}

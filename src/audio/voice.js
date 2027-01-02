// voice.js - people talking. ctx.voice: a voice comes from the mouth it belongs to, across the ground that lies between, in the room you stand in.
//
//   add(id, mediaStream)   remove(id)   place(id, x, y, z, yaw, { loud, under })   every frame, metres, the mouth. your own call ( ctx.net.me.loud, or place('me', ...) ) is answered by the land too
//   level(id) -> 0..1, also 'me'        setVolume(0..1.5)  1 = calibrated          mutePerson(id, on)
//   mic: { state: 'off' | 'asking' | 'on' | 'blocked' | 'none', stream, send, muted, start(), stop(), mute(on), choose(deviceId), list() }   send = what friends get: your voice after the desk, with a little presence. stream = as it comes from the microphone
//           every change is told as event 'voice-mic' { state, stream, muted }: a new stream needs replaceTrack
//   loudspeakers(on)       no headphones: plain left and right, and the others step back while you speak
//
//   remote stream -> desk ( voice.desk.js: gate, levelling, ceiling ) -> warmth -> head shadow of the speaker -> lowpass ( air, walls, hills, water ) -+-> gain -> HRTF -> vox
//                                                                    \-> three late, dull copies from the slopes, only while somebody calls ( echo.js )  +-> gain -> the reverb of your room
//
// Browser facts this rests on ( Chrome 159, 2026-12-27 ):
// - A remote WebRTC track is silent in Web Audio until a media element holds the stream too. A muted one is enough; measured with dev/voice.html.
// - echoCancellation: true removes everything Chrome itself plays from the microphone, Web Audio included ( kChromeWideEchoCancellation, on by default on Windows, macOS, Linux ). So no loopback connection is needed: it would cost delay and
//   the stereo picture. 'all' also removes other programs but holds the microphone back by 170 ms, 'remote-only' knows nothing of Web Audio: neither is asked for.
import { PEOPLE } from '../core/crowd.js'; import { near, len } from './engine.js'; import { makeWay } from './paths.js'; import { Slap } from './echo.js';
const { min, max, abs, sqrt, sin, cos, exp } = Math, clamp = (x, a, b) => min(b, max(a, x)), ease = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, g10 = x => 10 ** (x / 20);
export const SEATS = PEOPLE, ME = SEATS, END = 46, CALL = 3, LEVEL = 2;                  // people at once ( the input after them is your microphone ); metres; a call reaches 1 + 3 times as far; dB over the desk's -23
// Talking falls by 5 dB to 6 m, 16 dB to 15 m, 34 dB to 30 m, and is gone at 46: steeper than nature, because the ear stops following words long before it stops hearing a voice
export const fall = d => { if (d >= END) return 0; const w = 1 - (d / END) ** 2; return (1 + (d / 6) ** 2) ** -.85 * w * w; };
export const dull = d => 20000 / (1 + (d / 7) ** 1.8);                                 // 11 kHz at 6 m, 4 at 15, 1.4 at 30
export function createVoice(ctx, E, { paths, heightAt, hardAt = () => .4, room = () => 0 } = {}) {
  const list = [], by = new Map(), strips = [], slaps = [], leaving = [], lev = new Float32Array(SEATS + 1), shared = globalThis.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined' ? new Float32Array(new SharedArrayBuffer(4 * (SEATS + 1))) : null, L = E.L;
  let desk = null, coming = null, frame = 0, slow = 9, volume = 1, others = 1, loudsp = false, hold = 0, bow = 0, plain = null; const levels = shared ?? lev, me = { id: 'me', placed: false, x: 0, y: 0, z: 0, yaw: 0, loud: 0, lo: 0, slap: null }, stats = { live: 0, wakes: 0, echoes: 0 };

  // ---------------------------------------------------------------- the desk
  function open() { if (coming || !E.ctx) return coming; const c = E.ctx; if (!c.audioWorklet) { plain = true; return coming = Promise.resolve(); }
    return coming = c.audioWorklet.addModule(new URL('./voice.desk.js', import.meta.url)).then(() => { desk = new AudioWorkletNode(c, 'voice-desk', { numberOfInputs: SEATS + 1, numberOfOutputs: SEATS + 1, outputChannelCount: new Array(SEATS + 1).fill(1), channelCount: 1, channelCountMode: 'explicit', processorOptions: { count: SEATS + 1, mem: shared } }); if (!shared) desk.port.onmessage = ({ data }) => lev.set(data); desk.onprocessorerror = () => { console.warn('[voice] the voice desk stopped, voices go on without levelling'); fallBack(); }; })
      .catch(e => { console.warn('[voice] no voice desk, voices play without levelling:', e.message); fallBack(); }).then(() => { for (const p of list) attach(p); hear(); }); }
  function fallBack() { for (const p of list) detach(p); for (const l of [...leaving]) gone(l); for (const s of slaps) if (desk) s.drop(desk); if (booth) { for (const n of booth) try { n.disconnect(); } catch {} booth = null; mic.send = mic.stream; tell(mic.state); } if (meter) { try { meter.disconnect(); } catch {} meter = null; } desk = null; plain = true; levels.fill(0); }
  // the nodes of one seat: built once, used again for whoever sits there next
  function strip(i) { if (strips[i]) return strips[i]; const c = E.ctx, F = (type, f, q) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.frequency.automationRate = b.gain.automationRate = 'k-rate'; return b; }, s = strips[i] = { warm: F('lowshelf', 190, 1), shelf: F('highshelf', 1700, 1), lp: F('lowpass', 20000, .5), dry: c.createGain(), pan: c.createPanner(), wet: c.createGain() };
    s.pan.panningModel = E.speakers || loudsp ? 'equalpower' : 'HRTF'; s.pan.rolloffFactor = 0; for (const k of ['positionX', 'positionY', 'positionZ', 'orientationX', 'orientationY', 'orientationZ']) s.pan[k].automationRate = 'k-rate'; s.dry.gain.value = s.wet.gain.value = 0; s.warm.connect(s.shelf); s.shelf.connect(s.lp); s.lp.connect(s.dry); s.dry.connect(s.pan); s.lp.connect(s.wet); return s; }

  // ---------------------------------------------------------------- people
  const taken = (i, but) => list.some(q => q !== but && q.seat === i), chair = but => { for (let i = 0; i < SEATS; i++) if (!taken(i, but) && !leaving.some(l => l.seat === i)) return i; for (let i = 0; i < SEATS; i++) if (!taken(i, but)) { for (const l of [...leaving]) if (l.seat === i) gone(l); return i; } return -1; };
  const isNode = s => typeof s?.connect === 'function';
  function add(id, stream) { if (id === 'me' || !stream) return false; let p = by.get(id); if (p && p.stream === stream) return true;
    if (!p) { const seat = chair(); if (seat < 0) { console.warn('[voice] more than', SEATS, 'voices'); return false; }
      p = { id, seat, stream, track: null, el: null, src: null, live: false, idle: 0, muted: false, placed: false, x: 0, y: 0, z: 0, yaw: 0, loud: 0, under: 0, lo: 0, un: 0, d: 0, dx: 0, dy: 0, dz: 0, blink: 0, first: true, way: makeWay(), db: 0, slap: null, px: 9, py: 9, pz: 9, G: -1, S: -1, F: -1, H: 1, W: -1, near: 0 }; by.set(id, p); list.push(p); }
    else { detach(p); p.stream = stream; const seat = chair(p); if (seat >= 0) p.seat = seat; }
    if (E.ctx) { open(); attach(p); } if (globalThis.document?.hidden) E.onVis?.(); return true; }
  function remove(id) { const p = by.get(id); if (!p) return; by.delete(id); list.splice(list.indexOf(p), 1); detach(p); const q = ctx.net?.peers?.get?.(id)?.subject; if (q) q.talk = 0; }
  function attach(p) { if (!E.ctx || p.src || !(desk || plain)) return; if (isNode(p.stream)) { p.src = p.stream; return; } const track = p.stream.getAudioTracks?.()[0]; if (!track) return;                                             // the track may still be on its way: asked again twice a second
    if (typeof Audio !== 'undefined') { const el = p.el = new Audio(); el.muted = true; el.srcObject = p.stream; el.play?.()?.catch?.(() => {}); } p.track = track; p.src = E.ctx.createMediaStreamSource(p.stream); }
  // Somebody leaves in the middle of a word: a tenth of a second to fade, then everything of theirs is let go
  function detach(p) { if (p.slap && desk) p.slap.drop(desk); p.slap = null; const l = { seat: p.seat, src: p.src, el: p.el, live: p.live, until: 0 }; p.src = p.track = p.el = null; p.live = false; p.near = 0; if (!l.src) return; if (!l.live) return gone(l);
    const s = strips[l.seat], t = E.ctx.currentTime; for (const g of [s.dry.gain, s.wet.gain]) g.setTargetAtTime(0, t, .015); l.until = t + .13; leaving.push(l); const look = () => { if (!leaving.includes(l)) return; if (!E.ctx || E.ctx.state !== 'running' || E.ctx.currentTime >= l.until) gone(l); else setTimeout(look, 200); }; if (!E.offline) setTimeout(look, 200); }
  function gone(l) { const i = leaving.indexOf(l); if (i >= 0) leaving.splice(i, 1); if (l.live) unplug(l); if (l.el) { l.el.pause?.(); l.el.srcObject = null; } l.src = l.el = null; }
  // Out of earshot a voice is taken out of the graph: no filters, no panner, no levelling run for it
  function wake(p) { const s = strip(p.seat), t = E.ctx.currentTime; if (desk) { p.src.connect(desk, 0, p.seat); desk.connect(s.warm, p.seat); } else p.src.connect(s.warm); s.pan.connect(E.vox); s.wet.connect(E.voxWet); for (const g of [s.dry.gain, s.wet.gain]) { g.cancelScheduledValues(t); g.setValueAtTime(0, t); } p.G = p.S = 0; p.F = p.W = -1; p.H = 1; p.px = 9; p.live = true; p.idle = 0; p.first = true; stats.wakes++; }
  function sleep(p) { if (!p.live) return; unplug(p); p.live = false; p.near = 0; }
  function unplug(q) { const s = strips[q.seat]; try { if (desk) { q.src.disconnect(desk, 0, q.seat); desk.disconnect(s.warm, q.seat); } else q.src.disconnect(s.warm); } catch {} s.pan.disconnect(); s.wet.disconnect(); }
  function place(id, x, y, z, yaw = 0, o) { const p = id === 'me' ? me : by.get(id); if (!p || !(abs(x) < 1e7) || !(abs(z) < 1e7) || !(abs(y) < 1e5)) return; p.x = x; p.y = y; p.z = z; p.yaw = yaw || 0; p.loud = clamp(+o?.loud || 0, 0, 1); p.under = clamp(+(o?.under ?? 0) || 0, 0, 1); p.placed = true; }
  const talking = i => plain ? 0 : levels[i], level = id => { if (id === 'me') return mic.state === 'on' && !mic.muted ? talking(ME) : 0; const p = by.get(id); return p?.live ? talking(p.seat) : 0; };

  // ---------------------------------------------------------------- one voice, one frame
  function tick(p, dt) { if (!p.placed || !p.src) return; const c = E.ctx, t = c.currentTime, k = 1 - exp(-dt / .12); p.lo += (p.loud - p.lo) * k; p.un += (p.under - p.un) * k; if (p.lo < .004) p.lo = 0; if (p.un < .004) p.un = 0;
    const x = near(p.x, L.x) - L.x, y = p.y - L.y, z = near(p.z, L.z) - L.z, d = len(x, y, z) || .01, de = d / (1 + CALL * p.lo), here = de < END && !p.muted; if (!p.live) { if (!here) return; wake(p); }
    p.idle = here ? 0 : p.idle + dt; if (p.idle > .5) { sleep(p); return; }
    // somebody who is suddenly elsewhere: out for a blink, moved while silent, in again. No sweep across the head
    if (!p.first && len(x - p.dx, y - p.dy, z - p.dz) > 2.5) p.blink = .1; p.dx = x; p.dy = y; p.dz = z; p.d = d; const s = strips[p.seat]; if (p.blink > 0) { p.blink -= dt; if (p.G > 0) { s.dry.gain.setTargetAtTime(0, t, .012); s.wet.gain.setTargetAtTime(0, t, .012); p.G = p.S = 0; } if (p.blink > 0) return; p.first = true; }
    // from where: the mouth, or the doorway the voice comes through
    const w = p.way, m = w.k > .02 ? w.k : 0; let ax = x, ay = y, az = z, ad = d; if (m) { const gx = near(w.x, L.x) - L.x, gy = w.y - L.y, gz = near(w.z, L.z) - L.z, gd = len(gx, gy, gz) || 1; ax = x / d * (1 - m) + gx / gd * m; ay = y / d * (1 - m) + gy / gd * m; az = z / d * (1 - m) + gz / gd * m; ad = len(ax, ay, az) || 1; }
    const hx = (ax * L.rx + ay * L.ry + az * L.rz) / ad, hy = (ax * L.ux + ay * L.uy + az * L.uz) / ad, hz = -(ax * L.fx + ay * L.fy + az * L.fz) / ad, q = clamp(d / .7, 0, 1) * (1 - .75 * E.dive), px = hx * q, py = hy * q, pz = hz * q - (1 - q);
    if (p.first || abs(px - p.px) + abs(py - p.py) + abs(pz - p.pz) > .003) { const P = s.pan; if (p.first) { P.positionX.cancelScheduledValues(t); P.positionY.cancelScheduledValues(t); P.positionZ.cancelScheduledValues(t); P.positionX.setValueAtTime(px, t); P.positionY.setValueAtTime(py, t); P.positionZ.setValueAtTime(pz, t); } else { P.positionX.setTargetAtTime(px, t, .02); P.positionY.setTargetAtTime(py, t, .02); P.positionZ.setTargetAtTime(pz, t, .02); } p.px = px; p.py = py; p.pz = pz; }
    if (paths && (p.first || (frame + p.seat) % 7 === 0)) { paths.between(L.x, L.y, L.z, L.x + x, p.y, L.z + z, w); if (p.first) p.db = w.db; } if (!p.first && (frame + p.seat) % 3) return;
    // how: level, air, what stands between, which way the speaker looks, water
    p.db += (w.db - p.db) * .4; const fx = -sin(p.yaw), fz = -cos(p.yaw), turned = (1 + (fx * x + fz * z) / d) / 2, b = turned ** 1.4 * ease(.2, 1.1, d), uw = p.un * (1 - .75 * E.dive), f0 = fall(de), amp = LEVEL + 4 * p.lo + (E.speakers || loudsp ? 0 : 2);          // an HRTF pair is 2 dB quieter than plain panning
    const G = here ? g10(amp + p.db - (3.5 + 2 * p.lo) * b - 15 * uw) * f0 : 0, S = here ? g10(amp - 2 + (p.db - 1.5 * b) * .55 - 18 * uw) * sqrt(f0) * (.4 + .25 * p.lo) * E.wetK * .6 : 0, F = clamp(min(dull(de), w.lp, 20000 * (460 / 20000) ** uw) * (hz > 0 ? 1 - .22 * hz : 1), 300, 20000), H = -11 * b, W = 3.5 * (1 - ease(.5, 2, d)) * (1 - uw), T = p.first ? .03 : .07;
    if (abs(G - p.G) > p.G * .01 + 1e-5) { s.dry.gain.setTargetAtTime(G, t, T); p.G = G; } if (abs(S - p.S) > p.S * .02 + 1e-5) { s.wet.gain.setTargetAtTime(S, t, T); p.S = S; } if (abs(F - p.F) > F * .015) { if (p.F < 0) { s.lp.frequency.cancelScheduledValues(t); s.lp.frequency.setValueAtTime(F, t); } else s.lp.frequency.setTargetAtTime(F, t, .07); p.F = F; }
    if (abs(H - p.H) > .2) { s.shelf.gain.setTargetAtTime(H, t, .07); p.H = H; } if (abs(W - p.W) > .1) { s.warm.gain.setTargetAtTime(W, t, .1); p.W = W; } p.near = talking(p.seat) * (1 - ease(5, 14, de)) * g10(p.db); p.first = false; }
  // The land answers only a call, and only in the open
  function echo(p, dt, x, y, z, out) { if (!desk) return; if (!p.slap) { if (p.lo < .15 || out < .1) return; let s = slaps.find(s => !s.who); if (!s) { if (slaps.length >= 3) return; slaps.push(s = new Slap(E)); } s.take(desk, p === me ? ME : p.seat, p); p.slap = s; stats.echoes++; }
    p.slap.tick(dt, L, heightAt, hardAt, p.lo, x, y, z, -sin(p.yaw), -cos(p.yaw), g10(LEVEL + (p === me ? 1 : 4)) * (E.speakers || loudsp ? (p === me ? .3 : 1) : 1), out); if (p.slap.quiet > 3.2) { p.slap.drop(desk); p.slap = null; } }

  function update(dt) { if (!E.ctx || !(dt > 0)) return; frame++; const t = E.ctx.currentTime; for (let i = leaving.length - 1; i >= 0; i--) if (t >= leaving[i].until) gone(leaving[i]); if ((slow += dt) > .5) { slow = 0; if (list.length || mic.stream) open(); for (let i = 0; i < list.length; i++) { const p = list[i]; if (p.src && p.track && p.stream.getAudioTracks()[0] !== p.track) detach(p); if (!p.src) attach(p); } hear(); if (speakersWere !== (E.speakers || loudsp)) { speakersWere = E.speakers || loudsp; for (const s of strips) if (s) s.pan.panningModel = speakersWere ? 'equalpower' : 'HRTF'; } }
    if (!list.length && !me.slap && !me.loud && !ctx.net?.me?.loud) { if (E.duck) E.setDuck(0); return; } const out = (1 - clamp(room(), 0, 1)) * (1 - E.dive); let close = 0, live = 0;
    for (let i = 0; i < list.length; i++) { const p = list[i]; tick(p, dt); if (p.live) { live++; if (p.near > close) close = p.near; } if (p.slap || p.lo > .1 && p.live) echo(p, dt, L.x + p.dx, p.y, L.z + p.dz, out * (p.live && !p.muted ? 1 - p.un : 0) * g10(p.db * .5)); const q = ctx.net?.peers?.get?.(p.id)?.subject; if (q) q.talk = p.live ? talking(p.seat) : 0; } stats.live = live;
    const own = ctx.net?.me?.loud; if (own !== undefined) { me.loud = clamp(+own || 0, 0, 1); me.yaw = ctx.player?.yaw ?? me.yaw; } me.lo += (me.loud - me.lo) * (1 - exp(-dt / .12)); if (me.lo < .004) me.lo = 0; if (me.slap || me.lo > .1 && mic.state === 'on') echo(me, dt, L.x, L.y, L.z, mic.muted ? 0 : out);
    bow += ((close > .12 ? min(1, close * 2.2) : 0) - bow) * (close > .12 ? 1 : 1 - exp(-dt / .7)); E.setDuck(bow < .04 ? 0 : bow);
    // Loudspeakers: while you speak the others step back, so that what is left of them in your microphone is small. Echo cancelling is weakest exactly then
    if ((E.speakers || loudsp || mic.leaks) && level('me') > .2) hold = .3; else hold -= dt; const want = volume * (hold > 0 ? .3 : 1); if (abs(want - others) > .004) { const down = want < others; others = want; E.vox.gain.setTargetAtTime(1.15 * want, t, down ? .04 : .18); E.voxWet.gain.setTargetAtTime(want, t, down ? .04 : .18); } }
  let speakersWere = !!E.speakers;

  // ---------------------------------------------------------------- your own microphone. Only start() opens it, and only a person calls start()
  let meter = null, turn = 0, heardFrom = null, booth = null, probe = null; const wave_ = new Float32Array(2048), media = () => globalThis.navigator?.mediaDevices;
  const mic = { state: 'off', stream: null, send: null, muted: false, leaks: false, device: null, wish: null,
    // another microphone: null = whatever the system uses. The list has names only after the browser has said yes once
    async list() { try { return (await media().enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId !== 'communications').map(d => ({ id: d.deviceId, name: d.label })); } catch { return []; } },
    // the raw microphone right now: { rms, peak } in dB below full scale, or null
    look() { if (!probe || mic.muted) return null; probe.getFloatTimeDomainData(wave_); let e = 0, p = 0; for (let i = 0; i < 2048; i++) { const v = wave_[i]; e += v * v; if (v > p) p = v; else if (-v > p) p = -v; } return { rms: 10 * Math.log10(e / 2048 + 1e-12), peak: 20 * Math.log10(p + 1e-6) }; },
    async choose(id) { mic.wish = id && id !== 'default' ? id : null; if (mic.state !== 'on') return false; drop(); return ask(++turn); },
    async start() { if (mic.state === 'on' || mic.state === 'asking') return mic.state === 'on'; E.start(); E.resume(); if (!media()?.getUserMedia) { tell('none'); return false; } return ask(++turn); },
    stop() { turn++; drop(); tell('off'); }, mute(on = !mic.muted) { mic.muted = !!on; if (mic.stream) for (const q of mic.stream.getAudioTracks()) q.enabled = !mic.muted; if (mic.send) for (const q of mic.send.getAudioTracks()) q.enabled = !mic.muted; tell(mic.state); return mic.muted; } };
  const tell = s => { mic.state = s; ctx.events?.emit?.('voice-mic', { state: s, stream: mic.stream, muted: mic.muted }); };
  async function ask(n) { tell('asking'); let s; try { s = await media().getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1, sampleRate: { ideal: 48000 }, ...(mic.wish ? { deviceId: { exact: mic.wish } } : {}) }, video: false }); } catch (e) { if (n === turn && mic.wish && /NotFound|Overconstrained/.test(e?.name)) { mic.wish = null; return ask(n); } if (n === turn) tell(/NotAllowed|Security/.test(e?.name) ? 'blocked' : 'none'); return false; }
    if (n !== turn) { for (const q of s.getTracks()) q.stop(); return false; } const q = s.getAudioTracks()[0]; mic.stream = s; { const o = q.getSettings?.() ?? {}; mic.leaks = o.echoCancellation === false; mic.device = { id: o.deviceId ?? null, name: q.label ?? '', rate: o.sampleRate ?? 0 }; } q.enabled = !mic.muted; q.onended = () => { if (n === turn && mic.stream === s) lost(); }; open(); await Promise.race([coming, new Promise(r => setTimeout(r, 1500))]); if (n !== turn) return false; hear(); mic.send ??= s; tell('on'); return true; }
  function drop() { const s = mic.stream; mic.stream = mic.send = mic.device = null; unhear(); if (s) for (const q of s.getTracks()) { q.onended = null; q.stop(); } }
  // Pulled out while in use: go on with the microphone that is left, once. If there is none, or it was forbidden, it stays off until somebody presses the button again
  function lost() { drop(); ask(++turn); }
  function hear() { if (!desk || !mic.stream || heardFrom === mic.stream) return; unhear(); heardFrom = mic.stream; meter = E.ctx.createMediaStreamSource(mic.stream);
    probe = E.ctx.createAnalyser(); probe.fftSize = 2048; meter.connect(probe);
    // The booth. The desk takes out rumble and room, and brings every microphone to the same level before anything is packed for the way: the quiet and far ones up, the loud ones down.
    // Then what makes a voice clear: less of the boxy sound of a room at 300 Hz, more of the consonants at 3.4 kHz, a little air on top
    const c = E.ctx, F = (type, f, g, q = .8) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.gain.value = g; b.Q.value = q; return b; }, out = c.createMediaStreamDestination(); out.channelCount = 1; booth = [F('peaking', 300, -2.5, .9), F('peaking', 3400, 3.5, .75), F('highshelf', 8500, 2.5), c.createDynamicsCompressor(), out]; const L4 = booth[3]; L4.threshold.value = -9; L4.knee.value = 4; L4.ratio.value = 12; L4.attack.value = .002; L4.release.value = .09;
    meter.connect(desk, 0, ME); desk.connect(booth[0], ME); for (let i = 0; i < 4; i++) booth[i].connect(booth[i + 1]); mic.send = out.stream; for (const q of mic.send.getAudioTracks()) { q.enabled = !mic.muted; try { q.contentHint = 'speech'; } catch {} } }
  function unhear() { if (booth) { try { desk?.disconnect(booth[0], ME); } catch {} for (const n of booth) try { n.disconnect(); } catch {} booth = null; } probe = null; if (meter) { try { meter.disconnect(); } catch {} meter = null; } heardFrom = null; levels[ME] = 0; }

  E.company = () => list.length > 0 || mic.state === 'on';                                // friends are heard on while the window is hidden, only nature goes quiet
  return { add, remove, place, level, mic, setVolume(v) { volume = clamp(+v || 0, 0, 1.5) ** 1.7; }, mutePerson(id, on = true) { const p = by.get(id); if (p) p.muted = !!on; }, loudspeakers(on = true) { loudsp = !!on; }, get people() { return list; }, get ready() { return open(); }, get levelled() { return !!desk; }, slaps, stats, update,
    dispose() { mic.stop(); for (const p of [...list]) remove(p.id); for (const l of [...leaving]) gone(l); if (me.slap && desk) me.slap.drop(desk); if (desk) { desk.port.postMessage({ stop: true }); desk.disconnect(); desk = null; } E.company = null; } };
}

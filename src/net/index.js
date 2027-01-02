// Walking together. See docs/MULTIPLAYER.md.
//   links.js finds people and holds the lines   state.js + motion.js: a person in 38 bytes, and smooth again   moments.js: the things one does together   ( the menu is src/ui/together.js )
// Every browser walks its own walker and only tells the others where it is. So nobody ever waits for the network to move, and nobody can be moved by it.
//   ctx.net: { on, ready, host, me, room, link, peers: Map id -> Peer, start() host my walk, join( link or code ) visit a friend's, code ( six signs ), leave(), send( type, data, to ), nearby( x, z, r ), nameOf( id ), pace, goTo( id ) }
// Events: net-join { id, name }, net-leave { id, name }, net-host { id, me }, net-state { on, why }
import { wrapD, wrap } from '../world/wrap.js'; import { Links } from './links.js'; import { Motion } from './motion.js'; import { makeState, pack, unpack, MAX } from './state.js'; import { createMoments } from './moments.js'; import { cleanName, codeOf, newCode, shortOf, ROOM } from './words.js';
import { settings, setPace, myPace } from '../core/settings.js'; import { BASE } from '../core/paths.js'; import { GAIT } from '../player/gait.js'; import { near } from '../player/near.js';
export const SERVER = import.meta.env.VITE_ROOMS || (import.meta.env.DEV ? `ws://${globalThis.location?.hostname ?? 'localhost'}:8787` : '');
const ABC = 'abcdefghjkmnpqrstuvwxyz23456789', word = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => ABC[b % ABC.length]).join(''), clamp = (x, a, b) => x < a ? a : x > b ? b : x, lerp = (a, b, k) => a + (b - a) * k;
const STEP = 50, REST = 200, SOLID = { moving: .27, still: .20, tall: 1.72 }, DEF = ['#e9e2d0', '#4a3b2e', '#8a7a62', '#6d3b2a'], HEX = /^#[0-9a-f]{6}$/i;
const beatD = (a) => { a = (a + 32) % 64; return a < 0 ? a + 32 : a - 32; };
export const myLook = () => ({ outfit: settings.outfit | 0, colors: settings.dress?.[settings.outfit | 0] ?? null, skin: settings.skin });
const cleanLook = (l, outfits) => { const n = outfits?.length ?? 4, o = clamp(l?.outfit | 0, 0, n - 1), d = outfits?.[o]?.colors ?? DEF; return { outfit: o, colors: d.map((c, i) => HEX.test(l?.colors?.[i] ?? '') ? l.colors[i] : c), skin: Number.isFinite(l?.skin) ? clamp(l.skin, 0, 1) : .3 }; };

class Peer {
  constructor(id, look) {
    this.id = id; this.motion = new Motion(); this.raw = makeState(); this.out = makeState(); this.beat = 0; this.known = false; this.figure = null; this.post = null; this.seat = null; this.heard = 0; this.wake = 0; this.was = 0; this.slip = 0; this.quiet = false;
    this.subject = { id, name: '', self: false, look, p: { x: 0, y: 0, z: 0 }, v: { x: 0, z: 0 }, vy: 0, speed: 0, yaw: 0, pitch: 0, eye: 1.68, state: 'walk', bench: false, climb: 0, depth: 0, shown: false, gait: { moving: false, step: 0, phase: 0, short: 1, contact: (r) => 1 - lerp(GAIT.contactWalk, GAIT.contactRun, r) }, act: { id: '', t: 0, x: 0, y: 0, z: 0, power: 0 }, hold: '', loud: 0, talk: 0, away: false };
  }
  // false until the first packet has come
  show(now, dt, eye) {
    const o = this.out, s = this.subject, b0 = o.beat; if (!this.motion.show(now, dt, o, eye)) return false; if (this.motion.jump) this.beat = o.beat; else this.beat += beatD(o.beat - b0); s.jumped = this.motion.jump;
    s.p.x = o.x; s.p.y = o.y; s.p.z = o.z; s.v.x = o.vx; s.v.z = o.vz; s.vy = o.vy; s.speed = o.speed; s.yaw = o.yaw; s.pitch = o.pitch; s.eye = o.eye; s.state = o.state; s.bench = o.bench; s.climb = o.climb; s.depth = o.depth; s.hold = o.hold; s.shown = o.shown; s.loud = o.loud; s.away = o.away;
    const g = s.gait, A = s.act; g.moving = o.moving; g.step = Math.floor(this.beat); g.phase = this.beat - g.step; g.short = o.short; A.id = o.act; A.t = o.actT; if (o.act) { A.x = o.ax; A.y = o.ay; A.z = o.az; } return true;
  }
}

export async function create(ctx) {
  const { player, events, u } = ctx, { body, rig, gait, seat } = player, W = player.world, peers = new Map(), mine = makeState(), buf = new ArrayBuffer(MAX), outfits = () => ctx.people?.OUTFITS;
  let links = null, own = true, got = false, mapAt = 0, sentAt = 0, clockAt = 0, cut = 0, visit = false; const was = { x: 0, y: 0, z: 0, ok: false }, sent = { key: '', yaw: 0, pitch: 0 }, me = {}; const doorWas = [], doors = () => player.doors ?? [];
  const store = (() => { try { const s = JSON.parse(sessionStorage.getItem('mw.me')); if (s?.id?.length === 8 && s.key) return s; } catch {} const s = { id: word(8), key: word(24) }; try { sessionStorage.setItem('mw.me', JSON.stringify(s)); } catch {} return s; })();   // a reload stays the same person
  Object.assign(me, { id: store.id, act: { id: '', t: 0, x: 0, y: 0, z: 0, end: 0 }, hold: '', shown: false, loud: 0 });
  const note = {}, on = (type, fn) => { note[type] = fn; };                       // what a friend's note does here: note[ type ]( peer, data )
  const net = ctx.net = { get moments() { return moments; }, me, peers, room: null, ready: false, server: SERVER, state: 'off', why: '', get on() { return !!links; }, get host() { return !!links && links.host === me.id; }, get hostId() { return links?.host ?? null; }, get code() { return shortOf(net.room); }, get link() { return net.room ? `${location.origin}${BASE}#walk=${shortOf(net.room)}` : ''; }, get guest() { return !!links && !own; }, get links() { return links; },
    send: (type, data = null, to = null) => links?.tell(to, { [type]: data ?? 1 }), hear: on, nameOf: (id) => id === me.id ? myName() : peers.get(id)?.subject.name || 'Somebody',
    nearby(x, z, r) { for (const p of peers.values()) if (p.known && Math.hypot(wrapD(p.subject.p.x - x), wrapD(p.subject.p.z - z)) < r) return true; return false; },
    start: () => go(ROOM + newCode(), false), join(text, asGuest = true) { const c = codeOf(text); if (!c) return false; if (c === net.room) return true; go(c, asGuest); return true; }, leave, goTo, dressed: () => net.send('look', { name: myName(), look: myLook() }), paced: () => { if (net.host) { setPace(null); net.send('pace', myPace()); } } };
  const myName = () => cleanName(settings.name) || 'A traveller', say = (state, why = '') => { net.state = state; net.why = why; events.emit('net-state', { on: !!links, state, why }); };

  // ---------------------------------------------------------------- coming and going
  function go(room, guest) {
    if (!SERVER) { say('off', 'none'); return; } if (links) leave(); net.room = room; net.ready = false; visit = guest; own = !guest; got = false; say('looking');
    links = new Links({ url: SERVER, room, id: me.id, key: store.key, on: {
      ready(hi) { if (!own && !got && !hi.people.length) { leave(); say('off', 'nobody'); return; }                                   // a visit needs somebody to visit: a wrong code, or the friend has gone
      if (!own && !net.ready && !got) events.emit('net-visit', { on: true }); net.ready = true; if (!hi.people.length) settled = true; say('on'); }, trouble(why) { if (why === 'server' && peers.size) return; if (why !== 'server') leave(); say(links ? 'looking' : 'off', why); },
      join({ id }) { const p = new Peer(id, cleanLook(null, outfits())); peers.set(id, p); hello(id); },
      anew(id) { const p = peers.get(id); if (!p) return; p.motion = new Motion(); p.known = false; hello(id); moments.welcome(id); },
      leave(id) { const p = peers.get(id); if (!p) return; peers.delete(id); part(p); if (p.subject.name) events.emit('net-leave', { id, name: p.subject.name }); },
      host(id) { const mineNow = id === me.id; if (mineNow) { setPace(null); net.send('pace', myPace()); } events.emit('net-host', { id, me: mineNow }); },
      direct() { links?.ping(); },
      state(id, view) { const p = peers.get(id); if (!p || !unpack(view, p.raw)) return; p.heard = performance.now(); p.motion.take(p.raw, p.heard); if (document.hidden) whileHidden(); },
      voice(id, stream) { ctx.voice?.add?.(id, stream); }, note(id, n) { const p = peers.get(id); if (!p || !n || typeof n !== 'object') return; for (const k in n) try { note[k]?.(p, n[k]); } catch (e) { console.warn('note', k, e); } } } });
    try { sessionStorage.setItem('mw.room', JSON.stringify({ room, own })); } catch {} links.open(); links.mic(voiceTrack());
  }
  function leave() { if (!links) return; ctx.trail?.company?.([], 0); const l = links, back = !own && net.ready; links = null; l.close(); for (const p of peers.values()) part(p); peers.clear(); net.room = null; net.ready = settled = false; moments.stop(); setPace(null); try { sessionStorage.removeItem('mw.room'); if (location.hash) history.replaceState(null, '', location.pathname + location.search); } catch {} own = true; got = false; say('off'); if (back) events.emit('net-visit', { on: false }); }
  function part(p) { ctx.people?.remove?.(p.id); ctx.voice?.remove?.(p.id); if (p.post) W.remove(p.post); if (p.seat) p.seat.taken = false; p.post = p.seat = p.figure = null; }
  const voiceTrack = () => (ctx.voice?.mic?.send ?? ctx.voice?.mic?.stream)?.getAudioTracks?.()[0] ?? null; net.voiceChanged = () => links?.mic(voiceTrack()); events.on('voice-mic', net.voiceChanged);   // another microphone is another track
  // everything a newcomer has to know. Whoever has been here for a while tells the state of the world as well: the host may be the one who has just loaded the page again
  let settled = false; function hello(id) { const o = { name: myName(), look: myLook() }; if (settled) Object.assign(o, world()); const c = ctx.map?.chart; if (c && (own || got)) { o.map = c.whole_(); o.walk = own ? { name: ctx.walks?.now?.name ?? '', of: myName() } : ctx.visiting ?? null; } links.tell(id, { hello: o }); }
  // one walk, one map: what anybody finds is on everybody's sheet, and the host keeps it
  function learn(p, d, first) { const c = ctx.map?.chart; if (!c || !d) return; const r = c.merge(d, first); if (first) return; for (const id of r.names) events.emit('net-found', { who: p.subject.name, id }); for (const id of r.rests) events.emit('net-found', { who: p.subject.name, id, bench: true }); }
  on('map', (p, d) => { if (own || got) learn(p, d, false); });
  const world = () => ({ pace: myPace(), time: u.time.value, doors: doors().map((d) => +d.target.toFixed(3)), wet: +u.wetness.value.toFixed(3) });
  on('hello', (p, d) => { const s = p.subject; s.name = cleanName(d.name) || 'A traveller'; s.look = cleanLook(d.look, outfits()); p.figure?.setLook?.(s.look); adopt(p, d); if (d.map) { learn(p, d.map, !own && !got); if (!own) { got = true; if (d.walk && typeof d.walk === 'object') { ctx.visiting = { name: String(d.walk.name ?? '').slice(0, 40), of: cleanName(d.walk.of) }; events.emit('net-state', { on: true, state: net.state, why: '' }); } } } if (!p.met) { p.met = true; events.emit('net-join', { id: p.id, name: s.name }); moments.welcome(p.id); } });
  on('look', (p, d) => { p.subject.name = cleanName(d.name) || p.subject.name; p.subject.look = cleanLook(d.look, outfits()); p.figure?.setLook?.(p.subject.look); });
  on('pace', (p, v) => { if (p.id === links?.host && Number.isFinite(v)) setPace(clamp(v, .8, 5)); });
  on('weather', (p, d) => { if (p.id === links?.host) ctx.startWeather?.(String(d.id), clamp(+d.bearing || 0, -7, 7), true); });
  on('door', (p, [i, target]) => { const d = doors()[i]; if (!d || !Number.isFinite(target)) return; turnDoor(d, i, target); });
  on('clock', (p, t) => { if (p.id === links?.host) clock(t + (links.people.get(p.id)?.rtt ?? 0) / 2000); });
  function turnDoor(d, i, target) { target = clamp(target, -3, 3); if (!!d.target !== !!target) events.emit('door', { x: d.x, y: d.y + 1, z: d.z, id: d.id, open: !!target }); d.target = target; d.wait = 1.5; doorWas[i] = target; if (Math.hypot(wrapD(d.x - body.p.x), wrapD(d.z - body.p.z)) > 13) { d.angle = target; d.v = 0; d.place(); } }   // a door out of sight simply stands as it stands
  // one wind for all: gusts, waves and swaying trees come from the clock. Far off: jump once ( on arrival ). A little off: run a hair faster or slower
  let slew = 0; function clock(t) { const e = t - u.time.value; if (Math.abs(e) > .6) { u.time.value += e; u.timePrev.value += e; slew = 0; events.emit('clock', e); } else slew = Math.abs(e) > .015 ? e : 0; }
  function adopt(p, d) { if (p.id === links?.host && Number.isFinite(d.pace)) setPace(clamp(d.pace, .8, 5)); if (settled || !Number.isFinite(d.time)) return; settled = true; if (Number.isFinite(d.time)) clock(d.time + (links.people.get(p.id)?.rtt ?? 0) / 2000); if (Array.isArray(d.doors)) d.doors.forEach((t, i) => { const q = doors()[i]; if (q && Number.isFinite(t) && Math.abs(q.target - t) > .01) turnDoor(q, i, t); }); }
  events.on('weather', (e) => { if (net.host && !e.told) net.send('weather', { id: e.id, bearing: e.bearing }); });
  events.on('teleport', () => { cut++; was.ok = false; }); events.on('wrap', (e) => { was.x += e.dx; was.z += e.dz; for (const p of peers.values()) p.motion.shift(e.dx, e.dz); });
  events.on('settings', () => { if (net.host) net.send('pace', myPace()); });

  // ---------------------------------------------------------------- beside a friend: where there is room for a body, and looking the way they look
  // arriving: several may come at the same moment and cannot see each other yet, so each begins with a place of its own
  const ROUND = [[1.5, .3], [-1.5, .3], [1.6, -.8], [-1.6, -.8], [0, -1.8], [0, 1.8], [2.6, 0], [-2.6, 0], [1.2, -2.4], [-1.2, -2.4], [1.3, 2.3], [-1.3, 2.3]];
  function goTo(id, arriving = false) {
    const s = peers.get(id)?.subject, n0 = arriving ? Math.max(0, (links?.slot ?? 1) - 1) : 0; if (!s || !peers.get(id).known) return false; const c = Math.cos(s.yaw), n = Math.sin(s.yaw), f = W.layer; let at = null;
    for (let i = 0; i < ROUND.length; i++) { const [r, b] = ROUND[(i + n0) % ROUND.length], x = s.p.x + c * r + n * b, z = s.p.z - n * r + c * b, o = W.stand(x, z, s.p.y, 1.2, true); if (o && Math.abs(o.y - s.p.y) < 1.2 && !net.nearby(o.x, o.z, .7)) { at = { x: o.x, y: o.y, z: o.z }; break; } } W.layer = f; at ??= { x: s.p.x + c * 1.5, y: s.p.y, z: s.p.z - n * 1.5 };
    player.place(at.x, at.z, s.yaw, 0, at.y); events.emit('teleport'); return true;
  }

  // ---------------------------------------------------------------- my own state
  function fill(dt) {
    const p = body.p, s = mine, k = 1 - Math.exp(-14 * dt); if (was.ok) { const q = 1 / Math.max(dt, 1e-3), vx = (p.x - was.x) * q, vy = (p.y - was.y) * q, vz = (p.z - was.z) * q; if (Math.hypot(vx, vy, vz) > 45) { cut++; s.vx = s.vy = s.vz = 0; } else { s.vx += (vx - s.vx) * k; s.vz += (vz - s.vz) * k; s.vy += (vy - s.vy) * k; } } else s.vx = s.vy = s.vz = 0;
    was.x = p.x; was.y = p.y; was.z = p.z; was.ok = true; const X = player.shadowPose, act = me.act;
    s.x = p.x; s.y = p.y; s.z = p.z; s.yaw = rig.yaw.x; s.pitch = rig.pitch.x; s.eye += (clamp(rig.pose.y - p.y, .1, 2.5) - s.eye) * k; s.state = X.state; s.bench = seat.active && (seat.kind === 'bench' || seat.kind === 'top' || seat.kind === 'edge'); s.moving = gait.moving; s.beat = gait.step + gait.phase; s.short = gait.short; s.depth = body.depth; s.climb = body.act.on ? clamp(body.act.k, 0, 1) : 0; s.away = document.hidden; s.loud = me.loud; s.hold = me.hold; s.shown = me.shown; s.cut = cut;
    if (act.id) { act.t += dt; if (act.t > act.end) act.id = ''; } s.act = act.id; s.actT = act.t; s.ax = act.x; s.ay = act.y; s.az = act.z;
  }
  // twenty times a second while something moves, five while one stands and looks at the view, at once when something begins or ends
  function tell(now) {
    const s = mine, key = `${s.state}${s.bench}${s.moving}${s.away}${s.loud}${s.hold}${s.shown}${s.act}${s.cut}`, busy = s.moving || Math.abs(s.vx) + Math.abs(s.vy) + Math.abs(s.vz) > .02 || Math.abs(s.yaw - sent.yaw) + Math.abs(s.pitch - sent.pitch) > .004 || s.act || s.state === 'swim' || now - sent.moved < 600, due = now - sentAt; if (busy && !(now - sent.moved < 600)) sent.moved = now; else if (s.moving) sent.moved = now;
    if (due < (key !== sent.key ? 12 : busy ? STEP - 4 : REST)) return; sentAt = now; sent.key = key; sent.yaw = s.yaw; sent.pitch = s.pitch; s.t = now >>> 0; s.seq = (s.seq + 1) & 65535; links.fast(buf, pack(s, buf));
  }

  // ---------------------------------------------------------------- the others
  function shape(p, dt, now) {
    const s = p.subject, me_ = body.p; if (!p.figure && ctx.people) p.figure = ctx.people.add(s) ?? null;
    // solid. Whoever walks is stopped by whoever stands, and a standing person is not shoved about by a touch: on each machine the walking side feels the wider body
    const r = s.state === 'lie' ? .12 : body.wantMove || body.gspeed > .2 ? SOLID.moving : SOLID.still, tall = s.state === 'sit' ? s.eye + .12 : s.state === 'lie' ? .3 : Math.min(SOLID.tall, s.eye + .1), y0 = s.state === 'sit' && s.bench ? s.p.y - .1 : s.p.y;
    if (!p.post) p.post = W.addPerson(p.id, s.p.x, s.p.z, r, y0, y0 + tall); else W.movePerson(p.post, s.p.x, s.p.z, r, y0, y0 + tall);
    // the seat they sit on is theirs: the next one sits beside them
    const sits = s.state === 'sit' && s.bench; if (sits && !p.seat && Math.abs(s.vy) + s.speed < .3) { let best = .75; for (const L of [ctx.seats, W.seats]) for (const q of L ?? []) { const d = Math.hypot(wrapD(q.x - s.p.x), wrapD(q.z - s.p.z)); if (d < best && Math.abs(q.y - s.p.y) < 1) { best = d; p.seat = q; } } if (p.seat) { p.seat.taken = true; beside(p.seat); } } else if (!sits && p.seat) { p.seat.taken = false; p.seat = null; }
    // a slide is heard, and it ends in a rustle
    if (s.state === 'slide' && s.speed > .8) { if ((p.slip -= dt) < 0) { const loose = /gravel|scree|stone|grit|rock/.test(W.support(s.p.x, s.p.z, s.p.y + .5, W.pr).surface); p.slip = clamp(.62 - .03 * s.speed, .3, .6); events.emit('other-sound', { id: p.id, name: loose ? 'scree' : 'slide', x: s.p.x, y: s.p.y + .2, z: s.p.z, gain: clamp(s.speed / 4, .3, 1.7), opts: { rate: .85 + .03 * Math.min(s.speed, 12) } }); } } else p.slip = 0;
    // water closes round their legs too
    const d = Math.hypot(s.p.x - me_.x, s.p.z - me_.z); if (d < 60) { if (s.depth > .04 && s.speed > .25 && (p.wake -= dt) < 0) { p.wake = .11; ctx.water?.disturb?.(s.p.x + (Math.random() - .5) * .2, s.p.z + (Math.random() - .5) * .2, .10 + Math.min(.2, s.depth * .2), Math.min(.05, .012 + .012 * s.speed)); } const deep = s.depth; if (deep > .4 && p.was < .15 && s.vy < -1.6 || deep > .5 && p.fell > 2 && p.was < .3) { events.emit('other-splash', { id: p.id, x: s.p.x, y: s.p.y + deep, z: s.p.z, speed: Math.max(-s.vy, p.fell ?? 0), kind: 'plunge' }); ctx.water?.disturb?.(s.p.x, s.p.z, .45, .11); ctx.water?.drops?.burst?.(s.p.x, s.p.y + deep, s.p.z, 60, { power: 2, r: .25, up: 1.6, size: .004 }); } p.was = deep; p.fell = s.state === 'air' ? Math.max(0, -s.vy) : 0; }
    const m = p.figure?.mouth; ctx.voice?.place?.(p.id, m?.x ?? s.p.x, m?.y ?? s.p.y + s.eye - .1, m?.z ?? s.p.z, s.yaw, { loud: s.loud, under: s.state === 'swim' && s.eye < s.depth - .05 }); s.talk = ctx.voice?.level?.(p.id) ?? 0;
  }
  // a bench has room for two or three: places left and right of a taken one, if the same bench goes on there
  const extra = []; function beside(q) {
    if (q.live || q.moving || q.beside) return; q.beside = true; const c = Math.cos(q.yaw), n = Math.sin(q.yaw); for (const o of [.62, -.62]) { const x = near(q.x, body.p.x) + c * o, z = near(q.z, body.p.z) - n * o, f = W.support(x, z, q.y + .25, W.pr); if (Math.abs(f.y - q.y) > .12 || (ctx.seats ?? []).some((s) => Math.hypot(wrapD(s.x - x), wrapD(s.z - z)) < .4)) continue; const s = { x: wrap(x), y: q.y, z: wrap(z), yaw: q.yaw, h: q.h, text: 'sit beside them', beside: true, near: q }; Object.defineProperty(s, 'taken', { get: () => !q.taken || s._t, set: (v) => { s._t = v; } }); (ctx.seats ??= []).push(s); extra.push(s); }
  }

  // grass gives way to them as it does to me, where I can see it: within eight metres
  const nearMe = []; function company(e) { const T = ctx.trail; if (!T?.company) return; nearMe.length = 0; for (const p of peers.values()) if (p.known) { const s = p.subject; s.far = Math.hypot(s.p.x - e.x, s.p.z - e.z); if (s.far < 9) { let i = nearMe.length; while (i > 0 && nearMe[i - 1].far > s.far) i--; nearMe.splice(i, 0, s); } } T.company(nearMe, Math.min(4, nearMe.length)); }
  events.on('other-step', (e) => { if (Math.hypot(e.x - body.p.x, e.z - body.p.z) < 9) ctx.trail?.trod?.(e.x, e.z); });

  // A hidden window draws nothing, but its walker is still there: seated, breathing, and heard by nobody
  let hid = 0; function whileHidden() { const now = performance.now(); if (now - hid < 900) return; hid = now; if (!links) return; fill(.9); mine.vx = mine.vz = mine.vy = 0; mine.moving = false; mine.away = true; mine.t = now >>> 0; mine.seq = (mine.seq + 1) & 65535; links.fast(buf, pack(mine, buf)); }
  setInterval(() => { if (document.hidden) whileHidden(); }, 1000); let slept = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) { slept = performance.now(); return; } if (links && slept) { const e = (performance.now() - slept) / 1000; u.time.value += e; u.timePrev.value += e; events.emit('clock', e); } was.ok = false; for (const p of peers.values()) p.motion.fresh = true; });   // no pictures, no clock: the wind of the others went on meanwhile addEventListener('pagehide', () => { if (links) { const l = links; l.live = false; l.ws?.close(1000); } });

  const moments = createMoments(ctx, net, { peers, me, mine, on });
 
  addEventListener('mw-launch', (e) => { const c = codeOf(e.detail?.hash); if (c && c !== net.room) go(c, true); }); addEventListener('hashchange', () => { const c = codeOf(location.hash); if (c && c !== net.room && ctx.entered) go(c, true); });
  return { name: 'net', net, moments, update(dt) {
    if (performance.now() - mapAt > 1000) { mapAt = performance.now(); const n = ctx.map?.chart?.fresh?.(); if (n && links && peers.size) net.send('map', n); }
    if (!links) { moments.update(dt); return; } const now = performance.now(), eye = body.p; fill(dt); tell(now);
    if (slew) { const k = clamp(slew, -.06 * dt, .06 * dt); u.time.value += k; slew = Math.abs(slew) > Math.abs(k) + 1e-4 ? slew - k : 0; }
    for (const p of peers.values()) { const first = !p.known; if (!p.show(now, dt, eye)) continue; p.known = true; shape(p, dt, now); if (first && visit && (p.id === links?.host || peers.size === 1)) { visit = false; goTo(p.id, true); events.emit('net-arrived', p.id); } if (now - p.heard > 6000) p.subject.away = true; }
    company(eye); const D = doors(); for (let i = 0; i < D.length; i++) { const t = D[i].target; if (doorWas[i] === undefined) doorWas[i] = t; else if (Math.abs(t - doorWas[i]) > .01) { doorWas[i] = t; net.send('door', [i, +t.toFixed(3)]); } }
    if (now - clockAt > 3000) { clockAt = now; links.ping(); if (net.host) net.send('clock', u.time.value); } moments.update(dt);
  }, dispose() { leave(); } };
}

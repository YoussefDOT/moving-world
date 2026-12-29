// journey.js - going from one walk to another, visiting a friend's, and travelling between benches. Nothing here is magic: the eyes close for a moment, and a while later one is there.
//   ctx.journey = { open( id ), begin(), visit(), home(), travel( bench id ), put( spot ), veil }
import { benchById, benchAt, seatOf } from '../places/benches.js'; import { near } from '../player/near.js';
export const storeOf = (walks, id) => ({ get: () => walks.all.get(id)?.chart ?? null, set: (v) => { const r = walks.all.get(id); if (r) r.chart = v; } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function createJourney(ctx, saver, veil) {
  const { player, events, walks } = ctx, chart = () => ctx.map?.chart; let away = false;
  const put = (s) => { if (ctx.map) ctx.map.toggle = false; player.place(s.x, s.z, s.yaw ?? 0, s.pitch ?? 0, s.y); events.emit('teleport'); };
  const api = ctx.journey = { put, veil, busy: false,
    /** go on with a walk */
    open(id) { saver.save(true); walks.guest = false; const r = walks.all.get(id); if (!r) return null; if (id !== walks.id || api.fresh) { chart()?.swap(storeOf(walks, id)); api.fresh = false; } walks.take(id); put(r); saver.on = true; events.emit('walk', r); return r; },
    /** a new one, from the first bench */
    begin() { const r = walks.add({ ...ctx.firstBench }); walks.put(r.id); return api.open(r.id); },
    /** on somebody else's walk: their map, their benches. Mine is put away and waits */
    visit() { saver.save(true); walks.guest = true; ctx.visiting = null; chart()?.swap(null); api.fresh = true; },
    home() { ctx.visiting = null; const r = walks.mine; if (r) api.open(r.id); else { walks.guest = false; chart()?.swap(null); events.emit('no-walk'); } },
    async travel(id) {
      const b = benchById[id], s = b && seatOf(b, ctx.seats); if (!s || api.busy) return false; const why = ctx.quest?.travel(); if (why) { ctx.quest.hud.tell(why); return false; } api.busy = true;
      try {
        await veil.shut('A while later', b.name); const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw); put({ x: s.x + fx * .5, z: s.z + fz * .5, yaw: s.yaw, pitch: 0, y: s.y - (s.h ?? .45) }); player.seat.quiet = 9; player.use.rest(s);
        for (let i = 0; i < 400 && player.seat.active && player.seat.state !== 'seated'; i++) player.seat.update(1 / 30); player.rig.pitch.set(player.rig.pitchT); events.emit('travelled', b); saver.save(true); await sleep(650);
      } finally { api.busy = false; } await veil.open(); return true;
    } };
  // a rest on a bench that has a name: it is on the map from now on
  events.on('sit', (e) => { if (!e.bench) return; const s = player.seat.spot, b = benchAt(near(s.x, 0), near(s.z, 0)); ctx.bench = b?.id ?? null; if (b && chart()?.settle(b.id)) events.emit('bench', { ...b, count: chart().rests.size }); }); events.on('stand', () => { ctx.bench = null; });
  events.on('net-visit', (e) => { if (e.on) { away = true; api.visit(); } else if (away) { away = false; api.home(); } });
  return api;
}

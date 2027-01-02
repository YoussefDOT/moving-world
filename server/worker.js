// The meeting point. One Durable Object per room: it knows who is here, who came first (the host), and passes notes between two people so that their browsers can connect directly.
// Movement and voices do not come through here, except for a pair of browsers that cannot reach each other: then a few small position packets per second do.
//
//   GET /room/<code>?id=&key=     WebSocket. id: 8 letters chosen by the browser, key: its secret, so nobody else can take that id over
//   GET /ice                      where browsers find their own address, plus a relay when TURN_KEY_ID and TURN_KEY_TOKEN are set as secrets
//
// text in     { to, ... }          passed on to that person as { from, ... }
//             { bye: 1 }           leaving for good. A connection that just breaks keeps its place for GRACE ms: a reload or a tunnel is not a goodbye
// text out    { hi: { id, slot, host, people: [ { id, slot, gone? } ] } }   { join: { id, slot } }   { left: id, host }   { full: true }
// binary      first byte: slot of the receiver on the way in, slot of the sender on the way out
import { DurableObject } from 'cloudflare:workers';
const GRACE = 9000, MAX = 12, TEXT = 64 * 1024, BIN = 512, RATE = 240;         // people ( PEOPLE in src/core/crowd.js ), bytes, bytes, messages per second and person: a newcomer calls eleven others at once, and without any direct line eleven times eight positions go through here
const CODE = /^[a-z0-9]{10,24}$/, ID = /^[a-z0-9]{8}$/, KEY = /^[a-z0-9]{16,40}$/;
const allowed = (req, env) => { const o = req.headers.get('Origin') ?? ''; return (env.ORIGINS ?? '').split(',').map((s) => s.trim()).includes(o) || env.DEV === '1' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o); };

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get('Origin') ?? '', head = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Cache-Control': 'no-store' };
    if (!allowed(req, env)) return new Response('not from here', { status: 403 });
    if (url.pathname === '/ice') return Response.json({ iceServers: await ice(env) }, { headers: head });
    const m = url.pathname.match(/^\/room\/([a-z0-9]+)$/); if (!m || !CODE.test(m[1])) return new Response('no such room', { status: 404, headers: head });
    if (req.headers.get('Upgrade') !== 'websocket' || !ID.test(url.searchParams.get('id') ?? '') || !KEY.test(url.searchParams.get('key') ?? '')) return new Response('bad request', { status: 400, headers: head });
    return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(req);
  },
};

// Cloudflare's address finder is free. The relay is used only if its owner has set it up, because past the free amount it costs money.
async function ice(env) {
  const list = [{ urls: ['stun:stun.cloudflare.com:3478'] }]; if (!env.TURN_KEY_ID || !env.TURN_KEY_TOKEN) return list;
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, { method: 'POST', headers: { Authorization: `Bearer ${env.TURN_KEY_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 21600 }) });
    if (!r.ok) return list; const { iceServers } = await r.json(); return Array.isArray(iceServers) ? iceServers : [iceServers];
  } catch { return list; }
}

export class Room extends DurableObject {
  constructor(state, env) { super(state, env); this.rate = new Map(); state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); }   // the pulse of a connection never wakes the room, so it costs nothing
  people(but) { const l = []; for (const ws of this.ctx.getWebSockets()) { if (ws === but || ws.readyState !== WebSocket.OPEN) continue; const a = ws.deserializeAttachment(); if (a && !a.gone) l.push({ ws, ...a }); } return l.sort((a, b) => a.at - b.at || a.slot - b.slot); }
  // those whose connection broke a moment ago
  async ghosts() { const m = await this.ctx.storage.list({ prefix: 'g:' }), t = Date.now(); return [...m.values()].filter((g) => g.until > t - 2000); }
  first(...lists) { return lists.flat().sort((a, b) => a.at - b.at || a.slot - b.slot)[0]?.id ?? null; }
  async fetch(req) {
    const q = new URL(req.url).searchParams, id = q.get('id'), key = q.get('key'); let here = this.people(), away = await this.ghosts(), at = Date.now(), slot = -1; here = this.people();
    const pair = new WebSocketPair(), [client, ws] = Object.values(pair), old = here.find((p) => p.id === id) ?? away.find((p) => p.id === id), refuse = (why) => { ws.accept(); ws.send(JSON.stringify(why)); ws.close(4000, 'refused'); return new Response(null, { status: 101, webSocket: client }); };
    if (old) { // the same browser again: it keeps its place, and stays host if it was
      if (old.key !== key) return refuse({ taken: true }); at = old.at; slot = old.slot; if (old.ws) { old.ws.serializeAttachment({ id, key, slot, at, gone: true }); try { old.ws.close(4001, 'replaced'); } catch {} here = here.filter((p) => p !== old); } else { away = away.filter((p) => p !== old); this.ctx.storage.delete('g:' + id); }
    } else { const all = [...here, ...away]; if (all.length >= MAX) return refuse({ full: true }); const used = new Set(all.map((p) => p.slot)); for (slot = 0; used.has(slot);) slot++; }
    this.ctx.acceptWebSocket(ws); ws.serializeAttachment({ id, key, slot, at });
    ws.send(JSON.stringify({ hi: { id, slot, host: this.first(here, away, [{ id, at, slot }]), people: [...here.map((p) => ({ id: p.id, slot: p.slot })), ...away.map((p) => ({ id: p.id, slot: p.slot, gone: true }))] } })); for (const p of here) this.tell(p.ws, { join: { id, slot } });
    return new Response(null, { status: 101, webSocket: client });
  }
  tell(ws, o) { try { ws.send(typeof o === 'string' ? o : JSON.stringify(o)); } catch {} }
  calm(ws, id) { const t = Date.now(), r = this.rate.get(id) ?? { t, n: 0 }; if (t - r.t > 1000) { r.t = t; r.n = 0; } r.n++; this.rate.set(id, r); if (r.n > RATE * 4) ws.close(4008, 'too much'); return r.n <= RATE; }
  webSocketMessage(ws, data) {
    const me = ws.deserializeAttachment(); if (!me || me.gone || !this.calm(ws, me.id)) return;
    if (typeof data !== 'string') { if (data.byteLength < 2 || data.byteLength > BIN) return; const b = new Uint8Array(data), to = this.people(ws).find((p) => p.slot === b[0]); if (!to) return; b[0] = me.slot; try { to.ws.send(b); } catch {} return; }
    if (data.length > TEXT) return; let m; try { m = JSON.parse(data); } catch { return; } if (m?.bye) { this.gone(ws, true); return; } if (typeof m?.to !== 'string') return;
    const to = this.people(ws).find((p) => p.id === m.to); if (!to) return; delete m.to; m.from = me.id; this.tell(to.ws, m);
  }
  async gone(ws, forGood = false) {
    const me = ws.deserializeAttachment(); if (!me || me.gone) return; ws.serializeAttachment({ ...me, gone: true }); this.rate.delete(me.id); const l = this.people(ws); if (!l.length) { if (!(await this.ghosts()).length) return; }
    if (forGood) { const host = this.first(l, await this.ghosts()); for (const p of l) this.tell(p.ws, { left: me.id, host }); return; }
    const until = Date.now() + GRACE; await this.ctx.storage.put('g:' + me.id, { id: me.id, key: me.key, slot: me.slot, at: me.at, until }); if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(until + 50);
  }
  // time is up for those who did not come back
  async alarm() {
    const m = await this.ctx.storage.list({ prefix: 'g:' }), t = Date.now(); let next = Infinity; const l = this.people(), stay = [], out = []; for (const g of m.values()) { if (g.until <= t) out.push(g); else { stay.push(g); next = Math.min(next, g.until); } } if (out.length) await this.ctx.storage.delete(out.map((g) => 'g:' + g.id));
    for (const g of out) if (!l.some((p) => p.id === g.id)) for (const p of l) this.tell(p.ws, { left: g.id, host: this.first(l, stay) }); if (next < Infinity) await this.ctx.storage.setAlarm(next + 50);
  }
  async webSocketClose(ws) { await this.gone(ws); try { ws.close(); } catch {} }
  async webSocketError(ws) { await this.gone(ws); }
}

// links.js - finds the others and holds one direct line to each of them. Knows nothing about walking.
//   const n = new Links( { url, room, id, key, on: { ready, join, leave, host, state, note, voice, trouble } } );  n.open()   n.close()
//   n.fast( ArrayBuffer, bytes )   to everybody, may get lost, never waits        n.tell( id | null, object )   to one or all, always arrives, in order
//   n.mic( MediaStreamTrack | null )                                              n.people: Map id -> { id, slot, direct, rtt }
// The room server only introduces people. If two browsers cannot reach each other, their packets go through it at a slower pace; voices need the direct line.
const FAST = 1, RELAY_MS = 125, GIVE_UP = 9000, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// speech in full width: 64 kbit/s as long as we are few, 40 when each voice has to go to many. It repairs small losses by itself. No pauses in sending: starting up again would swallow the first sound of a word
export const speech = (sdp) => sdp.replace(/a=rtpmap:(\d+) opus\/48000\/2\r\n/i, (m, pt) => m + (new RegExp(`a=fmtp:${pt} `).test(sdp) ? '' : `a=fmtp:${pt} minptime=10\r\n`)).replace(/a=fmtp:(\d+) ([^\r]*minptime=10[^\r]*)/, (m, pt, p) => `a=fmtp:${pt} ${p.split(';').filter((s) => !/usedtx|useinbandfec|maxaveragebitrate|maxplaybackrate|maxcapturerate|stereo/.test(s)).join(';')};useinbandfec=1;usedtx=0;maxaveragebitrate=64000;maxplaybackrate=48000;sprop-maxcapturerate=48000;stereo=0;sprop-stereo=0`);
export class Links {
  constructor({ url, room, id, key, on }) { Object.assign(this, { url, room, id, key, on }); this.people = new Map(); this.host = null; this.slot = -1; this.ws = null; this.live = false; this.track = null; this.ice = [{ urls: 'stun:stun.cloudflare.com:3478' }]; this.tries = 0; this.relayAt = 0; this.out = new Uint8Array(512); this.beat = 0; }
  async open() { this.live = true; try { const r = await fetch(this.url.replace(/^ws/, 'http') + '/ice', { signal: AbortSignal.timeout(4000) }); if (r.ok) this.ice = (await r.json()).iceServers; } catch { /* the usual one will do */ } if (this.live) this.meet(); }
  meet() {
    if (!this.live) return; const ws = this.ws = new WebSocket(`${this.url}/room/${this.room}?id=${this.id}&key=${this.key}`); ws.binaryType = 'arraybuffer'; let hello = false;
    ws.onmessage = ({ data }) => {
      if (ws !== this.ws) return; if (typeof data !== 'string') { const s = new Uint8Array(data)[0]; for (const p of this.people.values()) if (p.slot === s) { this.on.state(p.id, new DataView(data, 1)); break; } return; } if (data === 'pong') { this.beat = 0; return; }
      const m = JSON.parse(data); if (m.full || m.taken) { this.live = false; ws.close(); this.on.trouble(m.full ? 'full' : 'taken'); return; }
      if (m.hi) { hello = true; this.tries = 0; this.slot = m.hi.slot; const here = new Set(m.hi.people.map((p) => p.id)); for (const p of [...this.people.values()]) if (!here.has(p.id)) { if (p.direct) this.miss(p); else this.drop(p.id); } for (const p of m.hi.people) if (this.people.has(p.id)) this.people.get(p.id).slot = p.slot; else if (!p.gone) this.meetOne(p, true); this.setHost(m.hi.host); this.on.ready(m.hi); }
      else if (m.join) { const p = this.people.get(m.join.id); if (p) { p.slot = m.join.slot; clearTimeout(p.gone); } else this.meetOne(m.join, false); } else if (m.left) { this.drop(m.left); this.setHost(m.host); } else if (m.from) this.hear(m);
    };
    ws.onclose = async () => { if (ws !== this.ws || !this.live) return; clearInterval(this.pulse); if (!hello && this.tries >= 3) this.on.trouble('server'); const wait = Math.min(15000, 700 * 2 ** this.tries++); await sleep(wait + Math.random() * 400); if (ws === this.ws) this.meet(); };   // direct lines live on meanwhile
    clearInterval(this.pulse); this.pulse = setInterval(() => { if (ws.readyState !== 1) return; if (this.beat++ > 2) { this.beat = 0; ws.close(); return; } ws.send('ping'); }, 20000);
  }
  // the meeting point has forgotten somebody we are still talking to: they get a while to turn up there again
  miss(p) { clearTimeout(p.gone); p.gone = setTimeout(() => { if (this.people.get(p.id) === p) this.drop(p.id); }, 15000); }
  setHost(id) { if (id !== this.host) { this.host = id; this.on.host(id); } }
  sign(to, o) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ to, ...o })); }
  // the newcomer calls everybody who is there already
  meetOne({ id, slot }, caller) {
    const p = { id, slot, caller, pc: null, a: null, b: null, sender: null, direct: false, rtt: 0, born: performance.now(), wait: [], ear: false, polite: this.id < id, making: false }; this.people.set(id, p); this.dial(p); this.on.join(p); return p;
  }
  dial(p) {
    p.pc?.close(); const pc = p.pc = new RTCPeerConnection({ iceServers: this.ice, bundlePolicy: 'max-bundle' }); p.direct = false; p.dialled = performance.now(); p.notes = p.notes ?? [];
    const line = (ch) => { ch.binaryType = 'arraybuffer'; if (ch.label === 'move') { p.a = ch; ch.onmessage = (e) => this.on.state(p.id, new DataView(e.data)); } else { p.b = ch; ch.onmessage = (e) => { try { this.note(p, JSON.parse(e.data)); } catch (x) { console.warn('note', x); } }; } ch.onopen = () => { if (p.a?.readyState === 'open' && p.b?.readyState === 'open' && !p.direct) { p.direct = true; for (const n of p.notes.splice(0)) p.b.send(n); this.on.direct?.(p); } }; ch.onclose = () => { if (p.pc === pc) p.direct = false; }; };
    pc.onicecandidate = ({ candidate }) => { if (candidate) this.sign(p.id, { ice: candidate.toJSON() }); };
    pc.ontrack = ({ track, transceiver, streams }) => { const s = streams[0] ?? new MediaStream([track]); if (!p.caller) { transceiver.direction = 'sendrecv'; p.sender = transceiver.sender; p.sender.replaceTrack(this.track).catch(() => {}); } this.on.voice(p.id, s); };
    pc.onconnectionstatechange = () => { const s = pc.connectionState; if (p.pc !== pc || !this.people.has(p.id)) return; if (s === 'failed') { p.direct = false; if (p.caller) setTimeout(() => { if (p.pc === pc && this.people.has(p.id)) { this.sign(p.id, { again: 1 }); this.dial(p); } }, 1500); } };
    if (!p.caller) { pc.ondatachannel = ({ channel }) => line(channel); return; }
    line(pc.createDataChannel('move', { ordered: false, maxRetransmits: 0 })); line(pc.createDataChannel('talk')); p.sender = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender; p.sender.replaceTrack(this.track).catch(() => {});
    pc.createOffer().then(async (o) => { o.sdp = speech(o.sdp); await pc.setLocalDescription(o); this.sign(p.id, { sdp: pc.localDescription.toJSON() }); }).catch((e) => console.warn('call', e));
  }
  async hear(m) {
    const p = this.people.get(m.from); if (!p) return; if (m.again) { p.wait.length = 0; p.ear = false; this.dial(p); return; } if (m.via) { this.note(p, m.via); return; }
    // they have loaded their page again: the old line leads nowhere, and they know nothing any more
    if (m.sdp?.type === 'offer' && (p.caller || p.ear)) { p.caller = false; p.ear = false; p.wait.length = 0; p.notes = []; this.dial(p); this.on.anew(p.id); } const pc = p.pc;
    try {
      if (m.sdp) { await pc.setRemoteDescription(m.sdp); p.ear = true; for (const c of p.wait.splice(0)) await pc.addIceCandidate(c).catch(() => {}); if (m.sdp.type === 'offer') { const a = await pc.createAnswer(); a.sdp = speech(a.sdp); await pc.setLocalDescription(a); this.sign(p.id, { sdp: pc.localDescription.toJSON() }); } }
      else if (m.ice) { if (p.ear) await pc.addIceCandidate(m.ice); else p.wait.push(m.ice); }
    } catch (e) { if (p.pc === pc) console.warn('introduction', e); }
  }
  note(p, n) { if (n.ping !== undefined) return this.tell(p.id, { pong: n.ping }); if (n.pong !== undefined) { p.rtt = performance.now() - n.pong; return; } this.on.note(p.id, n); }
  tell(id, o) { const s = JSON.stringify(o); if (id) { const p = this.people.get(id); if (p) this.put(p, s, o); } else for (const p of this.people.values()) this.put(p, s, o); }
  put(p, s, o) { if (p.direct && p.b.readyState === 'open') p.b.send(s); else if (performance.now() - p.born > GIVE_UP) this.sign(p.id, { via: o }); else p.notes.push(s); }
  fast(buf, n) {
    const now = performance.now(); let relay = false; const u = new Uint8Array(buf, 0, n);
    for (const p of this.people.values()) if (p.direct && p.a.readyState === 'open') { if (p.a.bufferedAmount < 4096) p.a.send(u); } else if (now - p.dialled > GIVE_UP) { relay = true; if (p.notes.length) for (const s of p.notes.splice(0)) this.sign(p.id, { via: JSON.parse(s) }); }
    if (relay && now - this.relayAt > RELAY_MS && this.ws?.readyState === 1) { this.relayAt = now; for (const p of this.people.values()) if (!p.direct && now - p.dialled > GIVE_UP) { this.out[0] = p.slot; this.out.set(u, FAST); this.ws.send(this.out.subarray(0, n + FAST)); } }
  }
  // voices go first when the line is full
  async clear() { const rate = this.people.size > 4 ? 40000 : 64000; for (const p of this.people.values()) try { const s = p.sender, o = s?.getParameters(); if (!o?.encodings?.length) continue; const e = o.encodings[0]; if (e.maxBitrate === rate) continue; e.maxBitrate = rate; e.priority = e.networkPriority = 'high'; await s.setParameters(o); } catch { /* the line is just being set up: next time */ } }
  ping() { this.clear(); const t = performance.now(); for (const p of this.people.values()) if (p.direct) this.put(p, JSON.stringify({ ping: t })); }
  mic(track) { this.track = track; for (const p of this.people.values()) p.sender?.replaceTrack(track).catch((e) => console.warn('mic', e)); }
  drop(id) { const p = this.people.get(id); if (!p) return; this.people.delete(id); clearTimeout(p.gone); p.pc?.close(); p.pc = null; this.on.leave(id); }
  close() { this.live = false; clearInterval(this.pulse); const ws = this.ws; this.ws = null; if (ws?.readyState === 1) ws.send('{"bye":1}'); ws?.close(1000); for (const id of [...this.people.keys()]) this.drop(id); this.host = null; }
}

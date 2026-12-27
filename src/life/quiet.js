// When small things happen: one at a time, long empty gaps, nothing repeats soon, nothing starts in the middle of the frame. From report 09.
const store = { get: (k, d) => { try { return JSON.parse(globalThis.localStorage?.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { globalThis.localStorage?.setItem(k, JSON.stringify(v)); } catch { /* private window */ } } };
export const EVENTS = [
  { id: 'deer', biomes: ['down', 'lawn', 'hollow', 'lake', 'hearth'], dur: 22, w: 1.6 }, { id: 'fireflies', biomes: ['ember', 'lily', 'hollow', 'lake'], seated: 20, dur: 60, cool: 300, w: 2.5 }, { id: 'lapleaf', biomes: ['lawn', 'hollow', 'lake', 'ember'], seated: 25, dur: 20, w: 2 }, { id: 'butterfly', biomes: ['down', 'lawn', 'amber', 'grey'], seated: 16, dur: 24, w: 2 },
  { id: 'seeds', biomes: ['down', 'amber', 'hearth'], dur: 14 }, { id: 'heron', biomes: ['lake', 'lily', 'hollow'], dur: 40, cool: 900, w: 1.3 }, { id: 'kingfisher', biomes: ['lake', 'lily'], dur: 5, w: .7 }, { id: 'fishrings', biomes: ['lake', 'lily', 'grey'], maxSpeed: .3, dur: 8, cool: 180 },
  { id: 'swifts', biomes: ['hearth', 'canola', 'stair'], dur: 25 }, { id: 'hare', biomes: ['down', 'canola', 'bone', 'hearth', 'amber'], dur: 12 }, { id: 'woodpecker', biomes: ['hollow', 'lawn', 'lake'], dur: 12 }, { id: 'thread', biomes: ['hollow', 'grey', 'lawn'], dur: 12 }, { id: 'geese', biomes: ['cloud', 'amber', 'hearth', 'bone', 'down'], dur: 45, cool: 900 }, { id: 'bee', biomes: ['canola', 'grey', 'down'], dur: 12 },
  // these are weather and belong to other modules: they only run if somebody listens ( ctx.life.on( id, fn ) )
  { id: 'cloudshadow', biomes: ['down', 'amber', 'canola', 'cloud'], dur: 40 }, { id: 'sunshower', biomes: ['stair', 'lawn', 'lake', 'down'], dur: 75, cool: 1500, w: .6 }, { id: 'wisp', biomes: ['cloud', 'stair', 'grey'], dur: 22 }, { id: 'gust', biomes: ['ember', 'down', 'lawn', 'amber', 'canola', 'hearth', 'bone'], dur: 16, cool: 240, w: 1.4 },
];
export class Quiet {
  constructor(events, handlers, { rand = Math.random, gap = [45, 95], seatedGap = [22, 50], memory = 'mw.delights' } = {}) { Object.assign(this, { events, handlers, rand, gap, seatedGap, memory }); this.seen = store.get(memory, {}); this.last = new Map(); this.t = 0; this.next = 25; this.live = null; this.age = 0; this.seatT = 0; this.wasSeated = false; }
  update(dt, c) {
    this.t += dt; this.seatT = c.seated ? this.seatT + dt : 0; if (this.live) { this.age += dt; if (this.age >= this.live.dur) { this.live = null; this.next = this.t + this.span(c); } return; }
    if (c.seated && !this.wasSeated) this.next = Math.min(this.next, this.t + 12 + 10 * this.rand()); this.wasSeated = c.seated; if (this.t < this.next || c.turnRate > .6 || c.reading) return;
    let sum = 0; for (const e of this.events) sum += e._w = this.weight(e, c); if (!sum) { this.next = this.t + 6; return; } let r = this.rand() * sum, pick = null; for (const e of this.events) { if (!e._w) continue; pick = e; if ((r -= e._w) <= 0) break; }
    this.fire(pick); }
  fire(e) { const bearing = (this.rand() < .5 ? -1 : 1) * (22 + 14 * this.rand()) * Math.PI / 180, ok = this.handlers.get(e.id)?.(bearing); this.last.set(e.id, ok === false ? this.t - (e.cool ?? 480) + 40 : this.t); if (ok === false) { this.next = this.t + 3; return false; } this.seen[e.id] = (this.seen[e.id] ?? 0) + 1; store.set(this.memory, this.seen); this.live = e; this.age = 0; return true; }
  span(c) { const [a, b] = c.seated ? this.seatedGap : this.gap; return a + (b - a) * this.rand(); }
  weight(e, c) { if (!this.handlers.has(e.id)) return 0; if (e.biomes && !e.biomes.includes(c.biome) && !(c.ember && e.biomes.includes('ember'))) return 0; if (e.seated && this.seatT < e.seated) return 0; if (e.maxSpeed != null && c.speed > e.maxSpeed) return 0; if (this.t - (this.last.get(e.id) ?? -1e9) < (e.cool ?? 480)) return 0; return (e.w ?? 1) / (1 + (this.seen[e.id] ?? 0) * .5); }
}

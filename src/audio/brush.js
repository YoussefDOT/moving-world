// brush.js - moving through plants. A rain of short gestures, strewn at random while you push through: leaves that give way,
// twigs that tick and drag along a sleeve, stalks that rattle. No loop: every take differs, comes in at its own pitch, side and moment,
// and is replaced after use. Feed it as often as you like; it fades by itself when you stop feeding.
import { PLANTS } from './foley.js'; import { SOUNDS } from './catalog.js';
const { min, max, abs, log, random } = Math, clamp = (x, a, b) => min(b, max(a, x)), KNOWN = new Set(PLANTS);
// lufs = loudest 100 ms of one gesture at density 1 and walking pace. rate = gestures per second there. high = usually beside your head
export const KINDS = {
  leaf:   { lufs: -30, swish: 5.2, tick: 3.4, tickDb: -4, high: 1, back: .5 }, needle: { lufs: -31, swish: 5.4, tick: 3.0, tickDb: -5, high: 1, back: .35 }, willow: { lufs: -32, swish: 4.2, tick: 1.2, tickDb: -6, high: 1, back: .6 },
  bush:   { lufs: -28.5, swish: 5.6, tick: 5.5, tickDb: -2, high: .4, back: .6 }, grass: { lufs: -32, swish: 5.0, tick: .5, tickDb: -7, high: 0 }, dry: { lufs: -30, swish: 5.2, tick: 3.2, tickDb: -3, high: 0 }, crop: { lufs: -30, swish: 5.4, tick: 2.6, tickDb: -4, high: 0, back: .25 },
  reed:   { lufs: -30, swish: 4.4, tick: 2.0, tickDb: -4, high: .2, back: .35 }, fern: { lufs: -33, swish: 5.0, tick: .7, tickDb: -6, high: 0 }, flower: { lufs: -34, swish: 4.4, tick: .4, tickDb: -7, high: 0 },
};
for (const k of PLANTS) for (const [part, keep] of [['swish', 14], ['tick', 12], ['enter', 4]]) SOUNDS[`brush:${k}:${part}`] = { fn: 'foley', arg: 'brush', opts: { kind: k, part, tag: k + part }, lufs: KINDS[k].lufs, near: true, wet: .05, bus: 'foot', keep, hidden: true };
// whatever a builder calls a plant -> one of ours
const WORDS = [[/willow|weep/, 'willow'], [/pine|spruce|fir|needle|yew|juniper|conifer|larch/, 'needle'], [/bush|shrub|hedge|hawthorn|hazel|bramble|heather|thicket/, 'bush'], [/reed|rush|sedge|cattail/, 'reed'], [/fern|bracken|taro|hosta/, 'fern'], [/canola|crop|wheat|field|stem/, 'crop'], [/dry|seed|straw|withered|gold/, 'dry'], [/flower|poppy|daisy|lily|thrift|clover|foxglove/, 'flower'], [/grass|meadow/, 'grass'], [/leaf|birch|oak|linden|aspen|maple|tree|ivy|vine|branch|foliage|canopy/, 'leaf']], memo = new Map();
export function plantOf(n) { if (KNOWN.has(n)) return n; let k = memo.get(n); if (!k) memo.set(n, k = WORDS.find(([re]) => re.test(String(n).toLowerCase()))?.[1] ?? 'leaf'); return k; }

export class Brush {
  constructor(engine) { this.e = engine; this.walk = 2.4; this.slots = PLANTS.map(kind => ({ kind, K: KINDS[kind], want: 0, d: 0, slow: 0, v: 0, side: 0, high: 0, age: 9, nS: random(), nT: random(), inside: false, rest: 0, last: 0 })); this.byKind = new Map(this.slots.map(s => [s.kind, s])); this.level = 0; this.count = 0; }
  // density 0..1 = how much of it touches you, side -1 left .. 1 right, high = at head height (default by kind)
  feed(name, density, speed, side = 0, high) { const s = this.byKind.get(plantOf(name)); if (!s) return; density = clamp(+density || 0, 0, 1); if (s.age > .001 || density > s.want) { s.want = density; s.v = max(0, +speed || 0); s.side = clamp(+side || 0, -1, 1); s.high = high ?? s.K.high; } s.age = 0; if (density > .02 && !s.ready) { s.ready = true; for (const p of ['enter', 'swish', 'tick']) this.e.warm(`brush:${s.kind}:${p}`, 1); } }
  // swing 0..1: the leg now passing through low plants, from the gait. wind m/s stirs leaves you stand in
  tick(dt, swing = 1, wind = 0) { let sum = 0; for (let i = 0; i < this.slots.length; i++) { const s = this.slots[i]; s.age += dt; if (s.age > .14) s.want = 0; if (s.want === 0 && s.d < .004) { s.d = s.slow = 0; s.inside = false; continue; }
      s.d += (s.want - s.d) * (1 - Math.exp(-dt / (s.want > s.d ? .05 : .11))); s.slow += (s.d - s.slow) * (1 - Math.exp(-dt / .5)); s.rest -= dt; const K = s.K, r = s.v / this.walk;
      if (!s.inside && s.d > .10) { s.inside = true; if (s.rest < 0 && r > .15) { s.rest = .9; this.play(s, 'enter', .9 * clamp(r, .2, 1.6), 0, 0); } } else if (s.inside && s.d < .06) { s.inside = false; if (K.back && r > .2 && random() < .8) this.play(s, 'swish', K.back * clamp(r, .3, 1.4), .10 + random() * .12, 0, .82); }        // what you bent springs back behind you
      const surge = 1 + 1.1 * max(0, s.d - s.slow), stir = s.high ? .05 * max(0, wind - 1.5) : 0, m = max(r, stir); if (m < .05) continue; const low = 1 - s.high, leg = 1 - .72 * low + .72 * low * swing, busy = s.d ** .75 * clamp(m, 0, 1.8) ** .6 * leg * dt; sum += s.d * m;
      s.nS -= K.swish * busy * (.8 + .4 * surge); s.nT -= K.tick * busy * surge; const g = s.d ** .6 * clamp(m, .08, 1.7) ** .9 * surge;
      while (s.nS < 0) { s.nS += .15 - log(1 - random()) * .85; this.play(s, 'swish', g * (.35 + .75 * random()), random() * .04, 1); }                                        // .15 + exponential: random, but never two at the same instant
      while (s.nT < 0) { s.nT += .05 - log(1 - random()) * .95; this.play(s, 'tick', g * (.25 + .9 * random() ** 1.6), random() * .06, 1, 1, K.tickDb); } }
    this.level = sum; }
  play(s, part, gain, delay, spread, rate = 1, db = 0) { const e = this.e, h = s.high, t = e.ctx ? e.ctx.currentTime + delay : 0, pan = clamp(s.side * (.35 + .5 * h) + (random() - .5) * (h ? .9 : .5) * (spread ? 1 : .5), -.95, .95); if (gain < .02) return;
    if (e.self(`brush:${s.kind}:${part}`, { gain: min(gain, 2.4) * 10 ** (db / 20) * (1 + .35 * h), pan, when: t, rate: rate * (.84 + .34 * random()), prio: 0 })) this.count++; }
}

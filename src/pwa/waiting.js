// waiting.js - what the title page says while the world comes: how far it is, and a few calm words that change.
// One percentage for everything: first the files ( nothing to do if they are here already ), then building the world. It never runs backwards and never stands at 100 while there is still work.
const START = 140e6;                                             // building the world takes a first-time visitor about as long as 140 MB on a usual line: that is its share of the bar
const FIRST = ['The world comes to you once. Next time it is already here.'], WORDS = [
  'Letting the grass grow.', 'Asking the wind which way it goes.', 'Filling the lake.', 'Waking the birds, gently.', 'Hanging up the clouds.', 'Winding a turban.', 'Putting the kettle on.', 'Sweeping a few leaves off the path.', 'Warming the bench in the sun.', 'Looking for a flat stone.',
  'Counting the reeds. Losing count.', 'Lighting the lamp by the door.', 'Teaching the river its way down.', 'Shaking the dust out of a cloak.', 'There is no hurry in here either.'],
  TIPS = ['With headphones the wind goes round you.', 'Press E to sit down, wherever you are.', 'Press F and the walk goes by itself.', 'Hold Q on a slope and slide down it.', 'You can walk into the water. It is only wet.', 'Walk far enough east and you come back from the west.'],
  COMPANY = ['Your friend is already there.', 'Press G for things to do together.', 'Hold out a hand. Somebody may take it.', 'Hold V to call across the valley.'];
const mix = (l) => { l = l.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [l[i], l[j]] = [l[j], l[i]]; } return l; };
export class Waiting {
  constructor({ invited = false } = {}) { const a = mix(WORDS), b = mix(invited ? [...COMPANY, ...TIPS.slice(0, 2)] : TIPS); this.list = []; while (a.length) { this.list.push(a.shift()); if (this.list.length % 3 === 2 && b.length) this.list.push(b.shift()); } this.k = -1; this.shown = 0; this.need = null; this.files = 0; this.build = 0; this.fresh = false; }
  // bytes that are here, bytes in all. The first call tells how much there is to fetch
  got(done, total) { if (!total) return; if (this.need === null) { this.need = total - done; this.fresh = done < total * .1; } this.files = this.need > 0 ? Math.max(0, Math.min(1, 1 - (total - done) / this.need)) : 1; }
  // hint { to, secs }: a long step that cannot say how far it is. The number goes on towards `to`, slower and slower
  built(k, hint = null) { this.build = Math.max(this.build, Math.min(1, k)); this.hint = hint; }
  get share() { return (this.need ?? 0) / ((this.need ?? 0) + START); }
  get goal() { return this.files * this.share + this.build * (1 - this.share); }
  // the number moves smoothly towards the truth
  step(dt) { if (this.hint) this.build += Math.max(0, this.hint.to - this.build) * (1 - Math.exp(-dt / this.hint.secs)); this.shown += Math.max(0, this.goal - this.shown) * (1 - Math.exp(-dt * 5)); if (this.goal - this.shown < .002) this.shown = Math.max(this.shown, this.goal); return this.shown; }
  get percent() { return Math.min(99, Math.floor(this.shown * 100)); }
  next() { this.k++; if (this.k === 0 && this.fresh) return FIRST[0]; return this.list[this.k % this.list.length]; }
}

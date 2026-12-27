// baker.js - priority queue in front of the workers. Lower number = sooner. A job waits here, not in the worker, so an
// urgent footstep overtakes the forest that is still being baked.
import { JOBS } from './jobs.js';
export class Baker {
  constructor(workers) { this.q = []; this.id = 0; this.open = new Map(); this.busy = 0; this.dead = false; this.done = 0; this.ms = 0;
    this.slots = workers.map(w => { const s = { w, job: null }; w.onmessage = ({ data }) => this.finish(s, data); w.onerror = e => { e.preventDefault?.(); if (s.job) this.finish(s, { id: s.job.id, error: e.message || 'worker failed' }); }; return s; }); }
  static start(n = 2) { const w = []; for (let i = 0; i < n; i++) w.push(new Worker(new URL('./bake.worker.js', import.meta.url), { type: 'module', name: 'bake ' + i })); return new Baker(w); }
  ask(fn, args, prio = 5) { return new Promise((res, rej) => { const j = { id: ++this.id, fn, args, prio, res, rej, t: 0 }, q = this.q; let i = q.length; while (i > 0 && q[i - 1].prio > prio) i--; q.splice(i, 0, j); this.pump(); }); }
  pump() { if (this.dead) return; for (const s of this.slots) { if (s.job || !this.q.length) continue; const j = s.job = this.q.shift(); j.t = performance.now(); s.w.postMessage({ id: j.id, fn: j.fn, args: j.args }); } }
  finish(s, { id, ch, error }) { const j = s.job; if (!j || j.id !== id) return; s.job = null; this.done++; this.ms += performance.now() - j.t; error ? j.rej(new Error(`bake ${j.fn} ${j.args[0]}: ${error}`)) : j.res(ch); this.pump(); }
  get waiting() { return this.q.length + this.slots.filter(s => s.job).length; }
  stop() { this.dead = true; this.q.length = 0; for (const s of this.slots) s.w.terminate(); }
}
// Same interface without workers: Node tests, or a browser that refuses module workers.
export class InlineBaker { constructor() { this.waiting = 0; this.done = 0; this.ms = 0; } ask(fn, args) { this.waiting++; return Promise.resolve().then(() => { const t = performance.now(), r = JOBS[fn](...args); this.ms += performance.now() - t; this.done++; this.waiting--; return r; }); } stop() {} }

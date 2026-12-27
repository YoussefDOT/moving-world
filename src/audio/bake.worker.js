// bake.worker.js - runs one job at a time and hands the samples over without copying.
import { JOBS } from './jobs.js';
self.onmessage = ({ data: { id, fn, args } }) => {
  try { const ch = JOBS[fn](...args); self.postMessage({ id, ch }, ch.map(c => c.buffer)); } catch (e) { self.postMessage({ id, error: String(e?.stack ?? e) }); }
};

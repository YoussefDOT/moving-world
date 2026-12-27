export const L = 4096;
const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
const list = (k) => (q.has(k) ? q.get(k).split(',').filter(Boolean) : null);
export const flags = {
  dev: q.has('dev'), stub: q.has('stub'), freeze: q.has('freeze'), stats: q.has('stats'), full: q.has('full'), // full: never rest when idle (measuring, unattended recording)
 
  at: q.has('at') ? q.get('at').split(',').map(Number) : null, only: list('only'), no: list('no') ?? [],
  scale: q.has('scale') ? +q.get('scale') : null, mood: q.get('mood'), hour: q.has('hour') ? +q.get('hour') : null,
  x: list('x') ?? [], view: q.get('view'), // debug buffers: velocity, normal, ao, depth, raw
};
export const wants = (name) => (flags.only ? flags.only.includes(name) : !flags.no.includes(name));

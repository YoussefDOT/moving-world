// Poses for looking at the hands without a camera. window.pose( 'rest' | 'victory' | ... ) feeds ctx.track.source. Built from what the detector says about real photographs.
import { shapeHand, placeHand } from '../src/track/solve.js';
const L = await (await fetch('/dev/track-points.json')).json(), flat = (p) => Float32Array.from(p.flat()), D = Math.PI / 180;
const from = (n, k = 0) => { const h = L.find((r) => r.name.includes('/' + n) && !r.error).hands[k], side = h.side === 'Right' ? 1 : -1, q = [], a = new Float32Array(22), o = {}; placeHand(flat(h.img), flat(h.world), 1, o); shapeHand(side, q, a); return { q, a, side }; };
const mirror = (h) => ({ q: [h.q[0], -h.q[1], -h.q[2], h.q[3]], a: h.a }), mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]], ax = (x, y, z, d) => { const s = Math.sin(d * D / 2); return [x * s, y * s, z * s, Math.cos(d * D / 2)]; };
const rest = () => { const a = new Float32Array(22); for (let f = 0; f < 4; f++) a.set([.28 + f * .06, [.10, 0, -.07, -.16][f], .42 + f * .05, .25], f * 4); a.set([.62, .55, .48, .45, .42, .35], 16); return a; }, open = () => { const a = new Float32Array(22); for (let f = 0; f < 4; f++) a.set([.06, [.16, .02, -.12, -.28][f], .08, .05], f * 4); a.set([.45, .85, .35, .85, .30, .80], 16); return a; };
const tilt = (...r) => r.reduce((q, t) => mul(q, t), [0, 0, 0, 1]);
const P = {
  rest: { r: { q: tilt(ax(0, 1, 0, 24), ax(1, 0, 0, 22), ax(0, 0, 1, -28)), a: rest(), p: [.17, -.22, -.20] }, l: { q: tilt(ax(0, 1, 0, -24), ax(1, 0, 0, 18), ax(0, 0, 1, 34)), a: rest(), p: [-.17, -.21, -.22] } },
  open: { r: { q: tilt(ax(0, 1, 0, 8), ax(1, 0, 0, 70)), a: open(), p: [.17, -.22, -.22] }, l: { q: tilt(ax(0, 1, 0, -8), ax(1, 0, 0, 74)), a: open(), p: [-.17, -.22, -.22] } },
  palm: { r: { q: tilt(ax(1, 0, 0, 38), ax(0, 0, 1, -168)), a: open(), p: [.15, -.20, -.22] }, l: { q: tilt(ax(1, 0, 0, 30), ax(0, 0, 1, 30)), a: rest(), p: [-.19, -.22, -.20] } },
  victory: { r: { ...from('victory'), p: [.14, -.17, -.20] }, l: { ...mirror(from('fist')), p: [-.16, -.18, -.20] } },
  point: { r: { q: tilt(ax(0, 1, 0, 12), ax(1, 0, 0, 14), ax(0, 0, 1, -10)), a: from('pointing_up').a, p: [.13, -.19, -.26] }, l: { ...mirror(from('thumb_up')), p: [-.17, -.18, -.20] } },
  sun: { r: { q: tilt(ax(0, 0, 1, 8), ax(1, 0, 0, 78)), a: open(), p: [.02, -.08, -.26] } },
};
globalThis.pose = (n, { wave = 0 } = {}) => { const T = __mw.ctx.track, S = P[n]; T.reach.y = -.20; T.reach.z = -.20; T.reach.n = 99; T.source = (o) => { const t = performance.now() / 1000; o.at = performance.now(); o.head.seen = 1; Object.assign(o.head, { yaw: 0, pitch: 0, roll: 0, x: 0, y: 0, z: 0 }); [S.l, S.r].forEach((h, i) => { const H = o.hands[i]; H.seen = h ? 1 : 0; if (!h) return; H.x = h.p[0] + wave * .05 * Math.sin(t * 5 + i); H.y = h.p[1]; H.z = h.p[2]; H.q.set(h.q); H.a.set(h.a); }); }; return T.prepare(); };
globalThis.__poses = true;

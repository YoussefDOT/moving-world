// The walker and the water: steps, wakes, plunges, strokes, wet prints, drops falling off you afterwards.
import { installSwim } from '../../player/swim.js';
const ss = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); }, R = Math.random;
export async function create(ctx, W) {
  const { events, player, u } = ctx; if (!player) return null; const swim = installSwim(ctx), { ripples, touch } = W, b = player.body, later = Array.from({ length: 48 }, () => [1e9, 0, 0]); let li = 0, soles = 0, inWater = false, dripT = 0, dripN = 0, wakeT = 0, foamT = 0, breathT = 0, side = 1, maxDepth = 0;
  W.later = (t, x, z) => { const q = later[li++ % 48]; q[0] = u.time.value + t; q[1] = x; q[2] = z; };        // a drop lands: one tiny ring
  const ev = { speed: 0, x: 0, y: 0, z: 0, depth: 0, kind: 'step' }, splash = (kind, speed, x, y, z, depth) => { ev.kind = kind; ev.speed = speed; ev.x = x; ev.y = y; ev.z = z; ev.depth = depth; events.emit('splash', ev); };
  function plunge(v, depth) { const p = b.p, y = p.y + depth, k = Math.min(1, depth / .5) * ss(.4, 2.5, v); if (k < .02) return; ripples.drop(p.x, p.z, .16 + .1 * k, Math.min(.11, .03 * v) * k); ripples.drop(p.x + b.v.x * .1, p.z + b.v.z * .1, .30, Math.min(.06, .014 * v) * k); W.drops?.burst(p.x, y, p.z, Math.min(260, 40 + 45 * v) * k | 0, { power: .8 + .42 * v, r: .16 + .05 * v, up: 1.25, size: .0044 }); W.drops?.burst(p.x, y, p.z, 26 * k | 0, { power: 1.2 + .62 * v, r: .08, up: 1.7, size: .006, spread: .35 }); touch.stamp(p.x, p.z, 0, .32 + .07 * v, .32 + .07 * v, 0, .3, .95 * k, .8); if (depth > 1) W.drops?.bubbles(p.x, y - .15, p.z, 90 * k | 0, { r: .3, down: Math.min(1.6, depth), size: .005, sy: y }); splash('plunge', v, p.x, y, p.z, depth); }
  events.on('step', (e) => {
    const yaw = player.yaw, s = e.foot ? 1 : -1, v = b.gspeed, lead = .12 + .13 * Math.min(v, 3), fx = e.x + Math.cos(yaw) * .1 * s - Math.sin(yaw) * lead, fz = e.z - Math.sin(yaw) * .1 * s - Math.cos(yaw) * lead, w = ctx.field.water(fx, fz), d = w ? w.y - Math.max(ctx.field.height(fx, fz), b.p.y - .08) : 0;
    if (d > .004) { const k = e.power * ss(.003, .06, d), y = w.y; soles = 1; ripples.drop(fx, fz, .085, .075 * k); if (v > .6) ripples.push(fx, fz, b.v.x / v, b.v.z / v, .12, .018 * k); const n = d < .12 ? 7 + 12 * k : d < .32 ? 16 * e.power + 6 : 6, sx = b.v.x / Math.max(v, .2), sz = b.v.z / Math.max(v, .2); W.drops?.burst(fx, y, fz, n * (v > 2.4 ? 2.2 : 1) | 0, { power: .55 + .32 * v, r: .05, up: d < .12 ? .8 : 1.1, dx: sx * .5, dz: sz * .5, size: .0030 });
      touch.stamp(fx, fz, yaw, .17, .10, 0, w.turb > .25 ? .06 : .42, .30 * k, 1); splash('step', v, fx, y, fz, d); }
    else if (soles > .06 && b.depth < .01) { touch.stamp(fx, fz, yaw, .165, .066, .95 * soles, 0, 0, 0, 1); soles *= .915; }
  });
  events.on('land', (e) => { if (b.depth > .01) plunge(e.speed, b.depth); });
  return { name: 'walker', swim, update(dt) {
    const p = b.p, d = b.depth, v = b.gspeed, t = u.time.value; for (let i = 0; i < 48; i++) { const q = later[i]; if (q[0] < t) { q[0] = 1e9; ripples.drop(q[1], q[2], .035, .010); } }
    if (!inWater && d > .05) { inWater = true; maxDepth = d; events.emit('enterWater', { depth: d, speed: v, x: p.x, y: p.y + d, z: p.z }); } else if (inWater && d < .02) { inWater = false; dripT = 0; dripN = Math.min(26, 6 + maxDepth * 22) | 0; soles = 1; events.emit('leaveWater', { depth: maxDepth, x: p.x, y: p.y, z: p.z }); } if (inWater) maxDepth = Math.max(maxDepth, d);
    // legs and body push a bow wave, the wake closes behind
    if (d > .06 && v > .12 && (wakeT -= dt) < 0) { wakeT = 1 / 30; const dx = b.v.x / v, dz = b.v.z / v, k = Math.min(1, v / 1.4); if (swim.sigma < .5) { side = -side; const ox = -dz * .10 * side, oz = dx * .10 * side; ripples.push(p.x + ox, p.z + oz, dx, dz, .085 + .06 * ss(.4, 1, d), .0042 * k * ss(.05, .3, d)); } else if (swim.eyeOver > -.3) ripples.push(p.x + dx * .25, p.z + dz * .25, dx, dz, .24, .0040 * k);
      if ((foamT -= wakeT) < 0 && d > .25 && v > 1.1) { foamT = .5; touch.stamp(p.x - dx * .2, p.z - dz * .2, 0, .2, .2, 0, .12, .16 * k, 0); } }
    if (d > .06 && v < .1 && (breathT -= dt) < 0) { breathT = 1.6 + R() * 1.5; ripples.drop(p.x + (R() - .5) * .2, p.z + (R() - .5) * .2, .10, .0035); }          // nobody stands perfectly still
    for (const e of swim.events) {
      const y = p.y + d; if (e.type === 'plunge') plunge(e.speed, Math.max(d, .9));
      else if (e.type === 'stroke') { const c = Math.cos(player.yaw), s = Math.sin(player.yaw); if (!e.under) for (const q of [-1, 1]) { const x = p.x - s * .35 + c * .5 * q, z = p.z - c * .35 - s * .5 * q; ripples.push(x, z, c * q * .7 + s * .7, -s * q * .7 + c * .7, .16, .020 * e.power); if (R() < .5) W.drops?.burst(x, y, z, 5, { power: .8, r: .05, size: .003 }); } else W.drops?.bubbles(p.x - s * .3, p.y + 1.5, p.z - c * .3, 5, { r: .3, sy: y }); splash('stroke', e.power, p.x, y, p.z, d); }
      else if (e.type === 'submerge') { W.drops?.bubbles(p.x, p.y + 1.7, p.z, 60, { r: .22, down: .8, sy: y, size: .004 }); ripples.drop(p.x, p.z, .2, .035); W.lens?.submerge(); splash('submerge', e.speed, p.x, y, p.z, d); }
      else if (e.type === 'surface') { ripples.drop(p.x, p.z, .22, .05); W.drops?.burst(p.x, y, p.z, 30, { power: 1.1, r: .15, size: .0036 }); W.lens?.surface(1); splash('surface', e.speed, p.x, y, p.z, d); }
      else if (e.type === 'climb') { ripples.drop(p.x, p.z, .25, .05); W.drops?.burst(p.x, y, p.z, 24, { power: .9, r: .25 }); splash('climb', 1, p.x, y, p.z, d); }
    } swim.events.length = 0;
    if (swim.under && (breathT -= dt) < 0) { breathT = 5 + R() * 3; const s = Math.sin(player.yaw), c = Math.cos(player.yaw); W.drops?.bubbles(p.x - s * .22, p.y + 1.62, p.z - c * .22, 9, { r: .05, sy: p.y + d, size: .006 }); }
    if (!inWater && dripN > 0 && (dripT -= dt) < 0) { dripT = .10 + .5 * (1 - dripN / 28); dripN--; const a = R() * 6.28, r = .12 + R() * .2, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, g = ctx.field.height(x, z); W.drops?.drip(x, p.y + .4 + R() * .6, z, Math.max(g, p.y - .02)); touch.stamp(x, z, 0, .02 + R() * .02, .02 + R() * .02, .9, 0, 0, 0); }
    W.eyeOverSmooth = W.eyeOver; W.submerged = player.submerged = ss(.02, -.05, W.eyeOver) * (W.level > -1e8 ? 1 : 0); u.wetFeet = soles;
  } };
}

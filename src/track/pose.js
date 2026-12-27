// pose.js - what a player's head and hands are doing, and nothing about how it was measured or how it is drawn.
// This is the only thing the world needs from the camera, and the only thing another player would ever need to receive: 81 bytes, no picture.
// Space: the player's own. x right, y up, z back, metres, relative to where the head normally is. Angles in radians.
// Hand 0 = left, 1 = right. q = attitude of the palm ( fingers -Z, back of the hand +Y ). a[ 22 ]: index, middle, ring, little: [ knuckle, spread, middle joint, end joint ] each, then three thumb bones [ bend, spread ].
// Both hands use the numbers of a right hand; whoever draws a left one mirrors them.
export const ANGLES = 22;
export const makeHand = () => ({ seen: 0, x: 0, y: 0, z: 0, q: new Float32Array([0, 0, 0, 1]), a: new Float32Array(ANGLES) });
export const makePose = () => ({ at: 0, head: { seen: 0, yaw: 0, pitch: 0, roll: 0, x: 0, y: 0, z: 0 }, hands: [makeHand(), makeHand()] });
export const BYTES = 3 + 12 + 2 * 33, HEAD = ['yaw', 'pitch', 'roll', 'x', 'y', 'z'];
const c = (v, m) => Math.max(-m, Math.min(m, Math.round(v))), LO = -1.2, HI = 2.4, R = Math.SQRT1_2;
export function pack(p, v = new DataView(new ArrayBuffer(BYTES)), o = 0) {
  v.setUint8(o, (p.head.seen > .5 ? 1 : 0) | (p.hands[0].seen > .01 ? 2 : 0) | (p.hands[1].seen > .01 ? 4 : 0)); v.setUint16(o + 1, Math.round(p.at) & 65535); o += 3; for (const k of HEAD) { v.setInt16(o, c(p.head[k] * 1e4, 32767)); o += 2; }
  for (const h of p.hands) { v.setInt16(o, c(h.x * 1e4, 32767)); v.setInt16(o + 2, c(h.y * 1e4, 32767)); v.setInt16(o + 4, c(h.z * 1e4, 32767)); let m = 0; for (let i = 1; i < 4; i++) if (Math.abs(h.q[i]) > Math.abs(h.q[m])) m = i; const s = h.q[m] < 0 ? -1 : 1; let b = m; for (let i = 0; i < 4; i++) if (i !== m) b = b * 1024 + (c(h.q[i] * s / R * 511, 511) + 512); v.setUint32(o + 6, b); v.setUint8(o + 10, c(h.seen * 255, 255)); for (let i = 0; i < ANGLES; i++) v.setUint8(o + 11 + i, Math.round(Math.max(0, Math.min(1, (h.a[i] - LO) / (HI - LO))) * 255)); o += 33; }
  return v;
}
export function unpack(v, p = makePose(), o = 0) {
  const f = v.getUint8(o); p.head.seen = f & 1; p.at = v.getUint16(o + 1); o += 3; for (const k of HEAD) { p.head[k] = v.getInt16(o) / 1e4; o += 2; }
  for (const h of p.hands) { h.x = v.getInt16(o) / 1e4; h.y = v.getInt16(o + 2) / 1e4; h.z = v.getInt16(o + 4) / 1e4; let b = v.getUint32(o + 6), sum = 0; const m = Math.floor(b / 2 ** 30); for (let i = 3; i >= 0; i--) { if (i === m) continue; const n = ((b % 1024) - 512) / 511 * R; b = Math.floor(b / 1024); h.q[i] = n; sum += n * n; } h.q[m] = Math.sqrt(Math.max(0, 1 - sum)); h.seen = v.getUint8(o + 10) / 255; for (let i = 0; i < ANGLES; i++) h.a[i] = LO + v.getUint8(o + 11 + i) / 255 * (HI - LO); o += 33; }
  return p;
}

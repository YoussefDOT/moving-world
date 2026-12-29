// state.js - one person in 38 bytes ( 51 with a gesture ), twenty times a second. No picture, no sound, nothing about the camera.
// Times are milliseconds of the sender's own clock: the receiver works out the difference by itself, so no two clocks ever have to agree.
import { L, wrap } from '../world/wrap.js';
export const STATES = ['walk', 'air', 'sit', 'swim', 'lie', 'climb', 'slide'], ACTS = ['', 'salaam', 'wave', 'point', 'beckon', 'shake', 'call', 'throw', 'offer', 'drink', 'give'], HOLDS = ['', 'glass', 'map'], BASE = 38, MAX = 51, KIND = 1;
const TAU = Math.PI * 2, clamp = (x, a, b) => x < a ? a : x > b ? b : x, i16 = (x) => clamp(Math.round(x), -32767, 32767), u8 = (x) => clamp(Math.round(x), 0, 255), turn = (a) => Math.round((((a % TAU) + TAU) % TAU) / TAU * 65536) & 65535;
export const makeState = () => ({ t: 0, seq: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, eye: 1.68, speed: 0, state: 'walk', bench: false, moving: false, away: false, loud: 0, hold: '', shown: false, beat: 0, short: 1, depth: 0, climb: 0, act: '', actT: 0, ax: 0, ay: 0, az: 0, power: 0, cut: 0 });
export function pack(s, buf = new ArrayBuffer(MAX)) {
  const v = new DataView(buf); v.setUint8(0, KIND); v.setUint16(1, s.seq & 65535); v.setUint32(3, Math.round(s.t) >>> 0); v.setFloat32(7, wrap(s.x)); v.setFloat32(11, s.y); v.setFloat32(15, wrap(s.z));
  v.setInt16(19, i16(s.vx * 500)); v.setInt16(21, i16(s.vy * 500)); v.setInt16(23, i16(s.vz * 500)); v.setUint16(25, turn(s.yaw)); v.setInt16(27, i16(s.pitch * 1e4)); v.setUint8(29, u8(s.eye * 100));
  v.setUint8(30, Math.max(0, STATES.indexOf(s.state)) | (s.bench ? 8 : 0) | (s.moving ? 16 : 0) | (s.away ? 32 : 0) | (s.loud ? 64 : 0) | (s.hold === 'glass' ? 128 : 0));
  v.setUint16(31, Math.floor((((s.beat % 64) + 64) % 64) * 1024) & 65535); v.setUint8(33, u8(s.short * 200)); v.setUint8(34, u8(s.depth * 80)); v.setUint8(35, s.state === 'climb' ? u8(s.climb * 255) : s.hold === 'map' ? (s.shown ? 2 : 1) : 0);  // nobody reads while climbing, so otherwise this byte says that a map is open ( 2: turned round, for others to read )
  v.setUint8(36, s.cut & 255); const a = Math.max(0, ACTS.indexOf(s.act)); v.setUint8(37, a); if (!a) return BASE;
  v.setUint8(38, u8(s.actT * 20)); v.setFloat32(39, wrap(s.ax)); v.setFloat32(43, s.ay); v.setFloat32(47, wrap(s.az)); v.setUint8(38, u8(s.actT * 20)); return MAX;
}
// false when it is not a whole, sane packet: what comes from outside is never trusted
export function unpack(data, s, o = 0) {
  const v = data instanceof DataView ? data : new DataView(data), n = v.byteLength - o; if (n < BASE || v.getUint8(o) !== KIND) return false;
  const x = v.getFloat32(o + 7), y = v.getFloat32(o + 11), z = v.getFloat32(o + 15); if (!(Math.abs(x) <= L) || !(Math.abs(z) <= L) || !(Math.abs(y) < 5000)) return false;
  s.seq = v.getUint16(o + 1); s.t = v.getUint32(o + 3); s.x = x; s.y = y; s.z = z; s.vx = v.getInt16(o + 19) / 500; s.vy = v.getInt16(o + 21) / 500; s.vz = v.getInt16(o + 23) / 500; s.yaw = v.getUint16(o + 25) / 65536 * TAU; s.pitch = clamp(v.getInt16(o + 27) / 1e4, -1.6, 1.6); s.eye = v.getUint8(o + 29) / 100;
  const f = v.getUint8(o + 30); s.state = STATES[f & 7] ?? 'walk'; s.bench = !!(f & 8); s.moving = !!(f & 16); s.away = !!(f & 32); s.loud = f & 64 ? 1 : 0; s.hold = f & 128 ? 'glass' : s.state !== 'climb' && (v.getUint8(o + 35) === 1 || v.getUint8(o + 35) === 2) ? 'map' : ''; s.shown = s.hold === 'map' && v.getUint8(o + 35) === 2; s.beat = v.getUint16(o + 31) / 1024; s.short = v.getUint8(o + 33) / 200; s.depth = v.getUint8(o + 34) / 80; s.climb = s.state === 'climb' ? v.getUint8(o + 35) / 255 : 0; s.cut = v.getUint8(o + 36); s.speed = Math.hypot(s.vx, s.vz);
  const a = v.getUint8(o + 37); s.act = ACTS[a] ?? ''; if (a) { if (n < MAX) return false; s.actT = v.getUint8(o + 38) / 20; s.ax = v.getFloat32(o + 39); s.ay = v.getFloat32(o + 43); s.az = v.getFloat32(o + 47); if (!Number.isFinite(s.ax + s.ay + s.az)) return false; } return true;
}

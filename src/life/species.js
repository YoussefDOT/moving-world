// Numbers that make each animal itself. Shared by the game and the offline gait previews.
import { clamp, ss, lerp } from './rig.js';
export const DEER = {
  toe: (s, f) => f ? [s * .051, .0, .206] : [s * .055, .0, -.262],
  stride: (v) => lerp(.40 + .46 * v, .82 + .25 * v, ss(1.2, 2, v)), duty: (v) => Math.min(lerp(.66, .39, ss(1.1, 2.2, v)), .47 / (.82 + .25 * v)), trot: (v) => ss(1.25, 1.9, v), lift: (v) => .055 + .035 * Math.min(v, 3), turn: 1.5,
  neck: { graze: Object.assign([82, 118, 48], { rate: .55 }), alert: Object.assign([-9, -6, -4], { rate: 1.25 }), walk: [16, 20, 4], look: [2, 2, 0], trot: [2, 6, 0] }, nose: [0, .798, .566] };
const P = (a, rate = 1, ears) => Object.assign(a, { rate }, ears === undefined ? null : { ears });
// a hare bounds: hind feet land together, ahead of where the front feet were
export const HARE = { size: .5, toe: (s, f) => f ? [s * .033, 0, .104] : [s * .050, 0, -.030], stride: (v) => lerp(.34 + .16 * v, .55 + .26 * v, ss(2, 5, v)), duty: (v) => clamp(.27 / (v < 2 ? lerp(.45, .75, v / 2) : .23 + .26 * v), .085, .6), trot: () => 0, hop: [0, .50, .05, .62], lift: (v) => .05 + .012 * v, shift: (front, v) => (front ? .03 : -.115) * ss(.8, 3, v), turn: 3.2, acc: 3.4, dec: 5, bob: .55,
  neck: { walk: P([14, 10, 4], 1, -.75), alert: P([-20, -14, 40], 1.5, .05), low: P([52, 40, 6], 1, -1.25), graze: P([60, 70, 30]), run: P([34, 12, -14], 1, -1.05) }, nose: [0, .252, .246] };
export const HEDGEHOG = { size: .28, toe: (s, f) => f ? [s * .03, 0, .055] : [s * .036, 0, -.034], stride: (v) => .055 + .22 * v, duty: () => .62, trot: () => .3, lift: () => .008, turn: 1.6, neck: { walk: P([4, 6, 4]), curl: P([34, 40, 30], 1.5), graze: P([10, 14, 20]), alert: P([-4, -4, -6]) }, nose: [0, .036, .134] };

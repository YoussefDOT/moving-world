import { BirdRig } from '../../src/life/birdrig.js';
export function posed(m, how, beat = 2.2) { const r = new BirdRig(m), s = r.st; r.beat = beat; if (how === 'sit') { s.flying = false; s.legs = 0; } s.amp = .5; s.wrist = .5; r.pose(); r.bake(); return r.mat; }

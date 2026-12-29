// catalog.js - every named sound: what bakes it, how loud it is at its reference distance, how it travels.
// lufs = loudness (loudest 100 ms for hits, average for beds) at `ref` metres. p: 1 = point (6 dB per doubling), .5 = line.
// wet = how much of it goes to the reverb. near = belongs to the body: not placed in space, only panned.
import { FOLEY } from './foley.js'; import { SPECIES } from './fauna.js'; import { SURF } from './steps.js'; import { BEDS } from './beds.js';
const bird = (lufs, o) => ({ fn: 'phrase', lufs, ref: 8, p: .85, wet: .5, bus: 'fauna', model: 'HRTF', ...o }), near = (lufs, o) => ({ fn: 'foley', lufs, near: true, wet: .12, bus: 'foot', keep: 3, ...o }), at = (lufs, ref, o) => ({ fn: 'foley', lufs, ref, wet: .4, bus: 'fauna', keep: 2, ...o }), hand = (lufs, ref, o) => at(lufs, ref, { wet: .35, bus: 'inside', model: 'HRTF', keep: 4, shared: true, ...o });
export const SOUNDS = {
  // body in water
  wadeKnee: near(-26, { keep: 10 }), wadeWaist: near(-27, { keep: 7 }), stroke: near(-25, { keep: 4 }), tread: near(-30, { keep: 4 }), plunge: near(-17, { keep: 2, wet: .25 }), splashSmall: near(-23, { wet: .2 }), surface: near(-22, { keep: 2 }), runoff: near(-31, { keep: 2 }), squelch: near(-37, { keep: 4 }),
  bubblesUnder: near(-27, { bus: 'inside', wet: .05 }), kickUnder: near(-28, { bus: 'inside', wet: .05, keep: 4 }),
  // body on land
  brushGrass: near(-32, { keep: 6, wet: .06 }), brushStems: near(-31, { keep: 6, wet: .06 }), brushLeaves: near(-28, { keep: 4, wet: .08 }), packCreak: near(-41, { keep: 12, wet: .03 }), cloth: near(-45, { keep: 16, wet: .02 }), breathIn: near(-44, { keep: 7, wet: .02 }), breathOut: near(-43, { keep: 7, wet: .02 }), gasp: near(-33, { wet: .05 }),
  sitGrass: near(-31, { keep: 2 }), sitWood: near(-30, { keep: 2 }), landSoft: near(-24, { keep: 3 }), slide: near(-27, { keep: 3 }), scree: near(-25, { keep: 3, wet: .25 }), twig: near(-30, { keep: 3 }),
  mapOpen: near(-32, { wet: .05, keep: 3 }), mapShut: near(-33, { wet: .05, keep: 2 }), dropPaper: near(-36, { wet: .04, keep: 6 }), quill: near(-39, { wet: .04, keep: 5 }),
  // things in the world
  plop: at(-31, 3, { bus: 'water', keep: 4 }), drip: at(-30, 3, { bus: 'inside', wet: .8, model: 'HRTF', keep: 6 }), pebble: at(-32, 3, { keep: 3 }), doorCreak: at(-30, 2.5), latch: at(-28, 2), doorShut: at(-26, 3), jettyCreak: at(-35, 3, { keep: 4, bus: 'water' }), ropeCreak: at(-38, 3, { keep: 3, bus: 'water' }), branchCreak: at(-35, 8, { keep: 3, wet: .5 }),
  // shared moments: placed like everything other people do ( others.js ), also when they are your own hands
  micOn: near(-31, { wet: .04, keep: 1 }), micOff: near(-31, { wet: .04, keep: 1 }),
  stoneThrow: hand(-35, 1.5), stoneSkip: hand(-29, 3, { keep: 6 }), stonePlop: hand(-29, 3), teaPour: hand(-36, 1, { keep: 2 }), glassClink: hand(-32, 1, { wet: .25 }), glassSet: hand(-36, 1), kettle: hand(-39, 1.2, { keep: 2 }), handClasp: hand(-32, 1.2), clothGesture: hand(-37, 1.5, { keep: 6, wet: .15 }),
  // the coin hunt: heard by everybody near, whoever did it
  coinRing: hand(-27, 2.5, { wet: .45, keep: 3 }), coinSet: hand(-26, 2.5, { keep: 2 }), stoneTurn: hand(-26, 4, { keep: 1, wet: .4 }), plateDown: hand(-28, 3), plateUp: hand(-33, 3), clack: hand(-25, 8, { wet: .5 }), ratchet: hand(-33, 2.5, { keep: 6 }), potBreak: hand(-26, 5, { keep: 5, wet: .4 }), keyJingle: hand(-31, 5, { keep: 5, wet: .4 }), bucketFill: hand(-30, 2.5, { keep: 3 }), bucketPour: hand(-28, 2.5, { keep: 3 }), gutterTurn: hand(-31, 2.5), heave: hand(-28, 4), ballKnock: hand(-29, 3), petals: hand(-32, 2.5), flagUp: hand(-32, 6), stepUp: hand(-24, 3.5, { keep: 1, wet: .28 }), slip: hand(-28, 3.5, { keep: 2 }), coinTick: hand(-32, 3, { keep: 1, wet: .3 }), drumOpen: hand(-23, 4, { keep: 1, wet: .4 }), shutter: near(-31, { wet: .04, keep: 2 }),
  flush: at(-28, 8, { keep: 3, model: 'HRTF' }), wingsFar: at(-38, 8, { model: 'HRTF' }),
};
for (const n of FOLEY) SOUNDS[n] ??= at(-32, 4);
for (const n of SPECIES) SOUNDS[n] = bird({ skylark: -30, cuckoo: -26, woodpecker: -27, robin: -29, bumblebee: -41, fieldCricket: -37, treeCricket: -38, grasshopper: -41, pondFrog: -33, treeFrog: -35, toad: -34, gull: -29, buzzard: -29, redKite: -28, curlew: -29, sparrow: -33, swallow: -34, meadowPipit: -32, chiffchaff: -30, yellowhammer: -30, woodWarbler: -29 }[n] ?? -28.5, /Cricket|grasshopper|bumblebee/.test(n) ? { wet: .12 } : /Frog|toad/.test(n) ? { wet: .4 } : {});
SOUNDS.pondFrog.bird = SOUNDS.treeFrog.bird = SOUNDS.toad.bird = true;
for (const n of Object.keys(SURF)) SOUNDS['step:' + n] = { fn: 'step', arg: n, lufs: -27, near: true, wet: .20, bus: 'foot' };
// Loops for emitter(name, pos, opts)
export const LOOPS = {
  seep: { lufs: -40, ref: 2 }, trickle: { lufs: -37, ref: 2 }, brook: { lufs: -31, ref: 3 }, stream: { lufs: -28, ref: 4 }, rapids: { lufs: -25, ref: 5 }, fall: { lufs: -24, ref: 5 }, lapping: { lufs: -32, ref: 3, p: .5 }, leafDrip: { lufs: -38, ref: 4 },
  kettle: { lufs: -39, ref: 1.2, bus: 'inside', wet: .25 },
  fire: { lufs: -30, ref: 2.5, bus: 'fauna', wet: .3 }, hollowWind: { lufs: -36, ref: 10, p: .8, wind: 2.2, bus: 'tree', wet: .5 }, midges: { lufs: -50, ref: 2, bus: 'fauna' }, cicada: { lufs: -36, ref: 10, bus: 'fauna' }, meadowBuzz: { lufs: -44, ref: 6, bus: 'fauna' },
  rainLeaf: { lufs: -34, ref: 8, p: .6, wet: .3, bus: 'tree' }, rainWater: { lufs: -35, ref: 4, p: .6, wet: .3, bus: 'water' }, rainGrass: { lufs: -37, ref: 6, p: .6, bus: 'tree' }, rainHood: { lufs: -38, ref: 1, bus: 'foot' },
  birch: { lufs: -32, ref: 8, p: .6, wind: 1.8, bus: 'tree' }, aspen: { lufs: -34, ref: 8, p: .6, wind: 2.3, bus: 'tree' }, oak: { lufs: -31, ref: 8, p: .6, wind: 1.8, bus: 'tree' }, pine: { lufs: -32, ref: 8, p: .6, wind: 1.8, bus: 'tree', strouhal: true }, spruce: { lufs: -35, ref: 8, p: .6, wind: 1.5, bus: 'tree', strouhal: true },
  grass: { lufs: -37, ref: 8, p: .6, wind: 1.6, bus: 'tree' }, dryGrass: { lufs: -37, ref: 8, p: .6, wind: 1.7, bus: 'tree' }, crop: { lufs: -36, ref: 8, p: .6, wind: 1.6, bus: 'tree' },
};
for (const n of Object.keys(BEDS)) LOOPS[n] ??= { lufs: -36, ref: 5 };
// other names people may reasonably ask for
export const ALIAS = { skip: 'stoneSkip', clink: 'glassClink', pour: 'teaPour', handshake: 'handClasp', splash: 'splashSmall', bigSplash: 'plunge', door: 'doorCreak', doorOpen: 'doorCreak', doorClose: 'doorShut', bird: 'flush', birdFlush: 'flush', wings: 'flush', frogPlop: 'plop', pebblePlop: 'plop', stone: 'pebble', creak: 'branchCreak', woodCreak: 'jettyCreak', waterfall: 'fall', river: 'stream', campfire: 'fire', leaves: 'oak', wind: 'hollowWind', frog: 'pondFrog', cricket: 'fieldCricket', owl: 'tawnyOwl', kite: 'redKite', bee: 'bumblebee', bush: 'brushLeaves', splashdown: 'plunge' };
export const nameOf = n => SOUNDS[n] || LOOPS[n] ? n : ALIAS[n] ?? null;

// ---------------------------------------------------------------- ground names -> step recipe
const EXACT = new Set(Object.keys(SURF));
const RULES = [[/gravel|pebble|shingle|cinder/, 'gravel'], [/mossy.?rock/, 'stone'], [/rocky.?trail/, 'grit'], [/lily|\bpad\b/, 'lily'], [/dock|jetty|pier|boardwalk/, 'dock'], [/bridge|plank|wood|timber|log|board|floor/, 'wood'], [/scree|talus|rubble/, 'scree'], [/metal|iron|grate/, 'stone'], [/sand|beach/, 'sand'], [/mud|bog|silt|marsh/, 'mud'], [/needle|pine/, 'needles'], [/leaves|leaf|litter/, 'leaves'], [/moss/, 'moss'], [/cobble|slab|stair|step|stone|rock|cliff|brick|tile|limestone|bone|ruin/, 'stone'], [/chalk|grit/, 'grit'], [/withered|dry.?grass|straw|heather/, 'dryGrass'], [/tall.?grass|meadow|reed|crop|canola|fern/, 'tallGrass'], [/grass|turf|clover/, 'grass'], [/dirt|earth|soil|path|trail|ground|forest|mulch/, 'dirt'], [/water|puddle/, 'puddle']];
const seen = new Map();
export function surfaceOf(name) { if (!name) return 'grass'; if (EXACT.has(name)) return name; let s = seen.get(name); if (!s) { const n = String(name).toLowerCase(); s = RULES.find(([re]) => re.test(n))?.[1] ?? 'dirt'; seen.set(name, s); } return s; }

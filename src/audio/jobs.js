// jobs.js - what a bake worker can do. Pure functions, so the same table runs in the worker, in Node tests and inline.
import { bake } from './beds.js'; import { phrase } from './fauna.js'; import { footstep } from './steps.js'; import { foley } from './foley.js'; import { impulse } from './spaces.js';
export const JOBS = { bed: (...a) => [bake(...a)], phrase: (...a) => [phrase(...a)], step: (...a) => [footstep(...a)], foley: (...a) => [foley(...a)], ir: (...a) => impulse(...a) };

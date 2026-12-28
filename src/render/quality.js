// quality.js - the graphics settings. Full is the world as it is meant to be, and what everybody starts with; the others give up a little at a time for smaller computers. Everything changes at once, nothing has to be loaded again.
import { settings } from '../core/settings.js'; import { picture } from './renderer.js';
export const LEVELS = {
  full: { label: 'Full', note: 'The world as it is meant to be.', rows: 1080, grass: 3, trees: 3, shadows: 3, water: true, soft: true, fps: 0 },
  high: { label: 'High', note: 'Nearly the same, a little lighter.', rows: 900, grass: 2, trees: 2, shadows: 2, water: true, soft: true, fps: 0 },
  medium: { label: 'Medium', note: 'For laptops: thinner grass, simpler shadows.', rows: 720, grass: 1, trees: 1, shadows: 1, water: true, soft: false, fps: 0 },
  low: { label: 'Low', note: 'For older computers. The quickest there is.', rows: 540, grass: 0, trees: 0, shadows: 0, water: false, soft: false, fps: 0 },
};
// what the steps 0..3 of a single setting mean
export const STEPS = { rows: [540, 720, 900, 1080], grass: [.25, .5, .78, 1], trees: [.35, .55, .8, 1], shadows: [[1024, [2, 6, 14]], [1024, [1, 4, 10]], [2048, [1, 4, 12]], [2048, [1, 3, 8]]] };
export const gfx = () => ({ ...LEVELS[LEVELS[settings.gfx] ? settings.gfx : 'full'], ...settings.gfxOwn });
let was = '';
export function applyQuality(ctx) {
  if (!ctx?.pipeline) return; const g = gfx(), key = JSON.stringify(g), q = ctx.quality; q.fps = g.fps; if (key === was) return; was = key;
  q.grass = STEPS.grass[g.grass]; q.trees = STEPS.trees[g.trees]; q.mirror = g.water; ctx.shadow?.fineness?.(...STEPS.shadows[g.shadows]); ctx.pipeline.setEffects(g.soft, g.soft); if (ctx.governor) ctx.governor.floor = g.rows < 900 ? 0 : 1;
  if (picture.rows !== g.rows) { picture.rows = g.rows; ctx.resize?.(); }
}

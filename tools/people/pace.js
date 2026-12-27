// the numbers core/settings.js sets for a walking pace, without the browser
import { MOVE } from '../../src/player/move.js'; import { GAIT } from '../../src/player/gait.js';
export function applyPace(p) { MOVE.walk = p; MOVE.jog = Math.min(p * 1.95, 7); MOVE.stroll = p * .6; GAIT.stride = 1.25 * (p / 1.7) ** .62; GAIT.runLo = p * 1.28; GAIT.runHi = p * 1.8; }

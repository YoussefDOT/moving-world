// The world is a loop: when the walker crosses the seam the player module steps back by one lap ( event 'wrap' ). Animals must not notice.
// So everything alive lives in its own endless coordinates, and only the drawing takes the laps off again.
import { Vector3 } from 'three/webgpu'; import { uniform } from 'three/tsl';
export const lap = uniform(new Vector3());                                   // add to a life position to get a world position

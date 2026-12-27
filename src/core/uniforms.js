import { Color, Vector2, Vector3, Vector4 } from 'three/webgpu';
import { uniform } from 'three/tsl';
// One set for the whole game. Never use TSL `time` or `cameraPosition` in world shaders: no previous value, and wrong in shadow passes.
export const u = {
  time: uniform(0), timePrev: uniform(0),
  eye: uniform(new Vector3()), eyePrev: uniform(new Vector3()),
  sunDir: uniform(new Vector3(-0.77, 0.56, -0.28)), sunColor: uniform(new Color(9, 7.8, 6.3)),
  skyAmbient: uniform(new Color(0.9, 1.25, 1.7)), groundAmbient: uniform(new Color(0.35, 0.36, 0.22)),
  wetness: uniform(0),
  walker: uniform(new Vector4(0, 0, 0, 0)), walkerPrev: uniform(new Vector4(0, 0, 0, 0)), // xyz feet, w speed
  exposure: uniform(0.5),
  resolution: uniform(new Vector2(1280, 720)),   // internal (pre-upscale) size
  outResolution: uniform(new Vector2(1920, 1080)),
  fovScale: uniform(1),                          // pixels per metre at 1 m, internal resolution
  mipBias: uniform(-0.585),
  underwater: uniform(0),
};

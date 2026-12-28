// only for tools/map/icons.mjs: a picture in linear light that can be read back
import { FloatType, RenderTarget } from 'three/webgpu';
export const target = (n) => new RenderTarget(n, n, { type: FloatType, samples: 1 });
export const floats = (px) => px;

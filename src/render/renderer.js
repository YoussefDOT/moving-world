import { WebGPURenderer, PerspectiveCamera, Scene, PCFShadowMap, NoToneMapping } from 'three/webgpu';
// how many rows of pixels the finished picture has at most. The graphics settings lower it ( quality.js )
export const picture = { rows: 1080 };
export async function createRenderer(canvas) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('This world needs WebGPU. Please open it in a recent Chrome.');
  const { maxBufferSize, maxStorageBufferBindingSize, maxStorageBuffersPerShaderStage, maxSampledTexturesPerShaderStage } = adapter.limits;
  const renderer = new WebGPURenderer({ canvas, antialias: false, alpha: false, reversedDepthBuffer: true, powerPreference: 'high-performance',
    requiredLimits: { maxBufferSize, maxStorageBufferBindingSize, maxStorageBuffersPerShaderStage, maxSampledTexturesPerShaderStage } });
  await renderer.init();
  if (!renderer.backend.isWebGPUBackend) throw new Error('This world needs WebGPU. Please open it in a recent Chrome.');
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; renderer.toneMapping = NoToneMapping;
  const camera = new PerspectiveCamera(56, 16 / 9, 0.12, 12000); camera.rotation.order = 'YXZ';
  const scene = new Scene();
  const resize = () => { const w = Math.max(2, innerWidth), h = Math.max(2, innerHeight); renderer.setPixelRatio(Math.min(devicePixelRatio, picture.rows / h)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  resize(); addEventListener('resize', resize);
  return { renderer, scene, camera, resize };
}

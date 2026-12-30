import { DirectionalLight, GPUTimer, HemisphereLight, Mesh, MeshBasicNodeMaterial, SphereGeometry, BackSide, Vector3 } from 'three/webgpu';
import { mix, normalize, positionLocal, vec3, float } from 'three/tsl';
import { createRenderer } from './render/renderer.js'; import { createPipeline, post } from './render/pipeline.js'; import { ClipmapShadowNode } from './render/ClipmapShadowNode.js'; import { Governor } from './render/governor.js'; import { g as grade } from './render/grade.js';
import { u } from './core/uniforms.js'; import { flags, wants, L } from './core/config.js'; import { Events } from './core/events.js'; import { assets } from './core/assets.js';
import { FrameClock } from './player/clock.js'; import { MODULES, loadWorld } from './modules.js'; import { applyQuality } from './render/quality.js';

const SUN = new Vector3();
export const sunVector = (elevDeg, azDeg = 290, out = SUN) => { const e = elevDeg * Math.PI / 180, a = azDeg * Math.PI / 180; return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); };

export async function create({ canvas, walks = null, spawn, firstBench = spawn, onProgress = () => {} }) {
  const { renderer, scene, camera, resize } = await createRenderer(canvas);
  const ctx = { renderer, scene, camera, canvas, resize, walks, u, assets, events: new Events(), post, grade, spawn, firstBench, flags, quality: { scale: flags.scale ?? 2 / 3, grass: 1, trees: 1, shadows: 1, volumetrics: 1 }, modules: {} };
  if (flags.at) { const [x, z, h = 0, p = 0, eye = 0] = flags.at; ctx.spawn = { x, z, yaw: -h * Math.PI / 180, pitch: p * Math.PI / 180 }; ctx.eyeLift = eye; }
  const sun = new DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.position.copy(sunVector(34)).multiplyScalar(100); scene.add(sun, sun.target);
  ctx.sun = sun; ctx.shadow = new ClipmapShadowNode(sun, { camera }); sun.shadow.shadowNode = ctx.shadow; ctx.setSun = (elev, az) => { sunVector(elev, az); u.sunDir.value.copy(SUN); sun.position.copy(SUN).multiplyScalar(100); sun.updateMatrixWorld(); }; ctx.setSun(34);
  sun.color.setRGB(9, 7.8, 6.3); ctx.hemi = new HemisphereLight(0xffffff, 0xffffff, 1); ctx.hemi.color.setRGB(.9, 1.25, 1.7); ctx.hemi.groundColor.setRGB(.35, .36, .22); scene.add(ctx.hemi);
  onProgress(.02, 'land');
  await loadWorld(ctx);
  const list = MODULES.filter((m) => (!m.when || m.when()) && (m.stub ? flags.stub : wants(m.name)) && !(flags.stub && m.world)); const failed = []; const weigh = (m) => ({ trees: 9, places: 8, water: 3, people: 2.5, terrain: 1.8, audio: 1 })[m.name] ?? .5, whole = list.reduce((a, m) => a + weigh(m), 0); let built = 0;   // how long each part takes, so that the bar runs evenly
  for (const m of list) {
    const t = performance.now();
    try { const mod = await (await m.load()).create(ctx); if (mod) { mod.name ??= m.name; ctx.modules[mod.name] = mod; } } catch (e) { failed.push(m.name); console.error(`module ${m.name} failed`, e); if (m.required) throw e; }
    if (flags.dev) console.log(`module ${m.name} ${(performance.now() - t).toFixed(0)}ms`);
    built += weigh(m); onProgress(.04 + .38 * built / whole, m.name); await new Promise((r) => setTimeout(r));
  }
  if (ctx.eyeLift) ctx.player.eyeOffset = ctx.eyeLift;
  if (!ctx.modules.sky) { // plain dome until the sky module is present
    const m = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false }), y = normalize(positionLocal).y.max(0); m.colorNode = mix(vec3(1.1, 2, 2.68), vec3(.13, .51, 1.5), y.pow(float(.5)));
    const dome = new Mesh(new SphereGeometry(8000, 32, 16), m); dome.frustumCulled = false; dome.renderOrder = 1000; scene.add(dome); ctx.dome = dome;
  }
  const pipe = ctx.pipeline = createPipeline({ renderer, scene, camera, scale: ctx.quality.scale }), clock = new FrameClock(), mods = Object.values(ctx.modules), player = ctx.modules.player, gov = new Governor(ctx, pipe), timer = new GPUTimer(renderer); ctx.governor = gov; applyQuality(ctx); ctx.events.on('settings', () => applyQuality(ctx));
  // a picture of what one sees, for the save states: ctx.snap() -> Promise of a small webp
  let snapped = null, snapping = null; ctx.snap = () => (snapping ??= new Promise((r) => { snapped = r; })); const SW = 960, SH = 540;
  function snap() { const r = snapped; snapped = snapping = null; try { const c = new OffscreenCanvas(SW, SH), k = Math.max(SW / canvas.width, SH / canvas.height), w = canvas.width * k, h = canvas.height * k; c.getContext('2d').drawImage(canvas, (SW - w) / 2, (SH - h) / 2, w, h); c.convertToBlob({ type: 'image/webp', quality: .84 }).then(r, () => r(null)); } catch (e) { console.warn('picture', e); r(null); } }
  ctx.stats = { fps: 0, cpu: 0, gpu: 0, dt: 0, frames: 0 };
  let timing = false, renderFaults = 0;
  function frame(ts) {
    const t0 = performance.now(), dt = clock.tick(ts); ctx.dt = dt;
    u.timePrev.value = u.time.value; if (!flags.freeze) u.time.value += dt;
    u.eyePrev.value.copy(u.eye.value); player.step(dt); camera.updateMatrixWorld(); u.eye.value.setFromMatrixPosition(camera.matrixWorld);
    renderer.getDrawingBufferSize(u.outResolution.value); u.resolution.value.copy(u.outResolution.value).multiplyScalar(pipe.scale).floor(); u.fovScale.value = u.resolution.value.y / (2 * Math.tan(camera.fov * Math.PI / 360)); u.mipBias.value = Math.log2(pipe.scale);
    ctx.dome?.position.copy(camera.position);
    const measure = !timing && (ctx.stats.frames & 3) === 0; if (measure) { timing = true; timer.begin(); }
    for (const m of mods) { if (m.faults > 20) continue; try { m.update?.(dt, ctx); } catch (e) { if ((m.faults = (m.faults ?? 0) + 1) === 1 || m.faults === 21) console.error(`module ${m.name} update failed${m.faults > 20 ? ', switched off' : ''}`, e); } }   // one broken part never stops the walk
    try { pipe.render(); renderFaults = 0; if (snapped) snap(); if (ctx.wantPhoto) { ctx.wantPhoto = false; canvas.toBlob((b) => b && ctx.events.emit('photo', b), 'image/jpeg', .95); } } catch (e) { if (++renderFaults === 1 || renderFaults === 600) console.error('render failed', e); }
    if (measure) timer.end().then((r) => { timing = false; const ms = r?.delta ?? 0; if (ms > 0) ctx.stats.gpu += (ms - ctx.stats.gpu) * .12; }, () => { timing = false; });
    const s = ctx.stats; s.frames++; s.dt = dt; s.cpu += (performance.now() - t0 - s.cpu) * .1; gov.frame(ts, Math.max(clock.per, ctx.quality.fps ? 1 / ctx.quality.fps : 0));
  }
  // Warm-up: compile everything behind the loading screen, then let shadows, history and streaming settle.
  onProgress(.42, 'light', { to: .86, secs: 3.2 }); const culled = []; scene.traverse((o) => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
  try { await pipe.scenePass.compileAsync(renderer); } catch (e) { console.warn('compileAsync', e); }
  let ft = performance.now(); for (let i = 0; i < 14; i++) { frame(ft += 16.7); await new Promise((r) => requestAnimationFrame(r)); if (i === 4) for (const o of culled) o.frustumCulled = true; onProgress(.86 + .14 * (i + 1) / 14, 'light'); }
  // Left alone and not being played (no mouse capture, no auto-walk, no input for 25 s): a few frames a second, so the game never hogs the machine.
  let lastInput = performance.now(), lastFrame = 0; const touch = () => { lastInput = performance.now(); }; for (const e of ['mousemove', 'keydown', 'pointerdown', 'wheel', 'focus']) addEventListener(e, touch, { passive: true });
  const resting = (ts) => !flags.full && document.pointerLockElement !== canvas && !player.drift.on && !ctx.track?.awake && !ctx.net?.on && performance.now() - lastInput > 25000 && !(navigator.getGamepads?.().some((g) => g)) && ts - lastFrame < 240;
  const loop = (ts) => { if (resting(ts) || ctx.quality.fps && ts - lastFrame < 1000 / ctx.quality.fps - 4) return; lastFrame = ts; frame(ts); };
  return { ctx, failed, frame, start() { renderer.setAnimationLoop(loop); }, stop() { renderer.setAnimationLoop(null); } };
}

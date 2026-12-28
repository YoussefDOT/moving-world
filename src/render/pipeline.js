import { AddEquation, BlendMode, CustomBlending, Matrix4, NoBlending, OneFactor, RenderPipeline, ZeroFactor, UnsignedByteType, RGFormat } from 'three/webgpu';
import { Fn, If, Loop, abs, clamp, exp2, float, ivec2, max, min, mix, smoothstep, vec2, vec3, vec4, pass, mrt, output, velocity, rtt, sample, uniform, luminance, screenUV, screenCoordinate, frameId, interleavedGradientNoise, vogelDiskSample, normalView, packNormalToRGB, unpackRGBToNormal, getViewPosition } from 'three/tsl';
import { taau } from './TAAUNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { filmGrade, g } from './grade.js';
import { flags } from '../core/config.js';

// Modules may add to these before the pipeline is built.
// uv: (uvNode) => uvNode (water on the lens, underwater wobble). hdr: (colour, uv) => colour, before the grade.
export const post = { uvHooks: [], hdrHooks: [], u: { aoStrength: uniform(0.65), focus: uniform(8), aperture: uniform(0), shutter: uniform(0), sharpness: uniform(0.55) } };

// See-through things (lamp glow, smoke, fireflies) must leave the motion and normals of what is behind them alone. three 0.188 has one blend mode
// per target for a whole pass and ignores what a material asks for, so every glow overwrote its full square: blurry boxes while moving.
function keepUnderGlow(renderer, target) {
  const utils = renderer.backend.pipelineUtils, make = utils.createRenderPipeline.bind(utils), ask = target.getBlendMode.bind(target), keep = Object.assign(new BlendMode(CustomBlending), { blendSrc: ZeroFactor, blendDst: OneFactor, blendEquation: AddEquation, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor, blendEquationAlpha: AddEquation });
  let material = null; utils.createRenderPipeline = (object, promises) => { material = object.material; try { return make(object, promises); } finally { material = null; } };
  target.getBlendMode = (name) => (name !== 'output' && material?.transparent && material.blending !== NoBlending ? keep : ask(name));
}

export function createPipeline({ renderer, scene, camera, scale = 2 / 3 }) {
  const P = post.u;
  const scenePass = pass(scene, camera, { samples: 0 }); scenePass.name = 'Scene'; scenePass.setResolutionScale(scale);
  scenePass.setMRT(mrt({ output, normal: vec4(packNormalToRGB(normalView), 1), velocity }));
  keepUnderGlow(renderer, scenePass.getMRT());
  const tColor = scenePass.getTextureNode('output'), tDepth = scenePass.getTextureNode('depth'), tVel = scenePass.getTextureNode('velocity'), tNormal = scenePass.getTextureNode('normal');
  scenePass.getTexture('normal').type = UnsignedByteType; scenePass.getTexture('velocity').format = RGFormat;

  const gtao = ao(tDepth, sample((uv) => unpackRGBToNormal(tNormal.sample(uv).rgb)), camera);
  gtao.resolutionScale = 0.5; gtao.useTemporalFiltering = flags.x.includes('tao');   // fixed pattern: a rotating one crawls while walking gtao.samples.value = 12; gtao.radius.value = 0.45; gtao.thickness.value = 0.25; gtao.scale.value = 1.1;   // thin: twigs in front of a trunk must not paint it black

  const viewDist = () => max(scenePass.getViewZNode().negate(), 0.05);
  const lit = rtt(Fn(() => {                                   // same scale as the scene: TAAU loads depth and velocity with these texels
    const src = tColor.sample(screenUV).toVar(), d = viewDist().toVar();
    const w = smoothstep(18, 60, d).oneMinus().mul(flags.x.includes('noao') ? 0 : 1).mul(P.aoStrength).mul(mix(1, 0.35, smoothstep(0.25, 1.6, luminance(src.rgb)))).mul(tNormal.sample(screenUV).a);
    return vec4(src.rgb.mul(mix(1, gtao.getTextureNode().sample(screenUV).r, w)), src.a);   // alpha = reactive mask for TAAU
  })(), null, null, { resolutionScale: scale, depthBuffer: false }); lit.name = 'Lit';

  const taa = taau(lit, tDepth, tVel, camera); taa.currentFrameWeight = 0.045;
  const tHDR = taa.getTextureNode();
  const bl = bloom(tHDR, 0.12, 0.6, 1.0);
  [[1, 1, 1], [1, .92, .85], [1, .80, .62], [1, .62, .40], [1, .50, .28]].forEach((c, i) => bl.bloomTintColors[i].set(...c));

  const ign = interleavedGradientNoise(screenCoordinate.xy.add(float(frameId.mod(64)).mul(5.588238))), TAPS = 10;
  const lens = Fn(() => {
    let uvN = screenUV; for (const h of post.uvHooks) uvN = h(uvN);
    const uv = vec2(uvN).toVar(), px = vec2(1).div(vec2(tHDR.size())).toVar(), dist = viewDist().toVar();
    const near = smoothstep(0.7, 0.25, dist).mul(9), far = smoothstep(P.focus.mul(1.6), P.focus.mul(9), dist).mul(4.5);
    const coc = near.add(far).mul(P.aperture).toVar();
    const motion = tVel.sample(uv).xy.mul(vec2(0.5, -0.5)).mul(P.shutter).toVar(), mPix = motion.div(px).length().toVar();
    motion.mulAssign(min(1, float(28).div(max(mPix, 1e-3))));
    const col = vec3(0).toVar(), warped = post.uvHooks.length ? uv.sub(screenUV).length().greaterThan(1e-5) : null;
    const amount = max(coc, mPix.sub(1.5)).toVar(), gather = amount.greaterThan(0.75);
    // RCAS in a reversible tone-mapped space. Always on: a walking picture must be as sharp as a still one.
    const p0 = uv.div(px).sub(0.5).toVar(), hi = ivec2(tHDR.size()).sub(1), p = ivec2(p0.add(0.5).floor()).toVar();
    const tm = (x, y) => { const c = max(tHDR.load(p.add(ivec2(x, y)).clamp(ivec2(0), hi)).rgb, 0).toVar(); return c.div(max(c.r, c.g, c.b).add(1)).toVar(); };
    const e = tm(0, 0), b = tm(0, -1), d = tm(-1, 0), f = tm(1, 0), h = tm(0, 1), mn = min(b, d, f, h).toVar(), mx = max(b, d, f, h).toVar();
    const l3 = max(min(mn, e).div(mx.mul(4).max(1e-4)).negate(), max(mx, e).oneMinus().div(mn.mul(4).sub(4).min(-1e-4))).toVar();
    const lobe = clamp(max(l3.r, l3.g, l3.b), -0.1875, 0).mul(exp2(P.sharpness.negate())).toVar(), r = b.add(d).add(f).add(h).mul(lobe).add(e).div(lobe.mul(4).add(1)).clamp(0, 0.999).toVar();
    col.assign(r.div(max(r.r, r.g, r.b).oneMinus().max(1e-3)));
    If(warped ? gather.or(warped) : gather, () => {
      const phi = ign.mul(6.2831853), soft = vec3(0).toVar();
      Loop(TAPS, ({ i }) => { const o = vogelDiskSample(i, TAPS, phi).mul(coc).mul(px).add(motion.mul(float(i).add(ign).div(TAPS).sub(0.5))); soft.addAssign(tHDR.sample(uv.add(o)).level(0).rgb); });
      col.assign(mix(col, soft.div(TAPS), warped ? warped.select(float(1), smoothstep(0.75, 2.5, amount)) : smoothstep(0.75, 2.5, amount)));
    });
    let c = col.add(bl.rgb); for (const h of post.hdrHooks) c = h(c, uv);
    return c;
  })();

  // ?view=velerr : how wrong the motion of each pixel is, in output pixels, against the motion of a static world (use with &freeze). Black = right, red = 1 px and more, blue = under half a pixel
  const VP = uniform(new Matrix4()), VPprev = uniform(new Matrix4()), camW = uniform(camera.matrixWorld), pInv = uniform(new Matrix4()), tmpM = new Matrix4();
  const trackCamera = () => { camera.updateMatrixWorld(); VPprev.value.copy(VP.value); VP.value.multiplyMatrices(camera.projectionMatrix, tmpM.copy(camera.matrixWorld).invert()); pInv.value.copy(camera.projectionMatrix).invert(); };
  const velErr = () => { const w = camW.mul(vec4(getViewPosition(screenUV, tDepth.sample(screenUV).r, pInv), 1)), a = VP.mul(w), b = VPprev.mul(w), v = a.xy.div(a.w).sub(b.xy.div(b.w)), e = tVel.sample(screenUV).xy.sub(v).mul(vec2(960, 540)).length().toVar(); return vec4(smoothstep(0.5, 1.5, e), smoothstep(3, 8, e), smoothstep(0.12, 0.5, e).mul(0.6), 1); };
  const pipeline = new RenderPipeline(renderer); pipeline.outputColorTransform = false;
  const dbg = { velerr: velErr, velocity: () => vec4(tVel.xy.abs().mul(20), 0, 1), normal: () => vec4(tNormal.rgb, 1), ao: () => vec4(vec3(gtao.getTextureNode().r), 1), depth: () => vec4(vec3(viewDist().div(200)), 1), raw: () => vec4(tHDR.rgb.mul(g.ev), 1) }[flags.view];
  pipeline.outputNode = dbg ? dbg() : vec4(filmGrade({ hdr: lens, ev: g.ev, lift: g.lift, gain: g.gain, pw: g.pow, sat: g.sat, uv: screenUV, px: screenCoordinate.xy, vig: g.vignette, grain: g.grain, seed: g.seed }), 1);
  // contact shade and glow can be left out: then their passes are not drawn at all
  const on = { ao: true, glow: true }; for (const [node, k] of [[gtao, 'ao'], [bl, 'glow']]) { const draw = node.updateBefore.bind(node); let n = 0; node.updateBefore = (f) => { if (on[k] || n < 3) { n++; return draw(f); } }; }
  const shade = P.aoStrength.value; let frame = 0;
  return { pipeline, setEffects(ao, glow) { on.ao = ao; on.glow = glow; P.aoStrength.value = ao ? shade : 0; }, scenePass, gtao, taa, bloom: bl, lit, get scale() { return scale; },
    setScale(s) { scale = s; scenePass.setResolutionScale(s); lit.setResolutionScale(s); },
    render() { if (flags.view === 'velerr') trackCamera(); g.seed.value = (frame = (frame + 1) % 977) * 0.6180339; bl.strength.value = on.glow ? g.bloom.value : 0; bl.threshold.value = 1.1 / g.ev.value; bl.smoothWidth.value = 0.8 / g.ev.value; pipeline.render(); } };
}

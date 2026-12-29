import { CAM } from '../player/rig.js'; import { MOVE } from '../player/body.js'; import { GAIT } from '../player/gait.js';
// Camera presets from report 04, section 3.3.
export const PRESETS = {
  natural: { label: 'Natural', bob: .70, look: 'handheld', horizonLock: .65, fov: 56, residual: .12, rollStep: .16, yawStep: .13, pace: 1 },
  footage: { label: 'Footage', bob: .40, look: 'gimbal', horizonLock: .85, fov: 52, residual: .12, rollStep: .16, yawStep: .13, pace: .8 },
  gopro: { label: 'Raw GoPro', bob: 1.0, look: 'handheld', horizonLock: 0, fov: 61, residual: .35, rollStep: .5, yawStep: .4, pace: 1 },
  still: { label: 'Still', bob: 0, look: 'direct', horizonLock: .65, fov: 56, residual: .12, rollStep: 0, yawStep: 0, pace: 1 },
};
const DEF = { preset: 'natural', bob: .70, fov: 56, sens: 1, pace: 4.5, blur: 0, invertY: false, volume: .85, narration: false, captions: true, grain: true, hints: true,
  camera: false, cameraId: null, headLook: 1, headTurn: true, headFlipX: false, headFlipY: false, mirrored: [], handSmooth: .5, handSignals: true, skin: .3, sleeve: 'linen',   // this line belongs to src/track
  dev: false,                                                                     // dev password given: camera hands may be used
  gfx: 'full', gfxOwn: {},                                                       // graphics: a level of src/render/quality.js, and single things set by hand
  name: '', outfit: 0, dress: {}, voices: 1, mic: null, loudspeakers: false };                      // walking together: dress = { outfit: [ four colours ] }
const KEY = 'mw.settings';
export const settings = { ...DEF, ...(() => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } })() };
if (!settings.quick) { if (settings.pace === 2.4) settings.pace = DEF.pace; settings.quick = 1; }   // 2026-12-28: the quickest walk became the usual one. Whoever had never moved the slider gets it as well
let ctx = null, together = null;
// In company one pace holds for everybody: the host's, in metres per second. null = my own again
export const setPace = (v) => { together = v; applySettings(); };
export const myPace = () => settings.pace * (PRESETS[settings.preset] ?? PRESETS.natural).pace;
export function applySettings(c = ctx) {
  ctx = c; const s = settings, p = PRESETS[s.preset] ?? PRESETS.natural;
  CAM.bob = s.bob; CAM.fov = s.fov; CAM.horizonLock = p.horizonLock; CAM.residual = p.residual; CAM.rollStep = p.rollStep; CAM.yawStep = p.yawStep; 
  const pace = together ?? s.pace * p.pace; MOVE.walk = pace; MOVE.jog = Math.min(pace * 1.95, 7); MOVE.stroll = pace * .6;       // the stride grows with the pace, so a quick walk stays a walk
  GAIT.stride = 1.25 * (pace / 1.7) ** .62; GAIT.runLo = pace * 1.28; GAIT.runHi = pace * 1.8;
  if (c) { c.player.rig.mode = p.look; c.player.input.sens = s.sens; c.player.input.invertY = s.invertY; c.post.u.shutter.value = s.blur; c.grade.grain.value = s.grain ? .014 : .006; c.audio?.setVolume?.(s.volume); c.audio?.narration?.(s.narration); c.audio?.speakers?.(s.loudspeakers); c.voice?.setVolume?.(s.voices); c.events.emit('settings', together ? { ...s, pace: together / p.pace } : s); }
}
export function set(patch) { Object.assign(settings, patch); if (patch.preset) { const p = PRESETS[patch.preset]; settings.bob = p.bob; settings.fov = p.fov; } try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch {} applySettings(); }

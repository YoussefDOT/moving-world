// worker.js - looks at the camera, off the main thread. Three of these: one for each hand, so that two hands take no longer than one, and one for the head. They run on the processor, so the graphics card stays with the world.
// The picture is read, measured and thrown away here. Nothing is stored or sent anywhere: only points leave this file.
import { HandLandmarker, FaceLandmarker } from '@mediapipe/tasks-vision'; import { Light } from './light.js'; import { cover, inHead } from './sort.js';
const WIDE = 640; let kind = 'hands', task = null, light = new Light(), canvas = null, g = null, last = 0, boxes = [], reader = null, paused = false, ms = 0, blind = 0, flip = false, know = {}, off = Infinity, seen = 0, taken = 0;
async function make({ files, model, delegate }) {
  // the library looks for its loader on `self`, and a module only runs once: hand it over every time
  self.ModuleFactory = (await import(/* @vite-ignore */ files.wasmLoaderPath)).default;
  const base = { baseOptions: { modelAssetPath: model, delegate }, runningMode: 'VIDEO' };
  return kind === 'hands' ? HandLandmarker.createFromOptions(files, { ...base, numHands: 1, minHandDetectionConfidence: .35, minHandPresenceConfidence: .35, minTrackingConfidence: .35 })
    : FaceLandmarker.createFromOptions(files, { ...base, numFaces: 1, minFaceDetectionConfidence: .35, minFacePresenceConfidence: .4, minTrackingConfidence: .4, outputFacialTransformationMatrixes: true });
}
const box = (l, grow) => { let a = 1, b = 1, c = 0, d = 0; for (const p of l) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); } const x = (c - a) * grow, y = (d - b) * grow; return [a - x, b - y, c + x, d + y]; };
// When was this picture taken? Not when it reached us: that differs by up to a whole picture and would make steady movement look jerky. The camera's own clock is even; the quickest arrival tells how it relates to ours.
function clock(stamp, t0) { if (!(stamp > 0)) return t0; const o = t0 - stamp / 1000; off = Number.isFinite(off) && Math.abs(o - off) < 400 ? Math.min(o, off + .02) : o; return stamp / 1000 + off; }
function look(img, w0, h0, stamp) {
  const t0 = performance.now(), w = Math.min(WIDE, w0) & ~1, h = Math.round(w * h0 / w0) & ~1; if (w < 32 || h < 32) return;
  const at0 = clock(stamp, t0); if (kind === 'head' && at0 - taken < 24) return; taken = at0;       // a 60 picture camera: the head is calm enough with every second one
  if (!canvas || canvas.width !== w || canvas.height !== h) { canvas = new OffscreenCanvas(w, h); g = canvas.getContext('2d', { willReadFrequently: true, alpha: false }); light = new Light(); }
  g.setTransform(flip ? -1 : 1, 0, 0, 1, flip ? w : 0, 0); g.filter = kind === 'hands' && light.gain > 2.4 ? 'blur(1.1px)' : 'none'; g.drawImage(img, 0, 0, w, h); const mine = know.lost ? null : boxes[0], im = light.process(g.getImageData(0, 0, w, h), kind === 'hands' ? [...boxes, ...(know.head ? [know.head] : []), ...(know.other ? [know.other] : [])] : boxes);
  // what is already known to be something else cannot be mistaken for this hand: the head, and the hand that the other worker follows. A hand in front of them stays visible
  if (kind === 'hands') { const keep = know.sure && mine ? [grown(mine, .35)] : []; seen++; if (know.head && !(know.peek && !know.sure && seen % 14 < 5)) cover(im, inHead(know.head), true, [...keep, ...(know.other ? [grown(know.other, .35)] : [])]); if (know.other) cover(im, grown(know.other, .12), false, mine ? [grown(mine, .20)] : []); if (know.bad && !know.sure) cover(im, grown(know.bad, -.06), false, []); }
  const t = last = Math.max(last + 1, Math.round(t0)), at = performance.timeOrigin + at0, r = task.detectForVideo(im, t), out = { type: kind, at, aspect: w / h, light: { word: light.word, level: light.level, gain: light.gain, noise: light.noise } }, move = [];
  if (kind === 'hands') { boxes = r.landmarks.map((l) => box(l, .1)); out.hands = r.landmarks.map((l, i) => { const img = new Float32Array(63), world = new Float32Array(63); l.forEach((p, k) => { img[k * 3] = p.x; img[k * 3 + 1] = p.y; img[k * 3 + 2] = p.z; const q = r.worldLandmarks[i][k]; world[k * 3] = q.x; world[k * 3 + 1] = q.y; world[k * 3 + 2] = q.z; }); move.push(img.buffer, world.buffer); const s = (r.handednesses ?? r.handedness)[i][0]; return { side: s.categoryName === 'Right' ? 1 : -1, score: s.score, img, world, box: box(l, 0) }; }); }
  else { const l = r.faceLandmarks[0]; boxes = l ? [box(l, .05)] : []; out.face = l ? { m: Float32Array.from(r.facialTransformationMatrixes[0].data), box: box(l, 0) } : null; }
  blind = boxes.length || know.other || know.head ? 0 : blind + 1; light.guess = blind > 12 ? (blind / 6 | 0) % 3 : 0;
  ms += (performance.now() - t0 - ms) * (ms ? .1 : 1); out.ms = ms; postMessage(out, move);
}
const grown = (b, k) => { const x = (b[2] - b[0]) * k, y = (b[3] - b[1]) * k; return [b[0] - x, b[1] - y, b[2] + x, b[3] + y]; };
async function read(stream) { reader = stream.getReader(); for (;;) { const { done, value } = await reader.read(); if (done) return; try { if (task && !paused) look(value, value.displayWidth, value.displayHeight, value.timestamp); } catch (e) { postMessage({ type: 'fault', text: String(e?.message ?? e) }); } finally { value.close(); } } }
self.onmessage = async ({ data }) => {
  if (data.type === 'start') { kind = data.kind; flip = !!data.flip; try { task = await make(data); postMessage({ type: 'ready', kind }); } catch (e) { postMessage({ type: 'failed', kind, text: String(e?.message ?? e) }); } if (data.stream) read(data.stream); }
  else if (data.type === 'know') know = data; else if (data.type === 'flip') flip = data.on;
  else if (data.type === 'frame') { try { if (task && !paused) look(data.bitmap, data.bitmap.width, data.bitmap.height, data.stamp); } catch (e) { postMessage({ type: 'fault', text: String(e?.message ?? e) }); } data.bitmap.close(); postMessage({ type: 'next' }); }
  else if (data.type === 'pause') paused = data.on;
};

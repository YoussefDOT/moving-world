// Builds GPU-ready textures (.mwt = 'MWT1' + u32 header size + JSON + BC7/BC5 mip data) from assets-src.
// a: albedo + height or cut-out (BC7 sRGB)   n: normal xy (BC5)   r: roughness, AO (BC5, half size)
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { encode as encodeBC7 } from './bc7.mjs';
import { encodeBC5 } from './bc5.mjs';
import { mipsAlbedo, mipsNRA, preserveCoverage, bleed } from './mips.mjs';
const OUT = 'public/world/tex';
const raw = (file, w, h, pix = 'rgba') => execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `scale=${w}:${h}:flags=area`, '-f', 'rawvideo', '-pix_fmt', pix, '-frames:v', '1', '-'], { maxBuffer: 2 ** 30 });
function write(name, fmt, srgb, mips, extra = {}) {
  let off = 0; const m = mips.map((x) => { const r = { w: x.w, h: x.h, off, len: x.data.length }; off += x.data.length; return r; });
  let head = Buffer.from(JSON.stringify({ fmt, srgb, w: mips[0].w, h: mips[0].h, mips: m, ...extra })); head = Buffer.concat([head, Buffer.alloc((16 - (head.length + 8) % 16) % 16, 32)]);
  const sz = Buffer.alloc(4); sz.writeUInt32LE(head.length); writeFileSync(`${OUT}/${name}.mwt`, Buffer.concat([Buffer.from('MWT1'), sz, head, ...mips.map((x) => Buffer.from(x.data))]));
}
const S2L = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }, L2S = (x) => 255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);
export function job(j) {
  const { name, w = 1024, h = w } = j, log = [];
  if (j.color) {
    let a = Uint8Array.from(raw(j.color, w, h)); const n = w * h, cut = !!j.alpha;
    if (j.alpha) { const m = raw(j.alpha, w, h, 'gray'); for (let i = 0; i < n; i++) a[i * 4 + 3] = m[i]; a = bleed(a, w, h, 128); }
    else if (j.height) { const m = raw(j.height, w, h, 'gray'); let lo = 255, hi = 0; const s = Uint8Array.from(m).sort(); lo = s[n * .01 | 0]; hi = s[n * .99 | 0]; for (let i = 0; i < n; i++) a[i * 4 + 3] = Math.max(0, Math.min(255, (m[i] - lo) / Math.max(1, hi - lo) * 255)); }
    else for (let i = 0; i < n; i++) a[i * 4 + 3] = 255;
    if (j.lum) { let L = 0, W = 0; for (let i = 0; i < n; i++) { const q = cut ? a[i * 4 + 3] / 255 : 1; L += q * (.2126 * S2L(a[i * 4]) + .7152 * S2L(a[i * 4 + 1]) + .0722 * S2L(a[i * 4 + 2])); W += q; }
      const g = j.lum / (L / W); log.push('gain ' + g.toFixed(2)); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const x = S2L(a[i * 4 + c]) * g; a[i * 4 + c] = Math.min(255, L2S(x / (1 + Math.max(0, x - .6) * .5))); } }
    let m = mipsAlbedo(a, w, h, cut); if (cut) m = preserveCoverage(m, .5);
    write(name + '_a', 'bc7', true, m.map((x) => { const r = encodeBC7(x.data, x.w, x.h, cut ? [1, 1, 1, 2] : [1, 1, 1, .5]); if (x.w === w) log.push('a rms ' + r.rms.toFixed(1)); return { w: x.w, h: x.h, data: r.data }; }));
  }
  if (j.normal) {
    const nr = raw(j.normal, w, h), s = new Uint8Array(w * h * 4), rough = j.rough && raw(j.rough, w, h, 'gray'), ao = j.ao && raw(j.ao, w, h, 'gray'), arm = j.arm && raw(j.arm, w, h);
    for (let i = 0; i < w * h; i++) { s[i * 4] = nr[i * 4]; s[i * 4 + 1] = nr[i * 4 + 1]; s[i * 4 + 2] = arm ? arm[i * 4 + 1] : rough ? rough[i] : (j.roughness ?? .85) * 255; s[i * 4 + 3] = arm ? arm[i * 4] : ao ? ao[i] : 255; }
    const m = mipsNRA(s, w, h);
    write(name + '_n', 'bc5', false, m.map((x) => { const r = encodeBC5(x.data, x.w, x.h, 0, 1); if (x.w === w) log.push('n rms ' + r.rms.toFixed(1)); return { w: x.w, h: x.h, data: r.data }; }));
    write(name + '_r', 'bc5', false, m.slice(1).map((x) => ({ w: x.w, h: x.h, data: encodeBC5(x.data, x.w, x.h, 2, 3).data })));
  }
  return `${name} ${w}x${h} ${log.join(', ')}`;
}
if (!isMainThread) parentPort.on('message', (j) => { try { parentPort.postMessage({ ok: job(j) }); } catch (e) { parentPort.postMessage({ err: `${j.name}: ${e.message.slice(0, 300)}` }); } });
else if (process.argv[1]?.endsWith('build.mjs')) {
  mkdirSync(OUT, { recursive: true });
  const { jobs } = await import('./jobs.mjs'); const only = process.argv[2]; const cacheFile = 'tools/textures/.cache.json';
  const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile)) : {};
  const code = ['bc7.mjs', 'bc5.mjs', 'mips.mjs'].map((f) => readFileSync('tools/textures/' + f, 'utf8')).join('');
  const key = (j) => createHash('sha1').update(code + JSON.stringify(j)).digest('hex');
  const q = jobs.filter((j) => (!only || j.name.includes(only)) && !(cache[j.name] === key(j) && existsSync(`${OUT}/${j.name}_${j.color ? 'a' : 'n'}.mwt`))).sort((a, b) => (b.w ?? 1024) - (a.w ?? 1024));
  const total = q.length, t0 = Date.now(); let bad = 0;
  await Promise.all(Array.from({ length: Math.min(total, Math.max(1, cpus().length - 2)) }, () => new Promise((done) => {
    const wk = new Worker(new URL(import.meta.url)); let cur; const next = () => { cur = q.shift(); if (!cur) { wk.terminate(); done(); } else wk.postMessage(cur); };
    wk.on('message', (m) => { if (m.err) { bad++; console.log('FAIL', m.err); } else { cache[cur.name] = key(cur); if (process.argv.includes('-v')) console.log(m.ok); } next(); }); next();
  })));
  writeFileSync(cacheFile, JSON.stringify(cache)); console.log(`${total - bad}/${total} textures in ${((Date.now() - t0) / 1000).toFixed(0)}s, ${bad} failed`);
}

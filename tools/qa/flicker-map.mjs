// node tools/qa/flicker-map.mjs n name_k [name_k ...] : how much each burst of tools/qa/flicker.mjs flashes, and a picture of where (red)
import { execFileSync } from 'node:child_process'; const [,, n, ...rest] = process.argv, coarse = rest.includes('--coarse'), names = rest.filter((x) => x !== '--coarse'), W = coarse ? 120 : 960, H = coarse ? 68 : 540, N = W * H, TH = coarse ? 3.5 : 14, BIG = coarse ? 10 : 45;   // --coarse: blocks of 16 pixels, so moving leaves average out while walking
for (const name of names) {
  const F = []; for (let i = 0; i < +n; i++) F.push(execFileSync('ffmpeg', ['-v', 'error', '-i', `shots/flicker/${name}_${String(i).padStart(2, '0')}.jpg`, '-vf', `scale=${W}:${H}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1e8 }));
  const flips = new Uint8Array(N), out = Buffer.alloc(N * 3); let any = 0, often = 0, big = 0;
  for (let p = 0; p < N; p++) { let c = 0, m = 0; for (let i = 1; i < F.length - 1; i++) { const a = F[i][p] - F[i - 1][p], b = F[i + 1][p] - F[i][p]; if (a * b < 0 && Math.min(Math.abs(a), Math.abs(b)) > TH) { c++; m = Math.max(m, Math.min(Math.abs(a), Math.abs(b))); } } flips[p] = c; if (c) any++; if (c > 2) often++; if (m > BIG) big++; const v = F[0][p] >> 1; out[p * 3] = Math.min(255, v + c * 60); out[p * 3 + 1] = v; out[p * 3 + 2] = v; }
  const mean = F.map((f) => f.reduce((s, v) => s + v, 0) / N); console.log(`${name}: flashing ${(100 * any / N).toFixed(2)} %, often ${(100 * often / N).toFixed(2)} %, strong ${(100 * big / N).toFixed(2)} %, whole picture ${Math.min(...mean).toFixed(1)}..${Math.max(...mean).toFixed(1)}`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-i', '-', `shots/flicker/map_${name}.jpg`], { input: out });
}

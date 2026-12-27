// Small helpers for the audio tools: WAV writer, spectrogram pictures through ffmpeg.
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
export function wav(path, ch, sr = 48000) {
  const C = ch.length, n = ch[0].length, b = Buffer.alloc(44 + n * C * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * C * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(C, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * C * 2, 28); b.writeUInt16LE(C * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * C * 2, 40);
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < C; c++, o += 2) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(ch[c][i] * 32767))), o);
  writeFileSync(path, b);
}
// log-frequency or linear spectrogram as PNG
export function spectro(wavPath, png, { w = 900, h = 360, lo = 0, hi = 12000, scale = 'log', fscale = 'lin', range = 70, gain = 6 } = {}) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', wavPath, '-lavfi', `showspectrumpic=s=${w}x${h}:mode=combined:color=magma:scale=${scale}:fscale=${fscale}:start=${lo}:stop=${hi}:drange=${range}:gain=${gain}:win_func=hann:legend=0`, png]);
}

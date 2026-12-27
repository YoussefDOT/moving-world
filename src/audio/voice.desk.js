// voice.desk.js - one AudioWorklet for all voices: input i is a person ( the last one is your own microphone ), output i the same voice made even.
// It runs on the audio thread, so it goes on while the window is hidden and never waits for a frame.
//   rumble out -> gate ( opens 2.7 ms ahead of the word, closes to true silence ) -> slow levelling to -23 dBFS -> soft 3:1 above that -> soft ceiling
// Levels 0..1 go back through shared memory where the page has it, else as a message 23 times a second. No imports: Vite copies this file as it is.
const TARGET = -23, FLOOR0 = -62, B = 128, dB = (x) => 4.342944819 * Math.log(x + 1e-14), lin = (d) => Math.exp(d * .1151292546), KNEE = .3, ROOM = .2;      // never above -6 dBFS
class Desk extends AudioWorkletProcessor {
  constructor({ processorOptions: { count, mem } }) {
    super(); this.N = count; this.mem = mem ?? null; this.out = mem ? null : new Float32Array(count); this.lev = mem ?? this.out; this.tick = 0; const f = () => new Float32Array(count), d = () => new Float64Array(count);
    this.x1 = d(); this.x2 = d(); this.y1 = d(); this.y2 = d(); this.fast = d(); this.long = d(); this.floor = f().fill(FLOOR0); this.hold = f(); this.gate = f(); this.gain = f(); this.squash = f(); this.heard = f(); this.g = f(); this.late = Array.from({ length: count }, () => new Float32Array(B)); this.buf = new Float32Array(B); this.used = new Uint8Array(count); this.age = f(); this.last = f();
    const w = 2 * Math.PI * 85 / sampleRate, c = Math.cos(w), a = Math.sin(w) / (2 * .707), n = 1 + a; this.b0 = (1 + c) / 2 / n; this.b1 = -(1 + c) / n; this.a1 = -2 * c / n; this.a2 = (1 - a) / n;      // 85 Hz highpass: tables, fans, traffic
    this.port.onmessage = ({ data }) => { if (data.stop) this.dead = true; };
  }
  reset(i) { this.x1[i] = this.x2[i] = this.y1[i] = this.y2[i] = this.fast[i] = this.long[i] = 0; this.floor[i] = FLOOR0; this.hold[i] = this.gate[i] = this.gain[i] = this.squash[i] = this.heard[i] = this.g[i] = 0; this.late[i].fill(0); this.lev[i] = this.last[i] = 0; }
  process(inputs, outputs) {
    const T = B / sampleRate, { b0, b1, a1, a2, buf } = this;
    for (let i = 0; i < this.N; i++) {
      const src = inputs[i]?.[0], dst = outputs[i]?.[0], late = this.late[i]; if (!src) { if (this.used[i]) { this.used[i] = 0; this.age[i] = 0; this.reset(i); } continue; } this.used[i] = 1;      // nobody plugged in here ( or too far away ): the next one starts afresh
      let x1 = this.x1[i], x2 = this.x2[i], y1 = this.y1[i], y2 = this.y2[i], e = 0; for (let k = 0; k < B; k++) { const x = src[k], y = b0 * (x + x2) + b1 * x1 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; buf[k] = y; e += y * y; } e /= B; if (this.age[i] < 1) { let g = this.age[i]; for (let k = 0; k < B; k++) { buf[k] *= g * g; g = Math.min(1, g + 1 / 768); } this.age[i] = g; }          // plugged in in the middle of a word
      if (!(e < 1e6)) { this.reset(i); continue; } if (e < 1e-16) y1 = y2 = 0; this.x1[i] = x1; this.x2[i] = x2; this.y1[i] = y1; this.y2[i] = y2;
      // how loud is this moment ( 8 ms ), how loud is the room when nobody speaks
      const p = this.fast[i] += (e - this.fast[i]) * (e > this.fast[i] ? .6 : .09), L = dB(p), was = this.floor[i]; this.floor[i] = L < was ? was + (L - was) * .05 : Math.min(-34, was + 3 * T); if (this.floor[i] < -90) this.floor[i] = -90;
      // Opens early, so that somebody far from the microphone is heard, but not for a single tick of the room: a quiet sound has to last three blocks ( 8 ms ), a clear one opens at once
      const thr = Math.max(-60, this.floor[i] + 8); this.last[i] = L > thr ? this.last[i] + 1 : 0; const open = this.hold[i] > 0 ? L > thr - 4 : this.last[i] > 2 || L > thr + 5; if (open) this.hold[i] = .26; else this.hold[i] -= T; const on = this.hold[i] > 0;
      // slow levelling: learns only while words are spoken, quick during the first second of somebody new
      if (open && L > thr + 2) { const k = this.heard[i] < 1 ? 1 - Math.exp(-T / .18) : 1 - Math.exp(-T / (e > this.long[i] ? .5 : 1.6)); this.heard[i] += T; if (!this.long[i]) this.long[i] = e; this.long[i] += (e - this.long[i]) * k;
        const want = Math.min(32, Math.max(-18, TARGET - dB(this.long[i]))), step = (this.heard[i] < 1 ? 60 : want < this.gain[i] ? 24 : 7) * T; this.gain[i] += Math.min(step, Math.max(-step, want - this.gain[i])); }
      const over = L + this.gain[i] - (TARGET + 3), s = over > 0 ? -over * .667 : 0; this.squash[i] += (s - this.squash[i]) * (s < this.squash[i] ? .7 : .035);
      const t = on ? 1 : 0; this.gate[i] += (t - this.gate[i]) * (on ? .75 : .045); if (!on && this.gate[i] < 4e-4) this.gate[i] = 0; const g1 = this.gate[i] * lin(this.gain[i] + this.squash[i]), g0 = this.g[i], dg = (g1 - g0) / B; this.g[i] = g1;
      // one block late, so the gain is there before the word is
      if (dst) { if (g0 === 0 && g1 === 0) dst.fill(0); else for (let k = 0; k < B; k++) { const v = late[k] * (g0 + dg * k); dst[k] = v > KNEE ? KNEE + ROOM * Math.tanh((v - KNEE) / ROOM) : v < -KNEE ? -KNEE + ROOM * Math.tanh((v + KNEE) / ROOM) : v; } } late.set(buf);
      const m = on ? Math.min(1, Math.max(0, (L + this.gain[i] + 46) / 32)) : 0; this.lev[i] += (m - this.lev[i]) * (m > this.lev[i] ? .3 : .045); if (this.lev[i] < 1e-3) this.lev[i] = 0;
    }
    if (this.out && (this.tick = (this.tick + 1) & 15) === 0) this.port.postMessage(this.out); return !this.dead;
  }
}
registerProcessor('voice-desk', Desk);

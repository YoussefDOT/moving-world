// quill.js - a broad pen that writes the signs of a code, stroke by stroke. Each sign is a skeleton, the thick and thin comes from the angle of the nib, as with a real one.
const G = {
  A: [.76, 'M.02 1L.38 0L.74 1', 'M.17 .64L.6 .64'], B: [.62, 'M.1 0L.1 1', 'M.1 .02C.5 -.04 .56 .42 .1 .46C.7 .42 .68 1.04 .1 .98'], C: [.74, 'M.7 .16C.5 -.08 .04 -.02 .05 .5C.06 1.04 .52 1.06 .72 .84'], D: [.76, 'M.1 0L.1 1', 'M.1 .02C.9 -.06 .9 1.06 .1 .98'],
  E: [.6, 'M.1 0L.1 1', 'M.1 .02L.55 .02', 'M.1 .48L.48 .48', 'M.1 .98L.58 .98'], F: [.58, 'M.1 0L.1 1', 'M.1 .02L.56 .02', 'M.1 .48L.48 .48'], G: [.8, 'M.7 .16C.5 -.08 .04 -.02 .05 .5C.06 1.04 .5 1.04 .72 .9L.72 .56L.5 .56'], H: [.78, 'M.1 0L.1 1', 'M.68 0L.68 1', 'M.1 .48L.68 .48'],
  J: [.5, 'M.42 0L.42 .8C.42 1.14 .1 1.1 .02 .94'], K: [.68, 'M.1 0L.1 1', 'M.6 0L.12 .54', 'M.26 .42L.66 1'], M: [.92, 'M.06 1L.14 0L.46 .74L.78 0L.88 1'], N: [.78, 'M.1 1L.1 0L.68 1L.68 0'], P: [.6, 'M.1 0L.1 1', 'M.1 .02C.7 -.06 .7 .58 .1 .54'],
  Q: [.88, 'M.42 0C-.06 0 -.06 1 .42 1C.9 1 .9 0 .42 0', 'M.46 .74C.6 .9 .7 1.1 .88 1.1'], R: [.7, 'M.1 0L.1 1', 'M.1 .02C.68 -.06 .66 .54 .1 .52', 'M.3 .52L.68 1'], S: [.6, 'M.52 .14C.36 -.08 .04 0 .08 .26C.12 .5 .56 .48 .56 .74C.56 1.06 .14 1.08 .03 .84'], T: [.72, 'M.02 .02L.7 .02', 'M.36 .02L.36 1'],
  U: [.78, 'M.1 0L.1 .66C.1 1.1 .68 1.1 .68 .66L.68 0'], V: [.72, 'M.02 0L.36 1L.7 0'], W: [1, 'M.02 0L.26 1L.5 .16L.74 1L.98 0'], X: [.7, 'M.06 0L.66 1', 'M.64 0L.04 1'], Y: [.68, 'M.02 0L.34 .5L.66 0', 'M.34 .5L.34 1'], Z: [.7, 'M.06 .02L.62 .02L.04 .98L.66 .98'],
  2: [.62, 'M.06 .22C.1 -.08 .56 -.06 .54 .26C.52 .52 .2 .7 .04 .98L.6 .98'], 3: [.6, 'M.06 .12C.24 -.08 .54 0 .5 .24C.47 .42 .3 .45 .2 .45C.4 .45 .58 .54 .56 .74C.53 1.06 .14 1.06 .03 .86'], 4: [.64, 'M.46 1L.46 0L.02 .68L.62 .68'], 5: [.6, 'M.52 .02L.14 .02L.1 .44C.34 .32 .58 .44 .56 .7C.54 1.06 .16 1.06 .03 .86'],
  6: [.64, 'M.5 .04C.2 .14 .04 .42 .06 .7C.08 1.08 .58 1.08 .58 .7C.58 .4 .16 .38 .08 .66'], 7: [.6, 'M.04 .02L.58 .02C.4 .34 .26 .66 .22 1'], 8: [.64, 'M.32 .46C.02 .36 .08 0 .32 0C.56 0 .62 .36 .32 .46C-.04 .56 -.02 1 .32 1C.66 1 .68 .56 .32 .46'], 9: [.62, 'M.54 .34C.46 .64 .06 .62 .06 .3C.06 -.08 .56 -.08 .56 .3C.58 .6 .42 .9 .14 .98'] };
const STEP = .022, SPEED = 7.5, NIB = 38 * Math.PI / 180, made = new Map(), calm = matchMedia('(prefers-reduced-motion: reduce)');
const points = (ch) => { let g = made.get(ch); if (g || !G[ch]) return g; const [w, ...strokes] = G[ch], p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); g = { w, strokes: strokes.map((d) => { p.setAttribute('d', d); const l = p.getTotalLength(), n = Math.ceil(l / STEP); return Array.from({ length: n + 1 }, (_, i) => { const q = p.getPointAtLength(l * i / n); return [q.x, q.y]; }); }) }; made.set(ch, g); return g; };
const FEATHER = '<svg viewBox="0 0 60 80" aria-hidden="true"><path d="M2 78C10 58 16 44 30 26" fill="none" stroke="#2b1a0f" stroke-width="2" stroke-linecap="round"/><path d="M12 56C8 36 22 10 56 2C58 26 40 50 18 52C24 42 32 32 42 20C28 30 20 40 12 56Z" fill="#f6ead0" stroke="#2b1a0f" stroke-width="1.6" stroke-linejoin="round"/></svg>';
/** a row of slots a pen writes in. n signs, a wider gap in the middle */
export function createQuill({ el, n = 6, slots = false, sound = () => {} }) {
  const canvas = el('canvas'), pen = el('span', { className: 'feather', innerHTML: FEATHER }), box = el('div', { className: 'quill' }, canvas, pen), c = canvas.getContext('2d'), signs = Array(n).fill(null); let raf = 0, last = 0, W = 0, H = 0, D = 1, done = () => {};
  box.setAttribute('aria-hidden', 'true'); pen.hidden = false;
  const size = () => { const r = box.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); if (!r.width || W === r.width && H === r.height && D === d) return !!W; W = r.width; H = r.height; D = d; canvas.width = W * D; canvas.height = H * D; return true; };
  const cell = (i) => { const gap = W * .06, w = (W - gap) / n; return [i * w + (i >= n / 2 ? gap : 0), w]; };
  // one sign, written up to `len` ( in heights of a capital )
  function sign(i, s) {
    const g = points(s.ch); if (!g) return null; const h = Math.min(H * .60, cell(i)[1] * 1.02), [x0, cw] = cell(i), ox = x0 + (cw - g.w * h) / 2, oy = (H - h) / 2 - h * .02 + s.dy * h, nib = h * .088, nx = Math.cos(NIB) * nib / 2, ny = -Math.sin(NIB) * nib / 2; let left = s.len, tip = null;
    c.globalAlpha = s.fade; c.fillStyle = c.strokeStyle = '#2b1a0f'; c.lineWidth = Math.max(1, h * .014); c.lineJoin = 'round';
    for (const st of g.strokes) { if (left <= 0) break; const k = Math.min(st.length - 1, Math.floor(left / STEP)); left -= (st.length - 1) * STEP + .10; c.beginPath(); for (let j = 0; j < k; j++) { const [ax, ay] = st[j], [bx, by] = st[j + 1], X = ox + ax * h, Y = oy + ay * h, U = ox + bx * h, V = oy + by * h; c.moveTo(X - nx, Y - ny); c.lineTo(X + nx, Y + ny); c.lineTo(U + nx, V + ny); c.lineTo(U - nx, V - ny); c.closePath(); } c.fill('nonzero'); c.stroke(); const q = st[k]; tip = [ox + q[0] * h, oy + q[1] * h]; }
    c.globalAlpha = 1; if (left > 0) s.whole = true; return tip;
  }
  function draw(ts) {
    raf = 0; const dt = Math.min(.05, (ts - last) / 1000 || .016); last = ts; if (!size()) { raf = box.isConnected ? requestAnimationFrame(draw) : 0; return; } c.setTransform(D, 0, 0, D, 0, 0); c.clearRect(0, 0, W, H); let tip = null, busy = false;
    if (slots) for (let i = 0; i < n; i++) { const [x, w] = cell(i), now = i === api.at && box.classList.contains('here'); c.fillStyle = now ? '#7c2416' : '#2b1a0f66'; c.fillRect(x + w * .14, H * .88, w * .72, now ? 3 : 1.5); }
    for (let i = 0; i < n; i++) { const s = signs[i]; if (!s) continue; if (s.out) { s.fade -= dt * 3.2; s.dy += dt * .25; if (s.fade <= 0) { signs[i] = null; continue; } busy = true; } else if (!s.whole && !tip && !(s.pause > 0)) { if (!s.on) { s.on = true; sound(i); } s.len += calm.matches ? 99 : dt * SPEED; } else if (s.pause > 0) { s.pause -= dt; busy = true; } if (s.len > 0) { const t = sign(i, s); if (!s.whole) { tip ??= t; } } if (!s.whole) busy = true; }
    pen.classList.toggle('on', !!tip); if (tip) pen.style.transform = `translate(${tip[0].toFixed(1)}px,${tip[1].toFixed(1)}px) rotate(${(Math.sin(ts * .02) * 3).toFixed(1)}deg)`;
    if (busy) raf = requestAnimationFrame(draw); else { const f = done; done = () => {}; f(); }
  }
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(draw); } };
  const api = { box, at: 0, kick,
    set(i, ch) { signs[i] = ch ? { ch: ch.toUpperCase(), len: 0, fade: 1, dy: 0, whole: false, pause: 0 } : signs[i] && { ...signs[i], out: true }; kick(); },
    /** all of it, one after the other. Resolves when the ink is on the paper */
    write(text) { for (let i = 0; i < n; i++) signs[i] = text[i] ? { ch: text[i].toUpperCase(), len: 0, fade: 1, dy: 0, whole: false, pause: .25 } : null; kick(); return new Promise((r) => { done = r; }); },
    clear() { for (let i = 0; i < n; i++) if (signs[i]) signs[i].out = true; kick(); }, get text() { return signs.map((s) => (s && !s.out ? s.ch : '')).join(''); } };
  new ResizeObserver(kick).observe(box); return api;
}

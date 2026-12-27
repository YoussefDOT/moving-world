// A curious, slightly rude visitor. Plays the real game in a real Chrome with real key, mouse and window events and writes down everything that breaks.
// node tools/qa/explore.mjs [piece ..] [--port 5190]      each piece takes about a minute of GPU time, one at a time through the machine-wide lock. No piece named: all of them.
// Results: shots/qa/<piece>.json and pictures shots/qa/<piece>_*.jpg. The rules it watches are in dev/qa-probe.js.
import { launch, sleep } from '../cdp.mjs'; import { lock } from '../lock.mjs'; import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'; import { PIECES } from './pieces.mjs';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; }, port = +opt('port', 5190), want = a.filter((x, i) => !x.startsWith('--') && !(a[i - 1] ?? '').startsWith('--')); mkdirSync('shots/qa', { recursive: true });
const VK = { KeyW: 87, KeyA: 65, KeyS: 83, KeyD: 68, KeyE: 69, KeyF: 70, KeyC: 67, KeyH: 72, KeyM: 77, Space: 32, Escape: 27, ShiftLeft: 16, ControlLeft: 17, Tab: 9, Enter: 13, ArrowRight: 39, ArrowLeft: 37, ArrowDown: 40 }, KEY = (c) => (c.startsWith('Key') ? c[3].toLowerCase() : c === 'Space' ? ' ' : c.replace('Left', '').replace('Control', 'Control'));
process.setMaxListeners(80);
let failed = 0;
for (const name of want.length ? want : Object.keys(PIECES)) {
  const piece = PIECES[name]; if (!piece) { console.log('no piece called ' + name, Object.keys(PIECES).join(' ')); continue; }
  const free = await lock(40), t0 = Date.now(), guard = setTimeout(() => { console.log(name + ' took too long, stopped'); process.exit(3); }, 1000 * (piece.limit ?? 150)); let b, shots = 0; const log = [], out = { piece: name, steps: [] };
  try {
    b = await launch({ port: 9400 + Math.floor(Math.random() * 400), w: 1920, h: 1080, extra: ['--enable-precise-memory-info', '--js-flags=--expose-gc', ...(piece.extra ?? [])] });
    await b.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {}); await b.send('Page.bringToFront').catch(() => {});
    const q = {
      b, sleep, port, out, log: (t) => { log.push(t); console.log(`  ${((Date.now() - t0) / 1000).toFixed(0).padStart(3)}s ${typeof t === 'string' ? t : JSON.stringify(t)}`); },
      ev: (js) => b.eval(js), qa: (js) => b.eval(`(async()=>{const Q=__qa,c=__mw.ctx,P=c.player;${js}})()`),
      ready: async (limit = 60) => { const t = Date.now(); let st; do { await sleep(150); st = await b.eval('globalThis.__failed || (globalThis.__ready ? "ok" : "")').catch(() => ''); } while (!st && Date.now() - t < limit * 1000); if (st !== 'ok') throw new Error('not ready: ' + String(st).slice(0, 300)); },
      probe: () => b.eval(`import('/dev/qa-probe.js').then(()=>1)`),
      open: async (url = '/?dev&trees&full') => { await b.goto(`http://localhost:${port}${url}`); await q.ready(); await q.probe(); q.log(`loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s`); },
      pic: async (label) => { const f = `shots/qa/${name}_${label ?? shots++}.jpg`; await b.shot(f, 80); return f; },
      // new findings get a picture of the moment
      drain: async (label) => { const n = await b.eval(`(()=>{const l=__qa.report().bugs.filter(e=>!e.pic&&!e.asked);l.forEach(e=>e.asked=1);return l.map(e=>e.kind+' at '+e.at+': '+e.text)})()`).catch(() => []); if (n.length) { const f = await q.pic(label ? label.replace(/[^a-z0-9]+/gi, '-') : undefined); await b.eval(`__qa.report().bugs.forEach(e=>{if(e.asked&&!e.pic)e.pic='${f}'})`); for (const t of n) q.log('! ' + t.slice(0, 230) + '  -> ' + f); } return n.length; },
      step: async (label, js) => { let r; try { r = await q.qa(js); } catch (e) { r = 'ERROR ' + e.message.slice(0, 300); out.steps.push({ label, error: r }); } if (r !== undefined && r !== null) q.log(`${label}: ${typeof r === 'string' ? r : JSON.stringify(r)}`); await q.drain(label); return r; },
      key: async (code, s = .05, mods = 0) => { const m = { code, key: KEY(code), windowsVirtualKeyCode: VK[code] ?? 0, modifiers: mods, ...(code.startsWith('Key') || code === 'Space' ? { text: KEY(code) } : {}) }; await b.send('Input.dispatchKeyEvent', { type: 'keyDown', ...m }); await sleep(s * 1000); await b.send('Input.dispatchKeyEvent', { type: 'keyUp', ...m, text: undefined }); },
      keyDown: (code) => b.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: KEY(code), windowsVirtualKeyCode: VK[code] ?? 0 }), keyUp: (code) => b.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: KEY(code), windowsVirtualKeyCode: VK[code] ?? 0 }),
      mouse: (type, x, y, o = {}) => b.send('Input.dispatchMouseEvent', { type, x, y, button: 'none', ...o }), click: async (x, y) => { await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); },
      size: (w, h, dpr = 1) => b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: false }),
      heap: async () => { await b.send('HeapProfiler.collectGarbage').catch(() => {}); await sleep(200); const h = await b.send('Runtime.getHeapUsage').catch(() => ({})); return { ...await b.eval('__qa.memory()'), objectsMB: Math.round((h.usedSize ?? 0) / 1048576), buffersOnCpuMB: Math.round((h.backingStorageSize ?? 0) / 1048576) }; },
    };
    console.log(`== ${name}: ${piece.about}`); if (!piece.manual) await q.open(piece.url); await piece.run(q);
  } catch (e) { out.error = e.message; console.log('  ERROR ' + e.message.slice(0, 500)); failed++; }
  try { Object.assign(out, await b.eval('globalThis.__qa ? __qa.report() : {}')); } catch {}
  out.console = [...new Set((b?.logs ?? []).filter((l) => /^(error|EXC|warning|LOG error|LOG warning)/i.test(l)).map((l) => l.split('\n').filter((x, i) => !i || !/node_modules|three\.|three_|StackTrace\)/.test(x)).slice(0, 3).join(' | ').slice(0, 420)))]; out.log = log; out.seconds = (Date.now() - t0) / 1000;
  writeFileSync(`shots/qa/${name}.json`, JSON.stringify(out, null, 1)); console.log(`  -- ${out.bugs?.length ?? 0} findings, ${out.console.length} console lines, ${out.seconds.toFixed(0)} s, pace ${JSON.stringify(out.pace ?? {})}`); for (const l of out.console.slice(0, 8)) console.log('  console: ' + l.slice(0, 300));
  clearTimeout(guard); b?.close(); free(); await sleep(400); void readFileSync;
}
process.exit(failed ? 1 : 0);

// Minimal Chrome DevTools driver (no dependencies). Own throwaway profile, own port, every call has a time limit.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function launch({ port = 9333, w = 1920, h = 1080, headless = true, extra = [] } = {}) {
  const dir = mkdtempSync('/private/tmp/moving-world-chrome-');
  const p = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
    `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, `--window-size=${w},${h}`, '--no-first-run',
    '--no-default-browser-check', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', '--enable-webgpu-developer-features',
    ...(headless ? ['--headless=new'] : []), ...extra, 'about:blank'], { stdio: 'ignore' });
  const clean = () => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 120 }); } catch {} };
  process.on('exit', () => { try { p.kill('SIGKILL'); } catch {} clean(); });
  let v; for (let i = 0; i < 150; i++) { try { v = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (v.find((t) => t.type === 'page')) break; } catch {} await sleep(100); }
  const page = v?.find((t) => t.type === 'page'); if (!page) throw new Error('Chrome did not start');
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let id = 0; const wait = new Map(), logs = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data);
    if (m.id) { const q = wait.get(m.id); wait.delete(m.id); if (q) m.error ? q.j(new Error(JSON.stringify(m.error))) : q.r(m.result); }
    else if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 1500));
    else if (m.method === 'Runtime.exceptionThrown') logs.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 1500));
    else if (m.method === 'Log.entryAdded') logs.push('LOG ' + m.params.entry.level + ': ' + m.params.entry.text.slice(0, 1000)); };
  const send = (method, params = {}, limit = 60000) => new Promise((r, j) => {
    const n = ++id, t = setTimeout(() => { wait.delete(n); j(new Error(`${method} did not answer in ${limit / 1000}s`)); }, limit);
    wait.set(n, { r: (x) => { clearTimeout(t); r(x); }, j: (e) => { clearTimeout(t); j(e); } }); ws.send(JSON.stringify({ id: n, method, params })); });
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  if (process.env.LEAST) await send('Page.addScriptToEvaluateOnNewDocument', { source: (await import('./render/least.mjs')).hook(false) });     // a computer that offers only the guaranteed limits
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  return { logs, send,
    // the camera hands are behind the dev password: tests of src/track open that door before the page loads
    hands: () => send('Page.addScriptToEvaluateOnNewDocument', { source: `try{const s=JSON.parse(localStorage.getItem('mw.settings'))??{};if(!s.dev){s.dev=true;localStorage.setItem('mw.settings',JSON.stringify(s))}}catch{}` }),
    goto: (u) => send('Page.navigate', { url: u }),
    eval: async (x) => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; },
    shot: async (f, q = 90) => { const png = f.endsWith('.png'), o = { format: png ? 'png' : 'jpeg', ...(png ? {} : { quality: q }) }; let r;
      for (let k = 0; ; k++) try { r = await send('Page.captureScreenshot', o, 12000); break; } catch (e) { if (k === 2) throw e; }   // headless Chrome sometimes loses a capture: ask again
      writeFileSync(f, Buffer.from(r.data, 'base64')); },
    close: () => { try { ws.close(); } catch {} try { p.kill(); } catch {} } };
}

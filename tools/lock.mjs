// One GPU user at a time, machine-wide. The lock knows its owner: a dead owner's lock is taken over, a living one is never stolen, and nobody can release another's.
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
const DIR = '/private/tmp/moving-world-gpu.lock', ME = DIR + '/owner', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
export async function lock(maxMinutes = 12) {
  const t0 = Date.now();
  for (;;) {
    try { mkdirSync(DIR); writeFileSync(ME, String(process.pid)); break; } catch {}
    try { const pid = +readFileSync(ME, 'utf8'); if (pid && !alive(pid)) { rmSync(DIR, { recursive: true, force: true }); continue; } } catch { try { if (Date.now() - statSync(DIR).mtimeMs > 150000) { rmSync(DIR, { recursive: true, force: true }); continue; } } catch {} }
    if (Date.now() - t0 > maxMinutes * 60000) { console.log(`GPU busy for ${maxMinutes} minutes, giving up`); process.exit(2); }
    await sleep(250 + Math.random() * 350);
  }
  const free = () => { try { if (+readFileSync(ME, 'utf8') === process.pid) rmSync(DIR, { recursive: true, force: true }); } catch {} };
  process.on('exit', free); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { free(); process.exit(1); });
  return free;
}

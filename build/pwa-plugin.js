// Emits dist/world-manifest.json, stamps dist/sw.js and moves the app manifest under the base folder after every build.
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const JUNK = (n) => n.startsWith('.');            // .DS_Store and exFAT AppleDouble "._*" files
const sha = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 12);

async function walk(dir, base = dir, out = []) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (JUNK(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p, base, out);
    else out.push('/' + path.relative(base, p).split(path.sep).join('/'));
  }
  return out.sort();
}

export function pwaPlugin({ swSrc = 'src/sw.js', worldPrefix = '/world/', groupOf = () => 'core', site = 'http://localhost:4173' } = {}) {
  let cfg, failed = false;
  return {
    name: 'moving-world-pwa',
    apply: 'build',
    configResolved(c) { cfg = c; },
    buildEnd(err) { if (err) failed = true; },
    async closeBundle() {
      if (failed) return;                          // let Vite report the real error
      const dist = path.resolve(cfg.root, cfg.build.outDir);
      if (!(await readdir(dist).catch(() => null))) return;
      const base = cfg.base, under = (u) => base + u.slice(1);       // '/world/a' -> '/moving-world/world/a'
      const appFile = path.join(dist, 'manifest.webmanifest'), app = JSON.parse(await readFile(appFile, 'utf8'));
      for (const k of ['id', 'start_url', 'scope']) app[k] = under(app[k]);
      for (const i of [...app.icons, ...app.screenshots]) i.src = under(i.src);
      for (const s of app.shortcuts) s.url = under(s.url);
      app.related_applications = [{ platform: 'webapp', url: site + base + 'manifest.webmanifest', id: site + base }];
      await writeFile(appFile, JSON.stringify(app, null, 2));
      const files = (await walk(dist)).filter((f) => f !== '/sw.js' && f !== '/world-manifest.json' && !f.endsWith('.map'));
      const shell = [], world = [];
      const roll = createHash('sha256');
      for (const f of files) {
        const buf = await readFile(path.join(dist, f));
        const v = sha(buf);
        if (f.startsWith(worldPrefix)) world.push({ url: `${under(f)}?v=${v}`, bytes: buf.length, group: groupOf(f) });
        else { shell.push(f === '/index.html' ? base : under(f)); roll.update(f + v); }
      }
      const build = roll.digest('hex').slice(0, 12);
      const total = world.reduce((s, a) => s + a.bytes, 0);
      await writeFile(path.join(dist, 'world-manifest.json'), JSON.stringify({ build, total, assets: world }));
      const sw = (await readFile(path.resolve(cfg.root, swSrc), 'utf8'))
        .replace("'__BUILD__'", JSON.stringify(build))
        .replace('/*__SHELL__*/[]', JSON.stringify(shell));
      await writeFile(path.join(dist, 'sw.js'), sw);
      cfg.logger.info(`pwa: build ${build}, shell ${shell.length} files, world ${world.length} files / ${(total / 1048576).toFixed(1)} MB`);
    },
  };
}

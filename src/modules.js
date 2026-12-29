import { flags } from './core/config.js'; import { settings } from './core/settings.js';
const files = import.meta.glob(['./player/index.js', './core/stub.js', './world/{field,maps,wind,terrain}.js', './sky/index.js', './flora/{trees,grass,plants}.js', './water/index.js', './places/index.js', './people/index.js', './life/index.js', './audio/index.js', './net/index.js', './story/index.js', './map/index.js', './quest/index.js', './track/index.js', './ui/index.js']);
const file = (p) => async () => { if (!files[p]) throw new Error(`${p} is not built yet`); return files[p](); };
// Order matters: later modules may use what earlier ones put on ctx. `world: true` needs baked data and is skipped with ?stub.
export const MODULES = [
  { name: 'player', required: true, load: file('./player/index.js') },
  { name: 'stub', stub: true, load: file('./core/stub.js') },
  { name: 'sky', load: file('./sky/index.js') },
  { name: 'terrain', world: true, load: file('./world/terrain.js') },
  { name: 'water', world: true, load: file('./water/index.js') },
  { name: 'places', world: true, load: file('./places/index.js') },
  { name: 'trees', world: true, load: file('./flora/trees.js') },
  { name: 'grass', world: true, load: file('./flora/grass.js') },
  { name: 'plants', world: true, load: file('./flora/plants.js') },
  { name: 'people', world: true, load: file('./people/index.js') },
  { name: 'life', world: true, load: file('./life/index.js') },
  { name: 'audio', load: file('./audio/index.js') },
  { name: 'net', load: file('./net/index.js') },
  { name: 'story', world: true, load: file('./story/index.js') },
  { name: 'map', world: true, load: file('./map/index.js') },
  { name: 'quest', world: true, load: file('./quest/index.js') },
  { name: 'track', when: () => settings.dev, load: file('./track/index.js') },   // camera hands: switched off for now, see the dev password in src/ui/dev.js
  { name: 'ui', load: file('./ui/index.js') },
];
export async function loadWorld(ctx) {
  if (flags.stub) { ctx.field = (await files['./core/stub.js']()).stubField(); return; }
  const [{ createField }, { createMaps }, wind] = await Promise.all(['field', 'maps', 'wind'].map((n) => file(`./world/${n}.js`)()));
  ctx.field = await createField(ctx.assets); ctx.maps = await createMaps(ctx.renderer, ctx.field); ctx.wind = await wind.create(ctx);
}

import { initialFacts, view } from './view.js';
import { downloadWorld } from './worldCache.js';

const facts = { ...initialFacts };
const listeners = new Set();
let promptEvent = null, abort = null, lastView = '';
const bc = new BroadcastChannel('mw');
export const progress = { done: 0, total: 0 };

const set = (patch) => {
  Object.assign(facts, patch);
  const v = view(facts);
  if (v !== lastView) { const from = lastView; lastView = v; for (const fn of listeners) fn(v, from, facts); }
};
export const onView = (fn) => { listeners.add(fn); if (lastView) fn(lastView, '', facts); return () => listeners.delete(fn); };

// ---------- display mode. A full-screen window (game or green button) only says 'fullscreen', in a tab and in the
// app alike, so the last clear answer is kept, and a page born full screen goes by the link that opened it.
const SOURCE = new URLSearchParams(location.search).get('source');  // 'app' = start_url, 'tab' = our own link
const MODES = ['standalone', 'window-controls-overlay', 'minimal-ui', 'browser'].map((m) => [m, matchMedia(`(display-mode: ${m})`)]);
function readMode() {
  const hit = MODES.find(([, q]) => q.matches)?.[0];
  const mode = hit ? (hit === 'browser' ? 'tab' : 'app') : (sessionStorage.getItem('mw-mode') ?? (SOURCE ? 'app' : 'tab'));
  if (hit) sessionStorage.setItem('mw-mode', mode);
  set({ mode });
  announceApp();
}

// ---------- installed?
async function readInstalled() {
  if (facts.installing || !navigator.getInstalledRelatedApps) return;
  try {
    const apps = await navigator.getInstalledRelatedApps();
    if (apps.some((a) => a.platform === 'webapp')) set({ installed: true });
    else if (facts.installed && facts.mode === 'tab') set({ installed: false });   // it was uninstalled
  } catch {}
}
async function readAppAlive() {
  if (facts.mode !== 'tab') return;
  const { held = [] } = (await navigator.locks?.query()) ?? {};
  const appAlive = held.some((l) => l.name === 'mw-app-window');
  set({ appAlive, handedOff: facts.handedOff && appAlive });        // app window closed: offer it again
}
// The app window holds a lock for its whole life and greets the tabs once it has it.
function announceApp() {
  if (announceApp.done || facts.mode !== 'app') return;
  announceApp.done = true;
  if (!navigator.locks) return void bc.postMessage('app-hello');
  navigator.locks.request('mw-app-window', { mode: 'shared' }, () => { bc.postMessage('app-hello'); return new Promise(() => {}); });
}

// ---------- the world download
export async function startWorld() {
  if (facts.world === 'loading' || facts.world === 'ready') return;
  if (!import.meta.env.PROD) return set({ world: 'ready' });        // the dev server has no world-manifest.json
  abort = new AbortController();
  set({ world: 'loading' });
  try {
    await downloadWorld({ signal: abort.signal, onProgress: (done, total) => { progress.done = done; progress.total = total; } });
    set({ world: 'ready' });
  } catch (e) { set({ world: abort.signal.aborted ? 'idle' : 'error' }); if (!abort.signal.aborted) console.error(e); }
}

// ---------- buttons. Each must run synchronously inside its click handler.
export function pressDownload() {
  if (facts.installing) return;
  set({ installing: true });
  const asked = facts.how === 'native'
    ? navigator.install().then(() => true, (e) => { if (e.name !== 'AbortError') console.error('install', e); return false; })
    : promptInstall();
  startWorld();                                                   // runs behind Chrome's dialog
  asked.then(async (ok) => {
    set({ installing: false, installed: ok || facts.installed });
    if (facts.installed) { startWorld(); await navigator.storage?.persist?.(); }   // persist() is silent and granted once installed
    else abort?.abort(new DOMException('install cancelled', 'AbortError'));
  });
}
async function promptInstall() {
  const e = promptEvent; promptEvent = null;                       // single use
  if (!e) return false;
  await e.prompt();
  return (await e.userChoice).outcome === 'accepted';
}
export function continueInWebsite() { set({ wantsTab: true }); startWorld(); }
export function retry() { set({ world: 'idle' }); startWorld(); }
export function setWarm() { set({ warm: true }); }
export function enter() { set({ entered: true }); }

/** For <a href="/?source=tab" target="_blank" rel="noopener">. Do not preventDefault. */
export function pressOpen({ onNoAnswer } = {}) {
  setTimeout(() => { if (!facts.handedOff) onNoAnswer?.(); }, 6000);
}
/** Installed already: Chrome shows its own small "Open" bubble, then moves this tab into the app or focuses the open one. */
export const pressOpenViaChrome = () => navigator.install?.().catch(() => {});

// ---------- boot. Call once, before first paint of the card.
export async function boot() {
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); promptEvent = e;
    set({ how: facts.how === 'native' ? 'native' : 'event', installed: facts.installing ? facts.installed : false });
  });
  addEventListener('appinstalled', () => set({ installed: true }));

  readMode();
  for (const [, m] of MODES) m.addEventListener('change', readMode);
  if (typeof Navigator.prototype.install === 'function') facts.how = 'native';
  facts.cameFromTab = facts.mode === 'tab' && SOURCE === 'tab';

  bc.onmessage = ({ data }) => { if (data === 'app-hello' && facts.mode === 'tab' && !facts.entered) set({ handedOff: true, appAlive: true }); };

  window.launchQueue?.setConsumer(({ targetURL }) => { if (targetURL) dispatchEvent(new CustomEvent('mw-launch', { detail: new URL(targetURL) })); });
  if (SOURCE) history.replaceState(history.state, '', location.pathname + location.hash);   // read ?spawn=1 before calling boot()

  // Never let detection hold the page: 400 ms cap
  await Promise.race([Promise.all([readInstalled(), readAppAlive()]), new Promise((r) => setTimeout(r, 400))]);
  set({ ready: true });
  if (facts.mode === 'app' || facts.installed) startWorld();       // resume or verify; instant when complete
  addEventListener('visibilitychange', () => { if (!document.hidden && !facts.entered) { readInstalled(); readAppAlive(); } });
}

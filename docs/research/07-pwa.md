# 07. PWA install, "Open in app?", offline world, updates

Target: Chrome 159.0.8154.113 on macOS (the version installed on this Mac), Vite 8.4.6, plain ES modules. Written 2026-12-26.

**How to read the evidence tags**

- **[SRC]** read in Chromium source at the exact tag `159.0.8154.113`.
- **[RUN]** executed here: in this Mac's Chrome 159 (headless, throwaway profile, `file://`), in Node 26, or in a Vite 8.4.6 build.
- **[DOC]** official documentation.
- **[INFER]** my reasoning, not directly confirmed.

**Not tested:** a real install on this Mac, end to end. The brief forbade starting servers, and it would have put an app in the user's Chrome. Section 12 is the ten-minute checklist that closes that gap. Run it before building on top of this.

---

## 1. Decisions

| Question | Decision |
|---|---|
| Install call | `navigator.install()` with **no argument**, called synchronously in the click. Fall back to the saved `beforeinstallprompt` event. |
| Installed? | `navigator.getInstalledRelatedApps()` on load and on tab focus, plus `appinstalled`, plus the resolved `install()` promise. |
| "Open in app" button | A real `<a href="/?source=tab" target="_blank" rel="noopener">`. Chrome 159 opens the installed app window with no prompt. |
| App window already open | `navigator.install()` again. Chrome shows its own small "Open" bubble and focuses the running window. |
| Scope | One origin, one page, `scope: "/"`. Do not split landing page and game. |
| Display | `standalone`, with `window-controls-overlay` offered. Real full screen comes from the first click in the game. |
| World files | Downloaded **by the page** into Cache Storage, resumable, 6 at a time. Never in the worker's `install` event. |
| Worker | Hand written, 60 lines. Serves the shell and the world cache first. No Workbox. |
| SharedArrayBuffer | Not needed. Send COOP/COEP anyway where the host allows it, but never depend on them. |
| Rendering before entering | None. Do not create a WebGPU device until the player steps inside. |

---

## 2. What Chrome 159 really does (this shapes the whole flow)

### 2.1 Chrome now asks "Open tab in app" itself

`kWebAppInstallDialog` is enabled by default in 159 **[SRC `chrome_features.cc:1950`]**. The old one-step dialog is gone. On macOS the user sees **[SRC `web_app_install_flow_dialog_delegate.cc`, `generated_resources.grd`]**:

| Step | Title | Buttons | Notes |
|---|---|---|---|
| 1 | Install app | Learn more, Cancel, **Next** | Cancel is the default button (Return cancels) |
| 2 | Install app | Cancel, **Install** | Shows the Chrome Apps folder |
| 3 | Installing app… | none | Lasts at least 2 s (`kProgressDelay`) |
| 4 | Successfully installed | **Open tab in app**, Show in Finder | Esc also closes it |

Consequences:

- Older articles say the tab jumps into an app window by itself after installing. In 159 that only happens when the user presses **Open tab in app**.
- That button **moves the live page** into the app window (`ReparentWebContentsIntoAppBrowser`). No reload: JavaScript state, the running download and any GPU device survive **[SRC]**. The page only notices that `display-mode` changed.
- `install()` resolves and `appinstalled` fires when installation finishes: **while the dialog is on step 3, or just as step 4 appears**. Our "Open in app?" screen is therefore already waiting underneath when the dialog closes.
- The user can reach the app two ways: Chrome's button or ours. The state machine must accept both, in any order, with the download at any percentage.
- The dialog cancels itself if the tab is hidden or the window is too small to hold it **[SRC]**.

### 2.2 `navigator.install()`

- Stable on desktop: `WebAppInstallation` has status `stable` in `runtime_enabled_features.json5` at this tag **[SRC]**. `typeof Navigator.prototype.install === "function"` in this Mac's Chrome **[RUN]**. Shipped in 158 **[DOC chromestatus]**. WebKit opposes it, Gecko has no position, so it is Chromium only.
- No click: `NotAllowedError: ... can only be called shortly after a user activation` **[RUN]**. It consumes the activation, so nothing else that needs a click can share it.
- The no-argument form needs a linked manifest with an explicit `id` on the same origin. Otherwise `DataError` **[SRC]**.
- Allowed on `https:` and on `http://localhost` **[SRC `IsUrlAllowedForWebInstall`]**.
- Rejections: `AbortError` (cancelled, incognito, already in progress, page navigated), `DataError` (manifest), `NotAllowedError`, `InvalidStateError` (iframe), `SecurityError` (sandbox or permissions policy) **[DOC + SRC]**.
- **Already installed:** no install dialog. In a tab it opens Chrome's app picker bubble with an "Open" button. Accepting moves the tab into the app, or, with `focus-existing` and an app window already open, closes the tab and focuses that window **[SRC `RecheckInstalledAppMaybeLaunch`, `MaybeHandleIntentPickerFocusExistingOrNavigateExisting`]**. Inside the app window it resolves at once and does nothing.
- `install({ manifest })` is the variant for *other* apps. It adds a permission prompt. Do not use it here.
- The `<install>` element is also stable, but Chrome draws the button and restricts styling. Not usable for a designed page.

### 2.3 How a page can open the installed app

| Method | Works in 159 on macOS? | Prompts | Use |
|---|---|---|---|
| `<a target="_blank" rel="noopener">` to an in-scope URL | **Yes**, on by default since 139 | none | **Primary** |
| `window.open(url, "_blank", "noopener")` | Yes, Chromium's own tests use it | none | Equivalent |
| `navigator.install()` when installed | Yes | Chrome's "Open" bubble | App already open, or link opened a tab |
| Address bar "Open in app" chip | Yes | none | Mention only as a last resort |
| Same-tab navigation, `location.href`, redirects, typed URL | **No.** `kCurrentTab` is never captured | | |
| `window.open` with an opener | **No.** Treated as an auxiliary window | | |
| Cmd-click, middle click, context menu "open in new tab" | **No**, stays a tab | | |
| `web+movingworld:` through `protocol_handlers` | Yes, but poor | an "open app" dialog **[INFER]**, then a consent dialog on first launch **[DOC]** | Skip it |
| `capture_links`, `handle_links` manifest members | **Not parsed at all** in 159 (0 hits in `manifest_parser.cc`) | | Do not add |

Details that matter **[SRC `navigation_capturing_process.cc`, `web_app_registrar.cc`, `content_features.cc`]**:

- Default state is `kReimplDefaultOn`. The user can turn it off per app in App settings. Then the link opens a normal tab, which the code detects and handles (`OPEN_FALLBACK`).
- **Trap: a link clicked on a page inside the app's own scope is forced to `navigate-new`,** whatever `launch_handler` says. Clicking our link while the app is already open would create a **second** game window. That is why `ALREADY_OPEN` uses `navigator.install()` instead.
- Moving the landing page out of scope would avoid that, but then `getInstalledRelatedApps()` always returns `[]` on desktop. Keep one scope.
- The first captured launch shows one Chrome help bubble in the app window ("You can change how links open in App settings"). It should be a one-time thing. Get it out of the way before recording.

### 2.4 `getInstalledRelatedApps()` on desktop

- Works for web apps on desktop since Chrome 140 **[DOC]**, only from a page inside the app's scope, never in incognito **[SRC]**.
- **`id` must be a full absolute URL.** Chrome does `GURL(id)` and skips the entry if invalid **[SRC `fetch_related_web_apps_task.cc`]**. `"id": "/"` silently yields `[]`.
- It must equal the *computed* id of that origin: `http://localhost:4173/` and `https://your-host/` are different apps. List one entry per origin. Docs say only the first 3 entries count, the 159 source reads 10. Stay at 3 or fewer.
- Matching entries come back with `platform: "webapp"`.

### 2.5 `beforeinstallprompt`

- Fires when the manifest is installable and the app is not already installed. No engagement delay is visible in the 159 desktop code path **[SRC `app_banner_manager.cc`]**.
- After a cancelled prompt Chrome sends a fresh event, so the button can be offered again.
- It fires again after an uninstall. Receiving it means "not installed", so the code uses it to clear a stale flag.
- Needs `standalone` or similar as the first supported display mode, plus the icon rules below.

### 2.6 Install criteria in 159 **[SRC `installable_evaluator.cc`]**

Secure origin (https or localhost), linked manifest, valid `start_url`, `name` or `short_name`, an installable `display`, and a **square `purpose: "any"` icon of at least 144 px** in PNG, SVG or WebP. **A service worker is not required.** `prefer_related_applications` must be false or absent.

---

## 3. Manifest: `public/manifest.webmanifest`

```json
{
  "id": "/",
  "name": "Moving World",
  "short_name": "Moving World",
  "description": "A quiet world to walk through. No music, only wind, water and footsteps.",
  "lang": "en",
  "dir": "ltr",
  "start_url": "/?source=app",
  "scope": "/",
  "display": "standalone",
  "display_override": ["window-controls-overlay", "standalone"],
  "launch_handler": { "client_mode": ["focus-existing", "auto"] },
  "orientation": "any",
  "background_color": "#11161a",
  "theme_color": "#11161a",
  "categories": ["games", "entertainment"],
  "prefer_related_applications": false,
  "related_applications": [
    { "platform": "webapp", "url": "http://localhost:4173/manifest.webmanifest", "id": "http://localhost:4173/" },
    { "platform": "webapp", "url": "https://PRODUCTION-HOST/manifest.webmanifest", "id": "https://PRODUCTION-HOST/" }
  ],
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
    { "src": "/icons/icon-1024.png", "sizes": "1024x1024", "type": "image/png", "purpose": "any" },
    { "src": "/icons/maskable-1024.png", "sizes": "1024x1024", "type": "image/png", "purpose": "maskable" }
  ],
  "screenshots": [
    { "src": "/icons/shot-1.webp", "sizes": "1920x1080", "type": "image/webp", "form_factor": "wide", "label": "A lone bench above the valley" }
  ],
  "shortcuts": [
    { "name": "Begin again from the first bench", "short_name": "From spawn", "url": "/?source=app&spawn=1" }
  ]
}
```

- Replace `PRODUCTION-HOST`, or delete that entry until there is a host.
- **Never change `id`.** A new id is a new app, and the old one stays installed.
- `start_url` carries `?source=app`. The code strips it from the address after reading it.
- `display: "fullscreen"` is pointless: desktop Chrome resolves it to `standalone` **[SRC]**. `unframed` is only for Isolated Web Apps **[SRC]**.
- **`window-controls-overlay`** starts switched **off**. The user hides the title bar once with the small toggle in it, and Chrome remembers **[SRC `window_controls_overlay_enabled_ = false`]**. Worth having: windowed recordings then have no title bar. It needs a drag strip (section 8).
- **`focus-existing`** means a link opened elsewhere never reloads a walk in progress. It requires a `launchQueue` consumer, included below. `"auto"` is the fallback value.
- `background_color` is what the empty window shows before first paint. Keep it dark to avoid a white flash.
- Icons are treated as immutable by URL since Chrome 144. To change one, change its **file name**. Users then get "Review app update" in the app menu; differences under 10 % apply silently **[DOC]**.
- macOS uses the `maskable` icon where it can. Keep the subject inside the central 80 %.
- `screenshots` switches Chrome to its richer dialog. It needs `form_factor: "wide"` on desktop. Use a real frame of the game.

`<head>`:

```html
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icons/icon-192.png">
<meta name="theme-color" content="#11161a">
```

---

## 4. State machine

Screens are **derived from facts** instead of being chained by events. Chrome's events arrive in unpredictable order (`appinstalled` before or after `install()`, the window moving mid-download), and a chain of transitions strands the player when one is missed. All 12,288 fact combinations map to a named screen **[RUN]**.

| View | When | Text | Buttons |
|---|---|---|---|
| `BLANK` | first 0 to 400 ms while detecting | none, still image only | none |
| `INSTALL` | tab, not installed | A quiet world to walk through. Only wind, water and footsteps. | **Download**, continue in website |
| `INSTALLING` | Chrome's dialog is up | Chrome will ask twice: Next, then Install. | progress line |
| `LOADING` | installed or website chosen, world incomplete | The world is loading. | progress line |
| `OPEN_IN_APP` | tab, installed, world complete | Moving World is installed. Open in app? | **Open in app**, continue in website |
| `OPEN_FALLBACK` | our link opened a tab, not the app | Chrome opened a tab instead of the app. Press the button, then choose Open. | **Open in app** (Chrome's bubble), continue in website |
| `ALREADY_OPEN` | app window exists | Moving World is already open in its own window. | **Bring it to the front**, continue in website |
| `HANDED_OFF` | app window answered | Moving World is open in its own window. You can close this tab. | continue in website |
| `WARMING` | world complete, shaders still compiling | Almost there. | progress line |
| `TITLE` | app window, or website chosen, game ready | Click to walk. Press Esc to let go of the mouse. | **Step inside** |
| `NO_INSTALL` | Safari, Firefox, Guest | same as INSTALL | **Step inside** |
| `RETRY` | download failed 4 times | The download stopped. What you already have is kept. | **Try again** |
| `GAME` | entered | page removed | none. Never leaves this state |

The expected path:

```
INSTALL --Download--> INSTALLING --(Chrome steps 1-3)--> LOADING --> OPEN_IN_APP --Open in app--> HANDED_OFF (tab)
                          |                                 |                                     WARMING, TITLE (new app window)
                          |                                 +--"Open tab in app" in Chrome's dialog--> same page, now LOADING, WARMING or TITLE in the app
                          +--Cancel--> INSTALL (download aborted, finished files kept)
```

A returning visitor in a tab starts at `OPEN_IN_APP`. The Dock icon starts at `TITLE`.

### `src/pwa/view.js`

```js
/** Pure: every screen is derived from facts, so no order of browser events can strand the player. */
export const initialFacts = {
  ready: false,            // first detection pass finished
  mode: 'tab',             // 'tab' | 'app'
  how: 'none',             // 'native' (navigator.install) | 'event' (beforeinstallprompt) | 'none'
  installed: false,
  installing: false,
  wantsTab: false,         // chose "continue in website"
  entered: false,          // game is running, never leave it
  appAlive: false,         // an app window of this origin is open
  handedOff: false,        // app window said hello after our click
  cameFromTab: false,      // this tab was meant to be an app window
  world: 'idle',           // 'idle' | 'loading' | 'ready' | 'error'
  warm: false,             // game created, shaders compiled, first frame drawn
};
const inside = (f) => f.world === 'error' ? 'RETRY' : f.world !== 'ready' ? 'LOADING' : f.warm ? 'TITLE' : 'WARMING';
export function view(f) {
  if (f.entered) return 'GAME';
  if (!f.ready) return 'BLANK';
  if (f.mode === 'app') return inside(f);
  if (f.handedOff) return 'HANDED_OFF';
  if (f.wantsTab) return inside(f);
  if (f.installing) return 'INSTALLING';
  if (f.installed) {
    if (f.world === 'error') return 'RETRY';
    if (f.world !== 'ready') return 'LOADING';
    return f.appAlive ? 'ALREADY_OPEN' : f.cameFromTab ? 'OPEN_FALLBACK' : 'OPEN_IN_APP';
  }
  return f.how === 'none' ? 'NO_INSTALL' : 'INSTALL';
}
```

### `src/pwa/gate.js`

```js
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
  if (SOURCE) history.replaceState(history.state, '', location.pathname);   // read ?spawn=1 before calling boot()

  // Never let detection hold the page: 400 ms cap
  await Promise.race([Promise.all([readInstalled(), readAppAlive()]), new Promise((r) => setTimeout(r, 400))]);
  set({ ready: true });
  if (facts.mode === 'app' || facts.installed) startWorld();       // resume or verify; instant when complete
  addEventListener('visibilitychange', () => { if (!document.hidden && !facts.entered) { readInstalled(); readAppAlive(); } });
}
```

Why it looks like this:

- **`install()` runs before `startWorld()`** in the click. The reverse also works, but only while nothing awaits first.
- **Full screen hides the answer.** Chrome reports `display-mode: fullscreen` for *any* full-screen window, tab or app, including the green macOS button **[SRC `BrowserWebContentsDelegate::GetDisplayMode`]**. The last clear answer is kept in `sessionStorage`. A page born full screen goes by `?source=`.
- **Web Lock `mw-app-window`** shows whether an app window exists. The browser releases it when the window dies, even after a crash. A localStorage flag would go stale.
- **`persist()` after installing, not before.** Chrome decides silently: it grants installed domains and otherwise mostly refuses **[SRC `persistent_storage_permission_context.cc`]**.
- **`window.launchQueue?.`**, not `launchQueue?.`: the bare name throws in browsers that lack it.
- The tab must **not** run WebGPU behind the gate. After hand-off, two live renderers would share the M4 GPU.

---

## 5. The page itself

Checked as a render at 1280x720 with reference image 1 behind it **[RUN]**. One still image, no cards, no blur. Replace `gate.avif` with a frame captured from the finished game (2560x1440, about 300 KB) with calm sky or mist in the centre third.

```html
<main id="gate" data-view="BLANK">
  <img class="still" src="/icons/gate.avif" alt="" fetchpriority="high" decoding="async">
  <div class="col" role="group" aria-live="polite">
    <h1>Moving World</h1>
    <p data-line></p>
    <button data-main type="button"></button>
    <a data-open href="/?source=tab" target="_blank" rel="noopener">Open in app</a>
    <div class="bar" role="progressbar" aria-label="Loading the world" aria-valuemin="0" aria-valuemax="100"><i></i></div>
    <button data-quiet type="button">continue in website</button>
  </div>
</main>
```

```css
*, *::before, *::after { box-sizing: border-box; }
#gate { position: fixed; inset: 0; display: grid; place-items: center; overflow: hidden; background: #11161a; color: #fff;
  font: 400 17px/1.5 system-ui, sans-serif; transition: opacity .9s ease; }
#gate[data-view="GAME"] { opacity: 0; pointer-events: none; }
.still { position: absolute; inset: -3%; width: 106%; height: 106%; object-fit: cover; animation: drift 70s ease-in-out infinite alternate; }
@keyframes drift { to { transform: scale(1.05) translate(-1.2%, -.8%); } }
#gate::after { content: ""; position: absolute; inset: 0; background: radial-gradient(60% 55% at 50% 50%, #0a1016a6, #0a101638 60%, #0a101600); }
.col { position: relative; z-index: 1; display: grid; justify-items: center; align-content: start; min-height: 20rem; width: min(30rem, 88vw); text-align: center; transition: opacity .35s ease; }
#gate[data-view="BLANK"] .col { opacity: 0; }
h1 { margin: 0; font: 400 clamp(3rem, 5.4vw, 5.25rem)/1 ui-serif, "New York", Georgia, serif; letter-spacing: -.02em; }
.col p { margin: 1rem 0 2.25rem; min-height: 3em; color: #ffffffe0; text-wrap: balance; }
[data-main], [data-open] { min-width: 15rem; padding: .95rem 1.75rem; border: 0; border-radius: 999px; background: #fff; color: #11161a;
  font: 500 1.0625rem/1.2 system-ui, sans-serif; text-decoration: none; cursor: pointer; transition: transform .2s ease, background .2s ease; }
:is([data-main], [data-open]):hover { background: #f1efe6; transform: translateY(-1px); }
[data-quiet] { margin-top: 1.1rem; padding: .5rem .75rem; border: 0; background: none; color: #ffffffc2; font: inherit; font-size: .9375rem; cursor: pointer; }
[data-quiet]:hover { color: #fff; }
:focus-visible { outline: 2px solid #fff; outline-offset: 4px; border-radius: 999px; }
.bar { width: 15rem; height: 3px; margin: 1.5rem 0 .5rem; border-radius: 3px; background: #ffffff40; overflow: hidden; }
.bar i { display: block; height: 100%; background: #fff; transform-origin: 0 50%; transform: scaleX(var(--p, 0)); transition: transform .25s linear; }
.col [hidden] { display: none; }
@media (prefers-reduced-motion: reduce) { .still { animation: none; } }
```

### `src/pwa/ui.js`

```js
import { onView, progress, pressDownload, pressOpen, pressOpenViaChrome, continueInWebsite, retry, enter } from './gate.js';

const mb = () => (progress.total ? Math.min(1, progress.done / progress.total) : 0);
//            line under the title                                                       main button          link  bar  quiet button
const COPY = {
  BLANK:         ['', null, false, false, null],
  INSTALL:       ['A quiet world to walk through. Only wind, water and footsteps.', 'Download', false, false, 'continue in website'],
  NO_INSTALL:    ['A quiet world to walk through. Only wind, water and footsteps.', 'Step inside', false, false, null],
  INSTALLING:    ['Chrome will ask twice: Next, then Install.', null, false, true, null],
  LOADING:       ['The world is loading.', null, false, true, null],
  WARMING:       ['Almost there.', null, false, true, null],
  OPEN_IN_APP:   ['Moving World is installed. Open in app?', null, true, false, 'continue in website'],
  OPEN_FALLBACK: ['Chrome opened a tab instead of the app. Press the button, then choose Open.', 'Open in app', false, false, 'continue in website'],
  ALREADY_OPEN:  ['Moving World is already open in its own window.', 'Bring it to the front', false, false, 'continue in website'],
  HANDED_OFF:    ['Moving World is open in its own window. You can close this tab.', null, false, false, 'continue in website'],
  RETRY:         ['The download stopped. What you already have is kept.', 'Try again', false, false, null],
  TITLE:         ['Click to walk. Press Esc to let go of the mouse.', 'Step inside', false, false, null],
  GAME:          ['', null, false, false, null],
};
const MAIN = { INSTALL: pressDownload, NO_INSTALL: continueInWebsite, OPEN_FALLBACK: pressOpenViaChrome, ALREADY_OPEN: pressOpenViaChrome, RETRY: retry };

export function mountGate(root, { onEnter }) {
  const $ = (s) => root.querySelector(s);
  const line = $('[data-line]'), main = $('[data-main]'), open = $('[data-open]'), bar = $('.bar'), quiet = $('[data-quiet]');
  let current = 'BLANK';
  bar.hidden = true;
  const tick = () => {
    if (bar.hidden) return;
    bar.style.setProperty('--p', mb()); bar.setAttribute('aria-valuenow', Math.round(mb() * 100));
    requestAnimationFrame(tick);
  };
  onView((v) => {
    current = v; root.dataset.view = v;
    const [text, label, showOpen, showBar, quietLabel] = COPY[v];
    line.textContent = text;
    main.hidden = !label; main.textContent = label ?? '';
    open.hidden = !showOpen; quiet.hidden = !quietLabel; quiet.textContent = quietLabel ?? '';
    const was = bar.hidden; bar.hidden = !showBar; if (was && showBar) tick();
    if (v === 'GAME') setTimeout(() => root.remove(), 1000);
  });
  main.addEventListener('click', (e) => { if (current === 'TITLE') { onEnter(e); enter(); } else MAIN[current]?.(); });
  open.addEventListener('click', () => pressOpen({ onNoAnswer: () => { line.textContent = 'No window appeared? Open Moving World from Launchpad or the Dock.'; } }));
  quiet.addEventListener('click', continueInWebsite);
}
```

### `src/main.js`

```js
import { boot, onView, setWarm } from './pwa/gate.js';
import { mountGate } from './pwa/ui.js';
import { registerWorker } from './pwa/register.js';

const fromSpawn = new URLSearchParams(location.search).has('spawn');   // before boot() cleans the address
let game;
mountGate(document.querySelector('#gate'), { onEnter: () => { enterControls(); game.start(); } });
onView(async (v) => {                                                  // WARMING is the only place the GPU is touched
  if (v !== 'WARMING' || game) return;
  game = await (await import('./game.js')).create({ fromSpawn });      // build scene, await renderer.compileAsync, draw one frame
  setWarm();
});
boot();
registerWorker({ onUpdateReady: (apply) => { /* section 7 */ } });
```

The click in `TITLE` is the only gesture available. Order inside it is fixed:

```js
function enterControls() {
  canvas.requestPointerLock({ unadjustedMovement: true });               // 1. checks the activation, does not use it up
  audio.resume();                                                        // 2.
  if (settings.fullscreen) document.documentElement                      // 3. last: this one consumes the activation
    .requestFullscreen({ navigationUI: 'hide' })
    .then(() => navigator.keyboard?.lock?.(['Escape'])).catch(() => {});
}
```

Pointer lock only *checks* activation and `requestFullscreen` *consumes* it **[SRC]**. With the Escape lock a short Esc reaches the game and holding Esc leaves full screen. That lock only works in full screen started by script. An installed desktop PWA may also start sound without a click **[DOC autoplay policy]**, so wind can fade in on the title screen. Check `audio.state === "running"` first.

---

## 6. Downloading 100 to 300 MB

### Why not in the worker's `install` event

One failed file fails the whole install, there is no progress, and Chrome kills a worker event after **5 minutes** (`kRequestTimeout`) **[SRC]**. The page can write to Cache Storage directly.

### `src/pwa/worldCache.js`

```js
const CACHE = 'mw-world';
const sleep = (ms, signal) => new Promise((ok, no) => {
  const t = setTimeout(ok, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); no(signal.reason); }, { once: true });
});

export async function readWorldManifest() {
  const cache = await caches.open(CACHE);
  try {
    const r = await fetch('/world-manifest.json', { cache: 'no-cache' });
    if (!r.ok || !r.headers.get('content-type')?.includes('json')) throw new Error('bad manifest');
    await cache.put('/world-manifest.json', r.clone());
    return await r.json();
  } catch (e) {                                                  // offline: the last good copy
    const hit = await cache.match('/world-manifest.json');
    if (hit) return hit.json();
    throw e;
  }
}

/** Resumable: finished files are kept, a half-written file is never stored. */
export async function downloadWorld({ onProgress = () => {}, signal, concurrency = 6, group } = {}) {
  const manifest = await readWorldManifest();
  const cache = await caches.open(CACHE);
  const have = new Set((await cache.keys()).map((r) => { const u = new URL(r.url); return u.pathname + u.search; }));
  const want = manifest.assets.filter((a) => !group || a.group === group);
  const total = want.reduce((s, a) => s + a.bytes, 0);
  const queue = want.filter((a) => !have.has(a.url)).sort((a, b) => b.bytes - a.bytes);  // big first: no long tail
  let done = total - queue.reduce((s, a) => s + a.bytes, 0);
  onProgress(done, total);

  async function one(asset) {
    for (let attempt = 0; ; attempt++) {
      let got = 0;
      try {
        // no-store: do not keep a second copy of 200 MB in the HTTP cache
        const res = await fetch(asset.url, { signal, cache: 'no-store', priority: 'low' });
        const type = res.headers.get('content-type') ?? 'application/octet-stream';
        if (res.status !== 200 || type.startsWith('text/html')) throw new Error(`${asset.url}: ${res.status} ${type}`);
        const counted = res.body.pipeThrough(new TransformStream({
          transform(chunk, c) { got += chunk.byteLength; done += chunk.byteLength; onProgress(done, total); c.enqueue(chunk); },
          flush(c) { if (got !== asset.bytes) c.error(new Error(`${asset.url}: ${got} of ${asset.bytes} bytes`)); },
        }));
        // fresh headers: the body is already decoded, so Content-Encoding/Length must not be copied
        await cache.put(asset.url, new Response(counted, { status: 200, headers: { 'Content-Type': type } }));
        return;
      } catch (e) {
        done -= got; onProgress(done, total);
        if (signal?.aborted || e?.name === 'QuotaExceededError' || attempt >= 3) throw e;
        await sleep([500, 1500, 4000][attempt], signal);
      }
    }
  }
  const lane = async () => { while (queue.length) { signal?.throwIfAborted(); await one(queue.shift()); } };
  await Promise.all(Array.from({ length: concurrency }, lane));
  return manifest;
}

/** Call only from the title screen of the only open window. */
export async function pruneWorld(manifest) {
  const keep = new Set([...manifest.assets.map((a) => a.url), '/world-manifest.json']);
  const cache = await caches.open(CACHE);
  for (const r of await cache.keys()) { const u = new URL(r.url); if (!keep.has(u.pathname + u.search)) await cache.delete(r); }
}
```

Tested in Node with a fake cache and a network that truncates one file: progress never runs backwards past zero or above the total, exactly one retry, a second run makes 0 requests, prune and abort work **[RUN]**.

Pitfalls this code already handles:

- **Progress uses sizes from our own manifest.** `Content-Length` is the *compressed* size when the host uses gzip or brotli, while the stream yields decoded bytes.
- **`cache: "no-store"`** avoids a second 200 MB copy in the HTTP cache.
- **Copied headers.** A re-wrapped body must not keep `Content-Encoding` or `Content-Length`.
- **SPA fallbacks** return `index.html` with status 200 for a missing file. The HTML check and byte count catch it.
- **`cache.put` is all or nothing.** An aborted stream stores nothing, so an existing entry is always complete.
- **Opaque responses** (cross-origin without CORS) count about 7 MB each against quota **[DOC]** and hide their size. Host everything on the same origin.
- **`storage.estimate().quota` is not free disk space.** Chrome reports usage plus 10 GB **[SRC]**. The real limit is about 60 % of the disk, minus 2 GB kept free. Catch `QuotaExceededError`. This Mac has about 34 GB free on the internal disk, where the Chrome profile lives.

Rules for asset authors:

- Files of 1 to 16 MB. Thousands of tiny files are slow, one 200 MB file cannot resume.
- Put them in `public/world/`. Resolve every URL through the manifest so `?v=<hash>` matches the cached key:

```js
let map;                                                       // fill once from readWorldManifest()
export const setAssets = (m) => { map = new Map(m.assets.map((a) => [a.url.split('?')[0], a.url])); };
export const asset = (path) => map?.get(path) ?? path;         // dev server: plain path
```

- If most of the world is generated in code, all of this still works and the bar is simply short. Consider caching expensive baked textures the same way.

---

## 7. Service worker and updates

### `src/sw.js`

```js
const BUILD = '__BUILD__';
const SHELL_FILES = /*__SHELL__*/[];
const SHELL = `mw-shell-${BUILD}`;
const WORLD = 'mw-world';

self.addEventListener('install', (event) => {
  // Big immutable files: answered from Cache Storage without waking this worker; a miss goes to network.
  try {
    event.addRoutes?.({ condition: { urlPattern: '/world/*', requestMethod: 'get' }, source: { cacheName: WORLD } });
  } catch {}
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    // 'reload' bypasses the HTTP cache so an update never installs a stale index.html
    await cache.addAll(SHELL_FILES.map((u) => new Request(u, { cache: 'reload' })));
    if (!self.registration.active) await self.skipWaiting();   // first install only
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('mw-shell-') && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname === '/world-manifest.json') return;
  if (req.mode === 'navigate') event.respondWith(fromCache(SHELL, '/', req));
  else if (url.pathname.startsWith('/world/')) event.respondWith(world(req));
  else event.respondWith(fromCache(SHELL, req, req));
});

async function fromCache(name, key, req) {
  const hit = await (await caches.open(name)).match(key, { ignoreVary: true });
  return hit ?? fetch(req);
}

async function world(req) {
  const hit = await (await caches.open(WORLD)).match(req.url, { ignoreVary: true });
  if (!hit) return fetch(req);
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '');
  if (!range) return hit;
  const blob = await hit.blob(), size = blob.size;              // only for <audio>/<video>, see the notes below
  let start = range[1] === '' ? size - Number(range[2]) : Number(range[1]);
  let end = range[1] === '' || range[2] === '' ? size - 1 : Math.min(Number(range[2]), size - 1);
  start = Math.max(0, start);
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(blob.slice(start, end + 1), { status: 206, headers: {
    'Content-Type': hit.headers.get('Content-Type') ?? 'application/octet-stream',
    'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' } });
}
```

- **`addRoutes`** lets Chrome answer `/world/*` straight from Cache Storage without starting the worker. A miss falls back to the network **[SRC]**. It ignores `Range`: it always returns the whole file with status 200.
- So play sound with `fetch` + `decodeAudioData`, never `<audio>`. If a media element becomes necessary, serve it from a path outside `/world/`, add `crossorigin`, and answer 206 as in `world()`. Slicing was tested for `10-19`, `990-`, `-5` and out of range **[RUN]**. `cache.put` rejects 206 responses, so always cache whole files.
- Three's loaders use `fetch`, so they go through the cache with no change.

### `src/pwa/register.js`

```js
/** Production only. In dev, removes any worker left on this origin. */
export async function registerWorker({ onUpdateReady } = {}) {
  if (!('serviceWorker' in navigator)) return;
  if (!import.meta.env.PROD) { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); return; }
  const hadController = !!navigator.serviceWorker.controller;
  const reg = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => navigator.serviceWorker.getRegistration());
  if (!reg) return;
  const offer = () => { if (reg.waiting && hadController) onUpdateReady?.(() => {
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    reg.waiting.postMessage('SKIP_WAITING');
  }); };
  offer();
  reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', offer));
}
```

Update behaviour:

1. A new build installs quietly and **waits**. Nothing changes during a walk or a recording.
2. It takes over on the next launch after all windows are closed.
3. On the title screen only, offer one quiet line: "A new version is ready. Refresh". It calls the function passed to `onUpdateReady`.
4. The next start downloads only files whose hash changed. Then call `pruneWorld(manifest)`, only from the title screen and only when no other window is open.

**Never call `skipWaiting()` mid-session.** The new worker deletes the old shell, and a later lazy `import()` of an old hashed file fails. For the same reason, import all game code before `GAME` begins.

### `build/pwa-plugin.js`

Writes `world-manifest.json` and stamps `sw.js` after each build **[RUN on Vite 8.4.6]**.

```js
// Emits dist/world-manifest.json and stamps dist/sw.js after every build.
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

export function pwaPlugin({ swSrc = 'src/sw.js', worldPrefix = '/world/', groupOf = () => 'core' } = {}) {
  let cfg;
  return {
    name: 'moving-world-pwa',
    apply: 'build',
    configResolved(c) { cfg = c; },
    async closeBundle() {
      const dist = path.resolve(cfg.root, cfg.build.outDir);
      const files = (await walk(dist)).filter((f) => f !== '/sw.js' && f !== '/world-manifest.json' && !f.endsWith('.map'));
      const shell = [], world = [];
      const roll = createHash('sha256');
      for (const f of files) {
        const buf = await readFile(path.join(dist, f));
        const v = sha(buf);
        if (f.startsWith(worldPrefix)) world.push({ url: `${f}?v=${v}`, bytes: buf.length, group: groupOf(f) });
        else { shell.push(f === '/index.html' ? '/' : f); roll.update(f + v); }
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
```

### `vite.config.js`

```js
import { pwaPlugin } from './build/pwa-plugin.js';
const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };
export default {
  server: { port: 5173, strictPort: true, headers },
  preview: { port: 4173, strictPort: true, headers },
  build: { target: 'esnext', assetsInlineLimit: 0 },
  plugins: [pwaPlugin()],
};
```

Set `"type": "module"` in `package.json`; Vite 8.4 warns without it.

### This drive is exFAT (affects the whole project, not only the PWA)

`/Volumes/Sigma Drive` is exFAT with 256 KB blocks, and macOS fills it with `._*` companion files. They are present in this folder already.

- Copied from `public/`, they reach `dist/`. Any "list all files" step must skip names starting with a dot. The plugin does. Asset import globs must do the same.
- exFAT has no symbolic links, so `npm install` may fail while creating `node_modules/.bin` **[INFER]**. If it does: `npm install --no-bin-links` and scripts such as `"dev": "node node_modules/vite/bin/vite.js"`.
- Every small file occupies 256 KB. `node_modules` will look huge.

---

## 8. Window details

Drag strip for `window-controls-overlay` (without it the window cannot be moved). Hide it while the pointer is locked:

```css
.drag { position: fixed; left: env(titlebar-area-x, 0); top: env(titlebar-area-y, 0); width: env(titlebar-area-width, 100%);
  height: env(titlebar-area-height, 0); -webkit-app-region: drag; }
```

**Title bar that follows the sky.** In an app window the title bar takes its colour from `<meta name="theme-color">`, live. Feed it the current fog colour and the frame blends into each area:

```js
let last = '';
export function tintTitleBar(hex) {            // call at most once per second, not per frame
  if (hex !== last) document.querySelector('meta[name=theme-color]').content = last = hex;
}
```

Moving the page between windows changes its size and perhaps `devicePixelRatio`. Use a `ResizeObserver` with `devicePixelContentBoxSize`, not a one-time read.

---

## 9. Headers, COOP and COEP

Nothing here needs SharedArrayBuffer. Three's WebGPU renderer does not, and an AudioWorklet can use `postMessage`. Isolation does give finer timers. All files are same-origin, so it costs nothing:

```
/*                       Cross-Origin-Opener-Policy: same-origin
                         Cross-Origin-Embedder-Policy: require-corp
/sw.js, /, /world-manifest.json, /manifest.webmanifest
                         Cache-Control: no-cache
/assets/*, /world/*      Cache-Control: public, max-age=31536000, immutable
```

- Read `crossOriginIsolated` at runtime and keep a path that works without it.
- The cached `index.html` keeps the headers it was **saved** with. Adding COOP/COEP later has no effect until a new build replaces the shell.
- A host that cannot set headers (GitHub Pages) is fine without them.
- `Document-Isolation-Policy`: Chrome's blog says it shipped in 137, but the 159 source still marks it `experimental`. Do not build on it.

---

## 10. Localhost

- `http://localhost` is a secure origin: worker, install, link capturing and storage all work there.
- **Each port is its own app** with its own cache. Ports are fixed on purpose: 5173 for development (never registers a worker), 4173 for `vite preview` (the installable build).
- After one full load, the app installed from 4173 **should run without the server** **[INFER, check 9]**. That makes it usable as the finished product without any hosting.
- Install it from a real host later and it is a separate app: remove the localhost one, and saved positions do not carry over.
- A LAN address over plain `http` cannot install.

---

## 11. Fallback table

| Step | If unavailable | Result |
|---|---|---|
| `navigator.install()` | before Chrome 158 | saved `beforeinstallprompt` |
| both | Safari, Firefox | `NO_INSTALL`: "Step inside" in the website. Optional small hint for Safari: File, Add to Dock |
| Incognito | `install()` exists, Chrome shows "not supported", rejects `AbortError` | back to `INSTALL`, website still works |
| `getInstalledRelatedApps` | before 140, or id mismatch | shows `INSTALL`. Pressing Download makes Chrome offer "Open", so it repairs itself |
| Link opens a tab | capturing switched off | `OPEN_FALLBACK` uses Chrome's bubble |
| No app window after 6 s | unknown | text points to Launchpad and the Dock |
| Service worker | registration fails | game runs from the network |
| Cache write | disk full, blocked | `RETRY`. Add "play without saving" if it ever happens in practice |
| `persist()` refused | | works, may be evicted when the disk is nearly full. Download resumes |
| WebGPU missing | old browser | check `navigator.gpu` before the download and say so plainly |

---

## 12. Ten-minute check on the real Mac

`vite build`, `vite preview`, open `http://localhost:4173` in normal Chrome.

1. Page appears, no flash of the wrong screen. Console: no manifest warnings (DevTools, Application, Manifest).
2. Download, then **Cancel**: returns to the first screen, button works again.
3. Download, Next, Install. Progress continues behind the dialog.
4. Press **Open tab in app**: same page moves, no reload, title screen or progress continues.
5. Uninstall (app menu), reload the tab: first screen returns.
6. Install again, close the dialog with Esc: "Open in app?" is showing. Press it: app window opens **with no prompt**, tab says it is open elsewhere.
7. With the app open, load the site in a new tab: "already open". Press the button, choose Open: the app comes forward and the walk did not reload.
8. In App settings turn off opening supported links, repeat 6: fallback text appears in the new tab and its button works.
9. Stop the server, launch from the Dock: the world loads.
10. Full screen by the green button, quit, relaunch: still recognised as the app.

Tools: `chrome://web-app-internals` (install state and navigation capturing log), DevTools Application panel.

---

## 13. Risks, largest first

1. **Install and hand-off were read in source, not run.** Section 12 settles it.
2. **Chrome's own "Open tab in app" comes before our prompt.** Many users will never see ours. That is good for them, but the design must not depend on ours being seen.
3. **Second game window** if the link is used while the app is open. Handled with the lock. Keep it in mind when changing the open button.
4. **Relative id in `related_applications`** fails silently.
5. **Uninstalling with "also clear data"** deletes the world and the saved position. Chrome's choice, cannot be prevented.
6. **exFAT drive**: `._*` files and missing symbolic links.
7. `navigator.install()` is new. The `beforeinstallprompt` path must stay in place.

---

## 14. Sources

Chromium, all at tag 159.0.8154.113, prefix `https://raw.githubusercontent.com/chromium/chromium/159.0.8154.113/`:

- `chrome/browser/web_applications/web_install_service_impl.cc`
- `chrome/browser/ui/views/web_apps/web_app_install_flow_dialog_delegate.cc`
- `chrome/browser/ui/web_applications/web_app_dialog_utils.cc`
- `chrome/browser/web_applications/commands/fetch_manifest_and_install_command.cc`
- `chrome/browser/web_applications/commands/launch_or_reparent_web_contents_into_app_command.cc`
- `chrome/browser/ui/web_applications/navigation_capturing_process.cc`
- `chrome/browser/ui/web_applications/web_app_launch_utils.cc`
- `chrome/browser/ui/intent_picker_tab_helper.cc`
- `chrome/browser/ui/browser_web_contents_delegate/browser_web_contents_delegate.cc`
- `chrome/browser/web_applications/web_app_registrar.cc`
- `chrome/browser/storage/persistent_storage_permission_context.cc`
- `chrome/common/chrome_features.cc`, `content/public/common/content_features.cc`
- `components/webapps/browser/installable/installable_evaluator.cc`, `components/webapps/browser/banners/app_banner_manager.cc`
- `content/browser/installedapp/fetch_related_web_apps_task.cc`
- `content/browser/service_worker/service_worker_version.h`, `service_worker_cache_storage_matcher.cc`
- `storage/browser/quota/quota_manager_impl.cc`, `quota_settings.cc`, `quota_features.cc`
- `third_party/blink/renderer/platform/runtime_enabled_features.json5`, `modules/manifest/manifest_parser.cc`, `core/fullscreen/fullscreen.cc`

Documentation:

- https://developer.chrome.com/docs/modern-web-guidance/guides/pwa/install-web-app
- https://chromestatus.com/feature/5183481574850560
- https://developer.chrome.com/docs/capabilities/pwa-navigation-management
- https://developer.chrome.com/docs/capabilities/get-installed-related-apps
- https://developer.chrome.com/docs/web-platform/launch-handler
- https://developer.chrome.com/docs/web-platform/best-practices/url-protocol-handler
- https://developer.chrome.com/blog/improvements-to-web-app-updates
- https://developer.chrome.com/blog/service-worker-static-routing
- https://developer.chrome.com/blog/autoplay
- https://developer.chrome.com/docs/workbox/serving-cached-audio-and-video
- https://developer.chrome.com/docs/workbox/understanding-storage-quota
- https://web.dev/articles/customize-install
- https://web.dev/articles/persistent-storage
- https://developer.chrome.com/blog/document-isolation-policy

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

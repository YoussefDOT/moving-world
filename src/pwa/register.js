/** Production only. In dev, removes any worker left on this origin.
 *  New versions come by themselves: an ordinary load always brings the newest page ( src/sw.js ). A page that is open meanwhile loads itself again as soon as that disturbs nobody.
 *  free(): nobody is walking, typing or in company right now     onUpdateReady(): somebody is, so tell them once */
const EVERY = 10 * 60e3, AGAIN = 'mw.renewed';
export async function registerWorker({ free = () => false, onUpdateReady = () => {} } = {}) {
  if (!('serviceWorker' in navigator)) return;
  if (!import.meta.env.PROD) { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); return; }
  const mine = document.querySelector('script[type="module"][src]')?.getAttribute('src') ?? ''; let old = false, told = false, asking = false;
  // is the page online another one than this? Its first script is named after its content
  async function look() {
    if (old || asking || !mine) return; asking = true;
    try { const r = await fetch(import.meta.env.BASE_URL + '?now', { cache: 'no-cache' }), t = r.ok ? await r.text() : ''; old = /type="module"/.test(t) && !t.includes(mine); } catch { /* offline */ } finally { asking = false; }
    renew();
  }
  function renew() {
    if (!old) return; if (!free()) { if (!told) { told = true; onUpdateReady(); } return; }
    try { if (Date.now() - +(sessionStorage.getItem(AGAIN) ?? 0) < 60e3) return; sessionStorage.setItem(AGAIN, Date.now()); } catch { return; }      // never in circles
    location.reload();
  }
  navigator.serviceWorker.addEventListener('controllerchange', look); setInterval(renew, 3000);
  const reg = await navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js', { updateViaCache: 'none' }).catch(() => navigator.serviceWorker.getRegistration());
  const check = () => { reg?.update().catch(() => {}); look(); }; setInterval(check, EVERY); let last = Date.now(); document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 60e3) { last = Date.now(); check(); } });
}

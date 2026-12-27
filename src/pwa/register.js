/** Production only. In dev, removes any worker left on this origin. */
export async function registerWorker({ onUpdateReady } = {}) {
  if (!('serviceWorker' in navigator)) return;
  if (!import.meta.env.PROD) { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); return; }
  const hadController = !!navigator.serviceWorker.controller;
  const reg = await navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js', { updateViaCache: 'none' }).catch(() => navigator.serviceWorker.getRegistration());
  if (!reg) return;
  const offer = () => { if (reg.waiting && hadController) onUpdateReady?.(() => {
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    reg.waiting.postMessage('SKIP_WAITING');
  }); };
  offer();
  reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', offer));
}

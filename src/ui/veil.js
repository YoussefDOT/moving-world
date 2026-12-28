// veil.js - two ways from one place to another. The eyes close and a few words say that time has gone by; or the photograph of a walk grows until one stands in it.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), calm = matchMedia('(prefers-reduced-motion: reduce)');
export function createVeil({ el }) {
  const small = el('small'), big = el('b'), box = el('div', { id: 'veil', role: 'status' }, el('p', {}, small, big)); document.body.append(box);
  return { get on() { return box.classList.contains('on'); }, async shut(a, b) { small.textContent = a; big.textContent = b; box.classList.add('on'); await sleep(480); }, async open() { box.classList.remove('on'); await sleep(700); },
    /** img: the picture on the card. go(): put the walker there. Resolves when the world has taken over */
    async grow(img, go) {
      if (!img?.naturalWidth || calm.matches) { await this.shut('', ''); go(); await sleep(350); return this.open(); }
      const r = img.getBoundingClientRect(), k = Math.max(innerWidth / r.width, innerHeight / r.height), big_ = el('img', { className: 'grow', src: img.src, alt: '' }); Object.assign(big_.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); document.body.append(big_);
      const a = big_.animate([{ transform: 'none' }, { transform: `translate(${innerWidth / 2 - r.left - r.width / 2}px, ${innerHeight / 2 - r.top - r.height / 2}px) scale(${k})` }], { duration: 720, easing: 'cubic-bezier(.5,0,.15,1)', fill: 'forwards' }); await a.finished; go(); await sleep(260); await big_.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 650, easing: 'ease-out', fill: 'forwards' }).finished; big_.remove();
    } };
}

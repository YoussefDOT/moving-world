// found.js - the few words the map needs on the screen: the name of a place when you come there for the first time, and a button for tablets, where no key can be held.
const HOW = ['It is on your map now'];
export function createFound(ctx, { el, hud, isOpen }) {
  const { events, player } = ctx, line = el('div', { id: 'found', role: 'status' }), key = el('button', { id: 'mapkey', type: 'button', innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6c-2-1.6-5-2-9-1.6v13.8c4-.4 7 0 9 1.6 2-1.6 5-2 9-1.6V4.4C17 4 14 4.4 12 6Zm0 0v13.8M6 9.2c1.2 0 2.2.2 3.2.6M15 14l3-4"/></svg>' }), wait = []; key.setAttribute('aria-label', 'Map'); hud.append(line); document.body.append(key); let left = 0, gap = 0, walked = 0, told = 0, n = 0;
  const say = (title, small) => { wait.push([title, small]); if (wait.length > 3) wait.shift(); };
  events.on('place', (e) => { told = 0; say(e.name, e.area ? '' : e.all ? 'That was the last one. Open your map' : n < 1 ? HOW[0] : `${e.count} of ${e.of} places found`); if (!e.area) n++; }); events.on('survey', () => say('What a view', 'You draw everything you can see from here')); events.on('map-open', () => { left = 0; wait.length = 0; });
  key.addEventListener('click', () => { if (ctx.map) ctx.map.toggle = !ctx.map.toggle; });
  return { hint(dt, may) { if (!may || !ctx.map || player.seated) { return false; } if (player.speed > .5) walked += dt; if (walked > 14 && (told += dt) < 9) return true; if (told > 150) { told = 0; } return false; },
    update(dt, free) { key.classList.toggle('on', !!free && !!ctx.map); if (left > 0) { left -= dt; if (left <= 0) { line.classList.remove('on'); gap = 1.3; } } else if ((gap -= dt) <= 0 && wait.length && !isOpen() && !ctx.reading) { const [a, b] = wait.shift(); line.replaceChildren(document.createTextNode(a), ...(b ? [el('small', { textContent: b })] : [])); line.classList.add('on'); left = b ? 4.6 : 3.4; } } };
}

// Draws the app icon (a lone bench on a rise, low sun, two hazy ridges) and writes every size. node tools/icons/build.mjs
import { launch, sleep } from '../cdp.mjs'; import { writeFileSync } from 'node:fs';
const art = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fa9bb"/><stop offset=".42" stop-color="#e2cfae"/><stop offset=".66" stop-color="#f4c98a"/><stop offset="1" stop-color="#e9ae6d"/></linearGradient>
<radialGradient id="g" cx="672" cy="486" r="430" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff3d2"/><stop offset=".22" stop-color="#ffe4ae" stop-opacity=".85"/><stop offset="1" stop-color="#ffd595" stop-opacity="0"/></radialGradient>
<linearGradient id="h" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#16231f"/><stop offset=".7" stop-color="#243026"/><stop offset="1" stop-color="#3a3a24"/></linearGradient>
<clipPath id="c">${pad ? '<rect x="100" y="100" width="824" height="824" rx="186"/>' : '<rect width="1024" height="1024"/>'}</clipPath></defs>
<g clip-path="url(#c)"><g transform="${pad ? 'translate(100 100) scale(.8047)' : ''}">
<rect width="1024" height="1024" fill="url(#s)"/><rect width="1024" height="1024" fill="url(#g)"/><circle cx="672" cy="486" r="58" fill="#fff9e6"/>
<path d="M0 590 C120 540 210 500 330 548 C430 588 520 560 640 580 C770 602 870 540 1024 566 V1024 H0Z" fill="#b9a58a" opacity=".62"/>
<path d="M0 664 C150 612 280 640 420 652 C590 668 760 616 1024 668 V1024 H0Z" fill="#7d7a68" opacity=".78"/>
<path d="M0 760 C180 690 380 668 560 690 C750 712 900 752 1024 800 V1024 H0Z" fill="url(#h)"/>
<g fill="#101a17"><rect x="318" y="560" width="250" height="17" rx="5"/><rect x="318" y="587" width="250" height="17" rx="5"/><rect x="318" y="614" width="250" height="17" rx="5"/><rect x="300" y="644" width="286" height="19" rx="6"/><rect x="334" y="552" width="17" height="146" rx="4"/><rect x="535" y="552" width="17" height="146" rx="4"/></g>
<g stroke="#0f1a16" stroke-linecap="round" fill="none"><path d="M236 706 q-7 -40 -22 -62 M262 702 q0 -40 8 -66 M286 700 q8 -30 22 -46" stroke-width="7"/><path d="M640 704 q4 -34 -8 -58 M664 706 q8 -34 26 -54 M700 712 q0 -26 -12 -44" stroke-width="6"/></g></g></g></svg>`;
const b = await launch({ port: 9890, w: 1024, h: 1024 });
await b.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
for (const [name, size, pad] of [['icon-192', 192, 1], ['icon-512', 512, 1], ['icon-1024', 1024, 1], ['maskable-1024', 1024, 0]]) {
  await b.send('Emulation.setDeviceMetricsOverride', { width: size, height: size, deviceScaleFactor: 1, mobile: false });
  await b.goto('data:text/html,' + encodeURIComponent(`<style>*{margin:0}body{background:transparent;overflow:hidden}svg{width:${size}px;height:${size}px;display:block}</style>${art(pad)}`)); await sleep(350);
  const r = await b.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`public/icons/${name}.png`, Buffer.from(r.data, 'base64'));
}
b.close(); console.log('icons written');

// The moving picture behind the title: node tools/icons/film.mjs [seconds = 12] [folder for the frames]    Needs a dev server ( PORT, 5195 ). About 3 minutes.
// The world is moved by hand, one sixtieth of a second at a time, and every second picture is kept: so the film is even, however slow the machine. The last two seconds melt into the first two, and nobody sees where it begins.
// -> public/icons/gate.webm ( film ), gate.avif ( its first picture, shown until the film is there )
import { launch, sleep } from '../cdp.mjs'; import { lock } from '../lock.mjs'; import { execFileSync } from 'node:child_process'; import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
const LEN = +(process.argv[2] ?? 12), dir = process.argv[3] ?? '/private/tmp/moving-world-film', FADE = 2, FPS = 30, N = (LEN + FADE) * FPS, only = process.env.ONLY === 'encode'; mkdirSync(dir, { recursive: true });
if (!only) {
  await lock(30); const b = await launch({ port: 9790, w: 1920, h: 1080 }); try {
    await b.goto(`http://localhost:${process.env.PORT ?? 5195}/dev/people.html?dev&full&at=-1186,68,292&scale=1&no=audio,net,ui,story`); for (let i = 0; i < 500; i++) { const s = await b.eval('globalThis.__failed||globalThis.__ready||0').catch(() => 0); if (s) { if (s !== true) throw new Error(s); break; } await sleep(150); }
    await b.eval(`(async()=>{S.go(-1186,68,292);const c=S.ctx;c.grade.grain.value=0;c.player.eyeOffset=.25;c.player.rig.pitchT=.06;S.put([{outfit:2,x:-2.25,z:4.5,head:296,scene:'stand'},{outfit:0,x:-3.35,z:4.3,head:287,scene:'stand'},{outfit:3,x:2.35,z:4.9,head:290,scene:'stand'}]);S.skip(3);await new Promise(r=>setTimeout(r,2500));__mw.stop();const cv=document.querySelector('canvas');let t=performance.now()+50;
      globalThis.shoot=async()=>{for(let k=0;k<2;k++){c.grade.grain.value=0;t+=1000/60;__mw.frame(t);if(k)break;await new Promise(r=>setTimeout(r,0))}const B=await new Promise(r=>cv.toBlob(r,'image/jpeg',.98)),u=new Uint8Array(await B.arrayBuffer());let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)};for(let i=0;i<60;i++){t+=1000/60;__mw.frame(t);if(i%6===0)await new Promise(r=>setTimeout(r,0))}})()`);
    const t0 = Date.now(); for (let i = 0; i < N; i++) { writeFileSync(`${dir}/f${String(i).padStart(4, '0')}.jpg`, Buffer.from(await b.eval('shoot()'), 'base64')); if (i % 60 === 0) console.log(i, 'of', N, ((Date.now() - t0) / 1000).toFixed(0) + ' s'); }
  } finally { b.close(); }
}
const ff = (...a) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a], { stdio: ['ignore', 'inherit', 'pipe'] }), src = ['-framerate', String(FPS), '-i', `${dir}/f%04d.jpg`];
// body = everything after the first two seconds; its last two seconds melt into those first two, so its end is the picture before its beginning
const loop = `[0]split[a][b];[a]trim=start=${FADE},setpts=PTS-STARTPTS[body];[b]trim=end=${FADE},setpts=PTS-STARTPTS[head];[body][head]xfade=transition=fade:duration=${FADE}:offset=${LEN - FADE},hqdn3d=1.5:1.2:4:4,scale=1600:900:flags=lanczos,format=yuv420p[v]`;
const vp9 = ['-filter_complex', loop, '-map', '[v]', '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', process.env.CRF ?? '45', '-row-mt', '1', '-g', '240', '-an'];
ff(...src, ...vp9, '-pass', '1', '-passlogfile', dir + '/pass', '-deadline', 'good', '-cpu-used', '4', '-f', 'null', '/dev/null'); ff(...src, ...vp9, '-pass', '2', '-passlogfile', dir + '/pass', '-deadline', 'good', '-cpu-used', '2', 'public/icons/gate.webm');
ff('-i', `${dir}/f${String(FADE * FPS).padStart(4, '0')}.jpg`, '-c:v', 'libsvtav1', '-crf', '27', '-preset', '4', '-pix_fmt', 'yuv420p10le', '-frames:v', '1', '-f', 'avif', 'public/icons/gate.avif');
if (process.env.KEEP !== '1' && existsSync(dir)) rmSync(dir, { recursive: true }); console.log('done');

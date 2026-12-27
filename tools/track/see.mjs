// Pictures of the hands in the world:  node tools/track/see.mjs [ port ]   -> shots/track/*.jpg
import { writeFileSync } from 'node:fs'; import { execFileSync } from 'node:child_process';
const port = process.argv[2] ?? '5195', only = process.argv[3]?.split(','), at = [-10, 296, 8], V = [['rest', at], ['open', at], ['palm', [-12, 236, 20]], ['victory', at], ['point', [-12, 236, 20]], ['sun', [-10, 296, -70, 22]]].filter(([n]) => !only || only.includes(n));
const tour = V.map(([n, p], i) => ({ at: p, out: `shots/track/${n}.jpg`, wait: i ? 2.2 : 9, js: `import('/dev/track-poses.js').then(()=>pose('${n}')).catch(e=>console.error('POSE',e))` }));
writeFileSync('/private/tmp/track-see.json', JSON.stringify([{ url: '/?dev&at=-10,296,8', tour, wait: .2 }])); execFileSync('node', ['tools/shot.mjs', '--port', port, '--urls', '/private/tmp/track-see.json', '--maxlog', '14'], { stdio: 'inherit', env: { ...process.env, HANDS: '1' } });

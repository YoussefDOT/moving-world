// Builds the boulder atlas textures with the project's own encoder. node tools/places/stone-tex.mjs <folder with rocks_*.png>
import { job } from '../textures/build.mjs'; import { rmSync } from 'node:fs';
const T = process.argv[2], C = 'assets-src/ph/namaqualand_cliff_02/textures/namaqualand_cliff_02_', which = process.argv[3];
const jobs = [{ name: 'rocks_atlas', w: 2048, color: T + '/rocks_diff.png', normal: T + '/rocks_nor_gl.png', rough: T + '/rocks_rough.png', lum: .20 }, { name: 'rocks_crag', w: 2048, color: C + 'diff_2k.jpg', normal: C + 'nor_gl_2k.jpg', arm: C + 'arm_2k.jpg', lum: .17 }];
for (const j of jobs) if (!which || j.name.includes(which)) console.log(job(j));

import { readdirSync } from 'node:fs';
const P = 'assets-src/ph/', A = 'assets-src/acg/';
const ls = (d) => readdirSync(d).filter((f) => !f.startsWith('.'));
const best = (d, re) => ls(d).filter((f) => re.test(f)).sort((a, b) => (parseInt(b.match(/_(\d)k/)?.[1] ?? 0) - parseInt(a.match(/_(\d)k/)?.[1] ?? 0)))[0];
const surf = (id, o = {}) => { const d = P + id + '/', f = (re) => { const n = best(d, re); return n && d + n; };
  return { name: o.as ?? id, color: f(/_(diff|diffuse|col|dry_diff)\w*_\dk\.(jpg|png)$/i), normal: f(/_nor_gl_\dk/i), arm: f(/_arm_\dk/i), height: o.noHeight ? undefined : f(/_disp\w*_\dk/i), ...o }; };
// Ground array: order is the layer index used by the terrain shader (names in ground.js).
const GROUND_LUM = [['forrest_ground_01', .13], ['withered_grass', .20], ['forest_leaves_02', .11], ['leaves_forest_ground', .10], ['forrest_ground_03', .12], ['rocky_trail', .17], ['gravel_floor', .20], ['ganges_river_pebbles', .16], ['mossy_rock', .13], ['rock_face_03', .16], ['mud_forest', .055], ['sand_03', .15], ['snow_02', .55], ['mossy_cobblestone', .13], ['grassy_cobblestone', .17], ['rock_boulder_dry', .32]];
const leaf = (id, res = '1K') => { const d = `${A}${id}/x/${id}_${res}-JPG_`; return { name: 'src_' + id, color: d + 'Color.jpg', alpha: d + 'Opacity.jpg', normal: d + 'NormalGL.jpg', rough: d + 'Roughness.jpg' }; };
export const jobs = [
  ...GROUND_LUM.map(([id, lum]) => surf(id, { lum })),
  surf('aerial_rocks_02', { lum: .16 }), surf('rocky_terrain_02', { lum: .13 }), surf('brown_mud_leaves_01', { lum: .10 }),
  surf('pine_bark'), surf('bark_willow_02'), surf('bark_brown_02'), surf('weathered_brown_planks'), surf('stone_brick_wall_001', { lum: .16 }), surf('mossy_stone_wall', { lum: .15 }), surf('old_stone_wall', { lum: .17 }),
  surf('dark_rock_02', { lum: .07 }), surf('reed_roof_04'), surf('rusty_metal_04'),
  ...['LeafSet013', 'LeafSet017', 'LeafSet019', 'LeafSet024', 'LeafSet027', 'FlowerSet001', 'Foliage003'].map((id) => leaf(id)), leaf('Foliage006', '2K'),
];
if (process.argv[1]?.endsWith('jobs.mjs')) for (const j of jobs) for (const k of ['color', 'normal']) if (!j[k]) console.log('missing', k, j.name, ls(P + j.name).join(' '));

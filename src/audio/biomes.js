// biomes.js - what each area sounds like. Levels are LUFS.
// beds: [loop, level, chi]  head-locked air and ground cover, chi = how strongly wind drives it
// trees: [loop, level at 8 m for a full canopy, chi, density 0..1, lift]  lift = wind in the crowns over wind at the ground: the world's wind is given
//        at 2 m, and under a closed wood the tops still move when the ferns are still
//   field: [loop, level, chi]  ground cover heard from a distance, so a gust can be heard coming
// sing: [species, level offset dB, mean pause s, min m, max m, height m, when]  when: D day, E evening, N night, A always
// veg: height of what grows beside the path, m, and what it does to your legs    ground: default step    space: [impulse response, wet]
export const IDS = ['down', 'lawn', 'stair', 'cloud', 'amber', 'canola', 'hearth', 'lake', 'bone', 'lily', 'hollow', 'grey'];
export const BIOMES = {
  down:   { beds: [['air', -41, 0], ['grass', -35, 1.6], ['meadowBuzz', -49, 0]], trees: ['aspen', -36, 2.2, .06], field: ['grass', -38, 1.6], veg: [.30, 'brushGrass'], ground: 'grass', space: ['open', .30], hour: 'D',
            sing: [['skylark', 0, 9, 55, 120, 55, 'D'], ['chaffinch', -1, 18, 30, 80, 8, 'D'], ['bumblebee', 0, 55, 2.5, 6, .6, 'D'], ['grasshopper', 0, 7, 5, 22, .2, 'D'], ['fieldCricket', 0, .5, 8, 40, .1, 'EN']] },
  lawn:   { beds: [['air', -42, 0], ['grass', -43, 1.4]], trees: ['oak', -32, 1.8, .38, 1.6], field: ['grass', -44, 1.4], veg: [.08, 'brushGrass'], ground: 'lawn', space: ['forest', .36], hour: 'D',
            sing: [['blackbird', 0, 11, 18, 55, 12, 'A'], ['chaffinch', 0, 14, 16, 60, 12, 'D'], ['woodPigeon', 0, 30, 25, 80, 14, 'D'], ['robin', -1, 14, 12, 40, 5, 'A'], ['tawnyOwl', 0, 60, 60, 140, 12, 'N']] },
  stair:  { beds: [['air', -41, 0], ['dryGrass', -41, 1.6]], trees: ['pine', -35, 1.8, .42, 1.4], field: ['dryGrass', -43, 1.6], veg: [.22, 'brushGrass'], ground: 'stone', space: ['rock', .45], hour: 'D',
            sing: [['chaffinch', 0, 13, 16, 60, 9, 'D'], ['greatTit', -1, 17, 16, 60, 8, 'D'], ['woodpecker', 0, 90, 60, 140, 9, 'D'], ['woodPigeon', -1, 40, 40, 100, 10, 'D']] },
  cloud:  { beds: [['air', -40, .5], ['dryGrass', -42, 1.7], ['hollowWind', -43, 2.2]], trees: ['pine', -37, 1.8, .05], field: ['dryGrass', -41, 1.7], veg: [.15, 'brushGrass'], ground: 'dryGrass', space: ['valley', .55], ear: 1.5, hour: 'D',
            sing: [['meadowPipit', 0, 26, 30, 90, 18, 'D'], ['buzzard', -1, 70, 90, 200, 45, 'D']] },
  amber:  { beds: [['air', -41, 0], ['dryGrass', -37.5, 1.7], ['meadowBuzz', -46, 0]], trees: ['oak', -38, 1.8, .06], field: ['dryGrass', -39, 1.7], veg: [.80, 'brushGrass'], ground: 'dryGrass', space: ['open', .32], hour: 'E',
            sing: [['redKite', 0, 48, 60, 150, 50, 'DE'], ['grasshopper', 1, 4, 5, 26, .3, 'DE'], ['yellowhammer', 0, 17, 30, 80, 3, 'DE'], ['fieldCricket', -1, .55, 8, 45, .1, 'EN']] },
  canola: { beds: [['air', -42, 0], ['crop', -35.5, 1.6], ['meadowBuzz', -50, 0]], trees: ['oak', -39, 1.8, .03], field: ['crop', -37, 1.6], veg: [1.2, 'brushStems'], ground: 'dirt', space: ['open', .28], hour: 'E',
            sing: [['skylark', -1, 12, 60, 130, 45, 'DE'], ['yellowhammer', 0, 16, 25, 80, 2, 'DE'], ['bumblebee', 0, 40, 2.5, 6, 1.4, 'D'], ['fieldCricket', 0, .48, 8, 45, .1, 'EN']] },
  hearth: { beds: [['air', -42, 0], ['grass', -37, 1.6]], trees: ['oak', -34, 1.8, .16, 1.2], field: ['grass', -39, 1.6], veg: [.28, 'brushGrass'], ground: 'grass', space: ['open', .34], hour: 'E',
            sing: [['swallow', 0, 16, 15, 50, 9, 'DE'], ['blackbird', 0, 12, 25, 80, 9, 'A'], ['woodPigeon', -1, 32, 35, 90, 11, 'D'], ['sparrow', -2, 14, 14, 40, 4, 'D'], ['fieldCricket', -1, .52, 9, 45, .1, 'EN'], ['tawnyOwl', 0, 55, 70, 160, 10, 'N']] },
  lake:   { beds: [['air', -41, 0]], trees: ['birch', -33, 1.8, .48, 2], field: ['dryGrass', -44, 1.5], veg: [.35, 'brushGrass'], ground: 'leaves', space: ['lake', .45], hour: 'E',
            sing: [['willowWarbler', 0, 14, 16, 60, 9, 'DE'], ['cuckoo', 0, 75, 140, 260, 14, 'D'], ['blackbird', 0, 13, 25, 75, 9, 'A'], ['robin', -1, 14, 12, 45, 5, 'A'], ['pondFrog', 0, 11, 18, 60, .1, 'EN'], ['treeFrog', 0, 6, 25, 70, .3, 'N']] },
  bone:   { beds: [['air', -39, .3], ['dryGrass', -45, 1.7], ['hollowWind', -46, 2]], trees: ['oak', -40, 1.8, .01], field: ['dryGrass', -46, 1.7], veg: [.06, 'brushGrass'], ground: 'grit', space: ['rock', .42], ear: 2, hour: 'D',
            sing: [['curlew', 0, 38, 60, 170, 6, 'A'], ['gull', -1, 45, 90, 220, 35, 'D'], ['meadowPipit', -1, 24, 30, 90, 14, 'D']] },
  lily:   { beds: [['air', -44, 0]], trees: ['aspen', -36, 2, .5, 2.4], field: ['grass', -45, 1.5], veg: [.45, 'brushLeaves'], ground: 'moss', space: ['hollow', .55], hour: 'D',
            sing: [['pondFrog', 0, 6, 8, 32, .1, 'A'], ['toad', -1, 14, 10, 35, .1, 'A'], ['treeFrog', -1, 7, 10, 36, .4, 'EN'], ['robin', 0, 13, 12, 40, 5, 'A'], ['willowWarbler', -1, 18, 18, 55, 8, 'D']] },
  hollow: { beds: [['air', -43, 0]], trees: ['birch', -33, 1.8, .85, 2.6], field: ['grass', -45, 1.5], veg: [.55, 'brushLeaves'], ground: 'leaves', space: ['hollow', .62], hour: 'D',
            sing: [['woodWarbler', 0, 13, 16, 55, 14, 'D'], ['robin', 0, 10, 12, 45, 5, 'A'], ['chiffchaff', -1, 19, 25, 75, 15, 'D'], ['woodpecker', 1, 65, 60, 140, 14, 'D'], ['woodPigeon', 0, 34, 30, 90, 16, 'D'], ['tawnyOwl', 0, 48, 60, 150, 12, 'EN']] },
  grey:   { beds: [['air', -40, 0], ['leafDrip', -38, 0]], trees: ['spruce', -37, 1.5, .4, 2.1], field: ['grass', -47, 1.5], veg: [.12, 'brushLeaves'], ground: 'wetStone', space: ['mist', .80], hour: 'D',
            sing: [['robin', -1, 27, 14, 45, 4, 'A'], ['blackbird', -2, 24, 35, 90, 8, 'A'], ['woodPigeon', -2, 46, 50, 110, 12, 'D']] },
  // interiors: `shelter` 0..1 closes the outside (lp = what gets through walls, loss dB), `ear` keeps the wind off the ears
  mine:   { beds: [['air', -46, 0]], ground: 'gravel', space: ['mine', 1], ear: -34, shelter: [1, 420, 34], drips: 1 },
  house:  { beds: [['air', -50, 0]], ground: 'wood', space: ['house', .55], ear: -34, shelter: [.9, 700, 15] },
  tower:  { beds: [['air', -44, 0]], ground: 'stone', space: ['tower', .75], ear: -16, shelter: [.35, 2600, 8] },
};

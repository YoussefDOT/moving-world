// The planting plan. Every number an art director would want to turn is in this file.
// mesh: name in flowers.js, or scan: name in scans.bin.  d: [ end of the close mesh, end of the middle mesh, last one seen ] metres.  s: size range.
// head: how far apart two petals of one flower can be, for the far mesh.  crop: a closed stand that is thinned by what the eye can tell apart.  bend: how far wind takes it.  part: how far it gives way to a walker.  tints: colours one plant's petals can have (multiplied).  dim: how dark the foot of the plant is.
export const SPECIES = {
  daisy:      { mesh: 'daisy', d: [4.5, 14, 62], s: [.8, 1.25], bend: .55 },
  poppy:      { mesh: 'poppy', head: .08, d: [5, 17, 70], s: [.75, 1.15], bend: .8, tints: [[1, 1, 1], [.92, 1.6, 1.2], [1, .8, .8]] },
  buttercup:  { mesh: 'buttercup', d: [4.5, 14, 45], s: [.8, 1.3], bend: .7 },
  cosmos:     { mesh: 'cosmos', head: .085, d: [6, 20, 50], s: [.75, 1.15], bend: .85, tints: [[1, .98, .96], [.92, .36, .60], [.55, .055, .24], [.98, .66, .78]] },
  lupin:      { mesh: 'lupin', d: [5, 22, 95], s: [.72, 1.12], bend: .45, tints: [[.40, .22, .78], [.50, .30, .86], [.86, .36, .60], [.26, .24, .80], [.95, .80, .82]] },
  lavender:   { mesh: 'lavender', d: [5, 18, 80], s: [.8, 1.2], bend: .6, tints: [[1, 1, 1], [.84, .78, .98]] },
  lily:       { mesh: 'lily', head: .10, d: [5, 20, 75], s: [.8, 1.15], bend: .3, cap: [1400, 5000, 9000], tints: [[1, 1, 1], [.97, .95, 1], [.50, .17, .62], [.80, .50, .78]] },
  yarrow:     { mesh: 'yarrow', d: [5, 16, 55], s: [.75, 1.2], bend: .55 },
  foxglove:   { mesh: 'foxglove', d: [7, 24, 90], s: [.7, 1.1], bend: .35, tints: [[.82, .34, .62], [.72, .25, .52], [1, .95, .92]] },
  canola:     { mesh: 'canola', d: [3.7, 16, 260], s: [.88, 1.10], bend: .50, part: 1.0, dim: 1, variants: 2, crop: 1, cap: [900, 5000, 30000] },
  oat:        { mesh: 'oat', d: [4.5, 15, 60], s: [.75, 1.15], bend: 1.0, tints: [[1, 1, 1], [1.0, .86, .70], [1, .94, .86]], cap: [2500, 9000, 16000] },
  pinkgrass:  { mesh: 'pinkgrass', d: [3.4, 15, 80], s: [.8, 1.2], bend: .8, tints: [[1, 1, 1], [1, .86, .90], [1, .97, .90]], cap: [2000, 9000, 20000] },
  clover:     { mesh: 'clover', d: [4, 11, 34], s: [.8, 1.3], bend: .2, low: 1, tints: [[1, 1, 1], [.92, .62, .74]] },
  heather:    { mesh: 'heather', d: [4, 14, 80], s: [.8, 1.5], bend: .25, tints: [[1, 1, 1], [.86, .78, 1], [1, .84, .80]], cap: [1500, 8000, 18000] },
  thrift:     { mesh: 'thrift', d: [4, 14, 45], s: [.9, 1.5], bend: .5, low: 1 },
  reed:       { mesh: 'reed', d: [6, 20, 120], s: [.8, 1.25], bend: .55, part: .9, wet: 1, cap: [900, 5000, 14000] },
  cattail:    { mesh: 'cattail', d: [6, 22, 48], s: [.75, 1.1], bend: .35, part: .9, wet: 1 },
  glasswort:  { mesh: 'glasswort', d: [3.2, 12, 75], s: [.7, 1.25], bend: .06, low: 1, part: .5, cap: [3500, 12000, 22000], tints: [[.40, .080, .075], [.46, .150, .070], [.17, .27, .085], [.25, .32, .11], [.35, .055, .080]] },
  sealavender: { mesh: 'sealavender', d: [4.5, 15, 95], s: [.85, 1.3], bend: .5, cap: [1500, 7000, 16000], tints: [[.58, .47, .80], [.68, .52, .80], [.50, .45, .76]] },
  marram:     { mesh: 'marram', d: [6, 22, 170], s: [.75, 1.2], bend: 1.0, part: .8, cap: [1200, 6000, 16000], tints: [[1, 1, 1]] },
  bleached:   { mesh: 'bleached', d: [8, 26, 120], s: [.8, 2.1], bend: .02, part: .1, variants: 2, cap: [120, 400, 900] },
  cushion:    { mesh: 'cushion', head: .02, d: [4.5, 14, 42], s: [.8, 1.7], bend: .02, low: 1, part: .1, tints: [[1, 1, 1], [.36, .50, 1.05], [1, .60, .76], [1, .98, .92], [.30, .40, 1.0]] },
  hosta:      { mesh: 'hosta', d: [7, 24, 60], s: [1.0, 1.7], bend: .15 },
  moss:       { mesh: 'moss', d: [5, 10, 13], s: [.5, 1.15], bend: 0, low: 1, part: .1 },
  fallen:     { mesh: 'fallen', d: [4, 13, 24], s: [.7, 1.2], bend: .05, low: 1, part: .3, tints: [[1, 1, 1], [.98, .62, .35], [.62, .50, .40], [1, 1.12, .8]] },
  celandine:  { scan: 'celandine', tex: 'plant_celandine_01', d: [4.5, 20], s: [.8, 1.25], bend: .2, low: 1 },
  fern:       { scan: 'fern', tex: 'plant_fern_02', d: [6, 40], s: [.8, 1.35], bend: .25 },
  bracken:    { scan: 'fern', tex: 'plant_fern_02', d: [8, 48], s: [1.5, 2.3], bend: .22 },
  dandelion:  { scan: 'dandelion', tex: 'plant_dandelion_01', d: [4, 18], s: [.8, 1.2], bend: .3, low: 1 },
  periwinkle: { scan: 'periwinkle', tex: 'plant_periwinkle_plant', d: [4.5, 22], s: [.8, 1.3], bend: .3 },
  nettle:     { scan: 'nettle', tex: 'plant_nettle_plant', d: [5, 26], s: [.8, 1.25], bend: .35 },
  empodium:   { scan: 'empodium', tex: 'plant_flower_empodium', d: [4.5, 22], s: [.8, 1.2], bend: .5 },
  weed:       { scan: 'weed', tex: 'plant_weed_plant_02', d: [4.5, 16], s: [.8, 1.5], bend: .05, low: 1 },
  drytuft:    { scan: 'drytuft', tex: 'plant_grass_medium_02', d: [4.5, 24], s: [.8, 1.4], bend: .5 },
};
// [ species, plants per m2 inside a colony, colony size m (0 = everywhere), where ]   where: '' | 'path' along footpaths | 'shade' under trees | 'sun' | 'shore' | 'bed' garden beds
export const PLAN = {
  down:   [['reed', 9, 14, 'shore'], ['daisy', 9, 26], ['clover', 5, 14], ['buttercup', 4, 34], ['cosmos', 2.4, 95], ['poppy', 1.6, 80], ['yarrow', .8, 40], ['celandine', 1.6, 22], ['dandelion', .5, 0, 'path']],
  lawn:   [['fallen', 1.3, 22, 'shade'], ['daisy', 11, 18], ['clover', 9, 11], ['celandine', 2.2, 20, 'shade'], ['dandelion', .6, 16], ['buttercup', 1.2, 30]],
  stair:  [['moss', 3.5, 9], ['thrift', 2.4, 16], ['heather', 2.2, 30], ['lavender', 2.6, 28], ['fern', .5, 14, 'shade'], ['clover', 2, 12], ['yarrow', .5, 24]],
  cloud:  [['cushion', 5.5, 7], ['heather', 8, 21], ['thrift', 2.2, 12], ['drytuft', .8, 12], ['oat', .7, 40], ['yarrow', .2, 0], ['clover', 1.6, 16]],
  amber:  [['oat', 7, 30], ['poppy', 1.0, 24, 'sun'], ['drytuft', .8, 14], ['yarrow', .7, 40], ['heather', .6, 50], ['empodium', .6, 22]],
  canola: [['canola', 13.5, 0], ['poppy', .05, 0]],
  hearth: [['oat', 3.2, 40], ['buttercup', 3, 30], ['cosmos', 3.4, 70], ['yarrow', 1.6, 34], ['daisy', 4, 24], ['foxglove', 1.4, 26], ['lupin', 2.0, 60], ['poppy', .8, 50]],
  lake:   [['reed', 14, 26, 'shore'], ['yarrow', 2.2, 24], ['daisy', 5, 22], ['buttercup', 4, 26], ['dandelion', 1.0, 0], ['lupin', 4.5, 55], ['nettle', .6, 20, 'shade'], ['fern', .5, 26, 'shade'], ['cattail', .9, 12, 'shore']],
  bone:   [['glasswort', 17, 0, 'marsh'], ['sealavender', 9, 0, 'salt'], ['marram', 3.4, 0, 'dune'], ['reed', 4, 30, 'shore'], ['thrift', 1.4, 18, 'dune'], ['drytuft', .9, 12, 'dune'], ['bleached', .035, 0, 'dune']],
  lily:   [['reed', 5, 20, 'shore'], ['moss', 4, 8, 'shade'], ['hosta', 1.8, 14], ['fern', 1.5, 16], ['bracken', .8, 22], ['periwinkle', 2.0, 20], ['weed', 1.6, 10], ['celandine', 1.4, 18], ['clover', 2, 12]],
  hollow: [['reed', 6, 22, 'shore'], ['fallen', 1.4, 18, 'shade'], ['pinkgrass', 6.5, 38, 'sun'], ['bracken', .9, 24, 'shade'], ['fern', 1.0, 18, 'shade'], ['weed', 1.4, 10], ['periwinkle', 1.3, 26], ['foxglove', .5, 30], ['buttercup', 1.2, 28]],
  grey:   [['lily', 13, 4, 'bed'], ['lily', 7, 0, 'bed'], ['moss', 2.5, 9], ['lavender', 3, 26, 'bed'], ['hosta', 1.6, 16, 'path'], ['periwinkle', 1.6, 18], ['fern', .5, 16, 'shade'], ['weed', 1.0, 9]],
};
// What a leg meets in each of them: kind for the brushing sound and the resistance, and the radius in metres one plant fills
export const FEEL = {
  canola: ['crop', .20], reed: ['reed', .16], cattail: ['reed', .22], marram: ['dry', .30], bleached: ['bush', .35], sealavender: ['flower', .12], fern: ['fern', .42], bracken: ['fern', .75], hosta: ['fern', .32], nettle: ['fern', .25], heather: ['bush', .24], lupin: ['flower', .20], foxglove: ['flower', .16], lily: ['flower', .22], cosmos: ['flower', .16],
  lavender: ['flower', .26], poppy: ['flower', .10], yarrow: ['flower', .10], oat: ['dry', .16], pinkgrass: ['dry', .20], drytuft: ['dry', .25], periwinkle: ['fern', .2],
};

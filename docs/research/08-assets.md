# 08 - CC0 asset manifest and asset pipeline

Date: 2026-12-26. Target: Chrome 159, base Mac mini M4, 1920x1080. Machine-readable manifest: `08-assets.json` in this folder (397 entries).

Tags used below: **[V]** verified by me (API JSON, HTTP HEAD, real three 0.188 source, or a live WebGPU call on this Mac). **[I]** inference or estimate.

## 0. Decisions

1. **Two sources only**: Poly Haven (individual files, md5 in the API) and ambientCG (zips, used only for leaf, flower and grass-seed atlases). Both are CC0, no attribution required [V: polyhaven.com/license, docs.ambientcg.com/license]. Self-host everything. Do not call either API from the game: Poly Haven's API terms need a visible credit for live API use, the downloaded files do not [V].
2. **Lean tier = 119.0 MB source (153 files). Rich tier = lean + 224.1 MB = 343.1 MB (365 files).** All sizes are exact and every URL returned HTTP 200 with a matching content-length on 2026-12-26 [V].
3. **Ship KTX2 with native ASTC blocks + zstd, not WebP or AVIF.** This Mac's WebGPU adapter exposes ASTC, BC and ETC2 together [V]. Lean is about 111 MB on the GPU as ASTC against about 700 MB as RGBA8. Rich is about 262 MB against about 1.9 GB [I: computed from exact block maths over the manifest].
4. **ASTC 6x6 needs base sizes divisible by 6. 2048 fails.** Use **1920** for 2K sources, **1020** for 1K, **3072** for 4K. ASTC 4x4 takes 1024 or 1920 [V: live `createTexture` test failed at 2048 and passed at 1536; 1920, 1020 and 3072 follow from the same divisibility rule].
5. **Never ship the scanned trees.** Their glTF buffers are 41-949 MB with 1-17 million triangles [V]. Take only their twig atlases and grow the branches procedurally.
6. **Poly Haven foliage glTFs do not include their alpha map.** The base colour is a JPG, so leaves load as opaque quads. The alpha PNG is a separate file. It is in the manifest and must be packed into albedo A [V].
7. **Procedural**: terrain, sky, clouds, fog, water, near grass blades, tree skeletons, birch bark, lily pads, lilies, reeds, benches, dock, mine cart, rails, runes, giant bones, particles. No good CC0 scan exists for most of these (section 6).
8. **Content filter for this user** (asked for nothing haram): statues, busts, animal heads, gothic pieces, diya lamp and wine barrel are excluded. Do not add them later as "ruins dressing".

## 1. How the tiers work

`tier` is `lean`, `rich` (added on top of lean) or `bake` (offline sources, never shipped, not counted). Entries with `replaces` are higher-resolution versions of a lean entry, so a rich build drops the lean file they name. The 343.1 MB total counts both, so it is an upper bound.

JSON fields: `id, tier, purpose, url, bytes, licence, source`, plus `asset, format, resolution, dest, md5` (Poly Haven only), `replaces`, `tileMetres`, `impact`.

| Tier | Files | Bytes | Model tris (as downloaded) | GPU after packing (ASTC) |
|---|---|---|---|---|
| lean | 153 | 119,023,400 | 0.30 M | about 111 MB [I] |
| rich (added) | 212 | 224,106,236 | 0.70 M | lean+rich about 262 MB [I] |
| bake (optional, offline) | 32 | 207,742,184 | - | 0 |

URL patterns [V] (all exact URLs are in the JSON):

```
surface  https://dl.polyhaven.org/file/ph-assets/Textures/jpg/{1k|2k}/{id}/{id}_{diff|nor_gl|arm|disp}_{1k|2k}.jpg
model    https://dl.polyhaven.org/file/ph-assets/Models/gltf/{res}/{id}/{id}_{res}.gltf   + Models/jpg/{res}/{id}/...
mesh     https://dl.polyhaven.org/file/ph-assets/Models/gltf/8k/{id}/{id}.bin             (same file for every resolution)
hdri     https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/{res}/{id}_{res}.hdr
acg      https://ambientcg.com/get?file={id}_{1K|2K}-JPG.zip   (302 to a CDN, follow redirects)
```

Old Poly Haven ids break the naming pattern (`forest_leaves_02_diffuse_2k.jpg`, for example). Always take the URL from the JSON, never build it.

### Texel density, why 1K or 2K and never 8K

Ground pixel size looking straight down = `2 * h * tan(hfov/2) / 1920`. At h = 1.7 m and 90 degree hfov that is **1.77 mm/px**; seated at 1.1 m it is 1.15 mm/px. A 2 m tile gives 1.95 mm/texel at 1K and 0.98 mm at 2K. So 1K is about pixel-matched when walking, 2K when sitting. 4K tiles cannot be seen at 1080p. The exceptions are atlases shared by several large objects: `rock_moss_set_01` puts six 2-3 m boulders on one map, so it earns 4K in rich.

## 2. Ranking: visual impact per MB

Impact is my judgement (1-10) from looking at the previews of every candidate next to the reference images. MB is exact. Source: `ph` = `https://polyhaven.com/a/{id}`, `acg` = `https://ambientcg.com/a/{id}`. Licence is CC0-1.0 for all rows.

### Lean tier

| # | Asset | Src | Use | Res | MB | Impact | Impact/MB |
|---|---|---|---|---|---|---|---|
| 1 | `moss_01` | ph | Moss tufts for rocks and logs | 1k | 1.01 | 5 | 4.97 |
| 2 | `flower_empodium` | ph | Pale yellow flowers | 1k | 1.01 | 5 | 4.95 |
| 3 | `celandine_01` | ph | Yellow flower clumps (flower plain) | 1k | 1.82 | 8 | 4.39 |
| 4 | `shrub_sorrel_01` | ph | Clover-like groundcover, pink flower | 1k | 1.25 | 5 | 4.00 |
| 5 | `aerial_rocks_02` | ph | Distant cliff macro layer (50 m tile) | 1k | 2.29 | 9 | 3.94 |
| 6 | `Lantern_01` | ph | Oil lantern: mine, dock, cabin | 1k | 1.42 | 5 | 3.52 |
| 7 | `qwantani_dusk_2_puresky` | ph | Lilac dusk IBL and grading reference | 1k | 1.17 | 4 | 3.43 |
| 8 | `LeafSet013` | acg | Six slim leaves: willow strands | 1K-JPG | 2.27 | 7 | 3.09 |
| 9 | `fir_sapling_medium` | ph | Conifer twig sprays for procedural firs | 2k | 3.52 | 10 | 2.84 |
| 10 | `forrest_ground_01` | ph | Lush meadow floor under grass | 1k | 2.88 | 8 | 2.78 |
| 11 | `rock_moss_set_01` | ph | 6 mossy boulders 2-3 m | 2k | 3.26 | 9 | 2.76 |
| 12 | `rock_moss_set_02` | ph | 7 mossy rocks 1-2.5 m | 2k | 3.58 | 9 | 2.51 |
| 13 | `tree_small_02` | ph | Broadleaf twig sprays for procedural trees | 2k | 3.99 | 10 | 2.50 |
| 14 | `Foliage003` | acg | Grass seed panicles: tint pink or gold for tall grass | 1K-JPG | 3.21 | 8 | 2.49 |
| 15 | `fern_02` | ph | Ferns | 2k | 3.62 | 9 | 2.48 |
| 16 | `snow_02` | ph | High peaks snow | 1k | 1.64 | 4 | 2.44 |
| 17 | `ganges_river_pebbles` | ph | River and lake bed, shore pebbles | 1k | 3.30 | 8 | 2.43 |
| 18 | `rocky_trail` | ph | Main walking path | 1k | 3.98 | 9 | 2.26 |
| 19 | `weathered_brown_planks` | ph | Dock, benches, mine timber, cabin | 2k | 3.14 | 7 | 2.23 |
| 20 | `pine_bark` | ph | Pine trunk bark | 1k | 3.25 | 7 | 2.15 |
| 21 | `mossy_rock` | ph | Lichen/moss rock, boulder detail | 1k | 3.26 | 7 | 2.15 |
| 22 | `stone_brick_wall_001` | ph | Ruined tower and stair masonry | 2k | 3.40 | 7 | 2.06 |
| 23 | `grassy_cobblestone` | ph | Flagstones, stepping stones | 1k | 3.00 | 6 | 2.00 |
| 24 | `periwinkle_plant` | ph | Pink/violet flowering plant | 1k | 3.01 | 6 | 1.99 |
| 25 | `grass_medium_01` | ph | 17 photo-scanned grass clumps | 1k | 4.14 | 8 | 1.93 |
| 26 | `bark_willow_02` | ph | Willow, oak and giant-tree bark | 1k | 3.85 | 7 | 1.82 |
| 27 | `FlowerSet001` | acg | Six daisy heads for meadow flower cards | 1K-JPG | 3.53 | 6 | 1.70 |
| 28 | `LeafSet024` | acg | Nine serrated leaves: birch/hazel canopy cards and falling leaves | 1K-JPG | 4.74 | 8 | 1.69 |
| 29 | `forest_leaves_02` | ph | Forest floor: moss, leaves, twigs | 2k | 5.39 | 9 | 1.67 |
| 30 | `forrest_ground_03` | ph | Pine-needle soil | 1k | 3.01 | 5 | 1.66 |
| 31 | `withered_grass` | ph | Dry golden hill floor | 1k | 4.43 | 7 | 1.58 |
| 32 | `gravel_floor` | ph | Garden gravel path | 1k | 4.56 | 6 | 1.32 |
| 33 | `tree_stump_01` | ph | Mossy tree stump | 1k | 3.94 | 5 | 1.27 |
| 34 | `dry_branches_medium_01` | ph | Fallen branches | 1k | 3.25 | 4 | 1.23 |
| 35 | `rock_face_03` | ph | Cliff and boulder close-up rock | 1k/2k | 9.35 | 9 | 0.96 |
| 36 | `picke_dirty_01` | ph | Pickaxe in the mine | 1k | 2.24 | 2 | 0.89 |
| 37 | `wooden_bucket_01` | ph | Bucket: well, mine, cabin | 1k | 2.33 | 2 | 0.86 |

If you have to cut below lean, drop from the bottom but keep `rock_face_03`, `forest_leaves_02` and `rocky_trail`: they fill the most screen area.

### Rich additions

| # | Asset | Src | Use | Res | MB | Impact | Impact/MB |
|---|---|---|---|---|---|---|---|
| 1 | `wooden_table_02` | ph | Cabin table | 1k | 0.49 | 2 | 4.12 |
| 2 | `kloofendal_misty_morning_puresky` | ph | White fog IBL | 1k | 0.70 | 2 | 2.85 |
| 3 | `shrub_02` | ph | Four slender-leaf bushes | 1k | 2.06 | 5 | 2.43 |
| 4 | `grass_medium_02` | ph | Tall mixed dry grass tufts | 2k | 2.53 | 6 | 2.37 |
| 5 | `wooden_stool_01` | ph | Cabin stool | 1k | 0.96 | 2 | 2.08 |
| 6 | `shrub_04` | ph | Small leafy shrub | 1k | 1.95 | 4 | 2.05 |
| 7 | `dark_rock_02` | ph | Mine shaft walls | 1k | 2.49 | 5 | 2.01 |
| 8 | `grass_bermuda_01` | ph | Low creeping grass tufts | 1k | 1.51 | 3 | 1.99 |
| 9 | `rocky_terrain_02` | ph | Far meadow macro variation (90 m tile) | 1k | 2.60 | 5 | 1.92 |
| 10 | `bark_brown_02` | ph | Mossy furrowed bark for old trees | 1k | 2.08 | 4 | 1.92 |
| 11 | `nettle_plant` | ph | Tall leafy undergrowth | 1k | 2.67 | 5 | 1.87 |
| 12 | `weed_plant_02` | ph | Broadleaf groundcover | 1k | 2.23 | 4 | 1.79 |
| 13 | `flower_ursinia` | ph | Orange daisies | 1k | 2.24 | 4 | 1.78 |
| 14 | `mossy_cobblestone` | ph | Old road of the lost civilisation | 1k | 3.16 | 5 | 1.58 |
| 15 | `stone_fire_pit` | ph | Fire pit clearing | 1k | 2.54 | 4 | 1.58 |
| 16 | `evening_road_01_puresky` | ph | Golden hour IBL | 1k | 1.31 | 2 | 1.53 |
| 17 | `citrus_orchard_road_puresky` | ph | Pink cloud sunrise IBL | 1k | 1.32 | 2 | 1.52 |
| 18 | `rock_boulder_dry` | ph | Pale rock; also giant-bone material | 1k | 2.69 | 4 | 1.49 |
| 19 | `mossy_stone_wall` | ph | Mossy ruin masonry | 1k | 3.39 | 5 | 1.47 |
| 20 | `kloofendal_48d_partly_cloudy_puresky` | ph | Midday blue sky IBL and cloud reference | 1k | 1.44 | 2 | 1.39 |
| 21 | `jacaranda_tree` | ph | Feathery fronds: lilac accent tree | 2k | 5.02 | 7 | 1.39 |
| 22 | `old_stone_wall` | ph | Rubble masonry, cabin plinth, field walls | 1k | 2.91 | 4 | 1.38 |
| 23 | `wooden_lantern_01` | ph | Wooden candle lantern for garden path | 1k | 3.77 | 5 | 1.33 |
| 24 | `mud_forest` | ph | Wet bank, damp soil | 1k | 3.78 | 5 | 1.32 |
| 25 | `leaves_forest_ground` | ph | Autumn leaf litter | 1k | 4.04 | 5 | 1.24 |
| 26 | `dandelion_01` | ph | Dandelions | 1k | 3.23 | 4 | 1.24 |
| 27 | `large_castle_door` | ph | Tower door, half buried | 1k | 3.27 | 4 | 1.22 |
| 28 | `dead_tree_trunk_02` | ph | Fallen log 4 m | 1k | 4.91 | 6 | 1.22 |
| 29 | `sand_03` | ph | Lake silt and sand bars | 1k | 2.47 | 3 | 1.22 |
| 30 | `reed_roof_04` | ph | Thatched roof for hill cabin | 1k | 2.48 | 3 | 1.21 |
| 31 | `misty_pines` | ph | Fog forest: grading and ambient reference | 1k | 1.80 | 2 | 1.11 |
| 32 | `namaqualand_boulders_01` | ph | Two smooth rounded garden boulders | 1k | 3.64 | 4 | 1.10 |
| 33 | `LeafSet019` | acg | Three dense spruce sprays: hero conifers | 1K-JPG | 5.54 | 6 | 1.08 |
| 34 | `LeafSet027` | acg | Autumn maple: accent trees, falling leaves | 1K-JPG | 4.69 | 5 | 1.07 |
| 35 | `namaqualand_boulder_05` | ph | Flat pale boulder, sit-on rock | 1k | 4.70 | 5 | 1.06 |
| 36 | `Foliage006` | acg | Grass blades with seed heads | 2K-JPG | 4.83 | 5 | 1.04 |
| 37 | `LeafSet017` | acg | Ivy leaves for ruins | 1K-JPG | 3.91 | 4 | 1.02 |
| 38 | `rusty_metal_04` | ph | Mine cart, rails, hinges | 1k | 2.99 | 3 | 1.00 |
| 39 | `brown_mud_leaves_01` | ph | Mossy mud with leaves, forest variation | 1k | 4.23 | 4 | 0.95 |
| 40 | `barrel_stove` | ph | Cabin stove | 1k | 2.15 | 2 | 0.93 |
| 41 | `wooden_crate_02` | ph | Old crate | 1k | 2.24 | 2 | 0.89 |
| 42 | `rock_moss_set_01` | ph | Mossy boulders 4K textures | 4k | 6.73 | 6 | 0.89 |
| 43 | `aerial_rocks_02` | ph | Distant cliff macro layer (2K upgrade) | 2k | 7.21 | 6 | 0.83 |
| 44 | `ladder_sectioned_01` | ph | Mine ladder | 1k | 2.57 | 2 | 0.78 |
| 45 | `rock_moss_set_02` | ph | Mossy rocks 4K textures | 4k | 8.17 | 6 | 0.73 |
| 46 | `celandine_01` | ph | Yellow flowers 2K textures | 2k | 4.46 | 3 | 0.67 |
| 47 | `bark_willow_02` | ph | Willow and giant-tree bark (2K upgrade) | 2k | 9.23 | 6 | 0.65 |
| 48 | `pine_bark` | ph | Pine bark (2K upgrade) | 2k | 7.80 | 5 | 0.64 |
| 49 | `ganges_river_pebbles` | ph | River and lake bed (2K upgrade) | 2k | 7.88 | 5 | 0.63 |
| 50 | `rock_face_02` | ph | 5 m pale mossy outcrop | 2k | 11.10 | 7 | 0.63 |
| 51 | `rocky_trail` | ph | Main walking path (2K upgrade) | 2k | 9.73 | 6 | 0.62 |
| 52 | `namaqualand_cliff_02` | ph | 20 m x 7 m cliff section | 2k | 15.52 | 8 | 0.52 |
| 53 | `grassy_cobblestone` | ph | Flagstones (2K upgrade) | 2k | 6.96 | 3 | 0.43 |
| 54 | `grass_medium_01` | ph | Grass clumps 2K textures | 2k | 9.81 | 4 | 0.41 |

### Which assets serve which reference image

| Ref | Assets |
|---|---|
| 1, 5 bench on hill, willow | `withered_grass`, `forrest_ground_01`, `Foliage003`, `grass_medium_01`, `LeafSet013` + `bark_willow_02` for the willow, `weathered_brown_planks` for a procedural bench |
| 2 ridge above clouds | `aerial_rocks_02` macro + `rock_face_03` detail, `snow_02` |
| 3 yellow field, lilac dusk | `celandine_01`, `flower_empodium`, `qwantani_dusk_2_puresky` for grading |
| 4 golden hillside | `withered_grass`, `grass_medium_01` `dry_diff`, `grass_medium_02` |
| 6 misty forest, pink grass | `Foliage003` tinted (0.85, 0.45, 0.50), `fern_02`, `forest_leaves_02`, `tree_small_02` sprays |
| 8 foggy lily garden | procedural lilies, `periwinkle_plant` as filler |
| 9, 10 rock garden, gravel, stepping stones | `gravel_floor`, `grassy_cobblestone`, `namaqualand_boulders_01`, `namaqualand_boulder_05`, `stone_fire_pit`, `wooden_lantern_01`, pine from `fir_sapling_medium` |
| 11 lake, dock, birches | `ganges_river_pebbles`, `weathered_brown_planks`, `LeafSet024`, procedural birch bark, `FlowerSet001` |
| 12 dark lily pond | `mossy_rock`, `rock_moss_set_01/02`, procedural pads |

## 3. Per-asset facts the builder needs

### Tile sizes (metres per repeat) [V, API `dimensions`]

forest_leaves_02 3.0, rocky_trail 2.0, ganges_river_pebbles 2.16, rock_face_03 2.7, **aerial_rocks_02 50**, forrest_ground_01 2.0, withered_grass 2.0, forrest_ground_03 2.0, gravel_floor 2.25, mossy_rock 3.0, grassy_cobblestone 2.0, snow_02 2.0, weathered_brown_planks 1.8, stone_brick_wall_001 2.5, pine_bark 2.0, bark_willow_02 2.15, mud_forest 2.35, brown_mud_leaves_01 1.3, leaves_forest_ground 1.26, sand_03 2.0, old_stone_wall 2.0, mossy_stone_wall 2.0, mossy_cobblestone 2.0, bark_brown_02 1.0, dark_rock_02 2.0, rock_boulder_dry 1.8, reed_roof_04 2.5, rusty_metal_04 2.0, **rocky_terrain_02 90**.

`aerial_rocks_02` at 50 m and `rocky_terrain_02` at 90 m are the anti-tiling tools. Sample them as a macro layer over the 2-3 m detail layer. They cost 2.3 and 2.6 MB and fix the repeated-tile look on mountains and far meadows.

### Atlas contents [V, seen in site previews]

| Atlas | Content | Best use |
|---|---|---|
| `tree_small_02` leaves | vertical sprays of oval green leaves | canopy cards 0.35-0.6 m, all broadleaf trees |
| `fir_sapling_medium` twigs | five fir sprays plus bare twigs | conifer cards 0.4-0.8 m |
| `LeafSet024` | 9 serrated leaves, 3x3 | birch canopy (composite 12-20 leaves on a drooping twig into a new card), falling leaves |
| `LeafSet013` | 6 narrow leaves | willow strands: 1.5-3 m hanging strips, leaves every 3 cm |
| `LeafSet019` | 3 dense spruce branches | close-up hero conifers |
| `Foliage003` | 4 seed panicles | tall grass heads, tinted per biome |
| `Foliage006` | blades plus seed heads | mid-distance grass cards |
| `FlowerSet001` | 6 daisy heads | 2-triangle heads on procedural stems |
| `jacaranda_tree` leaves | 3 feathery fronds | lilac accent tree: hue-shift frond tips |
| `LeafSet017` / `LeafSet027` | ivy / autumn maple | ruins / drifting leaves |

### Mesh facts [V, from the glTF JSON]

- Tris as downloaded, with target LOD0 / LOD1 / LOD2: `rock_moss_set_01` 6 rocks, 63k total: 5k / 1.2k / 300 each. `rock_moss_set_02` 7 rocks, 58k total: 4k / 1k / 250 each. `tree_stump_01` 41k: 8k / 2k / 400. `dead_tree_trunk_02` 83k: 10k / 2.5k / 500. `namaqualand_cliff_02` 194k: 50k / 12k / 2.5k. `rock_face_02` 30k: 15k / 4k / 800. `namaqualand_boulder_05` 90k: 8k / 2k / 400. `Lantern_01` 34k: 6k / 1k.
- Clump variants in one file, each its own node: `grass_medium_01` 17 (28 to 6,422 tris), `celandine_01` 5 (442 to 4,301), `fern_02` 4 (784 to 2,384), `flower_empodium` 5 (244 to 933), `shrub_sorrel_01` 11, `moss_01` 12 (6 to 24 tris), `periwinkle_plant` 6, `dandelion_01` 5 (two are 23k tris: skip those two).
- For mass scatter use only the variants under about 1,000 tris. Keep the dense ones for hero spots within 6 m.
- The API flag `lods: true` covers grass_medium_01, moss_01, fir/pine/broadleaf trees, namaqualand rocks and others, but the glTF holds **LOD0 only**. The extra LODs are presumably in the `.blend` [I]. Make your own LODs with meshoptimizer.
- No glTF here has a `TANGENT` attribute. three derives the frame in the shader, which is fine.

### Verified alpha pitfalls

- `alphaMode` in these files is inconsistent: `fern_02` is MASK, `grass_medium_01` is BLEND, `grass_bermuda_01` is OPAQUE. Ignore it. Force one foliage material: `alphaTest` 0.5 (or alpha-to-coverage or hashed alpha with TAA), `transparent = false`, `DoubleSide`.
- The mask key is `Alpha` for most models, `opacity` for `periwinkle_plant`, `leaves_alpha` / `twigs_alpha` for trees.
- Several atlases (`tree_small_02`, `jacaranda_tree`, `fir_sapling_medium`, all grasses) have a **black background** right up to the leaf edge. Without colour bleeding every mip gets dark outlines. `fern_02` and the shrubs are already bled. Use `bleed()` in section 5.

## 4. Formats on this machine

Live adapter query on this Mac (Apple M4, 10-core GPU, Chromium 156 pane; installed Chrome is 159.0.8154.113) [V]: vendor `apple`, architecture `metal-3`, features include `texture-compression-astc`, `texture-compression-bc`, `texture-compression-etc2`, `texture-compression-unaligned`, `shader-f16`, `subgroups`, `timestamp-query`, `float32-filterable`; `maxTextureArrayLayers` 2048, `maxSampledTexturesPerShaderStage` 48, `maxTextureDimension2D` 16384.

GPU bytes for one texture with a full mip chain, exact block maths, MB = 10^6:

| Base size | RGBA8 (WebP/AVIF/JPG path) | ASTC 4x4 or BC7 | ASTC 6x6 | ASTC 8x8 |
|---|---|---|---|---|
| 1020 / 1024 | 5.59 | 1.40 | 0.62 (1020) | 0.35 |
| 1536 | 12.58 | 3.15 | 1.40 | 0.79 |
| 1920 | 19.66 | 4.92 | 2.18 | 1.23 |
| 2048 | 22.37 | 5.59 | invalid | 1.40 |
| 3072 | 50.33 | 12.58 | 5.59 | 3.15 |

`createTexture` results [V]: `astc-6x6` at 2048 fails with "not a multiple of the block width (6)"; at 1536 it works, also with 16 layers; `astc-5x5` at 2048 fails; `astc-4x4`, `astc-8x8`, `bc7` at 2048 work. The `texture-compression-unaligned` feature lifts the limit, but three 0.188 does not request it (`GPUFeatureName` in `WebGPUConstants.js`), so resize instead.

| Route | Download | GPU | Verdict |
|---|---|---|---|
| **KTX2, native ASTC + zstd** | about 85-95% of the ASTC size [I] | smallest | **Use.** No transcode, only a zstd decode. |
| KTX2 UASTC + RDO + zstd | roughly 0.5-0.8 byte/px [I] | 8 bpp ASTC 4x4 | Only if other GPUs must be supported |
| KTX2 ETC1S | smallest | ETC2, 4-8 bpp | Bad for normals and leaf edges |
| WebP lossy | small | RGBA8, 4-9x more | Always 4:2:0 chroma, which damages normal maps. Fine for UI and icons |
| AVIF | smallest at equal quality | RGBA8, 4-9x more | Slow decode |

Three.js loader behaviour [V, `examples/jsm/loaders/KTX2Loader.js` r188]:

- Call `await renderer.init()` before `ktx2.detectSupport(renderer)`; `hasFeature()` throws otherwise.
- A KTX2 with a real `vkFormat` skips Basis entirely (`createRawTexture`). Supported ASTC sizes there are **4x4 and 6x6 only** (`FORMAT_MAP`). 8x8 would throw, so do not use it.
- The raw path decodes zstd on the **main thread**. Load behind the title screen, a few files per frame.
- The raw path **ignores layerCount**: an array KTX2 comes back as a plain `CompressedTexture`. Ship 2D files and build the array yourself with `toArrayTexture()` below.
- UASTC goes to ASTC 4x4 here; ETC1S goes to ETC2, because WebGPU has no `etc1` feature.
- Compressed textures cannot generate mips at runtime. Mips must be in the file.

### Packing

| Texture | Channels | Format | Size |
|---|---|---|---|
| Surface A | sRGB albedo, height in A | ASTC 6x6 sRGB | 1020 / 1920 |
| Surface B | normal X, normal Y, roughness, AO (linear) | ASTC 4x4 | 1024 / 1920 |
| Foliage A | sRGB albedo, alpha mask | ASTC 4x4 sRGB | 1024 / 1920 |
| Foliage B, prop B | same as Surface B | ASTC 6x6 | 1020 / 1920 |
| Prop A | sRGB albedo | ASTC 6x6 sRGB | 1020 / 1920 / 3072 |

Poly Haven `arm` is R = AO, G = roughness, B = metal. Metal is zero for everything natural, so take R and G and drop B. Only `rusty_metal_04` and `Lantern_01` need metal: use a constant. Two textures per material keeps a 4-layer terrain blend at 8 fetches. Put height in A of the albedo for height-blended transitions between layers:

```
w_i = weight_i + height_i;  m = max(w_i) - 0.2;  b_i = max(w_i - m, 0);  color = sum(c_i*b_i) / sum(b_i)
```

All layers of one array must share size and format. Use two arrays: 2K layers (1920) and 1K layers (1020 / 1024).

### Normal direction, easy to get wrong [V]

Files are `nor_gl` (green points to the top of the image). KTX2 and glTF textures are not flipped, so image-up is **-V**. GLTFLoader compensates with `normalScale.y *= -1`. If you replace its materials or write your own TSL triplanar or `worldPosition.xz` mapping, you must negate green yourself. Test with a pebble texture and a low sun: bumps must be lit on the sun side.

## 5. Pipeline

Already on this Mac [V]: node 26, cwebp, ffmpeg, sips, Blender 5.1. Not installed: ktx, basisu, gltfpack. Installing tools and fetching the manifest are downloads, so clear them with the user first. Suggested tools:

- KTX-Software 4.4.2, `KTX-Software-4.4.2-Darwin-arm64.pkg`, 6.8 MB (`ktx create`). `pkgutil --expand-full` unpacks it without admin rights [I].
- `npm i -D sharp@0.35.6 gltfpack@1.3.0`. The npm gltfpack is enough because textures are handled separately.

### 5.1 Fetch with checksum

```js
// tools/fetch-assets.mjs   node tools/fetch-assets.mjs lean|rich
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
const tiers = process.argv[2] === 'rich' ? ['lean', 'rich'] : ['lean'];
const all = JSON.parse(await readFile('docs/research/08-assets.json', 'utf8')).filter(e => tiers.includes(e.tier));
const queue = [...all];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let e; (e = queue.shift());) {
    const isZip = e.format.startsWith('zip');
    const file = path.join('assets-src', isZip ? `${e.dest}${e.asset}_${e.resolution}.zip` : e.dest);
    if ((await stat(file).catch(() => null))?.size === e.bytes) continue;
    const r = await fetch(e.url, { headers: { 'User-Agent': 'walking-sim-asset-fetch/1.0' } });
    if (!r.ok) throw new Error(`${r.status} ${e.url}`);
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length !== e.bytes) throw new Error(`size mismatch ${e.id}`);
    if (e.md5 && createHash('md5').update(b).digest('hex') !== e.md5) throw new Error(`md5 mismatch ${e.id}`);
    await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, b);
  }
}));
```

Not run by me, because downloads were out of scope. ambientCG zips should hold `{id}_{res}_Color.jpg`, `_NormalGL.jpg`, `_Opacity.jpg`, `_Roughness.jpg`, `_Displacement.jpg` and an unwanted `_NormalDX.jpg` [I: names; V: the map list via API v3].

### 5.2 Mip chains (tested on synthetic data with node 26)

Do not use the encoder's built-in mips. Custom chains fix three visible problems: specular sparkle, vanishing leaves, dark leaf outlines.

```js
// pure functions on RGBA8 buffers (Uint8Array, w*h*4). No deps.
const S2L = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const L2S = x => Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055));
const clamp8 = x => Math.max(0, Math.min(255, Math.round(x)));

// box-average footprint of texel (x,y) of a dw*dh level inside base sw*sh
function* footprint(x, y, dw, dh, sw, sh) {
  const x0 = Math.floor(x * sw / dw), x1 = Math.max(x0 + 1, Math.floor((x + 1) * sw / dw));
  const y0 = Math.floor(y * sh / dh), y1 = Math.max(y0 + 1, Math.floor((y + 1) * sh / dh));
  for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) yield (j * sw + i) * 4;
}
const levels = (w, h) => 1 + Math.floor(Math.log2(Math.max(w, h)));

// A map: sRGB albedo + linear height or alpha. weightByAlpha=true for foliage.
export function mipsAlbedo(src, w, h, weightByAlpha = false) {
  const out = [{ w, h, data: src }];
  for (let l = 1; l < levels(w, h); l++) {
    const p = out[l - 1], dw = Math.max(1, w >> l), dh = Math.max(1, h >> l), d = new Uint8Array(dw * dh * 4);
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
      let r = 0, g = 0, b = 0, a = 0, W = 0, n = 0;
      for (const o of footprint(x, y, dw, dh, p.w, p.h)) {
        const q = weightByAlpha ? p.data[o + 3] + 1e-3 : 1;
        r += S2L[p.data[o]] * q; g += S2L[p.data[o + 1]] * q; b += S2L[p.data[o + 2]] * q; a += p.data[o + 3]; W += q; n++;
      }
      const o = (y * dw + x) * 4;
      d[o] = L2S(r / W); d[o + 1] = L2S(g / W); d[o + 2] = L2S(b / W); d[o + 3] = clamp8(a / n);
    }
    out.push({ w: dw, h: dh, data: d });
  }
  return out;
}

// B map: R,G = normal xy, B = perceptual roughness, A = AO. Always averages from the base level
// so the shortened mean normal turns into extra roughness (kills specular sparkle while walking).
export function mipsNRA(src, w, h) {
  const out = [{ w, h, data: src }];
  for (let l = 1; l < levels(w, h); l++) {
    const dw = Math.max(1, w >> l), dh = Math.max(1, h >> l), d = new Uint8Array(dw * dh * 4);
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
      let X = 0, Y = 0, Z = 0, a2 = 0, ao = 0, n = 0;
      for (const o of footprint(x, y, dw, dh, w, h)) {
        const nx = src[o] / 127.5 - 1, ny = src[o + 1] / 127.5 - 1;
        X += nx; Y += ny; Z += Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        const al = (src[o + 2] / 255) ** 2; a2 += al * al; ao += src[o + 3]; n++;
      }
      X /= n; Y /= n; Z /= n; a2 /= n;
      const r = Math.min(0.99999, Math.hypot(X, Y, Z)), kappa = (3 * r - r ** 3) / (1 - r * r);
      const alpha = Math.sqrt(Math.min(1, a2 + 1 / kappa)), o = (y * dw + x) * 4;
      d[o] = clamp8((X / r + 1) * 127.5); d[o + 1] = clamp8((Y / r + 1) * 127.5);
      d[o + 2] = clamp8(Math.sqrt(alpha) * 255); d[o + 3] = clamp8(ao / n);
    }
    out.push({ w: dw, h: dh, data: d });
  }
  return out;
}

// keep the alpha-tested area constant over the mip chain (leaves do not vanish at distance)
export function preserveCoverage(mips, cutoff = 0.5) {
  const cov = (d, s) => { let c = 0; for (let i = 3; i < d.length; i += 4) if (d[i] * s > cutoff * 255) c++; return c / (d.length / 4); };
  const target = cov(mips[0].data, 1);
  for (const m of mips.slice(1)) {
    let lo = 0, hi = 8; for (let k = 0; k < 14; k++) { const s = (lo + hi) / 2; cov(m.data, s) < target ? lo = s : hi = s; }
    for (let i = 3; i < m.data.length; i += 4) m.data[i] = clamp8(m.data[i] * hi);
  }
  return mips;
}

// fill RGB of transparent texels from the first coarser level that has opaque neighbours (removes black fringes)
export function bleed(src, w, h, threshold = 128) {
  const pyr = [{ w, h, c: new Float32Array(w * h * 4) }];
  for (let i = 0; i < w * h; i++) if (src[i * 4 + 3] >= threshold) { for (let k = 0; k < 3; k++) pyr[0].c[i * 4 + k] = src[i * 4 + k]; pyr[0].c[i * 4 + 3] = 1; }
  while (pyr.at(-1).w > 1 || pyr.at(-1).h > 1) {
    const p = pyr.at(-1), dw = Math.max(1, p.w >> 1), dh = Math.max(1, p.h >> 1), c = new Float32Array(dw * dh * 4);
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) for (const o of footprint(x, y, dw, dh, p.w, p.h)) for (let k = 0; k < 4; k++) c[(y * dw + x) * 4 + k] += p.c[o + k];
    pyr.push({ w: dw, h: dh, c });
  }
  const out = Uint8Array.from(src);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4; if (src[o + 3] >= threshold) continue;
    for (let l = 1; l < pyr.length; l++) {
      const p = pyr[l], q = (Math.min(p.h - 1, Math.floor(y * p.h / h)) * p.w + Math.min(p.w - 1, Math.floor(x * p.w / w))) * 4;
      if (p.c[q + 3] > 0) { for (let k = 0; k < 3; k++) out[o + k] = clamp8(p.c[q + k] / p.c[q + 3]); break; }
    }
  }
  return out;
}
```

Test results: a transparent black texel took the leaf colour (60,140,40); alpha coverage of 0.178 fell to 0 by mip 4 without the fix and stayed at 0.18-0.22 with it; a noisy normal map raised roughness from 100 to about 130 while a flat one stayed at 100. The roughness step is the vMF method (`alpha'^2 = alpha^2 + 1/kappa`).

Write each level to PNG with `sharp(Buffer.from(m.data), { raw: { width: m.w, height: m.h, channels: 4 } }).png()`. `ktx create` reads PNG and EXR, not JPG [V].

### 5.3 Encode [V: option names from the ktx source; commands not run]

```bash
# Surface A, 1920 base = 11 levels (1920,960,480,240,120,60,30,15,7,3,1)
ktx create --format ASTC_6x6_SRGB_BLOCK  --levels 11 --assign-primaries bt709 --astc-quality thorough --zstd 18 a_{0..10}.png rock_a.ktx2
# Surface B: linear data, so UNORM and no primaries
ktx create --format ASTC_4x4_UNORM_BLOCK --levels 11 --assign-tf linear --assign-primaries none --astc-quality thorough --zstd 18 b_{0..10}.png rock_b.ktx2
```

With `--assign-primaries none` three reports `NoColorSpace`; with bt709 + sRGB it reports `SRGBColorSpace` [V]. If you ever do use `--generate-mipmap`, add `--mipmap-wrap wrap`: the default is clamp and leaves seams on tiling textures.

### 5.4 Runtime

```js
import { CompressedArrayTexture, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter } from 'three/webgpu';
import { texture } from 'three/tsl';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
await renderer.init();
const ktx2 = new KTX2Loader().detectSupport(renderer);   // one instance for the whole app

export function toArrayTexture(list) {                    // tested against three 0.188
  const a = list[0];
  for (const t of list) if (t.format !== a.format || t.image.width !== a.image.width || t.mipmaps.length !== a.mipmaps.length) throw new Error('array layers must match');
  const mips = a.mipmaps.map((m, i) => {
    const n = m.data.byteLength, d = new Uint8Array(n * list.length);
    list.forEach((t, l) => d.set(t.mipmaps[i].data, n * l));
    return { data: d, width: m.width, height: m.height };
  });
  const out = new CompressedArrayTexture(mips, a.image.width, a.image.height, list.length, a.format, a.type);
  out.colorSpace = a.colorSpace; out.wrapS = out.wrapT = RepeatWrapping;
  out.minFilter = LinearMipmapLinearFilter; out.magFilter = LinearFilter; out.anisotropy = 8; out.needsUpdate = true;
  return out;
}
const groundA = toArrayTexture(await Promise.all(names.map(n => ktx2.loadAsync(`/tex/${n}_a.ktx2`))));
const albedoHeight = texture(groundA, uv).depth(layerIndex);   // TextureNode.depth() selects the layer
```

### 5.5 Meshes

```bash
npx gltfpack -i rock_moss_set_01_2k.gltf -o rocks_lod0.glb -cc -kn -vpf -tr -si 0.50 -se 0.005
npx gltfpack -i rock_moss_set_01_2k.gltf -o rocks_lod1.glb -cc -kn -vpf -tr -si 0.12 -se 0.02
npx gltfpack -i rock_moss_set_01_2k.gltf -o rocks_lod2.glb -cc -kn -vpf -tr -si 0.03 -se 0.06 -sa
```

- `-kn` keeps variant names. `-tr` keeps textures out of the glb. `-vpf` keeps float positions, so extracted geometries work directly in `InstancedMesh`; without it gltfpack adds a dequantisation transform on the node that you must bake in [V: gltfpack README and source].
- Loader: `new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)` from `three/addons/libs/meshopt_decoder.module.js`. r188 reads both `EXT_meshopt_compression` and `KHR_meshopt_compression` [V].
- Never simplify alpha cards. The simplifier collapses quads and leaves lose their shape. Drop whole variants or whole cards instead.
- Expect `-cc` to cut raw buffers by about 70-80% [I]. Lean raw buffers are 9 MB, so geometry is not the problem; textures are.
- three 0.188 also ships `utils/ImpostorAtlas.js` with `objects/Impostor.js` (experimental): bakes albedo + normal views at runtime, 8 azimuths by 3 elevations by default, with edge fill and mips [V]. Use it for trees beyond about 120 m rather than writing an impostor baker.

### 5.6 Optional: real scanned trees via Blender

The `bake` tier lists 1K `.blend` files flagged `lods: true`: `fir_sapling_medium` (41.8 MB, three firs 5-9 m), `tree_small_02` (63.8 MB), `island_tree_02` (38.8 MB, gnarled). Open with Blender 5.1 headless, export the lowest usable LOD as glb, delete the source. Do this only if procedural trees look weak: the glTFs are LOD0 only (`fir_tree_01` is 7.0 M tris and a 478 MB buffer).

## 6. Generate these instead of downloading

| Thing | Why | Recipe |
|---|---|---|
| Near grass | Clump meshes cost 300-6,000 tris each | Instanced 5-9 vertex blades; colour from the ground albedo; scanned clumps only as accents |
| Tree skeletons | Scans are 1-17 M tris | three 0.188 `generators/TreeGenerator.js` builds branches [V]. It outputs position + normal only, **no UVs**, so bark needs triplanar or cylindrical mapping (or patch in UVs). Add leaf cards at twig ends, normals bent toward the crown centre |
| **Birch bark** | No birch scan at either source | Base (0.80, 0.78, 0.72). Dark lenticels (0.10, 0.09, 0.08): horizontal dashes 2-6 cm wide, 2-4 mm tall, about 120 per m2. Black chevrons 10-25 cm under branch joints. Below 1 m blend to `bark_willow_02`. Roughness 0.55 white, 0.9 dark |
| Lily pads, lilies, reeds | None available | Pad: 24-segment disc, 20 degree notch, radius 0.12-0.35 m, rim lifted 1-2 cm, radial veins in the normal. Lily: 3 rings of 8 petals, white to pink |
| Willow strands | Only loose leaves available | Hanging ribbon cards, 1.5-3 m, composited from `LeafSet013` |
| Bench, dock, signposts | Scanned benches do not match the references | Bevelled boxes (3-5 mm bevel) with `weathered_brown_planks`, random UV offset per plank |
| Stepping stones | - | 8-14 sided slabs, 4-7 cm thick, bevelled, `grassy_cobblestone` or `rock_boulder_dry` |
| Mine cart, rails, supports | None available | Boxes and cylinders with `rusty_metal_04` and the planks |
| Runes | Must be original | SDF glyphs from strokes on a 3x5 grid, carved through the normal, faint emissive. Abstract marks only: no real script, no religious symbols |
| Giant skeleton | None available | Tapered curved tubes with `rock_boulder_dry` tinted (0.86, 0.82, 0.72), half buried, moss on upward faces |
| Snow, wetness, moss cover | Cheaper as a blend | Up-facing mask times noise. Wet: albedo x 0.55, roughness 0.15-0.3 |
| Terrain, sky, clouds, fog, water, dust, pollen, fireflies, butterflies | Must react to biome and time | Shader work. HDRIs are for colour reference and optional low-weight IBL only |

## 7. Risks

1. **Alpha maps missing from foliage glTFs.** First load looks like green rectangles. Pack alpha before anything else.
2. **ASTC 6x6 at 2048** is a hard validation error. Assert `size % 6 === 0` in the build script.
3. **ASTC-only build**: works on this Mac. Another GPU without ASTC gets no textures, so check `renderer.hasFeature('texture-compression-astc')` and show a clear message, or build a UASTC set.
4. **Colour mismatch between scans.** Albedo varies widely: `mud_forest` and `dark_rock_02` are very dark, `withered_grass` very pale. Normalise each layer to a target mean luminance at build time (0.10-0.18 for soil and rock, 0.12-0.20 for grass), then tint per biome.
5. **African species.** Many Poly Haven plants come from South Africa. The selection avoids obvious succulents and quiver trees so the world reads as temperate.
6. **Visible repeats** on 2 m tiles. Budget for macro variation and stochastic or two-scale sampling from the start.
7. **URLs may change.** Commit the converted output or keep a copy of `assets-src`; do not refetch at build time.

## 8. Not verified

No asset was opened: choices are based on site previews, descriptions and glTF JSON. ASTC visual quality, zstd ratios and encode times are estimates. The fetch script and the `ktx` and `gltfpack` commands were not executed. Tree LODs inside `.blend` files are assumed from the API flag.

## Sources

- https://api.polyhaven.com/assets?t=textures (also models, hdris) and https://api.polyhaven.com/files/{id}
- https://polyhaven.com/license, https://polyhaven.com/our-api, https://raw.githubusercontent.com/Poly-Haven/Public-API/master/ToS.md
- https://ambientcg.com/api/v2/full_json, https://ambientcg.com/api/v3/assets, https://docs.ambientcg.com/license/
- https://raw.githubusercontent.com/KhronosGroup/KTX-Software/main/tools/ktx/command_create.cpp and encode_utils_astc.h
- https://raw.githubusercontent.com/zeux/meshoptimizer/master/gltf/README.md and gltfpack.cpp
- https://raw.githubusercontent.com/BinomialLLC/basis_universal/master/README.md
- https://developer.chrome.com/blog/new-in-webgpu-139
- three 0.188 source: examples/jsm/loaders/KTX2Loader.js, GLTFLoader.js, generators/TreeGenerator.js, utils/ImpostorAtlas.js, src/renderers/webgpu/WebGPUBackend.js, utils/WebGPUConstants.js, utils/WebGPUTextureUtils.js

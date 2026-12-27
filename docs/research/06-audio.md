# 06 Audio: nature-only sound engine (Web Audio, fully procedural)

Date 2026-12-26. Machine used for every measurement: the target itself (Apple M4, 10 cores, 16 GB). Browser measurements were made in the desktop app's Chromium 156.0.8078 (not Chrome 159, which was not driven); DSP measurements in Node 26. Tags: **[M]** measured here, **[S]** read in source or a cited page, **[I]** inferred or designed, not verified. **Nobody has listened to any of this yet.** The synthesis was checked by spectrum, level, spectrogram and loop-seam only. Section 10 says how to deal with that.

## 0. Decisions

1. **100% synthesised, zero audio assets.** A Worker bakes seamless loops, impulse responses and footsteps at load (about 3 s of one worker core, 61 MB of Float32) **[M]**. Songs and calls are generated on demand by the same worker in 1 to 60 ms each, so no phrase ever repeats **[M]**.
2. **No AudioWorklet in v1.** Baked loops plus native nodes give the same result with fewer failure modes. A worklet is only worth adding for continuously morphing water.
3. **Do not use `THREE.AudioListener` or `THREE.PositionalAudio`.** r188 ramps 9 a-rate listener params every frame, which pushes every panner into the sample-accurate path: 6.4 to 7.0% of a core for 16 panners versus 0.5% (equalpower) or 1.8 to 1.9% (HRTF) with k-rate params **[M]**. Use the `engine.js` below.
4. **24 voices: 10 HRTF (animals, drips), 14 equalpower (water, trees).** Whole graph with 2 convolvers, EQ and limiter: 8% of one core (0.8% of the machine) **[M]**.
5. **`panner.rolloffFactor = 0`.** Distance gain, air absorption, terrain occlusion and reverb send are computed in JS per voice, so far things get quieter, duller and wetter independently.
6. **The wind you hear is the wind you see.** Every tree and grass voice samples the same wind field as the shaders at its own position, so a gust is heard crossing the forest before it reaches you.
7. **Mix target -28 LUFS integrated while walking** (measured -27.5 to -28.8 in five offline scene mixes, -22.9 beside a waterfall, -32 in a cave) **[M]**, ceiling about -2.5 dBFS.
8. `AudioContext({ sampleRate: 48000, latencyHint: 'balanced' })`: 32 ms output latency measured, versus 64 ms for `playback` and 16 ms for `interactive` **[M]**. Schedule footfalls ahead by `ctx.outputLatency`.
9. **Recorded CC0 files are optional overrides** (section 9). Procedural audio also avoids Content ID claims on the user's videos, a real risk that BigSoundBank itself documents for CC0 recordings **[S]**.

## 1. Mixer graph

```
loop / one-shot BufferSource -> lowpass (air + occlusion, Q .5) -+-> dry gain -> PannerNode (rolloff 0) -> bus.{water|fauna}
                                                                 +-> send gain (~ sqrt(dry)) ------------> wetIn
head-locked bed (1 mono loop, 2 playheads) -> per-ear gain -> merger -> lowpass -> gain ----------------> bus.bed
footstep -> gain -+-> StereoPanner (+-0.16) ------------------------------------------------------------> bus.foot
                  +-> gain .22 ------------------------------------------------------------------------> wetIn
wetIn -> Convolver A / Convolver B (crossfaded by space, disableNormalization) -> world
buses -> world -> HP 32 Hz -> voice EQ (2.5 kHz, Q .6, 0 or -5 dB) -> master -> limiter -> trim .821 -> destination
```

- **`DynamicsCompressorNode` adds hidden makeup gain** `(1 / curve(1))^0.6` **[S Chromium]**. Measured on a -40 dB sine: threshold -3 / ratio 20 / knee 0 gives +1.71 dB; -6/20/0 gives +3.42; the defaults give +3.66 **[M]**. Hence `trim = 0.821`. It also delays audio 288 samples (6 ms) **[M]**. Use it only as a safety limiter; there is no bus compression, because ambience should breathe.
- `ConvolverNode` with `disableNormalization: true` and a unit-energy IR passes noise at exactly 0.0 dB; with default normalisation the same IR came out at -11.9 dB **[M]**. Bake unit-energy IRs and keep normalisation off.
- Everything baked is normalised to **-23 LUFS** (loops: integrated; hits and phrases: loudest 100 ms). A gain is then always `10^((targetLUFS + 23) / 20)`.

## 2. Loudness targets

| Element | Level (LUFS, at reference distance) |
|---|---|
| air / room tone | -40 to -46 |
| ear wind (`windBody`) | -38 at 4 m/s, 40 log10(U/4), clamped -30 to +9 dB |
| grass bed | -33 at 4 m/s |
| tree canopy per sector | -28 (giant oak) to -37 |
| brook / stream / waterfall | -30 @ 3 m / -27 @ 4 m / -24 @ 5 m |
| lapping | -31 @ 3 m |
| birds | -27 to -31 @ 8 m (loudest 100 ms) |
| insects | -34 @ 8 m; cicada -33 @ 10 m |
| footsteps | -27 walk, -24 jog, -31 slow (loudest 100 ms), +-1.5 dB random |
| cave drip | -27 @ 3 m |
| campfire | -29 @ 2.5 m |

Offline 40 s mixes of the baked material with steps every 0.54 s **[M]**:

| Scene | LUFS-I | loudest 100 ms | peak dBFS |
|---|---|---|---|
| meadow | -27.9 | -25.1 | -14.3 |
| birch forest | -28.3 | -24.5 | -10.0 |
| pine forest | -28.3 | -25.1 | -11.9 |
| lake dock | -28.8 | -21.3 | -9.9 |
| waterfall at 3 m | -22.9 | -20.8 | -7.6 |
| ridge | -27.5 | -24.5 | -9.1 |
| cave | -32.1 | -25.4 | -9.8 |
| sitting in the birches | -30.1 | -27.6 | -15.1 |

References: home games are commonly around -24 +-2 LKFS, true peak at most -1 dBTP (secondary sources for Sony ASWG-R001) **[S]**. WCAG 1.4.7 asks for background sound at least **20 dB below speech** **[S]**. With a voice at -16 LUFS the ambience should land near -36, so an editor lowers this capture by about 8 dB. `narration(true)` (a quiet toggle in the pause menu, never on screen) cuts 5 dB at 2.5 kHz, 5 dB of animals and 4 dB of steps, so a voice sits on top without riding levels.

## 3. Spatialisation

### 3.1 Distance, air, reverb send

- Dry gain `(ref / max(d, ref))^p`: p = 1 for points (6 dB per doubling), 0.5 for lines such as rivers and shores (3 dB per doubling).
- Air absorption from the ISO 9613-1 formula, evaluated in Node at 10 C / 95% RH, dB per km **[M, formula from memory of the standard]**: 500 Hz 2.0, 1 k 3.5, 2 k 7.9, 4 k 24.7, 8 k 89, 16 k 310. The -3 dB point is 6.5 kHz at 50 m, 4.5 k at 100 m, 3.0 k at 200 m, 1.9 k at 400 m. Fit used, with distance exaggerated 1.5x for drama: `fc = 4300 * (1.5 d / 100)^-0.6`, clamped 650 to 20000 Hz.
- Reverb send `~ sqrt(dry)`: the wet part falls half as fast as the direct part, so the wet/dry ratio rises 3 dB per doubling. Together with the lowpass this is what makes far things feel far. `wet` per emitter: 0.35 default, 0.5 birds, 0.15 brook at your feet, 0.9 cave drips.
- Speed of sound: anything seen and heard at more than 60 m gets `delay = d / 343` s (woodpecker, falling rock, splash).

### 3.2 PannerNode facts for Chrome

- Fast path needs **both** the listener's 9 params and the panner's 6 params at `automationRate = 'k-rate'`. `panner_handler.cc`: if the panner or the listener has scheduled values and either is a-rate, it runs `ProcessSampleAccurateValues` **[S]**. Setting only the panner to k-rate changes nothing (6.3% stayed 6.3%) **[M]**.

| 16 looping voices, moving | % of one M4 core [M] |
|---|---|
| equalpower, three.js style a-rate listener | 6.4 |
| HRTF, same | 7.0 |
| equalpower, all k-rate, 60 Hz setTargetAtTime | 0.50 |
| HRTF, all k-rate, 60 Hz setTargetAtTime | 1.78 (32 voices: 3.6) |

- HRTF: 15 degree measured azimuths interpolated by 8, elevation in 15 degree bins from -45 to +90 **without interpolation**, kernel changes crossfaded over 2048 frames (about 43 ms), IRs cut to 256 samples **[S]**. So fast head turns are smooth but slightly lagged, and elevation moves in steps. Fine for birds, poor for anything within 2 m.
- HRTF is quieter than equalpower for the same noise: front -5.1 vs -3.0 dB per ear, behind -8.9 vs -3.0 **[M]**. Add +2 dB to HRTF voices if a source must match.
- **Equalpower silences the far ear completely** at 90 degrees (-324 dB) **[M]**, unpleasant on headphones. For wide sources use 2 or 3 emitters spread over the object, plus the reverb send.
- While a node's panner properties are being edited on the main thread the audio thread's `TryLock` can fail and that block is output as zeros **[S]**. Set `panningModel` and `distanceModel` once at construction, never at runtime.
- Most viewers will hear the result on phone or laptop speakers, where HRTF adds mild comb colouring. Limiting it to animals and drips is deliberate. Offer "Headphones / Speakers" in the pause menu; Speakers builds all voices as equalpower.

### 3.3 Occlusion (this is the audio version of the "triangle" design)

One heightfield raycast per frame, round robin over voices, 11 samples. Extra path `delta` over the worst bump gives Maekawa attenuation `A = 10 log10(3 + 20 N)`, `N = 2 delta f / 343` at 500 Hz, capped at 20 dB, and a lowpass at `343 / (2 delta)` clamped to 500 Hz or more **[S formula, I tuning]**. Result: a waterfall behind a hill is a dull murmur, and as you crest the ridge it opens up in about half a second. Place water behind ridges on purpose.

### 3.4 Impulse responses

Measured forests: RT60 at 1 kHz of 1.3 to 1.7 s in Wheldrake Wood **[S]**, and real forest IRs keep a nearly **constant** echo density over time, unlike rooms **[S Microsoft Research]**. So `forest` uses constant-density velvet noise; cave, mine and ruin use density that grows. RT60 measured on the generated IRs at 125 / 500 / 1 k / 2 k / 6 k Hz **[M]**:

| space | RT60 s | use |
|---|---|---|
| open | sparse far echoes at 180, 415, 760 ms | plains, hills |
| forest | 1.55 1.50 1.43 1.44 1.29 | all woods, pond, giant tree |
| valley | discrete slaps at 340, 610, 980, 1450 ms | ridge above the clouds |
| lake | 1.35 1.30 1.26 1.20 1.14 | open water |
| cave | 3.17 2.91 2.68 2.40 1.61 | cave |
| mine | 1.70 1.58 1.44 1.23 0.72 plus 92/138/205 Hz tube modes | runed mineshaft |
| ruin | 0.71 0.72 0.64 0.57 0.31 | tower, stone garden, house |

Stereo convolver cost **[M]**: 0.8 s 0.81%, 1.5 s 1.2%, 3 s 2.3%, 6 s 4.6% of a core. Two slots crossfade over about 2 s; never swap `buffer` on an audible slot.

## 4. Synthesis recipes and where the constants come from

**Method for every stationary bed:** build the target power spectrum, give each bin a random Gaussian phase and amplitude, inverse FFT. The result is periodic, so it loops with no seam and no crossfade. Events (bubbles, grains) are written modulo the buffer length for the same reason. Verified: the step at the loop point is at most 0.58 of the largest internal sample step **[M]**.

### 4.1 Wind and leaves

Vegetation spectra from Fegeant, as given by Bolin (KTH) **[S]**:

- Broadleaf: `G(f) = C1/f + C2 exp(-C3 (f - fd)^2 / fd^2)`. Birch C1 932, C2 .8, C3 2, fd 4500 Hz. Aspen 120, 1.0, 1, 3200. Oak 1580, .5, 1, 3000. The peak frequency does **not** move with wind.
- Conifer: `G(f) = exp(-lambda log^2(f/fc))`, `fc = 0.2 U / dn`; pine dn 1.3 mm, lambda 10; spruce 1.0 mm, lambda 15. The peak **does** move with wind (615 Hz at 4 m/s, 1.2 kHz at 8 m/s for pine). The code gets this for free: bake at U = 4 and set `playbackRate = U / 4` (clamped .6 to 1.7), because the whole spectrum scales. I read `log` as log10 **[I]**.
- Level: power is proportional to `U^(2 chi)`, so `dB = 20 chi log10(U/4)`. chi: birch 1.8, oak 1.8, aspen 2.7 (it really is the most sensitive tree), pine 1.8, spruce 1.5.
- On top, discrete leaf ticks: Poisson grains, 1.5 to 8 kHz, Q 2.5, 420 to 1500 per second, modulated at 0.4 to 6 Hz.

Farnell's wind patch, decoded from the published Pd file **[S]** (useful as a fallback when there is no wind field): `w = clip(0.25 (1 + sin(2 pi 0.1 t)) + gust + squall, 0, 1)`; gust `= ((w+.5)^2 - .125) * LP(.5 Hz)^2(noise) * 50`; squall `= ((max(w,.4) - .4) * 8)^2 * LP(3 Hz)^2(noise) * 20`. Whistles: bandpass Q 60 at `600 + 400 w(t - .5 s)` with gain `1.2 (w + .12)^2`, and at `1000 + 1000 w(t - .9 s)` with gain `2 w^2`. The code lowers Q to 28 so it breathes rather than rings **[I]**.

**Wind field contract.** The grass shader and audio must read the same function. Safest: one 256x256 tiling gust map kept as a `Uint8Array`, uploaded as the shader's texture and sampled bilinearly in JS with the same scroll. Interface: `world.wind(x, z, t) -> { u (m/s at 2 m), dx, dz }`. Range: calm 1, normal 3 to 4, gust 6 to 7, ridge 8 to 9.

**Ear wind** uses relative air speed `|wind - playerVelocity|`, so running and falling build wind in the ears, and the upwind ear is up to 7 dB louder, so turning the head changes the sound. This is the strongest "GoPro" cue available. Lowpass `220 + 110 U` Hz.

**Tree sectors.** Every 0.25 s bucket the trees within 6 to 35 m into 4 world-fixed quadrants; each quadrant is one looping emitter at its leaf-weighted centroid, `lufs = sect level + 10 log10(clamp(sum(crownArea) / 300 m2, .02, 2))`, `wind: chi`, `strouhal` for conifers, `ref: 8, p: .6, model: 'equalpower'`. Move the emitter with a 1 s time constant.

### 4.2 Water (van den Doel 2005, all constants **[S]**)

- Bubble: `a sin(2 pi f t) e^(-d t)`, `f = 3 / r` (r in metres), `d = 0.13/r + 0.0072 r^(-3/2)`, rising pitch `f(t) = f0 (1 + xi d t)`, xi about 0.1 for drops. Radii of 2 to 7 mm were judged most like water drops.
- Population: radius density `1/r^gamma` in log-r bins, amplitude `D r^alpha` with `D = rnd^beta`. Rates: up to 1000/s drips to intimate stream, 10,000/s dense, up to 100,000/s heavy rain or waterfall. gamma 0 to 3 is streaming, above 5 is rain. Smaller alpha sounds closer. Removing the smallest bubbles ruins realism.
- Tuned here by spectrum: gamma 1.6 and alpha .4 give a brook centred near 2.5 kHz; the paper's physical alpha 1.5 came out dull (energy piled up at 500 Hz) **[M]**.
- Rivers: 3 emitters, the closest point on the polyline and points 18 m up and down stream, `p: .5`. Waterfall: `fall` at the pool plus `stream` 6 m downstream. Lake: `lapping` at the closest shore point and +-10 m, different `start` offsets. Dock: same loop through the `wood` step's 134 Hz body, or just move an emitter under the planks.

### 4.3 Animals

Pitch trajectory plus 2nd harmonic at -26 dB, 3rd at -38 dB and a little breath noise. 12 bird voices (including owl, buzzard and woodpecker), a bumblebee, 2 crickets and 2 frogs have phrase grammars in `fauna.js`; their spectrograms were inspected and match the intended shapes (falling willow warbler, two-note great tit, accelerating woodpecker) **[M]**.

Published numbers, taken from search excerpts: field cricket carrier 4.7 kHz (4.3 to 5.1), 4 syllables of 21 ms with 16 ms gaps, 2 to 4 chirps/s **[S]**; tawny owl first note 750 rising to 850 Hz, second note 3 to 4 s later, third quavering **[S]**; cuckoo notes within 400 to 900 Hz **[S]**; woodpecker 10 to 16 strikes/s, speeding up and fading **[S]**; nightingale-type whistles mostly 1.7 to 3.7 kHz **[S]**. All other bird parameters are from general knowledge **[I]**.

Cicada (`cicada`): Farnell filters noise to 5 to 8 kHz, amplitude-modulates it with two squared sawtooths and bandpasses at 6 kHz Q 7 **[S]**. Use only in the hottest, driest area at midday; it is the least relaxing sound here.

### 4.4 Fire, cave

Fire decoded from Farnell **[S]**: crackle = noise through a bandpass at `1500 + 500 k` Hz (k 0 to 29), Q 1, with a squared 0 to 30 ms line; hiss = noise above 1 kHz times `(10 LP(1 Hz))^4`; roar = bandpass 30 Hz Q 5, times 100, clipped at .9, highpass 25. Mix .2 / .3 / .6.

Cave: 3 to 5 drip sites with fixed positions. Each site has its own seed, `deep` value and period (2.5 to 9 s, +-8% jitter); real drips are nearly periodic, and that is what makes them hypnotic. `e.shot({x,y,z, ref:3, lufs:-27, wet:.9}, null, 'drip', seed, {deep})`.

### 4.5 Footsteps

Farnell's ground reaction curve, decoded **[S]**: `P(x) = 1.5 N (x - x^3)(1 - x)`, over heel (0 to 1/3 of the step), ball (1/8 to 7/8) and toe (2/3 to 1). His textures **[S]**: grass = crackle noise through a wandering bandpass 2 to 10 kHz plus a 30 Hz + 600 g^4 thud; gravel = bandpass 0.5 to 10 kHz Q 3 following pressure; dirt = 40 Hz + 500 g^4 thud; wood = resonators at 95, 134, 139, 154, 156, 189, 201 Hz with Q 70 to 90.

Cook's PhISEM constants from `Shakers.cpp` (44.1 kHz), converted to physical units **[S values, M conversion]**:

| STK type | resonance | pole r -> Q | grain decay | events/s |
|---|---|---|---|---|
| Crunch1 | 800 Hz | .95 -> 1.1 | .44 ms | 300 |
| Big Gravel | 6460 Hz | .932 -> 6.5 | 1.1 ms | 990 |
| Little Gravel | 9000 Hz | .843 -> 3.8 | 1.1 ms | every sample |
| Sticks | 5500 Hz | .6 -> .8 | .56 ms | 86 |

`steps.js` merges both: thud + pressure-shaped noise + particle cloud + modes + bubbles, one table row per surface. Measured mean spectral centroids over 10 variants, whole buffer (Hz) **[M]**: grass 3900, tallGrass 5400, moss 380, leaves 3700, needles 2000, dirt 740, gravel 3400, stone 650, wood 490, mud 570, shallows 1500, sand 2600.

**Sync.** Call from the gait phase, not from a timer: heel contact is the lowest point of the camera bob. `engine.footstep(surface, foot, { when: ctx.currentTime + timeToContact - ctx.outputLatency })`, with contact predicted at least 40 ms ahead. Landing from a jump: two `footstep` calls 12 ms apart (left, right) at +4 dB. Sitting down: one `grass` or `wood` step at -33 LUFS. Blend surfaces at borders by picking randomly in proportion to the splat weights. Play pack or cloth rustle (`grass` bed, HP 2 kHz, 120 ms bump per step) at -44 LUFS. No breathing sounds: they fight the narrator.

## 5. Runtime rules that make it feel alive

- **Stillness draws nature in.** Standing or sitting for 45 s brings new singers up to 45% closer (`quiet`). Running over 3.2 m/s silences animals, recovering over 9 s (`hush`). Crickets stop inside 4 m and restart after 14 s.
- **A bird keeps its perch** for 3 to 10 songs, so sound works as a landmark in a world made for getting lost. Provide `world.perch(x, z, h)` returning a real tree top.
- **Rare events**, at most one per 4 minutes: buzzard passing overhead (move the voice along a 120 m arc), woodpecker echo, frog plop when you step within 3 m of the pond edge (`drip` with deep 1 plus a `shallows` step at -30), a branch creak in the giant tree, a far cuckoo across the lake.
- **Runes** may answer with nature only: when a rune lights, let the wind drop for 4 s and one bird answer. No tones, no chords, since "never music" is a hard rule. For the same reason keep the whistle's two bands gliding and never tune wind to pitches.
- **Threshold moments:** entering cave or mine, ear wind falls 30 dB and the IR crossfades within 2 s; leaving is where the world should bloom, so let `fauna` rise from 0 over 6 s.

## 6. Autoplay, PWA, lifecycle

- Chrome allows sound without a gesture if the user **installed the PWA on desktop**, or after any click, tap or key on the domain, or with a high Media Engagement Index **[S]**. So: try `start()` on load in standalone mode, and always also call it in the first `pointerdown` / `keydown` (the click that takes pointer lock).
- Bake during the loading screen. `new AudioBuffer({...})` works without an `AudioContext` **[M]**.
- Handle `state === 'interrupted'` (now in the spec) and `suspended` with `resume()`.
- On `document.hidden`: fade in .15 s time constant, suspend after 1.2 s. **Set `engine.keepAlive = true` when the user records**, because a fully covered window may count as hidden and would mute the capture **[I]**.
- `ctx.playbackStats` exists in Chromium 156 **[M]** and reports underruns; log it in the dev HUD. `renderCapacity` does not exist. Do not use `renderSizeHint`: Chrome's own notes say nodes are not fully tested at other sizes **[S]**, and it saved only about 20% **[M]**.

## 7. CPU and memory budget [M]

| Item | Cost |
|---|---|
| Full graph (24 voices, 8 stereo beds, 2 convolvers, master) | 8.0% of one core, on the audio thread |
| `engine.update()` on the main thread, 17 active voices | 0.1 ms median, 0.3 ms p95 |
| Bake, one worker | beds 2.2 s, IRs 0.12 s, 130 footsteps 0.7 s |
| Phrase | 1 to 60 ms in the worker (skylark slowest) |
| Memory | beds 43 MB, steps 18 MB, IRs about 6 MB |
| 64 static biquads / 64 a-rate automated | 1.9% / 5.4% |
| Worklet: empty / 48 filters / 256 bubble modes | .04% / .46% / 2.0% |

Order the bake by the spawn biome so the game can open after about 0.6 s: `air`, `windBody`, the biome's beds, its IR, 10 steps of its surface; the rest streams in.

## 8. Pitfalls

1. Changing `playbackRate` uses linear interpolation in Chrome **[S]**; keep bright loops within .9 to 1.1. Pine and spruce are dark enough for .6 to 1.7.
2. A `BufferSource` plays once; `onended` must disconnect it or the graph leaks.
3. Schedule with `setTargetAtTime`, never by assigning `.gain.value` per frame (zipper noise).
4. Do not put grains or birds in loops longer than you can hide: use at least two loops of different length for any foreground water.
5. Force 48 kHz. A convolver throws if the IR's rate differs from the context's.
6. The low thud below 60 Hz is inaudible on phones; surfaces were tuned to survive without it.
7. `BaseAudioContext.listener` params do not take the fast path unless **all** are k-rate.

## 9. CC0 recordings that could replace weak sounds

Expected weakest synths, worst first **[I]**: blackbird, robin, skylark, pond frog, wood and grass steps, lapping. Expected strongest: wind in trees, pine hiss, streams and falls, insects, fire, cuckoo, pigeon, owl, leaf and gravel steps, reverb.

**BigSoundBank forbids scripts and AI agents from fetching its audio files** (`ai.txt`), so the user downloads these by hand; its CC0 pages are listed because the licence is clean. Freesound needs a login. Licence, length and size below were read from each page today **[S]**.

| Replaces | Page | Licence | Length, WAV size |
|---|---|---|---|
| brook | https://bigsoundbank.com/brooklet-s0864.html | CC0 | 1:25, 7.9 MB mono |
| stream | https://bigsoundbank.com/small-stream-s0823.html | CC0 | 1:37, 18.1 MB stereo |
| waterfall | https://freesound.org/people/Nox_Sound/sounds/698306/ | CC0 | 0:45 loop, 24.7 MB, 96 kHz |
| small waterfall | https://bigsoundbank.com/mini-waterfall-s0996.html | CC0 | 0:26, 2.4 MB mono |
| lapping | https://freesound.org/people/robotjay/sounds/518467/ | CC0 | 1:01, 17.0 MB |
| lapping, long | https://freesound.org/people/kvgarlic/sounds/184273/ | CC0 | 5:00, 50.6 MB |
| leaves | https://bigsoundbank.com/wind-in-a-tree-s0659.html | CC0 | 1:56, 10.8 MB mono |
| leaves, wide | https://bigsoundbank.com/forest-wind-in-the-trees-s0904.html | CC0 | 3:39, 41.0 MB |
| leaves | https://freesound.org/people/gsparrysound/sounds/848978/ | CC0 | 2:21, 38.8 MB |
| tall grass | https://bigsoundbank.com/wind-in-tall-grass-s0908.html | CC0 | 1:26, 16.0 MB |
| wind whistle | https://bigsoundbank.com/whistling-of-the-wind-1-s0147.html | CC0 | 1:46, 9.0 MB mono |
| blackbird | https://freesound.org/people/Kinoton/sounds/346853/ | CC0 | 3:02, 25.1 MB mono |
| skylark | https://freesound.org/people/Kinoton/sounds/387426/ | CC0 | 1:15, 20.7 MB |
| tawny owl | https://freesound.org/people/inspire153/sounds/867131/ | CC0 | 0:24, 3.4 MB mono |
| forest morning | https://freesound.org/people/felix.blume/sounds/676675/ | CC0 | 2:39, 43.7 MB |
| field cricket | https://bigsoundbank.com/field-cricket-s1020.html | CC0 | 0:37, 3.4 MB mono |
| frogs | https://bigsoundbank.com/frogs-1-s0997.html | CC0 | 1:31, 16.9 MB |
| campfire | https://freesound.org/people/rozhkovkirill/sounds/809834/ | CC0 | 4:55, 216 MB, 96 kHz |
| cave drips | https://freesound.org/people/editor_adp/sounds/162116/ | CC0 | 1:04, 23.5 MB |
| steps, short grass | https://bigsoundbank.com/steps-in-the-short-grass-s0854.html | CC0 | 0:31, 2.8 MB mono |
| steps, long grass | https://bigsoundbank.com/steps-in-the-long-grass-s0855.html | CC0 | 0:26, 2.4 MB mono |
| steps, leaves | https://bigsoundbank.com/feet-in-leaves-s0137.html | CC0 | 1:04, 5.5 MB mono |
| steps, leaves and twigs | https://freesound.org/people/felix.blume/sounds/413909/ | CC0 | 1:18, 21.6 MB |
| steps, gravel | https://bigsoundbank.com/footsteps-on-gravels-2-s1117.html | CC0 | 1:32, 8.6 MB mono |
| steps, wood | https://bigsoundbank.com/man-footsteps-on-the-wooden-floor-s0165.html | CC0 | 0:09, 746 KB mono |
| steps, mud | https://freesound.org/people/felix.blume/sounds/413841/ | CC0 | 1:13, 20.0 MB |
| steps, shallow water | https://freesound.org/people/Webb-n-Flow/sounds/810481/ | CC0 | 0:47, 17.2 MB |
| steps, sand | https://freesound.org/people/200221-WeanBekker/sounds/543714/ | CC0 | 0:34, 9.3 MB |
| step pack | https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud | CC0 | zip, 78 KB |
| US birds, frogs, water | https://www.nps.gov/subjects/sound/gallery.htm | public domain, credit asked | individual clips |

Not CC0, avoid: https://freesound.org/people/iainmccurdy/sounds/828518/ is CC BY 4.0. Kenney.nl refused my request, so its audio packs are unverified.

Override hook: ship `public/audio/override/manifest.json` such as `{ "bed:brook": "brook.webm" }`. In `get()`, if the key is listed, `decodeAudioData` the file, downmix to mono, run `normLoop`, and make a loop by equal-power crossfading the last 2 s into the first 2 s. For steps, slice at onsets and store as `st:<surface>:0:<i>`. Opus at 96 kbps mono keeps 60 s near 0.7 MB.

## 10. Risks, in order

1. **Unheard.** All tuning is by numbers. Build a dev page (`?audio=lab`) with a button per bed, species and surface plus a level slider, and have the user listen for 10 minutes before polishing anything else. Send weak ones to section 9.
2. **Birds are where synthesis is most exposed.** Keep them 12 m or more away, wet, and sparse. If in doubt, lower them by 4 dB rather than removing the reverb.
3. **Wind field mismatch** between JS and shader destroys the best effect here. Share the texture.
4. **Step sync** at 32 ms latency depends on predicted contact; Bluetooth headphones add far more, and `outputLatency` should then be larger.
5. Chrome 159 was not benchmarked, only Chromium 156 on the same machine.

## 11. Integration order and tests

1. `dsp`, `beds`, worker, `engine.start()`, ear wind and `air`. 2. `steps` wired to gait. 3. Tree sectors on the wind field. 4. Water emitters and occlusion. 5. `director`. 6. IRs per zone. 7. Lab page and overrides.

The five DSP modules are pure and run in Node. Regression test: every bed is -23 to -24 LUFS with peak below -8 dBFS, every sample finite, and the octave shape within 3 dB of this table (dB re total, seed 1) **[M]**:

| bed | s | 63 125 250 500 1k 2k 4k 8k 16k | centroid Hz |
|---|---|---|---|
| air | 10.9 | -8 -6 -6 -7 -11 -15 -22 -33 -45 | 368 |
| windBody | 10.9 | -6 -5 -6 -8 -11 -17 -27 -38 -49 | 285 |
| birch | 10.9 | -24 -15 -12 -11 -10 -8 -5 -7 -17 | 3810 |
| aspen | 10.9 | -28 -21 -17 -14 -11 -5 -4 -9 -23 | 3436 |
| oak | 10.9 | -22 -13 -10 -9 -9 -7 -6 -9 -15 | 3021 |
| pine | 10.9 | -38 -26 -12 -5 -4 -8 -17 -21 -27 | 1074 |
| spruce | 10.9 | -43 -37 -20 -7 -3 -7 -18 -21 -27 | 1180 |
| grass | 10.9 | -37 -34 -31 -28 -20 -8 -3 -5 -12 | 5633 |
| dryGrass | 10.9 | -34 -31 -28 -25 -21 -13 -4 -3 -12 | 6391 |
| trickle | 17.3 | -31 -28 -24 -7 -3 -7 -12 -27 -35 | 1268 |
| brook | 19.0 | -32 -29 -22 -9 -5 -6 -7 -10 -24 | 2514 |
| stream | 16.0 | -32 -27 -18 -6 -6 -7 -8 -11 -19 | 2294 |
| fall | 10.9 | -18 -14 -11 -7 -7 -7 -8 -10 -15 | 2543 |
| lapping | 16.0 | -29 -24 -8 -5 -6 -9 -12 -16 -22 | 1294 |
| cicada | 10.9 | -49 -46 -43 -40 -37 -32 -6 -1 -29 | 6143 |
| fire | 14.0 | -6 -10 -17 -22 -15 -10 -7 -7 -11 | 3482 |

## 12. Sources

- Farnell, Designing Sound, code pages and .pd files: https://mitp-content-server.mit.edu/books/content/sectbyfn/books_pres_0/8375/designing_sound.zip/practical18.html (wind; 11 fire, 12 bubbles, 13 water, 26 footsteps, 27 insects, 28 birds)
- van den Doel 2005, Physically based models for liquid sounds: https://persianney.com/kvdoelcsubc/publications/tap05.pdf
- STK Shakers (Cook, Scavone): https://raw.githubusercontent.com/thestk/stk/master/src/Shakers.cpp and include/Shakers.h
- Bolin thesis with Fegeant's spectra: https://puc.sd.gov/commission/dockets/electric/2018/EL18-053/prefiledexhibits/intervenors/kilby/K28.pdf
- Forest reverberation: https://eprints.whiterose.ac.uk/id/eprint/78001/1/56.dafx2013_submission_26.pdf and https://microsoft.com/en-us/research/uploads/prod/2021/10/A-fast-forest-reverberator-using-single-scattering-cylinders-MMSP-2021.pdf (T60 1.3 to 1.7 s was read in the first)
- Chromium: https://raw.githubusercontent.com/chromium/chromium/main/third_party/blink/renderer/modules/webaudio/panner_handler.cc , .../platform/audio/hrtf_panner.cc , hrtf_elevation.cc , hrtf_database.cc , dynamics_compressor.cc
- Web Audio performance notes (Adenot): https://padenot.github.io/web-audio-perf/ ; spec: https://github.com/WebAudio/web-audio-api ; render quantum status: https://chromestatus.com/feature/5078190552907776
- Autoplay: https://developer.chrome.com/blog/autoplay ; WCAG 1.4.7: https://www.w3.org/WAI/WCAG21/Understanding/low-or-no-background-audio.html
- Game loudness, secondary and seen only as a search excerpt: https://youlean.co/?p=26839 ; EBU R 128: https://tech-qual.ebu.ch/files/live/sites/tech/files/shared/r/r128v5_0.pdf
- **Seen only as search-result excerpts, pages not opened** (PMC answered with a captcha): field cricket (one of PMC3971155, PMC3896795, PMC2760545, PMC3699250; which one was not confirmed), cuckoo https://pmc.ncbi.nlm.nih.gov/articles/PMC8799703 , tawny owl https://www.wildechoes.org/species/owls/tawny-owl , woodpecker https://en.wikipedia.org/wiki/Great_spotted_woodpecker , nightingale https://www.mpg.de/25986337/nightingales-strike-the-right-chord
- BigSoundBank licence and agent policy: https://bigsoundbank.com/licenses.html , https://bigsoundbank.com/ai.txt
- three r188 `src/audio/AudioListener.js` and `PositionalAudio.js`, read locally

## 13. Code

`dsp`, `beds`, `fauna`, `steps`, `spaces` were executed in Node exactly as printed. `engine.js` was executed in Chromium with a stub worker that returned noise, a 3 m sine terrain and 16 emitters: 12 loops and 5 shots active, no errors, finite output. That run used `latencyHint: 'playback'` and left out three things that are therefore only syntax-checked: the `visibilitychange` and `onstatechange` handlers, the `.821` trim value and the `earBias` term. `director.js` was run in Node against a stub engine for 60 simulated seconds per biome (2 to 16 songs per minute). `bake.worker.js` and `whistle()` are syntax-checked only.

### src/audio/dsp.js

```js
// FILE: src/audio/dsp.js   pure DSP, no Web Audio. Runs in the bake Worker and in Node.
export const SR = 48000, TAU = Math.PI * 2;
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const dB = x => 10 ** (x / 20);
export const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };   // mulberry32
export const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r());
export const pick = (r, a) => a[(r() * a.length) | 0];

export class SVF {                                   // TPT state variable filter, bp has 0 dB peak gain
  constructor(f, Q) { this.a = 0; this.b = 0; this.set(f, Q); }
  set(f, Q) { const g = Math.tan(Math.PI * clamp(f, 10, SR * .45) / SR), k = 1 / Q; this.k = k;
    this.a1 = 1 / (1 + g * (g + k)); this.a2 = g * this.a1; this.a3 = g * this.a2; }
  run(x) { const v3 = x - this.b, v1 = this.a1 * this.a + this.a2 * v3, v2 = this.b + this.a2 * this.a + this.a3 * v3;
    this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b; this.lp = v2; this.bp = v1 * this.k; this.hp = x - this.k * v1 - v2; return this.bp; }
}

export function fft(re, im) {                        // in-place radix-2 (forward sign; for noise the sign is irrelevant)
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) { const h = len >> 1, wr = Math.cos(TAU / len), wi = -Math.sin(TAU / len);
    for (let i = 0; i < n; i += len) { let c = 1, s = 0;
      for (let k = i; k < i + h; k++) { const m = k + h, xr = re[m] * c - im[m] * s, xi = re[m] * s + im[m] * c;
        re[m] = re[k] - xr; im[m] = im[k] - xi; re[k] += xr; im[k] += xi; const t = c * wr - s * wi; s = c * wi + s * wr; c = t; } } }
}

// Stationary noise with an arbitrary power spectrum psd(f). Random-phase IFFT, so it loops with NO seam and NO crossfade.
export function shapedLoop(N, psd, r) {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let k = 1; k < N / 2; k++) { const a = Math.sqrt(psd(k * SR / N)), x = gauss(r) * a, y = gauss(r) * a;
    re[k] = x; im[k] = y; re[N - k] = x; im[N - k] = -y; }
  fft(re, im); const o = Float32Array.from(re); return scaleRMS(o, .1);
}
export function scaleRMS(o, v) { let e = 0; for (const x of o) e += x * x; const g = v / Math.sqrt(e / o.length + 1e-20);
  for (let i = 0; i < o.length; i++) o[i] *= g; return o; }

// Damped sine amp*sin(2*pi*f*(t + xi*d*t^2/2))*exp(-d*t), written circularly (wrap) or one-shot.
export function ring(o, at, f, d, amp, xi = 0, wrap = true) {
  if (f > SR * .45 || f < 15) return; const N = o.length, len = Math.min(N, (6.9 / d * SR) | 0); let i = at | 0;
  if (xi) { for (let k = 0; k < len; k++) { const t = k / SR; const j = i + k; if (j >= N && !wrap) break;
    o[j % N] += amp * Math.sin(TAU * f * (t + xi * d * t * t * .5)) * Math.exp(-d * t); } return; }
  const w = TAU * f / SR, e = Math.exp(-d / SR), c = Math.cos(w) * e, s = Math.sin(w) * e; let a = amp, b = 0;
  for (let k = 0; k < len; k++) { const t = a * c - b * s; b = a * s + b * c; a = t; if (i >= N) { if (!wrap) break; i = 0; } o[i++] += b; }
}

// Slow circular modulation curve, mean 1, integer cycles per loop so it loops too.
export function slowMod(T, r, depth = .35, fmin = .1, fmax = 2.5, n = 9) {
  const c = []; let e = 0; for (let i = 0; i < n; i++) { const m = Math.max(1, Math.round(T * fmin * (fmax / fmin) ** (i / (n - 1)))), a = m ** -.5; c.push([m, a, r() * TAU]); e += a * a / 2; }
  const g = depth / Math.sqrt(e); return t => { let s = 1; for (const [m, a, p] of c) s += g * a * Math.sin(TAU * m * t / T + p); return Math.max(.05, s); };
}

// van den Doel 2005 bubble cloud. r in metres. rate = bubbles/s.
export function bubbles(o, p, r) {
  const { rate, rmin = .0003, rmax = .006, gamma = 1, alpha = 1.3, beta = 4, xi = .1, rise = .9, gain = 1, flow, wrap = true, from = 0, dur = o.length / SR } = p;
  const n = rate * dur | 0, A = rmin ** -gamma, B = rmax ** -gamma;
  for (let i = 0; i < n; i++) { const t = from + r() * dur; const m = flow ? flow(t) : 1; if (flow && r() * 2.2 > m) continue;
    const R = gamma ? (A + r() * (B - A)) ** (-1 / gamma) : rmin * (rmax / rmin) ** r(), D = r() ** beta;
    ring(o, t * SR, 3 / R, .13 / R + .0072 * R ** -1.5, gain * D * (R / rmax) ** alpha, D > rise ? xi : 0, wrap); }
  return o;
}

// PhISEM-style particle cloud: Poisson micro-impacts, each a low-Q damped ring. env(t) in 0..1 scales rate and level.
export function grains(o, { rate, f0, f1, Q = 3, pow = 3, gain = 1, env = null, from = 0, dur = o.length / SR, wrap = true }, r) {
  const n = rate * dur | 0;
  for (let i = 0; i < n; i++) { const t = from + r() * dur, e = env ? env(t) : 1; if (env && r() > e) continue;
    const f = f0 * (f1 / f0) ** r(), d = Math.PI * f / Q; ring(o, t * SR, f, d, gain * (env ? e : 1) * r() ** pow * (r() < .5 ? -1 : 1), 0, wrap); }
  return o;
}

// ITU-R BS.1770 K-weighted loudness (ungated) of a mono buffer, in LUFS. Also max 100 ms momentary.
export function loud(o) {
  const f = (b, a) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; return x => { const y = b[0] * x + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; };
  const s1 = f([1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, .73248077421585]), s2 = f([1, -2, 1], [-1.99004745483398, .99007225036621]);
  let e = 0, w = 0, m = 0, pk = 0; const W = 4800, q = new Float32Array(o.length);
  for (let i = 0; i < o.length; i++) { const y = s2(s1(o[i])), p = y * y; q[i] = p; e += p; w += p - (i >= W ? q[i - W] : 0); if (w > m) m = w; pk = Math.max(pk, Math.abs(o[i])); }
  return { I: -.691 + 10 * Math.log10(e / o.length + 1e-12), M: -.691 + 10 * Math.log10(m / W + 1e-12), pk: 20 * Math.log10(pk + 1e-9) };
}
const fit = (o, g, c) => { for (let i = 0; i < o.length; i++) o[i] = c * Math.tanh(o[i] * g / c); return o; };   // tanh ceiling c tames the rare freak bubble or grain
export const normLoop = (o, L = -23) => fit(o, dB(L - loud(o).I), .4);          // loops: integrated loudness L, peaks < -8 dBFS
export const normHit = (o, L = -23) => fit(o, dB(L - loud(o).M), .5);           // one-shots: loudest 100 ms = L, peaks < -6 dBFS
```

### src/audio/beds.js

```js
// FILE: src/audio/beds.js   every looped bed. bake(name, seed) -> Float32Array at 48 kHz, normalised to -23 LUFS
import { SR, TAU, clamp, dB, rng, gauss, SVF, shapedLoop, slowMod, bubbles, grains, ring, normLoop, scaleRMS } from './dsp.js';
const N19 = 2 ** 19, N20 = 2 ** 20;                                   // 10.92 s, 21.85 s
const hp = (f, c, n = 4) => { const x = (f / c) ** n; return x / (1 + x); }, lp = (f, c, n = 4) => 1 / (1 + (f / c) ** n);
const mix = (a, b, g) => { for (let i = 0; i < a.length; i++) a[i] += b[i] * g; return a; };
// Fegeant/Bolin vegetation spectra (relative power density)
const TREE = { birch: [932, .8, 2, 4500], aspen: [120, 1, 1, 3200], oak: [1580, .5, 1, 3000] };
export const leafPSD = k => { const [C1, C2, C3, fd] = TREE[k]; return f => (C1 / f + C2 * Math.exp(-C3 * ((f - fd) / fd) ** 2)) * hp(f, 140) * lp(f, 13000, 6); };
export const needlePSD = (dn, lam, Cc, l2, dbt, U = 4) => { const fc = .2 * U / dn, f2 = .2 * U / dbt; const g = (l, a, f) => Math.exp(-l * Math.log10(f / a) ** 2);
  return f => (g(lam, fc, f) + .02 * Cc * g(l2 * 6, f2, f) * .01) * hp(f, 90) + 4e-3 * hp(f, 1500) * lp(f, 7000); };

export const BEDS = {
  air:      r => shapedLoop(N19, f => hp(f, 45) / (1 + (f / 160) ** 2) * lp(f, 2600, 3), r),
  windBody: r => shapedLoop(N19, f => hp(f, 38) * (1 + (f / 90) ** 2) ** (-5 / 6) * lp(f, 1400, 3), r),
  white:    r => shapedLoop(N19, f => hp(f, 60) * lp(f, 16000, 8), r),          // source for the runtime whistle filters
  birch:    r => leaves(r, 'birch', 520, 2600, 8200, .35),
  aspen:    r => leaves(r, 'aspen', 1500, 2000, 7000, .7),
  oak:      r => leaves(r, 'oak', 420, 1500, 5200, .3),
  pine:     r => shapedLoop(N19, needlePSD(.0013, 9, 100, .5, .03), r),          // baked at U = 4 m/s, see playbackRate rule
  spruce:   r => shapedLoop(N19, needlePSD(.0010, 14, 100, .16, .20), r),
  grass:    r => { const o = shapedLoop(N19, f => Math.exp(-((Math.log(f / 3800) / .75) ** 2)) * hp(f, 700), r); const c = new Float32Array(N19);
                 grains(c, { rate: 260, f0: 2200, f1: 7800, Q: 2.2, pow: 3 }, r); return mix(o, scaleRMS(c, .1), .25); },
  dryGrass: r => { const o = shapedLoop(N19, f => Math.exp(-((Math.log(f / 5200) / .6) ** 2)) * hp(f, 1200), r); const c = new Float32Array(N19);
                 grains(c, { rate: 900, f0: 3000, f1: 9500, Q: 3, pow: 3 }, r); return mix(o, scaleRMS(c, .1), .55); },
  // water
  trickle:  r => water(r, 830000, { rate: 420, rmin: .0006, rmax: .005, gamma: .8, alpha: .5, beta: 4, xi: .12, rise: .75 }, -20, .4),
  brook:    r => water(r, 910000, { rate: 3200, rmin: .0003, rmax: .0055, gamma: 1.6, alpha: .4, beta: 5, xi: .1, rise: .9 }, -11, .35),
  stream:   r => water(r, 770000, { rate: 7500, rmin: .00025, rmax: .007, gamma: 1.5, alpha: .4, beta: 4, xi: .1, rise: .95 }, -5, .25),
  fall:     r => water(r, N19, { rate: 22000, rmin: .0002, rmax: .009, gamma: 1.6, alpha: .5, beta: 2, xi: 0 }, 3, .1, f => hp(f, 45) / (1 + f / 350) * lp(f, 9000, 3)),
  lapping:  r => lap(r, 16 * SR), 
  // insects
  cicada:   r => cicada(r, N19),
  meadowBuzz: r => shapedLoop(N19, f => Math.exp(-((Math.log(f / 6200) / .16) ** 2)) + .5 * Math.exp(-((Math.log(f / 8400) / .1) ** 2)), r),
  fire:     r => fire(r, 14 * SR),
};
export const bake = (name, seed = 1) => normLoop(BEDS[name](rng(seed * 7919 + name.length * 104729)), -23);

function leaves(r, k, rate, f0, f1, g) { const o = shapedLoop(N19, leafPSD(k), r), c = new Float32Array(N19), T = N19 / SR, m = slowMod(T, r, .45, .4, 6, 12);
  grains(c, { rate, f0, f1, Q: 2.5, pow: 2.5, env: t => clamp(m(t) * .5, 0, 1) }, r); return mix(o, scaleRMS(c, .1), g); }
function water(r, N, p, noiseDb, depth, psd = f => hp(f, 260) / (1 + (f / 900) ** 1.2) * lp(f, 7500, 3)) {
  const o = new Float32Array(N), T = N / SR; bubbles(o, { ...p, flow: slowMod(T, r, depth) }, r); scaleRMS(o, .1);
  const M = 2 ** Math.ceil(Math.log2(N)), n = shapedLoop(M, psd, r), g = dB(noiseDb), X = M - N;   // seam-blend the noise if N is not 2^k
  const m = slowMod(T, r, depth * .5);
  for (let i = 0; i < N; i++) { let v = n[i]; if (X && i < 4800) { const a = i / 4800; v = n[i] * Math.sqrt(a) + n[(N + i) % M] * Math.sqrt(1 - a); } o[i] += v * g * m(i / SR); }
  return o; }
function lap(r, N) { const o = new Float32Array(N), T = N / SR; let t = .4;             // small waves on a shore or under a dock
  while (t < T - 1.2) { const s = .35 + r() * .65, d = .45 + r() * .5, f = new SVF(420, 1.1), g = .05 * s;
    for (let i = 0, n = d * 1.7 * SR | 0; i < n; i++) { const x = i / n, e = Math.sin(Math.PI * x ** .55) ** 2; if (!(i & 31)) f.set(300 + 650 * Math.sin(Math.PI * x) * s, 1.1); o[(t * SR + i | 0) % N] += f.run(gauss(r)) * e * g; }
    const e = q => { const x = (q - t) / d; return x < 0 || x > 1.4 ? 0 : Math.exp(-3 * x) * Math.min(1, x * 9); };
    for (let i = 0, n = 150 * s | 0; i < n; i++) { const q = t + r() * d * 1.4; const R = .0012 * 10 ** r(); ring(o, q * SR, 3 / R, .13 / R + .0072 * R ** -1.5, .10 * s * e(q) * r() ** 2 * (R / .012) ** .6, r() > .7 ? .12 : 0); }
    t += 1.5 + r() * 2.1; }
  const b = water(r, N, { rate: 60, rmin: .0008, rmax: .005, gamma: 1, alpha: .5, beta: 3 }, 2, .3); scaleRMS(o, .1); return mix(o, b, .22); }
function cicada(r, N) { const T = N / SR, k1 = Math.round(88 * T) / T, k2 = Math.round(19 * T) / T, n = shapedLoop(N, f => Math.exp(-((Math.log(f / 6000) / .17) ** 2)), r), m = slowMod(T, r, .25, .1, .6, 5);
  for (let i = 0; i < N; i++) { const t = i / SR, a = (1 - (t * k1 % 1)) ** 2, b = (1 - (t * k2 % 1)) ** 2; n[i] *= (.25 + a * a + .5 * b) * m(t); } return n; }
function fire(r, N) { const o = new Float32Array(N), T = N / SR, M = 2 ** 20, w = shapedLoop(M, f => hp(f, 900) * lp(f, 9000), r), l = shapedLoop(M, f => hp(f, 25) * lp(f, 70, 4), r), m = slowMod(T, r, .5, .3, 7, 12), h = slowMod(T, r, .8, .2, 3, 9);
  for (let i = 0; i < N; i++) { const t = i / SR; o[i] = Math.tanh(l[i] * 9 * m(t)) * .03 + w[i] * .035 * h(t) ** 3; }
  let t = 0; while (t < T) { const a = r() ** 4, f = 1500 + 500 * (r() * 8 | 0), len = .002 + r() * .022, q = new SVF(f, 1), n = len * SR | 0;   // Farnell crackle: 1500+500k Hz, 0..30 ms, squared line
    for (let i = 0; i < n; i++) { const e = (1 - i / n) ** 2; o[(t * SR + i | 0) % N] += q.run(gauss(r)) * e * a * .30; } t += -Math.log(1 - r()) / 9; }
  return o; }
```

### src/audio/fauna.js

```js
// FILE: src/audio/fauna.js   phrase factory. phrase(species, seed) -> mono Float32Array, one full song/call, max-100 ms loudness -23 LUFS
import { SR, TAU, clamp, lerp, dB, rng, gauss, pick, SVF, normHit } from './dsp.js';
// One syllable: f = pitch points in kHz spread evenly over dur (cosine-interpolated in log f), am/fm = [rateHz, depth(0..1) | depth(fraction of f)]
function syl(o, at, { d, f, a = 1, am, fm, h2 = .05, h3 = .012, br = .012, at0 = .12, rel = .35 }, r) {
  const n = d * SR | 0, i0 = at * SR | 0, lf = f.map(x => Math.log(x * 1000)); let ph = 0; const p0 = r() * TAU;
  for (let i = 0; i < n && i0 + i < o.length; i++) { const x = i / n, t = i / SR, u = x * (lf.length - 1), j = Math.min(lf.length - 2, u | 0), w = .5 - .5 * Math.cos(Math.PI * (u - j));
    let F = lf.length > 1 ? Math.exp(lerp(lf[j], lf[j + 1], w)) : Math.exp(lf[0]); if (fm) F *= 1 + fm[1] * Math.sin(TAU * fm[0] * t + p0); ph += TAU * F / SR;
    let e = x < at0 ? .5 - .5 * Math.cos(Math.PI * x / at0) : x > 1 - rel ? .5 + .5 * Math.cos(Math.PI * (x - 1 + rel) / rel) : 1; if (am) e *= 1 - am[1] * (.5 + .5 * Math.cos(TAU * am[0] * t));
    o[i0 + i] += a * e * (Math.sin(ph) + h2 * Math.sin(2 * ph) + h3 * Math.sin(3 * ph) + br * gauss(r)); }
  return at + d; }
const J = (r, x, j) => x * (1 + (r() * 2 - 1) * j);                             // jitter
const S = {
  chiffchaff(o, r) { let t = .02, p = J(r, 1, .04); const n = 8 + r() * 14 | 0; for (let i = 0; i < n && t < 7.5; i++) { const hi = r() < .52;
      syl(o, t, { d: J(r, hi ? .085 : .105, .1), f: hi ? [6.6 * p, 5.0 * p, 4.3 * p] : [5.2 * p, 3.9 * p, 3.4 * p, 3.6 * p], a: J(r, hi ? 1 : .85, .12), at0: .08, rel: .5 }, r); t += J(r, .335, .06); } return t; },
  willowWarbler(o, r) { let t = .02; const n = 17 + r() * 6 | 0; for (let i = 0; i < n; i++) { const x = i / (n - 1), c = lerp(5.6, 2.5, x ** .85); syl(o, t, { d: lerp(.07, .15, x), f: [c * 1.12, c * .92, c * 1.02], a: .35 + .65 * Math.sin(Math.PI * clamp(x * .85 + .12, 0, 1)), rel: .5 }, r); t += J(r, lerp(.105, .19, x), .05); } return t; },
  greatTit(o, r) { let t = .02; const a = J(r, 5.3, .07), b = J(r, 3.8, .07), n = 4 + r() * 6 | 0; for (let i = 0; i < n; i++) { syl(o, t, { d: .085, f: [a * 1.04, a], a: .9, h2: .08 }, r); syl(o, t + .145, { d: .15, f: [b, b * .985], h2: .08 }, r); t += J(r, .375, .015); } return t; },
  robin(o, r) { let t = .02, high = r() < .6; const k = 3 + r() * 4 | 0; for (let i = 0; i < k; i++) { const c = high ? 5 + r() * 2.4 : 2.4 + r() * 1.5; if (r() < .45) { const m = 4 + r() * 7 | 0, g = .045 + r() * .04, q = c * (.8 + r() * .3); for (let j = 0; j < m; j++) { syl(o, t, { d: g * .8, f: [c, q], a: .6 * (.6 + .4 * Math.sin(Math.PI * j / m)) }, r); t += g; } }
      else { const d = .12 + r() * .3; syl(o, t, { d, f: [c, c * J(r, 1, .25), c * J(r, 1, .2), c * J(r, .9, .2)], a: high ? .55 : .9, fm: r() < .4 ? [28 + r() * 20, .025] : null }, r); t += d; } t += .03 + r() * .09; high = !high; } return t; },
  blackbird(o, r) { let t = .02; const n = 3 + r() * 4 | 0; for (let i = 0; i < n; i++) { const c = 1.65 + r() * 1.15, d = .13 + r() * .24; syl(o, t, { d, f: [c, c * J(r, 1, .16), c * J(r, 1, .22), c * J(r, 1, .12)], a: J(r, .9, .1), h2: .04, fm: r() < .3 ? [22 + r() * 14, .03] : null, at0: .15, rel: .3 }, r); t += d + .02 + r() * .07; }
      const m = 3 + r() * 6 | 0; for (let i = 0; i < m; i++) { const c = 3.6 + r() * 3.2; syl(o, t, { d: .03 + r() * .05, f: [c, c * J(r, 1, .3), c * J(r, 1, .3)], a: .16 + r() * .1 }, r); t += .045 + r() * .05; } return t; },
  chaffinch(o, r) { let t = .02; const tr = J(r, 1, .05); for (const [n, a, b, g] of [[6, 5.6, 3.7, .135], [5, 4.7, 3.1, .125], [5, 3.9, 2.5, .11]]) for (let i = 0; i < n; i++) { syl(o, t, { d: g * .62, f: [a * tr, b * tr, b * 1.08 * tr], a: .55 + .35 * (t / 2), rel: .45 }, r); t += J(r, g, .03); }
      syl(o, t + .01, { d: .1, f: [2.4, 3.3, 5.4], a: 1 }, r); syl(o, t + .12, { d: .13, f: [5.2, 3.4, 2.1], a: 1, fm: [60, .06] }, r); return t + .27; },
  skylark(o, r) { let t = .02; while (t < 7.6) { const c = 2.6 + r() * 3.2, m = 1 + r() * r() * 7 | 0, d = .035 + r() * .075, sh = [c, c * J(r, 1, .28), c * J(r, 1, .28)], fm = r() < .35 ? [70 + r() * 60, .05] : null; for (let i = 0; i < m && t < 7.8; i++) { syl(o, t, { d, f: sh, a: .45 + r() * .4, fm }, r); t += d + .012 + r() * .02; } t += r() < .12 ? .08 : .008; } return t; },
  woodPigeon(o, r) { let t = .02; const c = J(r, .475, .05), reps = 2 + r() * 3 | 0; for (let k = 0; k < reps; k++) { for (const [d, m, a, g] of [[.3, .98, .55, .07], [.62, 1.04, 1, .1], [.5, 1, .85, .22], [.24, 1, .6, .07], [.34, .97, .7, .3]]) { syl(o, t, { d, f: [c * m * .94, c * m, c * m * .95], a, h2: .10, h3: .03, br: .05, fm: [24, .012], at0: .25, rel: .4 }, r); t += d + g; } } return t; },
  cuckoo(o, r) { let t = .02; const c = J(r, .675, .03), n = 4 + r() * 7 | 0; for (let i = 0; i < n && t < 11; i++) { syl(o, t, { d: .13, f: [c * .96, c, c * .97], a: 1, h2: .06, at0: .2, rel: .45 }, r); syl(o, t + .33, { d: .24, f: [c * .80, c * .805, c * .79], a: .9, h2: .06, at0: .2, rel: .45 }, r); t += J(r, 1.18, .02); } return t; },
  tawnyOwl(o, r) { const c = J(r, .75, .04); syl(o, .02, { d: .85, f: [c, c * 1.13, c * 1.1, c * .98], a: .9, h2: .05, br: .02, at0: .2, rel: .35 }, r); const t = .87 + 2.6 + r() * 1.2;       // hoot, pause 3 to 4 s, hu, long quavering hoot
      syl(o, t, { d: .1, f: [c * .93, c], a: .35 }, r); syl(o, t + .32, { d: 1.5, f: [c * 1.02, c * 1.12, c * 1.1, c * .95], a: 1, h2: .05, br: .025, fm: [13.5, .018], am: [13.5, .55], at0: .12, rel: .4 }, r); return t + 1.85; },
  buzzard(o, r) { const c = J(r, 2.6, .06); syl(o, .02, { d: .85 + r() * .3, f: [c * .82, c, c * .93, c * .8, c * .66], a: 1, h2: .22, h3: .08, br: .05, at0: .06, rel: .5 }, r); return 1.3; },
  woodpecker(o, r) { let t = .02, g = .068; const n = 11 + r() * 5 | 0, b = [J(r, 620, .1), J(r, 1050, .1), J(r, 1720, .1)]; for (let i = 0; i < n; i++) { const a = (1 - i / n) ** .5; b.forEach((f, k) => { const d = 90 + 60 * k, s = t * SR | 0; for (let q = 0; q < 2400; q++) o[s + q] += a * [.9, 1, .5][k] * Math.sin(TAU * f * q / SR) * Math.exp(-d * q / SR); }); t += g; g *= .965; } return t + .1; },
  // insects, amphibians
  fieldCricket(o, r) { const c = J(r, 4.7, .05); let t = .01; for (let k = 0; k < 4; k++) { syl(o, t, { d: .021, f: [c * .99, c * 1.005, c * .985], a: .7 + .1 * k, h2: .1, h3: .03, br: .004, at0: .3, rel: .4 }, r); t += .037; } return t + .02; },
  treeCricket(o, r) { const c = J(r, 2.9, .06); let t = .01; for (let k = 0; k < 8; k++) { syl(o, t, { d: .014, f: [c, c * .995], a: .55 + .06 * k, h2: .06, at0: .35, rel: .45 }, r); t += .0195; } return t + .02; },
  treeFrog(o, r) { const c = J(r, 2.3, .06); let t = .01; const n = 3 + r() * 6 | 0; for (let k = 0; k < n; k++) { for (let q = 0; q < 9; q++) { const e = Math.sin(Math.PI * (q + 1) / 10); syl(o, t + q * .0085, { d: .0075, f: [c, c * .97], a: e, h2: .1, h3: .05, at0: .1, rel: .7 }, r); syl(o, t + q * .0085, { d: .0075, f: [c * .46, c * .45], a: e * .5, at0: .1, rel: .7 }, r); } t += J(r, .24, .04); } return t; },
  pondFrog(o, r) { const n = 1 + r() * 3 | 0; let t = .01; for (let k = 0; k < n; k++) { const d = .32 + r() * .2, m = d * SR | 0, F = [new SVF(620, 9), new SVF(1560, 14), new SVF(2450, 9)]; let ph = 0; for (let i = 0; i < m; i++) { const x = i / m, e = Math.sin(Math.PI * x ** .7); ph += (48 + 34 * e) / SR; const p = ph % 1; const ex = p < .12 ? Math.sin(Math.PI * p / .12) - .5 : 0; if (!(i & 63)) { F[0].set(600 + 60 * e, 9); F[1].set(1500 + 120 * e, 14); F[2].set(2300 + 340 * e, 9); }
        o[(t * SR | 0) + i] += e * (F[0].run(ex) + .8 * F[1].run(ex) + .35 * F[2].run(ex)); } t += d + .18 + r() * .25; } return t; },
  bumblebee(o, r) { const f0 = J(r, 172, .08), n = 5.5 * SR; let ph = 0, w = 0; for (let i = 0; i < n; i++) { w += (gauss(r) - w) * .0004; const x = i / n, F = f0 * (1 + w * 2.2 + .03 * Math.sin(TAU * .7 * i / SR)); ph += F / SR; const p = ph % 1; o[i] += (Math.sin(Math.PI * x) ** .7) * (((1 - p) ** 2 - .33) + .25 * Math.sin(TAU * 2 * ph)); } return 5.5; },
};
export const SPECIES = Object.keys(S);
export function phrase(sp, seed) { const r = rng(seed), o = new Float32Array(13 * SR), end = S[sp](o, r); return normHit(o.slice(0, Math.min(o.length, (end + .05) * SR | 0)), -23); }
```

### src/audio/steps.js

```js
// FILE: src/audio/steps.js   footstep(surface, seed, {pace, weight}) -> Float32Array, heel contact at sample 0
import { SR, TAU, clamp, dB, rng, gauss, SVF, ring, grains, bubbles, scaleRMS, normHit } from './dsp.js';
// Farnell ground-reaction curve P(x) = 1.5 (x - x^3)(1 - x), peak-normalised (max .302 at x = .40). Heel, ball, toe windows = Farnell foot patch.
const P = x => x <= 0 || x >= 1 ? 0 : 1.5 * (x - x * x * x) * (1 - x) / .3018;
const grf = (T, heel, ball, toe) => t => { const x = t / T; return Math.min(1, heel * P(x * 3) + ball * P((x - .125) / .75) + toe * P((x - .6667) * 3)); };
// thud [f0, f1, tau s, gain]  noise [HP, LP, gain, power]  gr [[rate, f0, f1, Q, pow, gain] ...]  modes [[f, tau, gain] ...]  tick = hard-contact transient gain
export const SURF = {
  grass:     { roll: [1, .38, .5],  thud: [88, 52, .028, .32], noise: [1300, 7500, .55, 1.4], gr: [[900, 2000, 6500, 2, 2, .45]], T: 1 },
  tallGrass: { roll: [.9, .6, .7],  thud: [84, 52, .028, .22], noise: [1100, 8500, .95, 1.1], gr: [[1500, 1800, 7500, 2, 2, .55]], T: 1.25 },
  moss:      { roll: [1, .35, .3],  thud: [84, 52, .036, .34], noise: [220, 1500, .50, 1.3], gr: [[300, 700, 2600, 1.5, 3, .30]], T: 1 },
  leaves:    { roll: [1, .5, .65],  thud: [90, 54, .026, .22], noise: [2200, 11000, .18, 1.2], gr: [[1500, 1700, 9000, 3, 3, .9], [240, 650, 1900, 1.2, 3, .8]], T: 1.1 },
  needles:   { roll: [1, .42, .45], thud: [86, 52, .032, .30], noise: [900, 5200, .35, 1.3], gr: [[500, 1500, 6000, 2, 3, .35], [25, 1800, 5200, 7, 1.5, .8]], T: 1 },
  dirt:      { roll: [1, .38, .45], thud: [108, 62, .030, .42], noise: [280, 2600, .48, 1.4], gr: [[420, 900, 3800, 1.5, 3, .50]], T: 1 },
  gravel:    { roll: [1, .5, .7],   thud: [115, 66, .020, .26], noise: [700, 6500, .12, 1.3], gr: [[2000, 2800, 8600, 6, 3, .85], [420, 900, 2600, 4, 3, .75]], T: 1.05 },
  stone:     { roll: [1, .18, .4],  thud: [165, 92, .013, .55], noise: [1500, 6500, .10, 1.2], gr: [[90, 2500, 7000, 3, 3, .30]], modes: [[415, .010, .30], [1130, .007, .30], [2350, .005, .22]], tick: .5, T: .85 },
  wood:      { roll: [1, .3, .4],   thud: [128, 92, .026, .18], noise: [400, 3200, .12, 1.2], gr: [[60, 1500, 4500, 3, 3, .15]], modes: [[95, .080, .08], [134, .070, .15], [189, .060, .22], [312, .045, .48], [540, .030, .55], [910, .018, .50], [1480, .010, .40]], tick: .55, T: .9 },
  mud:       { roll: [.9, .55, .6], thud: [84, 48, .044, .32], noise: [120, 1500, .40, 1.2], gr: [], wet: { rate: 420, rmin: .0016, rmax: .011, a: .55, suck: 1 }, T: 1.2 },
  shallows:  { roll: [1, .6, .7],   thud: [90, 45, .030, .25], noise: [600, 6000, .60, 1.0], gr: [], wet: { rate: 5200, rmin: .0004, rmax: .007, a: .85, tail: .45 }, T: 1.3 },
  sand:      { roll: [1, .45, .5],  thud: [86, 50, .030, .28], noise: [450, 4600, .55, 1.2], gr: [[3500, 2600, 7600, 1.5, 2, .30]], T: 1.15 },
};
export function footstep(surface, seed, { pace = 1, weight = 1 } = {}) {
  const p = SURF[surface], r = rng(seed), j = (x, k = .1) => x * (1 + (r() * 2 - 1) * k), T = .40 * p.T / Math.max(.7, pace);
  const o = new Float32Array((T + .32 + (p.wet?.tail || 0)) * SR | 0), n = o.length, g = grf(T, j(p.roll[0]), j(p.roll[1], .25), j(p.roll[2], .3)), wrap = false;
  { const [f0, f1, tau, a] = p.thud; let ph = 0; const F0 = j(f0, .08), F1 = j(f1, .08), A = a * weight; for (let i = 0; i < n; i++) { const t = i / SR; ph += TAU * (F1 + (F0 - F1) * Math.exp(-t / .014)) / SR; o[i] += A * Math.min(1, t / .0025) * Math.sin(ph) * Math.exp(-t / tau);
      const u = t - T * .74; if (u > 0) o[i] += A * .16 * p.roll[2] * Math.min(1, u / .004) * Math.sin(TAU * F1 * 1.15 * u) * Math.exp(-u / tau); } }
  { const [hp, lp, a, pw] = p.noise, H = new SVF(j(hp), .7), L = new SVF(j(lp), .7), W = new SVF(6 + 8 * r(), .7); for (let i = 0; i < n; i++) { const t = i / SR, e = g(t) ** pw; W.run(gauss(r)); const flutter = clamp(1 + 14 * W.lp, .25, 2); H.run(gauss(r)); L.run(H.hp); o[i] += a * .55 * e * flutter * L.lp; } }
  for (const [rate, f0, f1, Q, pow, a] of p.gr) grains(o, { rate, f0, f1, Q, pow, gain: a, env: t => g(t) ** 1.3, dur: T, wrap }, r);
  for (const [f, tau, a] of p.modes || []) { const f1 = j(f, .05); ring(o, 0, f1, 1 / tau, a * weight, 0, wrap); ring(o, T * .74 * SR, j(f1, .02), 1 / tau, a * .22 * p.roll[2], 0, wrap); }
  if (p.tick) { const q = new SVF(j(3000, .2), .9); for (let i = 0; i < 260; i++) o[i] += p.tick * q.run(gauss(r)) * Math.exp(-i / 55); }
  if (p.wet) { const w = p.wet, D = T + (w.tail || 0), a = w.a * weight; for (let i = 0, m = w.rate * D | 0; i < m; i++) { const t = r() * D, e = t < T ? g(t) : .22 * Math.exp(-(t - T) / .13); if (r() > e + .05) continue;
      const R = (w.rmin ** -1.2 + r() * (w.rmax ** -1.2 - w.rmin ** -1.2)) ** (-1 / 1.2); ring(o, t * SR, 3 / R, .13 / R + .0072 * R ** -1.5, a * r() ** 2.5 * (R / w.rmax) ** .5 * (.3 + e), r() > .7 ? .12 : 0, wrap); }
    if (w.suck) for (let k = 0; k < 3; k++) { const R = .007 + r() * .008; ring(o, (T * (.72 + .1 * k)) * SR, 3 / R, 2.2 * (.13 / R + .0072 * R ** -1.5), a * .5, .7, wrap); } }
  for (let i = 0; i < 480; i++) o[n - 1 - i] *= i / 480;
  return normHit(o, -23);
}
export function drip(seed, { deep = .5 } = {}) {                        // cave drip: tick, main bubble, 1 to 3 satellites
  const r = rng(seed), o = new Float32Array(.6 * SR | 0), R = .0019 + .0045 * deep * (.6 + .8 * r()), z = R => .13 / R + .0072 * R ** -1.5;
  ring(o, 0, 5200 + 2500 * r(), 900, .12, 0, false); ring(o, (.012 + .02 * r()) * SR, 3 / R, z(R), 1, .1, false);
  for (let k = 0, m = 1 + r() * 3 | 0; k < m; k++) { const q = R * (.25 + .45 * r()); ring(o, (.03 + .12 * r()) * SR, 3 / q, z(q), .12 + .3 * r(), .1, false); }
  return normHit(o, -23);
}
```

### src/audio/spaces.js

```js
// FILE: src/audio/spaces.js   generated impulse responses. impulse(space, seed) -> [L, R] with unit energy (use ConvolverNode with disableNormalization: true)
import { SR, TAU, clamp, dB, rng, SVF } from './dsp.js';
// rt = RT60 s at [125, 500, 2k, 6k]; dens = echoes/s; grow: 1 = density rises like a room, 0 = constant (forest); early = [ms, dB, pan] taps; width 0..1
export const SPACES = {
  open:   { len: 1.4, rt: [.30, .25, .20, .12], pre: .006, dens: 260, grow: 0, tail: -14, width: 1, early: [[180, -20, -.7], [415, -23, .8], [760, -27, -.2]], lp: 2600 },
  forest: { len: 1.9, rt: [1.1, 1.5, 1.3, .55], pre: .018, dens: 900, grow: 0, tail: 0, width: 1, early: [[23, -9, .5], [41, -10, -.7], [67, -12, .2]], lp: 6000 },
  valley: { len: 3.0, rt: [1.6, 1.9, 1.3, .5], pre: .09, dens: 420, grow: 0, tail: -4, width: 1, early: [[340, -8, -.8], [610, -11, .7], [980, -14, .1], [1450, -18, -.4]], lp: 3200 },
  lake:   { len: 2.2, rt: [1.2, 1.4, 1.1, .5], pre: .05, dens: 300, grow: 0, tail: -5, width: 1, early: [[9, -10, 0], [260, -13, .6], [520, -17, -.6]], lp: 4200 },
  cave:   { len: 3.6, rt: [3.4, 3.0, 2.0, .9], pre: .012, dens: 1400, grow: 1, tail: 0, width: 1, early: [[14, -4, -.4], [22, -5, .5], [37, -6, -.1], [58, -8, .3]], lp: 7000 },
  mine:   { len: 2.0, rt: [1.9, 1.6, 1.1, .6], pre: .004, dens: 1800, grow: 1, tail: 0, width: .6, early: [[5, -2, -.8], [7, -3, .8], [12, -5, -.6], [16, -6, .6]], lp: 6500, tube: [92, 138, 205] },
  ruin:   { len: 1.2, rt: [.8, .8, .65, .4], pre: .007, dens: 1300, grow: 1, tail: -4, width: .9, early: [[12, -5, -.6], [19, -6, .7], [33, -8, -.2], [47, -10, .4]], lp: 7500 },
};
export function impulse(space, seed = 1) {
  const p = SPACES[space], r = rng(seed * 31 + 7), n = p.len * SR | 0, ch = [new Float32Array(n), new Float32Array(n)], k = 6.9078;
  const X = [250, 1000, 3500];                                          // 3 first-order-ish splits into 4 bands, each with its own decay
  ch.forEach((o, c) => { const raw = new Float32Array(n); let t = p.pre;
    while (t < p.len) { const d = p.dens * (p.grow ? clamp((t / .08) ** 2, .15, 6) : 1); t += -Math.log(1 - r()) / d; const i = t * SR | 0; if (i < n) raw[i] += (r() < .5 ? -1 : 1) * (.4 + .6 * r()) / Math.sqrt(d); }
    const f = X.map(x => new SVF(x, .6)), L = new SVF(p.lp, .6), g = dB(p.tail);
    for (let i = 0; i < n; i++) { const t = i / SR; let x = raw[i], y = 0; for (let b = 0; b < 3; b++) { f[b].run(x); y += f[b].lp * Math.exp(-k * t / p.rt[b]); x -= f[b].lp; } y += x * Math.exp(-k * t / p.rt[3]); L.run(y); o[i] = L.lp * g * 12; } });
  if (p.width < 1) for (let i = 0; i < n; i++) { const m = (ch[0][i] + ch[1][i]) / 2, s = (ch[0][i] - ch[1][i]) / 2 * p.width; ch[0][i] = m + s; ch[1][i] = m - s; }
  let e = 0; for (const o of ch) for (const x of o) e += x * x; const g0 = 1 / Math.sqrt(e / 2 + 1e-20) * Math.max(.05, dB(p.tail)); for (const o of ch) for (let i = 0; i < n; i++) o[i] *= g0;
  for (const [ms, a, pan] of p.early) { const i = ms / 1000 * SR | 0, L = new SVF(p.lp * 1.2, .6), R = new SVF(p.lp * 1.2, .6), A = dB(a) * .5; for (let q = 0; q < 200 && i + q < n; q++) { L.run(q ? 0 : 1); R.run(q ? 0 : 1); ch[0][i + q] += L.lp * 6 * A * Math.sqrt((1 - pan) / 2); ch[1][i + q] += R.lp * 6 * A * Math.sqrt((1 + pan) / 2); } }
  for (const f of p.tube || []) for (let i = 0; i < n; i++) { const t = i / SR, v = .0025 * Math.sin(TAU * f * t) * Math.exp(-t * 4); ch[0][i] += v; ch[1][i] += v; }
  e = 0; for (const o of ch) for (const x of o) e += x * x; const G = 1 / Math.sqrt(e / 2); for (const o of ch) { for (let i = 0; i < n; i++) o[i] *= G; for (let i = 0; i < 960; i++) o[n - 1 - i] *= i / 960; }
  return ch;
}
```

### src/audio/bake.worker.js

```js
// FILE: src/audio/bake.worker.js   (Vite: new Worker(new URL('./bake.worker.js', import.meta.url), { type: 'module' }))
import { bake } from './beds.js'; import { phrase } from './fauna.js'; import { footstep, drip } from './steps.js'; import { impulse } from './spaces.js';
const FN = { bake: a => [bake(...a)], phrase: a => [phrase(...a)], step: a => [footstep(...a)], drip: a => [drip(...a)], ir: a => impulse(...a) };
self.onmessage = ({ data: { id, fn, args } }) => { const ch = FN[fn](args); self.postMessage({ id, ch }, ch.map(c => c.buffer)); };
```

### src/audio/engine.js

```js
// FILE: src/audio/engine.js
const SR = 48000, LISTENER = ['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'], PANNER = ['positionX', 'positionY', 'positionZ', 'orientationX', 'orientationY', 'orientationZ'];
const clampE = (x, a, b) => Math.min(b, Math.max(a, x)), g10 = x => 10 ** (x / 20), rnd = (a, b) => a + Math.random() * (b - a);
export const airLP = d => clampE(4300 * (Math.max(d, 1) * 1.5 / 100) ** -.6, 650, 20000);          // Hz, ISO 9613-1 fit, distance exaggerated x1.5
export function ridge(ax, ay, az, bx, by, bz, heightAt) {                                          // extra metres of path over the worst terrain bump, 0 = line of sight
  const D = Math.hypot(bx - ax, by - ay, bz - az) || 1; let best = 0;
  for (let k = 1; k < 12; k++) { const t = k / 12, h = heightAt(ax + (bx - ax) * t, az + (bz - az) * t) + .3 - (ay + (by - ay) * t); if (h > 0) best = Math.max(best, Math.hypot(D * t, h) + Math.hypot(D * (1 - t), h) - D); }
  return best; }
export const maekawa = delta => delta <= 0 ? 0 : Math.min(20, 10 * Math.log10(3 + 20 * 2 * delta * 500 / 343));   // dB at 500 Hz

export class NatureAudio {
  constructor(world) {                                                                             // world: { heightAt(x,z), wind(x,z,t) -> {u, dx, dz}, surfaceAt(x,z) }
    this.w = world; this.ctx = null; this.buf = new Map(); this.voices = []; this.emitters = []; this.job = new Map(); this.id = 0; this.rr = 0; this.lastStep = null; this.still = 0; this.L = { x: 0, y: 0, z: 0, fx: 0, fz: -1, vx: 0, vz: 0 };
    this.worker = new Worker(new URL('./bake.worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data: { id, ch } }) => { this.job.get(id)(ch); this.job.delete(id); };
  }
  ask(fn, ...args) { return new Promise(res => { this.job.set(++this.id, res); this.worker.postMessage({ id: this.id, fn, args }); }); }
  async get(key, fn, ...args) { if (this.buf.has(key)) return this.buf.get(key); const p = this.ask(fn, ...args).then(ch => this.toBuffer(ch)); this.buf.set(key, p); const b = await p; this.buf.set(key, b); return b; }
  toBuffer(ch) { const b = new AudioBuffer({ length: ch[0].length, numberOfChannels: ch.length, sampleRate: SR }); ch.forEach((c, i) => b.copyToChannel(c, i)); return b; }   // no context needed: bake during the loading screen

  start() {                                                                                        // call inside the first click / key handler (installed desktop PWA may call it on load)
    if (this.ctx) { this.ctx.resume(); return; }
    const c = this.ctx = new AudioContext({ sampleRate: SR, latencyHint: 'balanced' }), G = v => { const g = c.createGain(); g.gain.value = v; return g; };
    for (const k of LISTENER) c.listener[k].automationRate = 'k-rate';                             // REQUIRED, see section 3.2
    this.bus = { bed: G(1), water: G(1), fauna: G(1), foot: G(1) }; this.world = G(1); this.wetIn = G(1);
    const hp = new BiquadFilterNode(c, { type: 'highpass', frequency: 32, Q: .7 }); this.voiceEQ = new BiquadFilterNode(c, { type: 'peaking', frequency: 2500, Q: .6, gain: 0 }); this.master = G(0);
    const lim = new DynamicsCompressorNode(c, { threshold: -3, ratio: 20, knee: 0, attack: .002, release: .12 }), trim = G(.821);     // Chrome adds +1.71 dB makeup at these settings
    for (const b of Object.values(this.bus)) b.connect(this.world); this.world.connect(hp).connect(this.voiceEQ).connect(this.master).connect(lim).connect(trim).connect(c.destination);
    this.rev = [0, 1].map(() => { const v = new ConvolverNode(c, { disableNormalization: true }), g = G(0); this.wetIn.connect(v); v.connect(g).connect(this.world); return { v, g, space: null }; }); this.ri = 0;
    this.master.gain.setTargetAtTime(1, c.currentTime + .05, 1.2);                                  // 3 to 4 s fade in, never a pop
    for (let i = 0; i < 24; i++) this.voices.push(this.voice(i < 10 ? 'HRTF' : 'equalpower'));
    document.addEventListener('visibilitychange', () => { clearTimeout(this.sus); const t = c.currentTime; if (document.hidden && !this.keepAlive) { this.master.gain.setTargetAtTime(0, t, .15); this.sus = setTimeout(() => c.suspend(), 1200); } else { c.resume(); this.master.gain.setTargetAtTime(1, t, .5); } });
    c.onstatechange = () => { if (c.state === 'interrupted' || (c.state === 'suspended' && !document.hidden)) c.resume().catch(() => {}); };
  }
  voice(model) { const c = this.ctx, lp = new BiquadFilterNode(c, { type: 'lowpass', Q: .5 }), g = new GainNode(c, { gain: 0 }), p = new PannerNode(c, { panningModel: model, distanceModel: 'inverse', rolloffFactor: 0 }), s = new GainNode(c, { gain: 0 });
    lp.frequency.automationRate = 'k-rate'; for (const k of PANNER) p[k].automationRate = 'k-rate'; lp.connect(g).connect(p); lp.connect(s).connect(this.wetIn); return { model, lp, g, p, s, src: null, until: 0, em: null, occ: 0, occT: 0 }; }
  free(model) { const t = this.ctx.currentTime, ok = v => !v.em && v.until < t; return this.voices.find(v => ok(v) && v.model === model) || this.voices.find(ok); }
  // place a voice: e = { x, y, z, ref, p (1 point, .5 line), lufs, wet }
  place(v, e, gainDb = 0, tau = .06) { const t = this.ctx.currentTime, L = this.L, d = Math.hypot(e.x - L.x, e.y - L.y, e.z - L.z), dry = (e.ref / Math.max(d, e.ref)) ** (e.p ?? 1), A = maekawa(v.occ), lin = g10(e.lufs + 23 + gainDb);
    v.lp.frequency.setTargetAtTime(Math.min(airLP(d), v.occ > .01 ? clampE(343 / (2 * v.occ), 500, 20000) : 20000), t, tau); v.g.gain.setTargetAtTime(lin * dry * g10(-A), t, tau);
    v.s.gain.setTargetAtTime(lin * Math.sqrt(dry) * g10(-A * .5) * (e.wet ?? .35) * (this.wetK ?? 1), t, tau);
    const k = d < 2.5 ? 2.5 / Math.max(d, .01) : 1;                                                 // never let a source sit inside the head
    v.p.positionX.setTargetAtTime(L.x + (e.x - L.x) * k, t, .03); v.p.positionY.setTargetAtTime(L.y + (e.y - L.y) * k, t, .03); v.p.positionZ.setTargetAtTime(L.z + (e.z - L.z) * k, t, .03); }
  snap(v, e) { v.p.positionX.value = e.x; v.p.positionY.value = e.y; v.p.positionZ.value = e.z; }
  async shot(e, key, fn, ...args) { const b = key ? await this.get(key, fn, ...args) : this.toBuffer(await this.ask(fn, ...args)); if (this.ctx?.state !== 'running') return 0; const v = this.free(e.model || 'HRTF'); if (!v) return 0;
    const bus = this.bus[e.bus || 'fauna']; v.p.disconnect(); v.p.connect(bus); v.occ = ridge(this.L.x, this.L.y, this.L.z, e.x, e.y, e.z, this.w.heightAt); this.snap(v, e); this.place(v, e, 0, .001);
    const s = new AudioBufferSourceNode(this.ctx, { buffer: b, playbackRate: e.rate || 1 }), t = this.ctx.currentTime + .02 + (e.delay || 0); s.connect(v.lp); s.start(t); v.until = t + b.duration + .1; v.shot = e; s.onended = () => { s.disconnect(); v.shot = null; }; return b.duration; }

  // ---- looping emitters: { bed, x,y,z, ref, p, lufs, wet, bus, wind: chi|0, strouhal: bool, model } ----
  add(e) { e.start = Math.random(); this.emitters.push(e); return e; }
  score(e) { const d = Math.hypot(e.x - this.L.x, e.y - this.L.y, e.z - this.L.z); return e.lufs + 20 * Math.log10((e.ref / Math.max(d, e.ref)) ** (e.p ?? 1)) + (e.v ? 3 : 0); }
  manageLoops(max = 12) { const want = new Set(this.emitters.map(e => [this.score(e), e]).filter(x => x[0] > -62).sort((a, b) => b[0] - a[0]).slice(0, max).map(x => x[1])), t = this.ctx.currentTime;
    for (const v of this.voices) if (v.em && !want.has(v.em)) { v.g.gain.setTargetAtTime(0, t, .25); v.s.gain.setTargetAtTime(0, t, .25); const s = v.src; s.stop(t + 1.5); s.onended = () => s.disconnect(); v.em.v = null; v.em = null; v.until = t + 1.6; }
    for (const e of want) if (!e.v) { const b = this.buf.get('bed:' + e.bed); if (!(b instanceof AudioBuffer)) { this.get('bed:' + e.bed, 'bake', e.bed, 1); continue; } const v = this.free(e.model || 'equalpower'); if (!v) break;
      v.p.disconnect(); v.p.connect(this.bus[e.bus || 'water']); const s = v.src = new AudioBufferSourceNode(this.ctx, { buffer: b, loop: true, playbackRate: e.rate || 1 }); s.connect(v.lp); s.start(t, e.start * b.duration); v.em = e; e.v = v; v.occ = 0; this.snap(v, e); } }

  // ---- head-locked stereo beds from one mono loop (two playheads = decorrelated ears) ----
  async bed(name, lufs, chi = 0) { const b = await this.get('bed:' + name, 'bake', name, 1), c = this.ctx, m = new ChannelMergerNode(c, { numberOfInputs: 2 }), lp = new BiquadFilterNode(c, { type: 'lowpass', frequency: 20000, Q: .5 }), g = new GainNode(c, { gain: 0 }); lp.frequency.automationRate = 'k-rate';
    const ear = [0, 1].map(i => { const s = new AudioBufferSourceNode(c, { buffer: b, loop: true }), q = new GainNode(c); s.connect(q).connect(m, 0, i); s.start(0, b.duration * (.13 + .47 * i)); return { s, q }; }); m.connect(lp).connect(g).connect(this.bus.bed); return { g, lp, ear, lufs, chi, on: 0 }; }
  setBed(b, w, dbOff = 0, tau = .25) { b.g.gain.setTargetAtTime(w <= .001 ? 0 : g10(b.lufs + 23 + dbOff) * w, this.ctx.currentTime, tau); }   // w = biome weight, amplitude

  async setSpace(space, wet = 1) { if (this.space === space) { this.wetK = wet; return; } this.space = space; const b = await this.get('ir:' + space, 'ir', space, 1); if (this.space !== space) return; const n = this.rev[1 - this.ri], o = this.rev[this.ri], t = this.ctx.currentTime;
    if (n.busy > t) { setTimeout(() => { this.space = null; this.setSpace(space, wet); }, 1000); return; } n.v.buffer = b; n.g.gain.setTargetAtTime(1, t + .03, .5); o.g.gain.setTargetAtTime(0, t + .03, .5); o.busy = n.busy = t + 2.6; this.ri = 1 - this.ri; this.wetK = wet; }

  async footstep(surface, foot, { pace = 1, lufs = -27, when = 0 } = {}) { const K = 10; let i; do i = Math.random() * K | 0; while (i === this.lastStep); this.lastStep = i; const key = `st:${surface}:${pace > 1.3 ? 1 : 0}:${i}`, b = this.buf.get(key);
    if (!(b instanceof AudioBuffer)) { this.get(key, 'step', surface, i * 97 + 13, { pace: pace > 1.3 ? 1.6 : 1 }); return; } const c = this.ctx, s = new AudioBufferSourceNode(c, { buffer: b, playbackRate: rnd(.96, 1.04) }), g = new GainNode(c, { gain: g10(lufs + 23 + rnd(-1.5, 1.5)) }), p = new StereoPannerNode(c, { pan: foot * .16 }), w = new GainNode(c, { gain: .22 * (this.wetK ?? 1) });
    s.connect(g); g.connect(p).connect(this.bus.foot); g.connect(w).connect(this.wetIn); s.start(Math.max(c.currentTime, when)); s.onended = () => { s.disconnect(); g.disconnect(); p.disconnect(); w.disconnect(); };
    this.buf.delete(key); this.get(key, 'step', surface, Math.random() * 1e9 | 0, { pace: pace > 1.3 ? 1.6 : 1 }); }          // replace the used variant: no step is ever heard twice

  update(dt, cam, now) {                                                                           // cam: { x,y,z, fx,fy,fz (unit forward), ux,uy,uz, vx,vz }
    const c = this.ctx; if (!c || c.state !== 'running') return; const l = c.listener, t = c.currentTime, S = (k, v) => l[k].setTargetAtTime(v, t, .015); Object.assign(this.L, cam);
    S('positionX', cam.x); S('positionY', cam.y); S('positionZ', cam.z); S('forwardX', cam.fx); S('forwardY', cam.fy); S('forwardZ', cam.fz); S('upX', cam.ux); S('upY', cam.uy); S('upZ', cam.uz);
    if ((this.tick = (this.tick || 0) + dt) > .5) { this.tick = 0; this.manageLoops(); }
    const v0 = this.voices[this.rr = (this.rr + 1) % this.voices.length], e0 = v0.em || v0.shot; if (e0) { const o = ridge(cam.x, cam.y, cam.z, e0.x, e0.y, e0.z, this.w.heightAt); v0.occ += (o - v0.occ) * .5; }   // one raycast per frame
    for (const v of this.voices) { const e = v.em || v.shot; if (!e) continue; let db = 0; if (e.wind) { const U = Math.max(.3, this.w.wind(e.x, e.z, now).u); db = clampE(20 * e.wind * Math.log10(U / 4), -40, 12); if (e.strouhal && v.src) v.src.playbackRate.setTargetAtTime(clampE(U / 4, .6, 1.7), t, .25); } this.place(v, e, db); }
    if (this.earWind) { const W = this.w.wind(cam.x, cam.z, now), rx = W.dx * W.u - cam.vx, rz = W.dz * W.u - cam.vz, U = Math.hypot(rx, rz), side = U > .01 ? (rx * -cam.fz + rz * cam.fx) / U : 0;   // side > 0: air moves toward listener's right, so the LEFT ear is upwind
      this.setBed(this.earWind, 1, clampE(40 * Math.log10(Math.max(U, .3) / 4), -30, 9) + (this.earBias || 0), .12); this.earWind.lp.frequency.setTargetAtTime(220 + 110 * U, t, .15); this.earWind.ear[0].q.gain.setTargetAtTime(g10(3.5 * side), t, .1); this.earWind.ear[1].q.gain.setTargetAtTime(g10(-3.5 * side), t, .1); }
  }
  narration(on) { const t = this.ctx.currentTime; this.voiceEQ.gain.setTargetAtTime(on ? -5 : 0, t, .4); this.bus.fauna.gain.setTargetAtTime(on ? .56 : 1, t, .4); this.bus.foot.gain.setTargetAtTime(on ? .63 : 1, t, .4); }
}
```

### src/audio/director.js

```js
// FILE: src/audio/director.js   biome table, singers, whistle, steps glue
// bed: [name, LUFS, chi]   sect: tree-canopy voice per compass sector [bed, LUFS, chi, strouhal]   sing: [species, LUFS at 8 m, mean gap s, minDist, maxDist, height m, period]   space: [ir, wet]
const D = 'day', N = 'night', A = 'any', K = 'dusk';
export const BIOMES = {
  meadow:   { bed: [['air', -40, 0], ['grass', -33, 1.6], ['meadowBuzz', -46, 0]], sing: [['skylark', -31, 6, 45, 110, 55, D], ['bumblebee', -40, 40, 2, 5, .6, D], ['fieldCricket', -34, .42, 6, 40, .1, K]], space: ['open', .30] },
  hills:    { bed: [['air', -40, 0], ['dryGrass', -34, 1.6]], sing: [['buzzard', -30, 55, 60, 160, 70, D], ['chiffchaff', -31, 16, 40, 90, 8, D], ['fieldCricket', -35, .45, 8, 45, .1, K]], space: ['open', .30] },
  birch:    { bed: [['air', -42, 0]], sect: ['birch', -31, 1.8, 0], sing: [['willowWarbler', -28, 9, 14, 55, 9, D], ['robin', -29, 7, 10, 40, 5, A], ['greatTit', -29, 12, 15, 60, 8, D], ['woodpecker', -28, 70, 50, 120, 10, D], ['tawnyOwl', -29, 50, 60, 140, 9, N]], space: ['forest', .50] },
  pine:     { bed: [['air', -40, 0]], sect: ['pine', -30, 1.8, 1], sing: [['chaffinch', -28, 10, 14, 60, 10, D], ['woodPigeon', -29, 26, 25, 80, 12, D], ['robin', -30, 10, 12, 45, 5, A], ['tawnyOwl', -29, 45, 60, 140, 10, N]], space: ['forest', .55] },
  mist:     { bed: [['air', -39, 0]], sect: ['spruce', -36, 1.5, 1], sing: [['robin', -31, 14, 14, 45, 5, A], ['blackbird', -30, 11, 25, 70, 8, A], ['woodPigeon', -31, 40, 40, 90, 12, D]], space: ['forest', .80] },
  lake:     { bed: [['air', -40, 0]], sect: ['aspen', -36, 2.2, 0], sing: [['cuckoo', -27, 45, 110, 220, 12, D], ['blackbird', -29, 9, 25, 70, 8, D], ['treeFrog', -32, 2.2, 15, 60, .2, N], ['pondFrog', -33, 5, 12, 50, .1, K]], space: ['lake', .45] },
  pond:     { bed: [['air', -42, 0]], sect: ['birch', -37, 1.8, 0], sing: [['pondFrog', -31, 4, 5, 25, .1, A], ['treeFrog', -33, 2.5, 6, 30, .4, N], ['robin', -31, 9, 12, 40, 5, A]], space: ['forest', .50] },
  garden:   { bed: [['air', -42, 0]], sect: ['spruce', -35, 1.5, 1], sing: [['robin', -30, 9, 10, 35, 4, A], ['blackbird', -30, 9, 15, 50, 6, A]], space: ['ruin', .30] },
  ridge:    { bed: [['air', -40, 0], ['dryGrass', -37, 1.8]], sing: [['buzzard', -29, 28, 60, 180, 40, D]], space: ['valley', .55], earWind: 6 },
  cave:     { bed: [['air', -46, 0]], sing: [], space: ['cave', 1], earWind: -30, drips: 5 },
  mine:     { bed: [['air', -45, 0]], sing: [], space: ['mine', 1], earWind: -30, drips: 3 },
  ancient:  { bed: [['air', -42, 0]], sect: ['oak', -28, 1.8, 0], sing: [['blackbird', -29, 9, 10, 30, 22, A], ['woodPigeon', -29, 22, 12, 30, 26, D], ['robin', -31, 11, 8, 25, 12, A]], space: ['forest', .70] },
};
export class Director {
  constructor(engine, world) { Object.assign(this, { e: engine, w: world, beds: new Map(), singers: new Map(), hush: 0, quiet: 0 }); }
  async init() { this.e.earWind = await this.e.bed('windBody', -38, 2); for (const b of Object.values(BIOMES)) for (const [n, l, chi] of b.bed) if (!this.beds.has(n)) this.beds.set(n, await this.e.bed(n, -23, chi)); }
  // weights: { biome: 0..1 } summing to 1. hour 0..24. speed m/s
  update(dt, cam, weights, hour, speed, now) {
    const e = this.e; if (e.ctx?.state !== 'running') return; const U = Math.max(.3, this.w.wind(cam.x, cam.z, now).u);
    const lin = new Map(); let ear = 0; for (const [b, w] of Object.entries(weights)) { const B = BIOMES[b]; if (!B || w < .01) continue; ear += w * (B.earWind || 0); for (const [n, l, chi] of B.bed) lin.set(n, (lin.get(n) || 0) + w * w * 10 ** ((l + (chi ? Math.max(-14, Math.min(9, 20 * chi * Math.log10(U / 4))) : 0)) / 10)); }   // power sum: equal-power biome blending
    for (const [n, b] of this.beds) e.setBed(b, 1, 10 * Math.log10((lin.get(n) || 0) + 1e-9) - b.lufs, .5);
    const top = Object.entries(weights).sort((a, b) => b[1] - a[1])[0][0], B = BIOMES[top]; e.setSpace(B.space[0], B.space[1]); e.earBias = ear;
    this.hush = Math.max(0, Math.max(this.hush - dt / 9, speed > 3.2 ? 1 : 0)); this.quiet = speed < .15 ? this.quiet + dt : 0;                 // running silences animals for 9 s; standing still lets them come back closer
    const near = 1 - .45 * Math.min(1, this.quiet / 45), P = hour > 6 && hour < 18.5 ? D : hour < 5 || hour > 21 ? N : K;
    for (const [sp, l, gap, r0, r1, h, per] of B.sing) { if (!(per === A || per === P || (per === K && P === N) || (P === K && per === D))) continue;
      const key = top + sp, s = this.singers.get(key) || { t: now + Math.random() * gap, n: 0 }; this.singers.set(key, s); if (now < s.t || Math.random() < this.hush) { if (now >= s.t) s.t = now + 3 + Math.random() * gap; continue; }
      if (!s.pos || s.n-- <= 0 || Math.hypot(s.pos.x - cam.x, s.pos.z - cam.z) > r1 * 1.6) { const a = Math.random() * 6.283, d = (r0 + (r1 - r0) * Math.sqrt(Math.random())) * near, x = cam.x + Math.cos(a) * d, z = cam.z + Math.sin(a) * d; s.pos = this.w.perch?.(x, z, h) || { x, y: this.w.heightAt(x, z) + h, z }; s.n = 3 + Math.random() * 8 | 0; s.seed = Math.random() * 1e6 | 0; }   // one bird keeps its perch for 3 to 10 songs
      const cr = sp === 'fieldCricket' || sp === 'treeCricket'; if (cr && Math.hypot(s.pos.x - cam.x, s.pos.z - cam.z) < 4) { s.t = now + 14; continue; }                                                    // crickets stop when you come within 4 m
      s.t = now + gap * (cr ? 1 : .6 + .9 * Math.random()) + (cr ? 0 : 2); e.shot({ ...s.pos, ref: 8, p: 1, lufs: l, wet: .5 }, cr ? 'cr' + (s.seed % 6) : null, 'phrase', sp, cr ? s.seed % 6 : (Math.random() * 1e9) | 0).then(d => { if (!cr) s.t += d; }); }
  }
}
// Aeolian whistle for ruins, mine mouths, dead branches, ridge crests. Farnell branches/wires constants, Q lowered from 60 to 28 so it breathes instead of ringing.
export async function whistle(e, pos, wind) { const c = e.ctx, b = await e.get('bed:white', 'bake', 'white', 1), s = new AudioBufferSourceNode(c, { buffer: b, loop: true }), out = new GainNode(c, { gain: g(-34 + 23) }), v = [[600, 400, .5, .12], [1000, 1000, .9, 0]].map(([f0, k, lag, off]) => { const q = new BiquadFilterNode(c, { type: 'bandpass', frequency: f0, Q: 28 }), a = new GainNode(c, { gain: 0 }); s.connect(q).connect(a).connect(out); return { q, a, f0, k, lag, off }; }); s.start();
  return { out, update(now) { for (const x of v) { const w = Math.min(1, wind(pos.x, pos.z, now - x.lag).u / 10), t = c.currentTime; x.q.frequency.setTargetAtTime(x.f0 + x.k * w, t, .12); x.a.gain.setTargetAtTime(14 * (w + x.off) ** 2 * (w > .22 ? 1 : 0), t, .2); } } }; }
const g = d => 10 ** (d / 20);
```

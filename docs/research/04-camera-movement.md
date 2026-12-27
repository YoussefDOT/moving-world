# 04 - First-person movement and GoPro-like camera

Date 2026-12-26. Target: Chrome 159, base Mac mini M4, 1920x1080 at 60 Hz, three 0.188.

Tags used below:
- **[V]** verified against a source I opened (paper abstract, vendor page, or real source code).
- **[S]** seen only in search-result excerpts. I did not open the page itself, so treat it as weaker.
- **[M]** measured by running the code in section 11 in Node at 60 fps (30 and 144 fps cross-checked).
- **[I]** inferred or chosen by me. Tune by eye.

Nothing here has been seen on screen yet. The maths is tested, the feel is not. Section 13 is the feel checklist.

---

## 1. Decisions

1. **Copy a stabilised action camera, not a human head.** Electronic stabilisation corrects rotation. It cannot remove translation. So real GoPro walking footage has a nearly fixed horizon while nearby grass and rocks still rise and slide with each step. Put the walk into *position* (3.5 cm vertical, 2.5 cm lateral) and keep rotation to a few tenths of a degree. This is the biggest single realism decision, and it is also the comfortable one.
2. **Emulate the "Linear + Horizon Lock" lens.** That lens is rectilinear, which is what a normal three.js camera already renders. No barrel distortion by default. Vertical FOV **56 degrees** (86.8 horizontal).
3. **No rolling-shutter effect.** GoPros from HERO8 on correct it in camera. Adding it would look wrong and cost a pass.
4. **Everything is a closed-form spring.** Exact at any frame rate. No `lerp(a, b, 0.1)` anywhere.
5. **Semi-fixed timestep.** Split each frame into equal substeps of at most 1/120 s. No accumulator, so no interpolation latency and no beat stutter.
6. **Velocity is itself a critically damped spring.** That gives an S-curve start, a soft stop, free head-lead into turns, and a real lateral acceleration to drive lean.
7. **Stride phase is driven by metres actually moved** after collision. Pushing into a wall produces no footsteps.
8. **Stopping is planned.** On key release, the remaining distance has a closed form. The stride is re-timed so the last foot lands as the body comes to rest.
9. **Mouse smoothing adapts to speed.** Slow drift is smoothed like a stabiliser, fast turns stay tight. "Direct" (off) must stay available.
10. **Keep energy out of 0.2 to 0.4 Hz rotation.** That band is where visually induced sickness peaks. Breathing lives there, so breathing is mostly a 3.5 mm rise, not a tilt.

---

## 2. Evidence

### 2.1 Human gait

| Fact | Value | Source |
|---|---|---|
| Vertical centre-of-mass excursion | 2.74 cm at 0.7 m/s, 4.83 cm at 1.6 m/s (peak to peak) | Orendurff 2004 [V] |
| Lateral excursion | 6.99 cm at 0.7 m/s, 3.85 cm at 1.6 m/s: it *shrinks* with speed | Orendurff 2004 [V] |
| Head motion frequency | 1.4 Hz at 0.6 m/s to 2.5 Hz at 2.2 m/s, close to 2.0 Hz from 0.8 to 1.8 m/s | Hirasaki 1999 [V] |
| Natural cadence over a whole day | 2.0 Hz, SD 0.13, no link to height, age or weight | MacDougall 2005 [V] |
| Head pitch | compensates vertical motion, aimed at a point about 1 m ahead (head fixation distance) | Moore 1999 [V] |
| Lateral body motion | at stride frequency, half the step frequency | Imai 2001 [V] |
| Turning | head rolls up to 8 deg when the felt-gravity vector tilts 21 deg, yaw leads the path by up to 25 deg | Imai 2001 [V] |
| Head lead on curves | about 30 deg maximum | Hicheur 2005 [V] |
| Starting | steady speed is reached by the end of the *first step*, in a time independent of target speed | Breniere and Do 1986 [V] |
| Standing up from a seat | about 2.31 s in healthy young adults | Sit-to-stand, IEEE TBME 2009 [V] |
| Running vertical oscillation | 7.7 cm, SD 0.7 (one football study), 6 to 9 cm typical (Suunto article, vendor content) | [V] for the study, [S] for Suunto |
| Hiking speed vs slope | W = 6 exp(-3.5 abs(S + 0.05)) km/h, times 0.6 off-path | Tobler [V] |

Fits used in the code:

```
vertical p2p (m)  = 0.0111 + 0.0232 u          u = speed, m/s; line through the two Orendurff points
lateral  p2p (m)  = 0.0943 - 0.0349 u
steps per second  = 1.758 u^0.446              power law through 1.4 Hz @ 0.6 and 2.5 Hz @ 2.2
```

The head-versus-centre-of-mass difference was not found in numbers. I use the centre-of-mass figures for the head, with 0.70 on the lateral one [I].

**Phase facts that games usually get wrong** (standard gait mechanics, [I] for exact fractions):
- Walking: the head is *lowest* in double support, just after the heel lands, and *highest* over the standing foot. Side sway peaks over the standing foot. Seen from the front the head draws a "U", low in the middle.
- Running is inverted: lowest at mid-stance, highest in flight. The foot therefore lands earlier relative to the low point: 6 % of a step before it when walking, 17 % when running.

### 2.2 How stabilised action cameras look

I computed these from the official GoPro calibrations in the Gyroflow lens database (OpenCV fisheye model) [V]:

| Lens, 16:9 | H FOV | V FOV | D FOV | Image radius vs a rectilinear lens, at corner |
|---|---|---|---|---|
| HERO9/10/11 Linear | **92.7** | **61.0** | 100.7 | 0.997: no distortion |
| HERO10 Narrow | 73.1 | 45.3 | 80.6 | 1.004: no distortion |
| HERO10/11 Wide | 115.7 | 67.7 | 130.1 | 0.571: strong barrel |
| HERO13 SuperView | 143.9 | 84.9 | - | extreme |

- Those are uncropped. Retailer and review pages put the HyperSmooth crop at about 10 % (up to 20 %) [S]. A 10 % crop of Linear gives **55.9 deg vertical**, so 56 is a faithful number, not a guess.
- Gyroflow's default stabiliser is a two-pass exponential smoother: time constant 1.0 s when slow, falling to 0.1 s at high angular speed [V, `default_algo.rs`]. Its two passes attenuate rotation by 1/(1+(2 pi f tau)^2). At tau = 0.5 s that leaves 2.5 % of 2 Hz bounce, 9 % of 1 Hz sway, 53 % of 0.3 Hz drift. **So the residue of stabilisation is slow wander, not shake.**
- Gyroflow's older docs state that HERO8/9/10 do internal rolling-shutter processing and need no correction, while HERO6 does not [V].

### 2.3 Shipped games

| Game | What is documented | Use here |
|---|---|---|
| Mirror's Edge | DICE's own slides [V]: (1) mocap camera on the head "looked poor"; (2) aim constraint about 15 m ahead was "better, but dull"; (3) hand-animated the *perception* of movement, with eyes compensating for the head. Motion sickness was a major early problem and led to less camera movement. Landings were layered. | Positional bob with a small compensating pitch. Do not lock the gaze perfectly, do not leave it raw. |
| Firewatch | 55 deg vertical default (85.6 horizontal) [V, PCGamingWiki] | Independent support for 56 |
| Everybody's Gone to the Rapture | 52 deg vertical default [V, PCGamingWiki] | Good for vistas |
| Dear Esther | 75 to 90 deg horizontal [V, PCGamingWiki]. Speed cannot be increased [S, critic] | Slow is fine, but only with a jog available |
| Kingdom Come: Deliverance | default 75 [V, PCGamingWiki]. I found nothing usable on its bob | - |
| Red Dead Redemption 2 | first-person head-bob setting with a reduced option [S, guide sites] | Ship a bob slider |
| Unrecord | press reports say the camera follows the hands with a delay, imitating a chest rig, and that camera options were promised against nausea [S, press only] | Lag sells "worn camera", but keep it optional |
| Quake III | landing dip 150 ms down, 300 ms back; step smoothing 200 ms [V, source] | Timing sanity check |
| Source SDK 2013 | friction 4, accelerate 10, step 18 units, stairs smoothed at 150 units/s, ground snap by step height, walkable normal >= 0.7 [V, source] | Structure of the controller |

I found no developer source for the camera tuning of Firewatch, Dear Esther, RDR2 or Kingdom Come. Claims about their exact bob would be guesses, so I make none.

### 2.4 Comfort limits for people watching the footage

- Visually induced sickness **peaks at 0.2 to 0.4 Hz** and falls off either side (tested 0.025 to 1.6 Hz, fore-aft motion) [V, Diels and Howarth 2013].
- Vertical oscillation at 1.8, 3.7 or 7.4 Hz added to forward motion **raised sickness scores from 29.7 to 58.2** over 10 minutes, and also raised the feeling of self-motion from 3.56 to 5.51 [V, Bubka and Bonato 2007]. This is the central trade: bob sells walking and costs comfort. Hence a 0.70 master gain, a slider, and a calmer "Footage" preset.
- Xbox guideline 117: avoid camera bob, shake and motion blur, or let players turn them off; provide an adjustable FOV [V].
- Panning: no faster than one image width per 7 s (a 24 fps cinema rule) [S, RED]. At 87 deg wide that is 12.4 deg/s. At 60 fps there is headroom, so automatic pans are capped at 14 deg/s [I].
- Central vision needs a visual speed clearly *higher* than real walking speed to feel right [V, Vision Research 2027 abstract]. So 1.4 m/s feels sluggish on a monitor. Default walk is 1.70 m/s, with the cadence of a slower walk [I].

---

## 3. Constants

### 3.1 Movement

| Name | Value | Note |
|---|---|---|
| stroll / walk / jog | 1.05 / **1.70** / 3.60 m/s | jog on Shift, analog on RT |
| back / strafe multiplier | 0.72 / 0.86 | |
| velocity-spring rate | start 8.5, turn 8.0, stop 6.5, sprint-up 3.2, air 1.6, deep water 3.5 (1/s) | |
| slope factor | exp(-k (abs(S+0.05) - 0.05)), k = 1.5 up, 1.1 down, clamp 0.42 to 1.06 | Tobler shape, softened. Pure Tobler gives 0.13 at 30 deg, which kills exploration |
| speed by slope | -30: 0.59, -20: 0.75, -10: 0.92, 0: 1.00, 10: 0.77, 20: 0.58, 30: 0.42 | [M] |
| steepest walkable | 50 deg becomes a wall | |
| capsule | radius 0.32, height 1.78, step up 0.42, snap down 0.45 m | |
| soft contact | skin 0.30 m, approach speed limited to 8 x gap | gentle slow-down into props |
| jump | 0.50 m high, gravity 9.81 up and 12.5 down, 85 ms crouch, coyote 0.12 s, buffer 0.15 s | clears 1.0 m walking, 2.1 m jogging [M]: space lily pads 0.9 to 1.6 m edge to edge |
| wading | speed x (1 - 0.62 smoothstep(0.12, 1.05, depth)) | |
| deep water | feet never go below water - 1.25 m: you tread water, never sink | |

### 3.2 Camera

| Name | Value |
|---|---|
| eye height | 1.68 m standing, 1.23 m on a 0.45 m bench, 0.82 m on the ground |
| bob master gain | 0.70 (slider 0 to 1.2) |
| rotation that survives stabilisation | pitch 12 % of the real compensating pitch, roll 0.16 deg, yaw 0.13 deg |
| horizon lock | 0.65 (0 = raw head roll, 1 = fully level) |
| lean into turns | 0.38 atan(a_lateral / g) x 0.35, soft limit 1.4 deg, rate 5 1/s |
| ground follow | rate 10 1/s with climb-speed feed-forward (6 1/s), max offset 0.40 m |
| landing spring | 1.7 Hz, damping 0.62, kicked with 0.70 x impact speed |
| heel transient | 7 Hz, damping 0.38, 1.5 to 4 mm |
| stop settle | 1.15 Hz, damping 0.55 |
| breathing | 0.23 Hz rest to 0.42 Hz after running, 3.5 mm, 42 % inhale |
| weight shift | every 6 to 15 s, 8 to 18 mm sideways |
| stabiliser wander | 0.16 deg still, 0.10 deg walking, mostly at 0.07 to 0.11 Hz |
| neck pivot | eyes 0.075 m above and 0.080 m ahead of the pivot (Google Cardboard constants [V]) |
| FOV | 56 base, +3.5 jogging, -3 seated |

### 3.3 Presets

Peak-to-peak while walking, all [M]:

| Preset | Changes | Vertical | Lateral | Pitch | Yaw | Roll |
|---|---|---|---|---|---|---|
| **Natural** (default) | - | 3.7 cm | 2.6 cm | 0.34 | 0.33 | 0.38 deg |
| **Footage** | bob 0.40, look `gimbal`, horizonLock 0.85, FOV 52, speed 1.35 | 2.0 cm | 1.9 cm | 0.25 | 0.23 | 0.27 deg |
| **Raw GoPro** | bob 1.0, residual 0.35, horizonLock 0, rollStep 0.5, yawStep 0.4, FOV 61 | 5.0 cm | 3.6 cm | 1.02 | 0.94 | 1.15 deg |
| **Still** (motion-sensitive) | bob 0, look `direct` | 0.5 cm | 0.3 cm | 0.15 | 0.15 | 0.23 deg |

At 56 deg vertical and 1080p, one degree at screen centre is 17.7 px. Natural moves the horizon by about 6 px.

---

## 4. Equations

**Critically damped tracker** (goal g moving at speed gv, rate w), exact for any dt. Same maths as Holden's `critical_spring_damper_exact` [V]:

```
e = x - (g - gv dt)     j = (v - gv) + w e     k = exp(-w dt)
x' = g + (e + j dt) k   v' = gv + ((v - gv) - w j dt) k
lag behind a constant-speed goal = 2/w seconds; zero if gv is supplied
```

**Velocity spring with exact position** (t = target velocity, a = current acceleration):

```
e = v - t    j = a + w e    k = exp(-w h)
p += t h + (e/w + j/w^2) - k ((e + j h)/w + j/w^2)
v  = t + (e + j h) k        a = (a - w j h) k
```

**Distance left after key release** (let h go to infinity with t = 0): `D = v/w + (a + w v)/w^2`. From a steady walk that is `2v/w` = 0.52 m, about 0.6 of a step.

**Stride phase**: `phase += moved * stepRate(v) / v`, one unit per step, 0 at the head's lowest point.

```
up      = -A/2 (cos(2 pi p) + 0.10 cos(4 pi p))        sharper at the bottom, flatter on top
side    = +/- L/2 sin(pi p)                            sign flips each step
forward = 0.010 sin(2 pi p)                            fastest at double support
pitch   = -0.12 * up / 1.0 m                           head dips as the body rises
footstep event at p = 1 - 0.06 (walk) .. 1 - 0.17 (run)
```

The walking event lands 30 ms before the visual low. That roughly cancels audio output latency, so the sound is heard at the low point. If `audioContext.outputLatency` is above 40 ms, fire earlier by the difference.

**Lean** (Imai's 8/21 = 0.38): `roll = -0.38 atan(a_right / 9.81) (1 - horizonLock)`. In three.js positive `rotation.z` tilts the camera to the left. A left turn has negative `a_right`, so roll is positive, into the turn. Correct sign verified in the simulation.

**Landing dip**: a spring kicked at speed u dips by `(u/w) exp(-z/sqrt(1-z^2) acos z)`. With 1.7 Hz and 0.62 that is 0.046 u. A 0.5 m jump lands at 3.5 m/s, kick 2.5 m/s, dip 11.3 cm at 117 ms [M].

---

## 5. Behaviour by topic

**Starting.** The body reaches 10 / 50 / 90 % speed at 0.10 / 0.23 / 0.50 s [M], and the first pixels move on the next frame. The stride starts at phase 0.38 so the first foot lands about 0.45 s after the key press.

**Stopping.** 50 / 10 / 2 % speed at 0.27 / 0.62 / 0.92 s, 0.52 m travelled [M]. The final "close" step fires at about 0.47 s at 35 % loudness, then a small forward settle with one overshoot. The step rate eases to the planned rate over 0.22 s. Without that ease the head visibly jolts at release: I hit this bug in simulation (7.6 vs 5.8 m/s^2).

**Idle.** Total motion 3.5 mm vertical and 0.18 deg [M]. Alive, but a still frame stays a still frame.

**Step variation.** Every step gets random amplitude (10 %), sideways sway (16 %) and length (3 %). Rough ground adds up to 0.45 deg roll, 0.30 deg pitch and 14 mm height per footfall, scaled by `rough`. This is what stops long footage from looking looped.

**Mouse look.** Rate moves from 18 1/s below 6 deg/s to 38 1/s above 90 deg/s. Measured lag: 84 ms at 30 deg/s, 55 ms at 60, 45 ms at 120. A 20 deg flick over 3 frames is 60 % complete by frame 5 and 90 % by frame 8 [M]. This is the 1-euro filter idea (cutoff rises with speed) [S] applied to a second-order filter.

**Head lead.** Nothing extra is needed. Movement follows the view through the velocity spring, so the view leads the path by 16 deg at 60 deg/s and 31 deg at 120 deg/s [M], in line with Imai and Hicheur.

**Jump.** Crouch 85 ms (camera moves on the first frame), launch, soft apex, dip on landing, back within 0.4 s. The camera height follows the body exactly in the air. Do not filter it there: my first version did, and it hid the landing completely.

**Stairs.** Two ways, both supported. Designed stairs: one invisible ramp (`addBox` with `rise`) and per-tread sounds. Loose steps and stones: real tops, smoothed by the ground follow (17 cm steps at 1.2 m/s give 12 m/s^2 peak and 2.8 cm average lag [M]). Prefer the ramp.

**Wading.** Slower speed lowers cadence by itself. Add splash sounds by `body.depth`, and ripples at foot events.

**Sitting.** Align 0.5 s or more, sit 1.9 s, stand 1.7 s (ground 2.3 s). The trunk leans forward 13 to 17 cm and the view dips 5 to 6 deg, then hips drop. Looking stays free throughout, with a soft neck limit at 125 deg on benches. Any walk key or Space stands up. FOV eases to 53 for the view.

**Auto-walk ("drift").** Tests 13 headings 4 times a second against slope, water, props, path map and goal. Turns at most 14 deg/s. Gaze looks 1.2 s ahead along the path, then glances at landmarks with minimum-jerk pans, holds 3.5 to 7.5 s, returns. Stops 6 to 11 s at `vista` points. Mouse takes over at once and hands back 3 s after the last movement. Walk keys cancel it. Six simulated minutes among 1,600 trees: 411 m, 0.4 s stuck, no penetration, mean pan 5.8 deg/s, max 18.6 [M]. Also request `navigator.wakeLock.request('screen')` while it runs.

**Gamepad.** Standard mapping only. Radial dead zone 0.13, outer 0.95, look curve 1.7, 135 x 85 deg/s. Left stick is analog speed, RT blends walk to jog, A jump, X sit. Poll `getGamepads()` every frame: the array is a snapshot, and pads stay `null` until a button is pressed [S, web.dev].

**Interiors (mineshaft, house).** Give the world a `hole(x,z)` function that switches the terrain off, then build floors and walls from boxes. For organic caves use three's `Octree` (`fromGraphNode(group)`, `capsuleIntersect(capsule)` returns `{ normal, depth }` or `false` [V, 0.188 source]) and feed the result to `body.push`.

---

## 6. Lens, exposure, blur

- **Distortion:** off by default. For a "GoPro Wide" photo mode, three ships `barrelUV(curvature, coord)` in `examples/jsm/tsl/display/CRT.js` [V]. It resamples the image, so apply it after TRAA and sharpen after. Keep curvature at or below 0.04 for a hint of lens [I].
- **FOV changes:** `VelocityNode` stores the previous projection matrix [V], so a slowly changing FOV does not break TRAA or motion blur.
- **Fast turns:** `TRAANode.maxVelocityLength` is 128 px [V]. Beyond it history is dropped and the image aliases for a moment. 128 px/frame is about 430 deg/s, so only hard flicks reach it.
- **Exposure** [I]: adapt in log2 luminance. Time constant 0.5 s when the scene gets brighter, 1.3 s when darker, limited to +/- 1.25 EV around each area's grade. Leaving a forest should bloom, then settle.
- **Motion blur** [I]: 180 deg shutter at 60 fps means velocity x 0.5. Default strength 0.5, off in "Still".
- **Autofocus** [I]: keep depth of field off while walking (same advice as `05-atmosphere-light.md`) and ease it in when seated. Then: focus distance through `Crit(3.5)` in log space, target from depth at centre, held for 0.25 s before it moves. This looks like a real camera hunting gently.

---

## 7. Pointer lock in Chrome on macOS

- `requestPointerLock({ unadjustedMovement: true })` returns a promise. Raw input is supported on macOS from 10.15.1 [V, web.dev]. Chromium reads `kCGEventUnacceleratedPointerMovementX`, an **integer count**, not pixels [V, `web_input_event_builders_mac.mm`]. Sensitivity therefore depends on mouse DPI. Ship a slider (0.25x to 4x) and a "use macOS acceleration" toggle.
- On `NotSupportedError`, fall back to a plain request.
- After the user presses **Esc**, Chrome refuses a new lock for **1,250 ms** (`SecurityError`) [V, Chromium source]. The `lock()` below waits it out, which relies on the click's activation still being valid 1.3 s later (about 5 s in Chrome, from memory). Without this, "click to resume" fails randomly.
- If the page itself calls `exitPointerLock()`, there is no cooldown and no gesture is needed [V, same source]. Use that when opening menus.
- Request the lock **before** fullscreen in the same click: fullscreen consumes the activation [V, W3C spec].
- The permission prompt planned for Chrome 131 was cancelled [S, Chrome blog, updated March 2026].
- In fullscreen, `navigator.keyboard.lock(['Escape'])` lets you handle Esc yourself. Users then hold Esc for 1.5 s to leave [V, Chromium constant; the API behaviour is from memory].
- **Do not use three's `PointerLockControls`.** Its `lock()` ignores the promise (unhandled rejection), it writes mouse deltas straight into the camera, and it reads its angles back from the camera, so any added roll or bob would feed into the look direction [V, source].
- macOS sends no `keyup` for keys released while Cmd is held [I, well known]. Clear all keys when Cmd is released, and on blur.
- Large single-event spikes in `movementX` have been reported in Chrome [S, one Stack Overflow report]. The filter below drops them.

---

## 8. Hooks for other systems

| System | Reads |
|---|---|
| Footstep audio | `gait.events[]`: `{ foot, power, kind }`, plus `body.ground.surface`, `body.depth`. Pan by foot, about 0.15 |
| Landing audio | `body.landed` (impact speed, m/s) |
| Breath and cloth audio | `rig.breath` (0 to 1 phase), `rig.exert` (0 to 1) |
| Grass bending, ripples, footprints | `body.p`, `gait.events` |
| Lily pads, planks | on a foot event or landing, kick `new Spring(0.9, 0.25)` on the pad, and write its height to the collider's `y1` |
| Save game | `{ x, z, yaw, pitch, seated }` every 5 s and on `visibilitychange`. Recompute y from the terrain on load |

Adapter to the engine in `06-audio.md`, whose `footstep(surface, foot, { pace, lufs })` takes `foot` as -1 or +1 and switches to running samples above pace 1.3 [V, that file]:

```js
for ( const e of gait.events ) engine.footstep( body.ground.surface, e.foot ? 1 : -1, { pace: body.gspeed / 1.7, lufs: -27 + 20 * Math.log10( e.power / 0.6 ) } );
```

Surface names must match that file's `SURF` table. Its world object wants `heightAt` and `surfaceAt`, so expose the same functions to both.

Idea [I]: a simple body mesh that casts a shadow but is not drawn. Seeing your own walking shadow at golden hour sells the worn camera better than any shake.

---

## 9. Pitfalls

1. Physics and terrain mesh must use the **same height function**, or feet float and sink. If the mesh is displaced on the GPU, bake the same data to a `Float32Array` for the CPU.
2. Read input, move, pose and render in **one** `requestAnimationFrame` callback, in the order of `main-loop.js`. Do streaming work after the render call. Splitting this adds a frame of latency.
3. Use the rAF timestamp, never `performance.now()`, for dt. `FrameClock` snaps it to whole refreshes.
4. Never write bob into the look angles. `yawT` and `pitchT` are the player's intent, `pose` is the output.
5. Do not raise rotation to "feel" the walk. Raise `bob` or put more things near the camera: positional bob only reads against close grass, stones and branches. **An empty foreground will make the walk feel like floating.**
6. `world.support()` returns one shared object. Copy it if you keep it.
7. Clamp dt to 50 ms. Shader compilation hitches must slow time, not teleport.
8. Set `camera.rotation.order = 'YXZ'`.

---

## 10. Measured behaviour of the code below

| Test | Result [M] |
|---|---|
| Final stop position, 30 / 60 / 144 fps | 11.96 / 11.99 / 12.00 m |
| Vertical bob, 30 / 60 / 144 fps | 3.46 / 3.51 / 3.52 cm |
| Rotation, 0.2 to 0.4 Hz band, RMS | pitch 0.015, yaw 0.000, roll 0.019 deg |
| Rotation at step and stride frequency, RMS | pitch 0.074, yaw 0.064, roll 0.081 deg |
| Vertical position at step frequency, RMS | 10.8 mm |
| Jog | 90 % speed in 1.07 s, 5.7 cm bob, FOV 59.5, stops in 1.11 m |
| Turn at 30 / 60 / 120 deg/s | roll 0.73 / 1.12 / 1.38 deg |
| 20 deg slope | 0.98 m/s, no camera lag |
| Bumpy field | camera within 5.8 cm of true height, peak 7.1 m/s^2 |
| Bench from the front | slides round it, peak 11.4 m/s^2 |
| Cost | 3 to 5 microseconds per frame, without `World` lookups |

---

## 11. Code

Plain ES modules. Everything except `input.js` and `main-loop.js` was run in Node. Those two only passed a syntax check, because they need a browser.

### `springs.js`

```js
// springs.js - closed-form springs. All are exact for any dt, so 30, 60 and 144 fps give the same motion.
export const TAU = Math.PI * 2, G = 9.81, DEG = Math.PI / 180;
export const clamp = ( x, a, b ) => x < a ? a : x > b ? b : x;
export const lerp = ( a, b, t ) => a + ( b - a ) * t;
export const smooth = ( a, b, x ) => { const t = clamp( ( x - a ) / ( b - a ), 0, 1 ); return t * t * ( 3 - 2 * t ); };
export const minJerk = ( t ) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * ( 10 + t * ( 6 * t - 15 ) );
export const softClamp = ( x, m ) => m * Math.tanh( x / m );

// Critically damped tracker. w = rate in 1/s. Lag behind a steadily moving goal = 2/w seconds,
// unless the goal velocity gv is supplied, in which case steady lag is zero.
export class Crit {
	constructor( w, x = 0 ) { this.w = w; this.x = x; this.v = 0; }
	step( goal, dt, w = this.w, gv = 0 ) {
		const e = this.x - ( goal - gv * dt ), ev = this.v - gv, j = ev + w * e, k = Math.exp( - w * dt );
		this.x = goal + ( e + j * dt ) * k;
		this.v = gv + ( ev - w * j * dt ) * k;
		return this.x;
	}
	set( x ) { this.x = x; this.v = 0; }
}

// Underdamped spring, f in Hz, z = damping ratio (< 1). kick(dv) injects velocity.
export class Spring {
	constructor( f, z ) { this.a = z * TAU * f; this.wd = TAU * f * Math.sqrt( 1 - z * z ); this.x = 0; this.v = 0; }
	step( goal, dt ) {
		const { a, wd } = this, e = this.x - goal, B = ( this.v + a * e ) / wd;
		const k = Math.exp( - a * dt ), c = Math.cos( wd * dt ), s = Math.sin( wd * dt );
		this.x = goal + k * ( e * c + B * s );
		this.v = k * ( ( B * wd - a * e ) * c - ( e * wd + a * B ) * s );
		return this.x;
	}
	kick( dv ) { this.v += dv; }
}
```

### `body.js`

```js
// body.js - the feet. Knows nothing about the camera.
import { clamp, lerp, smooth, G } from './springs.js';

export const MOVE = {
	stroll: 1.05, walk: 1.70, jog: 3.60,          // m/s
	wStart: 8.5, wTurn: 8.0, wStop: 6.5,          // velocity-spring rates, 1/s
	wSprintUp: 3.2, wAir: 1.6, wWater: 3.5,
	radius: 0.32, skin: 0.30, brake: 8, height: 1.78, stepUp: 0.42, snapDown: 0.45,
	cosWalk: Math.cos( 42 * Math.PI / 180 ), cosSlide: Math.cos( 50 * Math.PI / 180 ),
	jumpH: 0.50, gUp: 9.81, gDown: 12.5, jumpDip: 0.085, coyote: 0.12, buffer: 0.15,
	back: 0.72, strafe: 0.86,
	maxWade: 1.25, hMax: 1 / 120
};

// Tobler-shaped slope factor, softened from 3.5 to 1.5 uphill and 1.1 downhill. s = dh/dx along travel.
export function slopeFactor( s ) {
	const k = s > - 0.05 ? 1.5 : 1.1;
	return clamp( Math.exp( - k * ( Math.abs( s + 0.05 ) - 0.05 ) ), 0.42, 1.06 );
}
export const wadeFactor = ( depth ) => 1 - 0.62 * smooth( 0.12, 1.05, depth );

export class Body {
	// world: { support(x,z,yMax) -> {y, nx, ny, nz, surface, rough}, waterY(x,z) -> number|-Infinity,
	//          collide(px,pz,y0,y1,r,out) -> pushes out[] with {nx,nz,depth} }
	constructor( world ) {
		this.world = world; this.p = { x: 0, y: 0, z: 0 }; this.v = { x: 0, z: 0 }; this.a = { x: 0, z: 0 };
		this.vy = 0; this.grounded = true; this.airT = 0; this.jumpBuf = 0; this.dipT = - 1;
		this.speed = 0; this.gspeed = 0; this.moved = 0; this.depth = 0; this.slopeV = 0; this.ground = null;
		this.landed = 0; this.launched = false; this.wantMove = false; this._hits = []; this.frozen = false;
	}
	// wish: { x, z } world-space, length 0..1.  gait: target m/s.
	update( dt, wish, gait, jumpPressed ) {
		this.landed = 0; this.launched = false; this.moved = 0;
		if ( this.frozen ) { this.v.x = this.v.z = this.a.x = this.a.z = 0; this.speed = this.gspeed = 0; this.wantMove = false; return; }
		if ( jumpPressed ) this.jumpBuf = MOVE.buffer;
		const n = Math.max( 1, Math.ceil( dt / MOVE.hMax - 1e-6 ) ), h = dt / n;
		for ( let i = 0; i < n; i ++ ) this.sub( h, wish, gait );
	}
	sub( h, wish, gait ) {
		const { p, v, a, world } = this, len = Math.min( 1, Math.hypot( wish.x, wish.z ) );
		this.wantMove = len > 0.02;
		// 1. goal velocity
		const g = this.ground || ( this.ground = world.support( p.x, p.z, p.y + MOVE.stepUp ) );
		let tx = 0, tz = 0, w = MOVE.wStop;
		this.depth = Math.max( 0, world.waterY( p.x, p.z ) - p.y );
		if ( this.wantMove ) {
			const dx = wish.x / Math.max( len, 1e-6 ), dz = wish.z / Math.max( len, 1e-6 );
			const grade = this.grounded ? - ( g.nx * dx + g.nz * dz ) / Math.max( g.ny, 0.2 ) : 0;
			const s = gait * len * slopeFactor( grade ) * wadeFactor( this.depth );
			tx = dx * s; tz = dz * s;
			const vNow = Math.hypot( v.x, v.z );
			w = vNow > MOVE.walk * 1.02 && s > vNow ? MOVE.wSprintUp : vNow > 0.5 ? MOVE.wTurn : MOVE.wStart;
		}
		if ( ! this.grounded ) { w = MOVE.wAir; if ( ! this.wantMove ) { tx = v.x; tz = v.z; } }
		else if ( this.depth > 0.15 ) w = lerp( w, MOVE.wWater, smooth( 0.15, 0.8, this.depth ) );
		// 2. exact critically damped velocity spring, integrated to position
		const k = Math.exp( - w * h ), ox = p.x, oz = p.z;
		for ( const ax of [ 'x', 'z' ] ) {
			const t = ax === 'x' ? tx : tz, e = v[ ax ] - t, j = a[ ax ] + w * e;
			p[ ax ] += t * h + ( e / w + j / ( w * w ) ) - k * ( ( e + j * h ) / w + j / ( w * w ) );
			v[ ax ] = t + ( e + j * h ) * k;
			a[ ax ] = ( a[ ax ] - w * j * h ) * k;
		}
		// 3. walls and props: push out, then remove the into-wall part of v and a (slide)
		for ( let it = 0; it < 3; it ++ ) {
			const hits = this._hits; hits.length = 0;
			world.collide( p.x, p.z, p.y + MOVE.stepUp, p.y + MOVE.height, MOVE.radius, hits );
			let over = false; for ( const c of hits ) { this.push( c.nx, c.nz, c.depth ); over ||= c.depth > 1e-5; }
			if ( ! over ) break;
		}
		// 4. ground
		let s = world.support( p.x, p.z, p.y + MOVE.stepUp );
		if ( this.grounded && s.ny < MOVE.cosSlide && s.y > p.y ) {           // too steep: treat as a wall
			const l = Math.hypot( s.nx, s.nz ) || 1; p.x = ox; p.z = oz;
			this.push( s.nx / l, s.nz / l, 0 ); s = world.support( p.x, p.z, p.y + MOVE.stepUp );
		}
		if ( this.jumpBuf > 0 ) this.jumpBuf -= h;
		if ( this.grounded ) {
			this.airT = 0;
			if ( p.y - s.y > MOVE.snapDown ) { this.grounded = false; this.vy = 0; }  // walked off a ledge
			else {
				const y0 = p.y; p.y = s.y; this.slopeV = ( p.y - y0 ) / h;
				if ( this.jumpBuf > 0 && this.dipT < 0 && this.depth < 0.6 ) { this.dipT = MOVE.jumpDip; this.jumpBuf = 0; }
			}
		} else {
			this.airT += h; this.slopeV = 0;
			const gy = this.vy > 0 ? MOVE.gUp : MOVE.gDown;
			p.y += this.vy * h - 0.5 * gy * h * h; this.vy -= gy * h;
			if ( this.jumpBuf > 0 && this.airT < MOVE.coyote && this.vy <= 0 && this.dipT < 0 ) this.dipT = 0;
			if ( p.y <= s.y && this.vy <= 0 ) {
				p.y = s.y; this.landed = Math.max( this.landed, - this.vy ); this.vy = 0; this.grounded = true;
				v.x *= 0.88; v.z *= 0.88;
			}
		}
		if ( this.dipT >= 0 ) {                                                // 85 ms anticipation, then launch
			this.dipT -= h;
			if ( this.dipT < 0 ) { this.vy = Math.sqrt( 2 * MOVE.gUp * MOVE.jumpH ); this.grounded = false; this.airT = MOVE.coyote; this.launched = true; this.dipT = - 1; }
		}
		this.ground = s;
		const d = Math.hypot( p.x - ox, p.z - oz );
		this.moved += d; this.gspeed = d / h; this.speed = Math.hypot( v.x, v.z );
	}
	push( nx, nz, depth ) {
		// depth > 0: overlap. depth < 0: still -depth metres away, so only limit the approach speed (soft contact).
		const { p, v, a } = this, lim = depth < 0 ? depth * MOVE.brake : 0;
		if ( depth > 0 ) { p.x += nx * depth; p.z += nz * depth; }
		const vn = v.x * nx + v.z * nz; if ( vn < lim ) {
			v.x += ( lim - vn ) * nx; v.z += ( lim - vn ) * nz;
			const an = a.x * nx + a.z * nz; if ( an < 0 ) { a.x -= an * nx; a.z -= an * nz; }
		}
	}
	// metres still to travel if the player lets go now (closed form of the stop spring)
	stopDistance() {
		const w = MOVE.wStop, jx = this.a.x + w * this.v.x, jz = this.a.z + w * this.v.z;
		return Math.hypot( this.v.x / w + jx / ( w * w ), this.v.z / w + jz / ( w * w ) );
	}
}
```

### `gait.js`

```js
// gait.js - stride phase, driven by distance actually covered. phase 0 = head at its lowest point.
import { clamp, lerp, smooth, Crit, Spring } from './springs.js';

export const GAIT = {
	stride: 1.25,                 // cinematic stride: 1.70 m/s walks with the cadence of 1.36 m/s
	runLo: 2.2, runHi: 3.1,       // walk-to-run blend band, m/s
	contactWalk: 0.06, contactRun: 0.17  // foot lands this fraction of a step BEFORE the low point
};
export const runBlend = ( v ) => smooth( GAIT.runLo, GAIT.runHi, v );
export function stepRate( v ) {     // steps per second
	const u = v / GAIT.stride;
	return lerp( 1.758 * Math.pow( Math.max( u, 1e-4 ), 0.446 ), 2.50 + 0.07 * v, runBlend( v ) );
}
export class Gait {
	constructor( rnd = Math.random ) {
		this.rnd = rnd; this.phase = 0; this.step = 0; this.env = new Crit( 9 ); this.stopping = false; this.stopT = 0; this.stopD = 0; this.stopLeft = 0;
		this.amp = new Crit( 9, 1 ); this.lat = new Crit( 9, 1 ); this.len = 1; this.tAmp = this.tLat = 1; this.moving = false;
		this.events = [];             // { foot: 0|1, power: 0..1, kind: 'step'|'close' }
	}
	contact( r ) { return 1 - lerp( GAIT.contactWalk, GAIT.contactRun, r ); }
	update( dt, body ) {
		this.events.length = 0;
		const v = body.gspeed, r = runBlend( v ), air = ! body.grounded, c = this.contact( r );
		this.env.step( air ? 0 : smooth( 0.06, 0.75, v ), dt );
		this.amp.step( this.tAmp, dt ); this.lat.step( this.tLat, dt );
		if ( air ) { this.stopping = false; return; }
		if ( ! this.moving && v > 0.12 && body.wantMove ) { this.moving = true; this.stopping = false; if ( this.env.x < 0.08 ) this.phase = 0.38; }
		if ( ! this.moving ) return;
		const f0 = this.phase; let adv = body.moved * stepRate( v ) / Math.max( v, 0.05 ) / this.len;
		if ( ! body.wantMove ) {
			const D = Math.max( 0.004, body.stopDistance() - 0.12 * this.stopD ), nat = stepRate( v ) / Math.max( v, 0.05 );
			if ( ! this.stopping ) {      // plan: finish on a foot-plant after 88 % of the remaining distance
				this.stopping = true; this.stopT = 0; this.stopD = body.stopDistance();
				const natural = this.stopD * nat; let left = c - f0; if ( left < 0 ) left += 1; if ( left < 0.3 || natural - left > 0.6 ) left += 1;
				this.stopLeft = left;
			}
			this.stopT += dt;             // ease from the natural rate to the planned rate, no jolt on key release
			const plan = this.stopLeft / D;
			adv = Math.min( body.moved * lerp( nat, plan, smooth( 0, 0.22, this.stopT ) ), this.stopLeft );
			if ( D <= 0.0041 ) adv = Math.min( this.stopLeft, Math.max( adv, 1.2 * dt ) );
			this.stopLeft -= adv;
		} else this.stopping = false;
		let f1 = f0 + adv;
		if ( f0 < c && f1 >= c || f1 >= 1 + c ) {
			const last = this.stopping && this.stopLeft <= 1e-4;
			this.events.push( { foot: this.step & 1, power: last ? 0.35 : clamp( 0.35 + 0.25 * v / 1.7 * ( 1 + r ), 0, 1 ), kind: last ? 'close' : 'step' } );
			this.tAmp = 1 + 0.10 * ( this.rnd() * 2 - 1 ); this.tLat = 1 + 0.16 * ( this.rnd() * 2 - 1 ); this.len = 1 + 0.03 * ( this.rnd() * 2 - 1 );
			if ( last ) { this.moving = false; this.stopping = false; }
		}
		while ( f1 >= 1 ) { f1 -= 1; this.step ++; }
		this.phase = f1;
	}
}
```

### `rig.js`

```js
// rig.js - turns body + gait + look into an eye pose. Metres and radians.
import { clamp, lerp, smooth, softClamp, Crit, Spring, TAU, DEG, G } from './springs.js';
import { runBlend, GAIT } from './gait.js';
import { MOVE } from './body.js';

export const CAM = {
	eye: 1.68, bob: 0.70,                 // bob = master gain, slider 0..1.2
	latGain: 0.70, foreAft: 0.010,
	residual: 0.12, hfd: 1.0,             // share of real head pitch that survives stabilisation, head fixation distance (m)
	rollStep: 0.16, yawStep: 0.13,        // deg, at stride frequency
	horizonLock: 0.65,                    // 0 = raw head roll, 1 = GoPro Horizon Lock
	leanRatio: 0.38, leanMax: 1.4,        // Imai 2001: 8 deg head roll for 21 deg tilt of gravito-inertial vector
	wLean: 5, wGround: 10,
	neckUp: 0.075, neckFwd: 0.080,        // Google Cardboard neck model
	fov: 56, fovRun: 3.5, wFov: 2.5,
	look: { handheld: [ 18, 38 ], direct: [ 1e3, 1e3 ], gimbal: [ 5, 12 ] }
};
const sines = ( t, s ) => 0.55 * Math.sin( TAU * 0.071 * t + s ) + 0.30 * Math.sin( TAU * 0.113 * t + 2.1 * s ) + 0.15 * Math.sin( TAU * 0.531 * t + 3.7 * s );

export class Rig {
	constructor( rnd = Math.random ) {
		this.rnd = rnd; this.yawT = 0; this.pitchT = 0; this.yaw = new Crit( 30 ); this.pitch = new Crit( 30 ); this.lookRate = new Crit( 14 );
		this.gy = new Crit( CAM.wGround ); this.climb = new Crit( 6 ); this.lastY = 0; this.land = new Spring( 1.7, 0.62 ); this.heel = new Spring( 7, 0.38 ); this.dip = new Crit( 26 );
		this.settle = new Spring( 1.15, 0.55 ); this.roll = new Crit( CAM.wLean ); this.lean = new Crit( CAM.wLean );
		this.rx = new Crit( 7 ); this.rz = new Crit( 7 ); this.ry = new Crit( 7 ); this.tRx = this.tRz = this.tRy = 0;
		this.fov = new Crit( CAM.wFov, CAM.fov ); this.shift = new Crit( 2.4 ); this.shiftT = 0; this.shiftClock = 5; this.air = new Crit( 6 );
		this.breath = 0; this.exert = 0; this.t = 0; this.mode = 'handheld'; this.first = true;
		this.eyeH = CAM.eye; this.addPitch = 0; this.fovBias = 0; this.pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: CAM.fov };
	}
	// raw mouse delta already converted to radians
	addLook( dYaw, dPitch ) { this.yawT += dYaw; this.pitchT = clamp( this.pitchT + dPitch, - 85 * DEG, 85 * DEG ); this._in = ( this._in || 0 ) + Math.hypot( dYaw, dPitch ); }
	update( dt, body, gait ) {
		this.t += dt; const o = this.pose, v = body.gspeed, r = runBlend( v ), E = gait.env.x;
		// look: speed-adaptive critically damped smoothing (the 1-euro idea)
		const rate = this.lookRate.step( ( this._in || 0 ) / dt / DEG, dt ); this._in = 0;
		const [ lo, hi ] = CAM.look[ this.mode ], w = lerp( lo, hi, smooth( 6, 90, rate ) );
		const yaw = this.yaw.step( this.yawT, dt, w ), pitch = this.pitch.step( this.pitchT, dt, w );
		const sy = Math.sin( yaw ), cy = Math.cos( yaw );      // forward = (-sy, -cy), right = (cy, -sy)
		// ground follow with velocity feed-forward: no steady lag on slopes, steps smoothed
		if ( this.first ) { this.gy.set( body.p.y ); this.lastY = body.p.y; this.first = false; }
		if ( body.grounded && ! body.landed && ! body.launched ) {
			const climb = this.climb.step( clamp( ( body.p.y - this.lastY ) / dt, - 8, 8 ), dt );
			this.gy.step( body.p.y, dt, CAM.wGround, climb );
		} else { this.gy.x = body.p.y + ( this.gy.x - this.lastY ) * Math.exp( - 14 * dt ); this.gy.v = 0; this.climb.set( 0 ); }
		this.lastY = body.p.y;
		this.gy.x = clamp( this.gy.x, body.p.y - 0.40, body.p.y + 0.40 );
		// gait
		const B = CAM.bob * E, u = Math.min( v / GAIT.stride, 1.9 ), th = TAU * gait.phase, side = gait.step & 1 ? - 1 : 1;
		const Av = B * gait.amp.x * lerp( 0.0111 + 0.0232 * u, 0.075, r ) * 0.5;
		const Al = B * gait.lat.x * CAM.latGain * lerp( Math.max( 0.0943 - 0.0349 * u, 0.02 ), 0.020, r ) * 0.5;
		const up = Av * ( - Math.cos( th ) - lerp( 0.10, 0.03, r ) * Math.cos( 2 * th ) ), lat = side * Al * Math.sin( th / 2 ), fa = B * CAM.foreAft * Math.sin( th );
		for ( const e of gait.events ) {
			const hard = body.ground.hard ?? 0.5, rough = body.ground.rough ?? 0.2;
			this.heel.kick( - CAM.bob * e.power * lerp( 0.10, 0.22, hard ) );                    // 1.5 to 4 mm transient
			this.tRz = rough * 0.45 * DEG * ( this.rnd() * 2 - 1 ); this.tRx = rough * 0.30 * DEG * ( this.rnd() * 2 - 1 ); this.tRy = rough * 0.014 * ( this.rnd() * 2 - 1 );
			if ( e.kind === 'close' ) { this.settle.kick( 0.085 * CAM.bob ); this.tRx = this.tRy = this.tRz = 0; }
		}
		const heel = this.heel.step( 0, dt ), settle = this.settle.step( 0, dt );
		// jump, land
		this.dip.step( body.dipT >= 0 ? - 0.075 : 0, dt );
		if ( body.launched ) this.land.kick( - 0.30 * body.vy );                                  // legs push, head follows
		if ( body.landed ) this.land.kick( - Math.min( 0.70 * body.landed, 3.2 ) );
		const land = this.land.step( 0, dt ), air = this.air.step( body.grounded ? 0 : clamp( - body.vy / 4, - 0.6, 1 ), dt );
		// idle: breath, weight shift
		this.exert += ( ( r > 0.5 ? 1 : 0 ) - this.exert ) * ( 1 - Math.exp( - dt / ( r > 0.5 ? 25 : 14 ) ) );
		this.breath = ( this.breath + dt * lerp( 0.23, 0.42, this.exert ) ) % 1;
		const b = this.breath, inh = b < 0.42 ? 0.5 - 0.5 * Math.cos( Math.PI * b / 0.42 ) : 0.5 + 0.5 * Math.cos( Math.PI * ( b - 0.42 ) / 0.58 );
		const br = ( inh - 0.5 ) * lerp( 1, 2.2, this.exert ) * lerp( 1, 0.3, E ), idle = 1 - E;
		this.shiftClock -= dt; if ( this.shiftClock < 0 ) { this.shiftClock = 6 + 9 * this.rnd(); this.shiftT = ( this.shiftT > 0 ? - 1 : 1 ) * ( 0.008 + 0.010 * this.rnd() ); }
		const shift = this.shift.step( idle > 0.9 ? this.shiftT : 0, dt );
		// lean into turns from real lateral acceleration
		const aR = body.a.x * cy - body.a.z * sy, aF = - body.a.x * sy - body.a.z * cy;
		const keep = 1 - CAM.horizonLock;
		const lean = this.roll.step( body.grounded ? softClamp( - CAM.leanRatio * Math.atan( aR / G ) * keep, CAM.leanMax * DEG ) : 0, dt );
		const nod = this.lean.step( - 0.045 * DEG * aF, dt );
		// stabiliser wander, larger when still so the frame is alive, always under 0.2 deg/s
		const wa = lerp( 0.16, 0.10, E ) * DEG, t = this.t;
		o.yaw = yaw + wa * sines( t, 1.3 ) + CAM.bob * E * CAM.yawStep * DEG * side * Math.cos( th / 2 );
		o.pitch = clamp( pitch + wa * 0.7 * sines( t, 4.1 ) - CAM.residual * up / CAM.hfd + nod + this.rx.step( this.tRx * E, dt ) + 0.05 * DEG * 2 * br + land * 0.16 - settle * 0.15 - air * 1.0 * DEG + this.dip.x * 0.10 + this.addPitch, - 89 * DEG, 89 * DEG );
		o.roll = lean + CAM.bob * E * CAM.rollStep * DEG * - side * Math.sin( th / 2 ) + this.rz.step( this.tRz * E, dt ) + wa * 0.5 * sines( t, 7.7 ) - shift * 0.12;
		// position: heading frame offsets, then neck pivot
		const X = lat + shift + 0.0015 * sines( t * 1.7, 9 ), Y = up + heel + land + this.dip.x + this.ry.step( this.tRy * E, dt ) + 0.0035 * br - Math.abs( settle ) * 0.35, F = fa + settle;
		const cp = Math.cos( pitch ), sp = Math.sin( pitch ), nf = CAM.neckFwd * cp - CAM.neckUp * sp, nu = CAM.neckUp * cp + CAM.neckFwd * sp - CAM.neckUp;
		o.x = body.p.x + cy * X - sy * ( F + nf - CAM.neckFwd );
		o.z = body.p.z - sy * X - cy * ( F + nf - CAM.neckFwd );
		o.y = this.gy.x + this.eyeH + Y + nu;
		o.fov = this.fov.step( CAM.fov + CAM.fovRun * r + this.fovBias, dt );
		return o;
	}
}
```

### `colliders.js`

```js
// colliders.js - heightfield + spatial hash of simple shapes. support() returns ONE shared object: copy it if you keep it.
import { MOVE } from './body.js';
const CELL = 8;
export class World {
	// height(x,z) must be the SAME function (or the same baked Float32Array, bilinear) the terrain mesh uses.
	constructor( { height, water = () => - Infinity, material = () => ( { rough: 0.2, hard: 0.5, surface: 'grass' } ) } ) {
		this.height = height; this.waterY = water; this.material = material; this.grid = new Map(); this.stamp = 0;
		this.out = { y: 0, nx: 0, ny: 1, nz: 0, rough: 0, hard: 0.5, surface: 'grass' };
	}
	key( i, j ) { return ( i + 4096 ) * 8192 + ( j + 4096 ); }
	add( c, ex, ez ) { c.s = 0; for ( let i = Math.floor( ( c.x - ex ) / CELL ); i <= Math.floor( ( c.x + ex ) / CELL ); i ++ ) for ( let j = Math.floor( ( c.z - ez ) / CELL ); j <= Math.floor( ( c.z + ez ) / CELL ); j ++ ) { const k = this.key( i, j ); let l = this.grid.get( k ); if ( ! l ) this.grid.set( k, l = [] ); l.push( c ); } return c; }
	// trunk, boulder, lantern: vertical cylinder. walk = its top can be stood on (stepping stones, lily pads)
	addCircle( x, z, r, y0, y1, walk = false, mat ) { const e = r + 1; return this.add( { t: 0, x, z, r, y0, y1, walk, mat }, e, e ); }
	// bench, wall, dock, stair ramp: yaw-rotated box. rise = height gained along local -z (ramp), 0 = flat top
	addBox( x, z, hx, hz, yaw, y0, y1, walk = false, rise = 0, mat ) { const e = Math.hypot( hx, hz ) + 1; return this.add( { t: 1, x, z, hx, hz, c: Math.cos( yaw ), sn: Math.sin( yaw ), y0, y1, walk, rise, mat }, e, e ); }
	near( x, z ) { return this.grid.get( this.key( Math.floor( x / CELL ), Math.floor( z / CELL ) ) ) || EMPTY; }
	top( c, x, z ) { // walkable height of c under (x,z), or -Infinity
		const dx = x - c.x, dz = z - c.z;
		if ( c.t === 0 ) return dx * dx + dz * dz <= c.r * c.r ? c.y1 : - Infinity;
		const lx = dx * c.c - dz * c.sn, lz = dx * c.sn + dz * c.c;
		return Math.abs( lx ) <= c.hx && Math.abs( lz ) <= c.hz ? c.y1 + c.rise * ( 0.5 - lz / ( 2 * c.hz ) ) : - Infinity;
	}
	support( x, z, yMax ) {
		const o = this.out, h = this.height, e = 0.30, b = 0.5;
		// 5-tap footprint: the body averages bumps smaller than a foot
		const h0 = h( x, z ), a = h( x + e, z ), l = h( x - e, z ), f = h( x, z + e ), n = h( x, z - e );
		o.y = h0 * b + ( a + l + f + n ) * ( 1 - b ) * 0.25;
		const gx = ( a - l ) / ( 2 * e ), gz = ( f - n ) / ( 2 * e ), il = 1 / Math.hypot( gx, 1, gz );
		o.nx = - gx * il; o.ny = il; o.nz = - gz * il;
		let m = null, hole = this.hole && this.hole( x, z );   // hole: cave or mine mouth, ignore the terrain
		if ( hole ) { o.y = - 1e9; o.nx = o.nz = 0; o.ny = 1; }
		for ( const c of this.near( x, z ) ) if ( c.walk ) { const y = this.top( c, x, z ); if ( y <= yMax && y > o.y ) { o.y = y; m = c; } }
		const fl = this.waterY( x, z ) - MOVE.maxWade; if ( o.y < fl && ! hole ) { o.y = fl; o.nx = o.nz = 0; o.ny = 1; }   // deep water: tread, never sink
		if ( m ) { const s = m.rise ? m.rise / ( 2 * m.hz ) : 0, il2 = 1 / Math.hypot( s, 1 ); o.nx = s * il2 * m.sn; o.nz = s * il2 * m.c; o.ny = il2; }
		const mt = m && m.mat || this.material( x, z ); o.rough = mt.rough; o.hard = mt.hard; o.surface = mt.surface;
		return o;
	}
	collide( px, pz, y0, y1, r, out ) {
		const skin = MOVE.skin;
		for ( const c of this.near( px, pz ) ) {
			let top = c.y1; if ( c.walk && c.rise ) top = this.top( c, px, pz );
			if ( top <= y0 + 1e-3 || c.y0 >= y1 ) continue;                 // can step on it, or it is overhead
			const dx = px - c.x, dz = pz - c.z;
			if ( c.t === 0 ) { const d = Math.hypot( dx, dz ) || 1e-6, dep = c.r + r - d; if ( dep > - skin ) out.push( { nx: dx / d, nz: dz / d, depth: dep } ); continue; }
			const lx = dx * c.c - dz * c.sn, lz = dx * c.sn + dz * c.c, qx = Math.max( - c.hx, Math.min( c.hx, lx ) ), qz = Math.max( - c.hz, Math.min( c.hz, lz ) );
			let nx = lx - qx, nz = lz - qz, d = Math.hypot( nx, nz ), dep;
			if ( d > 1e-6 ) { nx /= d; nz /= d; dep = r - d; }
			else { const ax = c.hx - Math.abs( lx ), az = c.hz - Math.abs( lz ); if ( ax < az ) { nx = Math.sign( lx ) || 1; nz = 0; dep = ax + r; } else { nx = 0; nz = Math.sign( lz ) || 1; dep = az + r; } }
			if ( dep > - skin ) out.push( { nx: nx * c.c + nz * c.sn, nz: - nx * c.sn + nz * c.c, depth: dep } );
		}
	}
	clearance( x, z ) { let m = 9; for ( const c of this.near( x, z ) ) if ( ! c.walk ) m = Math.min( m, Math.hypot( x - c.x, z - c.z ) - ( c.t ? Math.min( c.hx, c.hz ) : c.r ) ); return m; }
}
const EMPTY = [];
```

### `seat.js`

```js
// seat.js - sit on a bench, a log, or the ground; stand up again. Moves the body kinematically while active.
import { minJerk, clamp, lerp, Crit, DEG } from './springs.js';
import { CAM } from './rig.js';
export const SEAT = { eyeAbove: 0.78, groundEye: 0.82, reach: 0.44, tSit: 1.9, tGround: 2.3, tStand: 1.7, yawLimit: 125 * DEG };
const bump = ( s ) => s <= 0 || s >= 1 ? 0 : Math.sin( Math.PI * s ) ** 2;
const wrap = ( a ) => Math.atan2( Math.sin( a ), Math.cos( a ) );
export class Seat {
	constructor( body, rig, onEvent = () => {} ) { this.b = body; this.r = rig; this.on = onEvent; this.state = 'none'; this.fov = new Crit( 0.7 ); }
	get active() { return this.state !== 'none'; }
	// seat = { x, y, z, yaw }: middle of the seat surface, yaw = direction the sitter faces. null = sit on the ground here
	sit( seat ) {
		if ( this.active ) return; const { b, r } = this, yaw = seat ? seat.yaw : r.yawT, fx = - Math.sin( yaw ), fz = - Math.cos( yaw );
		this.ground = ! seat; this.yaw = yaw;
		this.end = seat ? { x: seat.x + fx * 0.06, z: seat.z + fz * 0.06, eye: seat.y + SEAT.eyeAbove } : { x: b.p.x - fx * 0.18, z: b.p.z - fz * 0.18, eye: b.p.y + SEAT.groundEye };
		this.p0 = { x: b.p.x, z: b.p.z }; this.stand = seat ? { x: seat.x + fx * SEAT.reach, z: seat.z + fz * SEAT.reach } : { ...this.p0 };
		this.floor = b.world.support( this.stand.x, this.stand.z, b.p.y + 0.5 ).y; this.y0 = b.p.y; this.yaw0 = r.yawT;
		const d = Math.hypot( this.stand.x - b.p.x, this.stand.z - b.p.z ), turn = Math.abs( wrap( yaw - r.yawT ) );
		this.T = seat ? Math.max( 0.5, d / 0.9, turn / ( 110 * DEG ) ) : 0.01; this.t = 0; this.state = 'align'; b.frozen = true; this.hit = false;
	}
	rise() { if ( this.state === 'seated' ) { this.state = 'standing'; this.t = 0; this.hit = false; this.on( 'rise' ); } }
	update( dt ) {
		if ( ! this.active ) return; const { b, r } = this; this.t += dt;
		if ( this.state === 'align' ) {
			const s = minJerk( this.t / this.T ); b.p.x = lerp( this.p0.x, this.stand.x, s ); b.p.z = lerp( this.p0.z, this.stand.z, s ); b.p.y = lerp( this.y0, this.floor, s );
			if ( ! this.ground ) { const target = this.yaw0 + wrap( this.yaw - this.yaw0 ) * s; r.yawT += target - ( this.lastYaw ?? this.yaw0 ); this.lastYaw = target; }
			if ( this.t >= this.T ) { this.state = 'sitting'; this.t = 0; this.lastYaw = undefined; }
		} else if ( this.state === 'sitting' || this.state === 'standing' ) {
			const down = this.state === 'sitting', T = down ? this.ground ? SEAT.tGround : SEAT.tSit : SEAT.tStand, s = clamp( this.t / T, 0, 1 );
			const v = down ? minJerk( ( s - 0.14 ) / 0.74 ) : 1 - minJerk( ( s - 0.22 ) / 0.74 ), h = down ? minJerk( ( s - 0.26 ) / 0.62 ) : 1 - minJerk( ( s - 0.10 ) / 0.62 );
			const fx = - Math.sin( this.yaw ), fz = - Math.cos( this.yaw ), lean = ( down ? 0.13 : 0.17 ) * bump( s / ( down ? 0.78 : 0.86 ) );
			b.p.x = lerp( this.stand.x, this.end.x, h ) + fx * lean; b.p.z = lerp( this.stand.z, this.end.z, h ) + fz * lean;
			r.eyeH = lerp( CAM.eye, this.end.eye - this.floor, v ); r.addPitch = - ( down ? 6 : 5 ) * DEG * bump( s / 0.82 );
			if ( down && ! this.hit && s > 0.84 ) { this.hit = true; r.land.kick( - 0.18 ); this.on( this.ground ? 'sit-ground' : 'sit-bench' ); }
			if ( s >= 1 ) { if ( down ) { this.state = 'seated'; this.t = 0; } else { this.state = 'none'; b.frozen = false; b.p.y = this.floor; r.settle.kick( 0.05 ); this.on( 'stood' ); } }
		} else if ( this.state === 'seated' && ! this.ground ) {    // soft neck limit
			const e = wrap( r.yawT - this.yaw ), x = Math.abs( e ) - SEAT.yawLimit; if ( x > 0 ) r.yawT -= Math.sign( e ) * x * ( 1 - Math.exp( - 8 * dt ) );
		}
		r.fovBias = this.fov.step( this.state === 'seated' ? - 3 : 0, dt );
	}
}
```

### `autowalk.js`

```js
// autowalk.js - hands-free "drift": steers the body, aims the camera, stops at views. Mouse always wins.
import { clamp, minJerk, smooth, Crit, DEG } from './springs.js';
export const DRIFT = { speed: 1.35, maxTurn: 14 * DEG, maxPan: 14 * DEG, gazeCone: 55 * DEG, manualHold: 3, pitch: - 2.5 * DEG, near: [ 2, 5, 10, 18 ] };
const wrap = ( a ) => Math.atan2( Math.sin( a ), Math.cos( a ) );
export class Drift {
	// pois: [{ x, y, z, w, vista }]; pathness(x,z) 0..1 optional
	constructor( world, pois = [], pathness = null, rnd = Math.random ) { this.w = world; this.pois = pois; this.path = pathness; this.rnd = rnd; this.on = false; this.head = 0; this.rate = new Crit( 1.6 ); this.goal = null; this.think = 0; this.manual = 0; this.g = { yaw: 0, t: 0, T: 1, from: 0, to: 0, hold: 3, poi: null }; this.pause = 0; this.seen = new Set(); this.wish = { x: 0, z: 0 }; this.blend = new Crit( 1.2 ); }
	start( body, rig ) { this.on = true; this.head = rig.yawT; this.target = this.head; this.manual = 0; this.blend.set( 0 ); }
	cost( x, z, y, yaw, body ) {
		const fx = - Math.sin( yaw ), fz = - Math.cos( yaw ); let c = 0, py = y, pd = 0;
		for ( const d of DRIFT.near ) {
			const X = x + fx * d, Z = z + fz * d, h = this.w.height( X, Z ), s = ( h - py ) / ( d - pd ), wgt = 1 / ( 1 + d * 0.12 );
			c += wgt * ( 6 * s * s + ( Math.abs( s ) > 0.6 ? 20 : 0 ) );
			if ( this.w.waterY( X, Z ) - h > 0.25 ) c += 12 * wgt;
			const k = this.w.clearance( X, Z ); if ( k < 1.4 ) c += wgt * 5 * ( 1.4 - k );
			if ( this.path ) c -= wgt * 1.1 * this.path( X, Z );
			py = h; pd = d;
		}
		return c;
	}
	update( dt, body, rig, mouseMoved ) {
		if ( ! this.on ) return null;
		const { p } = body; if ( mouseMoved ) this.manual = DRIFT.manualHold; else this.manual -= dt;
		if ( ( this.think -= dt ) <= 0 ) {
			this.think = 0.25;
			if ( ! this.goal || Math.hypot( this.goal.x - p.x, this.goal.z - p.z ) < 7 ) {
				if ( this.goal && this.goal.vista && ! this.seen.has( this.goal ) ) this.pause = 6 + 5 * this.rnd();
				if ( this.goal ) this.seen.add( this.goal );
				let best = null, bs = Infinity; for ( const q of this.pois ) { if ( this.seen.has( q ) ) continue; const d = Math.hypot( q.x - p.x, q.z - p.z ), t = Math.abs( wrap( Math.atan2( - ( q.x - p.x ), - ( q.z - p.z ) ) - this.head ) ); const s = d * ( 1 + 0.6 * t ) / ( q.w || 1 ) * ( 0.7 + 0.6 * this.rnd() ); if ( s < bs ) { bs = s; best = q; } }
				if ( ! best ) this.seen.clear(); this.goal = best;
			}
			const gy = this.goal ? Math.atan2( - ( this.goal.x - p.x ), - ( this.goal.z - p.z ) ) : this.head; let bc = Infinity, by = this.head;
			for ( let i = - 6; i <= 6; i ++ ) { const y = this.head + i * 15 * DEG, c = this.cost( p.x, p.z, p.y, y ) + 0.05 * i * i + 1.1 * ( 1 - Math.cos( y - gy ) ); if ( c < bc ) { bc = c; by = y; } }
			this.target = by;
		}
		// path heading: rate-limited, curvature-smooth
		const r = this.rate.step( clamp( wrap( this.target - this.head ) * 0.8, - DRIFT.maxTurn, DRIFT.maxTurn ), dt ); this.head += r * dt;
		this.pause -= dt; const go = this.pause > 0 ? 0 : 1;
		this.wish.x = - Math.sin( this.head ) * go; this.wish.z = - Math.cos( this.head ) * go;
		// gaze: look where the path will be in 1.2 s, then glance at landmarks
		const g = this.g; g.t += dt;
		if ( g.t > g.T + g.hold ) {
			let to = 0; g.poi = null;
			if ( g.to === 0 ) for ( const q of this.pois ) { const d = Math.hypot( q.x - p.x, q.z - p.z ), e = wrap( Math.atan2( - ( q.x - p.x ), - ( q.z - p.z ) ) - this.head ); if ( d > 8 && d < 220 && Math.abs( e ) < DRIFT.gazeCone && this.rnd() < 0.6 ) { g.poi = q; to = e; break; } }
			if ( g.to === 0 && ! g.poi && this.rnd() < 0.5 ) to = ( this.rnd() * 2 - 1 ) * 22 * DEG;
			g.from = g.yaw; g.to = to; g.T = Math.max( 2.5, 1.875 * Math.abs( to - g.from ) / DRIFT.maxPan ); g.t = 0; g.hold = to === 0 ? 5 + 6 * this.rnd() : 3.5 + 4 * this.rnd();
		}
		g.yaw = g.from + ( g.to - g.from ) * minJerk( g.t / g.T );
		const ahead = ( this.w.height( p.x + this.wish.x * 12, p.z + this.wish.z * 12 ) - p.y ) / 12;
		const yaw = this.head + r * 1.2 + g.yaw, pitch = DRIFT.pitch + clamp( Math.atan( ahead ) * 0.45, - 7 * DEG, 8 * DEG );
		const b = this.blend.step( this.manual > 0 ? 0 : 1, dt ), k = ( 1 - Math.exp( - 1.8 * b * dt ) ), cap = 18 * DEG * dt;
		if ( this.manual <= 0 ) { rig.yawT += clamp( wrap( yaw - rig.yawT ) * k, - cap, cap ); rig.pitchT += clamp( ( pitch - rig.pitchT ) * k, - cap, cap ); }
		return this.wish;
	}
}
```

### `input.js`

```js
// input.js - keyboard, raw mouse, gamepad, pointer lock (Chrome 159 on macOS).
import { clamp, DEG } from './springs.js';
import { MOVE } from './body.js';
export const INPUT = {
	raw: 0.00060, adjusted: 0.0014,            // rad per count (unadjusted) / rad per px (OS-accelerated)
	spike: 260,                                // drop single deltas above this when the hand was slow
	padYaw: 135 * DEG, padPitch: 85 * DEG, dead: 0.13, outer: 0.95, curve: 1.7
};
export class Input {
	constructor( el ) {
		this.el = el; this.keys = new Set(); this.dx = this.dy = 0; this.avg = 0; this.sens = 1; this.invertY = false;
		this.locked = false; this.rawOK = true; this.skip = 0; this.escAt = - 1e9; this.selfExit = false; this.edge = new Set(); this.padPrev = [];
		const on = ( t, n, f ) => t.addEventListener( n, f );
		on( document, 'pointerlockchange', () => {
			this.locked = document.pointerLockElement === el; this.skip = 2; this.dx = this.dy = 0;
			if ( ! this.locked ) { if ( ! this.selfExit ) this.escAt = performance.now(); this.keys.clear(); } this.selfExit = false;
		} );
		on( document, 'mousemove', ( e ) => {
			if ( ! this.locked ) return; if ( this.skip > 0 ) { this.skip --; return; }
			const m = Math.abs( e.movementX ) + Math.abs( e.movementY );
			if ( m > INPUT.spike && this.avg < 40 ) { this.avg += 20; return; }
			this.avg += ( m - this.avg ) * 0.2; this.dx += e.movementX; this.dy += e.movementY;
		} );
		on( window, 'keydown', ( e ) => { if ( e.metaKey || e.ctrlKey && e.code !== 'ControlLeft' ) return; if ( ! e.repeat ) { this.keys.add( e.code ); this.edge.add( e.code ); } if ( this.locked && /^(Space|Tab|Arrow|Quote|Slash)/.test( e.code ) ) e.preventDefault(); } );
		// macOS never sends keyup for keys released while Cmd is held, so Cmd clears everything
		on( window, 'keyup', ( e ) => { if ( e.key === 'Meta' ) this.keys.clear(); else this.keys.delete( e.code ); } );
		on( window, 'blur', () => this.keys.clear() );
		on( document, 'visibilitychange', () => this.keys.clear() );
	}
	// call from a click. If you also want fullscreen, request the lock FIRST: fullscreen consumes the activation.
	async lock() {
		const wait = 1300 - ( performance.now() - this.escAt ); if ( wait > 0 ) await new Promise( ( r ) => setTimeout( r, wait ) );   // Chrome refuses for 1250 ms after Esc
		try { await this.el.requestPointerLock( { unadjustedMovement: true } ); this.rawOK = true; return true; }
		catch ( err ) { if ( err.name !== 'NotSupportedError' ) return false; }
		try { await this.el.requestPointerLock(); this.rawOK = false; return true; } catch { return false; }
	}
	unlock() { this.selfExit = true; document.exitPointerLock(); }    // no cooldown and no gesture needed to re-lock
	// once per frame, immediately before Body/Rig update
	sample( dt, fov, out ) {
		const k = this.keys, a = ( n ) => k.has( n ) ? 1 : 0;
		let f = Math.max( a( 'KeyW' ), a( 'ArrowUp' ) ) - Math.max( a( 'KeyS' ), a( 'ArrowDown' ) ), r = Math.max( a( 'KeyD' ), a( 'ArrowRight' ) ) - Math.max( a( 'KeyA' ), a( 'ArrowLeft' ) );
		const l = Math.hypot( f, r ); if ( l > 1 ) { f /= l; r /= l; }
		let run = k.has( 'ShiftLeft' ), slow = k.has( 'ControlLeft' ), jump = this.edge.has( 'Space' ), use = this.edge.has( 'KeyE' );
		const zoom = Math.tan( fov * DEG / 2 ) / Math.tan( 28 * DEG ), s = ( this.rawOK ? INPUT.raw : INPUT.adjusted ) * this.sens * zoom;
		let yaw = - this.dx * s, pitch = - this.dy * s * ( this.invertY ? - 1 : 1 ); const moved = this.dx !== 0 || this.dy !== 0; this.dx = this.dy = 0;
		const p = navigator.getGamepads?.().find( ( g ) => g && g.connected && g.mapping === 'standard' );
		let padLook = false;
		if ( p ) {
			const stick = ( x, y, e ) => { const m = Math.hypot( x, y ); if ( m < INPUT.dead ) return [ 0, 0 ]; const n = Math.pow( clamp( ( m - INPUT.dead ) / ( INPUT.outer - INPUT.dead ), 0, 1 ), e ) / m; return [ x * n, y * n ]; };
			const L = stick( p.axes[ 0 ], p.axes[ 1 ], 1.2 ), Q = stick( p.axes[ 2 ], p.axes[ 3 ], INPUT.curve ), hit = ( i ) => p.buttons[ i ].pressed && ! this.padPrev[ i ];
			if ( L[ 0 ] || L[ 1 ] ) { r = L[ 0 ]; f = - L[ 1 ]; }
			if ( Q[ 0 ] || Q[ 1 ] ) { yaw -= Q[ 0 ] * INPUT.padYaw * dt * zoom; pitch -= Q[ 1 ] * INPUT.padPitch * dt * zoom * ( this.invertY ? - 1 : 1 ); padLook = true; }
			out.trigger = p.buttons[ 7 ].value; run ||= p.buttons[ 10 ].pressed; jump ||= hit( 0 ); use ||= hit( 2 ); this.padPrev = p.buttons.map( ( b ) => b.pressed );
		} else out.trigger = 0;
		if ( f < 0 ) f *= MOVE.back; r *= MOVE.strafe;
		out.f = f; out.r = r; out.jump = jump; out.use = use; out.yaw = yaw; out.pitch = pitch; out.looked = moved || padLook;
		out.gait = run ? MOVE.jog : slow ? MOVE.stroll : MOVE.walk + ( MOVE.jog - MOVE.walk ) * out.trigger;   // RT blends walk to jog
		this.edge.clear(); return out;
	}
}
```

### `main-loop.js`

```js
// main-loop.js - order of operations per frame. This order matters.
import { Body } from './body.js'; import { Gait } from './gait.js'; import { Rig } from './rig.js'; import { Input } from './input.js'; import { Seat } from './seat.js'; import { Drift, DRIFT } from './autowalk.js'; import { DEG } from './springs.js';

export class FrameClock {                 // snaps rAF jitter to whole display refreshes
	constructor( hz = 60 ) { this.last = 0; this.per = 1 / hz; this.err = 0; this.h = []; }
	tick( ts ) {
		let dt = ( ts - this.last ) / 1000; this.last = ts; if ( ! ( dt > 0 ) || dt > 0.25 ) return this.per;      // first frame, tab resume
		if ( this.h.length < 90 ) { this.h.push( dt ); if ( this.h.length === 90 ) this.per = clampHz( this.h.sort( ( a, b ) => a - b )[ 45 ] ); }
		const n = Math.round( dt / this.per ), s = n * this.per; if ( n >= 1 && Math.abs( dt - s ) < 0.003 ) { this.err += dt - s; const c = Math.max( - 2e-4, Math.min( 2e-4, this.err ) ); this.err -= c; dt = s + c; }
		return Math.min( dt, 0.05 );       // a hitch slows time a little, it never teleports the player
	}
}
const clampHz = ( p ) => { for ( const hz of [ 60, 120, 75, 90, 100, 144, 165, 240, 30 ] ) if ( Math.abs( p * hz - 1 ) < 0.04 ) return 1 / hz; return p; };

export function createPlayer( { world, camera, canvas, audio, spawn } ) {
	const body = new Body( world ), gait = new Gait(), rig = new Rig(), input = new Input( canvas ), seat = new Seat( body, rig, ( e ) => audio.cue( e ) ), drift = new Drift( world ), clock = new FrameClock(), cmd = {}, wish = { x: 0, z: 0 };
	Object.assign( body.p, spawn ); body.p.y = world.support( spawn.x, spawn.z, 1e4 ).y; rig.yawT = rig.yaw.x = spawn.yaw || 0;
	camera.rotation.order = 'YXZ';
	return { body, gait, rig, input, seat, drift, frame( ts ) {
		const dt = clock.tick( ts );
		input.sample( dt, rig.pose.fov, cmd );                             // 1. newest input
		rig.addLook( cmd.yaw, cmd.pitch );                                  // 2. look target
		if ( cmd.use || ( seat.state === 'seated' && ( Math.abs( cmd.f ) > 0.3 || cmd.jump ) ) ) seat.active ? seat.rise() : seat.sit( world.seatNear?.( body.p, rig.yaw.x ) || null );
		seat.update( dt );
		const y = rig.yaw.x, sy = Math.sin( y ), cy = Math.cos( y );
		if ( drift.on && ( cmd.f || cmd.r ) ) drift.on = false;             // any walk key takes over
		const auto = drift.update( dt, body, rig, cmd.looked );
		if ( auto ) { wish.x = auto.x; wish.z = auto.z; } else { wish.x = - sy * cmd.f + cy * cmd.r; wish.z = - cy * cmd.f - sy * cmd.r; }
		body.update( dt, wish, auto ? DRIFT.speed : cmd.gait, cmd.jump );   // 3. feet
		gait.update( dt, body );                                            // 4. stride phase, footfall events
		for ( const e of gait.events ) audio.step( e.foot, e.power, body.ground.surface, body.depth, e.kind );
		if ( body.landed > 0.8 ) audio.land( body.landed, body.ground.surface );
		const o = rig.update( dt, body, gait );                             // 5. eye pose
		camera.position.set( o.x, o.y, o.z ); camera.rotation.set( o.pitch, o.yaw, o.roll );
		if ( Math.abs( camera.fov - o.fov ) > 1e-3 ) { camera.fov = o.fov; camera.updateProjectionMatrix(); }
		return dt;                                                          // 6. now render, then do streaming work
	} };
}
```

---

## 12. World setup example

```js
const world = new World( { height: ( x, z ) => terrain.heightAt( x, z ), water: ( x, z ) => lakes.levelAt( x, z ), material: ( x, z ) => biome.groundAt( x, z ) } );
world.addCircle( tree.x, tree.z, 0.35, tree.y - 1, tree.y + 8 );                         // trunk
world.addCircle( pad.x, pad.z, 0.55, pad.y - 0.1, pad.y, true, { rough: 0.1, hard: 0.2, surface: 'moss' } );
world.addBox( dock.x, dock.z, 1.1, 6, dock.yaw, dock.y - 0.3, dock.y, true, 0, { rough: 0.05, hard: 0.7, surface: 'wood' } );
world.addBox( st.x, st.z, 0.9, 2.4, st.yaw, st.y - 2, st.y, true, 1.6 );                 // stairs as a ramp: y1 = height at the low (+z) end, rises 1.6 m toward local -z
world.seatNear = ( p, yaw ) => benches.find( ( b ) => Math.hypot( b.x - p.x, b.z - p.z ) < 1.8 ) || null;   // { x, y, z, yaw }
```

Suggested `material` values as surface: rough, hard [I]. Names match `06-audio.md`. dirt (paths) 0.10, 0.5. grass 0.30, 0.25. tallGrass 0.35, 0.2. moss 0.20, 0.15. leaves and needles 0.35, 0.2. gravel 0.50, 0.6. stone 0.60, 0.9 (0.10 on cut steps). wood 0.05, 0.7. sand 0.35, 0.1. mud 0.40, 0.1. shallows 0.45, 0.3.

---

## 13. Feel checklist (needs a person and a real screen)

1. Walk toward a distant peak. The peak must look bolted in place while near grass moves.
2. Tap W for a quarter of a second. You should take one soft step, not twitch.
3. Release W mid-stride, five times. The last footstep should land as the view comes to rest, every time.
4. Stand still for 30 seconds, then look at the recording. It should look held, not frozen and not drunk.
5. Slowly pan with the mouse. No stepping, no rubber band. Then flick: it must not feel late. If it does, raise the rates to `[ 24, 50 ]`.
6. Walk an S-curve. You should sense the lean without seeing the horizon tilt.
7. Jump from standing, then from a jog. The landing should be felt in the knees.
8. Record 10 minutes of "Footage" with drift on, put a talking head over it, and watch it on a phone. If it tires you, lower `bob` before anything else.

Tune in this order: walk speed, `bob`, look rates, FOV. Leave the rest until those four are right.

---

## 14. Risks and open points

- **Mouse sensitivity is a guess.** 0.0006 rad per raw count suits roughly 1000 DPI. A trackpad or Magic Mouse will differ. Ask for a quick calibration on first run, or expose the slider early.
- **Bob comfort.** The 2007 study found sickness nearly doubled with vertical oscillation. Its display and amplitude differ from ours, so treat it as a warning, not a number.
- **60 fps is part of the feel.** Judder will read as bad camera work. If the renderer cannot hold 60, lower render scale before touching this code.
- **Trees at 0.32 m radius** may feel tight in dense forest. Leave at least 1.6 m gaps on intended routes.
- **Drift depends on the world.** It needs landmark points (24 were used in the test) and works best with a path map.
- Not found: head-specific displacement tables, GoPro readout times in milliseconds, breathing-induced head motion in millimetres. Those values are marked [I].

---

## 15. Sources

Gait and perception
- Orendurff 2004: https://doi.org/10.1682/jrrd.2003.10.0150
- Hirasaki 1999: https://doi.org/10.1007/s002210050781
- Moore 1999: https://doi.org/10.1007/s002210050903
- MacDougall and Moore 2005: https://doi.org/10.1152/japplphysiol.00138.2005
- Imai 2001: https://doi.org/10.1007/s002210000533
- Hicheur 2005: https://doi.org/10.1016/j.neulet.2005.03.046
- Breniere and Do 1986: https://doi.org/10.1016/0021-9290(86)90120-x
- Sit-to-stand 2009: https://doi.org/10.1109/tbme.2009.2026733
- Running oscillation: https://doi.org/10.1016/j.gaitpost.2020.09.028 and https://www.suunto.com/sports/News-Articles-container-page/vertical-oscillation-in-running/
- Tobler: https://en.wikipedia.org/wiki/Tobler%27s_hiking_function
- Diels and Howarth 2013: https://doi.org/10.1177/0018720812469046
- Bubka and Bonato 2007: https://doi.org/10.3357/asem.2079.2007
- Visual speed vs walking speed: https://doi.org/10.1016/j.visres.2026.108918

Cameras
- Gyroflow lens profiles: https://github.com/gyroflow/lens_profiles/tree/main/GoPro
- Gyroflow smoothing: https://github.com/gyroflow/gyroflow/blob/master/src/core/smoothing/default_algo.rs
- Rolling shutter: https://old-docs.gyroflow.xyz/cams/gopro/
- HyperSmooth crop: https://www.coolblue.nl/en/advice/how-does-the-image-stabilization-of-your-action-camera-work.html
- Panning speed: https://red.com/red-101/camera-panning-speed

Games and engines
- DICE, Mirror's Edge slides: https://www.slideshare.net/slideshow/creating-first-person-movement-for-mirrors-edge-3151885/3151885
- FOV defaults: https://www.pcgamingwiki.com/wiki/Firewatch and the matching pages for the other games
- Dear Esther pace: https://caneandrinse.com/walking-simulators/
- RDR2 head bob: https://holdtoreset.com/how-to-turn-on-first-person-mode-in-red-dead-redemption-2-on-ps4
- Unrecord: https://www.pcgamer.com/unrecord-announcemen/ (seen through search excerpts, the page body did not load)
- Quake III view code: https://github.com/id-Software/Quake-III-Arena/blob/master/code/cgame/cg_view.c
- Source SDK 2013: https://github.com/ValveSoftware/source-sdk-2013/blob/master/src/game/shared/gamemovement.cpp
- Springs: https://theorangeduck.com/page/spring-roll-call
- 1-euro filter: https://cristal.univ-lille.fr/~casiez/1euro
- Cardboard neck model: https://github.com/googlevr/cardboard/blob/master/sdk/sensors/neck_model.h
- Xbox guideline 117: https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/117

Browser
- Raw mouse: https://web.dev/articles/disable-mouse-acceleration
- Pointer Lock 2.0: https://www.w3.org/TR/pointerlock-2/
- Permission cancelled: https://developer.chrome.com/blog/keyboard-lock-pointer-lock-permission
- Esc cooldown: https://github.com/chromium/chromium/blob/main/chrome/browser/ui/exclusive_access/pointer_lock_controller.cc
- Gamepad: https://web.dev/articles/gamepad
- three 0.188, local copy: `examples/jsm/controls/PointerLockControls.js`, `examples/jsm/math/Octree.js`, `examples/jsm/tsl/display/TRAANode.js`, `examples/jsm/tsl/display/CRT.js`, `src/nodes/accessors/VelocityNode.js`

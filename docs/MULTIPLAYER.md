# Walking together: the contract
Read docs/ARCHITECTURE.md first. This file fixes what the parts promise each other.

## What the user asked for (2026-12-27)
- Players look like Muslim travellers of long ago in very good outfits. **No face is ever visible** (wrapped, veiled or lost in the dark of a hood): no uncanny valley. Four outfits, cloth colours can be changed. No glitches.
- They walk like people: legs by inverse kinematics, feet planted, a real stop. Every case is covered: walking, jogging, stopping, turning on the spot, sitting (ground and bench), lying, jumping, landing, climbing, sliding, wading, swimming.
- Clothes move with the body, the wind and the rain.
- Everything another player does is heard through the sound engine: distance, left and right ear, echo, muffling.
- Players are solid to each other. Five things to do together. The host sets the walking pace for everybody; every other setting is personal.
- Camera hands are off everywhere, unless the dev password is typed in the settings.
- Only free services. House rules still hold: no weapons, magic, music, idols or intrusive interface; real life; beauty is not traded away.

## Who owns what
| Part | Files |
|---|---|
| Rooms, links, movement, collisions, moments, menus | `server/`, `src/net/`, `src/ui/`, `src/player/`, `src/core/`, `src/pwa/`, `src/modules.js`, `src/main.js` |
| Figures and cloth | `src/people/`, `tools/people/`, `dev/people.*`, `public/world/people/`, the walker lines of `src/life/index.js` |
| Voices and other people's sounds | `src/audio/`, `tools/audio/`, `dev/voice.*` |
Nobody edits another part's files. Something missing there: say so in the report.

## A subject: one person as the game knows them
`src/net` keeps one per remote player, already smoothed for this frame. Figures and voices only read it. Same conventions as the player: `yaw` is camera yaw (forward = -sin yaw, -cos yaw), metres, x and z are the image nearest to the local player and may jump by 4096 at a `wrap` event.
```js
subject = {
  id: 'k3f9', name: 'Yusuf', self: false,
  look: { outfit: 0, colors: ['#..', '#..', '#..', '#..'], skin: .3 },   // colours: head cloth, outer robe, inner tunic, sash and trim
  p: { x, y, z },            // under the feet
  v: { x, z }, vy: 0, speed: 0,   // metres per second
  yaw: 0, pitch: 0,          // where they look
  eye: 1.68,                 // eye height over p.y; falls when crouching, sitting, lying. state slide with an eye under about 1 m: sliding on the seat, on purpose ( src/player/slide.js )
  state: 'walk',             // walk air sit swim lie climb slide  ( ShadowPose.state )
  bench: false,              // sitting on something, not on the ground
  climb: 0,                  // 0..1 progress of a climb
  depth: 0,                  // water over the feet, metres
  gait: { moving: false, step: 0, phase: 0, short: 0 },   // same meaning as src/player/gait.js, contact( run ) is a function there
  act: { id: '', t: 0, x: 0, y: 0, z: 0, power: 0 },  // gesture under way: seconds since it began, a target point in the world where it needs one
  hold: '',                  // '' or 'glass': something carried in the right hand. 'map': reading, a sheet between both hands ( src/map draws it )
  loud: 0,                   // 0 talking, 1 calling out
  talk: 0,                   // voice level now, 0..1 ( written by the voice part )
  away: false,               // window hidden: they sit and wait
}
```
Gestures (`act.id`): `salaam` (right hand to the heart, a small bow), `wave`, `point` (arm towards target), `beckon`, `shake` (handshake, target = where the hands meet), `call` (hands round the mouth), `throw` (flat stone, side arm, release at t = .45), `offer` (hold something out to the target), `drink`, `give` (reach a hand down or out to pull somebody up). Ends by itself; `act.id = ''` before that means fade out.

## Figures: `src/people/index.js`, module name `people`, loaded after `plants` and before `life`
```js
ctx.people = {
  OUTFITS: [{ id, name, colors: [4 defaults], slots: ['Head cloth', 'Cloak', 'Tunic', 'Sash'] }],   // for the menu
  add(subject) -> figure, remove(id), self,       // self: your own figure, seen only as shadow and reflection. people builds that subject from ctx.player and settings.look
  max: 12,                  // yourself included: PEOPLE in src/core/crowd.js
}
figure = { subject, mouth: { x, y, z }, hand(side, out), setLook(look), height }
```
`update(dt)` poses all figures. Emits `other-step { id, x, y, z, foot, power, surface, depth, speed }` when a remote foot lands, `other-land { id, x, y, z, speed, surface, depth }`, and nothing for self.

## Voices: `src/audio/voice.js`, reached as `ctx.voice` after the `audio` module
```js
ctx.voice = {
  add(id, mediaStream), remove(id),
  place(id, x, y, z, yaw, { loud, under }),        // every frame, world metres, mouth position
  level(id) -> 0..1,                               // also for id 'me'
  mic: { state: 'off'|'asking'|'on'|'blocked'|'none', stream, start(), stop(), muted, mute(on) },
  setVolume(0..1), mutePerson(id, on),
}
```
`src/audio/others.js` turns `other-step`, `other-land`, `other-splash { id, x, y, z, speed, kind }` and `other-sound { id, name, x, y, z, gain }` into placed sounds.

## Net: `src/net/index.js`, module name `net`, loaded after `audio`
```js
ctx.net = { on, me: { id }, host: bool, room, peers: Map(id -> { subject, figure, link }), send(type, data), start(), join(code), leave(), link }
```
Events: `net-join`, `net-leave`, `net-host`, `net-state`.

## How it works
- Twelve people fit into one walk, the host included: `PEOPLE` in src/core/crowd.js for everything in the game, `MAX` in server/worker.js for the room. Change both and put the server online first ( `npm run deploy` in `server/` ). The thirteenth is told that the walk is full.
- `server/` is a small Cloudflare Worker with one Durable Object per room. It introduces people, knows who came first (the host) and nothing else. Nothing is stored, nothing is logged. Run it at home with `npm run dev` in `server/` (port 8787).
- Movement (38 bytes, 20 times a second, 5 when standing) and voices go directly between browsers over WebRTC. When two browsers cannot reach each other for 9 s, their positions go through the server 8 times a second; voices then need a relay (see below).
- Every browser moves only its own walker. Others are shown about 0.1 to 0.15 s late, which is what keeps them smooth (`motion.js`). Nobody waits for the network.
- Reading a map travels in the byte for climbing, which is free while nobody climbs: packets keep their 38 bytes, and an older version simply does not show it.
- Collisions: every remote person is a moving post in the collider world (`addPerson`), so the walker steers round them by itself. The one who walks is stopped, the one who stands is not pushed.
- One sky: the host's clock drives wind and waves, the host's machine starts weather. Doors are shared. Small animals are each player's own.
- Invite: a code of six signs, or `<page>#walk=<code>`. The room on the server is called `mwwalk<code>`; links with twelve letters from before still work. A visit to an empty room ends at once ( `why: 'nobody'` ).
- Shared map: `hello` carries the whole map of the host ( `map`, `walk` ), later finds go round as `map` notes once a second. Only ever added to, so the order does not matter ( `merge` in src/map/chart.js ).
- (old form of the link: `<page>#walk=<12 letters>`.) The part after # never reaches a web server. A reload brings you back to the same walk.
- Names are cut to 24 characters, colours must be `#rrggbb`, every packet is checked. Friends' browsers see each other's internet address, as in every direct call: share links with people you know.

- The coin hunt: notes `who` ( who I am on every walk ), `quest` ( the whole state ), `do` ( please do this ), `no`, `act` ( I used this thing ), `puz` ( where a puzzle stands, up to 15 times a second while somebody is at it ), `toss` ( a pebble ). See docs/QUEST.md.
- The byte for climbing says 1 for a map one reads and 2 for a map turned towards the others.

## The things to do together (`moments.js`)
1 greet: hand on the heart, or a handshake when somebody is close. 2 wave. 3 point, the others read at what. 4 come here. 5 walk beside somebody, in step. 6 skip a stone (hold to swing further). 7 tea, when you sit. V held: call out over the valley. G shows what is possible right now, T is the microphone.

## Going online (needs the owner)
Done on 2026-12-27: server `moving-world-rooms` on the owner's Cloudflare account, address in the GitHub variable `ROOMS_URL`, no relay. After a change in `server/`: `npm run deploy` there. Live test: `ROOMS=wss://<address> ORIGIN=https://youssefdot.github.io node tools/net/room.mjs`.
1. In `server/`: `npm install`, then `npm run deploy`. Cloudflare asks you to sign in the first time. It prints an address like `https://moving-world-rooms.<name>.workers.dev`.
2. On GitHub, repository settings, Secrets and variables, Actions, Variables: `ROOMS_URL` = that address with `wss://` in front instead of `https://`. The next publish contains walking together.
3. Only if friends cannot connect: make a TURN key in the Cloudflare dashboard and store it with `wrangler secret put TURN_KEY_ID` and `TURN_KEY_TOKEN`. This is the one part that can cost money past the free amount.

## Tests
With `npm run dev` in `server/` and `node node_modules/vite/bin/vite.js --config dev/net.vite.config.js`:
`tools/net/room.mjs` (server, 5 s), `motion.mjs` (smoothness on bad networks, 1 s, needs nothing), `walk.mjs [part ..]` (two real browsers), `rough.mjs` (no direct line, server gone, reload, rubbish), `menu.mjs` (menu, dev password), `crowd.mjs [n]` (several browsers), `twelve.mjs` (a full walk, light on the computer), `voice.mjs` (a voice from one to the other), `mic.mjs` (quiet, normal and loud microphones, the test in the menu), `invite.mjs` (the built version from the link to standing beside each other), `map.mjs` (friends on the map, and seen reading).
